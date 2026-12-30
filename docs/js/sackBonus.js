// Equal Loot Sack points for every safely escaped fox. A seeded lottery
// awards indivisible remainder points without join-order priority or rerolls.
// This module is independent of Firestore and does not change any other bonus.
export function sackLotterySeed(gameId, suppliedSeed) {
  if(Number.isSafeInteger(suppliedSeed)&&suppliedSeed>=0&&suppliedSeed<=0xffffffff)return suppliedSeed>>>0;
  // Stable fallback for old raids created before the host stores a fresh seed.
  let h=2166136261;
  for(const c of String(gameId||"legacy-raid")){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
  return h>>>0;
}
function randomFor(seed) {
  let z=seed>>>0;
  return ()=>{z=(z+0x6D2B79F5)|0;let t=z;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
export function allocateLootSackBonus(total,players,seed) {
  const points=Number.isFinite(total)?Math.max(0,Math.trunc(total)):0;
  const eligibleIds=[...new Set((Array.isArray(players)?players:[]).filter(p=>
    p?.dashed===true&&p.inYard!==false&&p.caught!==true&&typeof p.id==="string"&&p.id).map(p=>p.id))].sort();
  const n=eligibleIds.length;
  const base=n?Math.floor(points/n):0, remainder=n?points%n:0;
  const bonusById=new Map(eligibleIds.map(id=>[id,base]));
  const shuffled=[...eligibleIds],random=randomFor(seed);
  if(remainder)for(let i=shuffled.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  const remainderWinnerIds=shuffled.slice(0,remainder);
  for(const id of remainderWinnerIds)bonusById.set(id,base+1);
  return {eligibleIds,base,remainder,remainderWinnerIds,bonusById};
}
