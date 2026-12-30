# Offline Advisor verification

Run against the stacked development branch with Node 24 (Node 22.15+ synchronous loader hooks required):

```sh
node --test tests/*.test.mjs
node --import ./tests/support/offline-loader.mjs --test tests/offline/runner-integration.test.mjs
node --import ./tests/support/offline-loader.mjs tests/offline/benchmark.mjs 100
# optional: one group, separate seed range
BENCH_SEED_START=101 node --import ./tests/support/offline-loader.mjs tests/offline/benchmark.mjs 100 4 fair
```

The loader rejects network imports and redirects Firebase to an in-process memory test double. No Firebase credentials, network or production data are required. The actual live bot runner's one-job dispatcher and actual engine.resolveAfterReveal execute all selected moves, card effects, simultaneous decisions and scored events. Starting decks, lead rotation, phase changes and UI pacing are mirrored from host.js; they are not independent live browser tests. Tests cover true fair SCOUT publication, fair Nose for Trouble prediction, legal Scent Check target, OPS lock, full-transaction hidden-information invariance and third Rooster scoring. The memory model does not emulate Firestore contention, retries or access control.

## Baseline (fair v1, seeds 1–100 per group, archived JSON)

All seats are autonomous bots: 4 and 7 seats approximate the table sizes with 3 and 6 opponents respectively, not a human-versus-bots evaluation. Initial deck/hand/color/lead seeds match across legacy and fair; randomness necessarily diverges after different decisions. Means use completed games only, so legacy seven-seat metrics are selected on successful completion and must not be interpreted without the stall counts.

| Seats / strategy | Completed | Avg rounds | Mean score/player | Mean winner score | Caught |
|---|---:|---:|---:|---:|---:|
| 4 fair v1 | 100/100 | 4.58 | 5.77 | 8.14 | 40/400 |
| 4 legacy | 100/100 | 8.93 | 6.37 | 12.33 | 128/400 |
| 7 fair v1 | 100/100 | 5.01 | 5.32 | 8.56 | 94/700 |
| 7 legacy | 66/100 | 8.47 | 4.75 | 11.71 | 188/462 |

Fair bots actually SCOUT (466 and 536 times); legacy did not SCOUT. The fair baseline is stable in these sequential tests and safer, but too quick to end raids, uses fewer action cards, and produces lower winner scores. Examples of legacy stalls occur when both draw decks empty and MOVE does not progress. The test records the stall rather than pretending the raid was completed. These are engineering findings, not human playtest statistics. Keep fair and legacy opt-in modes separate, preserve game rules, and tune only fair's advisory weights in a later commit.

No user-provided historical Firebase JSON exports are included in this repository. All simulated records are synthetic; the committed JSON is aggregate results only.
