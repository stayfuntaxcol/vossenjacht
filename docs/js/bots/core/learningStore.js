// Host-browser persistence. The only cross-RAID data shared to a lobby
// is the anonymous aggregate model; processed game IDs stay on this device.
import {emptyLearningModel,normalizeLearningModel,updateLearningModel} from "./learningModel.js";
import {CENTRAL_LEARNING_PROFILE} from "./centralLearningProfile.js";
import {VALIDATED_OUTCOME_PROFILE} from "./validatedOutcomeProfile.js";
import {normalizeOutcomeProfile} from "./outcomePolicy.js";
const KEY="vossenjacht.advisor.learning.v1";
const browserStorage=()=>{try{return globalThis.localStorage;}catch{return null;}};
const emptyState=()=>({model:emptyLearningModel(),processed:[]});
let noStorageFallback=emptyState();
const storageFallbacks=new WeakMap();
const fallbackFor=storage=>storage&&typeof storage==="object"?storageFallbacks.get(storage)||emptyState():noStorageFallback;
const setFallback=(storage,state)=>{if(storage&&typeof storage==="object")storageFallbacks.set(storage,state);else noStorageFallback=state;};
export function loadLearningState(storage=browserStorage()) {
  try {
    const raw=JSON.parse(storage?.getItem(KEY)||"null");
    const model=normalizeLearningModel(raw?.model);
    if(model&&Array.isArray(raw.processed))return {model,processed:[...new Set(raw.processed.filter(x=>typeof x==="string"&&x.length<=128))]};
  }catch{}
  return fallbackFor(storage);
}
export function rememberCompletedRaid(raid,storage=browserStorage()) {
  const prior=loadLearningState(storage);
  const id=raid?.gameId;
  if(typeof id!=="string"||!id||id.length>128||prior.processed.includes(id))return prior;
  const model=updateLearningModel(prior.model,raid);
  if(model.raids===prior.model.raids)return prior;
  // At most one learning update per game ID. No raw action/player data persisted.
  const next={model,processed:[...prior.processed,id]};
  setFallback(storage,next);
  try {storage?.setItem(KEY,JSON.stringify(next));}catch{}
  return next;
}
export function learningLobbyFields(enabled,storage=browserStorage(),source="local") {
  if(!enabled)return {};
  // Keep the locally learned model and centrally validated model separate;
  // never add their overlapping observations. One frozen snapshot per RAID.
  if(source==="central"){
    const model=normalizeLearningModel(CENTRAL_LEARNING_PROFILE.model)||emptyLearningModel();
    const revision=Number.isSafeInteger(CENTRAL_LEARNING_PROFILE.revision)&&CENTRAL_LEARNING_PROFILE.revision>=0?CENTRAL_LEARNING_PROFILE.revision:0;
    const strategy=normalizeOutcomeProfile(VALIDATED_OUTCOME_PROFILE);
    return {advisorMode:"fair",advisorLearningEnabled:true,advisorLearningSource:"central",advisorLearningRevision:revision,advisorLearningModel:model,
      ...(strategy?.revision>0&&Object.keys(strategy.policies).length?{advisorOutcomeEnabled:true,advisorOutcomeProfile:strategy}:{})};
  }
  return {advisorMode:"fair",advisorLearningEnabled:true,advisorLearningSource:"local",advisorLearningModel:loadLearningState(storage).model};
}
