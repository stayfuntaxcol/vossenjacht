// A score comparison must declare a validated, frozen forecasting profile.
// This accepts aggregate public decision counts only, not raw RAID records.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeLearningModel} from '../../docs/js/bots/core/learningModel.js';
export function loadFrozenForecast(file=process.env.VOSSENJACHT_PROFILE){
  if(!file) throw Error('Set VOSSENJACHT_PROFILE to a frozen validated aggregate profile JSON');
  const raw=JSON.parse(fs.readFileSync(file,'utf8'));
  const model=normalizeLearningModel(raw.model);
  if(!model || !model.observations || !Number.isSafeInteger(raw.revision) || raw.revision<1)throw Error('Expected non-empty validated aggregate profile');
  const revision=raw.revision;
  const sha256=createHash('sha256').update(JSON.stringify({revision,model})).digest('hex');
  return {model,profile:{revision,observations:model.observations,sha256}};
}
