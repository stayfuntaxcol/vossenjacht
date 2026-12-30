// Synchronous loader hooks (Node >=22.15). All Firebase imports fail closed
// or are redirected; no actual SDK is loaded in the offline test process.
import {registerHooks} from "node:module";
const memory=new URL("./memory-firestore.mjs",import.meta.url).href;
registerHooks({resolve(specifier,context,nextResolve){
  if(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/firebase-firestore\.js$/.test(specifier))return {url:memory,shortCircuit:true};
  if(specifier.endsWith("/firebase.js")||specifier==="./firebase.js")return {url:"data:text/javascript,export%20%7B%7D%3B",shortCircuit:true};
  if(/^https?:/.test(specifier))throw Error("Network modules forbidden in offline tests");
  return nextResolve(specifier,context);
}});

// Browser globals used by legacy debug helpers, isolated for tests.
globalThis.window = globalThis;
