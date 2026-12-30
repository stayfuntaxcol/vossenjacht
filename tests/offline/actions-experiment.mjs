// Matched seed calibration of free multi-card action choices. No live Firebase.
import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const strategy="docs/js/bots/core/fairStrategy.js",runner="docs/js/bots/botRunner.js";
const os=readFileSync(strategy,"utf8"),or=readFileSync(runner,"utf8");
const runs=Number(process.argv[2]||100),seedStart=Number(process.env.BENCH_SEED_START||401);
const validate=process.argv[3]==="validate";
const options=validate?[1]:process.argv[3]?[Number(process.argv[3])]:[0,1,1.7];
const candidates=options.map(scale=>({name:"soft-"+scale,scale,cap:false}));
const groups=validate||!process.argv[3]?[{name:"one-card-reference",scale:1,cap:true},...candidates]:candidates;
const out={method:"Real fair bot runner and engine; matched initial seeds; all seats bots; compare old-style one-card cap against soft action scarcity/benefit and no restraint; Scent timing and legal view identical across variants, no live Firebase.",runs,seedStart,groups:{}};
function exact(s,a,b){if(s.split(a).length!==2)throw Error("Source drift "+a);return s.replace(a,b);}
try{
  for(const g of groups){
    writeFileSync(strategy,os.replace(/const OPS_RESTRAINT_SCALE=[\d.]+;/,"const OPS_RESTRAINT_SCALE="+g.scale+";"));
    let source=or;
    if(g.cap){
      source=exact(source,"const fairResult = fair ? selectFairBotOption(","const fairResult = fair && !alreadyPlayedThisRound ? selectFairBotOption(");
      source=exact(source,"const play = fair ? botOpsPlayFromOption(fairResult?.option) : alreadyPlayedThisRound","const play = alreadyPlayedThisRound ? (passReason = 'ALREADY_PLAYED_THIS_ROUND', null) : fair ? botOpsPlayFromOption(fairResult?.option) : alreadyPlayedThisRound");
      source=exact(source,'if (!play && (fair||!alreadyPlayedThisRound))','if (!play && !alreadyPlayedThisRound)');
    }
    writeFileSync(runner,source);
    for(const n of [4,7]){
      const r=spawnSync(process.execPath,["--import","./tests/support/offline-loader.mjs","tests/offline/benchmark.mjs",String(runs),String(n),"fair"],{encoding:"utf8",maxBuffer:64*1024*1024,env:{...process.env,BENCH_SEED_START:String(seedStart)}});
      if(r.status!==0)throw Error(r.stderr||r.error||"Benchmark failed");
      const start=r.stdout.lastIndexOf('{\n  "method"');if(start<0)throw Error("No benchmark report");
      out.groups[n+" seats / "+g.name]=JSON.parse(r.stdout.slice(start)).groups[n+" seats / fair"];
    }
  }
}finally{writeFileSync(strategy,os);writeFileSync(runner,or);}
console.log("ACTIONS_EXPERIMENT_RESULT "+JSON.stringify(out));
