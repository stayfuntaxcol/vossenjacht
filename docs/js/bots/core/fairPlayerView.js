// Fair information boundary for the shared Advisor / fair bots.
// No Firebase dependency. Never pass the original game/player/actions to fair scoring.
// This is an algorithmic boundary, not a server-side anti-cheat mechanism.
const COLORS = Object.freeze(["RED", "YELLOW", "GREEN", "BLUE"]);
const DISC = Object.freeze({RED:"D", YELLOW:"I", GREEN:"S", BLUE:"C"});
const DECISIONS = Object.freeze(["LURK", "BURROW", "DASH"]);
const MANDATORY_EVENTS = Object.freeze([
  "SHEEPDOG_PATROL", "DOG_CHARGE", "DEN_RED", "DEN_YELLOW", "DEN_GREEN",
  "DEN_BLUE", "HIDDEN_NEST", "ROOSTER_CROW", "ROOSTER_CROW", "ROOSTER_CROW",
]);
const VARIANTS = Object.freeze([
  ["MAGPIE_SNITCH", "SILENT_ALARM"], ["SECOND_CHARGE", "PAINT_BOMB_NEST"],
]);
const EVENT_IDS = new Set([...MANDATORY_EVENTS, ...VARIANTS.flat()]);
const array = v => Array.isArray(v) ? v : [];
const str = v => typeof v === "string" ? v : "";
const finiteInt = v => typeof v === "number" && Number.isInteger(v) && v >= 0;
const int = (v, fallback = 0) => finiteInt(v) ? v : fallback;
const color = p => { const c = str(p?.color || p?.denColor || p?.den).toUpperCase(); return COLORS.includes(c) ? c : null; };
const decision = v => { const d = str(v).toUpperCase(); return d === "HIDE" ? "BURROW" : DECISIONS.includes(d) ? d : null; };
const phaseOf = v => {
  const p = str(v).toUpperCase();
  if (p === "OPS") return "ACTIONS";
  return ["MOVE","ACTIONS","DECISION","REVEAL","END"].includes(p) ? p : "UNKNOWN";
};
const active = p => p?.inYard !== false && p?.dashed !== true && p?.caught !== true;
const idOf = p => str(p?.id || p?.playerId);
const validEvent = id => typeof id === "string" && EVENT_IDS.has(id);

