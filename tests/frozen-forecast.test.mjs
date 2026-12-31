import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {loadFrozenForecast} from './offline/frozenForecast.mjs';
const model={version:'public-decision-counts-v1',raids:1,observations:3,buckets:{'C:0:early':{dash:1,lurk:2,burrow:0}}};
test('requires an explicitly supplied non-empty aggregate and fingerprints exact model',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forecast-'));try{const file=path.join(dir,'profile.json');const write=x=>fs.writeFileSync(file,JSON.stringify(x));assert.throws(()=>loadFrozenForecast(''));write({revision:2,model});const a=loadFrozenForecast(file);assert.equal(a.profile.revision,2);assert.equal(a.profile.observations,3);assert.equal(a.profile.sha256.length,64);assert.deepEqual(a.model,model);write({revision:2,model:{...model,buckets:{'C:0:early':{dash:2,lurk:1,burrow:0}}}});assert.notEqual(loadFrozenForecast(file).profile.sha256,a.profile.sha256);write({revision:0,model});assert.throws(()=>loadFrozenForecast(file));write({revision:2,model:{...model,observations:0,buckets:{}}});assert.throws(()=>loadFrozenForecast(file));}finally{fs.rmSync(dir,{recursive:true,force:true});}});
