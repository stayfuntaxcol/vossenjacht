# Matched score comparisons: corrected Lead Fox ring and frozen forecast

The host and offline benchmark now import the same original-seat rotation helper. The previous Lead's canonical ID (including an Alpha Call transfer) anchors the next round even if the previous Lead or another player left. ACTIONS order is recomputed from the current roster and canonical Lead after MOVE.

The earlier score experiments used an empty learning profile and shortened-roster index rotation. Do not treat those reports as evidence for the corrected engine or the centrally trained model. The new comparison scripts require an explicit JSON profile containing only the validated aggregate `{revision, model}` (e.g. the central profile from PR #15, not a raw RAID export). They record a profile SHA-256, revision and observation count. The outcome gate rejects missing profiles, mismatched model fingerprints and old rotation. Raw logs remain private.

Example commands (Node 24; provide a read-only aggregate JSON outside the repo):

```sh
export VOSSENJACHT_PROFILE=/path/to/validated-aggregate.json
node --import ./tests/support/offline-loader.mjs tests/offline/outcome-experiment.mjs 150 15001 4 exit-aware > calibration-r2.json
node --import ./tests/support/offline-loader.mjs tests/offline/outcome-experiment.mjs 200 16001 4 exit-aware > holdout-r2.json
node --import ./tests/support/offline-loader.mjs tests/offline/outcome-balance.mjs 100 17001 4 > balance-r2.json
node tests/offline/outcome-gate.mjs calibration-r2.json holdout-r2.json
```

These seed ranges are reserved for this revalidation; never reuse them as independent holdouts for a future candidate. A focal score improvement is not a winner-score improvement; inspect all-seat balance separately. No Firebase access, production deployment, or human-performance claim.
