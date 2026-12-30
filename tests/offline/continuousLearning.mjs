// The evaluation boundary: whole completed RAIDs, chronological untouched holdout.
// Current policy learns DASH behavior only; this gate is not proof of game score improvement.
import {completedDecisionRows,emptyLearningModel,updateLearningModel,learnedDashProbability,normalizeLearningModel} from "../../docs/js/bots/core/learningModel.js";
export const GATE=Object.freeze({minRaids:3,minDecisions:60,minRelativeBrierGain:.03,maxSubgroupBrierRegression:.01,minSubgroup:20});
const PRIORS={D:.29,I:.24,S:.14,C:.19,B:.22,H:.22};
const clamp=x=>Math.max(.04,Math.min(.90,x));
const dateOf=raid=>{const t=raid.game?.createdAt;return typeof t==="string"?Date.parse(t):Number(t?.seconds)*1000;};
export const initialState=()=>({version:1,champion:{revision:0,model:emptyLearningModel()},candidate:null,pending:null,history:[],reviewed:[]});
function scopedRaids(raids,cohort){
  const out=[],seen=new Set();
  for(const raid of raids){
    const allowed=cohort==="synthetic"?raid?.game?.testBuild==="advisor-synthetic-offline"&&raid.mode==="synthetic-offline":raid?.game?.testBuild==="advisor-v5-20261230"&&raid.mode!=="synthetic-offline";
    if(!allowed||raid?.game?.advisorMode!=="fair"||
       !raid.gameId||typeof raid.gameId!=="string"||seen.has(raid.gameId)||!Number.isFinite(dateOf(raid))||!completedDecisionRows(raid).length)continue;
    seen.add(raid.gameId);out.push(raid);
  }
  return out.sort((a,b)=>dateOf(a)-dateOf(b)||a.gameId.localeCompare(b.gameId));
}
export function scoreForecast(model,raids){
  const stats=()=>({count:0,brier:0,logLoss:0});
  const all=stats(),human=stats(),bot=stats();
  for(const raid of raids){
    const past=new Map();
    for(const row of completedDecisionRows(raid)){
      const h=past.get(row.playerId)||{total:0,dash:0},y=+(row.choice==="DASH");
      // Comparable approximation: only publicly observable prior-round choices,
      // DISC, and already revealed Crow count. No private SCOUT/Lead observations.
      const baseline=clamp((h.dash+3*PRIORS[row.profile])/(h.total+3)+.07*row.crows+.18*(row.round-1)/11);
      const q=learnedDashProbability(model,{...row,baseline}).probability;
      for(const dst of [all,row.profile==="H"?human:bot]){
        dst.count++;dst.brier+=(q-y)**2;dst.logLoss-=y?Math.log(q):Math.log(1-q);
      }
      past.set(row.playerId,{total:h.total+1,dash:h.dash+y});
    }
  }
  for(const dst of [all,human,bot]){
    if(dst.count){dst.brier/=dst.count;dst.logLoss/=dst.count;}
    else{dst.brier=null;dst.logLoss=null;}
  }
  return {all,human,bot};
}
function freezeCandidate(real,bootstrap){
  let model=emptyLearningModel();
  // Bootstrap (offline browser test) inputs are distinct from real cohort holdout.
  for(const raid of [...bootstrap,...real])model=updateLearningModel(model,raid);
  return model.observations?{model,trainedRealIds:real.map(r=>r.gameId),cutoff:real.length?dateOf(real.at(-1)):-1}:null;
}
export function advanceCycle(previous,{real=[],bootstrap=[],cohort="real"}={}){
  const state=structuredClone(previous||initialState());
  if(state.version!==1||!normalizeLearningModel(state.champion?.model))throw Error("Invalid private cycle state");
  if(!["real","synthetic"].includes(cohort))throw Error("Unknown cohort");
  const corpus=scopedRaids(real,cohort);
  const review=corpus.filter(r=>!state.reviewed.includes(r.gameId));
  state.reviewed=[...new Set([...state.reviewed,...review.map(r=>r.gameId)])];
  if(state.pending)return {state,review,status:"pending-validation-publish"};
  if(!state.candidate){
    state.candidate=freezeCandidate(corpus,bootstrap);
    return {state,review,status:state.candidate?"candidate-frozen":"no-training-data"};
  }
  const candidate=state.candidate;
  const holdout=corpus.filter(r=>dateOf(r)>candidate.cutoff&&!candidate.trainedRealIds.includes(r.gameId));
  const n=holdout.reduce((s,r)=>s+completedDecisionRows(r).length,0);
  if(holdout.length<GATE.minRaids||n<GATE.minDecisions)return {state,review,status:"collect-holdout",holdoutRaids:holdout.length,holdoutDecisions:n};
  const baseline=scoreForecast(emptyLearningModel(),holdout),incumbent=scoreForecast(state.champion.model,holdout),challenger=scoreForecast(candidate.model,holdout);
  const gain=incumbent.all.brier>0?(incumbent.all.brier-challenger.all.brier)/incumbent.all.brier:0;
  const subgroupSafe=["human","bot"].every(k=>challenger[k].count<GATE.minSubgroup||challenger[k].brier<=incumbent[k].brier+GATE.maxSubgroupBrierRegression);
  const passes=gain>=GATE.minRelativeBrierGain&&challenger.all.logLoss<=incumbent.all.logLoss&&challenger.all.brier<=baseline.all.brier&&subgroupSafe;
  const evaluation={holdoutRaids:holdout.length,holdoutDecisions:n,baseline,incumbent,challenger,gain,subgroupSafe,passes};
  state.history.push(evaluation);
  if(passes){
    state.pending={revision:state.champion.revision+1,model:candidate.model,evaluation};
    return {state,review,status:"candidate-qualified",evaluation};
  }
  // Reject and freeze a new challenger. Never tune and re-test the same holdout.
  state.candidate=freezeCandidate(corpus,bootstrap);
  return {state,review,status:"candidate-rejected",evaluation};
}
export function acceptPublishedProfile(state,revision){
  if(!state?.pending||state.pending.revision!==revision)throw Error("No matching qualified pending profile");
  const next=structuredClone(state);
  next.champion={revision,model:next.pending.model};
  next.pending=null;next.candidate=null;
  return next;
}
export function analyzeRaid(raid){
  const rows=completedDecisionRows(raid);
  const moves={},cards={}, decisions={};let pass=0,known=0,estimated=0,lead=0; const add=(o,k)=>{if(k)o[k]=(o[k]||0)+1;};
  for(const a of raid.actions||[]){
    if(a.kind==="BOT_MOVE")add(moves,a.choice?.replace("MOVE_",""));
    if(a.kind==="BOT_OPS"){if(a.choice==="ACTION_PASS")pass++;else add(cards,a.choice?.replace("ACTION_",""));}
    if(a.kind==="BOT_DECISION"){
      add(decisions,a.choice?.replace("DECISION_",""));
      if(a.fairAudit?.information==="known")known++;else if(a.fairAudit?.information==="estimated-unordered-bag")estimated++;
      if(a.fairAudit?.observedCurrentDecisions?.some(x=>x.source==="leadFox"))lead++;
    }
  }
  const players=(raid.players||[]).map(p=>({name:p.name,bot:p.isBot===true,score:p.score??0,escaped:p.dashed===true,caught:p.caught===true,bonus:p.sackBonus??0}));
  return {code:raid.game.code,rounds:raid.game.round,events:raid.game.eventTrack.filter(Boolean),decisionsRecorded:rows.length,players,moves,cards,pass,decisions,known,estimated,lead};
}
