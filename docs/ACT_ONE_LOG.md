# Act I — HOLD THE BEAM: Change & Test Log

- **Branch:** `feature/act-one-playable`
- **Base commit (`main`):** `29d12bf2b7f7fd2eedd47d7ab5a2f8b54bf39c73` (`29d12bf`) — untouched
- **Round 1 commit:** `31f160f2594fa7746088ce97a47d7ab5a2f8b54bf39c73` (`31f160f`)
- **Scope:** Feature branch only. Not merged to `main`, no Vercel production deploy, no billing/account changes.

---

## Round 2 — Balance, Bluffing Lens, Return Mirror & Replay Pull

### What Changed (from `31f160f`)

1. **Habit-Based Predictor & Noisy/Bluffing Lens (`src/engine/escape.js`):**
   - `predictDoor` tracks favorite side, decayed frequency, order-1 Markov transitions, drift/alternation, **post-bolt reaction** (flee vs. stubborn retry), **cache-chase rate**, **lens-avoidance / lens-following rate**, and **decoy-to-real offset**.
   - Decoupled `lensDoor` from `predictedDoor` via `selectLensDoor`. Early halls are noisy (`~50%` honest); once the projector observes repeated lens-dodging it drops honesty (`-0.24`) and pushes locks onto non-lens doors. Across 500 runs (`3,000` halls), the lens bluffed **`52.9%`** of the time against a bolt-dodging bot.
2. **Real Decoy Costs & Re-Bolt Penalty (`src/engine/escape.js`):**
   - **No Flash refund** on bait (`2` starting Flashes, max `3` only via risky caches).
   - Repeated feints escalate `ignoreChance` (`0.08` → `0.34` → `0.56`).
   - Missed or ignored feints burn `-1 Flash` and `-1 Frame`, lock the decoy door, turn the lens dark, and keep a **hidden re-bolt** active on one of the two remaining doors (`stunned = false`).
3. **Tighter Risk & Gamble Caches (`src/engine/escape.js`):**
   - Default resources tightened to **`2` Fuses** (max `3`) and **`9` Frames**.
   - Walking into a bolted door now costs **`-1 Fuse` AND `-2 Frames`**, making `REEL BURNED` genuinely reachable.
   - Bonus `+FUSE`/`+FLASH` caches are placed strictly away from the safest (lowest-probability) door (`onSafest: 0`, `onBolt: 810`, `onSecond: 749` across 500 runs).
4. **Honest Post-Slam Copy & Spoiler-Free Debrief (`src/engine/escape.js`, `src/ui/escape.js`):**
   - Fixed the stale `"The bolt missed on X"` message when clearing a hall after taking a slam (now reports `Pushed through X after taking the slam on Y.`, `Slipped out ... while the bolt held your decoy`, or `Through ... after burning a decoy`).
   - Removed the `SEALED IN` line that spelled out watching the lens and feinting.
   - Added **`IT READ YOU AS...`** per-hall read debrief + dashed amber **Bluff** rings on the SVG Replay Map.
5. **Hall 06 Returning Choice + Real SHA-256 Sealed Forecast (`src/engine/escape.js`, `src/main.js`, `src/ui/escape.js`):**
   - Clearing **Hall 01 (`Lobby Gate`)** seals a real Web Crypto `SHA-256` commitment predicting whether the player repeats or breaks their Hall 01 door at **Hall 06 (`The Return`)**. HUD displays `● H6 SEALED` while active; Hall 06 echoes Lobby Gate with a `SAME DOORS AS LOBBY GATE · FORECAST SEALED` banner and `H1` ghost door marker.
   - Unsealing on the end card reveals `FORECAST HELD` / `FORECAST BROKEN`, an expandable **`Verify Hall 01 seal`** digest/salt proof, and branches the ending into **`ESCAPED · UNREAD`** vs. **`ESCAPED · ECHOED`**.
6. **Replay Pull (`src/engine/escape.js`, `src/storage.js`, `src/ui/escape.js`, `src/ui/views.js`, `css/styles.css`):**
   - Seeded middle-hall name rotation (`MIDDLE_HALL_POOL`).
   - **5 Run Modifiers:** `Standard Print`, `Short Reel` (`−1` frame, `+260` bonus), `Blind Lens` (hides low-confidence lens, `+1` frame), `Static Gate` (aggressive bluffs, `+1` flash), `Second Take` (`+1` fuse, `8`-frame reel, sharper start).
   - Run **Grade (`S/A/B/C`)** and persistent **Endings Discovered (`X/5`)** in `noesis.act1.v1` (cleared by *Erase Local Mind*).

### Automated Tests & Static Checks
- **`npm test`:** **`39/39` passed** (`8` suites, `0` failed), including 9 tests in `tests/escape.test.js` covering modifier/hall determinism, lens bluffs & dodger adaptation, habit/post-bolt learning, non-refunded decoy cost & re-bolt, `-1 Fuse / -2 Frames` bolt cost & post-slam copy, spoiler-free `SEALED IN`, Hall 06 SHA-256 forecast branching (`escaped_unread` vs. `escaped_echoed`), risky cache placement, and 500-run balance assertions.
- **`node --check`:** Passed on all `.js` files in `src/` and `tests/`.
- **CSS braces:** Balanced (`depth=0`, `min=0`, `141,082` bytes).

### 500-Run Monte Carlo Simulations (Round 1 → Round 2)

**All Modifiers (500 runs each, fresh seeds):**

