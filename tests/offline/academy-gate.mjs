// Validation rules fixed before future holdouts; never select a model from its
// final holdout. Promotion means offline training champion ONLY.
export function academyGate(focal,balance){
 const checks={
  complete:focal.paired===focal.nRuns&&balance.paired===balance.nRuns&&focal.nRuns>=200&&balance.nRuns>=100&&!focal.errors.length&&!balance.errors.length,
  sameForecast:focal.profile.sha256===balance.profile.sha256,
  independent:focal.start+focal.nRuns<=balance.start||balance.start+balance.nRuns<=focal.start,
  samePolicies:focal.policy===balance.policy&&focal.basePolicy===balance.basePolicy,
  strongerPlayer:focal.delta.focal.lower95>0,
  captureNotWorse:focal.delta.caught.upper95<=.02&&balance.delta.capture.upper95<=.02,
  winShareNotWorse:focal.delta.win.lower95>=-.05,
  groupScoreNotWorse:balance.delta.avg.lower95>=-.10,
  winningScoreNotWorse:balance.delta.winner.mean>=0&&balance.delta.winner.lower95>=-.50,
  paceNotWorse:balance.delta.rounds.upper95<=.75&&balance.delta.cards.upper95<=1.5&&balance.delta.shift.upper95<=.5,
 };
 return {qualifies:Object.values(checks).every(Boolean),checks};
}
