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
