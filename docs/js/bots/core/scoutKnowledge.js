// Canonical SCOUT record shared by human UI and fair decision consumers.
// Versioning prevents a later hidden shuffle from turning old knowledge into certainty.
export const trackVersionOf = game => Number.isSafeInteger(game?.eventTrackVersion) && game.eventTrackVersion >= 0 ? game.eventTrackVersion : 0;
const COLORS = new Set(["RED","YELLOW","GREEN","BLUE"]);
const idOf = player => typeof (player?.id || player?.playerId) === "string" ? (player.id || player.playerId) : "";
const colorOf = player => {
  const c=String(player?.color || player?.denColor || player?.den || "").toUpperCase();
  return COLORS.has(c) ? c : null;
};
export function makeScoutRecord({game,player,index,eventId,atMs=Date.now()}) {
  if (!Number.isSafeInteger(index) || index<0 || index >= (game?.eventTrack?.length||0) || typeof eventId !== "string" || !eventId) throw new Error("Invalid scout record");
  return {round:Number(game.round||0),pos:index+1,index,eventId,by:idOf(player),byName:String(player?.name||""),atMs,trackVersion:trackVersionOf(game)};
}
export function scoutWriteFields(record,player) {
  const c=colorOf(player);
  if (!c) return {};
  return {[`denIntel.${c}.scouts.${record.pos}`]:record,[`denIntel.${c}.last`]:record};
}
function validScout(game,entry) {
  if(!entry || !Number.isSafeInteger(entry.round) || entry.round<0 || entry.round>Number(game?.round||0) || !Number.isSafeInteger(entry.trackVersion) || entry.trackVersion!==trackVersionOf(game)) return null;
  const index=Number.isSafeInteger(entry.index)?entry.index:Number.isSafeInteger(entry.pos)?entry.pos-1:-1;
  if(index<0 || index>=(game?.eventTrack?.length||0) || game?.eventRevealed?.[index]===true || typeof entry.eventId!=="string" || !entry.eventId) return null;
  return {round:entry.round,index,pos:index+1,eventId:entry.eventId,trackVersion:entry.trackVersion,by:String(entry.by||entry.playerId||""),byName:String(entry.byName||entry.playerName||""),atMs:Number(entry.atMs||0)||0};
}
export function getCurrentScoutRecords(game,player) {
  const c=colorOf(player), candidates=[];
  const own=validScout(game,player?.scoutPeek);
  if(own && own.by===idOf(player) && own.by) candidates.push({...own,source:"ownScout"});
  for(const entry of Object.values(player?.retainedScoutIntel||{})) {
    const scout=validScout(game,entry);
    if(scout) candidates.push({...scout,source:scout.by===idOf(player)?"ownScout":"retainedScout"});
  }
  const team=c?game?.denIntel?.[c]:null;
  for(const entry of Object.values(team?.scouts||{})) {
    const scout=validScout(game,entry);
    if(scout) candidates.push({...scout,source:"teamScout"});
  }
  const slots=new Map(),conflicts=new Set();
  for(const candidate of candidates) {
    const prior=slots.get(candidate.index);
    if(prior && prior.eventId!==candidate.eventId) conflicts.add(candidate.index);
    else if(!prior || candidate.source==="ownScout") slots.set(candidate.index,candidate);
  }
  for(const index of conflicts) slots.delete(index);
  return [...slots.values()].sort((a,b)=>b.atMs-a.atMs||a.index-b.index);
}
// Snapshot only the player's legal knowledge before changing Den or replacing
// their personal scout. Never copy other teams or the hidden event track.
export function retainScoutKnowledge(game,player) {
  return Object.fromEntries(getCurrentScoutRecords(game,player).map(({source,...record})=>[record.pos,record]));
}
// Before Decision Wall reveal, currentEventId is engine-private despite phase REVEAL.
export function isCurrentEventPublic(game) {
  if(game?.phase!=="REVEAL" || !game.currentEventId) return false;
  const pos=Number.isSafeInteger(game.pendingReveal?.pos)?game.pendingReveal.pos:Number(game.eventIndex)-1;
  return Number.isSafeInteger(pos) && pos>=0 && game.eventRevealed?.[pos]===true;
}
