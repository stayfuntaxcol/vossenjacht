// Offline-only A/B experiment. Never deploy the temporary variants; no Firebase calls.
// The benchmark runs the actual runner and engine against in-memory Firestore.
import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const strategy="docs/js/bots/core/fairStrategy.js",runner="docs/js/bots/botRunner.js";
const originalS=readFileSync(strategy,"utf8"),originalR=readFileSync(runner,"utf8");
const runs=Number(process.argv[2]||100),seedStart=Number(process.env.BENCH_SEED_START||301);
function replaceExactly(s,a,b){
  if(s.split(a).length!==2)throw new Error("Experiment source drift: "+a);
  return s.replace(a,b);
}
function removeShiftPayment(s){
  const begin=s.indexOf("        // ✅ SHIFT COST: return highest loot");
  const end=s.indexOf("        const tmp = track[i1];",begin);
  if(begin<0||end<0)throw new Error("SHIFT cost block missing");
  return s.slice(0,begin)+"        // Offline experiment: no loot payment.\n"+s.slice(end);
}
function freeStrategy(s,soft){
  s=replaceExactly(s,"roundLeft(v)>0&&v.me.loot.length)","roundLeft(v)>0)");
  s=replaceExactly(s,"const cost=Math.max(...v.me.loot.map(x=>x.points));",
    soft?'const cost=.55+.35*v.eventSlots.slice(v.eventCursor).filter(x=>x && x.source!=="revealed").length;':'const cost=0;');
  if(soft){
    // Value a legal known alternative by improvement across ALL decision options,
    // instead of treating every LURK threat as a reason to rearrange the track.
    s=replaceExactly(s,"const score=benefit*(v.me.lootPoints+1)*config.risk-cost;",
      "const before=Math.max(...decisionCandidates(v,config).map(x=>x.score));\n      const after=Math.max(...decisionCandidates(v,config,[{eventId:s.eventId,probability:1}]).map(x=>x.score));\n      const score=after-before-cost-.10*(i-v.eventCursor);");
    s=replaceExactly(s,"(v.me.lootPoints+1)*.45*config.risk-cost:-cost;",
      "(v.me.lootPoints+1)*.25*config.risk*(v.me.burrowRemaining>0?.4:1)-cost:-cost;");
  }
  return s;
}
const results={method:"Matched initial seeds; actual fair runner with current paid SHIFT vs no payment with existing heuristic vs no payment with soft strategic penalty. All seats bots; no live Firebase.",runs,seedStart,groups:{}};
try{
  for(const mode of ["paid","free-naive","free-soft"]){
    writeFileSync(strategy,mode==="paid"?originalS:freeStrategy(originalS,mode==="free-soft"));
    writeFileSync(runner,mode==="paid"?originalR:removeShiftPayment(originalR));
    for(const n of [4,7]){
      const res=spawnSync(process.execPath,["--import","./tests/support/offline-loader.mjs","tests/offline/benchmark.mjs",String(runs),String(n),"fair"],{encoding:"utf8",maxBuffer:64*1024*1024,env:{...process.env,BENCH_SEED_START:String(seedStart)}});
      if(res.status!==0)throw new Error(res.stderr||res.error||"Benchmark failed");
      const start=res.stdout.lastIndexOf('{\n  "method"');
      if(start<0)throw new Error("Benchmark output missing");
      const data=JSON.parse(res.stdout.slice(start));
      const group=data.groups[n+" seats / fair"];
      const moveCount=Object.values(group.moves).reduce((a,b)=>a+b,0);
      const shifts=group.moves.MOVE_SHIFT||0;
      results.groups[n+" seats / "+mode]={...group,shiftsPerRaid:shifts/Math.max(1,group.finished),shiftShare:shifts/Math.max(1,moveCount)};
    }
  }
}finally{
  writeFileSync(strategy,originalS);writeFileSync(runner,originalR);
}
console.log("SHIFT_EXPERIMENT_RESULT "+JSON.stringify(results));
