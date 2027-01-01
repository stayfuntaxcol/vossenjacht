# AI Academy phase 2 — Tactical planning (1 Jan 2027)

## Scope and implementation
Opt-in experimental `?tactics=1` for newly created draft lobbies, independent of phase-one `?academy=1`; successor RAID preserves the opt-in. The existing Advisor otherwise behaves unchanged. The four DISC personalities and game rules remain intact. Human players make every decision; BOTS only commit the current validated action. No new DB queries or writes for simulation; existing audit stores compact estimates for shortlisted options, not simulated paths. No paid API or remote inference.

- The 24 sampled legal event worlds are common across alternative MOVE/ACTIONS candidates. MOVE compares SNATCH, FORAGE, SCOUT and SHIFT against projected loot plus possible next card plays. The actually sampled card/loot is only revealed inside that hypothetical world if the simulated legal action grants it.
- ACTIONS compares PASS (reserve hand) to a bounded shortlist of up to five legal PLAY options. Each is evaluated alone and with one conditional second play. MOVE can anticipate up to two plays. Pack Tinker uses public discard UID/name and a card in own hand; simulated choices are re-ranked on the resulting legal view. A sequence's expected utility is averaged across worlds **before** choosing the root play, not a clairvoyant maximum in each hidden world.
- Conditional advice may identify an additional card, e.g. SCOUT → Nose for Trouble → Burrow Beacon, or Pack Tinker → Den Signal. The later play is never committed automatically, and is only worthwhile if still legal on the next turn. Den Signal/Mask Swap/Molting Mask/Alpha Call/Hold Still/Beacon/Dust/Nose/Scent/Follow are modeled using their public rule effects. Scatter and No-Go Zone are not newly recommended after MOVE. Unexpanded options retain incumbent heuristic scores, not hard bans or quotas.
- Future cards after FORAGE are sampled from public composition minus own hand and visible discard. Rival unknown hands/loot are represented as estimates; future Scent Check uses simulated committed decisions, never actual unsubmitted choices. Track mutations invalidate positional SCOUT certainty. The continuation is an approximation, including a 15% hypothetical rival disturbance after the plan unless blocked, and no full adversarial multi-turn OPS tree; this is not calibrated prediction of every future card or counteraction. Future phases use the existing fair heuristic. DECISION alone stays unchanged (phase-one Academy not enabled in the T2 playable build).
- `tests/offline/tactics-league.mjs` uses actual engine and BOT runner with memory Firestore, separate initial-world matched seeds and frozen forecast. `tactics-cycle.mjs` compares a predeclared challenger against the private incumbent daily, reserving disjoint seeds and storing aggregate results; 200 focal and 100 all-seat matched pairs per cycle (600 complete games). It records actual same-round card sequences and player-RAID outcomes only once per sequence per player, for exploratory association rather than causal claims. Any champion promotion is private/offline, never production.

## Evidence
31 existing + 6 tactical tests (37 total). 96 hidden-state counterfactuals for full human and BOT options over MOVE/ACTIONS, legal known scout respected, blocked moves/card locks respected, no raw state mutation, phase-one DECISION preserved. Separate actual D1 port: 28 local tests passing. All 2,900 completed synthetic RAIDs below used the real runner and engine, with repeated initial seeds in matched tests and no gameplay stalls. The two cores are deliberately not pooled.

| Independent comparison | Focal score | Win share | Capture |
|---|---:|---:|---:|
| Frozen v7/PR20 baseline with DISC, 300 pairs | 6.080 → 8.293 (+2.213, 95% +1.735..+2.692) | 23.2% → 35.8% | 19.0% → 5.3% |
| Actual D1 v5 OPS2, 200 pairs | 6.745 → 8.660 (+1.915, 95% +1.191..+2.639) | 20.4% → 38.9% | 17.5% → 6.5% |

All-seat v7, 200 independent pairs: mean player 6.480 → 7.607 (+1.127); winner 10.380 → 10.835 (+0.455 [0.018,0.892]), catch 16.0% → 8.4%, rounds 6.195 → 5.565, cards 6.55 → 7.875. **Not promoted on v7**: upper95 delta +1.751 cards exceeds predeclared pace gate +1.5, despite strong scores. D1 150 independent all-seat pairs: mean player 7.173 → 8.248 (+1.075), winner 11.207 → 11.273 (uncertain; lower95 -0.491 narrowly inside gate), catch 17.8% → 7.8%, rounds 6.113 → 5.353, cards 8.66 → 7.48, all gates pass for isolated test. No production merge. Mean winner +1 target still not achieved.

Joint phase-one+phase-two v7 compatibility (100 paired all-seat worlds, phase-one selective enabled both arms): mean 6.680 → 7.505, winner 10.680 → 10.730 (uncertain); not evidence to promote the unqualified phase-one policy. Extra 80 matched all-seat diagnostic worlds: Pack Tinker → Den Signal observed in 41 candidate vs 34 baseline player-RAIDs; Pack Tinker → Nose in 23 vs 17. These counts and final-score associations are not causal evidence for individual cards.

Actual private T2 game T25DDDG2 on deployed D1-derived test: 6 rounds, 3 BOTS, no stalls. Prowler 13, Empress 12, Prince 8. Downloaded completed log: 60 BOT choices, 32 tactical audits (16 MOVE and 16 ACTIONS), 24 samples per tactical audit; Prowler played Pack Tinker to retrieve Den Signal and followed with Den Signal same round. Private test site https://vossenjacht-academy-tactics-test.miniaturesloth128.chatgpt.site, existing play sites and production unchanged. One browser game is functional smoke, not independent strength validation.

Reserved seeds: 61000001–61000080 (three focal calibrations), 61000101–61000160 (three all-seat calibrations), 61001001–61001300 focal holdout, 61002001–61002200 all-seat holdout, 61003001–61003100 joint, 61004001–61004200 D1 focal, 61005001–61005150 D1 balance, 61006001–61006080 action diagnostics. Future tactical-cycle begins 62000001, reserved 1000 per run. Do not reuse as fresh holdout. Frozen v7 real forecasting revision 2, 309 observations, SHA256 06b6a9be01f10052c55f0861e229eb24513b905889807d232891fdf336af7f14. D1 actual OPS2 does not use this central forecast.

## Reproduce
```sh
node --import ./tests/support/offline-loader.mjs --test tests/*.test.mjs
VOSSENJACHT_PROFILE=/private/validated-aggregate.json node --import ./tests/support/offline-loader.mjs tests/offline/tactics-league.mjs 300 61001001 focal planning
VOSSENJACHT_PROFILE=/private/validated-aggregate.json node --import ./tests/support/offline-loader.mjs tests/offline/tactics-cycle.mjs /private/tactics-state
```
The second command reproduces an already-used holdout. Do not label it fresh.

## Latency
Cloud Node, 144 advice calculations per size/phase/arm, both human styles, varied legal snapshots including 7-card hand and 24 visible discard entries. Tactics median 4-seat MOVE 26.6ms, ACTIONS 31.9ms; 7-seat MOVE 58.3ms, ACTIONS 79.6ms. Tail latency matters: 4-seat ACTIONS p95 103.6ms, max 183ms; 7-seat ACTIONS p95 416ms, max 866ms. Do not claim instant on all phones; optimize big Pack Tinker menus/rollout budgets and measure actual phone before production, recommend first test with 4 players. A per-legal-snapshot exact memoization experiment produced identical full rankings on 96 tests but increased medians, so was discarded; final strategy code matches the scored candidate. Browser smoke verified host gameplay only, not phone end-to-end performance.
