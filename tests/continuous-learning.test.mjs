import {test} from "node:test";
import assert from "node:assert/strict";
import {advanceCycle,initialState,acceptPublishedProfile,scoreForecast} from "./offline/continuousLearning.mjs";
const raid=(i,choice="DECISION_LURK",rounds=8,build="advisor-v5-20261230")=>{
 const players=Array.from({length:4},(_,j)=>({id:"p"+j,isBot:true}));
 const track=["SHEEPDOG_PATROL","DOG_CHARGE","DEN_RED","DEN_BLUE","ROOSTER_CROW","DEN_GREEN","DEN_YELLOW","HIDDEN_NEST","ROOSTER_CROW","SILENT_ALARM","SECOND_CHARGE","ROOSTER_CROW"];
 return {gameId:"r"+i,game:{createdAt:new Date(1760000000000+i*100000).toISOString(),testBuild:build,advisorMode:"fair",status:"finished",phase:"END",round:rounds,eventTrack:track,eventRevealed:track.map((_,j)=>j<rounds)},players,
 actions:players.flatMap(p=>Array.from({length:rounds},(_,j)=>({round:j+1,phase:"DECISION",choice,playerId:p.id,discProfile:"C"})))};
};
test("freeze candidate before untouched RAIDs and keep isolated champion",()=>{
 const a=advanceCycle(initialState(),{real:[raid(1),raid(2),raid(3)]});
 assert.equal(a.status,"candidate-frozen");assert.equal(a.state.champion.revision,0);assert.equal(a.state.candidate.model.raids,3);
 const b=advanceCycle(a.state,{real:[raid(1),raid(2),raid(3),raid(4)]});
 assert.equal(b.status,"collect-holdout");assert.equal(b.holdoutRaids,1);assert.equal(b.state.candidate.model.raids,3);
 assert.equal(b.review.length,1);
});
test("reject live, legacy and duplicate game data, require independent whole RAIDs",()=>{
 const ongoing=raid(4);ongoing.game.status="round";
 const a=advanceCycle(initialState(),{real:[raid(1),raid(1),raid(2,"DECISION_LURK",8,"legacy"),ongoing]});
 assert.equal(a.state.candidate.model.raids,1);assert.equal(a.review.length,1);
 const b=advanceCycle(a.state,{real:[raid(1),raid(3),raid(4)]});
 assert.equal(b.status,"collect-holdout");assert.equal(b.holdoutRaids,2);
});
test("better forecast qualifies, stays pending until tested publication; no raw identifiers in profile",()=>{
 const train=[raid(1),raid(2),raid(3)],hold=[raid(4),raid(5),raid(6)];
 const a=advanceCycle(initialState(),{real:train});
 const b=advanceCycle(a.state,{real:[...train,...hold]});
 assert.equal(b.status,"candidate-qualified");assert.equal(b.state.champion.revision,0);assert.equal(b.state.pending.revision,1);
 assert.ok(b.evaluation.gain>.03);
 assert.doesNotMatch(JSON.stringify(b.state.pending.model),/"r[1-6]"|"p[0-3]"/);
 assert.equal(advanceCycle(b.state,{real:[...train,...hold]}).status,"pending-validation-publish");
 assert.throws(()=>acceptPublishedProfile(b.state,2));
 const c=acceptPublishedProfile(b.state,1);assert.equal(c.champion.revision,1);assert.equal(c.pending,null);
});
test("regression rejects challenger, then waits for future data without reusing holdout",()=>{
 const train=[raid(1),raid(2),raid(3)],hold=[raid(4,"DECISION_DASH"),raid(5,"DECISION_DASH"),raid(6,"DECISION_DASH")];
 const a=advanceCycle(initialState(),{real:train});
 const b=advanceCycle(a.state,{real:[...train,...hold]});
 assert.equal(b.status,"candidate-rejected");assert.equal(b.state.champion.revision,0);
 const c=advanceCycle(b.state,{real:[...train,...hold]});
 assert.equal(c.status,"collect-holdout");assert.equal(c.holdoutRaids,0);
});
test("synthetic cohort is strictly distinct from the real test gate",()=>{
 const real=raid(1), synthetic={...raid(2,"DECISION_LURK",8,"advisor-synthetic-offline"),mode:"synthetic-offline"};
 const a=advanceCycle(initialState(),{real:[real,synthetic]});
 const b=advanceCycle(initialState(),{real:[real,synthetic],cohort:"synthetic"});
 assert.deepEqual(a.state.candidate.trainedRealIds,["r1"]);
 assert.deepEqual(b.state.candidate.trainedRealIds,["r2"]);
});
