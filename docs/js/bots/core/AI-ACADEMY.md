# AI Academy — phase 1 (experimental, 1 Jan 2027)

The goal is to develop an independently improving **fair** Advisor and BOTS, without inflating loot or changing rules, and eventually improve mean winner score by a full point. No production promotion in this draft.

## Real game
New experimental lobbies opt in with `?academy=1`; host-created successor lobbies retain the opt-in. Combine with `?disc=1&advisor=learn-global` on the draft branch to retain DISC and validated central behavior predictions. Default lobbies are unchanged. The frozen allow-listed player view is the sole source. DECISION evaluates 96 deterministic hypothetical complete futures per legal action (LURK, HIDE if available, DASH); both human hint styles share the same ephemeral samples. Estimate end points, immediate/overall capture risk and approximate win share. The current bot policy softly blends the hypothetical utility and incumbent heuristic; actual player/host transaction still validates the action. Human players decide themselves. Legal Lead Fox commitments and own Scent/SCOUT knowledge can change estimates. Unrevealed actual event order, rival loot/hands/uncommitted choices never enter the rollout. Zero extra database reads or writes for simulation; existing audit records may include compact estimates and version only. No persistent simulated moves, no new API, no LLM per decision. Work on later phases remains open.

The public 12-card composition and starting constraints (fixed Patrol, first-half Charge, second-half alternative, late lead alternative, three Crows) condition the sampling. After a track mutation, use the legal remaining composition without imposing invalid startup order. An inconsistent deck fails closed to the incumbent. Future MOVEs and decisions are **approximate rollout policies**, not full engine replay: future simulated SCOUT trades a draw, own known position is usable, rivals' loot and future choices are hypothetical. Future complex Action Card combinations, opponent private intelligence, future shifts and full correlated loot composition are not modeled yet. The offline *league* uses real engine/bot-runner and an isolated memory Firestore adapter; all matched games follow actual game rules. Bounded samples and local RNG do not change game randomness. No guarantee that expected score equals real result or win rate; device latency not yet verified.

## League
Ten fixed soft policy challengers (balanced, explorer, cautious, hybrid, competitive, bold, rivalry, late, informed, selective); calibration selects one based on score and all-seat winner quality, separate seeds for independent focal and all-seat validation. Champion remains the incumbent unless **all** gates pass. `tests/offline/academy-cycle.mjs` reserves unique seeds in private state, rotates challengers, records compact aggregate scores and gate results, compares directly to current synthetic champion, and never deploys. A qualifying promotion is private/offline only. Future objective: expand from policy selection to trained MOVE and multi-card action combination proposals.

Run from repository root with Node 24 (or compatible loader-supporting Node):
```sh
VOSSENJACHT_PROFILE=/private/validated-aggregate.json node --import ./tests/support/offline-loader.mjs tests/offline/academy-league.mjs 300 36001 focal selective
VOSSENJACHT_PROFILE=/private/validated-aggregate.json node --import ./tests/support/offline-loader.mjs tests/offline/academy-cycle.mjs /private/academy-state
node --import ./tests/support/offline-loader.mjs --test tests/*.test.mjs
```
The first command reproduces an **already-used** holdout, never an independent validation. The daily cycle uses reserved disjoint seeds from 40001 upward (1000 per run). No private data in GitHub; profile is validated anonymous aggregate only.

## Initial tests (frozen real forecasting profile 2, 309 observations)
Exact draft PR19 baseline includes DISC and the 4-seat exit-aware policy across arms. All paired runs use same initial world, rotating focal seat; seed ranges reserved below. Results are synthetic, NOT human scores. Leakage tests perturb 96 unseen game states and compare both full human hints and full bot options. Initial test suite: 31 pass. 6200 complete offline RAIDs (repeated seeds in paired arms and challenger calibration; not 6200 distinct starting worlds), no gameplay stalls. The two early v5 harness attempts were abandoned before a full result and fixed.

| Study | Matched pairs | Baseline → candidate | Capture / game quality |
|---|---:|---|---|
| Cautious focal independent 33001–33300 | 300 | 6.327 → 7.123 points, +0.797 [0.377, 1.217]; win share 23.1% → 24.2% | 17.3% → 4.0% focal capture |
| Cautious all-seat 34001–34200 | 200 | mean player 6.398 → 6.684 | mean winner 10.505 → 9.520; **rejected** |
| Selective focal independent 36001–36300 | 300 | 6.147 → 6.537, +0.390 [0.098, 0.682]; win share 22.8% → 25.3% | 18.0% → 17.3%; upper95 capture delta +2.1pp, exceeds +2pp gate |
| Selective all-seat 37001–37200 | 200 | mean player 6.475 → 6.798 | mean winner 10.400 → 10.515; capture 15.9% → 14.4% |
| Actual D1 v5 OPS2 compatibility focal 39501–39700 | 200 | 7.410 → 7.250, -0.160 [-0.477, 0.157] | no proven gain |
| Actual D1 v5 OPS2 compatibility all-seat 39701–39900 | 200 | mean 6.938 → 7.129 | winner 10.560 → 10.625; uncertain |

**No champion promotion.** Cautious protects loot but dilutes the Sack among many escapees, so the winner loses nearly a point. Selective looks promising in the newer code but narrowly misses capture non-regression and does not transfer clearly to the current playable D1 core. Therefore leave both published games unchanged. Keep learning in the league; do not lower gate after seeing data. The target of +1 average winning point has not been achieved.

Other reserved calibration seeds: 32001–32100 initial; 32101–32200 four variants; 35001–35100/35101–35200 competitive; 35201–35300/35301–35400 selective; failed v5 smoke seed 38001/39001 (not scored). No reuse as fresh holdout. Forecast SHA256 06b6a9be01f10052c55f0861e229eb24513b905889807d232891fdf336af7f14.
