import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveOutcomeVariant} from "../docs/js/bots/core/outcomePolicy.js";
import {buildFairPlayerView} from "../docs/js/bots/core/fairPlayerView.js";
import {evaluateFairOptions} from "../docs/js/bots/core/fairStrategy.js";
import {emptyLearningModel} from "../docs/js/bots/core/learningModel.js";
import {selectFairBotOption} from "../docs/js/bots/core/fairBotPolicy.js";
const track=["SHEEPDOG_PATROL","DOG_CHARGE","DEN_RED","ROOSTER_CROW","DEN_BLUE","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","DEN_YELLOW","SILENT_ALARM","SECOND_CHARGE"];
const me={id:"p",color:"RED",isBot:true,inYard:true,loot:[{t:"Hen",v:2}],hand:[{name:"Nose for Trouble"},{name:"Burrow Beacon"}]};
const rival={id:"q",color:"BLUE",isBot:true,inYard:true,decision:"DASH",decisionRound:2,hand:[{name:"HIDDEN"}]};
function input(phase,variant,p=me,extra={}){return {game:{phase,round:2,status:"round",eventTrack:track,eventRevealed:track.map((_,i)=>i<1),lootDeck:Array(15).fill({t:"Egg",v:1}),actionDeck:Array(15).fill({name:"Den Signal"}),sack:Array(3).fill({t:"Egg",v:1}),flagsRound:{},opsTurnOrder:["p","q"],opsTurnIndex:0,advisorLearningEnabled:true,advisorLearningModel:emptyLearningModel(),advisorOutcomeEnabled:!!variant,advisorOutcomeVariant:variant,advisorOutcomeExperimentSeat:"p",...extra},me:p,players:[p,rival]};}
const option=(x,choice,card)=>evaluateFairOptions(buildFairPlayerView(x),{style:"defensive"}).options.find(o=>o.choice===choice&&(!card||o.cardName===card));
test("only explicit recognized experiment and focal seat may alter strategy",()=>{
 assert.equal(resolveOutcomeVariant({advisorOutcomeEnabled:false,advisorOutcomeVariant:"joint"},"p"),null);
 assert.equal(resolveOutcomeVariant({advisorOutcomeEnabled:true,advisorOutcomeVariant:"unknown"},"p"),null);
 assert.equal(resolveOutcomeVariant({advisorOutcomeEnabled:true,advisorOutcomeVariant:"joint",advisorOutcomeExperimentSeat:"p"},"q"),null);
 assert.equal(resolveOutcomeVariant({advisorOutcomeEnabled:true,advisorOutcomeVariant:"joint",advisorOutcomeExperimentSeat:"p"},"p"),"joint");
 const base=input("MOVE",null),notFocal=input("MOVE","joint",me,{advisorOutcomeExperimentSeat:"q"});
 assert.deepEqual(evaluateFairOptions(buildFairPlayerView(base)),evaluateFairOptions(buildFairPlayerView(notFocal)));
});
test("combo candidate values lawful SCOUT more when own hand enables a combination",()=>{
 const base=option(input("MOVE",null),"SCOUT"),combo=option(input("MOVE","combo-aware"),"SCOUT");
 assert.ok(combo.score>base.score);
 const noCards={...me,hand:[]};
 assert.equal(option(input("MOVE",null,noCards),"SCOUT").score,option(input("MOVE","combo-aware",noCards),"SCOUT").score);
});
test("exit-aware candidate discounts FORAGE when a safe DASH is projected, not as a hard cap",()=>{
 let changed=0,unchanged=0;
 for(let round=2;round<=10;round++)for(let loot=0;loot<=8;loot++){
   const player={...me,loot:Array(loot).fill({t:"Egg",v:1})},extra={round,eventRevealed:track.map((_,i)=>i<round-1)};
   const base=option(input("MOVE",null,player,extra),"FORAGE"),experiment=option(input("MOVE","exit-aware",player,extra),"FORAGE");
   assert.ok(experiment.score<=base.score);if(experiment.score<base.score)changed++;else unchanged++;
 }
 assert.ok(changed>0&&unchanged>0);
});
test("combo scoring avoids invalidating an already correct Nose prediction without forbidding Dust",()=>{
 const p={...me,hand:[{name:"Kick Up Dust"}],scoutPeek:{round:2,index:1,pos:2,trackVersion:0,eventId:"DOG_CHARGE",by:"p"}};
 const flagsRound={predictions:[{playerId:"p",eventId:"DOG_CHARGE"}]};
 const base=option(input("ACTIONS",null,p,{flagsRound}),"PLAY","Kick Up Dust"),joint=option(input("ACTIONS","combo-aware",p,{flagsRound}),"PLAY","Kick Up Dust");
 assert.ok(base.deprioritized&&joint.deprioritized);
 assert.ok(base.score<.30&&joint.score<.30);
});
test("outcome experiment remains invariant to hidden event order and opponent private state",()=>{
 const a=input("DECISION","joint",me,{leadFoxId:"q"});
 const b={...a,game:{...a.game,eventTrack:track.map((x,i)=>i===0?x:"PRIVATE"),currentEventId:"HIDDEN"},players:[me,{...rival,decision:"LURK",hand:[{name:"OTHER SECRET"}]}]};
 assert.deepEqual(selectFairBotOption(a),selectFairBotOption(b));
});
test("an experiment on one focal seat leaves other seats on their validated incumbent",()=>{
 const game={advisorOutcomeEnabled:true,advisorOutcomeVariant:"joint",advisorOutcomeExperimentSeat:"p",advisorOutcomeProfile:{revision:1,policies:{4:"exit-aware"}}};
 assert.equal(resolveOutcomeVariant(game,"p",4),"joint");
 assert.equal(resolveOutcomeVariant(game,"q",4),"exit-aware");
 assert.equal(resolveOutcomeVariant(game,"q",7),null);
});
test("validated central profile is frozen into 4-seat lobbies only and local v6 stays unchanged",async()=>{
 const {learningLobbyFields}=await import("../docs/js/bots/core/learningStore.js");
 const {VALIDATED_OUTCOME_PROFILE}=await import("../docs/js/bots/core/validatedOutcomeProfile.js");
 const central=learningLobbyFields(true,null,"central"),local=learningLobbyFields(true,null,"local");
 assert.equal(central.advisorOutcomeProfile.revision,VALIDATED_OUTCOME_PROFILE.revision);
 for(const n of [4,7])assert.equal(resolveOutcomeVariant(central,"p",n),VALIDATED_OUTCOME_PROFILE.policies[n]||null);
 assert.equal(local.advisorOutcomeEnabled,undefined);
});
