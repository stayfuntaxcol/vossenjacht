// Explicit synthetic auth shim; does not initialize Firebase.
export function initAuth(cb){Promise.resolve().then(()=>cb({uid:"offline-smoke"}));}
