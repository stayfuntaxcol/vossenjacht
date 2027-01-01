// Matched seeds, real engine + bot runner; no Firebase. Save aggregate results only.
// Calibration, independent challenge, and all-seat balance must use disjoint seeds.
import {runRaid} from './benchmark.mjs';
import {loadFrozenForecast} from './frozenForecast.mjs';
const {model,profile}=loadFrozenForecast();const decisionAcademy=process.env.ACADEMY_DECISION_POLICY||null;
const nRuns=Number(process.argv[2]||100),start=Number(process.argv[3]||61000001),mode=process.argv[4]||'focal',policy=process.argv[5]||'measured',basePolicy=process.argv[6]||'incumbent';
if(!Number.isSafeInteger(nRuns)||nRuns<2||nRuns>1000||!Number.isSafeInteger(start)||start<1||!['focal','all'].includes(mode))throw Error('Usage: count seedStart focal|all');
const mean=x=>x.reduce((s,n)=>s+n,0)/x.length;
const rows=[],errors=[];let totalAudits=0,elapsed=0;
const observations={baseline:{moves:{},cards:{},combos:{},multiRounds:0},candidate:{moves:{},cards:{},combos:{},multiRounds:0}};
const increment=(m,k)=>m[k]=(m[k]||0)+1;
function record(arm,r,seat){
 const o=observations[arm],groups=new Map(),playerCombos=new Map(),log=r.opsRows.filter(x=>x.choice!=='ACTION_PASS'&&(mode==='all'||x.playerId===seat));
 for(const row of r.focalTrace||[])if(mode==='focal'&&row.kind==='BOT_MOVE')increment(o.moves,row.choice);
 if(mode==='all')for(const move of r.moves)increment(o.moves,move);
 for(const x of log){increment(o.cards,x.choice);const k=x.playerId+':'+x.round;const g=groups.get(k)||{id:x.playerId,sequence:[]};g.sequence.push(x.choice.replace(/^ACTION_/,''));groups.set(k,g);}
 for(const g of groups.values())if(g.sequence.length>1){o.multiRounds++;const id=g.id,k=g.sequence.slice(0,3).join(' → ');const set=playerCombos.get(id)||new Set();set.add(k);playerCombos.set(id,set);}
 for(const[id,set]of playerCombos){const score=r.players.find(p=>p.id===id)?.score??0;for(const k of set){const c=o.combos[k]||{playerRaids:0,scoreSum:0};c.playerRaids++;c.scoreSum+=score;o.combos[k]=c;}}
}
const summarizeObservations=()=>Object.fromEntries(Object.entries(observations).map(([arm,o])=>[arm,{...o,combos:Object.fromEntries(Object.entries(o.combos).sort((a,b)=>b[1].playerRaids-a[1].playerRaids).map(([k,x])=>[k,{playerRaids:x.playerRaids,meanFinalScore:x.scoreSum/x.playerRaids}]))}]));
function summarize(r,seat){
 if(r.error||!r.finished)return null;
 const p=r.players.find(p=>p.id===seat),winner=Math.max(...r.players.map(p=>p.score));
 return {focal:p.score,win:p.score===winner?1/r.players.filter(x=>x.score===winner).length:0,caught:Number(p.caught),
  avg:mean(r.players.map(x=>x.score)),winner,capture:mean(r.players.map(x=>Number(x.caught))),rounds:r.rounds,
  cards:r.ops.filter(x=>x!=='ACTION_PASS').length,shift:r.moves.filter(x=>x==='MOVE_SHIFT').length,audits:r.tacticsAudits};
}
for(let i=0;i<nRuns;i++){
 const seed=start+i,seat='seat'+i%4,base={learning:true,learningModel:model,incumbentVariant:'exit-aware',discEnabled:true,focalSeat:seat,...(decisionAcademy?{academyEnabled:true,academyPolicy:decisionAcademy,applyAll:true}:{})};
 const old=await runRaid(seed,4,true,{...base,...(basePolicy==='incumbent'?{}:{tacticsEnabled:true,tacticsPolicy:basePolicy,applyAll:mode==='all'})});
 const t=performance.now();
 const candidate=await runRaid(seed,4,true,{...base,tacticsEnabled:true,tacticsPolicy:policy,applyAll:mode==='all'});
 elapsed+=performance.now()-t;
 const a=summarize(old,seat),b=summarize(candidate,seat);
 if(!a||!b||(basePolicy==='incumbent'?a.audits!==0:!a.audits)||!b.audits){errors.push({seed,baseline:old.error?.split('\n')[0],candidate:candidate.error?.split('\n')[0],audits:[a?.audits,b?.audits]});continue;}
 record('baseline',old,seat);record('candidate',candidate,seat);totalAudits+=b.audits;rows.push({a,b});if((i+1)%25===0)console.error('done',i+1,'/',nRuns);
}
const metrics=['focal','win','caught','avg','winner','capture','rounds','cards','shift'];
function summary(arm){return Object.fromEntries(metrics.map(m=>[m,mean(rows.map(x=>x[arm][m]))]));}
function interval(m){const d=rows.map(x=>x.b[m]-x.a[m]),avg=mean(d),se=Math.sqrt(d.reduce((s,x)=>s+(x-avg)**2,0)/(d.length-1)/d.length);return {mean:avg,lower95:avg-1.96*se,upper95:avg+1.96*se};}
console.log(JSON.stringify({profile,nRuns,start,mode,policy,basePolicy,decisionAcademy,paired:rows.length,errors,baseline:summary('a'),candidate:summary('b'),delta:Object.fromEntries(metrics.map(m=>[m,interval(m)])),totalAudits,observations:summarizeObservations(),candidateRaidMeanMs:elapsed/nRuns},null,2));
if(errors.length)process.exitCode=1;
