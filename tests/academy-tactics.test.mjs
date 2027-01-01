import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFairPlayerView} from '../docs/js/bots/core/fairPlayerView.js';
import {evaluateFairOptions,predictOtherDash} from '../docs/js/bots/core/fairStrategy.js';
import {selectFairBotOption,botOpsPlayFromOption} from '../docs/js/bots/core/fairBotPolicy.js';
import {getFairAdvisorHint} from '../docs/js/bots/advisor/fairAdvisor.js';
import {TACTICS_VERSION,tacticsLobbyFields,evaluateTactics} from '../docs/js/bots/core/academyTactics.js';
const TRACK=['SHEEPDOG_PATROL','ROOSTER_CROW','DOG_CHARGE','DEN_RED','DEN_BLUE','MAGPIE_SNITCH','DEN_YELLOW','HIDDEN_NEST','PAINT_BOMB_NEST','DEN_GREEN','ROOSTER_CROW','ROOSTER_CROW'];
function fixture(phase,at=2,n=4){
 const game={status:'round',phase,round:at+1,leadFoxId:'other',eventTrack:[...TRACK],eventRevealed:TRACK.map((_,i)=>i<at),eventTrackVersion:0,flagsRound:{denImmune:{},scentChecks:[]},sack:[{t:'Egg'}],lootDeck:Array(15).fill({t:'Egg'}),actionDeck:Array(10).fill({name:'Den Signal'}),advisorMode:'fair',advisorTacticsVersion:TACTICS_VERSION,advisorTacticsPolicy:'planning',opsTurnOrder:['me','other','team1'],opsTurnIndex:0,movedPlayerIds:phase==='MOVE'?[]:['me','other','team1'],actionDiscardPile:[{uid:'taken',name:'Den Signal'}]};
 const me={id:'me',name:'Focal',color:'GREEN',inYard:true,joinOrder:0,loot:[{t:'Hen'},{t:'Prize Hen'}],hand:['Nose for Trouble','Pack Tinker','Scatter!','Burrow Beacon'],burrowUsedThisRaid:true,decision:null};
 if(phase==='ACTIONS')me.scoutPeek={round:at+1,index:at,eventId:TRACK[at],trackVersion:0,by:'me',pos:at+1};
 const players=[me,...Array.from({length:n-1},(_,j)=>({id:j?'team'+j:'other',name:'Rival'+j,color:['RED','GREEN','BLUE','YELLOW'][j%4],inYard:true,joinOrder:j+1,decision:null,loot:[{t:'Hen'}],hand:['Den Signal']}))];
 return {game,me,players,actions:[],observations:[]};
}
test('tactics are opt-in only; DECISION unchanged, no real game mutates',()=>{
 assert.deepEqual(tacticsLobbyFields(false),{});
 for(const phase of ['MOVE','ACTIONS','DECISION']){
  const f=fixture(phase),before=JSON.stringify(f),a=selectFairBotOption(f);assert.equal(JSON.stringify(f),before);
  delete f.game.advisorTacticsVersion;const b=selectFairBotOption(f);
  assert.equal(b.audit.academyTacticsVersion,undefined);
  if(phase==='DECISION')assert.deepEqual(a.option,b.option);else assert.equal(a.audit.academyTacticsVersion,TACTICS_VERSION);
 }
 assert.throws(()=>evaluateTactics(fixture('MOVE'),[],{}),/frozen fair view/);
});
test('SCOUT leads to conditional Nose for Trouble + Beacon; MOVE compares SNATCH FORAGE SCOUT SHIFT',()=>{
 const f=fixture('MOVE'),a=evaluateFairOptions(buildFairPlayerView(f));assert.equal(a.options.length,4);assert.ok(a.options.every(o=>o.tactics?.samples===24));
 const scout=a.options.find(o=>o.choice==='SCOUT');assert.ok(scout.tactics.followUp.includes('Nose for Trouble'));assert.ok(scout.tactics.comboGain>0);assert.ok(scout.reason.includes('situatie en beurt'));
 // No card is committed by the hint.
 assert.deepEqual(f.me.hand,['Nose for Trouble','Pack Tinker','Scatter!','Burrow Beacon']);
});
test('Pack Tinker fetches public Den Signal, plans protection only on the next legal turn',()=>{
 const f=fixture('ACTIONS'),a=evaluateFairOptions(buildFairPlayerView(f));
 const pack=a.options.find(o=>o.cardName==='Pack Tinker'&&o.params.giveName==='Scatter!');
 assert.equal(pack.params.takeName,'Den Signal');assert.equal(pack.tactics.followUp,'Den Signal');assert.ok(pack.tactics.comboGain>1);
 const now=botOpsPlayFromOption(pack);assert.equal(now.name,'Pack Tinker');assert.equal(now.takeUid,'taken');assert.equal(now.giveName,'Scatter!');
 assert.equal(f.me.hand.includes('Den Signal'),false);
});
test('Hold Still / no-peek / locks and depleted decks preserve legal candidates',()=>{
 const f=fixture('MOVE');f.game.flagsRound.lockEvents=true;f.game.flagsRound.scatter=true;f.game.lootDeck=[];f.me.hand=[];let a=evaluateFairOptions(buildFairPlayerView(f));assert.deepEqual(a.options.map(x=>x.choice),['FORAGE']);
 const g=fixture('ACTIONS');g.game.flagsRound.opsLocked=true;a=evaluateFairOptions(buildFairPlayerView(g));assert.deepEqual(a.options.map(x=>x.choice),['PASS']);
});
test('96 hidden counterfactuals leave full BOT choice and human hints invariant across MOVE and ACTIONS',()=>{
 let count=0;
 for(const phase of ['MOVE','ACTIONS']){
  const f=fixture(phase),expected=selectFairBotOption(f),hint=getFairAdvisorHint(f);
  for(let i=0;i<48;i++){
   const g=fixture(phase),from=phase==='ACTIONS'?3:2,remainder=TRACK.slice(from).map(e=>i%2&&e==='PAINT_BOMB_NEST'?'SECOND_CHARGE':e),k=i%remainder.length;
   g.game.eventTrack=[...TRACK.slice(0,from),...remainder.slice(k),...remainder.slice(0,k)];g.game.currentEventId=g.game.eventTrack[2];g.game.eventIndex=12;g.game.roosterSeen=3;
   g.players[1].decision=i%2?'BURROW':'DASH';g.players[1].loot=[{t:'Prize Hen'}];g.players[1].hand=['Kick Up Dust','Nose for Trouble'];g.game.lootDeck=Array(15).fill({t:'Prize Hen'});g.game.actionDeck=Array(10).fill({name:'Hold Still'});g.game.sack=[{t:'Prize Hen'}];
   assert.deepEqual(selectFairBotOption(g),expected);assert.deepEqual(getFairAdvisorHint(g),hint);count++;
  }
 }
 assert.equal(count,96);
});
test('phase-one DECISION results unchanged even with tactics additionally enabled',()=>{
 const f=fixture('DECISION');f.game.advisorAcademyVersion='academy-lookahead-v1';f.game.advisorAcademyPolicy='selective';
 const a=selectFairBotOption(f);delete f.game.advisorTacticsVersion;assert.deepEqual(a.option,selectFairBotOption(f).option);
});
