import {resetMemory,seed} from "../support/memory-firestore.mjs";
import {getFirestore,doc,updateDoc} from "../support/browser-firestore.mjs";
const p=new URLSearchParams(location.search);
const variant=p.get("variant")||"a";
resetMemory();
const gameId="offline-smoke";
const base="games/"+gameId;
const track=["SHEEPDOG_PATROL","DEN_BLUE","DOG_CHARGE","DEN_RED","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","MAGPIE_SNITCH","DEN_YELLOW","SECOND_CHARGE","ROOSTER_CROW"];
if(variant==="b"){[track[1],track[5]]=[track[5],track[1]];}
const teamScout={round:2,trackVersion:1,pos:2,index:1,eventId:"DEN_BLUE",by:"b",byName:"Teamgenoot",atMs:100};
const pending=variant==="pending";
const reveal=variant==="revealed";
seed(base,{id:gameId,code:"TEST",status:"round",phase:pending||reveal?"REVEAL":"DECISION",round:2,raidStarted:true,advisorMode:"fair",
  eventTrack:track,eventTrackVersion:1,eventIndex:pending||reveal?2:1,eventRevealed:[true,reveal,...Array(10).fill(false)],
  currentEventId:pending||reveal?track[1]:null,pendingReveal:pending||reveal?{pos:1,eventId:track[1],revealed:reveal}:null,
  leadIndex:variant.startsWith("lead")?0:1,roosterSeen:0,flagsRound:{denImmune:{},noPeek:[],scentChecks:variant==="scent-wait"?[{viewerId:"a",targetId:"b"}]:[]},denIntel:variant==="known"?{GREEN:{scouts:{2:teamScout}}}:{},
  lootDeck:Array(8).fill({t:"Egg",v:1}),actionDeck:Array(3).fill({name:"Burrow Beacon"}),sack:[{t:"Hen",v:2}],
  movedPlayerIds:["a","b"],opsTurnOrder:["a","b"],opsTurnIndex:0,opsConsecutivePasses:0});
seed(base+"/players/a",{name:"Offline speler",color:"GREEN",den:"GREEN",joinOrder:0,inYard:true,dashed:false,caught:false,burrowUsedThisRaid:false,decision:null,loot:[{t:"Hen",v:2},{t:"Prize Hen",v:3}],hand:[{name:"Den Signal"}]});
seed(base+"/players/b",{name:"Teamgenoot",color:"GREEN",den:"GREEN",joinOrder:1,inYard:true,dashed:false,caught:false,burrowUsedThisRaid:false,decision:variant==="scent-wait"?null:["b","lead-b"].includes(variant)?"BURROW":"DASH",decisionRound:variant==="scent-wait"?1:2,loot:[{t:"Egg",v:1}],hand:[{name:"Scent Check"}]});
seed(base+"/actions/previous",{round:1,phase:"DECISION",choice:"DECISION_LURK",playerId:"b",createdAt:{seconds:1,nanoseconds:0}});
seed(base+"/actions/current",{round:2,phase:"DECISION",choice:["b","lead-b"].includes(variant)?"DECISION_BURROW":"DECISION_DASH",playerId:"b",createdAt:{seconds:2,nanoseconds:0}});

if(variant==="scent-wait")window.__commitScentChoice=()=>updateDoc(doc(getFirestore(),base,"players","b"),{decision:"DASH",decisionRound:2,decisionAtMs:Date.now()});
