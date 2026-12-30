// Offline-only profile calibration: no production changes or Firebase network.
import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const path="docs/js/bots/core/fairStrategy.js";
const original=readFileSync(path,"utf8");
const runs=Number(process.argv[2]||100),seedStart=Number(process.env.BENCH_SEED_START||301);
const scales=process.argv[3]?[Number(process.argv[3])]:[.75,1,1.30];
const anchor=/const SHIFT_GAIN_SCALE=[\d.]+;/;
if(!anchor.test(original))throw new Error("Missing SHIFT_GAIN_SCALE");
const out={method:"Real fair bot runner and engine, matched initial seeds, every seat bot, free SHIFT with DISC strategic weights; temporary gain scale calibration; no Firebase.",runs,seedStart,groups:{}};
try{
  for(const scale of scales){
    writeFileSync(path,original.replace(anchor,"const SHIFT_GAIN_SCALE="+scale+";"));
    for(const n of [4,7]){
      const res=spawnSync(process.execPath,["--import","./tests/support/offline-loader.mjs","tests/offline/benchmark.mjs",String(runs),String(n),"fair"],{encoding:"utf8",maxBuffer:64*1024*1024,env:{...process.env,BENCH_SEED_START:String(seedStart)}});
      if(res.status!==0)throw new Error(res.stderr||res.error||"Benchmark failed");
      const start=res.stdout.lastIndexOf('{\n  "method"');
      if(start<0)throw Error("Benchmark output missing");
      const g=JSON.parse(res.stdout.slice(start)).groups[n+" seats / fair"];
      const moveCount=Object.values(g.moves).reduce((a,b)=>a+b,0),shifts=g.moves.MOVE_SHIFT||0;
      out.groups[n+" seats / gain "+scale]={...g,shiftsPerRaid:shifts/Math.max(1,g.finished),shiftShare:shifts/Math.max(1,moveCount)};
    }
  }
}finally{writeFileSync(path,original);}
console.log("DISC_SHIFT_RESULT "+JSON.stringify(out));
