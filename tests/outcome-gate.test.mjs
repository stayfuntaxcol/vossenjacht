import {test} from "node:test";
import assert from "node:assert/strict";
import {selectCalibration,validateOutcome} from "./offline/outcome-gate.mjs";
const context={rotation:"original-seat-v1",forecast:{revision:2,observations:309,sha256:"a".repeat(64)}};
const arm=(delta=.3,lower=.1)=>({paired:150,stalls:0,changed:40,scoreDelta:{mean:delta,lower95:lower},winDelta:{mean:.015},baselineCapture:.2,candidateCapture:.21});
test("calibration selects only positive lower-bound score improvements with non-worse win share",()=>{
 const report={...context,start:1,runs:150,n:4,groups:{good:arm(),uncertain:arm(.8,-.01),badWin:{...arm(.5,.2),winDelta:{mean:-.01}}}};
 assert.equal(selectCalibration(report),"good");
});
test("holdout is disjoint and can enable one table size without another",()=>{
 const calibration={...context,start:1,runs:150,n:4,groups:{"exit-aware":arm()}};
 const v4={...context,start:301,runs:150,n:4,groups:{"exit-aware":arm()}};
 const v7={...context,start:501,runs:150,n:7,groups:{"exit-aware":arm(.1,-.04)}};
 const r=validateOutcome(calibration,[v4,v7]);assert.deepEqual(r.policies,{4:"exit-aware"});
 assert.throws(()=>validateOutcome(calibration,[{...v4,start:100}]));
 assert.throws(()=>validateOutcome(calibration,[{...v4,incumbent:"joint"}]));
 assert.throws(()=>validateOutcome(calibration,[{...v4,forecast:{...context.forecast,sha256:"b".repeat(64)}}]));
 assert.throws(()=>validateOutcome(calibration,[{...v4,rotation:"old"}]));
 assert.throws(()=>selectCalibration({...calibration,forecast:undefined}));
});
