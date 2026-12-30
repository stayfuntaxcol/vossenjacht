import test from "node:test";
import assert from "node:assert/strict";
import { buildFairPlayerView, orderLeadLast } from "../docs/js/bots/core/fairPlayerView.js";

const TRACK = ["SHEEPDOG_PATROL","DEN_BLUE","DOG_CHARGE","DEN_RED","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","MAGPIE_SNITCH","DEN_YELLOW","SECOND_CHARGE","ROOSTER_CROW"];
function fixture() {
  const me={id:"me",name:"Me",color:"GREEN",inYard:true,joinOrder:0,hand:[{name:"Den Signal",secret:"ME_PRIVATE"}],loot:[{t:"Hen",v:2}],scoutPeek:null};
  const rival={id:"rival",name:"Rival",color:"RED",inYard:true,joinOrder:1,hand:[{name:"Secret"}],loot:[{t:"Egg",v:1}],decision:"DASH",metrics:{nextEventIdUsed:"DEN_BLUE"}};
  const teammate={id:"team",name:"Team",color:"GREEN",inYard:true,joinOrder:2,hand:[{name:"Nose for Trouble"}],loot:[],decision:"LURK"};
  const game={phase:"MOVE",status:"round",round:2,eventIndex:1,eventTrackVersion:3,eventTrack:[...TRACK],eventRevealed:[true,...Array(11).fill(false)],roosterSeen:0,
    currentEventId:"SHEEPDOG_PATROL",leadIndex:0,movedPlayerIds:[],lootDeck:[{t:"Egg"},{t:"Hen"}],actionDeck:[{name:"Alpha Call"}],sack:[{t:"Prize Hen"}],flagsRound:{denImmune:{RED:false},noPeekAll:false,predictions:[{eventId:"SECRET"}]}};
  const actions=[{round:1,phase:"DECISION",playerId:"rival",choice:"DECISION_LURK",metrics:{hidden:"ADMIN"}},{round:2,phase:"DECISION",playerId:"rival",choice:"DECISION_DASH",payload:{eventId:"PRIVATE"}},{round:2,phase:"MOVE",playerId:"rival",choice:"MOVE_SCOUT_2",payload:{eventId:"DEN_BLUE"}}];
  return {game,me,players:[me,rival,teammate],actions};
}
const view = data=>buildFairPlayerView(data);

