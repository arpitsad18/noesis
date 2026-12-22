# NOESIS

**An interactive behavioral-science and game-theory instrument that builds a verifiable, inspectable, and erasable model of how you decide — entirely inside your browser.**

**Live demo:** [https://noesis-one-delta.vercel.app/](https://noesis-one-delta.vercel.app/)

**Act I · Hold the Beam** sends you through six halls. A single red lens may bluff. A double image over the last bolt gives the bluff away. Step into the light or spend a flash and a frame to bait a suspected lock. The opening wager compares the doors you clear in halls 01 and 06. The projector guesses this by chance while its separate bolt predictor adapts to your moves.

**The archive** offers seven tactile games and a dossier of the model’s guesses. Every round pays one point. The dossier describes play in this game. Treat its character sketches as fiction.

---

## Room Zero — The Screening Room

Before Cycle I begins, you can optionally step into **Room Zero** — a skippable, warm-obsidian screening room (*loosely inspired by darkened lecture-room cinema*) staged around a clickable 35mm slide projector that seeds real Bayesian priors instead of starting from a blank slate:

- **Clickable 35mm Projector & Dust-Mote Beam:** Opens on a blank calibration slide inside a beaded silver-white pull-down screen. Slides advance with subtle aperture shutter blinks, analog carousel clicks, and a drifting tungsten projector beam.
- **Dark Exposure Plate:** Every slide pairs the question with a stark matte-obsidian optical plate. Raising the **Lamp Exposure** dial brightens buried geometric arcs, compass ticks, and faint margin notes — triggering a quiet fourth-wall observation if you look too closely.
- **5 Case Decks, 32 Unique Questions:** `midnight_witness`, `architect_bargain`, `the_alibi`, `velvet_mirror`, and `last_train` (6 questions per deck plus 2 wildcards). Each 6-question reel draws unseen items and rotates decks, delivering **30/30 unique questions with zero repeats** across 5 consecutive replays.
- **Timed Instinct Beats & Press-Probe Interrupts:** Every reel includes `7–9s` burn-through filament questions (`REFLEX` / `STEADY` / `GUARDED` / `FROZEN` tempo tags) and dramatic spotlight follow-ups letting you **Stand by it** or **Revise answer**.
- **Pull-to-Unveil Cold Read:** After Slide 06, pull the metallic screen ring upward to retract the screen and unveil your glowing parchment **Cold Read** dossier (`headline`, 3 trait-anchored profile lines, stamps, and `openingBet`) before stepping back out into warm cotton-paper daylight for Cycle I.
- **Separate Erasable Replay Memory:** Seen question IDs and deck rotation persist locally under `noesis.intake.v1` (independent from active session state `noesis.state.v1`) and are wiped cleanly when you choose **Erase Local Mind**.

---

## The Seven Instruments

| Instrument | Paradigm | What It Probes |
| --- | --- | --- |
| **Tactile Dilemma** | Prospect Theory & Framing | Loss aversion, risk tolerance, and preference reversals across linked **Mirror Pairs** (identical expected value, inverted gain/loss wording spaced 3–5 turns apart). |
| **Sealed Prediction** | Cryptographic Commitment & Reactance | Whether you stay predictable when a SHA-256 prediction is **Sealed**, when a bet is **Announced** and the sealed call is on whether you take it or flee it, or when a label that may be a **Bluff** sits on top of the guess locked in the hash. |
| **Entropy Duel** | Shannon's 1953 Mind-Reading Machine | A rapid 14-round binary (`L`/`R`) contest against a variable-order Markov ensemble, exposing alternation bias, streak avoidance, and L/R balance (marginal entropy) alongside actual tap hit rate. |
| **Trust Game** | Iterated Game Theory | A 5-round interaction (`Entrust ×3`, `Split`, `Take`) against an adaptive counterpart whose decision rule is disclosed after play. |
| **Ambiguity Vault** | Ellsberg Paradox | Known 50/50 probabilities vs. a veiled 100-marble vessel, with an optional pay-to-peek token (sampling 12 marbles) measuring epistemic curiosity against ambiguity aversion. |
| **Temporal Impulse** | Balloon Analogue Risk Task (BART) | A 4-round expanding ink aperture with stochastic burst thresholds, tracking stop composure and post-burst tilt. |
| **Meta-Intervention** | Fourth-Wall Checks | `ghost_replay` (your own hover trajectory), `inverted_ui` (swapped control placement), `self_audit`, and `free_will_challenge` referencing your real measured telemetry. |

---

## How the Intelligence Works

- **Bayesian Latent Vector (12 Traits):** Every tendency (`lossAversion`, `riskTolerance`, `trustBaseline`, `reciprocity`, `ambiguityAversion`, `cognitiveReflection`, `epistemicCuriosity`, `conformityBias`, `reactance`, `temporalPatience`, `consistencyDrive`, `patternBelief`) is tracked as a Gaussian posterior (`mean`, `variance`, `confidence`, `count`). High-weight conflicting evidence triggers innovation-gated variance inflation and logs an explicit contradiction instead of faking certainty.
- **Variable-Order Markov Ensemble:** Orders `0–3` with recency decay (`0.9`) plus explicit alternation and streak-avoidance detectors, scored prequentially before updating counts.
- **SHA-256 Commitment Scheme:** Uses Web Crypto (`crypto.subtle.digest`) over lexicographically sorted canonical JSON (`{ payload, salt }`) so you can compare a digest recorded before play with the disclosed wager. The local check cannot independently establish timing.
- **Active-Learning Director:** Schedules every 12-turn cycle across five acts (`prologue` → `observation` → `hypothesis` → `confrontation` → `monograph`), guaranteeing all 7 archetypes and spaced Mirror Pairs in Cycle I, then maximizing expected variance reduction in Cycle II (`adversarial` or `counterfactual` mode).
- **Self-Normalized Telemetry:** Response latency is normalized strictly against your own rolling 30-sample median and MAD (median absolute deviation) — never against rigid global millisecond thresholds.
- **Honest Calibration:** The model grades itself in public using accuracy, **Brier Score**, **Log-Loss**, reliability bins, and the descriptive hit-rate gap between silent and spoken bets. Targets and difficulty vary, so the gap cannot show why choices changed.

For the exact math and protocol diagrams, read [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). For peer-reviewed citations and limitations, read [docs/SCIENCE.md](./docs/SCIENCE.md).

---

## Privacy by Architecture

NOESIS has no backend, no database, no accounts, no cookies, no analytics, and no telemetry endpoints.

- **100% Client-Side:** Inference, hashing, telemetry normalization, audio synthesis, and Monograph generation execute locally in your browser.
- **Zero Network Tracking:** Only Google Fonts (`Cormorant Garamond`, `IBM Plex Sans`, `IBM Plex Mono`) are loaded externally by `index.html`; zero third-party scripts or trackers exist.
- **Inspectable Glass Box:** Open the Glass Box drawer at any point to examine all 12 posterior intervals, calibration bins, contradictions, evidence logs, and storage footprint.
- **Portable & Erasable:** Export your profile or Act IV Monograph as JSON, print the Monograph dossier directly via `@media print`, or erase all local state (`noesis.state.v1`, Room Zero memory `noesis.intake.v1`, Act I records `noesis.act1.v1` and active reel `noesis.reel.v1`) with two-step inline confirmation.
- **Opt-In Sensory Layer:** Procedural Web Audio starts muted by default, and animations respect `prefers-reduced-motion`.

---

## Quick Start

NOESIS has **zero runtime dependencies** and requires no build step.

### Requirements
- Node.js **22+** (for running the built-in test suite)
- Python 3 (or any static HTTP server) for local browser preview

### Run Locally
```bash
npm run dev
```
Then open `http://localhost:4173` in your browser. (ES modules and Web Crypto require serving over `http://localhost` rather than `file://`.)

### Run Tests
```bash
npm test
# or equivalently:
npm run check
```
This runs `node --test tests/*.test.js` across the headless Bayesian model, SHA-256 crypto commitments, Markov ensemble, MAD telemetry, and full multi-persona Cycle I + Cycle II simulations.

---

## Deploy to Vercel

NOESIS is live at [https://noesis-one-delta.vercel.app/](https://noesis-one-delta.vercel.app/), configured via the static [vercel.json](./vercel.json) (`framework: null`, `cleanUrls: true`, strict privacy/security headers including `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `X-Frame-Options: DENY`, and cache-control rules for HTML vs. CSS/ES modules).

To redeploy or launch your own fork:

1. Import your fork (or `arpitsad18/noesis`) into [Vercel](https://vercel.com/new) — no build command or environment variables required.
2. Or deploy directly from the CLI:
   ```bash
   npx vercel --prod
   ```

---

## Repository Layout

```text
noesis/
├── index.html               # Archival shell, required DOM anchors, Google Fonts only
├── css/
│   └── styles.css           # Living Archival Instrument design system + print dossier
├── src/
│   ├── main.js              # App wiring, state loop, adaptive root CSS signals
│   ├── storage.js           # Local persistence (noesis.state.v1 + noesis.intake.v1) + export
│   ├── audio.js             # Optional muted-by-default Web Audio harmonic + projector foley
│   ├── engine/              # Pure ES2022 headless core (zero DOM dependencies)
│   │   ├── crypto.js        # Deterministic canonical SHA-256 commitment & verification
│   │   ├── model.js         # 12-trait precision-weighted Bayesian belief model
│   │   ├── predictor.js     # Orders 0–3 Markov ensemble, entropy, Brier/log-loss stats
│   │   ├── telemetry.js     # Rolling median + MAD latency & hesitation tracker
│   │   ├── interrogation.js # Room Zero 5-deck, 32-question interview & Cold Read scorer
│   │   ├── encounters.js    # Procedural generators for all 7 instrument archetypes
│   │   ├── director.js      # Active-learning scheduler & Monograph synthesizer
│   │   └── session.js       # Cycle orchestration, reveal proofs, Glass Box snapshot
│   └── ui/
│       ├── canvas.js        # DPR-scaled Lissajous compass & projector beam canvas
│       ├── interrogation.js # Screening Room 35mm projector UI, exposure dial, Cold Read
│       ├── views.js         # Prologue, 7 interactive instruments, reveal transitions
│       ├── glassbox.js      # Accessible local model inspector drawer
│       └── monograph.js     # Act IV dossier, receipts, SVG posterior chart, print view
├── tests/                   # Node 22 built-in test suites (zero dependencies)
│   ├── model.test.js
│   ├── predictor.test.js
│   ├── telemetry.test.js
│   ├── interrogation.test.js
│   └── session.test.js
├── docs/
│   ├── ARCHITECTURE.md      # Technical architecture, math, Mermaid diagrams
│   └── SCIENCE.md           # Behavioral science literature & ethical boundaries
├── package.json             # Zero-dependency ES module scripts
├── jsconfig.json            # ES2022 editor config
├── vercel.json              # Static deployment, security & cache headers
└── LICENSE                  # MIT License (2026)
```

---

## Documentation

- [Architecture (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [Scientific Foundations (`docs/SCIENCE.md`)](./docs/SCIENCE.md)

## License

[MIT](./LICENSE) © 2026 arpitsad18
