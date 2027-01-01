import { TACTICS_VERSION,evaluateTactics } from "./academyTactics.js";
// Initial fair decision policy. Consumes ONLY the allow-listed FairPlayerView.
// Scores are heuristic expected-value proxies, not calibrated win probabilities.
import { getActionDefByName } from "../../cards.js";
import {discConfig,discScoutScore,discGain} from "./discPersonalities.js";
import { learnedDashProbability } from "./learningModel.js";
import { exitAware,comboAware } from "./outcomePolicy.js";
import { ACADEMY_VERSION,ACADEMY_POLICIES,academyPolicyOf,evaluateAcademy } from "./academyLookahead.js";
const COLORS=["RED","YELLOW","GREEN","BLUE"];
// Cache only within a frozen legal snapshot; human styles share identical samples.
const academyCache=new WeakMap();
const DRAW_EV=58/36; // 20 eggs*1 + 10 hens*2 + 6 prize hens*3
const STYLES={
  defensive:{risk:1.28,loot:0.94,info:1.22,attack:0.85},
  aggressive:{risk:0.82,loot:1.14,info:0.90,attack:1.2},
};
// Separate objectives in the experimental learning build. Do not invent a
// second recommendation when one legal move clearly dominates both objectives.
const LEARNING_STYLES={
  defensive:{risk:1.75,loot:.90,info:1.40,attack:.70,future:.84,forage:.96},
  aggressive:{risk:.94,loot:1.18,info:.94,attack:1.42,future:1.12,forage:1.08},
};
// DISC is a game-personality bias, not a hard restriction or a real-world diagnosis.
const SHIFT_GAIN_SCALE=0.75; // offline calibration knob
const SHIFT_PROFILES={
  D:{gain:.95,stay:.38,attack:1.00,team:.15,intel:.22,uncertain:.35,distance:.06},
  I:{gain:.90,stay:.42,attack:.65,team:.18,intel:.13,uncertain:.13,distance:.03},
  S:{gain:1.05,stay:.30,attack:.15,team:.65,intel:.30,uncertain:.40,distance:.06},
  C:{gain:1.10,stay:.18,attack:.45,team:.30,intel:.35,uncertain:.65,distance:.08},
};
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const avg=(xs)=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const others=v=>v.playersPublic.filter(p=>p.id!==v.me.id&&p.inYard);
const events=v=>v.nextEvent?.events||[];
const nextKnown=v=>v.nextEvent?.kind==="known";
const roundLeft=v=>Math.max(0,v.trackLength-v.eventCursor-1);
const percent=x=>Math.round(x*100)+"%";
const ranks=xs=>xs.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));

function checkView(v) {
  if(v?.modelVersion!=="fair-view-v1" || !Object.isFrozen(v) || "game" in v || "eventTrack" in v) throw new Error("Expected frozen FairPlayerView; raw game state is not allowed");
}
function unsafe(eventId,v,choice,who=v.me) {
  if(eventId==="ROOSTER_CROW" && v.roosterSeen>=2) return choice!=="DASH";
  if(eventId==="SHEEPDOG_PATROL") return choice==="DASH";
  if(choice==="DASH" || choice==="BURROW") return false;
  const den=who.denColor;
  if(eventId==="DOG_CHARGE"||eventId==="SECOND_CHARGE") return !v.flags.denImmune[den];
  if(eventId.startsWith("DEN_")) return eventId==="DEN_"+den&&!v.flags.denImmune[den];
  if(eventId==="MAGPIE_SNITCH") return who.id===v.leadFoxId;
  return false;
}
function risk(v,choice,dist=events(v),who=v.me) {
  return dist.length ? clamp(dist.reduce((sum,e)=>sum+(unsafe(e.eventId,v,choice,who)?e.probability:0),0)) : null;
}
function probability(v,eventId) {return events(v).find(e=>e.eventId===eventId)?.probability||0;}

