import {runRaid} from "./benchmark.mjs";
import {loadFrozenForecast} from "./frozenForecast.mjs";
const {model:learningModel,profile:forecast}=loadFrozenForecast();
const runs=Number(process.argv[2]||100),start=Number(process.argv[3]||11001),n=Number(process.argv[4]||4);
if(!Number.isSafeInteger(runs)||runs<1||runs>800||![4,7].includes(n))throw Error("Invalid arguments");
const groups={baseline:[],experiment:[]};
for(let i=start;i<start+runs;i++){
  groups.baseline.push(await runRaid(i,n,true,{learning:true,learningModel}));
  groups.experiment.push(await runRaid(i,n,true,{learning:true,learningModel,variant:"exit-aware",applyAll:true}));
}
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
const report={forecast,rotation:"original-seat-v1",method:"All seats adopt candidate; separate matched start-seed balance check. No live Firebase.",runs,start,n,groups:{}};
for(const [group,rows] of Object.entries(groups)){
  const valid=rows.filter(r=>r.finished&&!r.error),players=valid.flatMap(r=>r.players);
  report.groups[group]={finished:valid.length,stalls:rows.length-valid.length,meanPlayerScore:mean(players.map(p=>p.score)),meanWinnerScore:mean(valid.map(r=>Math.max(...r.players.map(p=>p.score)))),meanRounds:mean(valid.map(r=>r.rounds)),captureRate:mean(players.map(p=>+p.caught)),shiftPerRaid:mean(valid.map(r=>r.moves.filter(x=>x==="MOVE_SHIFT").length)),cardsPerRaid:mean(valid.map(r=>r.ops.filter(x=>x!=="ACTION_PASS").length))};
}
console.log(JSON.stringify(report,null,2));
