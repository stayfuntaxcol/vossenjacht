import test from "node:test";
import assert from "node:assert/strict";
import {getCurrentScoutRecords,makeScoutRecord,scoutWriteFields,trackVersionOf,isCurrentEventPublic,retainScoutKnowledge} from "../docs/js/bots/core/scoutKnowledge.js";
const game=()=>({round:4,phase:"MOVE",eventIndex:3,eventTrackVersion:8,eventTrack:Array(12).fill("HIDDEN_NEST"),eventRevealed:[true,true,true,...Array(9).fill(false)],denIntel:{}});
function publish(g,player,r) {
  const fields=scoutWriteFields(r,player);
  for(const [path,value] of Object.entries(fields)) {
    const keys=path.split(".");
    const parent=keys.slice(0,-1).reduce((obj,key)=>obj[key]??=( {} ),g);
    parent[keys.at(-1)]=value;
  }
}
test("human and bot use same canonical Den record and see each other's authorized SCOUT",()=>{
  const g=game(), human={id:"human",name:"human",color:"GREEN"}, bot={id:"bot",name:"bot",color:"GREEN"}, rival={id:"rival",color:"RED"};
  const a=makeScoutRecord({game:g,player:human,index:3,eventId:"HIDDEN_NEST",atMs:10});
  publish(g,human,a); human.scoutPeek=a;
  assert.equal(getCurrentScoutRecords(g,bot)[0].eventId,"HIDDEN_NEST");
  const b=makeScoutRecord({game:g,player:bot,index:4,eventId:"DEN_RED",atMs:11});
  publish(g,bot,b); bot.scoutPeek=b;
  assert.deepEqual(getCurrentScoutRecords(g,human).map(x=>x.eventId),["DEN_RED","HIDDEN_NEST"]);
  assert.deepEqual(getCurrentScoutRecords(g,rival),[]);
  bot.retainedScoutIntel=retainScoutKnowledge(g,bot);
  bot.color="RED";
  assert.deepEqual(getCurrentScoutRecords(g,bot).map(x=>x.eventId),["DEN_RED","HIDDEN_NEST"]); // own and shared knowledge retained
  publish(g,human,makeScoutRecord({game:g,player:human,index:5,eventId:"DOG_CHARGE",atMs:12}));
  assert.equal(getCurrentScoutRecords(g,bot).some(x=>x.eventId==="DOG_CHARGE"),false);
  assert.deepEqual(getCurrentScoutRecords(g,rival),[]);
});
test("version increment and unknown versions invalidate shared knowledge; round advance alone does not",()=>{
  const g=game(), p={id:"a",color:"BLUE"}, q={id:"b",color:"BLUE"};
  const a=makeScoutRecord({game:g,player:p,index:3,eventId:"HIDDEN_NEST",atMs:10});
  publish(g,p,a);p.scoutPeek=a;
  assert.equal(getCurrentScoutRecords(g,q).length,1);
  g.eventTrackVersion=trackVersionOf(g)+1;
  assert.deepEqual(getCurrentScoutRecords(g,q),[]);assert.deepEqual(getCurrentScoutRecords(g,p),[]);
  g.eventTrackVersion=8;g.round++;
  assert.equal(getCurrentScoutRecords(g,q).length,1);
  g.eventRevealed[3]=true;
  assert.deepEqual(getCurrentScoutRecords(g,q),[]);
  g.eventRevealed[3]=false;
  const unversioned={...a};delete unversioned.trackVersion;g.round=4;publish(g,p,unversioned);
  assert.deepEqual(getCurrentScoutRecords(g,q),[]);
});
test("pending event identity is not public until the host marks its slot revealed",()=>{
  const g=game(); g.phase="REVEAL";g.currentEventId="ROOSTER_CROW";g.eventIndex=4;g.pendingReveal={pos:3,revealed:false};
  assert.equal(isCurrentEventPublic(g),false);
  g.eventRevealed[3]=true;g.pendingReveal.revealed=true;
  assert.equal(isCurrentEventPublic(g),true);
});
