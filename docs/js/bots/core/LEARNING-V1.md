# Advisor Learning Engine v1 (experimental)

Run the development build with `?advisor=learn` from the start page (or board's New Raid button). The existing `advisor=fair` mode and ordinary live game remain unchanged. The lobby stores the host browser's normalized anonymous model in `advisorLearningModel`; the same frozen profile feeds human hints and fair bots throughout that RAID. The next RAID receives a new snapshot.

After a completed learning-enabled RAID the authenticated host reads existing DECISION actions and the roster once, then stores only counts locally on that browser. Starting the next RAID awaits the same idempotent update. There is no additional Firebase write per action and no raw data in the shared model. Local storage contains processed RAID IDs for deduplication; those never enter the game document. Another browser starts its own model. No global learner or cross-device sync is claimed. If storage is unavailable or log reads fail, the game still works; a completed RAID can be retried on revisiting its host page. Do not mix incomplete or incompatible logs into training.

The model counts LURK, BURROW/HIDE and DASH by the bot's DISC profile at the time of decision, the count of previously revealed Rooster Crows, and early/middle/late round. Human decisions use a separate H category because the v5 logs do not reveal historical human Den consistently. Unknown bot profiles use B. Duplicate conflicting decisions are excluded. Only actual decisions in completed, revealed rounds enter training; unknown event order, personal hands, loot, names, IDs, hidden choices and outcomes do not enter the aggregate model. Legitimate Lead Fox/Scent Check observations remain authoritative. Relative frequency is shrunk toward the original in-game prior (24 pseudo-observations); small samples do not overwrite the baseline. This is the first learned opponent model, not reinforcement learning and not a guarantee of higher scores.

V6 defensive and aggressive objectives differ in risk aversion, information value, future loot and tactical pressure. Same best option is allowed when a legal move dominates; the hint explains the common optimum and shows the alternative risk. The experiment is opt-in. Safety checks and game-rule legality remain unchanged.

## Validation

- `node --test tests/fair-learning.test.mjs`: training scope, deduplication, persistence, cold start, malformed model rejection, hidden-state invariance, legal observation override and style divergence.
- `node tests/offline/learning-evaluate.mjs --train <completed-raid.json> [...] --holdout <later-raid.json> [...]` compares chronological baseline vs learned DASH prediction (Brier and log loss, lower is better). Training and holdout sets must be disjoint across whole RAIDs; raw files stay private. It uses public round/profile history, not unavailable individual SCOUT or Lead Fox observations; it isn't a replay of every actual Advisor hint.
- Exploratory benchmark: seven offline UI test RAIDs, 129 decisions for training. Three different synthetic RAIDs (49 decisions) baseline Brier 0.1240 versus 0.1092; three human-vs-BOTS v5 RAIDs (57 decisions) 0.1014 versus 0.0869. The holdout is small and correlated; validate further before promotion. No private RAID logs are committed.
- Matched grid of 77 lawful decision settings (rounds 2–8, own loot 0–10): distinct defensive/aggressive top choices rose from 22 to 42, without explicitly forcing a different action. This grid measures differentiation, not enjoyment nor expected score.

## Next stages
1. Keep richer legal pre-decision features with the existing action record: HINT used/ignored, public context, model version, own known information, and resolved outcome. Do not add a per-click write.
2. Train/calibrate success and rival behavior from completed RAIDs; keep post-reveal labels separate from pre-decision features. Holdout entire RAIDs, compare challenger and incumbent, permit rollback.
3. Learn action utility and sequencing over MOVE/ACTIONS/DECISION, including conditional long-horizon SCOUT/SHIFT, projected escape and placement. Do not auto-modify rules or ship a model that fails validation.
