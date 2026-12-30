import test from "node:test";
import assert from "node:assert/strict";
import {buildFairPlayerView} from "../docs/js/bots/core/fairPlayerView.js";
import {evaluateFairOptions,predictOtherDash} from "../docs/js/bots/core/fairStrategy.js";
import {getFairAdvisorHint,collectAdvisorDecisionRows} from "../docs/js/bots/advisor/fairAdvisor.js";

function fixture(phase="DECISION") {
  const track=["SHEEPDOG_PATROL","DEN_BLUE","DOG_CHARGE","DEN_RED","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","MAGPIE_SNITCH","DEN_YELLOW","SECOND_CHARGE","ROOSTER_CROW"];
  const me={id:"me",name:"Me",color:"GREEN",inYard:true,joinOrder:0,loot:[{t:"Hen"},{t:"Prize Hen"}],hand:[{name:"Den Signal"},{name:"Nose for Trouble"},{name:"Hold Still"},{name:"Scent Check"}]};
  const p={id:"p",name:"Rival",color:"RED",inYard:true,joinOrder:1,decision:"DASH",hand:[{name:"Secret"}],loot:[]};
  const game={phase,status:"round",leadIndex:1,round:3,eventIndex:2,eventTrackVersion:1,eventTrack:track,eventRevealed:[true,true,...Array(10).fill(false)],currentEventId:null,flagsRound:{denImmune:{}},lootDeck:Array(15).fill({t:"Egg"}),actionDeck:Array(5).fill({name:"Secret"}),sack:Array(3).fill({t:"Egg"}),opsTurnOrder:["me","p"],opsTurnIndex:0,movedPlayerIds:[]};
  return {game,me,players:[me,p],actions:[{round:1,phase:"DECISION",playerId:"p",choice:"DECISION_LURK"}]};
}
function know(f,eventId,index=2){f.me.scoutPeek={round:3,trackVersion:1,index,eventId,by:"me"};return f}
const evaluate=f=>evaluateFairOptions(buildFairPlayerView(f));

test("complete fair HINT invariant to hidden events and current opponent decision at every phase",()=>{
  for(const phase of ["MOVE","ACTIONS","DECISION"]){
    const a=fixture(phase), b=fixture(phase);
    [b.game.eventTrack[2],b.game.eventTrack[5]]=[b.game.eventTrack[5],b.game.eventTrack[2]];
    b.players[1].decision="BURROW"; b.players[1].loot=[{t:"Prize Hen"}];b.players[1].hand=[{name:"Another secret"}];
    b.game.actionDeck[0].name="Other";
    b.actions.push({round:3,phase:"DECISION",playerId:"p",choice:"DECISION_DASH",metrics:{nextEventIdUsed:"HIDDEN_NEST"}});
    assert.deepEqual(getFairAdvisorHint(a),getFairAdvisorHint(b));
  }
});
test("known Sheepdog Patrol does not recommend certain fatal DASH; known third rooster prefers safe DASH",()=>{
  for(const style of ["defensive","aggressive"]){
    const a=know(fixture(),"SHEEPDOG_PATROL");
    let r=evaluateFairOptions(buildFairPlayerView(a),{style});
    assert.notEqual(r.options[0].choice,"DASH");
    assert.equal(r.options.find(x=>x.choice==="DASH").risk,1);
    const b=know(fixture(),"ROOSTER_CROW");
    b.game.eventTrack[0]="ROOSTER_CROW";b.game.eventTrack[1]="ROOSTER_CROW";
    r=evaluateFairOptions(buildFairPlayerView(b),{style});
    assert.equal(r.options[0].choice,"DASH");
    assert.equal(r.options.find(x=>x.choice==="LURK").risk,1);
  }
});
test("same legal inputs, valid scout changes risk assessment and hint",()=>{
  const a=fixture("DECISION"),b=know(fixture("DECISION"),"DEN_GREEN");
  assert.notDeepEqual(getFairAdvisorHint(a),getFairAdvisorHint(b));
  const options=evaluate(b).options;
  assert.equal(options.find(x=>x.choice==="LURK").risk,1);
  assert.equal(options.find(x=>x.choice==="DASH").risk,0);
  assert.equal(options.find(x=>x.choice==="BURROW").risk,0);
  b.game.flagsRound.denImmune.GREEN=true;
  assert.equal(evaluate(b).options.find(x=>x.choice==="LURK").risk,0);
  b.me.burrowUsedThisRaid=true;assert.ok(!evaluate(b).options.some(x=>x.choice==="BURROW"));
});
test("MOVE legality includes available decks, scout blockage, lock and known positions",()=>{
  let a=fixture("MOVE");let r=evaluate(a);
  assert.deepEqual(new Set(r.options.map(x=>x.choice)),new Set(["SNATCH","FORAGE","SCOUT","SHIFT"]));
  assert.equal(r.options.find(x=>x.choice==="SCOUT").params.position,3);
  know(a,"HIDDEN_NEST");assert.equal(evaluate(a).options.find(x=>x.choice==="SCOUT").params.position,4);
  a.game.flagsRound.scatter=true;a.game.flagsRound.lockEvents=true;a.game.lootDeck=[];a.game.actionDeck=[];
  assert.deepEqual(evaluate(a).options,[]);
  a.game.movedPlayerIds=["me"];assert.deepEqual(evaluate(a).options,[]);
});
test("OPS candidates only in hand, no locked actions, exact prediction from legal knowledge",()=>{
  const a=know(fixture("ACTIONS"),"DOG_CHARGE");
  let options=evaluate(a).options;
  assert.ok(options.some(x=>x.cardName==="Den Signal"&&x.params.color==="GREEN"));
  assert.ok(options.some(x=>x.cardName==="Nose for Trouble"&&x.params.eventId==="DOG_CHARGE"&&x.params.known===true));
  assert.equal(options.filter(x=>x.choice==="PLAY").every(x=>a.me.hand.some(c=>c.name===x.cardName)),true);
  a.game.flagsRound.opsLocked=true;assert.deepEqual(evaluate(a).options.map(x=>x.choice),["PASS"]);
  a.game.opsTurnIndex=1;assert.deepEqual(evaluate(a).options,[]);
});
test("opponent prediction ignores hidden choices, accepts legitimate Scent Check only",()=>{
  const a=fixture();let v=buildFairPlayerView(a);
  const p1=predictOtherDash(v,v.playersPublic[1]);
  a.players[1].decision="LURK";
  v=buildFairPlayerView(a);assert.equal(predictOtherDash(v,v.playersPublic[1]),p1);
  a.game.flagsRound.scentChecks=[{viewerId:"me",targetId:"p"}];
  a.observations=[{source:"scentCheck",viewerId:"me",targetId:"p",round:3,decision:"DASH",observedAtMs:10}];
  v=buildFairPlayerView(a);assert.equal(predictOtherDash(v,v.playersPublic[1]),1);
});
test("finished and unavailable phases return no pick; raw game rejected",()=>{
  let a=fixture("END");a.game.status="finished";
  assert.equal(getFairAdvisorHint(a).def.pick,"WACHT");
  assert.throws(()=>evaluateFairOptions(a.game),/FairPlayerView/);
});

