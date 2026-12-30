import test from "node:test";
import assert from "node:assert/strict";
import {selectFairBotOption,botOpsPlayFromOption,authorizedBotScentObservations,rememberPublicBotHistory,isFairBotMode,chooseFairDecisionActor} from "../docs/js/bots/core/fairBotPolicy.js";
const fixture=()=> {
  const me={id:"a",name:"A",color:"GREEN",inYard:true,joinOrder:0,hand:[{name:"Nose for Trouble"}],loot:[{t:"Hen"}],scoutPeek:{round:2,trackVersion:1,index:1,eventId:"HIDDEN_NEST",by:"a"}};
  const b={id:"b",name:"B",color:"RED",inYard:true,joinOrder:1,decision:"DASH",decisionRound:2,hand:[{name:"private"}],loot:[{t:"Prize Hen"}]};
  return {game:{round:2,status:"round",phase:"ACTIONS",eventTrackVersion:1,eventTrack:["SHEEPDOG_PATROL","DEN_BLUE","DOG_CHARGE","DEN_RED","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","MAGPIE_SNITCH","DEN_YELLOW","SECOND_CHARGE","ROOSTER_CROW"],eventRevealed:[true,...Array(11).fill(false)],eventIndex:1,lootDeck:Array(5).fill({t:"Egg"}),actionDeck:[],sack:[],opsTurnOrder:["a","b"],opsTurnIndex:0,flagsRound:{}},me,players:[me,b]};
};
test("fair bot mode opt-in; legacy remains default",()=>{assert.equal(isFairBotMode({}),false);assert.equal(isFairBotMode({},true),true);assert.equal(isFairBotMode({advisorMode:"fair"}),true)});
test("selected fair bot MOVE, OPS and DECISION do not change with hidden events or rival hand and decision",()=>{
  for(const phase of ["MOVE","ACTIONS","DECISION"]){
    const a=fixture(),b=fixture();a.game.phase=b.game.phase=phase;a.game.leadIndex=b.game.leadIndex=1;
    b.game.eventTrack[1]="SILENT_ALARM";b.players[1].decision="BURROW";b.players[1].hand=[{name:"Other secret"}];
    assert.deepEqual(selectFairBotOption(a),selectFairBotOption(b));
  }
});
test("Nose for Trouble execution adapter uses predicted ID, not engine's actual next card",()=>{
  const a=fixture();const r=selectFairBotOption(a);const play=botOpsPlayFromOption(r.option);
  assert.equal(play.name,"Nose for Trouble");assert.equal(play.eventId,"HIDDEN_NEST");assert.notEqual(play.eventId,a.game.eventTrack[1]);
  assert.equal(botOpsPlayFromOption({choice:"PASS"}),null);
});
test("Scent Check reads only permitted target at decision time",()=>{
  const a=fixture();a.game.flagsRound.scentChecks=[{viewerId:"a",targetId:"b"},{viewerId:"b",targetId:"a"}];
  assert.deepEqual(authorizedBotScentObservations(a.game,a.me,a.players),[]);
  a.game.phase="DECISION";
  assert.deepEqual(authorizedBotScentObservations(a.game,a.me,a.players),[{source:"scentCheck",viewerId:"a",targetId:"b",decision:"DASH",round:2,observedAtMs:0}]);
  a.players[1].decisionRound=1;assert.deepEqual(authorizedBotScentObservations(a.game,a.me,a.players),[]);
});
test("public decision memory never captures secret or pending-reveal choices",()=>{
  const a=fixture();let h=[];
  assert.deepEqual(rememberPublicBotHistory(h,a.game,a.players),[]);
  a.game.phase="REVEAL";a.game.pendingReveal={pos:1};a.game.eventIndex=2;
  assert.deepEqual(rememberPublicBotHistory(h,a.game,a.players),[]);
  a.game.eventRevealed[1]=true;h=rememberPublicBotHistory(h,a.game,a.players);
  assert.deepEqual(h,[{round:2,phase:"DECISION",playerId:"b",choice:"DECISION_DASH"}]);
  assert.deepEqual(rememberPublicBotHistory(h,a.game,a.players),h);
});

test("Lead BOT gets identical current-decision privilege; other BOT does not",()=>{
  const a=fixture();a.game.phase="DECISION";a.game.leadFoxId="a";
  const x=selectFairBotOption(a);assert.equal(x.audit.estimatedDashers,1);
  a.players[1].decision="LURK";assert.equal(selectFairBotOption(a).audit.estimatedDashers,0);
  a.game.leadFoxId="b";const y=selectFairBotOption(a);a.players[1].decision="DASH";assert.deepEqual(selectFairBotOption(a),y);
});

test("Scent BOT waits for selected bot; then it may read that choice",()=>{
  const a=fixture();a.game.phase="DECISION";a.game.flagsRound.scentChecks=[{viewerId:"a",targetId:"b"}];a.players[1].decision=null;a.players[1].decisionRound=null;
  a.me.isBot=a.players[1].isBot=true;
  assert.equal(chooseFairDecisionActor(a.game,a.players,a.players).id,"b");
  assert.deepEqual(authorizedBotScentObservations(a.game,a.me,a.players),[]);
  a.players[1].decision="DASH";a.players[1].decisionRound=2;
  assert.equal(chooseFairDecisionActor(a.game,[a.me],a.players).id,"a");
  assert.equal(authorizedBotScentObservations(a.game,a.me,a.players)[0].decision,"DASH");
});
test("Scent scheduling breaks bot cycles; human wait allows bounded fallback",()=>{
  const a=fixture();a.game.phase="DECISION";a.players[1].decision=null;a.players[1].decisionRound=1;a.me.isBot=true;a.players[1].isBot=true;
  a.game.flagsRound.scentChecks=[{viewerId:"a",targetId:"b"},{viewerId:"b",targetId:"a"}];
  assert.ok(chooseFairDecisionActor(a.game,a.players,a.players));
  a.players[1].isBot=false;
  assert.equal(chooseFairDecisionActor(a.game,[a.me],a.players),null);
  assert.equal(chooseFairDecisionActor(a.game,[a.me],a.players,{allowHumanFallback:true}).id,"a");
});