test("hidden event order, rival loot/hand, hidden decision, metrics and deck identity cannot change the view",()=>{
  const a=fixture(), b=fixture();
  [b.game.eventTrack[1],b.game.eventTrack[8]]=[b.game.eventTrack[8],b.game.eventTrack[1]];
  b.game.actionDeck[0].name="Other secret"; b.game.lootDeck[0].t="Prize Hen"; b.game.sack[0].t="Egg";
  b.game.flagsRound.predictions[0].eventId="DIFFERENT_SECRET";
  b.players[1].decision="BURROW"; b.players[1].hand=[{name:"Molting Mask"}]; b.players[1].loot=[{t:"Prize Hen"}];
  b.actions[1].choice="DECISION_BURROW"; b.actions[2].payload.eventId="MAGPIE_SNITCH";
  b.players[1].metrics.nextEventIdUsed="MAGPIE_SNITCH";
  assert.deepEqual(view(a),view(b));
});
test("hidden variant choice cannot affect estimated probabilities",()=>{
  const a=fixture(),b=fixture();
  b.game.eventTrack[8]="SILENT_ALARM"; b.game.eventTrack[10]="PAINT_BOMB_NEST";
  assert.deepEqual(view(a),view(b));
  const dist=view(a).nextEvent;
  assert.equal(dist.kind,"estimated-unordered-bag");
  assert.ok(Math.abs(dist.events.reduce((sum,x)=>sum+x.probability,0)-1)<1e-12);
  assert.equal(dist.events.find(x=>x.eventId==="SHEEPDOG_PATROL"),undefined);
  assert.equal(dist.events.find(x=>x.eventId==="MAGPIE_SNITCH").probability,dist.events.find(x=>x.eventId==="SILENT_ALARM").probability);
});
test("revealed cards are public, suspense pending card stays hidden even when cursor and rooster advance",()=>{
  const a=fixture(); a.game.phase="REVEAL"; a.game.eventIndex=2; a.game.roosterSeen=1; a.game.currentEventId="ROOSTER_CROW"; a.game.pendingReveal={eventId:"ROOSTER_CROW",pos:1,revealed:false};
  a.game.eventTrack[1]="ROOSTER_CROW";
  const x=view(a); assert.equal(x.eventCursor,1); assert.equal(x.roosterSeen,0); assert.equal(x.eventSlots[1],null); assert.equal(x.pastDecisions.length,1);
  a.game.eventRevealed[1]=true; a.game.pendingReveal.revealed=true;
  const y=view(a); assert.equal(y.eventCursor,2); assert.equal(y.roosterSeen,1); assert.equal(y.eventSlots[1].eventId,"ROOSTER_CROW");
  assert.equal(y.pastDecisions.length,2);
});
test("own and current Den legitimate, versioned scout changes the view; other Den does not",()=>{
  const a=fixture(), b=fixture();
  a.game.denIntel={RED:{scouts:{2:{round:2,index:1,eventId:"DEN_BLUE",trackVersion:3,by:"rival"}}}};
  assert.deepEqual(view(a),view(b));
  b.game.denIntel={GREEN:{scouts:{2:{round:2,index:1,eventId:"DEN_BLUE",trackVersion:3,by:"team"}}}};
  assert.deepEqual(view(b).nextEvent,{kind:"known",events:[{eventId:"DEN_BLUE",probability:1}]});
  assert.equal(view(b).eventSlots[1].source,"teamScout");
  b.game.denIntel.GREEN.scouts[2].eventId="DOG_CHARGE";
  assert.equal(view(b).nextEvent.events[0].eventId,"DOG_CHARGE"); // depends on legal intel, not raw track
  b.me.color="YELLOW"; assert.equal(view(b).eventSlots[1],null);
  b.me.scoutPeek={round:2,index:1,eventId:"DEN_BLUE",trackVersion:3,by:"me"};
  assert.equal(view(b).eventSlots[1].source,"ownScout");
});
test("old, unversioned, contradictory or stale knowledge fails closed",()=>{
  const a=fixture();
  a.me.scoutPeek={round:2,index:1,eventId:"DEN_BLUE",by:"me"};
  assert.equal(view(a).eventSlots[1],null);
  a.me.scoutPeek.trackVersion=2;
  assert.equal(view(a).eventSlots[1],null);
  a.me.scoutPeek.trackVersion=3;
  a.game.denIntel={GREEN:{scouts:{2:{round:2,index:1,eventId:"DOG_CHARGE",trackVersion:3,by:"team"}}}};
  assert.equal(view(a).eventSlots[1],null);
  delete a.game.denIntel; a.game.eventTrackVersion++;
  assert.equal(view(a).eventSlots[1],null);
});
test("scouted future positions remove their identities from the unknown bag without peeking",()=>{
  const a=fixture();
  a.me.scoutPeek={round:2,index:9,eventId:"DEN_YELLOW",trackVersion:3,by:"me"};
  const x=view(a); assert.equal(x.nextEvent.kind,"estimated-unordered-bag");
  assert.equal(x.nextEvent.events.some(e=>e.eventId==="DEN_YELLOW"),false);
  assert.equal(x.eventSlots[9].eventId,"DEN_YELLOW");
});
test("Scent Check observations are explicit, targeted, current and viewer specific",()=>{
  const a=fixture(); a.game.phase="DECISION";a.game.leadIndex=1;
  a.game.flagsRound.scentChecks=[{viewerId:"me",targetId:"rival"},{viewerId:"team",targetId:"me"}];
  assert.deepEqual(view(a).observedDecisions,[]);
  a.observations=[{source:"scentCheck",viewerId:"me",targetId:"rival",round:2,decision:"DASH",observedAtMs:100},
  {source:"scentCheck",viewerId:"me",targetId:"team",round:2,decision:"LURK"},
  {source:"scentCheck",viewerId:"me",targetId:"rival",round:1,decision:"LURK"},
  {source:"scentCheck",viewerId:"team",targetId:"me",round:2,decision:"BURROW"}];
  assert.deepEqual(view(a).observedDecisions,[{targetId:"rival",decision:"DASH",round:2,source:"scentCheck",observedAtMs:100}]);
  a.players[1].decision="BURROW"; assert.equal(view(a).observedDecisions[0].decision,"DASH");
});
test("past public decisions, availability and canonical card values",()=>{
  const a=fixture(); const x=view(a);
  assert.deepEqual(x.pastDecisions,[{round:1,playerId:"rival",decision:"LURK"}]);
  assert.equal(x.me.lootPoints,2); assert.deepEqual(x.me.hand,["Den Signal"]);
  assert.equal(x.availability.move,true); assert.equal(x.me.isLead,true);
  a.game.phase="ACTIONS"; a.game.opsTurnOrder=["rival","me"]; a.game.opsTurnIndex=1;
  assert.equal(view(a).availability.actions,true);
  a.game.opsTurnIndex=0; assert.equal(view(a).availability.actions,false);
  a.game.phase="DECISION"; a.me.burrowUsedThisRaid=true; assert.equal(view(a).me.burrowRemaining,0);
  a.me.decision="DASH"; assert.equal(view(a).availability.decision,false);
});
test("no references or mutation capabilities escape the view",()=>{
  const a=fixture(); const x=view(a);
  assert.ok(Object.isFrozen(x)); assert.ok(Object.isFrozen(x.me.hand)); assert.ok(Object.isFrozen(x.eventSlots));
  assert.equal("hand" in x.playersPublic[1],false); assert.equal("loot" in x.playersPublic[1],false); assert.equal("decision" in x.playersPublic[1],false);
  assert.equal("eventTrack" in x,false); assert.equal("game" in x,false); assert.equal("actions" in x,false);
  a.game.eventTrack[0]="DEN_GREEN"; a.me.hand[0].name="Other";
  assert.equal(x.eventSlots[0].eventId,"SHEEPDOG_PATROL"); assert.equal(x.me.hand[0],"Den Signal");
});

test("Lead Fox sees only current round committed decisions; identity moves with Alpha Call or exit",()=>{
  const a=fixture();a.game.phase="DECISION";a.game.leadFoxId="me";
  a.players[1].decisionRound=2;a.players[2].decisionRound=1;
  assert.deepEqual(view(a).observedDecisions,[{targetId:"rival",decision:"DASH",round:2,source:"leadFox",observedAtMs:0}]);
  a.game.leadFoxId="rival";assert.deepEqual(view(a).observedDecisions,[]);
  a.players[1].dashed=true;assert.equal(view(a).leadFoxId,null);
  delete a.game.leadFoxId;assert.equal(view(a).leadFoxId,"me");
  a.game.phase="ACTIONS";assert.deepEqual(view(a).observedDecisions,[]);
  assert.deepEqual(orderLeadLast(a.game,[a.me,a.players[2]],a.players).map(p=>p.id),["team","me"]);
});
