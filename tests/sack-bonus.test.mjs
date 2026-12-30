import test from "node:test";
import assert from "node:assert/strict";
import {allocateLootSackBonus,sackLotterySeed} from "../docs/js/sackBonus.js";
const players=[{id:"a",dashed:true,joinOrder:0},{id:"b",dashed:true,joinOrder:1},{id:"c",dashed:true,joinOrder:2},{id:"d",dashed:false,joinOrder:3},{id:"e",dashed:true,caught:true,joinOrder:4},{id:"f",dashed:true,inYard:false,joinOrder:5}];
test("17 points for 3 safe dashers gives exactly 6, 6, 5; no caught/non-escaped bonus",()=>{
  const a=allocateLootSackBonus(17,players,123);
  assert.deepEqual([...a.bonusById.values()].sort(),[5,6,6]);
  assert.equal(a.remainderWinnerIds.length,2);
  assert.equal([...a.bonusById.values()].reduce((x,y)=>x+y,0),17);
  assert.deepEqual(a.eligibleIds,["a","b","c"]);
});
test("same seed, same lottery; neither join order nor input order can affect winners",()=>{
  const a=allocateLootSackBonus(17,players,123);
  const b=allocateLootSackBonus(17,[...players].reverse().map((p,i)=>({...p,joinOrder:i})),123);
  assert.deepEqual(a,b);
  assert.equal(sackLotterySeed("oldRaid"),sackLotterySeed("oldRaid"));
  assert.equal(sackLotterySeed("newRaid",0),0);
});
test("exact division, no escapes and zero points",()=>{
  const a=allocateLootSackBonus(15,players,456);
  assert.deepEqual([...a.bonusById.values()],[5,5,5]);
  assert.deepEqual(a.remainderWinnerIds,[]);
  assert.equal(allocateLootSackBonus(15,[{id:"x",dashed:false}],1).bonusById.size,0);
  assert.deepEqual([...allocateLootSackBonus(0,players,1).bonusById.values()],[0,0,0]);
});
test("many independent seeds show comparable remainder chances, not join-order bias",()=>{
  const wins={a:0,b:0,c:0};
  for(let seed=0;seed<6000;seed++){
    const [id]=allocateLootSackBonus(1,players,seed).remainderWinnerIds;wins[id]++;
  }
  for(const count of Object.values(wins))assert.ok(count>1800&&count<2200,JSON.stringify(wins));
});
