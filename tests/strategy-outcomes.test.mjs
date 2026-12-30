import {test} from "node:test";
import assert from "node:assert/strict";
import {strategyOutcomeRows,summarizeStrategyOutcomes} from "./offline/strategyOutcomes.mjs";
test("score labels are counted once per player-RAID, not once per repeated combination",()=>{
 const game={status:"finished",phase:"END",eventRevealed:[true,true,false],eventTrack:["DEN_RED","DOG_CHARGE","PRIVATE"]};
 const players=[{id:"private1",score:10,isBot:false,dashed:true},{id:"private2",score:0,isBot:true,caught:true}];
 const actions=[1,2].flatMap(round=>[{round,playerId:"private1",phase:"MOVE",choice:"MOVE_SCOUT_"+round},{round,playerId:"private1",phase:"ACTIONS",choice:"ACTION_Nose for Trouble"},{round,playerId:"private1",phase:"DECISION",choice:"DECISION_LURK"}]);
 actions.push({round:1,playerId:"private2",phase:"MOVE",choice:"MOVE_FORAGE"},{round:1,playerId:"private2",phase:"DECISION",choice:"DECISION_DASH"},{round:3,playerId:"private2",phase:"ACTIONS",choice:"ACTION_Pack Tinker"});
 const raid={game,players,actions},rows=strategyOutcomeRows(raid),summary=summarizeStrategyOutcomes([raid]);
 assert.equal(rows.length,2);assert.equal(summary.features["SCOUT → Nose for Trouble"].with.players,1);
 assert.equal(rows[1].counts.cards,0);assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|private1|private2/);
 assert.equal(strategyOutcomeRows({...raid,game:{...game,status:"round"}}).length,0);
});
