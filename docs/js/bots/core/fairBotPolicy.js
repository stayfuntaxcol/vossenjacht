import {buildFairPlayerView,orderLeadLast} from "./fairPlayerView.js";
import {evaluateFairOptions, fairStrategyVersion} from "./fairStrategy.js";
import {getActionDefByName} from "../../cards.js";
import {DISC_POLICY_VERSION,isDiscProfile} from "./discPersonalities.js";

export function isFairBotMode(game,hostOptIn=false){return hostOptIn===true || game?.advisorMode==="fair";}

// Called only at DECISION with a fresh roster and an actual current-round
// Scent Check viewer/target flag. Only the matching permitted player is read.
export function authorizedBotScentObservations(game,me,players) {
  if(game?.phase!=="DECISION")return [];
  const allowed=(game.flagsRound?.scentChecks||[]).filter(c=>c?.viewerId===me.id&&typeof c.targetId==="string");
  return allowed.flatMap(c=>{
    const target=players.find(p=>p.id===c.targetId);
    if(!target||!["LURK","BURROW","HIDE","DASH"].includes(target.decision))return [];
    if(target.decisionRound!==game.round)return [];
    return [{source:"scentCheck",viewerId:me.id,targetId:target.id,decision:target.decision,round:game.round,observedAtMs:Number(target.decisionAtMs)||0}];
  });
}
// No fixed DECISION order. Prefer bots with no outstanding authorized Scent
// target. If bots wait on each other, break the cycle. If a target is a human,
// the live scheduler can offer a short grace period instead of blocking forever.
// The scheduler reads only whether the selected target has committed, not their choice.
export function chooseFairDecisionActor(game,eligible,roster,{allowHumanFallback=false}={}) {
  const ordered=orderLeadLast(game,eligible,roster);
  const pending=p=>(game.flagsRound?.scentChecks||[])
    .filter(x=>x?.viewerId===p.id&&typeof x.targetId==="string")
    .map(x=>roster.find(t=>t.id===x.targetId))
    .filter(t=>t&&t.inYard!==false&&!t.dashed&&!t.caught&&t.decisionRound!==game.round);
  const ready=ordered.find(p=>pending(p).length===0);
  if(ready)return ready;
  const breakBotCycle=ordered.find(p=>pending(p).every(t=>t.isBot===true));
  return breakBotCycle||(allowHumanFallback?ordered[0]||null:null);
}
export function selectFairBotOption(input) {
  const view=buildFairPlayerView(input);
  const style=["D","I"].includes(view.me.discProfile)?"aggressive":"defensive";
  const discProfile=input.game?.advisorDiscVersion===DISC_POLICY_VERSION&&isDiscProfile(view.me.discProfile)?view.me.discProfile:null;
  const {options,information,estimatedDashers}=evaluateFairOptions(view,{style,discProfile});
  const option=options[0]||null;
  // No raw data or hidden/admin metrics in the audit. Candidate score is a heuristic.
  const audit={advisorVersion:fairStrategyVersion(view),style,information,estimatedDashers,...(discProfile?{discPolicy:DISC_POLICY_VERSION,discProfile}:{}),
    ...(view.outcomeVariant?{outcomeVariant:view.outcomeVariant}:{}),
    ...(option?.academy?{academyVersion:view.academyVersion,academyPolicy:view.academyPolicy,academySamples:option.academy.samples}:{}),
    ...(option?.tactics?{academyTacticsVersion:view.academyTacticsVersion,academyTacticsPolicy:view.academyTacticsPolicy,academyTacticsSamples:option.tactics.samples}:{}),
    ...(view.learningModel?{learningVersion:view.learningModel.version,learningRaids:view.learningModel.raids,learningObservations:view.learningModel.observations,learningSource:view.learningSource,learningRevision:view.learningRevision}:{}),
    observedCurrentDecisions:view.observedDecisions.map(({targetId,decision,source})=>({targetId,decision,source})),
    chosenReason:option?.reason||"No legal candidate",
    candidateScores:options.map(o=>({choice:o.choice,cardName:o.cardName||null,params:o.params||{},score:o.score,risk:o.risk??null,...(o.academy?{academy:o.academy}:{}),...(o.tactics?{tactics:o.tactics}:{})}))};
  return {option,audit};
}
export function botOpsPlayFromOption(option) {
  if(option?.choice!=="PLAY"||!option.cardName)return null;
  const def=getActionDefByName(option.cardName);
  if(!def)return null;
  return {name:def.name,actionId:def.id,...(option.params||{})};
}
// Capture only decisions that appeared publicly after the event was actually revealed.
// Dedupe memory; no new Firebase read or write.
export function rememberPublicBotHistory(previous,game,players) {
  if(!game||!["REVEAL","END"].includes(game.phase))return previous;
  const pos=Number.isInteger(game.pendingReveal?.pos)?game.pendingReveal.pos:Number(game.eventIndex)-1;
  if(game.eventRevealed?.[pos]!==true)return previous;
  const r=Number(game.round);
  if(!Number.isInteger(r)||r<=0)return previous;
  const out=new Map(previous.map(a=>[a.round+":"+a.playerId,a]));
  for(const p of players) {
    if(!p?.id||!["LURK","BURROW","HIDE","DASH"].includes(p.decision))continue;
    if(p.decisionRound!=null&&p.decisionRound!==r)continue;
    const k=r+":"+p.id;
    if(!out.has(k))out.set(k,{round:r,phase:"DECISION",playerId:p.id,choice:"DECISION_"+(p.decision==="HIDE"?"BURROW":p.decision)});
  }
  return [...out.values()];
}
