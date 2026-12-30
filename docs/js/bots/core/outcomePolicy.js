// Named experimental policy candidates. All features come from FairPlayerView.
// No candidate is promoted by an association in a completed RAID alone.
const VARIANTS=new Set(["exit-aware","combo-aware","joint"]);
export function normalizeOutcomeProfile(raw){
  if(!Number.isSafeInteger(raw?.revision)||raw.revision<0)return null;
  const policies={};
  for(const n of [4,7])if(VARIANTS.has(raw.policies?.[n]))policies[n]=raw.policies[n];
  if(raw.revision===0&&Object.keys(policies).length)return null;
  return {revision:raw.revision,policies};
}
export function resolveOutcomeVariant(game,myId,rosterSize){
  if(game?.advisorOutcomeEnabled!==true)return null;
  if(VARIANTS.has(game.advisorOutcomeVariant)&&(!game.advisorOutcomeExperimentSeat||game.advisorOutcomeExperimentSeat===myId)){
    return game.advisorOutcomeVariant;
  }
  const profile=normalizeOutcomeProfile(game.advisorOutcomeProfile);
  return profile?.policies[rosterSize]||null;
}
export const exitAware=v=>v.outcomeVariant==="exit-aware"||v.outcomeVariant==="joint";
export const comboAware=v=>v.outcomeVariant==="combo-aware"||v.outcomeVariant==="joint";
