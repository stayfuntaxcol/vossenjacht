import test from "node:test";
import assert from "node:assert/strict";
import {getFirestore,resetMemory,seed,read,readCollection} from "../support/memory-firestore.mjs";
import {executeBotJob} from "../../docs/js/bots/botRunner.js";
import {resolveAfterReveal} from "../../docs/js/engine.js";
import {getCurrentScoutRecords} from "../../docs/js/bots/core/scoutKnowledge.js";
import {allocateLootSackBonus} from "../../docs/js/sackBonus.js";

const db=getFirestore(), gameId="offlineRaid", base="games/"+gameId, pp=id=>base+"/players/"+id;
const track=["SHEEPDOG_PATROL","DEN_BLUE","DOG_CHARGE","DEN_RED","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","MAGPIE_SNITCH","DEN_YELLOW","SECOND_CHARGE","ROOSTER_CROW"];
function setup(phase,overrides={},a={},b={}){
  resetMemory();
  seed(base,{status:"round",phase,round:2,eventTrack:[...track],eventTrackVersion:1,eventRevealed:[true,...Array(11).fill(false)],eventIndex:1,
    flagsRound:{},movedPlayerIds:[],actionDeck:[],lootDeck:[],sack:[],actionDiscard:[],actionDiscardPile:[],
    opsTurnOrder:["a","b"],opsTurnIndex:0,opsActiveCount:2,opsConsecutivePasses:0,leadIndex:0,roosterSeen:0,...overrides});
  seed(pp("a"),{name:"A",isBot:true,color:"GREEN",inYard:true,joinOrder:0,loot:[],hand:[],...a});
  seed(pp("b"),{name:"B",isBot:true,color:"GREEN",inYard:true,joinOrder:1,loot:[],hand:[],...b});
}
const run=(kind,botId="a",fair=true)=>executeBotJob({kind,db,gameId,botId,latestPlayers:readCollection(base+"/players"),hostOptIn:fair});
const logs=()=>readCollection(base+"/actions").filter(x=>x.kind!=="OPS_SNAPSHOT");

