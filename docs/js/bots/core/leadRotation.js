// Lead Fox advances around the original seating ring, even if the previous
// Lead (or a player seated before it) has left the Yard. IDs are authoritative.
const idOf = p => typeof p?.id === 'string' ? p.id : '';
const seat = p => Number.isInteger(p?.joinOrder) ? p.joinOrder : Number.MAX_SAFE_INTEGER;
const active = p => p?.inYard !== false && p?.dashed !== true && p?.caught !== true;
const modulo = (n, length) => ((n % length) + length) % length;

export function nextLeadFox(game, players) {
  const ring = [...(players || [])].filter(p => idOf(p)).sort((a,b) => seat(a)-seat(b) || idOf(a).localeCompare(idOf(b)));
  const live = ring.filter(active);
  if (!live.length) return {leadFoxId:null, leadIndex:0};
  const legacyIndex = Number.isInteger(game?.leadIndex) ? modulo(game.leadIndex,live.length) : 0;
  // Old games without a canonical ID retain their prior active-index behavior.
  const previous = ring.findIndex(p => p.id === game?.leadFoxId);
  let next;
  if (previous < 0) {
    next = live[modulo(legacyIndex + (Number(game?.round || 0) >= 1 ? 1 : 0),live.length)];
  } else {
    // Round one keeps the random initial lead. Later rounds always start
    // searching after the previous Lead Fox's original seat (also Alpha Call).
    const offset = Number(game?.round || 0) >= 1 ? 1 : 0;
    for (let i=0; i<ring.length; i++) {
      const p=ring[(previous+offset+i)%ring.length];
      if (active(p)) { next=p; break; }
    }
  }
  return {leadFoxId:next.id, leadIndex:live.findIndex(p=>p.id===next.id)};
}
