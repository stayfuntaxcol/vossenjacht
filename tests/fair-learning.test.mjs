import {test} from "node:test";
import {CENTRAL_LEARNING_PROFILE} from "../docs/js/bots/core/centralLearningProfile.js";
import assert from "node:assert/strict";
import {completedDecisionRows,emptyLearningModel,updateLearningModel,normalizeLearningModel,learnedDashProbability} from "../docs/js/bots/core/learningModel.js";
import {learningLobbyFields,rememberCompletedRaid,loadLearningState} from "../docs/js/bots/core/learningStore.js";
import {buildFairPlayerView} from "../docs/js/bots/core/fairPlayerView.js";
import {evaluateFairOptions,predictOtherDash} from "../docs/js/bots/core/fairStrategy.js";
import {getFairAdvisorHint} from "../docs/js/bots/advisor/fairAdvisor.js";
const track=["SHEEPDOG_PATROL","DOG_CHARGE","DEN_RED","ROOSTER_CROW","DEN_BLUE","ROOSTER_CROW","HIDDEN_NEST","ROOSTER_CROW","DEN_GREEN","DEN_YELLOW","SILENT_ALARM","SECOND_CHARGE"];
const me={id:"human-private",name:"human-name",inYard:true,color:"RED",isBot:false,loot:[{t:"Hen",v:2},{t:"Hen",v:2}],hand:[]};
const bot={id:"bot-private",name:"bot-name",inYard:true,color:"BLUE",isBot:true,hand:[{name:"SECRET"}],decision:"DASH",decisionRound:2};
const completed=(id="raid-1",choice="DECISION_DASH")=>({
  gameId:id,game:{status:"finished",phase:"END",round:3,eventTrack:track,eventRevealed:track.map((_,i)=>i<3)},
  players:[me,bot],actions:[{playerId:bot.id,phase:"DECISION",round:1,choice,discProfile:"C"},
  {playerId:bot.id,phase:"DECISION",round:2,choice,discProfile:"C"},
  {playerId:me.id,phase:"DECISION",round:1,choice:"DECISION_LURK"},
  {playerId:me.id,phase:"DECISION",round:2,choice:"DECISION_HIDE"}]
});
function train(choice="DECISION_DASH",count=15) {
  let model=emptyLearningModel();
  for(let i=0;i<count;i++)model=updateLearningModel(model,completed("raid-"+i,choice));
  return model;
}
function current(fields={},player=me) {
  return {game:{phase:"DECISION",status:"round",round:2,eventTrack:track,eventRevealed:track.map((_,i)=>i<1),lootDeck:Array(20).fill({v:1}),sack:Array(3).fill({v:1}),flagsRound:{},...fields},me:player,players:[player,bot],actions:[]};
}
function storage(){
  const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};
}
test("training accepts only completed publicly revealed decisions; no private data retained",()=>{
  const sample=completed();
  sample.actions.push({playerId:me.id,phase:"DECISION",round:4,choice:"DECISION_DASH"},
    {playerId:"unknown",phase:"DECISION",round:1,choice:"DECISION_DASH"},
    {playerId:bot.id,phase:"DECISION",round:1,choice:"DECISION_DASH",discProfile:"C"});
  assert.equal(completedDecisionRows(sample).length,4);
  const model=updateLearningModel(emptyLearningModel(),sample);
  assert.equal(model.observations,4);
  assert.equal(model.buckets["C:0:early"].dash,2);
  assert.equal(model.buckets["H:0:early"].burrow,1);
  assert.doesNotMatch(JSON.stringify(model),/human-private|bot-private|SECRET|DEN_RED|human-name/);
  const hiddenChanged={...sample,game:{...sample.game,eventTrack:track.map((x,i)=>i<3?x:"OTHER_PRIVATE")}};
  assert.deepEqual(updateLearningModel(emptyLearningModel(),hiddenChanged),model);
  assert.deepEqual(completedDecisionRows({...sample,game:{...sample.game,status:"round"}}),[]);
});
test("conflicting duplicate labels are omitted",()=>{
  const sample=completed();
  sample.actions.push({playerId:bot.id,phase:"DECISION",round:1,choice:"DECISION_LURK",discProfile:"C"});
  assert.equal(completedDecisionRows(sample).length,3);
});
test("learned behavior changes forecast after multiple RAIDs but sparse data preserves prior",()=>{
  const baseline=.25,params={profile:"C",crows:0,round:2,baseline};
  assert.equal(learnedDashProbability(train("DECISION_DASH",1),params).probability,baseline);
  assert.ok(learnedDashProbability(train("DECISION_DASH"),params).probability>.55);
  assert.ok(learnedDashProbability(train("DECISION_LURK"),params).probability<.2);
  assert.equal(learnedDashProbability(train(),{...params,crows:2}).probability,baseline);
});
test("stored profile is idempotent and copied to next lobby, only when enabled",()=>{
  const s=storage(),raid=completed("unique");
  const a=rememberCompletedRaid(raid,s);
  const b=rememberCompletedRaid(raid,s);
  assert.equal(a.model.raids,1);assert.deepEqual(a,b);
  assert.deepEqual(learningLobbyFields(false,s),{});
  assert.equal(learningLobbyFields(true,s).advisorLearningModel.observations,4);
  assert.equal(loadLearningState(s).processed.length,1);
  assert.doesNotMatch(JSON.stringify(learningLobbyFields(true,s)),/unique|human-private/);
});
test("malformed models fail closed; boundary exposes only allow-listed aggregate fields",()=>{
  const model=train();assert.equal(normalizeLearningModel({...model,observations:model.observations+1}),null);
  const raw={...model,secret:"not permitted",buckets:{...model.buckets,evil:{playerName:"PRIVATE",dash:99}}};
  const v=buildFairPlayerView(current({advisorLearningEnabled:true,advisorLearningModel:raw}));
  assert.deepEqual(v.learningModel,model);assert.ok(Object.isFrozen(v.learningModel.buckets));
  const baseline=buildFairPlayerView(current({advisorLearningEnabled:false,advisorLearningModel:model}));
  assert.equal(baseline.learningModel,undefined);
});
test("learned forecast cannot peek; explicitly committed Lead Fox decisions override learned probabilities",()=>{
  const model=train(),input=current({advisorLearningEnabled:true,advisorLearningModel:model});
  const v=buildFairPlayerView(input),p=v.playersPublic.find(x=>x.id===bot.id);
  const predicted=predictOtherDash(v,p);assert.ok(predicted>0&&predicted<1);
  const hidden={...input,game:{...input.game,eventTrack:track.map((x,i)=>i===0?x:"HIDDEN"),currentEventId:"HIDDEN"},players:[me,{...bot,decision:"LURK",hand:[{name:"OTHER SECRET"}]}]};
  assert.deepEqual(evaluateFairOptions(v),evaluateFairOptions(buildFairPlayerView(hidden)));
  const lead=buildFairPlayerView({...input,game:{...input.game,leadFoxId:me.id}});
  assert.equal(predictOtherDash(lead,lead.playersPublic.find(x=>x.id===bot.id)),1);
});
test("experimental styles can differ while retaining legal choices and honest shared optimum",()=>{
  const learned={advisorLearningEnabled:true,advisorLearningModel:train()};
  let divergence=0,agree=0;
  for(let round=2;round<=8;round++)for(let loot=0;loot<=10;loot++){
    const player={...me,loot:Array(loot).fill({t:"Egg",v:1})};
    const input=current({...learned,round,eventRevealed:track.map((_,i)=>i<round-1)},player);
    const v=buildFairPlayerView(input);
    const def=evaluateFairOptions(v,{style:"defensive"}).options[0],agg=evaluateFairOptions(v,{style:"aggressive"}).options[0];
    assert.ok(["DASH","LURK","BURROW"].includes(def.choice));
    assert.ok(["DASH","LURK","BURROW"].includes(agg.choice));
    if(def.choice!==agg.choice)divergence++;else agree++;
  }
  assert.ok(divergence>0&&agree>0);
  const hint=getFairAdvisorHint(current({...learned}));
  assert.equal(hint.version,"fair-heuristic-v6-learning");
  assert.ok(hint.commonBullets.some(s=>s.includes("15 afgeronde RAIDs")));
});
test("central mode keeps shared validated baseline separate from browser counts",()=>{
  const s=storage();rememberCompletedRaid(completed("another"),s);
  const local=learningLobbyFields(true,s),global=learningLobbyFields(true,s,"central");
  assert.equal(local.advisorLearningSource,"local");
  assert.equal(local.advisorLearningModel.raids,1);
  assert.equal(global.advisorLearningSource,"central");
  assert.equal(global.advisorLearningRevision,CENTRAL_LEARNING_PROFILE.revision);
  assert.deepEqual(global.advisorLearningModel,CENTRAL_LEARNING_PROFILE.model);
  const v=buildFairPlayerView(current(global));
  assert.equal(v.learningSource,"central");assert.equal(v.learningRevision,CENTRAL_LEARNING_PROFILE.revision);
  assert.ok(getFairAdvisorHint(current(global)).commonBullets.some(s=>s.includes("revisie "+CENTRAL_LEARNING_PROFILE.revision)));
});
