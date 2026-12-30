// Test-only Firestore subset. No network, credentials, or Firebase SDK.
// Sequential transactions emulate read-before-write and atomic application;
// they do not simulate concurrency, contention, security rules or SDK retries.
const documents = new Map();
let serial = 0;
const clock = () => Date.now();
const clone = v => structuredClone(v);
export const getFirestore = () => ({kind:"memory-db"});
function pathOf(parts) {
  return parts.flatMap(p=>typeof p==="string"?[p]:p?.path?[p.path]:[]).join("/");
}
export const doc = (...parts) => {
  const path=pathOf(parts);
  if(!path)throw Error("Invalid document");
  return {path,id:path.split("/").at(-1)};
};
export const collection = (...parts) => ({path:pathOf(parts),kind:"collection"});
export const serverTimestamp=()=>({__memoryOp:"timestamp"});
export const increment=n=>({__memoryOp:"inc",n});
export const arrayUnion=(...args)=>({__memoryOp:"union",args});
export const where=(field,op,value)=>({kind:"where",field,op,value});
export const orderBy=(field,direction="asc")=>({kind:"order",field,direction});
export const limit=n=>({kind:"limit",n});
export const query=(ref,...filters)=>({...ref,filters});
export const onSnapshot=()=>{throw Error("Offline harness does not run listeners");};
export function resetMemory(){documents.clear();serial=0;}
export function seed(path,data){documents.set(path,clone(data));}
export function read(path){const data=documents.get(path);return data===undefined?undefined:clone(data);}
export function readCollection(path) {
  const prefix=path+"/";
  return [...documents.keys()].filter(k=>k.startsWith(prefix)&&k.slice(prefix.length).indexOf("/")<0)
    .sort().map(k=>({id:k.slice(prefix.length),...read(k)}));
}
function snap(path,data){return {id:path.split("/").at(-1),exists:()=>data!==undefined,data:()=>clone(data)};}
export async function getDoc(ref){return snap(ref.path,documents.get(ref.path));}
function scalar(v){return v&&typeof v==="object"&&Number.isFinite(v.seconds)?v.seconds*1e3+(v.nanoseconds||0)/1e6:v;}
export async function getDocs(ref){
  let rows=readCollection(ref.path);
  for(const f of ref.filters||[]){
    if(f.kind==="where"){
      if(f.op!=="==")throw Error("Unsupported where op "+f.op);
      rows=rows.filter(r=>r[f.field]===f.value);
    }else if(f.kind==="order"){
      rows.sort((a,b)=>(scalar(a[f.field])>scalar(b[f.field])?1:scalar(a[f.field])<scalar(b[f.field])?-1:0)*(f.direction==="desc"?-1:1));
    }else if(f.kind==="limit")rows=rows.slice(0,f.n);
  }
  const docs=rows.map(({id,...data})=>snap(ref.path+"/"+id,data));
  return {docs,size:docs.length,empty:!docs.length,forEach:f=>docs.forEach(f)};
}
function materialize(value,old){
  if(value===undefined)throw Error("Firestore does not accept undefined");
  if(value===null||typeof value!=="object")return value;
  if(value.__memoryOp==="timestamp"){const ms=clock();return {seconds:Math.floor(ms/1000),nanoseconds:(ms%1000)*1e6};}
  if(value.__memoryOp==="inc")return (Number(old)||0)+value.n;
  if(value.__memoryOp==="union")return [...(Array.isArray(old)?old:[]),...value.args.filter(a=>!(Array.isArray(old)?old:[]).some(b=>JSON.stringify(a)===JSON.stringify(b)))].map(clone);
  if(Array.isArray(value))return value.map(v=>materialize(v));
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,materialize(v,old?.[k])]));
}
function applyUpdate(ref,fields,target=documents){
  if(!target.has(ref.path))throw Error("Document missing: "+ref.path);
  const old=clone(target.get(ref.path));
  for(const [key,value] of Object.entries(fields)){
    const parts=key.split(".");
    const leaf=parts.pop();
    const parent=parts.reduce((o,k)=>{if(!o[k]||typeof o[k]!=="object"||Array.isArray(o[k]))o[k]={};return o[k]},old);
    parent[leaf]=materialize(value,parent[leaf]);
  }
  target.set(ref.path,old);
}
export async function updateDoc(ref,fields){applyUpdate(ref,fields);}
export async function setDoc(ref,value,options){if(options?.merge&&documents.has(ref.path))applyUpdate(ref,value);else documents.set(ref.path,materialize(value));}
export async function addDoc(ref,value){const id="auto"+String(++serial).padStart(6,"0");const target=doc(ref,id);await setDoc(target,value);return target;}
export async function runTransaction(_db,fn){
  const writes=[];
  const tx={
    async get(ref){if(writes.length)throw Error("Firestore transactions require reads before writes");return getDoc(ref);},
    update(ref,data){writes.push([ref,clone(data)]);},
  };
  const result=await fn(tx);
  const staged=new Map(documents);
  for(const [ref,data] of writes)applyUpdate(ref,data,staged);
  documents.clear();for(const [k,v] of staged)documents.set(k,v);
  return result;
}