| Strategy | Round 1 | Round 2 Win Rate | `escaped_unread` | `escaped_echoed` | `booth_cracked` | `sealed_in` | `reel_burned` | Avg Backfires |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `random` | `388/500 (77.6%)` | **`201/500 (40.2%)`** | 89 | 112 | 0 | 209 | **90** | 0.00 |
| `avoid-lens` | `500/500 (100.0%)` | **`214/500 (42.8%)`** | 116 | 98 | 0 | 186 | **100** | 0.00 |
| `follow-lens` | — | **`19/500 (3.8%)`** | 11 | 8 | 0 | 390 | **91** | 0.00 |
| `decoy-spam` | `500/500 (100.0%)` | **`88/500 (17.6%)`** | 41 | 40 | **7** | 120 | **292** | 0.88 |
| `always-center` | — | **`0/500 (0.0%)`** | 0 | 0 | 0 | 422 | **78** | 0.00 |

**`standard_print` Only (500 runs each):**

| Strategy | Win Rate | `escaped_unread` | `escaped_echoed` | `booth_cracked` | `sealed_in` | `reel_burned` |
| --- | --- | --- | --- | --- | --- | --- |
| `random` | **`174/500 (34.8%)`** | 71 | 103 | 0 | 276 | 50 |
| `avoid-lens` | **`243/500 (48.6%)`** | 104 | 139 | 0 | 213 | 44 |
| `follow-lens` | **`3/500 (0.6%)`** | 1 | 2 | 0 | 465 | 32 |
| `decoy-spam` | **`73/500 (14.6%)`** | 36 | 31 | 6 | 151 | 276 |
| `always-center` | **`0/500 (0.0%)`** | 0 | 0 | 0 | 483 | 17 |

No strategy approaches 100%; `avoid-lens` gains only `+2.6 pp` over random across modifiers because the projector counters lens dodging with bluffs; `decoy-spam` burns its reel `58.4%` of the time; `always-center` loses `100%`.

### Live Browser Playthroughs (`http://127.0.0.1:4173`, `0` console errors)

| Viewport | Run / Modifier | Seed | Outcome & Key Checks |
| --- | --- | --- | --- |
| Desktop `1280×712` | Loss (`REEL BURNED`, *Second Take*) | `REEL #982246` | `C`, Score `1065`, Hall `6/6`, Frames `0`. Verified `● H6 SEALED`, post-slam clear read `Pushed through Left after taking the slam on Center.` (no `"bolt missed"`), and Hall 06 `H1` echo banner. |
| Desktop `1280×712` | Win (`ESCAPED · ECHOED`, *Blind Lens*) | `REEL #397110` | `S`, Score `2040`, Hall `6/6`, Endings `2/5`, Frames `4`. `FORECAST HELD` verified with real SHA-256 hash (`9a57ed77…`) + salt; dashed amber Bluff rings on Halls 01/02/03/05; crisp `IT READ YOU AS...` debrief. |
| Desktop `1280×712` | Loss (`SEALED IN`, *Short Reel*) | `REEL #648527` | `C`, Score `335`, Hall `3/6`, Endings `3/5`, Frames `1`. `F` decoy burned (`Flash 2 → 1`, no refund, Right bolted + hidden lock kept). Spoiler-free note (`Stopped at Hall 03 (Reel Vault)...`). |
| Phone `375×812` | Taps + pointer swipes → Win (`ESCAPED · ECHOED`, *Standard Print*) | `REEL #467952` | `A`, Score `1635`, Hall `6/6`, Endings `3/5`, Frames `0`. Verified `↓` arm/disarm, `← LEFT`, `↑ CENTER` (`+1 Fuse` cache), `→ RIGHT`, button taps, zero horizontal overflow (`360px <= 375px`), crisp legend & reads list. |

*(Minor note: when a prior Room Zero save exists, the Prologue metadata row displays the saved archive summary + Act I Best rather than the fresh `2 Fuses · 9 Frames · 5 Endings` chip row.)*

### What Still Needs a Human Playtest

- **Bluff readability vs. frustration:** Does the ~50–53% bluff rate feel clever and readable from the `IT READ YOU AS...` debrief, or does it feel too coin-flippy on a player's first blind run?
- **`BOOTH CRACKED` attainability:** With no Flash refund and `ignoreChance` escalating (`8% / 34% / 56%`), is pulling off `3/3` backfires excitingly rare or too hard to chase outside *Static Gate*?
- **Grade thresholds & modifier feel:** Check whether `S` / `A` / `B` feels rewarding across all 5 modifiers (especially *Blind Lens* and *Second Take*).
- **Real mobile hardware & audio:** Test touch swipes, accidental diagonal swipes, safe-area insets, and synthesized foley mix on real iOS Safari / Android Chrome devices with Sound on.
- **Act II bridge:** Decide whether `ESCAPED · UNREAD` vs. `ESCAPED · ECHOED` and Hall 06's sealed forecast should carry straight into Room Zero / the main psychological archive.

---

## Round 1 Baseline Summary (`31f160f`)

- Built standalone 6-hall Act I projector escape (`src/engine/escape.js`, `src/ui/escape.js`, `tests/escape.test.js`, 6 foley cues, `noesis.act1.v1` storage, desktop + mobile layouts).
- Caught and fixed `SEALED IN` `undefined` hall name, mismatched `predictDoor` reason label, `pointerdown`/`pointerup` swipe coverage with click suppression, end-card desktop fit, lens crack layering, and mobile single-line Replay Map legend.
- Verified `37/37` tests and live playthroughs (`BOOTH CRACKED` `REEL #879793`, `SEALED IN` `REEL #143181`, mobile swipe `ESCAPED` `REEL #923723`).
