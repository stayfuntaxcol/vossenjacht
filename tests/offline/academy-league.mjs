// Matched seeds, real engine + bot runner; no Firebase. Save aggregate results only.
// Calibration, independent challenge, and all-seat balance must use disjoint seeds.
import {runRaid} from './benchmark.mjs';
import {loadFrozenForecast} from './frozenForecast.mjs';
const {model,profile}=loadFrozenForecast();
const nRuns=Number(process.argv[2]||100),start=Number(process.argv[3]||32001),mode=process.argv[4]||'focal',policy=process.argv[5]||'balanced',basePolicy=process.argv[6]||'incumbent';
if(!Number.isSafeInteger(nRuns)||nRuns<2||nRuns>1000||!Number.isSafeInteger(start)||start<1||!['focal','all'].includes(mode))throw Error('Usage: count seedStart focal|all');
const mean=x=>x.reduce((s,n)=>s+n,0)/x.length;
const rows=[],errors=[];let totalAudits=0,elapsed=0;
function summarize(r,seat){
 if(r.error||!r.finished)return null;
 const p=r.players.find(p=>p.id===seat),winner=Math.max(...r.players.map(p=>p.score));
 return {focal:p.score,win:p.score===winner?1/r.players.filter(x=>x.score===winner).length:0,caught:Number(p.caught),
  avg:mean(r.players.map(x=>x.score)),winner,capture:mean(r.players.map(x=>Number(x.caught))),rounds:r.rounds,
  cards:r.ops.filter(x=>x!=='ACTION_PASS').length,shift:r.moves.filter(x=>x==='MOVE_SHIFT').length,audits:r.academyAudits};
}
for(let i=0;i<nRuns;i++){
 const seed=start+i,seat='seat'+i%4,base={learning:true,learningModel:model,incumbentVariant:'exit-aware',discEnabled:true,focalSeat:seat};
 const old=await runRaid(seed,4,true,{...base,...(basePolicy==='incumbent'?{}:{academyEnabled:true,academyPolicy:basePolicy,applyAll:mode==='all'})});
 const t=performance.now();
 const candidate=await runRaid(seed,4,true,{...base,academyEnabled:true,academyPolicy:policy,applyAll:mode==='all'});
 elapsed+=performance.now()-t;
 const a=summarize(old,seat),b=summarize(candidate,seat);
 if(!a||!b||(basePolicy==='incumbent'?a.audits!==0:!a.audits)||!b.audits){errors.push({seed,baseline:old.error?.split('\n')[0],candidate:candidate.error?.split('\n')[0],audits:[a?.audits,b?.audits]});continue;}
 totalAudits+=b.audits;rows.push({a,b});if((i+1)%25===0)console.error('done',i+1,'/',nRuns);
}
const metrics=['focal','win','caught','avg','winner','capture','rounds','cards','shift'];
function summary(arm){return Object.fromEntries(metrics.map(m=>[m,mean(rows.map(x=>x[arm][m]))]));}
function interval(m){const d=rows.map(x=>x.b[m]-x.a[m]),avg=mean(d),se=Math.sqrt(d.reduce((s,x)=>s+(x-avg)**2,0)/(d.length-1)/d.length);return {mean:avg,lower95:avg-1.96*se,upper95:avg+1.96*se};}
console.log(JSON.stringify({profile,nRuns,start,mode,policy,basePolicy,paired:rows.length,errors,baseline:summary('a'),candidate:summary('b'),delta:Object.fromEntries(metrics.map(m=>[m,interval(m)])),totalAudits,candidateRaidMeanMs:elapsed/nRuns},null,2));
if(errors.length)process.exitCode=1;
