// Offline Academy training cycle. Runs the actual benchmark engine on fresh
// deterministic worlds. Stores only aggregate comparisons and champion status.
// Use a private, persistent output directory OUTSIDE the repo. No Firestore/API.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {academyGate} from './academy-gate.mjs';
import {ACADEMY_POLICIES} from '../../docs/js/bots/core/academyLookahead.js';
const root=process.argv[2];if(!root||!process.env.VOSSENJACHT_PROFILE)throw Error('Provide private output dir and VOSSENJACHT_PROFILE');
fs.mkdirSync(root,{recursive:true,mode:0o700});
const stateFile=path.join(root,'state.json'),date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const write=(f,v)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(v,null,2),{mode:0o600});fs.renameSync(f+'.tmp',f);};
const prior=fs.existsSync(stateFile)?read(stateFile):{nextSeed:40001,champion:'incumbent',cycles:0,totalCompleteRaids:0};
const resultFile=path.join(root,date+'.json');
if(fs.existsSync(resultFile)){
 const result=read(resultFile);
 if(prior.lastCompletedDate!==date)write(stateFile,{...prior,champion:result.champion,cycles:prior.cycles+1,totalCompleteRaids:prior.totalCompleteRaids+result.completeRaids,lastCompletedDate:date});
 console.log(JSON.stringify(result,null,2));process.exit(0);
}
if(!Number.isSafeInteger(prior.nextSeed)||prior.nextSeed<40001||!['incumbent',...Object.keys(ACADEMY_POLICIES)].includes(prior.champion))throw Error('Invalid academy state');
// Reserve all seeds before testing. A crashed cycle cannot reuse a holdout.
const start=prior.nextSeed;write(stateFile,{...prior,nextSeed:start+1000,attemptedDate:date});
function run(count,seed,mode,policy){
 const proc=spawnSync(process.execPath,['--import','./tests/support/offline-loader.mjs','tests/offline/academy-league.mjs',String(count),String(seed),mode,policy,prior.champion],{encoding:'utf8',timeout:240000,maxBuffer:2e6});
 if(proc.status!==0)throw Error('Academy benchmark failed: '+policy+' '+mode+' '+(proc.error?.message||proc.stderr?.split('\n').at(-2)||proc.status));
 return JSON.parse(proc.stdout);
}
let total=0;
const pool=Object.keys(ACADEMY_POLICIES).filter(p=>p!==prior.champion);
// Rotate up to four challenger strategies daily; keep diverse profiles in the
// league. Calibration never includes holdout seeds.
const candidates=Array.from({length:Math.min(4,pool.length)},(_,i)=>pool[(prior.cycles*4+i)%pool.length]);
const calibration=[];
for(const policy of candidates){
 const focal=run(60,start,'focal',policy),balance=run(40,start+100,'all',policy);total+=2*(focal.paired+balance.paired);
 const merit=focal.delta.focal.mean+1.5*balance.delta.winner.mean-.8*Math.max(0,100*focal.delta.caught.mean);
 calibration.push({policy,merit,focal,balance});
}
calibration.sort((a,b)=>b.merit-a.merit||a.policy.localeCompare(b.policy));
const candidate=calibration[0].policy;
const focal=run(200,start+200,'focal',candidate),balance=run(100,start+500,'all',candidate);total+=2*(focal.paired+balance.paired);
const gate=academyGate(focal,balance);
const result={date,mode:'offline self-play',reservedSeedRange:[start,start+999],previousChampion:prior.champion,champion:gate.qualifies?candidate:prior.champion,candidate,completeRaids:total,calibration,holdout:focal,balance,gate};
write(resultFile,result);write(stateFile,{nextSeed:start+1000,champion:result.champion,cycles:prior.cycles+1,totalCompleteRaids:prior.totalCompleteRaids+total,lastCompletedDate:date});
console.log(JSON.stringify(result,null,2));
