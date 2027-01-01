import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFairPlayerView} from '../docs/js/bots/core/fairPlayerView.js';
import {selectFairBotOption} from '../docs/js/bots/core/fairBotPolicy.js';
import {evaluateFairOptions,predictOtherDash} from '../docs/js/bots/core/fairStrategy.js';
import {getFairAdvisorHint} from '../docs/js/bots/advisor/fairAdvisor.js';
import {ACADEMY_VERSION,academyLobbyFields,compileEventBeliefs,sampleEventBelief,evaluateAcademy} from '../docs/js/bots/core/academyLookahead.js';
const TRACK=['SHEEPDOG_PATROL','ROOSTER_CROW','DOG_CHARGE','DEN_RED','DEN_BLUE','MAGPIE_SNITCH','DEN_YELLOW','HIDDEN_NEST','PAINT_BOMB_NEST','DEN_GREEN','ROOSTER_CROW','ROOSTER_CROW'];
function fixture(at=3,version=2){
 const game={status:'round',phase:'DECISION',round:at+1,leadFoxId:'other',eventTrack:[...TRACK],eventRevealed:TRACK.map((_,i)=>i<at),eventTrackVersion:version,flagsRound:{denImmune:{},scentChecks:[]},sack:[{t:'Egg'}],lootDeck:Array(17).fill({t:'Egg'}),actionDeck:Array(6).fill({name:'Den Signal'}),advisorMode:'fair',advisorAcademyVersion:ACADEMY_VERSION};
 const me={id:'me',name:'Focal',color:'GREEN',inYard:true,joinOrder:0,loot:[{t:'Hen'},{t:'Prize Hen'}],hand:['Den Signal'],decision:null};
 const other={id:'other',name:'Rival',color:'RED',inYard:true,joinOrder:1,loot:[{t:'Hen'}],hand:['Alpha Call'],decision:'DASH',decisionRound:at+1};
 return {game,me,players:[me,other],actions:[],observations:[]};
}
test('Academy opt in only; locked HIDE unavailable',()=>{
 assert.deepEqual(academyLobbyFields(false),{});const f=fixture();f.me.burrowUsedThisRaid=true;
 const on=selectFairBotOption(f);assert.equal(on.audit.academyVersion,ACADEMY_VERSION);assert.equal(on.audit.academySamples,96);assert.equal(on.audit.candidateScores.some(o=>o.choice==='BURROW'),false);
 delete f.game.advisorAcademyVersion;assert.equal(selectFairBotOption(f).audit.academyVersion,undefined);
 assert.throws(()=>evaluateAcademy(f,['DASH'],predictOtherDash),/frozen/);
});
test('public setup constraints, legal slots, unique event identities and Crow multiplicity',()=>{
 const f=fixture(0,0),v=buildFairPlayerView(f),worlds=compileEventBeliefs(v);
 assert.ok(worlds.length>1);let x=17;const r=()=>((x=Math.imul(x,1664525)+1013904223|0)>>>0)/4294967296;
 for(let i=0;i<200;i++){const t=sampleEventBelief(worlds,r);assert.equal(t.length,12);assert.equal(t[0],'SHEEPDOG_PATROL');assert.ok(t.indexOf('DOG_CHARGE')>=1&&t.indexOf('DOG_CHARGE')<=5);assert.ok(t.findIndex(e=>['SECOND_CHARGE','PAINT_BOMB_NEST'].includes(e))>=6);assert.ok(t.findIndex(e=>['MAGPIE_SNITCH','SILENT_ALARM'].includes(e))>=5);assert.equal(t.filter(e=>e==='ROOSTER_CROW').length,3);assert.equal(new Set(t).size,10);}
 const later=buildFairPlayerView(fixture(3,2));for(let i=0;i<30;i++)assert.deepEqual(sampleEventBelief(compileEventBeliefs(later),r).slice(0,3),TRACK.slice(0,3));
});
test('first public safe event prevents DASH and certain third Crow forces DASH',()=>{
 let f=fixture(0,0),v=buildFairPlayerView(f),a=evaluateFairOptions(v);assert.notEqual(a.options[0].choice,'DASH');assert.equal(a.options.find(x=>x.choice==='DASH').risk,1);
 f=fixture(11,2);v=buildFairPlayerView(f);a=evaluateFairOptions(v);assert.equal(a.options[0].choice,'DASH');assert.equal(a.options.find(x=>x.choice==='LURK').risk,1);assert.equal(a.options.find(x=>x.choice==='BURROW').risk,1);
 assert.equal(getFairAdvisorHint(f).def.pick,'DASH');assert.equal(getFairAdvisorHint(f).agg.pick,'DASH');
});
test('96 counterfactual hidden states produce byte-identical rankings and explanations for BOTH human and BOT',()=>{
 const original=fixture(),expected=selectFairBotOption(original),hint=getFairAdvisorHint(original);
 for(let i=0;i<96;i++){
  const f=fixture(),remaining=TRACK.slice(3).map(e=>i%2&&e==='PAINT_BOMB_NEST'?'SECOND_CHARGE':e);const k=i%remaining.length;
  f.game.eventTrack=[...TRACK.slice(0,3),...remaining.slice(k),...remaining.slice(0,k)];f.game.currentEventId=f.game.eventTrack[3];f.game.eventIndex=12;f.game.roosterSeen=3;
  f.players[1].decision=i%2?'BURROW':'LURK';f.players[1].hand=['Nose for Trouble','Mask Swap'];f.players[1].loot=[{t:'Egg'},{t:'Prize Hen'}];f.game.sack=[{t:'Prize Hen'}];
  assert.deepEqual(selectFairBotOption(f),expected);assert.deepEqual(getFairAdvisorHint(f),hint);
 }
});
test('different authorized Lead decision changes estimated outcomes; no sampling of raw states',()=>{
 const f=fixture();f.game.leadFoxId='me';const a=selectFairBotOption(f);
 f.players[1].decision='LURK';const b=selectFairBotOption(f);
 assert.notDeepEqual(a.audit.candidateScores,b.audit.candidateScores);
});
test('incompatible deck fails closed to baseline; non-DECISION remains unchanged',()=>{
 const f=fixture();f.game.eventRevealed.fill(true);f.game.eventTrack=Array(12).fill('ROOSTER_CROW');
 assert.equal(selectFairBotOption(f).audit.academyVersion,undefined);
 f.game.phase='MOVE';f.game.eventRevealed.fill(false);const a=selectFairBotOption(f);delete f.game.advisorAcademyVersion;const b=selectFairBotOption(f);
 assert.deepEqual(a.option,b.option);
});
