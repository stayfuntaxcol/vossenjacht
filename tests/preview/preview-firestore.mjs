// Local-only Firestore subset shared by host and player frames of ONE test tab.
// No network or SDK. Serialize writes and transactions, only notify on changed snapshots.
const owner=window.top;
const state=owner.__VJ_PREVIEW_MEMORY__ ||= {documents:new Map(),serial:0,listeners:new Set(),queue:Promise.resolve()};
const documents=state.documents;
const clone=v=>structuredClone(v);
export const getFirestore=()=>({kind:"preview-db"});
function pathOf(parts){return parts.flatMap(p=>typeof p==="string"?[p]:p?.path?[p.path]:[]).join("/");}
export const doc=(...parts)=>{const path=pathOf(parts);if(!path)throw Error("Invalid document");return {path,id:path.split("/").at(-1)};};
export const collection=(...parts)=>({path:pathOf(parts),kind:"collection"});
export const serverTimestamp=()=>({__memoryOp:"timestamp"});
export const increment=n=>({__memoryOp:"inc",n});
export const arrayUnion=(...args)=>({__memoryOp:"union",args});
export const where=(field,op,value)=>({kind:"where",field,op,value});
export const orderBy=(field,direction="asc")=>({kind:"order",field,direction});
export const limit=n=>({kind:"limit",n});
export const startAfter=(...items)=>({kind:"after",items});
export const documentId=()=> "__name__";
export const query=(ref,...filters)=>({...ref,filters:[...(ref.filters||[]),...filters]});
export function read(path){const v=documents.get(path);return v===undefined?undefined:clone(v);}
export function readCollection(path){const prefix=path+"/";return [...documents.keys()].filter(k=>k.startsWith(prefix)&&!k.slice(prefix.length).includes("/")).sort().map(k=>({id:k.slice(prefix.length),...read(k)}));}
function snap(path,data){return {id:path.split("/").at(-1),ref:doc(path),exists:()=>data!==undefined,data:()=>clone(data)};}
export async function getDoc(ref){return snap(ref.path,documents.get(ref.path));}
function scalar(v){if(v instanceof Date||Object.prototype.toString.call(v)==="[object Date]")return Number(v);return v&&typeof v==="object"&&Number.isFinite(v.seconds)?v.seconds*1e3+(v.nanoseconds||0)/1e6:v;}
const val=(row,field)=>field==="__name__"?row.id:field.split(".").reduce((o,k)=>o?.[k],row);
function match(a,op,b){a=scalar(a);b=scalar(b);switch(op){case "==":return a===b;case "!=":return a!==b;case ">=":return a>=b;case "<=":return a<=b;case ">":return a>b;case "<":return a<b;case "in":return Array.isArray(b)&&b.includes(a);default:throw Error("Unsupported filter "+op);}}
export async function getDocs(ref){let rows=readCollection(ref.path);const fs=ref.filters||[];
 for(const f of fs.filter(f=>f.kind==="where"))rows=rows.filter(r=>match(val(r,f.field),f.op,f.value));
 const sort=fs.filter(f=>f.kind==="order");
 if(sort.length) rows.sort((a,b)=>{for(const f of sort){const x=scalar(val(a,f.field)),y=scalar(val(b,f.field));const c=x>y?1:x<y?-1:0;if(c)return c*(f.direction==="desc"?-1:1);}return a.id.localeCompare(b.id);});
 for(const f of fs.filter(f=>f.kind==="after")){const id=f.items[0]?.id;const i=rows.findIndex(r=>r.id===id);if(i>=0)rows=rows.slice(i+1);}
 for(const f of fs.filter(f=>f.kind==="limit"))rows=rows.slice(0,f.n);
 const docs=rows.map(({id,...data})=>snap(ref.path+"/"+id,data));
 return {docs,size:docs.length,empty:!docs.length,forEach:f=>docs.forEach(f)};
}
function materialize(v,old){if(v===undefined)throw Error("Undefined document field");if(v===null||typeof v!=="object")return v;
 if(v.__memoryOp==="timestamp"){const ms=Date.now();return {seconds:Math.floor(ms/1000),nanoseconds:(ms%1000)*1e6};}
 if(v.__memoryOp==="inc")return (Number(old)||0)+v.n;
 if(v.__memoryOp==="union"){const list=Array.isArray(old)?old:[];return [...list,...v.args.filter(a=>!list.some(b=>JSON.stringify(a)===JSON.stringify(b)))].map(clone);}
 if(Object.prototype.toString.call(v)==="[object Date]")return clone(v);
 if(Array.isArray(v))return v.map(x=>materialize(x));return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,materialize(x,old?.[k])]));
}
function applyUpdate(ref,fields,target=documents){if(!target.has(ref.path))throw Error("Document missing: "+ref.path);
 const old=clone(target.get(ref.path));for(const [key,value] of Object.entries(fields)){const parts=key.split("."),leaf=parts.pop();const parent=parts.reduce((o,k)=>{if(!o[k]||typeof o[k]!=="object"||Array.isArray(o[k]))o[k]={};return o[k];},old);parent[leaf]=materialize(value,parent[leaf]);}target.set(ref.path,old);
}
function applySet(ref,value,options,target=documents){if(options?.merge&&target.has(ref.path))applyUpdate(ref,value,target);else target.set(ref.path,materialize(value));}
function commit(staged){documents.clear();for(const [k,v] of staged)documents.set(k,v);}
function notify(){for(const x of state.listeners)queueMicrotask(x.deliver);}
function enqueue(fn){const job=state.queue.then(fn);state.queue=job.catch(()=>{});return job.then(result=>{notify();return result;});}
export async function updateDoc(ref,fields){return enqueue(()=>applyUpdate(ref,fields));}
export async function setDoc(ref,value,options){return enqueue(()=>applySet(ref,value,options));}
export async function addDoc(ref,value){return enqueue(()=>{const target=doc(ref,"auto"+String(++state.serial).padStart(6,"0"));applySet(target,value);return target;});}
export function writeBatch(){const ops=[];const b={set(ref,v,o){ops.push(t=>applySet(ref,v,o,t));return b;},update(ref,v){ops.push(t=>applyUpdate(ref,v,t));return b;},delete(ref){ops.push(t=>t.delete(ref.path));return b;},commit(){return enqueue(()=>{const staged=new Map(documents);for(const op of ops)op(staged);commit(staged);});}};return b;}
export async function runTransaction(_db,fn){return enqueue(async()=>{const writes=[];const tx={async get(ref){if(writes.length)throw Error("Transaction reads before writes");return getDoc(ref);},update(ref,data){writes.push([ref,clone(data)]);}};
 const result=await fn(tx);const staged=new Map(documents);for(const [ref,data] of writes)applyUpdate(ref,data,staged);commit(staged);return result;});}
export function onSnapshot(ref,cb,fail){let previous;const x={async deliver(){if(!state.listeners.has(x))return;try{const v=await(ref.kind==="collection"?getDocs(ref):getDoc(ref));const current=JSON.stringify(ref.kind==="collection"?v.docs.map(d=>[d.id,d.data()]):v.data());if(current!==previous||!x.initial){previous=current;x.initial=true;cb(v);}}catch(e){if(fail)fail(e);else console.error("Preview listener",e);}}};state.listeners.add(x);queueMicrotask(x.deliver);return()=>state.listeners.delete(x);}
// Remove listeners belonging to a disappearing frame.
window.addEventListener("pagehide",()=>{}, {once:true});