function freezeDeep(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function publicPlayer(p) {
  const denColor = color(p);
  return { id:idOf(p), name:str(p?.name), denColor, discProfile:DISC[denColor] || null,
    joinOrder:int(p?.joinOrder, Number.MAX_SAFE_INTEGER),
    inYard:active(p), dashed:p?.dashed === true, caught:p?.caught === true };
}
function ownLoot(cards) {
  return array(cards).map(c => {
    const type = str(c?.t || c?.type || c?.name);
    // Canonical values; don't copy arbitrary raw card objects.
    const values = {"Egg":1,"Hen":2,"Prize Hen":3};
    return Object.hasOwn(values, type) ? {type, points:values[type]} : null;
  }).filter(Boolean);
}
function ownHand(cards) {
  return array(cards).map(c => str(typeof c === "string" ? c : c?.name)).filter(Boolean);
}
function visibleFlags(raw, myId) {
  const f = raw || {};
  const denImmune = {};
  for (const c of COLORS) denImmune[c] = f.denImmune?.[c] === true || f.denImmune?.[c.toLowerCase()] === true;
  const blocked = [...new Set([...array(f.noPeek), ...array(f.noGoPositions)].filter(n => finiteInt(n) && n > 0))].sort((a,b)=>a-b);
  return { lockEvents:f.lockEvents === true, lockHead:f.lockHead === true, scatter:f.scatter === true,
    opsLocked:f.opsLocked === true, denImmune, blockedScoutPositions:blocked,
    followTargetId:str(f.followTail?.[myId]) || null };
}
function currentRevealedSlots(game, count) {
  const flags = array(game.eventRevealed);
  // eventIndex/currentEventId/roosterSeen may advance before Decision Wall reveal.
  // Only an explicitly revealed board slot allows reading its id.
  return Array.from({length:count}, (_, index) =>
    flags[index] === true && validEvent(game.eventTrack[index])
      ? { index, eventId:game.eventTrack[index], source:"revealed" }
      : null);
}
function scoutEntry(raw, n, round, version) {
  if (!raw || Number(raw.round) !== round || !validEvent(raw.eventId)) return null;
  const idx = finiteInt(raw.index) ? raw.index : finiteInt(raw.pos) && raw.pos > 0 ? raw.pos-1 : -1;
  if (idx < 0 || idx >= n) return null;
  // Fail closed on old cache entries until writers include a version.
  // Version changes must be applied on every mutation of the future track.
  if (!finiteInt(raw.trackVersion) || raw.trackVersion !== version) return null;
  return {index:idx,eventId:raw.eventId,trackVersion:version,
    by:str(raw.by || raw.playerId), atMs:int(raw.atMs)};
}
function readScoutSlots(game, me, n, round, version) {
  const entries = [];
  const own = scoutEntry(me?.scoutPeek,n,round,version);
  if (own && (!own.by || own.by === idOf(me))) entries.push({...own,source:"ownScout"});
  const den = color(me);
  // Human canonical shared format, only current Den. No fallback to bot/admin cache.
  const team = den ? game.denIntel?.[den] : null;
  for (const e of Object.values(team?.scouts || {})) {
    const known = scoutEntry(e,n,round,version);
    if (known) entries.push({...known,source:"teamScout"});
  }
  const slots = new Map(), conflicts = new Set();
  for (const entry of entries) {
    const prior = slots.get(entry.index);
    if (prior && prior.eventId !== entry.eventId) conflicts.add(entry.index);
    else if (!prior || entry.source === "ownScout") slots.set(entry.index, entry);
  }
  for (const idx of conflicts) slots.delete(idx);
  return slots;
}
function publicHistory(actions, round, phase, revealedCount) {
  // Past decisions only. Current round is private until actual REVEAL.
  // No raw payload, hand, analytics, risk metrics or current action logs.
  const pastThrough = phase === "REVEAL" && revealedCount >= round || phase === "END" ? round : round-1;
  const rows = new Map();
  for (const raw of array(actions)) {
    const a = raw && typeof raw.data === "function" ? raw.data() : raw;
    if (!a || !finiteInt(a.round) || a.round <= 0 || a.round > pastThrough) continue;
    if (a.phase !== "DECISION" || !str(a.choice).startsWith("DECISION_")) continue;
    const d = decision(str(a.choice).slice("DECISION_".length));
    const playerId = str(a.playerId || a.actorId);
    if (!d || !playerId) continue;
    const k = a.round + ":" + playerId;
    // In case of conflicting duplicate log entries, omit; don't invent a history.
    if (rows.has(k) && rows.get(k)?.decision !== d) rows.set(k,null);
    else if (!rows.has(k)) rows.set(k,{round:a.round,playerId,decision:d});
  }
  return [...rows.values()].filter(Boolean).sort((a,b)=>a.round-b.round || a.playerId.localeCompare(b.playerId));
}
function observedScentChecks(game, myId, observations, round, phase) {
  // Only explicitly observed readings given by the UI (or fair bot adapter).
  // Merely having a card/flag is not permission to read opponents' raw state.
  if (!["ACTIONS","DECISION"].includes(phase)) return [];
  const permitted = new Set(array(game.flagsRound?.scentChecks)
    .filter(x=>x && x.viewerId===myId).map(x=>str(x.targetId)).filter(Boolean));
  return array(observations).filter(x=>x && x.source==="scentCheck" && x.viewerId===myId &&
    x.round===round && permitted.has(x.targetId) && decision(x.decision))
    .map(x=>({targetId:x.targetId,decision:decision(x.decision),round,source:"scentCheck",observedAtMs:int(x.observedAtMs)}));
}
function possibleEvents(trackSlots, nextIndex) {
  // Public card composition from host.js. Four possible variant mixes, equal prior.
  // We intentionally model an unordered bag, not the true deck order. This baseline
  // is a coarse estimate, not a calibrated probability or initial-position model.
  if (nextIndex < 0 || nextIndex >= trackSlots.length) return {kind:"none",events:[]};
  const known = trackSlots[nextIndex];
  if (known) return {kind:"known",events:[{eventId:known.eventId,probability:1}]};
  if (trackSlots.length !== 12) return {kind:"unknown",events:[]};
  const observed = trackSlots.filter(Boolean).map(x=>x.eventId);
  const bags = [];
  for (const first of VARIANTS[0]) for (const second of VARIANTS[1]) {
    const bag = [...MANDATORY_EVENTS,first,second];
    let valid = true;
    for (const ev of observed) {
      const i = bag.indexOf(ev);
      if (i < 0) {valid=false;break;}
      bag.splice(i,1);
    }
    if (valid && bag.length) bags.push(bag);
  }
  if (!bags.length) return {kind:"unknown",events:[]};
  const counts = new Map();
  for (const bag of bags) for (const ev of bag) counts.set(ev,(counts.get(ev)||0)+1/(bags.length*bag.length));
  return {kind:"estimated-unordered-bag",events:[...counts].sort(([a],[b])=>a.localeCompare(b)).map(([eventId,probability])=>({eventId,probability}))};
}

export function buildFairPlayerView({game={},me={},players=[],actions=[],observations=[]} = {}) {
  const phase = phaseOf(game.phase);
  const round = int(game.round);
  const myId = idOf(me);
  const denColor = color(me);
  const version = int(game.eventTrackVersion);
  const count = array(game.eventTrack).length;
  const revealedSlots = currentRevealedSlots(game,count);
  // Use last contiguous revealed slot, rather than the engine's pre-reveal cursor.
  const nextIndex = revealedSlots.findIndex(slot=>slot===null);
  const cursor = nextIndex<0 ? count : nextIndex;
  const revealedCount = revealedSlots.filter(Boolean).length;
  const scoutSlots = readScoutSlots(game,me,count,round,version);
  const slots = revealedSlots.map((r,i)=>r || scoutSlots.get(i) || null);
  const flags = visibleFlags(game.flagsRound,myId);
  const publicPlayers = array(players).map(publicPlayer).filter(p=>p.id);
  const own = publicPlayer(me);
  const ordered = publicPlayers.filter(p=>p.inYard).sort((a,b)=>a.joinOrder-b.joinOrder || a.id.localeCompare(b.id));
  const leadFoxId = str(game.leadFoxId) || (ordered.length && ordered[int(game.leadIndex)%ordered.length]?.id) || null;
  const loot = ownLoot(me.loot);
  const hand = ownHand(me.hand);
  const moved = array(game.movedPlayerIds).includes(myId);
  const opsOrder = array(game.opsTurnOrder);
  const opsTurnId = str(opsOrder[int(game.opsTurnIndex) % Math.max(1,opsOrder.length)]);
  const status = str(game.status);
  const participating = !!myId && active(me) && status==="round";
  const alreadyDecided = decision(me.decision);
  const burrowRemaining = me.burrowUsedThisRaid === true || me.burrowUsed === true ? 0 : 1;
  const known = slots.map(s=>s ? {index:s.index,eventId:s.eventId,source:s.source} : null);
  const lootDeckCount = array(game.lootDeck).length;
  const actionDeckCount = array(game.actionDeck).length;

  return freezeDeep({
    modelVersion:"fair-view-v1", phase, round, status, trackVersion:version, trackLength:count,
    eventCursor:cursor, eventSlots:known, nextEvent:possibleEvents(slots,cursor),
    roosterSeen:revealedSlots.filter(s=>s?.eventId==="ROOSTER_CROW").length,
    leadFoxId, flags, lootDeckCount, actionDeckCount, sackCount:array(game.sack).length,
    me:{...own,denColor,loot,lootPoints:loot.reduce((sum,c)=>sum+c.points,0),hand,
      burrowRemaining,decision:alreadyDecided,movedThisRound:moved,
      isLead:leadFoxId===myId},
    playersPublic: publicPlayers,
    pastDecisions:publicHistory(actions,round,phase,revealedCount),
    observedDecisions:observedScentChecks(game,myId,observations,round,phase),
    availability:{
      move:participating && phase==="MOVE" && !moved,
      actions:participating && phase==="ACTIONS" && opsTurnId===myId,
      decision:participating && phase==="DECISION" && !alreadyDecided,
    },
  });
}
