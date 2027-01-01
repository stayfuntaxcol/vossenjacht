import test from 'node:test';
import assert from 'node:assert/strict';
import {DISC_POLICY_VERSION,discLobbyFields,discConfig,discGain,discScoutScore} from '../docs/js/bots/core/discPersonalities.js';
import {selectFairBotOption} from '../docs/js/bots/core/fairBotPolicy.js';
import {buildFairPlayerView} from '../docs/js/bots/core/fairPlayerView.js';
import {evaluateFairOptions} from '../docs/js/bots/core/fairStrategy.js';
const track=['SHEEPDOG_PATROL','DEN_RED','ROOSTER_CROW','DOG_CHARGE','DEN_GREEN','HIDDEN_NEST','ROOSTER_CROW','DEN_BLUE','DEN_YELLOW','MAGPIE_SNITCH','PAINT_BOMB_NEST','ROOSTER_CROW'];
const den={D:'RED',I:'YELLOW',S:'GREEN',C:'BLUE'};
function fixture(phase,p){
 const game={id:'synthetic-disc',status:'round',round:4,phase,advisorDiscVersion:DISC_POLICY_VERSION,advisorMode:'fair',eventTrack:[...track],eventRevealed:track.map((_,i)=>i<3),eventTrackVersion:2,currentEventId:'DOG_CHARGE',eventIndex:4,roosterSeen:1,leadFoxId:'other',movedPlayerIds:phase==='MOVE'?[]:['me','other','team'],opsTurnOrder:['me','other','team'],opsTurnIndex:0,actionDeck:[1,2],lootDeck:[1,2,3,4],sack:[{t:'Hen'}],flagsRound:{denImmune:{},scentChecks:[]},actionDiscardPile:[],actionDiscard:[]};
 const me={id:'me',name:'Focal',color:den[p],inYard:true,joinOrder:0,loot:[{t:'Prize Hen'},{t:'Hen'},{t:'Prize Hen'}],hand:['Den Signal','Nose for Trouble','Alpha Call','Scent Check','Pack Tinker'],burrowUsed:false,decision:null};
 const other={id:'other',name:'Rival',color:p==='D'?'BLUE':'RED',inYard:true,joinOrder:1,decisionRound:4,decision:'LURK',loot:[{t:'Hen'}],hand:['Scatter!'],knownUpcomingEvents:[{eventId:'DOG_CHARGE'}]};
 const team={id:'team',name:'Team mate',color:den[p],inYard:true,joinOrder:2,hand:[],loot:[]};
 return {game,me,players:[me,other,team],actions:[{round:4,phase:'DECISION',playerId:'other',choice:'DECISION_LURK'}],observations:[]};
}
test('DISC is opt-in only, lobby does not add fields when disabled',()=>{
 assert.deepEqual(discLobbyFields(false),{});assert.deepEqual(discLobbyFields(true),{advisorMode:'fair',advisorDiscVersion:DISC_POLICY_VERSION});
 for(const p of 'DISC')for(const phase of ['MOVE','ACTIONS','DECISION']){
  const f=fixture(phase,p);delete f.game.advisorDiscVersion;const plain=selectFairBotOption(f);assert.equal(plain.audit.discPolicy,undefined);const view=buildFairPlayerView(f);const style=['D','I'].includes(p)?'aggressive':'defensive';assert.deepEqual(plain.option,evaluateFairOptions(view,{style}).options[0]);f.game.advisorDiscVersion=DISC_POLICY_VERSION;const next=selectFairBotOption(f);assert.equal(next.audit.discProfile,p);assert.equal(next.audit.discPolicy,DISC_POLICY_VERSION);
 }
});
test('distinct soft weights, useful positive card gains only, team and knowledge evidence matter',()=>{
 const base={risk:1,loot:1,info:1,attack:1},cfg=Object.fromEntries([...'DISC'].map(p=>[p,discConfig(base,p)]));
 assert.notDeepEqual(cfg.D,cfg.I);assert.notDeepEqual(cfg.S,cfg.C);const view=buildFairPlayerView(fixture('ACTIONS','S'));
 assert.equal(discGain(cfg.D,view,'Alpha Call',-1,{targetId:'other'}),-1);
 assert.equal(discGain(cfg.I,view,'Pack Tinker',0),0);
 assert.ok(discGain(cfg.I,view,'Pack Tinker',1)>discGain(cfg.D,view,'Pack Tinker',1));
 assert.ok(discGain(cfg.D,view,'Alpha Call',1,{targetId:'other'})>discGain(cfg.I,view,'Alpha Call',1,{targetId:'other'}));
 assert.ok(discGain(cfg.S,view,'Den Signal',1)>discGain(cfg.C,view,'Den Signal',1));
 assert.ok(discScoutScore(cfg.S,{teammates:1,value:.7}).bonus>discScoutScore(cfg.S,{teammates:0,value:.7}).bonus);
 assert.ok(discScoutScore(cfg.C,{value:0}).scale<discScoutScore(cfg.C,{value:1}).scale);
 assert.ok(discGain(cfg.C,view,'Nose for Trouble',1,{known:true})>discGain(cfg.C,view,'Nose for Trouble',1,{known:false}));
});
test('all four new DISC styles remain invariant to unrevealed events or rival private state',()=>{
 let scenarios=0;
 for(const p of 'DISC')for(const phase of ['MOVE','ACTIONS','DECISION']){
  const f=fixture(phase,p),expected=selectFairBotOption(f);
  for(let offset=0;offset<track.length-3;offset++)for(const variant of ['PAINT_BOMB_NEST','SECOND_CHARGE']){
   const changed=fixture(phase,p),hidden=track.slice(3).map(e=>e==='PAINT_BOMB_NEST'?variant:e);
   changed.game.eventTrack=[...track.slice(0,3),...hidden.slice(offset),...hidden.slice(0,offset)];
   Object.assign(changed.game,{currentEventId:changed.game.eventTrack[3],eventIndex:12,roosterSeen:3,pendingReveal:{eventId:changed.game.eventTrack[3],pos:3,revealed:false},actionDeck:[9,7],lootDeck:[4,3,2,1],sack:[{t:'Prize Hen'}]});
   Object.assign(changed.players[1],{decision:'DASH',hand:['Nose for Trouble','Alpha Call'],loot:[{t:'Prize Hen'}],knownUpcomingEvents:[{eventId:changed.game.eventTrack[3]}]});
   changed.actions=[{round:4,phase:'DECISION',playerId:'other',choice:'DECISION_DASH',payload:{hiddenEvent:changed.game.eventTrack[3]}}];
   assert.deepEqual(selectFairBotOption(changed),expected);scenarios++;
  }
 }
 assert.equal(scenarios,216);
});
