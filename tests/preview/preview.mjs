import {getFirestore,doc,setDoc,serverTimestamp,onSnapshot,collection,read,readCollection} from "./game/preview-firestore.mjs";
import {addBotToCurrentGame} from "./game/js/bots/botRunner.js";
const db=getFirestore(),gameId="advisor-test",playerId="human",base="games/"+gameId;
const gRef=doc(db,base),get=id=>document.getElementById(id);
window.__VJ_PREVIEW_GAME_ID__=gameId;
try{
 await setDoc(gRef,{code:"TEST",status:"lobby",phase:"MOVE",round:0,createdAt:serverTimestamp(),hostUid:"preview-human",raidStarted:false,raidEndedByRooster:false,roosterSeen:0,botsEnabled:true,raidPaused:false,advisorMode:"fair"});
 await setDoc(doc(db,base,"players",playerId),{name:"Testspeler",uid:"preview-human",isHost:true,isBot:false,score:0,joinedAt:serverTimestamp(),joinOrder:0,color:null,inYard:true,dashed:false,caught:false,burrowUsedThisRaid:false,decision:null,hand:[],loot:[]});
 for(let i=0;i<3;i++)await addBotToCurrentGame({db,gameId});
 get("host").src="./game/host.html?game="+gameId+"&mode=host&advisor=fair";
 get("player").src="./game/player.html?game="+gameId+"&player="+playerId+"&advisor=fair";
 let hostReady=false,game=null,players=[];
 function update(){
  if(!game)return;
  const ended=game.status==="finished",lobby=game.status==="lobby";
  const canNext=game.phase==="REVEAL"&&game.pendingReveal?.revealed===true&&players.filter(p=>p.inYard!==false&&!p.dashed&&!p.caught).every(p=>!p.decision);
  get("nextRound").textContent=lobby?"Start RAID":"Nieuwe ronde";
  get("nextRound").disabled=!hostReady||ended||!(lobby||canNext);
  get("phase").disabled=!hostReady||ended||lobby||game.phase==="REVEAL"||!get("host").contentDocument?.getElementById("nextPhaseBtn")?.classList.contains("btn-ready");
  get("status").textContent=ended?"RAID voltooid":lobby?"Gereed • 1 speler + "+players.filter(p=>p.isBot).length+" BOTS":"Ronde "+game.round+" • "+game.phase;
  get("export").disabled=!ended;
  if(ended){const ordered=[...players].sort((a,b)=>(b.score||0)-(a.score||0));get("result").textContent="Eindscore: "+ordered.map(p=>p.name+" "+(p.score||0)).join(" · ");}
 }
 onSnapshot(gRef,s=>{game=s.data();update();});
 onSnapshot(collection(db,base,"players"),s=>{players=s.docs.map(d=>({id:d.id,...d.data()}));update();});
 get("host").addEventListener("load",()=>{hostReady=true;update();});
 setInterval(update,500);
 get("nextRound").onclick=()=>get("host").contentDocument?.getElementById("startRoundBtn")?.click();
 get("phase").onclick=()=>get("host").contentDocument?.getElementById("nextPhaseBtn")?.click();
 let mode=0;get("view").onclick=()=>{mode=(mode+1)%3;get("panes").className="panes"+(mode===1?" focus-host":mode===2?" focus-player":"");get("view").textContent=mode===0?"Vergroot speelbord":mode===1?"Vergroot speler":"Naast elkaar";};
 get("restart").onclick=()=>{if(confirm("Deze lokale test-RAID beëindigen en opnieuw beginnen?"))location.reload();};
 get("export").onclick=()=>{if(game?.status!=="finished")return;const payload={mode:"isolated-browser-test",version:"5566a5f4bae562908e8c53ab8b5285f3fc622f39",game:read(base),players:readCollection(base+"/players"),actions:readCollection(base+"/actions"),log:readCollection(base+"/log")};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="Vossenjacht-Advisor-test-RAID.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);};
}catch(err){console.error(err);get("status").textContent="Test kon niet starten: "+err.message;}
