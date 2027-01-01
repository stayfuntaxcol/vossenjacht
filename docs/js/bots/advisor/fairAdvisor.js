// Human hint adapter for the same fair decision core that bots will consume.
import { buildFairPlayerView } from "../core/fairPlayerView.js";
import { evaluateFairOptions, explainOption, fairStrategyVersion } from "../core/fairStrategy.js";
import { getEventById } from "../../cards.js";

function label(v,o) {
  if(!o)return "WACHT";
  if(o.kind==="ACTIONS"&&o.choice==="PLAY") {
    const target=v.playersPublic.find(p=>p.id===o.params?.targetId)?.name;
    const event=o.params?.eventId?getEventById(o.params.eventId)?.title:null;
    return "Speel: "+o.cardName+(o.params?.giveName&&o.params?.takeName?": "+o.params.giveName+" ↔ "+o.params.takeName:target?" → "+target:o.params?.color?" → "+o.params.color:event?" → "+event:"");
  }
  if(o.choice==="SCOUT")return "SCOUT "+o.params.position;
  if(o.choice==="SHIFT")return "SHIFT "+o.params.positions.join(" ↔ ");
  return o.choice;
}
function riskLabel(o) {return o?.risk==null?"ONBEKEND":o.risk>=.55?"HOOG":o.risk>=.2?"MIDDEL":"LAAG";}
function section(v,ranked,style) {
  const best=ranked.options[0],alt=ranked.options[1];
  return {pick:label(v,best),riskLabel:riskLabel(best),bullets:[
    explainOption(v,best),
    ...(alt?[(alt.kind==="ACTIONS"&&alt.choice==="PLAY"&&alt.score<.15?"Niet aanbevolen: ":"Alternatief: ")+label(v,alt)+". "+(v.learningModel?explainOption(v,alt):alt.reason)]:[]),
    ...(v.learningModel?[style==="defensive"?"Doel: buit behouden, risico beperken en zekerheid zoeken.":"Doel: meer buit en tactisch voordeel, met afgewogen extra risico."]:[]),
  ]};
}
// The player cache historically retained only ACTIONS. Keep a separate,
 // allow-listed decision-history stream for the fair view. Timing visibility
 // is enforced by buildFairPlayerView, not by reading raw private choices.
export function collectAdvisorDecisionRows(rows) {
  return (Array.isArray(rows)?rows:[]).flatMap(e=>{
    const playerId=e?.playerId||e?.actorId;
    const round=Number(e?.round);
    if(e?.phase!=="DECISION"||typeof e.choice!=="string"||!e.choice.startsWith("DECISION_")||typeof playerId!=="string"||!Number.isSafeInteger(round)||round<1)return [];
    return [{round,phase:"DECISION",playerId,choice:e.choice}];
  });
}
export function getFairAdvisorHint(input) {
  const v=buildFairPlayerView(input);
  const a=evaluateFairOptions(v,{style:"defensive"}), b=evaluateFairOptions(v,{style:"aggressive"});
  const def=section(v,a,"defensive"),agg=section(v,b,"aggressive");
  const known=v.nextEvent.kind==="known";
  const name=known?getEventById(v.nextEvent.events[0].eventId)?.title:null;
  const commonBullets=[
    ...(v.phase==="ACTIONS"&&a.options.some(o=>o.cardName==="Kick Up Dust"&&o.deprioritized)&&b.options.some(o=>o.cardName==="Kick Up Dust"&&o.deprioritized)?["Nose for Trouble is actief voor de bekende kaart. Bewaar Kick Up Dust; schudden brengt je eigen bonus in gevaar."]:[]),
    "Ronde "+v.round+" • "+v.phase+" • Den "+(v.me.denColor||"onbekend"),
    known?"Volgende kaart: "+(name||"legaal verkend")+" (geldig bekende positie).":
      "Volgende kaart: onbekend. Advies op basis van "+(v.nextEvent.events.length?"een schatting uit de openbare kaartverdeling.":"onvolledige kennis; wees voorzichtig."),
    "Eigen buit: "+v.me.lootPoints+" punten; HIDE "+(v.me.burrowRemaining?"beschikbaar":"verbruikt")+".",
    ...(v.me.isLead&&["DECISION","REVEAL"].includes(v.phase)?["Lead Fox: "+v.observedDecisions.filter(x=>x.source==="leadFox").length+" vastgelegde keuzes van andere vossen bekend."]:[]),
    ...(v.phase==="DECISION"&&v.flags.followTargetId?[`Follow the Tail: je uiteindelijke keuze kan worden overgenomen van ${v.playersPublic.find(p=>p.id===v.flags.followTargetId)?.name||"de gekozen vos"}. ${v.playersPublic.find(p=>p.id===v.flags.followTargetId)?.denColor===v.me.denColor?"Zelfde Den, maar jullie HIDE/buit/doel kunnen verschillen.":"Andere Den: diens veilige keuze kan voor jou gevaarlijk zijn."}`]:[]),
    ...(v.learningModel?[
      "Leerprofiel: "+v.learningModel.raids+" afgeronde RAIDs, "+v.learningModel.observations+" keuzes; voorspellingen blijven schattingen.",
      ...(v.learningSource==="central"?["Centraal gevalideerd profiel, revisie "+v.learningRevision+(v.learningRevision===0?" (startmodel, nog geen promotie).":".")]:[]),
      ...(a.options[0]?.key&&a.options[0].key===b.options[0]?.key?["Beide speelstijlen kiezen hier dezelfde beste optie. Een andere keuze is geen automatisch beter offensief of defensief advies."]:[]),
    ]:[]),
    ...(v.outcomeVariant?["Strategieproef: "+(v.outcomeVariant==="exit-aware"?"ontsnapping meewegen vóór het verzamelen van kaarten.":v.outcomeVariant==="combo-aware"?"combinaties alleen met legale informatie plannen.":"ontsnapping en kaartcombinaties samen wegen.")]:[]),
    ...(a.options[0]?.tactics?["Academy: "+a.options[0].tactics.samples+" mogelijke toekomsten met MOVE en Action Cards; vervolgkaarten zijn voorwaardelijk en worden niet automatisch gespeeld."]:[]),
    ...(a.options[0]?.academy?["Academy: "+a.options[0].academy.samples+" gesimuleerde mogelijke toekomsten; geen inzage in verborgen kaarten. Toekomstige acties zijn benaderingen."]:[]),
    "Kansberekeningen zijn eerste modelinschattingen, geen garanties.",
  ];
  return {
    version:fairStrategyVersion(v),phase:v.phase,
    title:v.phase+" • eerlijke Advisor",risk:def.riskLabel,
    commonBullets,def,agg,
    bullets:[...commonBullets,"DEFENSIEF: "+def.pick,...def.bullets,"AANVALLEND: "+agg.pick,...agg.bullets],
    alternatives:[],
    debug:{modelVersion:v.modelVersion,informationKind:v.nextEvent.kind,estimatedOtherDashers:a.estimatedDashers},
  };
}
