# Act I — HOLD THE BEAM: Change & Test Log

- **Branch:** `feature/act-one-playable`
- **Base commit (`main`):** `29d12bf2b7f7fd2eedd47d7ab5a2f8b54bf39c73` (`29d12bf`)
- **Scope:** Standalone playable Act I added on a separate branch; `main` and Vercel production untouched (not merged, not deployed).

## What Changed

- **`src/engine/escape.js`** (new, pure ES2022 zero-DOM state machine)
  - 6 receding corridor halls (`Lobby Gate` → `Coat Check` → `Ticket Booth` → `Projection Well` → `Reel Vault` → `Street Exit`), 3 doors per hall (`L`, `C`, `R`).
  - Deterministic seeded PRNG (`createSeededRng`) and online predictor (`predictDoor`) combining opening Center lean, decayed lane frequency, order-1 Markov transitions, drift/alternation tracking, pickup lure weight, and feint adaptation. Predictions commit before the player acts and never change retroactively.
  - Resources & win/loss rules: `3` Fuses, `12` Film Frames, `2` Shutter Flash (`FEINT`) charges (max `3`), `0/3` Booth Breaker target.
    - **Win — `ESCAPED`:** Clear all 6 halls before Fuses or Frames hit `0`.
    - **Win — `BOOTH CRACKED`:** Bait the building into bolting a decoy `3` times (refunds Flash, cracks breaker).
    - **Lose — `SEALED IN`:** Blow all `3` Fuses against bolted doors.
    - **Lose — `REEL BURNED`:** Run out of `12` Film Frames before escaping.
  - Risk/reward `+FUSE` / `+FLASH` caches starting in Hall 02 (increasing lock lure weight on the cached door).
  - `resolveSwipeDirection(dx, dy, threshold)` mapping Left/Up/Right/Down gestures to `L`/`C`/`R`/`FEINT`.
- **`src/ui/escape.js`** (new)
  - Projected 3-door corridor stage inside the existing 35mm pull-down screen frame with live `FUSES` / `FRAMES` / `FLASH` / `BREAKER` HUD, subtle red `LENS` reticle tell, steel bolt slam animations, strobe flashes, shattered lens crack overlay (layered behind end-card text), history strip (`1..6`), and SVG Replay Map showing your route vs. every locked bolt and baited decoy.
  - Unified controls: click/tap doors, keyboard (`←`/`↑`/`→`, `A`/`W`/`D`, `1`/`2`/`3`, `F`/`↓`/`S` feint, `R` replay), and `pointerdown`/`pointerup` swipe detection (Left/Up/Right doors, Down feint toggle) with click suppression so drags never double-fire.
- **`src/audio.js`** — Added 6 synthesized mechanical foley cues: `playBoltSlam`, `playDoorClear`, `playFeintArm`, `playBaited`, `playBreakerCrack`, `playEscapeWin` (muted by default until toggled).
- **`src/storage.js`** — Added local-only Act I stats (`noesis.act1.v1`: `loadActOneStats`, `recordActOneResult`, `clearActOneStats`), wiped cleanly by Glass Box *Erase Local Mind*.
- **`src/ui/canvas.js`** — Shared the dark sepia-tungsten 35mm projector beam, dust motes, flicker, and shutter blink mode with `act === 'escape'`.
- **`src/ui/views.js` & `src/main.js`** — Made `Play Act I` the primary hero CTA on Prologue (keeping `Room Zero Slides`, `Resume Archive`, and `Open Full Archive` accessible) and wired `startEscapeAct`, audio/canvas beats, best-score persistence, and reset handling.
- **`css/styles.css`** — Added `html[data-act="escape"]` and `.esc-*` styles tuned to fit both gameplay and end screens inside `1280×712` desktop with zero scrollbar and `375×812` mobile with zero horizontal overflow.
- **`tests/escape.test.js`** (new) — 7 unit/route tests covering deterministic seeding, `ESCAPED`, `BOOTH CRACKED` (flash refunds), `SEALED IN` (including repeat-bolt rejection and hall-name copy regression), `REEL BURNED`, missed-feint penalty/reveal, swipe mapping, and non-retroactive prediction integrity.

## Bugs Found & Fixed During Live Playthrough

