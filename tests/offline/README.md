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

## Fair strategy v3 — tuning and independent validation

We tested multiple fair-only heuristic settings on seeds 101–200, then selected v3 (moderate longer-loot horizon, less premature DASH, greater value of FORAGE where protection is lacking, capped SCOUT value). v2 was a more aggressive longer-horizon alternative; it produced a lower average 4-seat score than v1, so it was not promoted. All changes are ranking weights and opportunity estimates; the fair information boundary and legacy policy are unchanged.

Untouched validation seeds 201–300, compared against v1 using identical initial seeds:

| Seats / fair policy | Completed | Avg rounds | Mean score/player | Mean winner score | Caught |
|---|---:|---:|---:|---:|---:|
| 4 v1 | 100/100 | 4.56 | 5.68 | 8.30 | 51/400 |
| 4 v3 | 100/100 | 5.87 | 6.18 | 10.37 | 82/400 |
| 7 v1 | 100/100 | 5.06 | 5.29 | 8.95 | 112/700 |
| 7 v3 | 100/100 | 6.60 | 5.93 | 10.77 | 150/700 |

v3 increased mean per-player score by 8.8% (four seats) and 12.0% (seven seats), mean winner score by 24.9% and 20.3%, and mean raid length by 1.31 and 1.54 rounds. More danger is now tolerated, so capture rates rise from 12.8% to 20.5% and 16.0% to 21.4%; this is the trade-off, not an unconditional improvement. There were no stalls in these fair validation runs. v3 reaches a best observed score of 19 in four seats and 21 in seven seats. FORAGE also increases: 69→301 and 132→593. Choice of playstyle remains a gameplay design decision.

The complete synthetic comparison and validation aggregates (600 + 400 attempted runs) are in benchmark-tuning-results.json. Reproduce v1 by running the same command from branch advisor/offline-benchmark, and v3 from advisor/tuned-fair-strategy with BENCH_SEED_START=201. Do not equate aggregate simulations with production performance or human enjoyment. End-to-end browser, Firestore rules, concurrency and human-play verification remain pending.

## Browser smoke fixture (verified in isolated CI)

The player-history listener now keeps a separate sanitized DECISION cache. Only the fair view determines whether a decision has become public. This avoids dropping all historic bot decisions from the human hint while preserving its secret-decision invariant.

An optional Playwright project test exercises the actual player.html/player.js HINT entry point on a synthetic fixture. Requests are intercepted from repository files only; CDN imports are mapped to the memory store and auth shim, and all other origins are blocked. The fixture page is generated in the test and is not published in docs/. Art files can be absent; the test checks content and state, not artwork.

In an environment with Node and a working Playwright Chromium installation:
```sh
npm install --no-save playwright
npx playwright install chromium
node --test tests/offline/player-smoke.test.mjs
# or set CHROMIUM_PATH to an installed compatible browser executable
```

The local environment lacked a browser binary, so the isolated smoke ran on a GitHub-hosted CI runner. The first run exposed a real UI refresh defect: team SCOUT was missing until a game document changed when the player's snapshot loaded later. The player panel now refreshes after the viewer initially loads, changes Den or obtains personal SCOUT knowledge. The [second CI run](https://github.com/stayfuntaxcol/vossenjacht/actions/runs/52647740698) passed 25 unit tests, 6 runner/engine integration tests and 1 actual mobile-player Chromium DOM smoke test. Hidden-event/decision mutations leave the visible HINT unchanged; legal team SCOUT affects the advice; a pending event stays hidden until its reveal. The fixture blocks external requests and substitutes memory-only Firebase/auth, so this is not yet a live Firebase game or authenticated multiplayer test.

### Rules to confirm before production

- The existing Lead Fox Command Center renders current-round decisions from all player action logs before REVEAL. The fair advisor deliberately excludes these unless legally acquired through Scent Check. Confirm whether the Command Center is intentionally an exception to simultaneous secret decisions; if not, mask other players' choices until public reveal.
- Human SHIFT does not deduct loot, while legacy bot SHIFT returns its highest-value loot card. Confirm whether this difference is intentional.
- Sheepdog Charge text omits DASH as an exception, while the actual engine treats DASH as safe. Confirm the intended rule before changing the engine or card text.
- Confirm whether prior shared knowledge acquired in a former Den remains valid after a color switch and whether a publicly announced SHIFT transfers a known event to its new slot. Current fair approach conservatively accepts active Den and personal version-matched SCOUT records, dropping stale track knowledge. Fair testing uses this explicit policy provisionally.

No main merge or production rollout before agreement on rules and controlled actual UI verification.
