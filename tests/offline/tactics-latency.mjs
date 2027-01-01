import {getFairAdvisorHint} from '../../docs/js/bots/advisor/fairAdvisor.js';
import {loadFrozenForecast} from './frozenForecast.mjs';
const {model}=loadFrozenForecast();
const track=['SHEEPDOG_PATROL','ROOSTER_CROW','DOG_CHARGE','DEN_RED','DEN_BLUE','MAGPIE_SNITCH','DEN_YELLOW','HIDDEN_NEST','PAINT_BOMB_NEST','DEN_GREEN','ROOSTER_CROW','ROOSTER_CROW'];
const colors=['RED','GREEN','BLUE','YELLOW'];
const cards=['Den Signal','Nose for Trouble','Scent Check','Pack Tinker','Hold Still','Mask Swap','Burrow Beacon','Kick Up Dust','Scatter!','No-Go Zone','Follow the Tail','Molting Mask','Alpha Call'];
function fixture(n,phase,i,enabled){
 const at=i%12,version=i%3===0?0:1,game={status:'round',phase,round:at+1,leadFoxId:i%4===0?'seat0':'seat1',eventTrack:[...track],eventRevealed:track.map((_,j)=>j<at),eventTrackVersion:version,flagsRound:{denImmune:{},scentChecks:[]},sack:Array(Math.max(1,at)).fill({t:'Egg'}),lootDeck:Array(Math.max(3,30-at*2)).fill({t:'Egg'}),actionDeck:Array(15).fill({name:'Den Signal'}),advisorMode:'fair',advisorDiscVersion:'disc-personalities-v1',advisorLearningEnabled:true,advisorLearningModel:model,advisorLearningSource:'central',advisorLearningRevision:2,opsTurnOrder:['seat0','seat1'],opsTurnIndex:0,movedPlayerIds:phase==='MOVE'?[]:['seat0','seat1'],actionDiscardPile:Array.from({length:i%5===0?24:Math.min(12,at*2)},(_,j)=>({uid:'discard'+j,name:cards[(i+j)%cards.length]})),...(enabled?{advisorTacticsVersion:'academy-tactics-v1',advisorTacticsPolicy:'planning'}:{})};
 const players=Array.from({length:n},(_,j)=>({id:'seat'+j,name:'Fox '+j,color:colors[(i+j)%4],joinOrder:j,inYard:true,dashed:false,caught:false,loot:j===0?Array.from({length:Math.min(5,at)},(_,k)=>({t:['Egg','Hen','Prize Hen'][k%3]})):[],hand:j===0?Array.from({length:i%5===0?7:3},(_,k)=>cards[(i+k)%cards.length]):[],decision:j===0?null:i%2?'DASH':'BURROW',decisionRound:at+1,burrowUsedThisRaid:j===0&&i%3===0}));
 const me=players[0];if(i%3===1)me.scoutPeek={round:at+1,index:at,eventId:track[at],trackVersion:version,by:me.id,pos:at+1};
 return {game,me,players,actions:Array.from({length:at},(_,k)=>players.slice(1).map((p,j)=>({round:k+1,phase:'DECISION',playerId:p.id,choice:(j+k)%2?'DECISION_LURK':'DECISION_BURROW'}))).flat(),observations:[]};
}
const stats=a=>{a=[...a].sort((a,b)=>a-b);return {count:a.length,median:Math.round(a[Math.floor(a.length*.5)]*100)/100,p95:Math.round(a[Math.floor(a.length*.95)]*100)/100,max:Math.round(a.at(-1)*100)/100};};
for(const n of [4,7])for(const phase of ['MOVE','ACTIONS'])for(const enabled of [false,true]){
 for(let i=0;i<24;i++)getFairAdvisorHint(fixture(n,phase,i,enabled));
 const times=[];let sampled=0;for(let i=0;i<144;i++){const f=fixture(n,phase,i,enabled),t=performance.now();const h=getFairAdvisorHint(f);times.push(performance.now()-t);if(h.commonBullets?.some(x=>x.startsWith('Academy:')))sampled++;}
 console.log(JSON.stringify({n,phase,enabled,sampled,...stats(times)}));
}