1. **`SEALED IN` copy bug:** `game.hallName` was undefined, displaying `Stopped at Hall 03 (undefined).` — fixed to resolve `game.currentHall?.name || HALL_NAMES[game.hallIndex]`.
2. **Predictor reason mismatch:** `predictDoor` returned the first generic heuristic instead of the winning door's own dominant signal — switched to per-door `doorReasons` tracking (confirmed in live run: Hall 02 cache door reported `Cache Lure`).
3. **Swipe event coverage:** Replaced `touchstart`/`touchend` with unified `pointerdown`/`pointerup`/`pointercancel` plus `suppressNextClick` so touch, stylus, trackpad, and mouse drags all trigger reliably without double-firing clicks.
4. **End-screen layout & layering:** Compacted desktop end card/SVG to eliminate the `1280×712` scrollbar, dropped `.esc-lens-cracks` behind `.esc-end-card` (`z-index: 1`, `opacity: 0.34`), shortened mobile footer links (`Room Zero · Full Archive`), and kept the mobile Replay Map legend single-line (`white-space: nowrap`).

## How It Was Tested

### Automated (`npm test` + static checks)
- **`npm test`:** `37/37` passed (`8` suites, `0` failed), including `7/7` in `tests/escape.test.js` and all `30` existing tests.
- **`node --check`:** Passed across all `.js` files in `src/` and `tests/`.
- **CSS brace check:** Balanced (`depth=0`, `min=0`, `135,485` bytes).

### Live Browser Playthroughs (`http://127.0.0.1:4173`, `0` console errors)

| Viewport | Route / Check | Seed | Result |
| --- | --- | --- | --- |
| Desktop `1280×712` | Prologue → Hall 01 fit | `REEL #297026` | Primary `Play Act I` CTA; full HUD, 3 doors, `FEINT DECOY`, trail & footer fit with no scrollbar |
| Desktop `1280×712` | Winning route (`BOOTH CRACKED`, 3× `F` + click on `LENS` door) | `REEL #879793` | `SCORE 2185`, `BACKFIRES 3/3`, `FUSES 3/3`, `FRAMES 7`, zero scrollbar, cracks behind text |
| Desktop `1280×712` | Losing route (`SEALED IN`, hit `LENS` door 3×) | `REEL #143181` | `SCORE 370`, `FUSES 0/3`, `FRAMES 7`, note reads `Stopped at Hall 03 (Ticket Booth).`, zero scrollbar |
| Phone `375×812` | Taps & pointer swipes (`↓` arm/disarm, `↓`+`↑` bait `Center`, `←` `Left`, `→` `Right`) + winning route (`ESCAPED`) | `REEL #923723` | `SCORE 2210`, `HALL 6/6`, `BACKFIRES 1/3`, `FUSES 3/3`, `FRAMES 5`, single-line legend, zero horizontal overflow, zero double-clicks |

*(Initial pass also completed desktop `BOOTH CRACKED` on `REEL #297026` score `2260`, desktop `SEALED IN` on `REEL #237800`, and mobile tap-only `ESCAPED` on `REEL #890584` score `2035`.)*

## What Still Needs a Human Playtest

- **Difficulty & tell subtlety:** Is the red `LENS` reticle *too* generous on Halls 02–06? Humans should test whether hiding or weakening the reticle (making players deduce the bolt from the trail strip alone, or flickering it only on high confidence) feels smarter and tenser.
- **Fun & "one more run" loop:** Does baiting `3/3` backfires feel thrilling or too easy to repeat once learned? Tuning `feint` adaptation strength, cache placement, or adding a real countdown timer pressure per hall could raise stakes.
- **Audio feel:** All 6 synthesized foley cues were checked for syntax and graceful fallback; a human with Sound enabled needs to judge volume balance, pitch, and punchiness on speakers/headphones.
- **Physical phone touch feel:** Pointer swipes were tested inside an emulated `375×812` browser viewport, not on real iOS Safari / Android Chrome hardware (check scroll lock, rubber-banding, safe-area insets, and accidental diagonal swipes).
- **Bridge to the rest of NOESIS:** Decide whether future acts should feed Act I's real play patterns (greed for caches, feint habits, reaction tempo) directly into Room Zero / the Bayesian archive, or keep Act I strictly arcade-first.
