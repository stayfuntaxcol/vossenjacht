# DISC personalities v1 (experimental opt-in)

Enable a new lobby with `?disc=1` on this branch. Existing games and non-opt-in lobbies retain the incumbent behavior; the human Advisor's two recommendations are unchanged. The new policy is activated only by `advisorDiscVersion: "disc-personalities-v1"` and uses the public current Den (red D, yellow I, green S, blue C) exactly as before. No new information, schema changes, card quotas, forced plays, peeking, or production merge. Colour changes still change the DISC weighting; separating a lasting character from Den assignment would be a different experiment.

## Design
- D emphasizes rival pressure and efficient direct points, including Alpha Call and Mask Swap when positive legal gain exists.
- I values opportunities and action combinations (especially Pack Tinker and supported predictions), with a moderate risk bias and stronger FORAGE valuation.
- S emphasizes real same-Den teammates, useful shared SCOUT and protection, without sacrificing legal self-preservation.
- C discounts speculative scouting when it cannot change the next choice and values Scent Check and evidence-backed Nose for Trouble. No forced card plays and negative tactical gains cannot become positive just because of a personality.

## Evidence: current playable v5 OPS2 and v7 development are distinct baselines
The shared profile module was first calibrated against exact v5 OPS2 runner and engine in an isolated offline copy. A first candidate differentiated profiles but raised all-seat capture 16.0% → 21.75%, so it was rejected for publication; increased risk weights were calibrated separately. The final candidate was frozen before fresh validation, no live game writes. Four-player matched simulations use identical initial decks, hands, Lead, seat and colours; controlled focal DISC independent of real colour; 3 other current-style bots unchanged. 200 independent worlds/200 matched comparisons per profile (1,600 simulations); 50 per initial seat and Den. All completed. Same baseline D=I and S=C by design in this sample; new D vs I traces differ in 153/200, S vs C in 135/200. Focal score/win/capture:

| Profile | old score | new score | paired delta (95% interval) | win share old→new | capture old→new |
|---|---:|---:|---|---|---|
| D | 6.265 | 7.375 | +1.110 (+0.495,+1.725) | 31.75%→38.75% | 36.5%→27.5% |
| I | 6.265 | 6.405 | +0.140 (-0.526,+0.806) | 31.75%→23.92% | 36.5%→31.0% |
| S | 6.255 | 6.850 | +0.595 (+0.130,+1.060) | 13.08%→15.88% | 7.5%→10.0% |
| C | 6.255 | 6.550 | +0.295 (-0.017,+0.607) | 13.08%→11.83% | 7.5%→6.5% |

All-seat v5 candidate balance, separate 100 matched worlds/200 games: mean score 6.595→7.0075; winner 10.92→11.31; capture 20.25%→19.0%; mean rounds 5.94→6.10; cards per RAID 7.70→7.87; 0 stalls. These are outcomes inside the offline harness, not a guarantee of higher human scores or equal character winning rates. I's reduced win share is unresolved. C's extra score uncertain. This justifies isolated playtesting, not production release.

This GitHub branch is based on v7 rotation-validation, not the publicly hosted v5 OPS2 source. A separate 100-pair all-seat compatibility run used the actual draft engine with frozen real aggregate revision 2 (309 observations, matching profile hash and 4-seat exit-aware policy) from seed 31001. Baseline→candidate mean score 6.1625→6.2025 (+0.040, 95% interval −0.311 to +0.391); winning score 10.71→10.52; capture 20.75%→20.25%; no stalls. Thus no established v7 score gain, and no regression of extra known information. Unit tests cover opt-in, per-profile soft features and 216 hidden-info counterfactuals. `tests/offline/disc-balance.mjs` regenerates the compatibility run with `VOSSENJACHT_PROFILE` set to the validated profile JSON. Compare on fresh seeds only. Reserve v5 DISC baseline seed range 25001–25229, all calibration 26001+, rejected candidate holdout 27001+/28001+, final holdout 29001+/30001+, v7 compatibility 31001–31100. Do not mix v5 and v7 results or claim causality from earlier completed-RAID correlations.
