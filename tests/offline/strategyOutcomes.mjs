// Retrospective observations, not causal estimates. Final score is a label, never
// a pre-decision feature. One row per player per RAID prevents counting their
// final score multiple times for repeating the same combination.
const cleanMove=c=>c?.startsWith("MOVE_SCOUT")?"SCOUT":c?.startsWith("MOVE_SNATCH")?"SNATCH":c?.startsWith("MOVE_FORAGE")?"FORAGE":c?.startsWith("MOVE_SHIFT")?"SHIFT":null;
const time=a=>Number.isFinite(a.at)?a.at:typeof a.createdAt==="string"?Date.parse(a.createdAt):Number(a.createdAt?.seconds)*1000+Number(a.createdAt?.nanoseconds||0)/1e6;
const PROTECTION=new Set(["Den Signal","Mask Swap","Molting Mask"]);
export function strategyOutcomeRows(raid){
  if(raid?.game?.status!=="finished"||raid.game.phase!=="END")return [];
  const players=raid.players||[],max=Math.max(...players.map(p=>Number(p.score??0))),ties=players.filter(p=>p.score===max).length,byPlayer=new Map();
  for(const a of [...(raid.actions||[])].sort((a,b)=>(time(a)||0)-(time(b)||0)||String(a.id).localeCompare(String(b.id)))){
    if(!a?.playerId||a.kind==="OPS_SNAPSHOT"||!Number.isSafeInteger(a.round)||a.round<1||raid.game.eventRevealed?.[a.round-1]!==true)continue;
    const turns=byPlayer.get(a.playerId)||new Map(),r=turns.get(a.round)||{move:null,cards:[],decision:null};
    if(a.phase==="MOVE"){const m=cleanMove(a.choice);if(m)r.move=m;}
    if(a.phase==="ACTIONS"&&a.choice?.startsWith("ACTION_")&&a.choice!=="ACTION_PASS")r.cards.push(a.choice.slice(7));
    if(a.phase==="DECISION"&&["DECISION_DASH","DECISION_LURK","DECISION_BURROW","DECISION_HIDE"].includes(a.choice))r.decision=a.choice;
    turns.set(a.round,r);byPlayer.set(a.playerId,turns);
  }
  return players.flatMap(p=>{
    const rounds=byPlayer.get(p.id);
    if(!rounds||!Number.isFinite(p.score))return [];
    const features=new Set(),counts={scout:0,snatch:0,forage:0,shift:0,cards:0,moves:0,rounds:rounds.size};
    for(const r of rounds.values()){
      if(r.move){counts.moves++;counts[r.move.toLowerCase()]++;}
      counts.cards+=r.cards.length;
      const has=c=>r.cards.includes(c),protect=r.cards.some(c=>PROTECTION.has(c));
      if(r.move==="SCOUT"&&has("Nose for Trouble"))features.add("SCOUT → Nose for Trouble");
      if(r.move==="SCOUT"&&has("Burrow Beacon"))features.add("SCOUT → Burrow Beacon");
      if(r.move==="SCOUT"&&protect)features.add("SCOUT → protection");
      if(has("Pack Tinker")&&r.cards.some((c,i)=>PROTECTION.has(c)&&i>r.cards.indexOf("Pack Tinker")))features.add("Pack Tinker → protection");
      if(r.cards.length>1)features.add("Multiple Action Cards");
      if(r.move==="FORAGE"&&r.decision==="DECISION_DASH")features.add("FORAGE → DASH");
      if(has("Pack Tinker")&&r.decision==="DECISION_DASH")features.add("Pack Tinker → DASH");
      if(has("Nose for Trouble")&&r.cards.indexOf("Kick Up Dust")>r.cards.indexOf("Nose for Trouble"))features.add("Nose for Trouble → Kick Up Dust");
    }
    return [{bot:p.isBot===true,score:p.score,winShare:p.score===max&&ties?1/ties:0,caught:p.caught===true,escaped:p.dashed===true,features:[...features],counts}];
  });
}
export function summarizeStrategyOutcomes(raids) {
  const rows=raids.flatMap(strategyOutcomeRows), features=[...new Set(rows.flatMap(r=>r.features))].sort();
  const summarize=rs=>({players:rs.length,meanScore:rs.length?rs.reduce((s,r)=>s+r.score,0)/rs.length:null,winShare:rs.length?rs.reduce((s,r)=>s+r.winShare,0)/rs.length:null,
    captureRate:rs.length?rs.filter(r=>r.caught).length/rs.length:null});
  return {method:"Associations only, one observation per player-RAID; repeated players and common RAID conditions mean observations are not independent.",
    raids:raids.length,overall:summarize(rows),bot:summarize(rows.filter(r=>r.bot)),human:summarize(rows.filter(r=>!r.bot)),features:Object.fromEntries(features.map(f=>[f,{with:summarize(rows.filter(r=>r.features.includes(f))),without:summarize(rows.filter(r=>!r.features.includes(f)))}]))};
}
