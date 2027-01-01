// Four soft game personalities: no new legal information, no action bans or quotas.
export const DISC_POLICY_VERSION='disc-personalities-v1';
export const discLobbyFields=enabled=>enabled===true?{advisorMode:'fair',advisorDiscVersion:DISC_POLICY_VERSION}:{};
const profiles=Object.freeze({
  D:Object.freeze({risk:1.04,loot:1.04,info:.96,attack:1.20,future:1.00,forage:.94,reserve:1.00,pressure:1.15,teamScout:.04,selectivity:0,combo:.00}),
  I:Object.freeze({risk:1.14,loot:1.02,info:1.10,attack:.93,future:1.05,forage:1.15,reserve:.96,pressure:.90,teamScout:.09,selectivity:.15,combo:.30}),
  S:Object.freeze({risk:1.04,loot:1.13,info:.85,attack:.78,future:1.00,forage:1.03,reserve:1.00,pressure:.78,teamScout:.36,selectivity:.12,combo:.10}),
  C:Object.freeze({risk:1.06,loot:1.15,info:.94,attack:.92,future:.98,forage:.95,reserve:1.06,pressure:.92,teamScout:.08,selectivity:.65,combo:.08}),
});
export const isDiscProfile=p=>Object.hasOwn(profiles,p);
export function discConfig(base,profile){
  if(!isDiscProfile(profile))return base;
  const p=profiles[profile];
  return {...base,discProfile:profile,risk:base.risk*p.risk,loot:base.loot*p.loot,info:base.info*p.info,attack:base.attack*p.attack,
    future:(base.future??1)*p.future,forage:(base.forage??1)*p.forage,opsReserve:(base.opsReserve??1)*p.reserve,opsPressure:(base.opsPressure??1)*p.pressure};
}
// Encourage only useful SCOUT knowledge. C discounts speculative lookahead if
// the legal information cannot improve a choice. Team benefit depends on real
// active same-Den teammates, not imaginary cooperation or hidden information.
export function discScoutScore(config,{value=0,teammates=0,current=true,hasPrediction=false,hasProtection=false}={}){
  const p=profiles[config.discProfile];if(!p)return {scale:1,bonus:0};
  const useful=Math.max(0,Math.min(1,value));
  const plan=hasPrediction||hasProtection;
  const scale=1-p.selectivity*(1-useful)*(plan?.45:1)*(current?1:.75);
  return {scale,bonus:p.teamScout*Math.min(2,teammates)*(.18+.82*useful)+(plan?p.combo*.20:0)};
}
export function discGain(config,view,name,gain,params={}){
  const profile=config.discProfile,p=profiles[profile];
  if(!p||!(gain>0))return gain; // never rescue a negative or valueless play merely for personality
  const target=view.playersPublic?.find(x=>x.id===params.targetId);
  const team=(view.playersPublic||[]).filter(x=>x.id!==view.me.id&&x.inYard&&x.denColor===view.me.denColor);
  const opponent=target&&target.denColor!==view.me.denColor;
  const self=target?.id===view.me.id;
  let mult=1;
  // The published legal evaluator has already established the gain and target.
  if(profile==='D'){
    if(name==='Alpha Call'&&(opponent||self))mult+=.25;
    if(name==='Mask Swap'&&opponent)mult+=.22;
    if(name==='Kick Up Dust')mult+=.10;
    if(name==='Alpha Call'&&target&&!opponent&&!self)mult-=.18;
  }else if(profile==='I'){
    if(name==='Pack Tinker')mult+=.38;
    if(name==='Nose for Trouble'&&params.known)mult+=.20;
    if(name==='Mask Swap'&&opponent)mult+=.14;
  }else if(profile==='S'){
    if(name==='Den Signal'&&team.length)mult+=Math.min(.55,.28*team.length);
    if(name==='Burrow Beacon'&&team.length)mult+=Math.min(.25,.12*team.length);
    if((name==='Alpha Call'||name==='Mask Swap')&&target&&!opponent&&!self)mult-=.25;
  }else if(profile==='C'){
    if(name==='Scent Check')mult+=.27;
    if(name==='Nose for Trouble'&&params.known)mult+=.35;
    if(name==='Nose for Trouble'&&!params.known)mult-=.28;
    if(name==='Burrow Beacon'&&view.nextEvent?.kind==='known')mult+=.15;
  }
  return gain*mult;
}
