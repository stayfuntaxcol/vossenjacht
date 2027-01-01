// Phase 2 experimental bounded tactical rollout. Root candidates come from
// legal incumbent enumerators. A hypothetical later choice sees only the
// result of actions we actually model as legally observed, never the sampled
// deck order. No real state mutation, Firebase, network or persistent paths.
import {compileEventBeliefs,sampleEventBelief,simulateAcademyWorld,hash,rng,shuffle} from './academyLookahead.js';
export const TACTICS_VERSION='academy-tactics-v1';
export const TACTICS_POLICIES=Object.freeze({
 measured:Object.freeze({move:.40,ops:.40,samples:24,disruption:.15}),
 planning:Object.freeze({move:.65,ops:.60,samples:24,disruption:.15}),
 careful:Object.freeze({move:.25,ops:.50,samples:24,disruption:.15}),
});
export const tacticsPolicyOf=id=>Object.hasOwn(TACTICS_POLICIES,id)?id:'measured';
export const tacticsLobbyFields=enabled=>enabled===true?{advisorMode:'fair',advisorTacticsVersion:TACTICS_VERSION}:{};
const COLORS=['RED','YELLOW','GREEN','BLUE'],DISC={RED:'D',YELLOW:'I',GREEN:'S',BLUE:'C'};
const ACTION_COMP={'Molting Mask':4,'Scent Check':3,'Follow the Tail':3,'Scatter!':3,'Den Signal':3,'Alpha Call':3,'No-Go Zone':2,'Hold Still':2,'Kick Up Dust':3,'Pack Tinker':3,'Mask Swap':2,'Nose for Trouble':3,'Burrow Beacon':2};
const BASE=['SHEEPDOG_PATROL','DOG_CHARGE','DEN_RED','DEN_BLUE','DEN_GREEN','DEN_YELLOW','HIDDEN_NEST','ROOSTER_CROW','ROOSTER_CROW','ROOSTER_CROW'];
const choose=(a,r)=>a[Math.floor(r()*a.length)],clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Copy mutable legal fields only; the normalized learning profile and past
// observations are immutable and can be shared across hypothetical worlds.
const clone=v=>({...v,me:{...v.me,loot:[...v.me.loot],hand:[...v.me.hand]},playersPublic:v.playersPublic.map(p=>({...p})),flags:{...v.flags,denImmune:{...v.flags.denImmune},myScentTargets:[...v.flags.myScentTargets]},eventSlots:[...v.eventSlots],publicDiscard:v.publicDiscard.map(p=>({...p})),observedDecisions:[...v.observedDecisions],availability:{...v.availability}});
const currentKnown=v=>v.eventSlots[v.eventCursor]?.eventId||null;
const supported=new Set(['Den Signal','Nose for Trouble','Burrow Beacon','Hold Still','Kick Up Dust','Molting Mask','Mask Swap','Alpha Call','Scent Check','Follow the Tail','Pack Tinker']);
function updateBelief(v){
 const known=currentKnown(v);if(known){v.nextEvent={kind:'known',events:[{eventId:known,probability:1}]};return;}
 const observed=v.eventSlots.filter(Boolean).map(x=>x.eventId),bags=[];
 for(const a of ['MAGPIE_SNITCH','SILENT_ALARM'])for(const b of ['SECOND_CHARGE','PAINT_BOMB_NEST']){
  const bag=[...BASE,a,b];let ok=true;for(const ev of observed){const i=bag.indexOf(ev);if(i<0){ok=false;break;}bag.splice(i,1);}if(ok&&bag.length)bags.push(bag);
 }
 const counts=new Map();for(const bag of bags)for(const e of bag)counts.set(e,(counts.get(e)||0)+1/bags.length/bag.length);
 v.nextEvent={kind:counts.size?'estimated-unordered-bag':'unknown',events:[...counts].sort(([a],[b])=>a.localeCompare(b)).map(([eventId,probability])=>({eventId,probability}))};
}
function invalidate(v){v.eventSlots=v.eventSlots.map(x=>x?.source==='revealed'?x:null);v.trackVersion++;updateBelief(v);}
function shuffleFuture(v,track,r){track.splice(v.eventCursor,track.length-v.eventCursor,...shuffle(track.slice(v.eventCursor),r));invalidate(v);}
function lootDraw(r){const x=r();return x<20/36?{type:'Egg',points:1}:x<30/36?{type:'Hen',points:2}:{type:'Prize Hen',points:3};}
function actionPool(v){
 const bag=Object.entries(ACTION_COMP).flatMap(([k,n])=>Array(n).fill(k));
 for(const card of [...v.me.hand,...v.publicDiscard.map(x=>x.name)]){const i=bag.indexOf(card);if(i>=0)bag.splice(i,1);}
 // Public composition only; unknown rival hands make the true remaining deck
 // uncertain. Fall back to the public initial distribution if all cards known.
 return bag.length?bag:Object.entries(ACTION_COMP).flatMap(([k,n])=>Array(n).fill(k));
}
function move(v,track,o,r){
 if(o.choice==='SNATCH'){if(!v.lootDeckCount)return false;const loot=lootDraw(r);v.me.loot.push(loot);v.me.lootPoints+=loot.points;v.lootDeckCount--;}
 else if(o.choice==='FORAGE'){const pool=actionPool(v);for(let i=0;i<2&&v.actionDeckCount>0&&pool.length;i++){const j=Math.floor(r()*pool.length);v.me.hand.push(pool.splice(j,1)[0]);v.actionDeckCount--;}}
 else if(o.choice==='SCOUT'){
  const pos=o.params?.position-1;if(!Number.isInteger(pos)||pos<v.eventCursor||pos>=track.length||v.flags.scatter||v.flags.blockedScoutPositions.includes(pos+1))return false;
  v.eventSlots[pos]={index:pos,eventId:track[pos],source:'ownScout'};updateBelief(v);
 }else if(o.choice==='SHIFT'){
  const [a,b]=(o.params?.positions||[]).map(x=>x-1);if(v.flags.lockEvents||v.flags.lockHead||!Number.isInteger(a)||!Number.isInteger(b)||a===b||Math.min(a,b)<v.eventCursor||Math.max(a,b)>=track.length)return false;
  [track[a],track[b]]=[track[b],track[a]];invalidate(v);
 }else return false;
 v.me.movedThisRound=true;return true;
}
function setColor(v,p,c){p.denColor=c;p.discProfile=DISC[c];if(p.id===v.me.id){v.me.denColor=c;v.me.discProfile=DISC[c];}}
function play(v,track,o,r){
 if(o.choice==='PASS')return true;
 const card=o.cardName,p=o.params||{},at=v.me.hand.indexOf(card);
 if(v.flags.opsLocked||o.choice!=='PLAY'||!supported.has(card)||at<0)return false;
 const target=v.playersPublic.find(x=>x.id===p.targetId&&x.inYard&&x.id!==v.me.id);
 if(['Mask Swap','Alpha Call','Scent Check','Follow the Tail'].includes(card)&&!target)return false;
 if(card==='Mask Swap'&&target.denColor===v.me.denColor)return false;
 if(card==='Kick Up Dust'&&v.flags.lockEvents)return false;
 if(card==='Den Signal'&&v.flags.denImmune[v.me.denColor])return false;
 if(card==='Burrow Beacon'&&v.flags.lockEvents)return false;
 if(card==='Pack Tinker'&&(!v.me.hand.some((x,i)=>i!==at&&x===p.giveName)||!v.publicDiscard.some(x=>x.uid===p.takeUid&&x.name===p.takeName)))return false;
 v.me.hand.splice(at,1);v.me.actionsPlayedThisRound++;
 // Model only publicly visible discard, not actual runtime UIDs.
 const newUid='academy-sim-'+v.me.actionsPlayedThisRound;
 v.publicDiscard.push({uid:newUid,name:card});
 if(card==='Den Signal')v.flags.denImmune[v.me.denColor]=true;
 if(card==='Nose for Trouble'){const predictions=v.flags.myPredictionIds||(v.flags.myPredictionId?[v.flags.myPredictionId]:[]);if(predictions.length)v.flags.myPredictionIds=[...predictions,p.eventId];else v.flags.myPredictionId=p.eventId;}
 if(card==='Burrow Beacon')v.flags.lockEvents=true;
 if(card==='Hold Still')v.flags.opsLocked=true;
 if(card==='Kick Up Dust')shuffleFuture(v,track,r);
 if(card==='Molting Mask'){const newColor=choose(COLORS.filter(c=>c!==v.me.denColor),r);setColor(v,v.playersPublic.find(x=>x.id===v.me.id),newColor);}
 if(card==='Mask Swap'){const previous=v.me.denColor;setColor(v,v.playersPublic.find(x=>x.id===v.me.id),target.denColor);setColor(v,target,previous);}
 if(card==='Alpha Call'){v.leadFoxId=target.id;v.me.isLead=false;v.observedDecisions=v.observedDecisions.filter(x=>x.source!=='leadFox');}
 if(card==='Scent Check'){if(!v.flags.myScentTargets.includes(target.id))v.flags.myScentTargets.push(target.id);}
 if(card==='Follow the Tail')v.flags.followTargetId=target.id;
 if(card==='Pack Tinker'){const take=v.publicDiscard.find(x=>x.uid===p.takeUid),give=v.me.hand.indexOf(p.giveName);v.me.hand[give]=take.name;take.name=p.giveName;}
 return true;
}
function opsView(v){v.phase='ACTIONS';v.availability={move:false,actions:!v.flags.opsLocked,decision:false};return v;}
function decisionView(v){v.phase='DECISION';v.availability={move:false,actions:false,decision:true};return v;}
// Candidate second play is chosen from the SAME legitimate heuristic as the
// real turn, using only legally observed hypothetical effects. A legal
// second action is conditional on receiving another turn, never guaranteed.
function followup(v,enumerateOps){
 if(v.flags.opsLocked)return null;
 const opts=enumerateOps(opsView(v),false).filter(o=>o.choice==='PLAY'&&supported.has(o.cardName)).sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 // Permit a small speculative marginal card only when the expected utility of
 // the *whole combination* beats saving it. Never play predetermined combos.
 return opts[0]&&opts[0].score>.22?opts[0]:null;
}
function summarize(results,n){
 const value=results.reduce((a,b)=>a+b.score,0)/n,captureRisk=results.reduce((a,b)=>a+Number(b.caught),0)/n;
 const win=results.reduce((a,b)=>a+b.win,0)/n,reserve=results.reduce((a,b)=>a+b.reserve,0)/n,team=results.reduce((a,b)=>a+b.team,0)/n;
 const freq={};for(const x of results)if(x.follow)freq[x.follow]=(freq[x.follow]||0)+1;
 const combo=Object.entries(freq).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
 return {expectedScore:value,captureRisk,winShare:win,reserve,team,followUp:combo?.[0]||null,followRate:combo?combo[1]/n:0};
}
function reserveValue(v,stayed){
 if(!stayed)return 0;
 const horizon=clamp((v.trackLength-v.eventCursor-1)/5,0,1)*(v.roosterSeen>=2?.4:1);
 return horizon*v.me.hand.reduce((s,c,i)=>s+(i>=5?.03:['Den Signal','Mask Swap','Nose for Trouble','Burrow Beacon'].includes(c)?.35:.18),0);
}
function playWorld(v,track,o,pattern,seed,policy,callbacks){
 const world=clone(v),t=[...track],r=rng(seed^0xABC123),startCards=world.me.hand.length;
 if(v.phase==='MOVE'){if(!move(world,t,o,r))return null;opsView(world);}
 else if(!play(world,t,o,r))return null;
 let follow=null;
 // MOVE can anticipate up to two plays in this round; ACTIONS can plan one
 // additional play after the selected card. PASS assumes cards are saved.
 if(pattern&&o.choice!=='PASS'){
  const n=v.phase==='MOVE'?2:1;
  for(let i=0;i<n;i++){const next=followup(world,callbacks.ops);if(!next||!play(world,t,next,r))break;follow=follow?follow+' + '+next.cardName:next.cardName;}
 }
 // Opponent interference scenario: no actual hidden hands read. This
 // approximate probability values Beacon/Hold Still and fragile intel.
 const rivals=world.playersPublic.filter(p=>p.inYard&&p.id!==world.me.id);
 const disturbance=rng(seed^0x7358A4F1);if(rivals.length&&!world.flags.opsLocked&&!world.flags.lockEvents&&disturbance()<policy.disruption)shuffleFuture(world,t,disturbance);
 decisionView(world);
 // Scent Check may reveal a hypothetical committed decision. Choose the
 // target's simulated decision using lawful behavior priors, not event id.
 for(const id of world.flags.myScentTargets){
  if(world.observedDecisions.some(x=>x.targetId===id))continue;
  const target=rivals.find(x=>x.id===id);if(!target)continue;
  const d=r()<callbacks.predict(world,target)?'DASH':r()<.28?'BURROW':'LURK';
  world.observedDecisions.push({targetId:id,decision:d,source:'scentCheck',observedAtMs:0,round:world.round});
 }
 const picks=callbacks.decisions(world).sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 if(!picks[0])return null;
 const priors=new Map(rivals.map(p=>[p.id,callbacks.predict(world,p)])),result=simulateAcademyWorld(world,t,picks[0].choice,seed,priors);
 if(!result)return null;
 const team=rivals.filter(p=>p.denColor===world.me.denColor).length;
 return {...result,reserve:reserveValue(world,result.stayed),team:team*(world.flags.denImmune[world.me.denColor]?0.12:0),follow,spent:Math.max(0,startCards-world.me.hand.length)};
}
const merit=(s,style)=>s.expectedScore+s.reserve+s.team-(style==='defensive'?.8:.25)*s.captureRisk+(style==='aggressive'?.75:0)*s.winShare;
export function evaluateTactics(view,candidates,callbacks,{style='defensive',policyId='measured'}={}){
 if(view?.modelVersion!=='fair-view-v1'||!Object.isFrozen(view)||'game'in view||'eventTrack'in view)throw Error('Academy tactics requires frozen fair view');
 if(!['MOVE','ACTIONS'].includes(view.phase)||!candidates.length||!view.me.denColor||view.flags.opsLocked)return null;
 const policy=TACTICS_POLICIES[tacticsPolicyOf(policyId)],beliefs=compileEventBeliefs(view);if(!beliefs.length)return null;
 const sorted=[...candidates].sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 // Explore a bounded shortlist of distinct actions. Every original legal
 // candidate remains selectable via its incumbent score, never a hard cap.
 const shortlist=view.phase==='MOVE'?sorted.slice(0,5):[
  ...sorted.filter(o=>o.choice==='PASS'),...sorted.filter(o=>o.choice==='PLAY'&&!o.deprioritized&&supported.has(o.cardName)).slice(0,5)];
 if(shortlist.length<2)return null;
 const random=rng(hash({...view,academyTacticsPolicy:undefined,academyPolicy:undefined})),worlds=Array.from({length:policy.samples},()=>({track:sampleEventBelief(beliefs,random),seed:Math.floor(random()*4294967296)}));
 const predictions=[];
 for(const o of shortlist){
  // Both patterns use identical worlds. Pick a plan only by its aggregate
  // value across these worlds, NEVER the best hidden-world action.
  const patterns=o.choice==='PASS'?[false]:[false,true];
  const outcomes=[];
  for(const plan of patterns){const rows=worlds.map(w=>playWorld(view,w.track,o,plan,w.seed,policy,callbacks));if(rows.some(x=>x==null))continue;const s=summarize(rows,rows.length);outcomes.push({...s,utility:merit(s,style),plan});}
  if(!outcomes.length)continue;
  outcomes.sort((a,b)=>b.utility-a.utility);const selected=outcomes[0],alone=outcomes.find(x=>!x.plan);
  predictions.push({key:o.key,...selected,comboGain:alone?selected.utility-alone.utility:0,samples:policy.samples});
 }
 if(predictions.length<2)return null;
 // Compare to PASS in ACTIONS; MOVE uses the baseline's highest-ranked move.
 const anchor=predictions.find(x=>x.key===(view.phase==='ACTIONS'?'PASS':sorted[0].key))||predictions[0];
 return {version:TACTICS_VERSION,policy:policyId,blend:view.phase==='MOVE'?policy.move:policy.ops,samples:policy.samples,anchor:anchor.key,options:predictions.map(p=>({...p,delta:p.utility-anchor.utility}))};
}
