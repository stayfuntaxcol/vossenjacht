// One predeclared challenger against the private current tactical champion
// per cycle. Uses independent seeds and real runner/engine; only aggregate
// results persist. No API, database writes, code edits or deployment.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {academyGate} from './academy-gate.mjs';
import {TACTICS_POLICIES} from '../../docs/js/bots/core/academyTactics.js';
const root=process.argv[2];if(!root||!process.env.VOSSENJACHT_PROFILE)throw Error('Provide private directory and VOSSENJACHT_PROFILE');
fs.mkdirSync(root,{recursive:true,mode:0o700});
const stateFile=path.join(root,'state.json'),date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),dest=path.join(root,date+'.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const write=(f,v)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(v,null,2),{mode:0o600});fs.renameSync(f+'.tmp',f);};
const prior=fs.existsSync(stateFile)?read(stateFile):{nextSeed:62000001,champion:'incumbent',cycles:0,totalCompleteRaids:0};
if(!Number.isSafeInteger(prior.nextSeed)||prior.nextSeed<62000001||!['incumbent',...Object.keys(TACTICS_POLICIES)].includes(prior.champion))throw Error('Invalid tactical state');
if(fs.existsSync(dest)){
 const done=read(dest);if(prior.lastCompletedDate!==date)write(stateFile,{...prior,champion:done.champion,cycles:prior.cycles+1,totalCompleteRaids:prior.totalCompleteRaids+done.completeRaids,lastCompletedDate:date});
 console.log(JSON.stringify(done,null,2));process.exit(0);
}
const start=prior.nextSeed,pool=Object.keys(TACTICS_POLICIES).filter(k=>k!==prior.champion),policy=pool[prior.cycles%pool.length];
// Reserve before running; interrupted validation never reuses holdout seeds.
write(stateFile,{...prior,nextSeed:start+1000,attemptedDate:date});
function run(count,seed,mode){
 const res=spawnSync(process.execPath,['--import','./tests/support/offline-loader.mjs','tests/offline/tactics-league.mjs',String(count),String(seed),mode,policy,prior.champion],{encoding:'utf8',timeout:360000,maxBuffer:2e6,env:{...process.env,ACADEMY_DECISION_POLICY:''}});
 if(res.status!==0)throw Error('Tactical league failed '+mode+': '+(res.error?.message||res.stderr?.split('\n').at(-2)||res.status));return JSON.parse(res.stdout);
}
const focal=run(200,start,'focal'),balance=run(100,start+400,'all'),gate=academyGate(focal,balance);
const result={date,mode:'tactics offline self-play',reservedSeedRange:[start,start+999],previousChampion:prior.champion,champion:gate.qualifies?policy:prior.champion,candidate:policy,completeRaids:2*(focal.paired+balance.paired),holdout:focal,balance,gate};
write(dest,result);write(stateFile,{nextSeed:start+1000,champion:result.champion,cycles:prior.cycles+1,totalCompleteRaids:prior.totalCompleteRaids+result.completeRaids,lastCompletedDate:date});
console.log(JSON.stringify(result,null,2));
