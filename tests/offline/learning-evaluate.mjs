// Private offline evaluation only. Never commit input logs.
import fs from "node:fs";
import {completedDecisionRows,emptyLearningModel,updateLearningModel,learnedDashProbability} from "../../docs/js/bots/core/learningModel.js";
const arg=process.argv.slice(2);
const split=arg.indexOf("--holdout");
if(arg[0]!=="--train"||split<2||split===arg.length-1)throw Error("Usage: --train <raid.json> [...] --holdout <raid.json> [...]");
const read=paths=>paths.map(p=>JSON.parse(fs.readFileSync(p)));
const train=read(arg.slice(1,split)),holdout=read(arg.slice(split+1));
const identity=r=>r.gameId||r.game?.code;
const ids=rs=>rs.map(identity);
const all=[...ids(train),...ids(holdout)];
if(all.some(x=>typeof x!=="string"||!x)||new Set(all).size!==all.length)throw Error("Distinct whole RAID IDs/codes are required");
if([...train,...holdout].some(r=>!completedDecisionRows(r).length))throw Error("Each RAID needs completed, revealed decisions");
let model=emptyLearningModel();
for(const raid of train)model=updateLearningModel(model,raid);
const priors={D:.29,I:.24,S:.14,C:.19,H:.22,B:.22};
const clamp=x=>Math.max(.04,Math.min(.90,x));
let count=0,baseBrier=0,learnedBrier=0,baseLog=0,learnedLog=0,adjusted=0;
for(const raid of holdout){
  const past=new Map();
  for(const row of completedDecisionRows(raid)){
    const h=past.get(row.playerId)||{total:0,dash:0},y=+(row.choice==="DASH");
    const baseline=clamp((h.dash+3*priors[row.profile])/(h.total+3)+.07*row.crows+.18*(row.round-1)/11);
    const q=learnedDashProbability(model,{...row,baseline}).probability;
    count++;adjusted+=+(q!==baseline);
    baseBrier+=(baseline-y)**2;learnedBrier+=(q-y)**2;
    baseLog-=y?Math.log(baseline):Math.log(1-baseline);
    learnedLog-=y?Math.log(q):Math.log(1-q);
    past.set(row.playerId,{total:h.total+1,dash:h.dash+y});
  }
}
console.log(JSON.stringify({trainRaids:model.raids,trainDecisions:model.observations,holdoutRaids:holdout.length,holdoutDecisions:count,adjusted,baseBrier:baseBrier/count,learnedBrier:learnedBrier/count,baseLog:baseLog/count,learnedLog:learnedLog/count},null,2));
