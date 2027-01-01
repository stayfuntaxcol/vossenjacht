// AI Academy phase 1: bounded, deterministic information-set rollouts.
// ONLY accepts the frozen fair view. Sampled hypothetical worlds are discarded.
// This is an approximate continuation model, not the actual hidden game state.
// No Firestore, network, storage or AI API imports.
export const ACADEMY_VERSION='academy-lookahead-v1';
export const academyLobbyFields=enabled=>enabled===true?{advisorMode:'fair',advisorAcademyVersion:ACADEMY_VERSION}:{};
export const ACADEMY_POLICIES=Object.freeze({
 balanced:Object.freeze({blend:.70,defensivePenalty:.85,aggressivePenalty:.30}),
 explorer:Object.freeze({blend:1.00,defensivePenalty:.20,aggressivePenalty:0}),
 cautious:Object.freeze({blend:.85,defensivePenalty:2.00,aggressivePenalty:.85}),
 hybrid:Object.freeze({blend:.45,defensivePenalty:.75,aggressivePenalty:.25}),
 competitive:Object.freeze({blend:.72,defensivePenalty:.85,aggressivePenalty:0,winWeight:8,upsideWeight:1.0}),
 bold:Object.freeze({blend:.85,defensivePenalty:1.1,aggressivePenalty:0,winWeight:14,upsideWeight:1.8}),
 rivalry:Object.freeze({blend:.50,defensivePenalty:.5,aggressivePenalty:0,winWeight:10,upsideWeight:2.6}),
 late:Object.freeze({blend:.80,defensivePenalty:.6,aggressivePenalty:0,winWeight:10,upsideWeight:1.6,activation:'late'}),
 informed:Object.freeze({blend:.75,defensivePenalty:1.1,aggressivePenalty:0,winWeight:8,upsideWeight:1.0,activation:'informed'}),
 selective:Object.freeze({blend:.80,defensivePenalty:.85,aggressivePenalty:0,winWeight:12,upsideWeight:1.2,activation:'selective'}),
});
export const academyPolicyOf=id=>Object.hasOwn(ACADEMY_POLICIES,id)?id:'balanced';
const BAG=['DEN_RED','DEN_BLUE','DEN_GREEN','DEN_YELLOW','HIDDEN_NEST','ROOSTER_CROW','ROOSTER_CROW','ROOSTER_CROW'];
const VARIANTS=[['MAGPIE_SNITCH','SILENT_ALARM'],['SECOND_CHARGE','PAINT_BOMB_NEST']];
const DRAW_MEAN=58/36;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const choices=['LURK','BURROW','DASH'];
const sum=x=>x.reduce((a,b)=>a+b,0);
export function rng(seed){let z=seed>>>0;return ()=>{z=(z+0x6D2B79F5)|0;let t=z;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
export function hash(v){let h=2166136261;for(const c of JSON.stringify(v)){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0;}
export function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function assertView(v){if(v?.modelVersion!=='fair-view-v1'||!Object.isFrozen(v)||'game'in v||'eventTrack'in v)throw Error('Academy requires frozen fair view');}
function remove(bag,ev){const ix=bag.indexOf(ev);if(ix<0)return false;bag.splice(ix,1);return true;}
function compatible(fixed,pool,known){
 const template=[...fixed],rest=[...pool];let weight=1;
 for(let i=0;i<known.length;i++){
  const ev=known[i];if(!ev)continue;
  if(template[i]){if(template[i]!==ev)return null;}
  else{const count=rest.filter(x=>x===ev).length;if(!count)return null;weight*=count/rest.length;remove(rest,ev);template[i]=ev;}
 }
 return {template,rest,weight};
}
// Before any track mutation, respect the actual published setup rules.
// Later shifts may invalidate setup-position assumptions, so use a conservative
// unordered composition with all legally observed fixed positions retained.
export function compileEventBeliefs(v){
 assertView(v);if(v.trackLength!==12||v.eventSlots.length!==12)return [];
 const known=v.eventSlots.map(x=>x?.eventId||null),worlds=[];
 for(const a of VARIANTS[0])for(const b of VARIANTS[1]){
  if(v.trackVersion===0){
   for(let dog=1;dog<=5;dog++)for(let second=6;second<=11;second++){
    const slots=[5,6,7,8,9,10,11].filter(i=>i!==dog&&i!==second);
    for(const lead of slots){const f=Array(12).fill(null);f[0]='SHEEPDOG_PATROL';f[dog]='DOG_CHARGE';f[second]=b;f[lead]=a;
     const c=compatible(f,BAG,known);if(c)worlds.push({...c,weight:c.weight/slots.length});
    }
   }
  }else{
   const c=compatible(Array(12).fill(null),[...BAG,'SHEEPDOG_PATROL','DOG_CHARGE',a,b],known);
   if(c)worlds.push(c);
  }
 }
 return worlds;
}
export function sampleEventBelief(worlds,r){
 if(!worlds.length)return null;
 let n=r()*sum(worlds.map(w=>w.weight)),w=worlds.at(-1);
 for(const x of worlds){n-=x.weight;if(n<=0){w=x;break;}}
 const rest=shuffle(w.rest,r);return w.template.map(x=>x||rest.pop());
}
function unsafe(ev,color,lead,immune,choice,crows){
 if(ev==='ROOSTER_CROW'&&crows>=2)return choice!=='DASH';
 if(ev==='SHEEPDOG_PATROL')return choice==='DASH';
 if(choice!=='LURK')return false;
 if(ev==='DOG_CHARGE'||ev==='SECOND_CHARGE')return !immune;
 if(ev==='DEN_'+color)return !immune;
 return ev==='MAGPIE_SNITCH'&&lead;
}
function draw(r){const x=r();return x<20/36?1:x<30/36?2:3;}
function riskEstimate(bag,player,lead,crows,choice,immune=false){return bag.length?bag.filter(e=>unsafe(e,player.color,lead,immune,choice,crows)).length/bag.length:0;}
// Future players never see the sampled next card, except when the simulated
// player has legally retained that position or explicitly simulates a SCOUT.
// This policy deliberately approximates future MOVE/ACTIONS: no actual hidden
// hands, no future OPS chains, and static Dens until full engine lookahead.
function futureChoice(p,dist,lead,crows,index,sack,escaped,active){
 const carry=sum(p.loot);
 const rL=riskEstimate(dist,p,lead,crows,'LURK'),rD=riskEstimate(dist,p,lead,crows,'DASH'),rH=riskEstimate(dist,p,lead,crows,'BURROW');
 const terminal=dist.every(e=>e==='ROOSTER_CROW')&&crows>=2;
 if(terminal)return 'DASH';
 const share=sack/Math.max(1,1+escaped+(active-1)*.52);
 const nest=dist.filter(e=>e==='HIDDEN_NEST').length/Math.max(1,dist.length)*Math.max(0,3-(active-1)*.42)*DRAW_MEAN;
 const gain=clamp((crows===2?1.55:crows===1?2.75:4.0),0,11-index)*DRAW_MEAN*.75;
 const conservative=p.profile==='S'||p.profile==='C';
 const exponent=conservative?1.45:1.04;
 const dash=(carry+share+nest)*Math.pow(1-rD,exponent);
 const lurk=(carry+share+gain)*Math.pow(1-rL,exponent)*.84;
 const hide=(carry+share+gain)*Math.pow(1-rH,exponent)*.84-1.10;
 return dash>=lurk&&(!p.hide||dash>=hide)?'DASH':p.hide&&hide>lurk?'BURROW':'LURK';
}
function rivalCurrent(v,p,r,predict){
 const obs=v.observedDecisions.find(x=>x.targetId===p.id);if(obs)return obs.decision;
 if(r()<clamp(predict.get(p.id)??.22,0,1))return 'DASH';
 const hideUsed=v.pastDecisions.some(x=>x.playerId===p.id&&x.decision==='BURROW');
 return !hideUsed&&r()<.32?'BURROW':'LURK';
}
export function simulateAcademyWorld(v,track,choice,seed,predict){
 const r=rng(seed),known=v.eventSlots.map(x=>x?.eventId||null),cursor=v.eventCursor;
 let crows=v.roosterSeen,deck=v.lootDeckCount,sack=Array.from({length:v.sackCount},()=>draw(r)),lead=v.leadFoxId;
 const drawCard=()=>{if(deck<=0)return null;deck--;return draw(r);};
 const add=p=>{const x=drawCard();if(x!=null)p.loot.push(x);};
 const all=v.playersPublic.map(p=>{const me=p.id===v.me.id;const prior=v.pastDecisions.filter(x=>x.playerId===p.id);return {
  id:p.id,color:p.denColor,profile:p.discProfile,order:p.joinOrder,me,active:p.inYard,escaped:p.dashed&&!p.caught,caught:p.caught,
  hide:me?!!v.me.burrowRemaining:!prior.some(x=>x.decision==='BURROW'),
  // Rival loot is a hypothetical estimate, never actual private loot.
  loot:me?v.me.loot.map(x=>x.points):p.caught?[]:Array.from({length:Math.max(0,Math.round((p.dashed?prior.length:Math.max(0,v.round-1))*(.55+r()*.45)))},()=>draw(r)),
  current:me?choice:p.inYard?rivalCurrent(v,p,r,predict):null,
 };});
 const me=all.find(p=>p.me);if(!me)return null;
 let immediateCaught=false,stayed=false;
 for(let i=cursor;i<track.length;i++){
  const active=all.filter(p=>p.active);if(!active.length)break;
  if(i>cursor){
   const sorted=[...all].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
   const last=sorted.findIndex(p=>p.id===lead);
   for(let j=1;j<=sorted.length;j++){const p=sorted[(Math.max(0,last)+j)%sorted.length];if(p.active){lead=p.id;break;}}
   // Sample only public remaining composition for continuation decisions;
   // never feed the exact hypothetical order to a non-scouting simulated fox.
   const remaining=track.slice(i); // order removed below; this represents hypothetical public variant mixture
   const legalBag=remaining.map(e=>e==='MAGPIE_SNITCH'||e==='SILENT_ALARM'?'LEAD_VARIANT':e==='SECOND_CHARGE'||e==='PAINT_BOMB_NEST'?'LATE_VARIANT':e).sort();
   const dist=legalBag.flatMap(e=>e==='LEAD_VARIANT'?VARIANTS[0]:e==='LATE_VARIANT'?VARIANTS[1]:[e,e]);
   for(const p of active){
    // Simplified future MOVE: a scouting opportunity trades away one loot draw.
    const scout=r()<(p.profile==='C'?.40:p.profile==='S'?.32:.19);
    if(!scout)add(p);
    const disclosed=p.me&&known[i]?known[i]:scout?track[i]:null;
    p.current=futureChoice(p,disclosed?[disclosed]:dist,p.id===lead,crows,i,sum(sack),all.filter(q=>q.escaped).length,active.length);
   }
  }
  const ev=track[i],terminal=ev==='ROOSTER_CROW'&&crows>=2;
  // Follow the Tail is legal evidence only for our own targeting flag. Other
  // hidden follow links are not reconstructed. Third Crow resolves before Follow.
  if(i===cursor)for(const prediction of v.flags.myPredictionIds||(v.flags.myPredictionId?[v.flags.myPredictionId]:[]))if(prediction===ev)add(me);
  if(i===cursor&&!terminal&&v.flags.followTargetId){const t=active.find(p=>p.id===v.flags.followTargetId);if(t)me.current=t.current;}
  if(ev==='HIDDEN_NEST'){const dashers=active.filter(p=>p.current==='DASH');for(let j=0;j<Math.max(0,4-dashers.length);j++)for(const p of dashers)add(p);}
  if(ev==='PAINT_BOMB_NEST'){deck+=sack.length;sack=[];}
  for(const p of active){
   if(unsafe(ev,p.color,p.id===lead,i===cursor&&!!v.flags.denImmune[p.color],p.current,crows)){
    p.caught=true;p.active=false;p.loot=[];if(p.me&&i===cursor)immediateCaught=true;continue;
   }
   if(ev==='SILENT_ALARM'&&p.id===lead&&p.current!=='DASH'&&p.loot.length>=2)sack.push(p.loot.pop(),p.loot.pop());
   if(p.current==='BURROW')p.hide=false;
   if(p.current==='DASH'){p.escaped=true;p.active=false;}
  }
  if(i===cursor)stayed=me.active&&!me.caught;
  if(ev==='ROOSTER_CROW')crows++;
  if(terminal)break;
  const bonus=drawCard();if(bonus!=null)sack.push(bonus);
 }
 const n=all.filter(p=>p.escaped&&!p.caught).length;
 const scores=all.map(p=>p.caught?0:sum(p.loot)+(p.escaped&&n?sum(sack)/n:0));
 const idx=all.indexOf(me),score=scores[idx],best=Math.max(...scores);
 return {score,immediateCaught,caught:me.caught,stayed,win:score===best?1/scores.filter(x=>x===best).length:0};
}
// Same sampled worlds and random stream for all candidates. Bounded by an
// explicit sample count: no caching of secret inputs, no persistent moves.
export function evaluateAcademy(v,legal,predict,{samples=96}={}){
 assertView(v);
 if(v.phase!=='DECISION'||!v.availability.decision||!legal.length||!v.me.denColor||!v.playersPublic.some(p=>p.id===v.me.id))return null;
 const beliefs=compileEventBeliefs(v);if(!beliefs.length)return null;
 const count=clamp(Math.trunc(samples)||96,16,128);
 const seed=hash({...v,academyPolicy:undefined,academyTacticsVersion:undefined,academyTacticsPolicy:undefined}),r=rng(seed);
 const dashPriors=new Map(v.playersPublic.filter(p=>p.inYard&&p.id!==v.me.id).map(p=>[p.id,predict(v,p)]));
 const values=legal.map(choice=>({choice,score:0,immediateRisk:0,captureRisk:0,win:0,upside:0}));
 for(let i=0;i<count;i++){
  const track=sampleEventBelief(beliefs,r),worldSeed=Math.floor(r()*4294967296);
  for(const a of values){const x=simulateAcademyWorld(v,track,a.choice,worldSeed,dashPriors);if(!x)return null;a.score+=x.score;a.immediateRisk+=Number(x.immediateCaught);a.captureRisk+=Number(x.caught);a.win+=x.win;a.upside+=Math.max(0,x.score-10);}
 }
 return {version:ACADEMY_VERSION,samples:count,options:values.map(a=>({...a,score:a.score/count,immediateRisk:a.immediateRisk/count,captureRisk:a.captureRisk/count,win:a.win/count,upside:a.upside/count}))};
}
