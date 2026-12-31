// One focal bot adopts a policy while all other seats and initial seed stay matched.
// Actual engine, actual fair bot runner, one in-memory game at a time; no Firebase.
import {runRaid} from "./benchmark.mjs";
import {loadFrozenForecast} from "./frozenForecast.mjs";
const {model:learningModel,profile:forecast}=loadFrozenForecast();
const args=process.argv.slice(2);
const runs=Number(args[0]||80),start=Number(args[1]||8001),n=Number(args[2]||4);
const variants=args[3]?.split(",")||["exit-aware","combo-aware","joint"];
const incumbent=args[4]||null;
if(!Number.isSafeInteger(runs)||runs<1||runs>800||![4,7].includes(n)||variants.some(v=>!["exit-aware","combo-aware","joint"].includes(v))||(incumbent&&!["exit-aware","combo-aware","joint"].includes(incumbent)))throw Error("Invalid experiment arguments");
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function stats(d){const avg=mean(d);const se=d.length>1?Math.sqrt(d.reduce((s,x)=>s+(x-avg)**2,0)/(d.length-1)/d.length):null;return {mean:avg,se,lower95:se==null?null:avg-1.96*se,upper95:se==null?null:avg+1.96*se};}
function score(r,id){const p=r.players.find(p=>p.id===id),max=Math.max(...r.players.map(p=>p.score)),ties=r.players.filter(p=>p.score===max).length;return {score:p.score,win:p.score===max?1/ties:0,caught:Number(p.caught),escaped:Number(p.dashed)};}
function combos(r){
  const out={scoutNose:0,scoutLock:0,scoutProtection:0,packProtection:0,multi:0,forageThenDash:0,packThenDash:0,noseThenDust:0,shift:0,scout:0,snatch:0,forage:0};
  const rows=r.focalTrace||[];
  const byRound=Map.groupBy(rows,x=>x.round);
  for(const rr of byRound.values()){
    const moves=rr.filter(x=>x.kind==="BOT_MOVE").map(x=>x.choice),cards=rr.filter(x=>x.kind==="BOT_OPS"&&x.choice!=="ACTION_PASS").map(x=>x.card||x.choice.replace("ACTION_","")),d=rr.find(x=>x.kind==="BOT_DECISION")?.choice;
    for(const [name,choice] of [["shift","MOVE_SHIFT"],["scout","MOVE_SCOUT"],["snatch","MOVE_SNATCH"],["forage","MOVE_FORAGE"]])out[name]+=Number(moves.includes(choice));
    const protection=cards.some(c=>["Den Signal","Mask Swap","Molting Mask"].includes(c));
    if(moves.includes("MOVE_SCOUT")){out.scoutNose+=Number(cards.includes("Nose for Trouble"));out.scoutLock+=Number(cards.includes("Burrow Beacon"));out.scoutProtection+=Number(protection);}
    if(cards.includes("Pack Tinker")){out.packProtection+=Number(protection);out.packThenDash+=Number(d==="DECISION_DASH");}
    if(cards.includes("Nose for Trouble")&&cards.indexOf("Kick Up Dust")>cards.indexOf("Nose for Trouble"))out.noseThenDust++;
    out.multi+=Number(cards.length>1);out.forageThenDash+=Number(moves.includes("MOVE_FORAGE")&&d==="DECISION_DASH");
  }
  return out;
}
const aggregate=rows=>Object.fromEntries(Object.keys(rows[0]||{}).map(k=>[k,rows.reduce((s,r)=>s+r[k],0)]));
const results=Object.fromEntries(variants.map(v=>[v,[]]));
for(let seed=start;seed<start+runs;seed++){
  const focalSeat="seat"+((seed-start)%n);
  const control=await runRaid(seed,n,true,{learning:true,learningModel,focalSeat,incumbentVariant:incumbent});
  for(const variant of variants){
    const candidate=await runRaid(seed,n,true,{learning:true,learningModel,focalSeat,variant,incumbentVariant:incumbent});
    if(control.error||candidate.error||!control.finished||!candidate.finished){results[variant].push({seed,error:(control.error||candidate.error||"incomplete").split("\n")[0]});continue;}
    const base=score(control,focalSeat),test=score(candidate,focalSeat);
    results[variant].push({seed,base,test,baselineCombos:combos(control),candidateCombos:combos(candidate),changed:JSON.stringify(control.focalTrace?.map(x=>x.choice))!==JSON.stringify(candidate.focalTrace?.map(x=>x.choice))});
  }
}
const report={forecast,rotation:"original-seat-v1",method:"Matched initial world; only a rotating focal bot adopts alternative; all outcomes resolved by actual engine. Score/win results causal for policy comparison within this simulator, not individual card efficacy or human performance.",n,runs,start,incumbent,groups:{}};
for(const [v,rows] of Object.entries(results)){
  const valid=rows.filter(x=>!x.error);
  report.groups[v]={paired:valid.length,stalls:rows.length-valid.length,errors:rows.filter(x=>x.error).slice(0,3),changed:valid.filter(x=>x.changed).length,
    baselineScore:mean(valid.map(x=>x.base.score)),candidateScore:mean(valid.map(x=>x.test.score)),scoreDelta:stats(valid.map(x=>x.test.score-x.base.score)),
    baselineWinShare:mean(valid.map(x=>x.base.win)),candidateWinShare:mean(valid.map(x=>x.test.win)),winDelta:stats(valid.map(x=>x.test.win-x.base.win)),
    baselineCapture:mean(valid.map(x=>x.base.caught)),candidateCapture:mean(valid.map(x=>x.test.caught)),
    baselineCombos:aggregate(valid.map(x=>x.baselineCombos)),candidateCombos:aggregate(valid.map(x=>x.candidateCombos))};
}
console.log(JSON.stringify(report,null,2));
