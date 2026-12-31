// Fixed before independent holdout: select from calibration, then accept only
// independent, matched focal-seat score evidence. Not an online deployment gate.
import fs from "node:fs";
export const OUTCOME_GATE=Object.freeze({
  calibrationPairs:100,holdoutPairs:100,maxCaptureIncrease:.03,
  // Require positive lower bound of paired mean score delta and no worse
  // winning-share point estimate in each seat-count for which we enable policy.
  minScoreLowerBound:0,minWinDelta:0,
});
const qualifies=(r,min)=>r&&r.paired>=min&&r.stalls===0&&r.changed>0&&r.scoreDelta?.lower95>OUTCOME_GATE.minScoreLowerBound&&r.winDelta?.mean>=OUTCOME_GATE.minWinDelta&&r.candidateCapture-r.baselineCapture<=OUTCOME_GATE.maxCaptureIncrease;
function validContext(r){return r?.rotation==="original-seat-v1"&&Number.isSafeInteger(r?.forecast?.revision)&&r.forecast.revision>0&&Number.isSafeInteger(r.forecast.observations)&&r.forecast.observations>0&&/^[a-f0-9]{64}$/.test(r.forecast.sha256);}
export function selectCalibration(report){
  if(!validContext(report))throw Error("Declare the corrected rotation and a frozen non-empty forecast");
  return Object.entries(report.groups).filter(([,r])=>qualifies(r,OUTCOME_GATE.calibrationPairs))
    .sort((a,b)=>b[1].scoreDelta.mean-a[1].scoreDelta.mean||b[1].winDelta.mean-a[1].winDelta.mean||a[0].localeCompare(b[0]))[0]?.[0]||null;
}
function overlap(a,b){return a.start<b.start+b.runs&&b.start<a.start+a.runs;}
export function validateOutcome(calibration,holdouts){
  const selected=selectCalibration(calibration),policies={},checks=[];
  for(const report of holdouts){
    if(!validContext(report)||calibration.forecast.sha256!==report.forecast.sha256||calibration.forecast.revision!==report.forecast.revision||calibration.forecast.observations!==report.forecast.observations)throw Error("Use the same frozen forecast and corrected rotation for calibration and validation");
    if(overlap(calibration,report))throw Error("Calibration and validation seeds overlap");
    if((calibration.incumbent||null)!==(report.incumbent||null))throw Error("Use the same incumbent for calibration and validation");
    if(checks.some(x=>x.seats===report.n))throw Error("Use one prespecified holdout per seat count");
    const result=selected?report.groups[selected]:null;
    const pass=!!selected&&qualifies(result,OUTCOME_GATE.holdoutPairs);
    checks.push({seats:report.n,paired:result?.paired||0,pass,scoreDelta:result?.scoreDelta||null,winDelta:result?.winDelta||null,captureIncrease:result?result.candidateCapture-result.baselineCapture:null});
    if(pass)policies[report.n]=selected;
  }
  return {selected,policies,checks,approved:Object.keys(policies).length>0};
}
if(process.argv[1]?.endsWith("outcome-gate.mjs")&&process.argv[2]){
  const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
  console.log(JSON.stringify(validateOutcome(read(process.argv[2]),process.argv.slice(3).map(read)),null,2));
}