test("player decision-cache adapter retains history, strips private telemetry and cannot leak a current decision",()=>{
  const a=fixture("DECISION");
  const rows=[{round:1,phase:"DECISION",choice:"DECISION_LURK",playerId:"p",hand:["secret"],metrics:{nextEventIdUsed:"DEN_BLUE"}},
    {round:3,phase:"DECISION",choice:"DECISION_DASH",playerId:"p",payload:{secret:"private"}},
    {round:3,phase:"ACTIONS",choice:"ACTION_PASS",playerId:"p"}];
  const clean=collectAdvisorDecisionRows(rows);
  assert.deepEqual(clean,[{round:1,phase:"DECISION",playerId:"p",choice:"DECISION_LURK"},{round:3,phase:"DECISION",playerId:"p",choice:"DECISION_DASH"}]);
  const x=getFairAdvisorHint({...a,actions:clean});
  clean[1].choice="DECISION_BURROW";
  assert.deepEqual(getFairAdvisorHint({...a,actions:clean}),x);
  clean[0].choice="DECISION_DASH";
  assert.notDeepEqual(getFairAdvisorHint({...a,actions:clean}),x);
});

test("Lead Fox human HINT uses already submitted current decisions but never the hidden event",()=>{
  const a=fixture();a.game.leadFoxId="me";a.players[1].decisionRound=3;
  const x=getFairAdvisorHint(a);assert.equal(x.debug.estimatedOtherDashers,1);
  a.players[1].decision="LURK";const y=getFairAdvisorHint(a);assert.equal(y.debug.estimatedOtherDashers,0);
  [a.game.eventTrack[2],a.game.eventTrack[9]]=[a.game.eventTrack[9],a.game.eventTrack[2]];
  assert.deepEqual(getFairAdvisorHint(a),y);
});

test("free DISC SHIFT has no loot prerequisite and uses only legal distributions",()=>{
  const results=[];
  for(const color of ["RED","YELLOW","GREEN","BLUE"]){
    const a=fixture("MOVE");a.me.color=color;a.me.loot=[];
    know(a,"DOG_CHARGE");
    const x=evaluate(a).options.find(o=>o.choice==="SHIFT");
    assert.ok(x);assert.equal(x.params.estimatedCost,0);
    assert.ok(Number.isFinite(x.score));
    const altered=structuredClone(a);[altered.game.eventTrack[4],altered.game.eventTrack[9]]=[altered.game.eventTrack[9],altered.game.eventTrack[4]];
    assert.deepEqual(evaluate(altered),evaluate(a));
    results.push(x.score);
    a.game.flagsRound.lockEvents=true;assert.ok(!evaluate(a).options.some(o=>o.choice==="SHIFT"));
  }
  assert.ok(new Set(results).size>1,"DISC profiles must affect the evaluation");
});

test("Follow the Tail is not recommended blind, especially across different Dens",()=>{
  const a=fixture("ACTIONS");a.me.hand=[{name:"Follow the Tail"}];
  const options=evaluate(a).options;
  assert.equal(options[0].choice,"PASS");
  const x=options.find(o=>o.cardName==="Follow the Tail");assert.ok(x);assert.equal(x.params.sameDen,false);
  assert.match(x.reason,/Andere Den/);
});
