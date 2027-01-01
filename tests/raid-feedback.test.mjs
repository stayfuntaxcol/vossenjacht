import test from 'node:test';
import assert from 'node:assert/strict';
import {groupLeadRoster,createLeadGroupHeading,appendLeadExitGroup} from '../docs/js/ui/leadRoster.js';
import {buildFairPlayerView} from '../docs/js/bots/core/fairPlayerView.js';
import {evaluateFairOptions} from '../docs/js/bots/core/fairStrategy.js';
import {getFairAdvisorHint} from '../docs/js/bots/advisor/fairAdvisor.js';
import {selectFairBotOption} from '../docs/js/bots/core/fairBotPolicy.js';
const track=['SHEEPDOG_PATROL','DEN_RED','DOG_CHARGE','ROOSTER_CROW','DEN_GREEN','SILENT_ALARM','SECOND_CHARGE','DEN_BLUE','DEN_YELLOW','HIDDEN_NEST','ROOSTER_CROW','ROOSTER_CROW'];
function fixture(round=3,color='RED',predictions=[{playerId:'me',eventId:track[round-1]}]) {
 const game={status:'round',phase:'ACTIONS',round,eventTrack:track,eventRevealed:track.map((_,i)=>i<round-1),eventTrackVersion:0,flagsRound:{predictions},advisorTacticsVersion:'academy-tactics-v1',advisorTacticsPolicy:'planning',lootDeck:Array(15).fill({t:'Egg'}),actionDeck:Array(10).fill({name:'Den Signal'}),sack:Array(round).fill({t:'Egg'}),opsTurnOrder:['me','a','b'],opsTurnIndex:0,leadFoxId:'a',actionDiscardPile:[{uid:'nose',name:'Nose for Trouble'}],actionDiscard:[{by:'me',round,name:'Pack Tinker'},{by:'me',round,name:'Nose for Trouble'}]};
 const me={id:'me',color,inYard:true,loot:[{t:'Hen'},{t:'Prize Hen'}],hand:['Kick Up Dust'],burrowUsedThisRaid:true,scoutPeek:{round,index:round-1,eventId:track[round-1],trackVersion:0,by:'me',pos:round}};
 return {game,me,players:[me,{id:'a',color:'GREEN',inYard:true},{id:'b',color:'BLUE',inYard:true}],actions:[]};
}
class Element{constructor(tag){this.tagName=tag;this.children=[];this.textContent='';}appendChild(child){this.children.push(child);return child;}}
const doc={createElement:tag=>new Element(tag)};
test('Lead roster groups actual DASH and CAUGHT separately, not pending DASH decisions',()=>{
 const players=[{id:'a',name:'Klaus',dashed:true,inYard:false},{id:'b',name:'Stephan',inYard:true,decision:'DASH'},{id:'c',name:'Monroe',dashed:true,inYard:false},{id:'d',name:'Astronaut',caught:true,inYard:false}];
 const groups=groupLeadRoster(players);
 assert.deepEqual(groups.active.map(p=>p.name),['Stephan']);assert.deepEqual(groups.dashed.map(p=>p.name),['Klaus','Monroe']);assert.deepEqual(groups.caught.map(p=>p.name),['Astronaut']);
 const container=new Element('div');container.appendChild(createLeadGroupHeading(doc,'IN DE YARD',groups.active.length,'active'));appendLeadExitGroup(doc,container,'DASH · veilig ontsnapt','dashed',groups.dashed);appendLeadExitGroup(doc,container,'CAUGHT · gevangen','caught',groups.caught);
 assert.deepEqual(container.children.map(e=>e.textContent||e.children[0].textContent),['IN DE YARD (1)','DASH · veilig ontsnapt (2)','CAUGHT · gevangen (1)']);assert.deepEqual(container.children[1].children[1].children.map(e=>e.textContent),['Klaus','Monroe']);
 players[1].inYard=false;players[1].dashed=true;assert.equal(groupLeadRoster(players).active.length,0);
});
test('after Pack Tinker and Nose for Trouble, no self-defeating Dust advice in either style',()=>{
 for(const [r,color] of [[3,'RED'],[5,'GREEN'],[8,'BLUE'],[9,'YELLOW'],[5,'RED']]){
  const f=fixture(r,color);let v=buildFairPlayerView(f);
  for(const style of ['defensive','aggressive']){
   const ranked=evaluateFairOptions(v,{style});const dust=ranked.options.find(o=>o.cardName==='Kick Up Dust');assert.ok(dust, 'card remains legal');assert.ok(dust.deprioritized||dust.reason.includes('eigen Nose for Trouble-voorspelling'));
   if(dust.deprioritized){assert.equal(ranked.options[0].choice,'PASS');assert.equal(dust.tactics,undefined);}
  }
  const h=getFairAdvisorHint(f);assert.ok(h.bullets.some(x=>x.includes('Nose for Trouble')));
 }
 const f=fixture(3,'RED');const hint=getFairAdvisorHint(f);assert.equal(hint.def.pick,'PASS');assert.equal(hint.agg.pick,'PASS');assert.equal(selectFairBotOption(f).option.choice,'PASS');
});
test('forecast belongs to the player, and later valid prediction also counts',()=>{
 const f=fixture(3,'RED',[{playerId:'a',eventId:'DOG_CHARGE'}]);const v=buildFairPlayerView(f);assert.equal(v.flags.myPredictionId,null);
 assert.ok(!evaluateFairOptions(v).options.find(o=>o.cardName==='Kick Up Dust').deprioritized);
 const g=fixture(3,'RED',[{playerId:'me',eventId:'DEN_BLUE'},{playerId:'a',eventId:'DOG_CHARGE'},{playerId:'me',eventId:'DOG_CHARGE'}]);const w=buildFairPlayerView(g);assert.deepEqual(w.flags.myPredictionIds,['DEN_BLUE','DOG_CHARGE']);assert.ok(evaluateFairOptions(w).options.find(o=>o.cardName==='Kick Up Dust').deprioritized);
 // Opponent changed the track: old prediction is no longer certain. Dust remains available.
 g.game.eventTrackVersion=1;const changed=buildFairPlayerView(g);assert.notEqual(changed.nextEvent.kind,'known');assert.ok(evaluateFairOptions(changed).options.some(o=>o.cardName==='Kick Up Dust'));
});
