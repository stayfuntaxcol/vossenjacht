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

## Phase 3 — initial fair strategy and opt-in human HINT

`evaluateFairOptions(view, { style })` ranks MOVE, ACTIONS and DECISION from the frozen fair view. It estimates immediate event risk, score retention, future loot, information value, SHIFT cost, expected sack sharing and a Hidden Nest bonus based on the distribution of other predicted DASH choices. Public past choices and DISC priors are combined with explicit Scent Check observations. Scores and risks are provisional heuristics, not calibrated win probabilities. It never simulates the actual hidden track. `getFairAdvisorHint(input)` adapts its results to the existing two-column human overlay. While developing, explicitly enable `?advisor=fair` on a test deployment's player URL (append `&advisor=fair` to an existing query), or set an authorized test game's advisorMode to fair. The old HINT is unchanged otherwise. This parameter is not a security control: do not activate against production before review.

Known limitations: initial placement is not yet incorporated into the unordered bag; Pack Tinker and blind Follow the Tail are not recommended until the adapter can prove target legality and expected value; no extra bot queries are added. Current fair Scent Check observations are recorded in the player session from actual existing reads, without an extra Firebase write. Fair bot execution and offline simulation are the next milestone; existing bots continue to use legacy strategy.

Run `node --test tests/*.test.mjs`: 19 local tests, including full-HINT invariance across all three phases, known patrol/third crow, Den immunity, unavailable phases, hand legality, and a legal Scent Check. Browser/Firebase tests are pending in a controlled environment.

## Phase 4 — opt-in fair bots

On this stacked branch, `host.html?...&advisor=fair` on a **controlled test deployment** opts its bot runner into the fair policy (or use an authorized test game's `advisorMode: "fair"`). Player URL must also have the fair hint query or test game flag. Legacy default remains. Do not mix multiple runners with different modes. The fair path bypasses legacy scoring and hidden-event/secret-decision hard rules. MOVE executes only the chosen positions, which are legally obtained then applied by the engine; OPS maps a chosen candidate to its card and public target/prediction; DECISION revalidates in existing transactions. Nose for Trouble uses the proposed event rather than the actual hidden event, fair Alpha Call/Hold Still/Scent Check implement their human-equivalent targeted/global effects. Mask Swap selects an actual eligible other Den target. Many-card strategy remains subject to existing bot OPS limits.

Public past decisions are captured in memory only on actual public reveal; no extra listener or Firebase write. Fair Scent Check uses only the permitted target's current decision at the legal decision timing via the existing fresh roster read. Existing action records log a fairAudit (candidate scores, reason, style, knowledge type) instead of legacy hidden metrics. Existing OPS snapshots likewise omit legacy metrics in fair mode; an unavailable bot may have no ranked OPS options. No new Firestore writes are added, and all test fixtures are synthetic.

Remaining: offline matched-world simulations, integration/transaction tests of actual botRunner adapters, calibrated heuristics and browser checks with controlled game data. If a pathological MOVE has no legal choice (both decks exhausted, SCOUT blocked, no eligible SHIFT), the engine needs a rule decision; we do not invent a MOVE. Legacy bot behavior remains untouched outside the new mode. Test result: 24 local unit tests and syntax checks, not a live multiplayer verification.
