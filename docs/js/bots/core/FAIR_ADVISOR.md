# Fair Advisor development

## Phase 1 — information boundary (not wired into live mode yet)

**Why:** existing code can use hidden track identifiers and competitors' current decisions. Fair mode must have an information boundary, rather than merely hide the event name from the UI.

`buildFairPlayerView({game, me, players, actions, observations})` creates a deeply frozen, allow-listed object. It returns:
- Public round/phase, explicitly revealed board slots (not pending reveal), public roster, deck counts and public flags.
- The active player's own hand, loot points, current move/decision, HIDE availability and lead status.
- Verified own/current-Den scout slots; other Den intel, old rounds, conflicting entries and stale track versions are excluded.
- Explicit, current-round Scent Check observations only when an actual matching viewer/target permission exists. No current opponent decisions are read from player documents.
- Past publicly revealed decisions only; raw logs, admin snapshots, metrics and other players' loot/hand are discarded.
- A simple remaining-event bag estimate based on public deck composition and visible/valid scout knowledge. No actual hidden deck composition or order. The estimate does not yet account for initial placement constraints or public swaps; it is deliberately labelled an unordered-bag estimate, not a calibrated probability.

Use only the returned view as input to a fair strategy. Never pass the original game/player/actions to its decision engine. Rebuild on every material public/authorized knowledge change. The old bot/Advisor entry points are unchanged in Phase 1 so the live game remains unaffected.

### Required next integration

Version every SCOUT with its current `eventTrackVersion` and increment the version atomically on **every** track mutation (including human and BOT SHIFT, Kick Up Dust, future track-altering effects). Only then trust versioned records. Unversioned records fail closed. Use one canonical `game.denIntel[color].scouts[pos]` representation for both human and bots. Decide whether past team memory persists after a color change; the current view includes current-Den and valid own scout only. Until public swaps can remap intel unambiguously, invalidate conservatively rather than consult the real track.

The UI must explicitly supply the Scent Check reads it actually displayed, not pass the full roster as private observations. The fair bot adapter can perform the same legally authorized read at the same timing once implemented.

This is an algorithmic fairness boundary, not a guarantee of server-side secrecy. The current Firestore client may still receive full game state; a server/security-rules redesign is a separate task.

### Test locally

Node 22+ (Node 24 was used in development):

```sh
node --test tests/fair-player-view.test.mjs
```

Tests cover hidden-order/variant invariance, private hands/loot/current decisions, pending REVEAL, current/other Den and own scout, staleness/conflicts, probability normalization and explicit Scent Check permission. No Firebase reads or writes are needed. Fixtures are synthetic.

## Phase 2 — versioned Den knowledge

On the separate stacked branch, `scoutKnowledge.js` is shared by the player UI, bot SCOUT writer and fair view. Human SCOUT and SHIFT use transaction-fresh state and atomically update move, track version or SCOUT record; bot SCOUT publishes into the same canonical Den slots and bot SHIFT increments trackVersion. Existing engine and bot Kick Up Dust already increment the track version. The host initializes a new track version. Stale knowledge is discarded rather than checked against the real track. The player panel no longer displays the actual pending event until the host marks that slot revealed. Legitimate SCOUT is retained through non-mutating flags such as Scatter; visibility currently follows current Den plus direct personal knowledge in that same round. Clarify whether the intended game rules retain past team knowledge or remap a known public swap before extending this policy.

The current legacy bot strategy continues its existing behavior: its old `knownUpcomingEvents` and global noPeek toggles are not promoted to fair inputs. Human and bot SHIFT costs and card effect differences are **separate rule decisions**, not silently changed. Human and bot KUD versioned invalidation is now consistent for fair knowledge, even if legacy peek flags differ. The new fair view is not yet a production HINT or bot integration.

Tests: `node --test tests/*.test.mjs` (includes canonical cross-team SCOUT and stale-version tests). The test suite is synthetic and source syntax was checked; live Firebase/browser play on the branch remains to be verified.
