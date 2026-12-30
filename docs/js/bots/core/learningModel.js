// Learning Engine v1: only anonymous, completed-RAID decision counts.
// No raw hands, loot, deck order, player identities or unrevealed decisions
// enter the model. The live game consumes a fixed, sanitized snapshot.
export const LEARNING_VERSION = "public-decision-counts-v1";
const PROFILES = ["D","I","S","C","H","B"];
const PHASES = ["early","middle","late"];
const MAX_COUNT = 1000000;
const bounded = n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_COUNT;
const roundBand = r => r <= 3 ? "early" : r <= 6 ? "middle" : "late";
const crowBand = n => Math.max(0, Math.min(2, n));
const key = (profile,crows,band) => profile+":"+crowBand(crows)+":"+band;
const KEYS = PROFILES.flatMap(p=>[0,1,2].flatMap(c=>PHASES.map(b=>key(p,c,b))));
const decision = v => typeof v!=="string"?null:v==="DECISION_HIDE"?"BURROW":/^DECISION_(DASH|LURK|BURROW)$/.test(v||"")?v.slice(9):null;
export function emptyLearningModel() {
  return {version:LEARNING_VERSION,raids:0,observations:0,buckets:{}};
}
export function normalizeLearningModel(raw) {
  if(raw?.version!==LEARNING_VERSION||!bounded(raw.raids)||!bounded(raw.observations))return null;
  const buckets={};
  let observations=0;
  for(const k of KEYS) {
    const b=raw.buckets?.[k];
    if(!b)continue;
    if(![b.dash,b.lurk,b.burrow].every(bounded))return null;
    const total=b.dash+b.lurk+b.burrow;
    if(total>MAX_COUNT)return null;
    if(total) { buckets[k]={dash:b.dash,lurk:b.lurk,burrow:b.burrow}; observations+=total; }
  }
  if(observations!==raw.observations||observations>MAX_COUNT)return null;
  return {version:LEARNING_VERSION,raids:raw.raids,observations,buckets};
}
export function completedDecisionRows({game,players,actions}={}) {
  if(game?.status!=="finished"||game.phase!=="END"||!Number.isSafeInteger(game.round)||game.round<1)return [];
  const roster=new Map((Array.isArray(players)?players:[]).filter(p=>typeof p?.id==="string").map(p=>[p.id,p]));
  const revealed=Array.isArray(game.eventRevealed)?game.eventRevealed:[];
  const track=Array.isArray(game.eventTrack)?game.eventTrack:[];
  // Use only the publicly revealed prefix; never inspect a hidden slot's identity.
  const before=[]; let crows=0;
  for(let i=0;i<Math.min(revealed.length,game.round);i++){
    if(revealed[i]!==true||typeof track[i]!=="string")break;
    before.push(crows);
    if(track[i]==="ROOSTER_CROW")crows++;
  }
  const unique=new Map();
  for(const raw of Array.isArray(actions)?actions:[]) {
    const d=decision(raw?.choice), p=roster.get(raw?.playerId),r=raw?.round;
    if(raw?.phase!=="DECISION"||!d||!p||!Number.isSafeInteger(r)||r<1||r>before.length)continue;
    // Bot color/DISC is the profile at choice time. Human historical Den is
    // not in v5 logs; never infer it from their final color.
    const profile=p.isBot===true?(["D","I","S","C"].includes(raw.discProfile)?raw.discProfile:"B"):"H";
    const k=r+":"+p.id, row={round:r,profile,crows:before[r-1],choice:d,playerId:p.id};
    if(unique.has(k)){
      const prev=unique.get(k);
      if(!prev||prev.choice!==d||prev.profile!==profile)unique.set(k,null);
    }else unique.set(k,row);
  }
  return [...unique.values()].filter(Boolean).sort((a,b)=>a.round-b.round||a.playerId.localeCompare(b.playerId));
}
export function updateLearningModel(raw,raid) {
  const prior=normalizeLearningModel(raw)||emptyLearningModel();
  const rows=completedDecisionRows(raid);
  if(!rows.length||prior.observations+rows.length>MAX_COUNT||prior.raids>=MAX_COUNT)return prior;
  const model=normalizeLearningModel(prior);
  for(const row of rows){
    const k=key(row.profile,row.crows,roundBand(row.round));
    const b=model.buckets[k]||{dash:0,lurk:0,burrow:0};
    b[row.choice.toLowerCase()]++;
    model.buckets[k]=b;
  }
  model.raids++;model.observations+=rows.length;
  return model;
}
const count=b=>b?.dash+b?.lurk+b?.burrow||0;
export function learnedDashProbability(model,{profile,crows,round,baseline}) {
  if(!model||!PROFILES.includes(profile)||!Number.isFinite(baseline))return {probability:baseline,samples:0};
  const precise=model.buckets?.[key(profile,crows,roundBand(round))];
  const broad=PHASES.map(b=>model.buckets?.[key(profile,crows,b)]).filter(Boolean)
    .reduce((a,b)=>({dash:a.dash+b.dash,lurk:a.lurk+b.lurk,burrow:a.burrow+b.burrow}),{dash:0,lurk:0,burrow:0});
  const b=count(precise)>=8?precise:broad;
  const n=count(b);
  // Cold-start shrinkage; sparse evidence cannot override the existing prior.
  // Never create a certainty or use data from the currently running RAID.
  if(n<4)return {probability:baseline,samples:n};
  const priorStrength=24;
  const posterior=(baseline*priorStrength+b.dash)/(priorStrength+n);
  return {probability:Math.max(.04,Math.min(.90,posterior)),samples:n};
}
