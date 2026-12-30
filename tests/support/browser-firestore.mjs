// Browser smoke-test adapter. It shares the deterministic no-network memory store.
export * from "./memory-firestore.mjs";
import * as db from "./memory-firestore.mjs";
const listeners=new Set();
function deliver(x){return (x.ref.kind==="collection"?db.getDocs(x.ref):db.getDoc(x.ref)).then(v=>x.cb(v)).catch(e=>x.fail?.(e));}
function notify(){for(const x of listeners)queueMicrotask(()=>deliver(x));}
export function onSnapshot(ref,cb,fail){const x={ref,cb,fail};listeners.add(x);queueMicrotask(()=>deliver(x));return()=>listeners.delete(x);}
export async function updateDoc(...args){const result=await db.updateDoc(...args);notify();return result;}
export async function setDoc(...args){const result=await db.setDoc(...args);notify();return result;}
export async function addDoc(...args){const result=await db.addDoc(...args);notify();return result;}
export async function runTransaction(...args){const result=await db.runTransaction(...args);notify();return result;}
