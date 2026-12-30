// Host-browser persistence. The only cross-RAID data shared to a lobby
// is the anonymous aggregate model; processed game IDs stay on this device.
import {emptyLearningModel,normalizeLearningModel,updateLearningModel} from "./learningModel.js";
const KEY="vossenjacht.advisor.learning.v1";
const browserStorage=()=>{try{return globalThis.localStorage;}catch{return null;}};
let fallback={model:emptyLearningModel(),processed:[]};
export function loadLearningState(storage=browserStorage()) {
  try {
    const raw=JSON.parse(storage?.getItem(KEY)||"null");
    const model=normalizeLearningModel(raw?.model);
    if(model&&Array.isArray(raw.processed))return {model,processed:[...new Set(raw.processed.filter(x=>typeof x==="string"&&x.length<=128))]};
  }catch{}
  return fallback;
}
export function rememberCompletedRaid(raid,storage=browserStorage()) {
  const prior=loadLearningState(storage);
  const id=raid?.gameId;
  if(typeof id!=="string"||!id||id.length>128||prior.processed.includes(id))return prior;
  const model=updateLearningModel(prior.model,raid);
  if(model.raids===prior.model.raids)return prior;
  // At most one learning update per game ID. No raw action/player data persisted.
  const next={model,processed:[...prior.processed,id]};
  fallback=next;
  try {storage?.setItem(KEY,JSON.stringify(next));}catch{}
  return next;
}
export function learningLobbyFields(enabled,storage=browserStorage()) {
  return enabled?{advisorMode:"fair",advisorLearningEnabled:true,advisorLearningModel:loadLearningState(storage).model}:{};
}
