// Independent seeded, actual engine/runner RAIDs; no live Firebase writes.
// The designated Klaus seat is automated and labeled as synthetic, not a human.
import fs from "node:fs";
import path from "node:path";
import {runRaid} from "./benchmark.mjs";
import {completedDecisionRows,normalizeLearningModel} from "../../docs/js/bots/core/learningModel.js";
import {VALIDATED_OUTCOME_PROFILE} from "../../docs/js/bots/core/validatedOutcomeProfile.js";
const output=process.argv[2];if(!output)throw Error("Pass private output directory (outside repo)");
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Amsterdam",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const requestedDate=process.argv[3]||today;
if(!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)||!Number.isFinite(Date.parse(requestedDate+"T00:00:00Z")))throw Error("Invalid date");
const daySeed=Math.floor(Date.parse(requestedDate+"T00:00:00Z")/86400000)*100;
const root=path.join(output,requestedDate);fs.mkdirSync(root,{recursive:true,mode:0o700});
let raids=0,decisions=0,newRaids=0,attempted=0,failures=[];
const policy=VALIDATED_OUTCOME_PROFILE.policies[4]||null;
const statePath=process.argv[4];
const previous=statePath&&fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,"utf8")):null;
const learningModel=normalizeLearningModel(previous?.champion?.model);
const forecastRevision=learningModel?previous.champion.revision:0;
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
for(let i=0;i<30&&(raids<3||decisions<60);i++){
  const seed=daySeed+i,gameId="daily-"+requestedDate+"-"+String(i+1).padStart(2,"0"),dest=path.join(root,gameId+".json");
  if(fs.existsSync(dest)){
    const row=read(dest);if(row.gameId!==gameId||row.mode!=="synthetic-offline")throw Error("Invalid prior daily RAID");
    raids++;decisions+=completedDecisionRows(row).length;continue;
  }
  attempted++;
  const focalSeat="seat"+i%4, result=await runRaid(seed,4,true,{learning:true,learningModel,variant:policy,applyAll:true,focalSeat,exportLearningRaid:true,gameId,createdAt:new Date().toISOString()});
  if(!result.learningRaid||result.error){failures.push({seed,error:(result.error||"incomplete").split("\n")[0]});continue;}
  const count=completedDecisionRows(result.learningRaid).length;if(!count){failures.push({seed,error:"No completed decisions"});continue;}
  const tmp=dest+".tmp";result.learningRaid.syntheticForecastRevision=forecastRevision;result.learningRaid.syntheticOutcomePolicy=policy;fs.writeFileSync(tmp,JSON.stringify(result.learningRaid,null,2),{mode:0o600});fs.renameSync(tmp,dest);
  newRaids++;raids++;decisions+=count;
}
console.log(JSON.stringify({date:requestedDate,mode:"synthetic actual engine",policyForNewRaids:policy,forecastRevisionForNewRaids:forecastRevision,raids,decisions,newRaids,attempted,failures,metMinimum:raids>=3&&decisions>=60},null,2));
if(raids<3||decisions<60)process.exitCode=1;
