import test from 'node:test';
import assert from 'node:assert/strict';
import {academyGate} from './offline/academy-gate.mjs';
function metric(mean,lower95=mean,upper95=mean){return {mean,lower95,upper95};}
function report(start,n){return {start,nRuns:n,paired:n,errors:[],profile:{sha256:'frozen'},policy:'balanced',basePolicy:'incumbent',delta:{focal:metric(.5,.2,.8),win:metric(.01,-.02,.04),caught:metric(-.1,-.15,-.05),capture:metric(-.03,-.05,-.01),avg:metric(.1,-.05,.25),winner:metric(.2,-.25,.65),rounds:metric(.01,-.1,.2),cards:metric(0,-.4,.4),shift:metric(0,-.05,.05)}};}
test('positive independently measured performance must also preserve group experience',()=>{
 const a=report(40001,200),b=report(40501,100);assert.equal(academyGate(a,b).qualifies,true);
 b.delta.winner=metric(-.98,-1.3,-.6);assert.equal(academyGate(a,b).qualifies,false);
});
test('same seeds, different profiles or incomplete games never promote',()=>{
 const a=report(40001,200),b=report(40100,100);assert.equal(academyGate(a,b).qualifies,false);
 b.start=40501;b.profile.sha256='new';assert.equal(academyGate(a,b).qualifies,false);
 b.profile.sha256='frozen';b.paired=99;assert.equal(academyGate(a,b).qualifies,false);
});