test("actual fair runner SCOUT publishes same versioned team sighting; only legal move advances",async()=>{
  setup("MOVE");
  await run("MOVE");
  assert.deepEqual(read(base).movedPlayerIds,["a"]);
  assert.equal(logs()[0].choice,"MOVE_SCOUT");
  assert.equal(read(pp("a")).scoutPeek.eventId,"DEN_BLUE");
  assert.equal(getCurrentScoutRecords(read(base),{...read(pp("b")),id:"b"})[0].eventId,"DEN_BLUE");
  assert.equal(read(base).denIntel.GREEN.scouts[2].trackVersion,1);
  await run("MOVE");assert.equal(logs().length,1);
});
test("actual fair OPS Nose writes prediction from legal SCOUT, not hidden track",async()=>{
  setup("ACTIONS",{lootDeck:[{t:"Egg",v:1}]},{hand:[{name:"Nose for Trouble"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"HIDDEN_NEST",by:"a"}});
  await run("ACTIONS","b");assert.equal(logs().length,0,"wrong turn must have no effect");
  await run("ACTIONS");
  const g=read(base);
  assert.equal(g.flagsRound.predictions[0].eventId,"HIDDEN_NEST");
  assert.notEqual(g.flagsRound.predictions[0].eventId,g.eventTrack[g.eventIndex]);
  assert.equal(logs()[0].choice,"ACTION_Nose for Trouble");
  assert.equal(logs()[0].metrics,null);
  assert.ok(logs()[0].fairAudit.candidateScores.length);
  assert.equal(g.opsTurnIndex,1);
});
test("actual fair OPS Scent Check records viewer/target; only legal target influences decision audit",async()=>{
  setup("ACTIONS",{leadIndex:1,lootDeck:[{t:"Hen",v:2}]},{hand:[{name:"Scent Check"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"HIDDEN_NEST",by:"a"}});
  await run("ACTIONS");
  let g=read(base);
  assert.deepEqual(g.flagsRound.scentChecks,[{viewerId:"a",targetId:"b"}]);
  seed(base,{...g,phase:"DECISION"});
  seed(pp("b"),{...read(pp("b")),decision:"DASH",decisionRound:2});
  await run("DECISION");
  const d=logs().find(x=>x.kind==="BOT_DECISION");
  assert.equal(d.fairAudit.estimatedDashers,1);
  assert.equal(read(pp("a")).decisionRound,2);
});
test("actual fair Hold Still locks OPS and prevents subsequent action",async()=>{
  setup("ACTIONS",{}, {hand:[{name:"Hold Still"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"HIDDEN_NEST",by:"a"}}, {hand:[{name:"Den Signal"}]});
  await run("ACTIONS");
  assert.equal(read(base).flagsRound.opsLocked,true);
  const count=logs().length;await run("ACTIONS","b");assert.equal(logs().length,count);
});
test("actual fair DECISION decision and audit invariant under hidden event/decision mutations",async()=>{
  const results=[];
  for(const changed of [false,true]){
    const t=[...track];if(changed)[t[1],t[8]]=[t[8],t[1]];
    setup("DECISION",{eventTrack:t,leadIndex:1},{loot:[{t:"Hen",v:2},{t:"Prize Hen",v:3}]},{decision:changed?"DASH":"BURROW",decisionRound:2});
    await run("DECISION");
    results.push({decision:read(pp("a")).decision,audit:logs()[0].fairAudit});
  }
  assert.deepEqual(results[0],results[1]);
});
test("actual engine closes third Rooster; safe DASH gets real score, LURK loses all",async()=>{
  setup("REVEAL",{eventIndex:12,currentEventId:"ROOSTER_CROW",eventRevealed:Array(12).fill(true),roosterSeen:3,raidEndedByRooster:true,sack:[{t:"Hen",v:2}]},
    {decision:"DASH",loot:[{t:"Prize Hen",v:3}]},{decision:"LURK",loot:[{t:"Hen",v:2}]});
  await resolveAfterReveal(gameId);
  assert.equal(read(base).phase,"END");
  assert.equal(read(pp("a")).score,5);
  assert.equal(read(pp("b")).score,0);
});

test("Sheepdog Charge allows DASH and HIDE, catches unprotected LURK",async()=>{
  for(const [decision,safe] of [["DASH",true],["BURROW",true],["LURK",false]]){
    setup("REVEAL",{eventIndex:3,currentEventId:"DOG_CHARGE",eventRevealed:[true,true,true,...Array(9).fill(false)]},
      {decision,loot:[{t:"Hen",v:2}]},{decision:"BURROW",loot:[{t:"Egg",v:1}]});
    await resolveAfterReveal(gameId);
    const p=read(pp("a"));
    assert.equal(p.dashed===true||p.inYard!==false,safe);
  }
});

test("actual runner Lead BOT can use a committed DASH; non-lead cannot",async()=>{
  for(const leadFoxId of ["a","b"]) {
    setup("DECISION",{leadFoxId},{loot:[{t:"Hen",v:2}]},{decision:"DASH",decisionRound:2});
    await run("DECISION");
    const x=logs().find(x=>x.kind==="BOT_DECISION");
    if(leadFoxId==="a")assert.equal(x.fairAudit.estimatedDashers,1);
    else assert.notEqual(x.fairAudit.estimatedDashers,1);
  }
});

test("actual fair SHIFT is free even with no loot or with valuable loot",async()=>{
  for(const loot of [[],[{t:"Prize Hen",v:3}]]){
    setup("MOVE",{flagsRound:{scatter:true}}, {loot});
    const before=read(base);
    await run("MOVE");
    assert.equal(logs()[0].choice,"MOVE_SHIFT");
    assert.deepEqual(read(pp("a")).loot,loot);
    assert.deepEqual(read(base).lootDeck,before.lootDeck);
    assert.equal(read(base).eventTrackVersion,before.eventTrackVersion+1);
    assert.notDeepEqual(read(base).eventTrack,before.eventTrack);
  }
});

test("real end-round engine allocates remainder lottery, updates identical leaderboard share",async()=>{
  const sack=[{t:"Prize Hen",v:3},{t:"Hen",v:2},{t:"Hen",v:2},{t:"Prize Hen",v:3},{t:"Prize Hen",v:3},{t:"Hen",v:2},{t:"Hen",v:2}];
  setup("REVEAL",{eventIndex:12,currentEventId:"ROOSTER_CROW",eventRevealed:Array(12).fill(true),roosterSeen:3,raidEndedByRooster:true,sack,sackRemainderSeed:123},
    {decision:"DASH",loot:[],lootShare:0},{dashed:true,loot:[],lootShare:99});
  seed(pp("c"),{name:"C",color:"RED",joinOrder:2,inYard:true,decision:"DASH",loot:[],hand:[]});
  seed(pp("d"),{name:"D",color:"YELLOW",joinOrder:3,inYard:true,decision:"LURK",loot:[{t:"Egg",v:1}],hand:[]});
  const expected=allocateLootSackBonus(17,["a","b","c"].map(id=>({id,dashed:true})),123);
  await resolveAfterReveal(gameId);
  for(const id of ["a","b","c"]){const p=read(pp(id));assert.equal(p.sackBonus,expected.bonusById.get(id));assert.equal(p.lootShare,p.sackBonus);assert.equal(p.score,p.sackBonus);}
  assert.equal(read(pp("d")).score,0);
  assert.deepEqual(read(base).sackRemainderWinnerIds,expected.remainderWinnerIds);
});

test("actual fair runner can play a useful second card, but not a redundant prediction",async()=>{
  setup("ACTIONS",{leadIndex:1,lootDeck:[{t:"Egg",v:1}]},{hand:[{name:"Nose for Trouble"},{name:"Nose for Trouble"},{name:"Scent Check"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"HIDDEN_NEST",by:"a"}});
  await run("ACTIONS","a");assert.equal(logs()[0].choice,"ACTION_Nose for Trouble");
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","b");
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","a");
  assert.equal(logs().filter(x=>x.playerId==="a").at(-1).choice,"ACTION_Scent Check");
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","b");
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","a");
  assert.equal(logs().filter(x=>x.playerId==="a").at(-1).choice,"ACTION_PASS");
  assert.equal(logs().filter(x=>x.playerId==="a"&&x.choice==="ACTION_Nose for Trouble").length,1);
});
test("actual Pack Tinker -> Den Signal combo consumes two cards only when useful",async()=>{
  setup("ACTIONS",{actionDiscardPile:[{uid:"signal",name:"Den Signal"}]},
    {loot:[{t:"Prize Hen",v:3}],hand:[{name:"Pack Tinker"},{name:"Molting Mask"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"DOG_CHARGE",by:"a"}});
  await run("ACTIONS","a");assert.equal(logs()[0].choice,"ACTION_Pack Tinker");
  assert.deepEqual(read(pp("a")).hand,[{name:"Den Signal"}]);
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","b");
  seed(base,{...read(base),opsHoldUntilMs:0});await run("ACTIONS","a");
  assert.equal(logs().filter(x=>x.playerId==="a").at(-1).choice,"ACTION_Den Signal");
  assert.equal(read(base).flagsRound.denImmune.GREEN,true);
});
