# Browser-only fair Advisor playtest

This is a **separate** test harness assembled from the real Vossenjacht host/player files, runner and engine at the branch's commit. One human player and three fair bots; both panels inside one browser tab share serialized in-memory Firestore-like state. No production Firebase SDK, credentials, data or network requests. There is deliberately no publishing workflow for the existing GitHub Pages site.

```sh
python -m pip install Pillow
python tests/preview/build.py /tmp/vossenjacht-preview
python -m http.server 4173 --bind 127.0.0.1 --directory /tmp/vossenjacht-preview
```

Open http://127.0.0.1:4173/ and click Start RAID. Switch the screen size when needed, use the actual MOVE/ACTIONS/DECISION controls and click New round after REVEAL. At END, download the synthetic RAID JSON log before closing/reloading the tab. The log export is intentionally disabled before END to avoid leaking hidden events via the export. State is browser-local and ephemeral. A private separate preview may use precisely this build output.

The adapter serializes all local writes/transactions and notifies listeners on changed document/query snapshots. It is not a Firebase security or concurrent multi-device emulator. Use a real isolated Firebase Emulator Suite project for later multi-device/auth/rules validation. All artwork is the existing repository's artwork converted to smaller WebP copies only for the test. No raw historical game exports are included.

Manual verification in the isolated browser: real host starts one test human plus 3 bots; all four MOVE; human HINT returns fair-heuristic-v4; player PASS and LURK, bot turn changes, automatic phase transitions, Decision Wall and public REVEAL, next round becomes enabled. This does not claim that a complete human RAID has already been played.

Run `node --test tests/preview/browser-playtest.test.mjs` with playwright installed and a generated preview directory in PREVIEW_DIR.
