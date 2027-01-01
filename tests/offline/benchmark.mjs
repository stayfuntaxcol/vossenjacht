import {fileURLToPath} from "node:url";
import {emptyLearningModel,normalizeLearningModel} from "../../docs/js/bots/core/learningModel.js";
import {getFirestore,resetMemory,seed,read,readCollection} from "../support/memory-firestore.mjs";
import {executeBotJob} from "../../docs/js/bots/botRunner.js";
import {resolveAfterReveal} from "../../docs/js/engine.js";
import {rememberPublicBotHistory,chooseFairDecisionActor} from "../../docs/js/bots/core/fairBotPolicy.js";
import {resolveLeadFoxId} from "../../docs/js/bots/core/fairPlayerView.js";
import {nextLeadFox} from "../../docs/js/bots/core/leadRotation.js";
import {tacticsLobbyFields} from "../../docs/js/bots/core/academyTactics.js";
import {academyLobbyFields} from "../../docs/js/bots/core/academyLookahead.js";
import {discLobbyFields} from "../../docs/js/bots/core/discPersonalities.js";

const db=getFirestore(),gameId="synthetic",base="games/"+gameId,playerPath=id=>base+"/players/"+id;
const active=p=>p.inYard!==false&&!p.dashed&&!p.caught;
const ordered=()=>readCollection(base+"/players").sort((a,b)=>a.joinOrder-b.joinOrder);
function rng(seedValue){let z=seedValue>>>0;return ()=>{z=(z+0x6D2B79F5)|0;let t=z;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const flags=()=>({lockEvents:false,lockHead:false,scatter:false,denImmune:{},noPeek:false,noPeekAll:false,predictions:[],opsLocked:false,followTail:{},scentChecks:[],holdStill:{}});
// Mirror the current host deck construction and leading order; the actual
// bot runner and engine perform all MOVE/OPS/DECISION and reveal effects.
function startingWorld(seedValue,n){
  const r=rng(seedValue);
  const defs={"Molting Mask":4,"Scent Check":3,"Follow the Tail":3,"Scatter!":3,"Den Signal":3,"Alpha Call":3,"No-Go Zone":2,"Hold Still":2,"Kick Up Dust":3,"Pack Tinker":3,"Mask Swap":2,"Nose for Trouble":3,"Burrow Beacon":2};
  let actionDeck=shuffle(Object.entries(defs).flatMap(([name,count])=>Array.from({length:count},()=>({name}))),r);
  let lootDeck=shuffle([["Egg",1,20],["Hen",2,10],["Prize Hen",3,6]].flatMap(([t,v,count])=>Array.from({length:count},()=>({t,v}))),r);
  const pick=a=>a[Math.floor(r()*a.length)];
  const leadPenalty=pick(["MAGPIE_SNITCH","SILENT_ALARM"]),second=pick(["SECOND_CHARGE","PAINT_BOMB_NEST"]);
  const pool=shuffle(["DEN_RED","DEN_BLUE","DEN_GREEN","DEN_YELLOW","HIDDEN_NEST","ROOSTER_CROW","ROOSTER_CROW","ROOSTER_CROW"],r);
  const track=Array(12).fill(null);track[0]="SHEEPDOG_PATROL";
  track[pick([1,2,3,4,5])]="DOG_CHARGE";track[pick([6,7,8,9,10,11])]=second;
  const slots=[5,6,7,8,9,10,11].filter(i=>track[i]===null);track[pick(slots)]=leadPenalty;
  let j=0;for(let i=0;i<track.length;i++)if(track[i]===null)track[i]=pool[j++];
  const colors=["RED","GREEN","BLUE","YELLOW"];const offset=Math.floor(r()*colors.length);
  const players=Array.from({length:n},(_,i)=>({id:"seat"+i,name:"Seat "+(i+1),isBot:true,color:colors[(i+offset)%4],den:colors[(i+offset)%4],joinOrder:i,inYard:true,dashed:false,caught:false,burrowUsedThisRaid:false,decision:null,hand:[actionDeck.pop(),actionDeck.pop(),actionDeck.pop()],loot:[]}));
  const sack=[lootDeck.pop()],leadIndex=Math.floor(r()*n);
  return {game:{status:"raid",phase:"MOVE",round:0,raidStarted:true,botsEnabled:true,currentEventId:null,eventTrack:track,eventRevealed:track.map(()=>false),eventTrackVersion:0,eventIndex:0,roosterSeen:0,raidEndedByRooster:false,actionDeck,lootDeck,sack,sackRemainderSeed:Math.floor(r()*0x100000000),flagsRound:flags(),leadIndex,leadFoxId:players[leadIndex].id,denIntel:{},actionDiscard:[],actionDiscardPile:[],movedPlayerIds:[],opsTurnOrder:[],opsTurnIndex:0,opsConsecutivePasses:0},players};
}
export async function runRaid(seedValue,n,fair,options={}){
  const world=startingWorld(seedValue,n);
  Object.assign(world.game,discLobbyFields(options.discEnabled===true),academyLobbyFields(options.academyEnabled===true),tacticsLobbyFields(options.tacticsEnabled===true));
  if(options.tacticsEnabled){world.game.advisorTacticsPolicy=options.tacticsPolicy||"measured";if(!options.applyAll)world.game.advisorTacticsExperimentSeat=options.focalSeat;}
  if(options.academyEnabled)world.game.advisorAcademyPolicy=options.academyPolicy||"balanced";
  if(options.academyEnabled&&!options.applyAll)world.game.advisorAcademyExperimentSeat=options.focalSeat;
  if(options.learning){
    Object.assign(world.game,{advisorLearningEnabled:true,advisorLearningModel:normalizeLearningModel(options.learningModel)||emptyLearningModel(),advisorLearningSource:"local"});
  }
  if(options.incumbentVariant){
    Object.assign(world.game,{advisorOutcomeEnabled:true,advisorOutcomeProfile:{revision:1,policies:{[n]:options.incumbentVariant}}});
  }
  if(options.variant){
    Object.assign(world.game,{advisorOutcomeEnabled:true,advisorOutcomeVariant:options.variant,advisorOutcomeExperimentSeat:options.applyAll?null:options.focalSeat});
  }
  resetMemory();seed(base,world.game);for(const {id,...p} of world.players)seed(playerPath(id),p);
  const originalRandom=Math.random,originalNow=Date.now;
  Math.random=rng(seedValue^0xA341316C);let t=1700000000000;Date.now=()=>t;
  let history=[],error=null;
  const job=async(kind,id)=>{t+=5000;await executeBotJob({kind,db,gameId,botId:id,latestPlayers:ordered(),hostOptIn:fair,publicHistory:history});};
  try{
    for(let round=1;round<=12;round++){
      let g=read(base);if(g.status==="finished")break;
      const yard=ordered().filter(active);if(!yard.length)throw Error("No yard players before round "+round);
      const {leadIndex,leadFoxId}=nextLeadFox(g,ordered());
      seed(base,{...g,status:"round",round,phase:"MOVE",currentEventId:null,pendingReveal:null,movedPlayerIds:[],opsTurnOrder:[],opsTurnIndex:0,opsConsecutivePasses:0,opsHoldUntilMs:0,discardThisRoundActionIds:[],flagsRound:flags(),leadIndex,leadFoxId});
      for(const p of yard){await job("MOVE",p.id);if(!read(base).movedPlayerIds.includes(p.id))throw Error("MOVE stalled "+p.id+" r"+round+" deck "+read(base).lootDeck.length+"/"+read(base).actionDeck.length);}
      g=read(base);
      const currentYard=ordered().filter(active);
      const start=Math.max(0,currentYard.findIndex(p=>p.id===resolveLeadFoxId(g,currentYard)));
      const order=[...currentYard.slice(start),...currentYard.slice(0,start)].map(p=>p.id);
      seed(base,{...g,phase:"ACTIONS",opsTurnOrder:order,opsActiveCount:order.length,opsTurnIndex:0,opsConsecutivePasses:0,flagsRound:{...g.flagsRound,opsLocked:false}});
      for(let j=0;j<100;j++){
        g=read(base);if(g.flagsRound.opsLocked||g.opsConsecutivePasses>=order.length)break;
        const id=order[g.opsTurnIndex];
        await job("ACTIONS",id);
        const after=read(base);
        if(after.opsTurnIndex===g.opsTurnIndex&&after.opsConsecutivePasses===g.opsConsecutivePasses&&!after.flagsRound.opsLocked&&after.opsStep===g.opsStep)throw Error("ACTIONS stalled r"+round);
        if(j===99)throw Error("ACTIONS exceeded guard");
      }
      g=read(base);seed(base,{...g,phase:"DECISION"});
      const decisionPlayers=ordered().filter(active);
      for(let j=0;j<decisionPlayers.length;j++){
        const roster=ordered(),eligible=roster.filter(p=>active(p)&&!p.decision);
        const p=fair?chooseFairDecisionActor(read(base),eligible,roster,{allowHumanFallback:true}):eligible[0];
        if(!p)throw Error("No eligible DECISION in round "+round);
        await job("DECISION",p.id);if(!read(playerPath(p.id)).decision)throw Error("DECISION stalled "+p.id+" r"+round);
      }
      g=read(base);const pos=g.eventIndex,eventId=g.eventTrack[pos],revealed=[...g.eventRevealed];
      if(!eventId)throw Error("No next event to reveal");
      revealed[pos]=true;
      const roosterSeen=g.roosterSeen+(eventId==="ROOSTER_CROW"?1:0);
      seed(base,{...g,phase:"REVEAL",currentEventId:eventId,eventIndex:pos+1,eventRevealed:revealed,pendingReveal:{eventId,pos,revealed:true},roosterSeen,raidEndedByRooster:roosterSeen>=3});
      history=rememberPublicBotHistory(history,read(base),ordered());
      await resolveAfterReveal(gameId);
    }
    if(read(base).status!=="finished")throw Error("Raid did not finish");
  }catch(e){error=e.stack||String(e);}
  finally{Math.random=originalRandom;Date.now=originalNow;}
  const g=read(base),players=ordered(),logs=readCollection(base+"/actions").filter(x=>x.kind!=="OPS_SNAPSHOT");
  return {seed:seedValue,n,mode:fair?"fair":"legacy",error,finished:g.status==="finished",rounds:g.round,
    players:players.map(p=>({id:p.id,score:p.score??null,dashed:!!p.dashed,caught:!!p.caught,bonus:p.sackBonus??0})),
    moves:logs.filter(x=>x.kind==="BOT_MOVE").map(x=>x.choice),
    moveRows:logs.filter(x=>x.kind==="BOT_MOVE").map(x=>({choice:x.choice,disc:x.discProfile||"UNKNOWN",round:x.round})),
    decisions:logs.filter(x=>x.kind==="BOT_DECISION").map(x=>x.choice),
    ops:logs.filter(x=>x.kind==="BOT_OPS").map(x=>x.choice),
    opsRows:logs.filter(x=>x.kind==="BOT_OPS").map(x=>({choice:x.choice,playerId:x.playerId,round:x.round,disc:x.discProfile,passReason:x.passReason})),
    scentObservations:logs.filter(x=>x.kind==="BOT_DECISION").reduce((n,x)=>n+(x.fairAudit?.observedCurrentDecisions||[]).filter(y=>y.source==="scentCheck").length,0),
    fairAudits:logs.filter(x=>x.fairAudit).length,
    discAudits:logs.filter(x=>x.fairAudit?.discPolicy).length,
    academyAudits:logs.filter(x=>x.fairAudit?.academyVersion).length,
    tacticsAudits:logs.filter(x=>x.fairAudit?.academyTacticsVersion).length,
    ...(options.focalSeat?{focalTrace:logs.filter(x=>x.playerId===options.focalSeat).map(x=>({round:x.round,phase:x.phase,kind:x.kind,choice:x.choice,card:x.fairAudit?.candidateScores?.[0]?.cardName||null,params:x.fairAudit?.candidateScores?.[0]?.params||{},information:x.fairAudit?.information||null,variant:x.fairAudit?.outcomeVariant||null}))}:{}),
    ...(options.exportLearningRaid&&g.status==="finished"&&!error?{learningRaid:{
      mode:"synthetic-offline",gameId:options.gameId||"synthetic-"+seedValue,
      game:{code:options.gameId||"synthetic-"+seedValue,testBuild:"advisor-synthetic-offline",advisorMode:"fair",status:g.status,phase:g.phase,round:g.round,
        eventRevealed:g.eventRevealed,eventTrack:g.eventTrack.map((x,i)=>g.eventRevealed[i]?x:null),createdAt:options.createdAt||new Date().toISOString()},
      players:players.map(p=>({id:p.id,name:p.id===options.focalSeat?"Klaus (simulation)":p.name,isBot:true,score:p.score??0,dashed:!!p.dashed,caught:!!p.caught,sackBonus:p.sackBonus??0})),
      actions:logs.map(x=>({id:x.id,round:x.round,phase:x.phase,kind:x.kind,choice:x.choice,playerId:x.playerId,discProfile:x.discProfile,botColor:x.botColor,at:x.at,createdAt:x.createdAt,passReason:x.passReason,fairAudit:x.fairAudit})),
    }}:{})
  };
}
function summarize(results) {
  const valid=results.filter(x=>x.finished&&!x.error),players=valid.flatMap(x=>x.players),score=players.map(p=>p.score);
  const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
  const count=(arr)=>arr.reduce((m,x)=>(m[x]=(m[x]||0)+1,m),{});
  const rows=valid.flatMap(r=>r.moveRows);const shiftByDisc=Object.fromEntries(["D","I","S","C"].map(d=>{const a=rows.filter(x=>x.disc===d),shifts=a.filter(x=>x.choice==="MOVE_SHIFT").length;return [d,{moves:a.length,shifts,rate:a.length?shifts/a.length:0}]}));
  const shiftCounts=valid.map(r=>r.moves.filter(m=>m==="MOVE_SHIFT").length);
  const multipleShiftRounds=valid.reduce((sum,r)=>sum+Object.values(count(r.moveRows.filter(m=>m.choice==="MOVE_SHIFT").map(m=>m.round))).filter(n=>n>1).length,0);
  const cards=valid.flatMap(r=>r.opsRows.filter(x=>x.choice!=="ACTION_PASS"));
  const multi=valid.flatMap(r=>Object.values(count(r.opsRows.filter(x=>x.choice!=="ACTION_PASS").map(x=>x.round+":"+x.playerId))));
  return {cardsPerRaid:mean(valid.map(r=>r.opsRows.filter(x=>x.choice!=="ACTION_PASS").length)),maxCardsPerPlayerRound:Math.max(0,...multi),playerRoundsWithMultipleCards:multi.filter(n=>n>1).length,
    cardsByDisc:count(cards.map(x=>x.disc)),scentObservations:valid.reduce((n,r)=>n+r.scentObservations,0),forcedPasses:valid.reduce((n,r)=>n+r.opsRows.filter(x=>x.passReason==="ALREADY_PLAYED_THIS_ROUND").length,0),
    shiftByDisc,raidsWithShift:shiftCounts.filter(n=>n>0).length,maxShiftsInRaid:Math.max(0,...shiftCounts),multipleShiftRounds,runs:results.length,finished:valid.length,stalls:results.length-valid.length,errors:results.filter(x=>x.error).slice(0,3).map(x=>({seed:x.seed,error:x.error.split("\n")[0]})),
    stallReasons:count(results.filter(x=>x.error).map(x=>x.error.split("\n")[0].replace(/^Error: /,"").replace(/seat\d+ /,"").replace(/r\d+ /,""))),
    meanRounds:mean(valid.map(r=>r.rounds)),meanScore:mean(score),meanWinnerScore:mean(valid.map(r=>Math.max(...r.players.map(p=>p.score)))),maxScore:score.length?Math.max(...score):null,
    caught:players.filter(p=>p.caught).length,dashed:players.filter(p=>p.dashed).length,players:players.length,
    moves:count(valid.flatMap(r=>r.moves)),decisions:count(valid.flatMap(r=>r.decisions)),ops:count(valid.flatMap(r=>r.ops)),fairAudits:valid.reduce((s,r)=>s+r.fairAudits,0)};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
const runs=Number(process.argv[2]||10);
const seedStart=Number(process.env.BENCH_SEED_START||1);
const sizes=process.argv[3]?[Number(process.argv[3])]:[4,7];
const modes=process.argv[4]?[process.argv[4]]:["fair","legacy"];
if(!Number.isInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seedStart)||seedStart<1||sizes.some(n=>![4,7].includes(n))||modes.some(m=>!["fair","legacy"].includes(m)))throw Error("Usage: node --import ./tests/support/offline-loader.mjs tests/offline/benchmark.mjs [1..1000] [4|7] [fair|legacy]");
const report={method:"Real botRunner.executeBotJob + engine.resolveAfterReveal; mocked Firestore and copied host deck/phase orchestration; matched initial seeds, all seats bots; not production multiplayer.",seedStart,groups:{}};
for(const n of sizes)for(const mode of modes){
  const results=[];
  for(let i=seedStart;i<seedStart+runs;i++)results.push(await runRaid(i,n,mode==="fair"));
  report.groups[n+" seats / "+mode]=summarize(results);
}
console.log(JSON.stringify(report,null,2));


}