// Smoothed priors from public past behavior, not currently queued decisions.
// An explicit authorized Scent Check observation is allowed at its recorded time.
export function predictOtherDash(v,p) {
  const obs=v.observedDecisions.filter(x=>x.targetId===p.id).sort((a,b)=>(b.source==="leadFox")-(a.source==="leadFox")||b.observedAtMs-a.observedAtMs)[0];
  if(obs) return obs.decision==="DASH"?1:0;
  const history=v.pastDecisions.filter(x=>x.playerId===p.id);
  const prior={D:.29,I:.24,S:.14,C:.19}[p.discProfile]??.22;
  const total=history.length;
  const dash=history.filter(x=>x.decision==="DASH").length;
  // Late raids increase cash-out pressure. Same-Den knowledge of Hidden Nest
  // is a behavioral cue (not a guarantee another player knows/uses it).
  const pressure=.07*v.roosterSeen + .18*(1-roundLeft(v)/Math.max(1,v.trackLength-1));
  const sharedBonus=nextKnown(v)&&events(v)[0]?.eventId==="HIDDEN_NEST"&&p.denColor===v.me.denColor?.toUpperCase()&&v.eventSlots[v.eventCursor]?.source?.toLowerCase().includes("scout") ? .16 : 0;
  const baseline=clamp((dash+3*prior)/(total+3)+pressure+sharedBonus,.04,.90);
  const profile=p.isBot===false?"H":p.discProfile||"B";
  return learnedDashProbability(v.learningModel,{profile,crows:v.roosterSeen,round:v.round,baseline}).probability;
}
function dashDistribution(v) {
  let d=[1];
  for(const p of others(v)) {
    const prob=predictOtherDash(v,p);
    const next=Array(d.length+1).fill(0);
    for(let i=0;i<d.length;i++){next[i]+=d[i]*(1-prob);next[i+1]+=d[i]*prob;}
    d=next;
  }
  return d;
}
function hiddenNestExpected(v) {
  return dashDistribution(v).reduce((s,w,n)=>s+w*Math.max(0,3-n),0);
}
function sackShare(v) {
  const escaped=v.playersPublic.filter(p=>p.id!==v.me.id&&p.dashed).length;
  const expectedActiveDash=others(v).reduce((s,p)=>s+predictOtherDash(v,p),0);
  // Current sack count is public; value is an estimate, not actual card values.
  const projectedOthers=Math.max(expectedActiveDash,others(v).length*.45);
  return v.sackCount*DRAW_EV/(1+escaped+projectedOthers);
}
function immediateOutcome(v,choice,config,dist=events(v)) {
  const r=risk(v,choice,dist);
  // Missing/contradictory knowledge must stay unknown. A conservative prior
  // is only used internally for ranking and is not exposed as a measured risk.
  const r0=r??(choice==="BURROW"?.12:.30);
  const future=Math.min(roundLeft(v),v.roosterSeen>=2?1.3:v.roosterSeen===1?2.8:4.05);
  const carry=v.me.lootPoints;
  const share=sackShare(v);
  const lossSilent=dist.find(e=>e.eventId==="SILENT_ALARM")?.probability||0;
  const lostLeadLoot=v.me.isLead&&choice!=="DASH"&&v.me.loot.length>=2
    ?lossSilent*v.me.loot.slice(-2).reduce((a,c)=>a+c.points,0):0;
  const pPaint=dist.find(e=>e.eventId==="PAINT_BOMB_NEST")?.probability||0;
  const bonus=choice==="DASH"?(dist.find(e=>e.eventId==="HIDDEN_NEST")?.probability||0)*
    Math.min(hiddenNestExpected(v),v.lootDeckCount)*DRAW_EV:0;
  const futureGain=choice==="DASH"?0:future*DRAW_EV*.82*config.loot*(config.future??1);
  const futureUncertainty=choice==="DASH"?0:Math.min(.30,.055*future+(v.roosterSeen===2?.07:0));
  const hideCost=choice==="BURROW"?.55+future*.32:0;
  const utility=(carry-lostLeadLoot+share*(1-pPaint)+bonus+futureGain)*Math.pow(1-clamp(r0),config.risk)*
    (1-futureUncertainty)-hideCost;
  return {score:utility,risk:r,bonus,share,reason:choice==="DASH"?
    "Buit veiligstellen als dit event ontsnappen toestaat; de Sack blijft onzeker.":
    choice==="BURROW"?"Bescherming benutten, maar je geeft de eenmalige noodrem op.":
    "Blijven levert kansen op nieuwe buit, met risico op verlies van je huidige score."};
}
function decisionCandidates(v,config,dist=events(v)) {
  const actions=["LURK","DASH",...(v.me.burrowRemaining>0?["BURROW"]:[])];
  const target=v.phase==="DECISION"&&v.flags.followTargetId?v.playersPublic.find(p=>p.id===v.flags.followTargetId&&p.inYard):null;
  if(!target||!dist.length)return actions.map(choice=>({key:choice,choice,kind:"DECISION",...immediateOutcome(v,choice,config,dist)}));
  const observed=v.observedDecisions.find(x=>x.targetId===target.id);
  const pd=predictOtherDash(v,target);
  const hideUsed=v.pastDecisions.some(x=>x.playerId===target.id&&x.decision==="BURROW");
  const ph=hideUsed?0:(1-pd)*Math.min(.5,.8*(risk(v,"LURK",dist,target)??.3));
  const forecast=observed?[{choice:observed.decision,probability:1}]:[{choice:"DASH",probability:pd},{choice:"BURROW",probability:ph},{choice:"LURK",probability:1-pd-ph}];
  return actions.map(choice=>{
    let score=0,catchRisk=0,bonus=0,share=0;
    for(const ev of dist){
      // Existing engine resolves the terminal third Crow before Follow the Tail.
      const options=ev.eventId==="ROOSTER_CROW"&&v.roosterSeen>=2?[{choice,probability:1}]:forecast;
      for(const f of options){
        if(!f.probability)continue;
        const out=immediateOutcome(v,f.choice,config,[{eventId:ev.eventId,probability:1}]),w=ev.probability*f.probability;
        score+=w*out.score;catchRisk+=w*(out.risk??.3);bonus+=w*out.bonus;share+=w*out.share;
      }
    }
    return {key:choice,choice,kind:"DECISION",score,risk:clamp(catchRisk),bonus,share,
      reason:"Follow the Tail: je eigen keuze is een terugvaloptie; je volgt normaal "+(target.name||"de gekozen vos")+(observed?" (keuze legaal waargenomen).":" (keuze geschat, niet bekend).")+(target.denColor!==v.me.denColor?" Andere Den geeft extra onzekerheid.":" Dezelfde Den garandeert geen gelijk doel.")};
  });
}
function informationValue(v,config) {
  const d=events(v);
  if(d.length<2)return 0;
  const before=Math.max(...decisionCandidates(v,config,d).map(x=>x.score));
  const after=d.reduce((s,e)=>s+e.probability*Math.max(...decisionCandidates(v,config,[{eventId:e.eventId,probability:1}]).map(x=>x.score)),0);
  return Math.max(0,after-before);
}
// Project the decision from current LEGAL information; this is a soft
// planning signal, not a queued decision or a forced exit.
function projectedExit(v,config){
  const options=decisionCandidates(v,config);
  const dash=options.find(x=>x.choice==="DASH");
  const stay=Math.max(...options.filter(x=>x.choice!=="DASH").map(x=>x.score));
  return !!dash&&dash.risk!==null&&dash.risk<=.20&&dash.score>stay+.20;
}
const bestDecisionUtility=(v,config)=>Math.max(...decisionCandidates(v,config).map(x=>x.score));
function moveCandidates(v,config) {
  if(!v.availability.move)return [];
  const c=[];
  const add=(choice,score,reason,params={})=>c.push({kind:"MOVE",key:choice+JSON.stringify(params),choice,score,risk:null,reason,params});
  if(v.lootDeckCount>0)add("SNATCH",DRAW_EV*config.loot,"Neem één buitkaart; directe eigen score zonder extra kaartinvestering.");
  if(v.actionDeckCount>0) {
    const hasProtection=v.me.hand.some(c=>["Den Signal","Burrow Beacon","Molting Mask","Mask Swap","Hold Still"].includes(c));
    const need=v.me.hand.length===0?1.4:v.me.hand.length<2?1.08:v.me.hand.length<=3&&!hasProtection&&roundLeft(v)>3?.98:v.me.hand.length<4?.62:.15;
    const time=(roundLeft(v)>1?1:.5)*(exitAware(v)&&projectedExit(v,config) ? .28 : 1);
    add("FORAGE",Math.min(2,v.actionDeckCount)*need*time*(config.forage??1),"Meer action cards geven tactische opties, maar kosten een MOVE.");
  }
  const availablePositions=Array.from({length:Math.max(0,v.trackLength-v.eventCursor)},(_,i)=>v.eventCursor+i)
    .filter(i=>!v.eventSlots[i]&&!v.flags.blockedScoutPositions.includes(i+1));
  if(!v.flags.scatter&&availablePositions.length) {
    const target=availablePositions[0];
    const value=target===v.eventCursor?informationValue(v,config):.3;
    const plannedCombo=comboAware(v)&&target===v.eventCursor?
      Math.min(.65,(v.me.hand.includes("Nose for Trouble")?.45:0)+(v.me.hand.some(c=>["Den Signal","Burrow Beacon","Mask Swap","Molting Mask"].includes(c))?.25:0)):0;
    const futureDiscount=exitAware(v)&&target!==v.eventCursor&&projectedExit(v,config) ? .25 : 1;
    const sameDen=others(v).filter(p=>p.denColor===v.me.denColor).length;
    const disc=discScoutScore(config,{value,teammates:sameDen,current:target===v.eventCursor,hasPrediction:v.me.hand.includes("Nose for Trouble"),hasProtection:v.me.hand.includes("Den Signal")});
    add("SCOUT",futureDiscount*config.info*(Math.min(value,1.8)+plannedCombo+.35+(v.me.lootPoints>=5?.25:0)+sameDen*.06)*disc.scale+disc.bonus,"Verken een nog onbekende positie; deel de kennis met je Den."+(plannedCombo? " Je hand biedt een nuttige combinatie met SCOUT.":""),{position:target+1});
  }
  // SHIFT is free in the fair strategy. Rank its strategic benefit against every
  // other MOVE; no hard cooldown, payment, minimum loot or per-raid quota.
  if(!v.flags.lockEvents&&!v.flags.lockHead&&roundLeft(v)>0) {
    const profile=SHIFT_PROFILES[v.me.discProfile]||SHIFT_PROFILES.C;
    const beforeDist=events(v), before=Math.max(...decisionCandidates(v,config,beforeDist).map(x=>x.score));
    const exposure=v.me.lootPoints+.5*sackShare(v)+1;
    const rivals=others(v).filter(p=>p.denColor!==v.me.denColor);
    const team=others(v).filter(p=>p.denColor===v.me.denColor);
    const intelCount=v.eventSlots.slice(v.eventCursor).filter(x=>x&&x.source!=="revealed").length;
    const riskChange=(who,dist)=>(risk(v,"LURK",beforeDist,who)??.3)-(risk(v,"LURK",dist,who)??.3);
    let best=null;
    for(let i=v.eventCursor+1;i<v.trackLength;i++){
      const slot=v.eventSlots[i];
      if(slot?.source==="revealed")continue;
      const dist=slot?[{eventId:slot.eventId,probability:1}]:(v.unseenEventEstimate?.events||[]);
      const after=Math.max(...decisionCandidates(v,config,dist).map(x=>x.score));
      const selfGain=after-before, stayGain=riskChange(v.me,dist)*exposure;
      const rivalPressure=-avg(rivals.map(p=>riskChange(p,dist)))*(2+.15*v.me.lootPoints);
      const teamSafety=avg(team.map(p=>riskChange(p,dist)))*(2+.15*v.me.lootPoints);
      const disruption=profile.intel*intelCount*(1+.2*team.length);
      const uncertainty=slot?0:profile.uncertain;
      const benefit=profile.gain*selfGain+profile.stay*stayGain+profile.attack*rivalPressure+profile.team*teamSafety;
      const score=SHIFT_GAIN_SCALE*benefit-disruption-uncertainty-profile.distance*(i-v.eventCursor)-.10;
      if(!best||score>best.score)best={i,score,selfGain,stayGain,rivalPressure,teamSafety,disruption,uncertainty,known:!!slot};
    }
    if(best)add("SHIFT",best.score,
      `Gratis SHIFT (${v.me.discProfile||"C"}): weeg veiligheid, druk op rivalen en verlies van SCOUT-kennis af tegen de andere MOVE-keuzes. ${best.known?"Doelpositie legaal bekend.":"Doelpositie onbekend; gebruik openbare kansverdeling."}`,
      {positions:[v.eventCursor+1,best.i+1],estimatedCost:0,expectedUtilityGain:best.selfGain,stayGain:best.stayGain,rivalPressure:best.rivalPressure,teamSafety:best.teamSafety,intelDisruption:best.disruption,uncertainty:best.uncertainty,discProfile:v.me.discProfile});
  }
  if(!c.length && !v.flags.scatter) {
    const repeat=Array.from({length:Math.max(0,v.trackLength-v.eventCursor)},(_,i)=>v.eventCursor+i)
      .find(i=>!v.flags.blockedScoutPositions.includes(i+1));
    if(repeat!==undefined)add("SCOUT",0,"Geen andere legale MOVE; controleer een beschikbare eventpositie.",{position:repeat+1});
  }
  return c;
}
const OPS_RESTRAINT_SCALE=1.0; // calibration knob; not a card limit
function futureCardValue(v,card,config){
  const horizon=Math.min(1,roundLeft(v)/5)*(v.roosterSeen>=2?.35:1);
  const protective=["Den Signal","Molting Mask","Mask Swap","Burrow Beacon"].includes(card);
  const base=protective?.82:card==="Nose for Trouble"?.55:card==="Pack Tinker"?.48:card==="Scent Check"?.42:.25;
  return horizon*base*(protective&&v.me.burrowRemaining===0?1.25:1)*(exitAware(v)&&projectedExit(v,config) ? .12 : 1);
}
function shuffledFuture(v) {
  const slots=v.eventSlots.slice(v.eventCursor),n=slots.length;
  if(n<2||v.flags.lockHead)return [];
  const unknown=slots.filter(x=>!x).length,weights=new Map();
  if(unknown&&!v.unseenEventEstimate?.events?.length)return [];
  for(const slot of slots.filter(Boolean))weights.set(slot.eventId,(weights.get(slot.eventId)||0)+1/n);
  for(const e of v.unseenEventEstimate?.events||[])weights.set(e.eventId,(weights.get(e.eventId)||0)+unknown/n*e.probability);
  return [...weights].map(([eventId,probability])=>({eventId,probability})).filter(x=>x.probability>0);
}
// Weigh a shuffle against an already committed own Nose prediction. The
// prediction is legal knowledge; the actual future event is not. A card can
// still be played manually. Only propose self-disruption if a net tactical
// improvement justifies forfeiting the expected bonus and known position.
function predictionShuffleTradeoff(v,config,mix) {
  const ids=v.flags.myPredictionIds||(v.flags.myPredictionId?[v.flags.myPredictionId]:[]);
  if(!ids.length||!v.lootDeckCount)return {allow:true,cost:0,note:''};
  const expected=(dist)=>dist.reduce((sum,e)=>sum+e.probability*Math.min(v.lootDeckCount,ids.filter(id=>id===e.eventId).length),0);
  const before=expected(events(v)),after=expected(mix);
  const cost=Math.max(0,before-after)*DRAW_EV*(config.loot??1);
  const certain=nextKnown(v)&&before>0;
  if(certain){
    const keep=Math.max(...decisionCandidates(v,config).map(x=>x.score));
    const change=mix.length?Math.max(...decisionCandidates(v,config,mix).map(x=>x.score)):-Infinity;
    if(change-keep<=cost+.35)return {allow:false,cost,note:'Bewaar Kick Up Dust: schudden brengt je bekende Nose for Trouble-voorspelling in gevaar zonder voldoende voordeel.'};
  }
  return {allow:true,cost,note:cost>0?' Let op: dit verzwakt je eigen Nose for Trouble-voorspelling en kan de extra buit kosten.':''};
}
function opsCandidates(v,config,allowPack=true) {
  if(!v.availability.actions)return [];
  const c=[{kind:"ACTIONS",key:"PASS",choice:"PASS",score:.30,risk:null,reason:"Bewaar een action card als spelen nu weinig voordeel heeft.",params:{}}];
  if(v.flags.opsLocked)return c;
  const rival=others(v);const nextRisk=risk(v,"LURK")??.30;
  const horizon=Math.min(1,roundLeft(v)/5)*(v.roosterSeen>=2?.35:1);
  // Marginal tactical gain competes with saved cards and future alternatives.
  // This remains soft: a second/third play can win whenever the benefit justifies it.
  const add=(card,gain,reason,params={})=>{
    gain=discGain(config,v,card,gain,params);
    const cost=OPS_RESTRAINT_SCALE*(config.opsReserve??1)*(.08+horizon*(.16/Math.max(1,v.me.hand.length)+.32*futureCardValue(v,card,config))+.14*v.me.actionsPlayedThisRound);
    c.push({kind:"ACTIONS",key:card+JSON.stringify(params),choice:"PLAY",cardName:card,score:gain-cost,risk:null,reason,params:{...params,tacticalGain:gain,reserveCost:cost}});
  };
  for(const cardName of new Set(v.me.hand)) {
    const def=getActionDefByName(cardName);
    if(!def||def.phase!=="ACTIONS")continue;
    const name=def.name;
    switch(def.id) {
      case "DEN_SIGNAL":{
        if(v.me.denColor&&!v.flags.denImmune[v.me.denColor]){
          const gain=probability(v,"DOG_CHARGE")+probability(v,"SECOND_CHARGE")+probability(v,"DEN_"+v.me.denColor);
          const shielded={...v,flags:{...v.flags,denImmune:{...v.flags.denImmune,[v.me.denColor]:true}}};
          const utilityGain=comboAware(v)?Math.max(0,bestDecisionUtility(shielded,config)-bestDecisionUtility(v,config))*1.15:gain*(v.me.lootPoints+2)*config.risk;
          const teamBenefit=comboAware(v)?gain*.25*others(v).filter(p=>p.denColor===v.me.denColor).length:0;
          add(name,utilityGain+teamBenefit,comboAware(v)?"Bescherm je Den als dit de beste vervolgkeuze werkelijk verbetert.":"Bescherm je Den tegen de toepasselijke vang-events.",{color:v.me.denColor});
        }break;
      }
      case "NOSE_FOR_TROUBLE":{
        const best=[...events(v)].sort((a,b)=>b.probability-a.probability||a.eventId.localeCompare(b.eventId))[0];
        if(best&&v.lootDeckCount>0&&!(v.flags.myPredictionIds||[v.flags.myPredictionId]).includes(best.eventId)){const prior=v.flags.myPredictionId?probability(v,v.flags.myPredictionId):0;add(name,(best.probability-prior)*DRAW_EV,"Voorspel of verbeter je eerdere voorspelling; een correcte voorspelling geeft eenmaal buit.",{eventId:best.eventId,known:nextKnown(v)});}
        break;
      }
      case "BURROW_BEACON":
        if(rival.length&&!v.flags.lockEvents&&roundLeft(v)>0)add(name,(nextKnown(v)&&nextRisk<.3?1.3:0.05)+(comboAware(v)&&nextKnown(v)&&(v.flags.myPredictionIds||[v.flags.myPredictionId]).includes(events(v)[0]?.eventId)? .65:0),"Zet een gunstige bekende Event Track vast tegen latere wissels.");
        break;
      case "HOLD_STILL":
        if(rival.length)add(name,nextKnown(v)&&nextRisk<.2?1.1:0.1,"Stop tegenreacties wanneer jouw positie al gunstig is.");break;
      case "KICK_UP_DUST":
        if(!v.flags.lockEvents&&!v.flags.lockHead&&roundLeft(v)>0){
          const trade=predictionShuffleTradeoff(v,config,shuffledFuture(v));
          if(!trade.allow){add(name,0,trade.note);const candidate=c[c.length-1];candidate.score=Math.min(candidate.score,.30-.65-trade.cost);candidate.deprioritized=true;break;}
          add(name,(nextKnown(v)&&nextRisk>.7?(v.me.lootPoints+1)*.28*config.risk:0.05)-trade.cost,"Verander een ongunstige bekende toekomstige track; na schudden is kennis niet meer zeker."+trade.note);
        }break;
      case "MOLTING_MASK":
        if(v.me.denColor){
          const gain=probability(v,"DEN_"+v.me.denColor);
          const loss=avg(COLORS.filter(x=>x!==v.me.denColor).map(c=>probability(v,"DEN_"+c)));
          add(name,(gain-loss)*(v.me.lootPoints+2)*config.risk,"Kleur veranderen kan de kwetsbaarheid voor een bekend Den-event verminderen.");
        }break;
      case "MASK_SWAP":
        if(v.me.denColor){
          const gain=probability(v,"DEN_"+v.me.denColor);
          for(const target of rival.filter(p=>p.denColor&&p.denColor!==v.me.denColor)){
            const loss=probability(v,"DEN_"+target.denColor);
            add(name,(gain-loss)*(v.me.lootPoints+2)*config.risk+Math.max(0,gain-loss)*config.attack,"Wissel met een vos met een minder kwetsbare Den.",{targetId:target.id});
          }
        }break;
      case "ALPHA_CALL":
        if(rival.length){const target=[...rival].sort((a,b)=>predictOtherDash(v,a)-predictOtherDash(v,b)||a.id.localeCompare(b.id))[0];
          const p=probability(v,"MAGPIE_SNITCH");
          add(name,p*(v.me.isLead?(v.me.lootPoints+2)*config.risk:2*config.attack),"Verplaats het Lead-risico; kies een concurrent die vermoedelijk blijft.",{targetId:target.id});
        }break;
      case "SCENT_CHECK":
        // Lead already has access to committed choices. Duplicate scent checks
        // of a target add no information. A bot can wait for its target to commit.
        if(!v.me.isLead){
          const targets=rival.filter(p=>!v.flags.myScentTargets.includes(p.id));
          for(const target of targets){const q=predictOtherDash(v,target),uncertainty=4*q*(1-q);
            add(name,(.18+probability(v,"HIDDEN_NEST")*1.5)*uncertainty/(1+.5*v.flags.myScentTargets.length),
              "Wacht op de definitieve keuze van deze vos; vooral waardevol als DASH-deling relevant is.",{targetId:target.id});
          }
        }break;
      case "FOLLOW_THE_TAIL": {
        // A forced choice cannot beat a freely chosen best decision on the
        // same legal information. Same Den reduces differential danger but
        // does not guarantee shared objectives, protection, or HIDE budget.
        // Rank the cost of surrendering choice explicitly; no blind following.
        if(!v.flags.followTargetId)for(const target of rival){
          const sameDen=target.denColor===v.me.denColor;
          const relativeRisk=Math.max(0,(risk(v,"LURK")??.3)-(risk(v,"LURK",events(v),target)??.3));
          add(name,-.12-(sameDen?0:.40)-relativeRisk*(v.me.lootPoints+1),
            sameDen?"Zelfde Den, maar buit, HIDE en ontsnappingsdoel kunnen verschillen. Een vrije eigen beslissing heeft de voorkeur.":"Andere Den: volg niet blind; het doel kan veilig blijven terwijl jij wordt gepakt.",{targetId:target.id,sameDen});
        }break;
      }
      case "PACK_TINKER": {
        if(!allowPack)break;
        const baseline=opsCandidates(v,config,false);
        const bestFor=(nm,options)=>Math.max(0,...options.filter(x=>x.cardName===nm).map(x=>x.score-.30));
        for(const give of new Set(v.me.hand.filter(n=>n!=="Pack Tinker"))){
          const giveValue=bestFor(give,baseline)+futureCardValue(v,give,config);
          for(const take of v.publicDiscard.filter(x=>x.name!==give&&x.name!=="Pack Tinker"&&getActionDefByName(x.name))){
            const hand=[...v.me.hand];hand.splice(hand.indexOf("Pack Tinker"),1);hand[hand.indexOf(give)]=take.name;
            const candidateView={...v,me:{...v.me,hand,actionsPlayedThisRound:v.me.actionsPlayedThisRound+1}};
            const after=opsCandidates(candidateView,config,false);
            const takeValue=bestFor(take.name,after)+futureCardValue(v,take.name,config);
            add(name,takeValue-giveValue,"Ruil een minder bruikbare kaart voor aantoonbaar meer tactische of toekomstige waarde.",{giveName:give,takeUid:take.uid,takeName:take.name});
          }
        }break;
      }
      case "SCATTER":case "NO_GO_ZONE":
        // MOVE already completed in this phase; not a worthwhile default use.
        break;
      default: break;
    }
  }
  return c;
}
export function evaluateFairOptions(view,{style="defensive",discProfile=null}={}) {
  checkView(view);
  const styles=view.learningModel?LEARNING_STYLES:STYLES;
  const config=discConfig(styles[style]||styles.defensive,discProfile);
  let candidates=[];
  if(view.phase==="MOVE")candidates=moveCandidates(view,config);
  if(view.phase==="ACTIONS")candidates=opsCandidates(view,config);
  if(view.phase==="DECISION"&&view.availability.decision)candidates=decisionCandidates(view,config);
  if(view.academyVersion===ACADEMY_VERSION&&view.phase==="DECISION"&&candidates.length){
    const rollouts=academyCache.has(view)?academyCache.get(view):evaluateAcademy(view,candidates.map(x=>x.choice),predictOtherDash);
    academyCache.set(view,rollouts);
    if(rollouts){
      const policy=ACADEMY_POLICIES[academyPolicyOf(view.academyPolicy)];
      const penalty=style==="defensive"?policy.defensivePenalty:policy.aggressivePenalty;
      candidates=candidates.map(x=>{
        const sim=rollouts.options.find(y=>y.choice===x.choice);
        if(!sim)return x;
        const riskPenalty=penalty*sim.captureRisk;
        // Blend provisional rollout estimates with current validated heuristic.
        // A terminal direct risk of 100% is never preferred over a safe exit.
        const competitive=style==="aggressive"?((policy.winWeight||0)*sim.win+(policy.upsideWeight||0)*sim.upside):0;
        const certain=view.nextEvent.kind==="known";
        const blend=policy.blend*(policy.activation==="late"?(view.roosterSeen>=2?1:.04):
          policy.activation==="informed"?(certain?1:view.roosterSeen>=2?.65:.04):
          policy.activation==="selective"?(view.roosterSeen>=2?1:certain?.70:style==="aggressive"?.12:.35):1);
        const score=blend*(sim.score-riskPenalty+competitive)+(1-blend)*x.score;
        return {...x,score:sim.immediateRisk===1?-100:score,risk:sim.immediateRisk,
          academy:{samples:rollouts.samples,expectedScore:sim.score,captureRisk:sim.captureRisk,winShare:sim.win,upside:sim.upside},reason:
          x.reason+" Academy: "+rollouts.samples+" mogelijke toekomsten, gemiddeld "+sim.score.toFixed(1)+" eindpunten (modelschatting)."};
      });
    }
  }
  if(view.academyTacticsVersion===TACTICS_VERSION&&["MOVE","ACTIONS"].includes(view.phase)&&candidates.length){
    const futureConfig=v=>discConfig(styles[discProfile?(["D","I"].includes(v.me.discProfile)?"aggressive":"defensive"):style]||styles.defensive,discProfile?v.me.discProfile:null);
    const result=evaluateTactics(view,candidates,{ops:(v,allow)=>opsCandidates(v,futureConfig(v),allow),decisions:v=>decisionCandidates(v,futureConfig(v)),predict:predictOtherDash},{style,policyId:view.academyTacticsPolicy});
    if(result){
      const anchor=candidates.find(x=>x.key===result.anchor);
      candidates=candidates.map(o=>{
        const sim=result.options.find(x=>x.key===o.key);if(!sim)return o;
        const projection=(anchor?.score??0)+sim.delta;
        // Marginal final-score gain competes with saved cards and the incumbent
        // DISC utility. Scores for unexpanded legal moves remain comparable.
        const cost=o.choice==="PLAY"?.20:0;
        const score=(1-result.blend)*o.score+result.blend*(projection-cost);
        const plan=sim.followUp&&sim.followRate>=.35&&sim.comboGain>.10?(" Mogelijke vervolgkaart(en): "+sim.followUp+" (indien de situatie en beurt het toelaten)."):"";
        return {...o,score,tactics:{samples:sim.samples,expectedScore:sim.expectedScore,captureRisk:sim.captureRisk,winShare:sim.winShare,delta:sim.delta,followUp:sim.followUp,followRate:sim.followRate,comboGain:sim.comboGain},reason:o.reason+" Academy: "+sim.samples+" scenario's, gemiddeld "+sim.expectedScore.toFixed(1)+" eindpunten (modelschatting)."+plan};
      });
    }
  }
  // All options are produced using legal-view inputs. Final transaction still revalidates.
  return {phase:view.phase,style,information:view.nextEvent.kind,estimatedDashers:others(view).reduce((s,p)=>s+predictOtherDash(view,p),0),options:ranks(candidates)};
}
export function explainOption(v,x) {
  if(!x)return "Geen actie beschikbaar in deze fase.";
  if(x.kind==="DECISION") {
    const riskLine=x.risk===null?"Vangrisico onbekend.":"Geschat direct vangrisico: "+percent(x.risk)+".";
    return x.reason+" "+riskLine+(x.bonus>0?" Verwachte Hidden Nest-buit ongeveer "+x.bonus.toFixed(1)+" punten.":"");
  }
  return x.reason;
}
export const FAIR_STRATEGY_VERSION="fair-heuristic-v5";

export const fairStrategyVersion=view=>view?.academyTacticsVersion===TACTICS_VERSION&&["MOVE","ACTIONS"].includes(view.phase)?TACTICS_VERSION:view?.academyVersion===ACADEMY_VERSION?ACADEMY_VERSION:view?.outcomeVariant?"fair-heuristic-v7-experiment":view?.learningModel?"fair-heuristic-v6-learning":FAIR_STRATEGY_VERSION;
