import {buildFairPlayerView} from "./fairPlayerView.js";
import {evaluateFairOptions, FAIR_STRATEGY_VERSION} from "./fairStrategy.js";
import {getActionDefByName} from "../../cards.js";

export function isFairBotMode(game,hostOptIn=false){return hostOptIn===true || game?.advisorMode==="fair";}

// Called only at DECISION with a fresh roster and an actual current-round
// Scent Check viewer/target flag. Only the matching permitted player is read.
export function authorizedBotScentObservations(game,me,players) {
  if(game?.phase!=="DECISION")return [];
  const allowed=(game.flagsRound?.scentChecks||[]).filter(c=>c?.viewerId===me.id&&typeof c.targetId==="string");
  return allowed.flatMap(c=>{
    const target=players.find(p=>p.id===c.targetId);
    if(!target||!["LURK","BURROW","HIDE","DASH"].includes(target.decision))return [];
    if(target.decisionRound!=null&&target.decisionRound!==game.round)return [];
    return [{source:"scentCheck",viewerId:me.id,targetId:target.id,decision:target.decision,round:game.round,observedAtMs:Number(target.decisionAtMs)||0}];
  });
}
export function selectFairBotOption(input) {
  const view=buildFairPlayerView(input);
  const style=["D","I"].includes(view.me.discProfile)?"aggressive":"defensive";
  const {options,information,estimatedDashers}=evaluateFairOptions(view,{style});
  const option=options[0]||null;
  // No raw data or hidden/admin metrics in the audit. Candidate score is a heuristic.
  const audit={advisorVersion:FAIR_STRATEGY_VERSION,style,information,estimatedDashers,
    chosenReason:option?.reason||"No legal candidate",
    candidateScores:options.map(o=>({choice:o.choice,cardName:o.cardName||null,params:o.params||{},score:o.score,risk:o.risk??null}))};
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
