# Architecture

NOESIS is structured around a strict separation between a **pure, zero-dependency headless engine** (`src/engine/`) and a **thin archival browser shell** (`index.html`, `css/styles.css`, `src/storage.js`, `src/audio.js`, `src/ui/`, `src/main.js`).

Every module inside `src/engine/` uses plain ES2022 and Web standard APIs (`globalThis.crypto.subtle`, `TextEncoder`, `Math`) with zero DOM references. The exact same engine executes identically in modern browsers and under Node 22's built-in test runner (`node --test`).

---

## 1. System Overview

```mermaid
flowchart TD
  UI["Browser Shell (src/main.js, src/ui/*)"] -->|"responsePayload + telemetrySample"| Session["Session Orchestrator (src/engine/session.js)"]
  Session --> Interrogation["Room Zero Engine (src/engine/interrogation.js)"]
  Session --> Director["Active-Learning Director (src/engine/director.js)"]
  Director --> Encounters["Encounter Generators (src/engine/encounters.js)"]
  Session --> Crypto["SHA-256 Commitment (src/engine/crypto.js)"]
  Session --> Predictor["Markov & Choice Predictor (src/engine/predictor.js)"]
  Session --> Telemetry["MAD Telemetry Tracker (src/engine/telemetry.js)"]
  Session --> Model["Bayesian Trait Model (src/engine/model.js)"]
  Session -->|"Glass Box & Visual Signals"| UI
  UI -->|"noesis.state.v1 + noesis.intake.v1"| Storage["Local Storage (src/storage.js)"]
  UI -->|"Optional Procedural Synth"| Audio["Web Audio Engine (src/audio.js)"]
  UI -->|"Living Geometry & Projector Beam"| Canvas["Ambient Canvas (src/ui/canvas.js)"]
```

### Module Boundaries

| Layer | Files | Responsibility |
| --- | --- | --- |
| **Headless Engine** | `src/engine/crypto.js`, `model.js`, `predictor.js`, `telemetry.js`, `interrogation.js`, `encounters.js`, `director.js`, `session.js` | Cryptographic commitments, Bayesian belief state, sequence & choice forecasting, self-normalized telemetry, Room Zero 5-deck opening interview, 7 instrument generators, active-learning scheduling, Monograph synthesis |
| **Persistence & Audio** | `src/storage.js`, `src/audio.js` | `localStorage` persistence under `noesis.state.v1` and replay memory `noesis.intake.v1` (with in-memory fallback and JSON export); opt-in muted-by-default Web Audio harmonic + 35mm projector foley synthesizer |
| **Presentation** | `index.html`, `css/styles.css`, `src/main.js`, `src/ui/canvas.js`, `src/ui/interrogation.js`, `src/ui/views.js`, `src/ui/glassbox.js`, `src/ui/monograph.js` | Archival cotton-paper design system + Room Zero warm-obsidian Screening Room theme, DPR-scaled ambient Lissajous / volumetric projector beam canvas, clickable 35mm slide projector UI, tactile instrument views, Glass Box inspector drawer, Act IV Monograph dossier |
| **Verification** | `tests/model.test.js`, `tests/predictor.test.js`, `tests/telemetry.test.js`, `tests/interrogation.test.js`, `tests/session.test.js` | Node 22 built-in `node:test` + `node:assert/strict` unit, replay-uniqueness, and multi-persona headless simulation suites |

---

## 2. The 12 Latent Traits (`src/engine/model.js`)

NOESIS maintains a vector of 12 behavioral tendencies represented as Gaussian posteriors bounded to `[0, 1]`:

| Trait Key | Label | Low Pole | High Pole | Primary Literature |
| --- | --- | --- | --- | --- |
| `lossAversion` | Loss Aversion | Symmetric Evaluator | Loss-Sensitive | Kahneman & Tversky (1979) |
| `riskTolerance` | Risk Tolerance | Certainty-Anchored | Variance-Seeking | Holt & Laury (2002) |
| `trustBaseline` | Trust Baseline | Guarded Prior | Generous Prior | Berg, Dickhaut & McCabe (1995) |
| `reciprocity` | Reciprocity | Unconditional | Contingent Mirror | Axelrod (1984); Fehr & Gächter (2000) |
| `ambiguityAversion` | Ambiguity Aversion | Opacity-Tolerant | Known-Odds Seeking | Ellsberg (1961) |
| `cognitiveReflection` | Cognitive Reflection | Intuitive-Fast | Deliberative | Frederick (2005) |
| `epistemicCuriosity` | Epistemic Curiosity | Information-Sparing | Signal-Hungry | Loewenstein (1994) |
| `conformityBias` | Conformity Bias | Contrarian | Consensus-Aligned | Asch (1951); Cialdini & Goldstein (2004) |
| `reactance` | Reactance | Prediction-Indifferent | Defiance-Prone | Brehm (1966) |
| `temporalPatience` | Temporal Patience | Impulse-Tilted | Controlled Timing | Ainslie (1975); Laibson (1997) |
| `consistencyDrive` | Consistency Drive | Context-Fluid | Frame-Invariant | Festinger (1957); Cialdini (1984) |
| `patternBelief` | Pattern Belief | Entropy-Aware | Order-Imposing | Shannon (1953); Tversky & Kahneman (1971) |

### Precision-Weighted Bayesian Update & Contradiction Detection

Each trait starts at a neutral prior (`PRIOR_MEAN = 0.5`, `PRIOR_VARIANCE = 0.08`) clamped within `[MIN_VARIANCE = 0.004, MAX_VARIANCE = 0.14]`. Confidence maps linearly from variance reduction:

$$\text{confidence} = \text{clamp}_{[0,1]}\!\left(1 - \frac{\min(\sigma^2,\, \sigma_0^2)}{\sigma_0^2}\right)$$

Given an observation `obs ∈ [0, 1]` with precision weight `w ∈ [0.05, 4.0]` and base observation variance `BASE_OBS_VARIANCE = 0.12`:

1. Prior precision: $\tau_{\text{prior}} = 1 / \sigma_{\text{prior}}^2$
2. Observation variance & precision: $\sigma_{\text{obs}}^2 = 0.12 / w$, $\tau_{\text{obs}} = 1 / \sigma_{\text{obs}}^2$
3. Posterior update:
   $$\mu_{\text{post}} = \text{clamp}_{[0,1]}\!\left(\frac{\tau_{\text{prior}}\mu_{\text{prior}} + \tau_{\text{obs}}\cdot \text{obs}}{\tau_{\text{prior}} + \tau_{\text{obs}}}\right), \qquad \sigma_{\text{post}}^2 = \frac{1}{\tau_{\text{prior}} + \tau_{\text{obs}}}$$
4. **Innovation-Gated Variance Inflation:** To prevent false certainty when a player genuinely flips strategy, NOESIS computes the predictive z-score $z = |\text{obs} - \mu_{\text{prior}}| / \sqrt{\sigma_{\text{prior}}^2 + \sigma_{\text{obs}}^2}$. When `count >= 1`, `w >= 0.7`, `|obs - μ| >= 0.28`, and `z >= 1.15`, the posterior variance is inflated by `1 + min(0.65, (z - 1.0) * 0.45)` and a structured contradiction record is logged automatically via `recordContradiction()`.

Every model state supports lossless round-tripping through `serializeModel()` and `deserializeModel()`.

---

## 3. Variable-Order Markov Predictor & Calibration (`src/engine/predictor.js`)

For binary/symbolic sequence duels (inspired by Shannon's 1953 Mind-Reading Machine), NOESIS maintains an online ensemble of **six competing sub-predictors**:

- **Orders 0, 1, 2, 3:** Context-keyed transition tables (`history.slice(-order).join('|')`) with Laplace-like Dirichlet smoothing (`alpha = 0.35`) and exponential recency decay (`decay = 0.9`).
- **Alternation Detector:** Global switch vs. stay propensity conditioned on the previous move.
- **Streak-Avoidance Detector:** Run-length conditioned switch vs. stay counts (`1`, `2`, `3+`) capturing gambler's fallacy behavior.

### Prequential Weighting
On each move, `observeSymbol()` scores every component **before** mutating its counts (strict prequential evaluation). `predictNextSymbol()` blends components using:

$$w_k = \max\!\left(0.001,\; \text{skill}_k^{1.35} \cdot \text{maturity}_k \cdot \text{specificity}_k\right)$$

The dominant mechanism and its human-readable rationale (e.g., *"Alternation bias detector"*, *"Two-step sequence motif"*) are surfaced directly on reveal.

### Entropy, Choice Prediction & Proper Scoring
- `computeShannonEntropy(symbols)` returns Shannon entropy in bits per move (normalized to `[0, 1]` for binary sequences).
- `predictChoice(model, optionFeatures, context)` scores candidate options using current Bayesian trait posteriors and uncertainty-aware softmax, returning `{ predictedId, probabilities, confidence, rationale, dominantTrait, scores }`.
- `computeCalibrationStats(predictions)` reports overall accuracy, **Brier Score**, **Log-Loss**, reliability curve bins, per-visibility accuracies (`sealed`, `announced`, `bluff`), and the descriptive hit-rate gap (`sealedAccuracy - announcedAccuracy`, stored as `reactanceDelta` for compatibility). Missing metrics are null. The live L/R round contributes a point and has its own tap hit rate, excluded from forecast scoring.

---

## 4. SHA-256 Commitment & Verification Protocol (`src/engine/crypto.js`)

Whenever NOESIS makes a pre-choice prediction (including `sealed` and decoy `bluff` rounds), it cryptographically locks the true prediction **before** the user can respond, eliminating any possibility of retroactive rewriting.

```mermaid
sequenceDiagram
  participant User as "Player / Browser UI"
  participant Session as "session.js"
  participant Crypto as "crypto.js (crypto.subtle)"
  participant Secrets as "session.pendingSecrets"

  Session->>Crypto: "createCommitment(payload, salt)"
  Crypto-->>Session: "{ hash, salt, serialized, algorithm: 'SHA-256' }"
  Session->>Secrets: "Store secret { salt, payload }"
  Session-->>User: "Render redacted encounter + hash stamp (and spoken bet or label)"
  User->>Session: "submitResponse(responsePayload, telemetrySample)"
  Session->>Crypto: "verifyCommitment(hash, payload, salt)"
  Crypto-->>Session: "boolean (constant-time hex compare)"
  Session-->>User: "Reveal prediction, salt, payload, and verification verdict"
```

### Canonical Serialization
1. `canonicalStringify(value)` recursively sorts all object keys lexicographically (stripping `undefined`, functions, and symbols; converting non-finite numbers to `null`).
2. `createCommitment(payloadObj, customSalt?)` generates a 16-byte random hex salt via `crypto.getRandomValues` (or accepts an injectable `customSalt` for deterministic Node tests) and hashes:
   ```text
   canonicalStringify({ payload: canonicalPayload, salt })
   ```
   Because keys are sorted, `"payload"` deterministically precedes `"salt"`.
3. `verifyCommitment(hash, payloadObj, salt)` recomputes the digest and verifies equality using a constant-time XOR character comparison (`constantTimeEqual`).
4. While unrevealed, `getCurrentEncounter(session)` strips `prediction` on `sealed`, `announced` and `bluff` encounters; `publicPrediction` exposes only the spoken bet (`announced`) or the shown label (`bluff`). Neither one is free to dodge:
   - `announced`: the spoken bet is NOESIS's honest lean, but the scored guess is a second sealed call on whether the player takes it or flees it, drawn at random with odds weighted by what they did with earlier spoken bets (their reactance before there are any) and held between 30% and 70% (`sealAnswerToSpokenBet`).
   - `bluff`: the shown label is the real guess half the time and a decoy the other half.
   The shown label (`shownId`) is part of the committed payload.

---

## 5. Self-Normalized Behavioral Telemetry (`src/engine/telemetry.js`)

Rather than imposing brittle hard-coded millisecond thresholds across different devices and reading speeds, NOESIS normalizes response latency against each player's **own rolling window** (`ROLLING_WINDOW = 30`, capped at `MAX_INTERACTIONS = 160`):

1. Compute rolling `median` and `MAD` (Median Absolute Deviation).
2. Scale robustly via `robustScale = mad > 0 ? mad / 0.6745 : Math.max(120, median * 0.22)` (where `1 / 0.6745 ≈ 1.4826` matches normal standard deviation consistency).
3. Compute `zScore = (latencyMs - median) / max(1, robustScale)` and map smoothly through `1 / (1 + exp(-0.85 * zScore))`.
4. Combine normalized latency, `hoverChanges`, and `1 - pathDirectness` into a composite `hesitationScore ∈ [0, 1]`.

The module also tracks `recordFramingObservation()` to detect preference reversals across linked Mirror Pairs (`framingPairs`) and `recordPredictionOutcome()` to track visibility-conditioned accuracy and reactance.

---

## 6. Encounters, Active-Learning Director & Session Flow

### The 7 Instrument Archetypes (`src/engine/encounters.js`)
1. `tactile_dilemma`: Prospect Theory framing scenarios near the player's indifference point, plus linked Mirror Pairs (identical EV, inverted gain/loss phrasing) and reflection checks.
2. `sealed_prediction`: Verifiable SHA-256 commitment contests in `sealed`, `announced`, or `bluff` visibility modes.
3. `entropy_duel`: 14-round interactive binary sequence duel driven by `stepEntropyDuel()`.
4. `trust_game`: 5-round iterated game (`Entrust ×3`, `Split`, `Take`) against one of 4 adaptive counterpart strategies revealed post-game via `stepTrustGame()`.
5. `ambiguity_vault`: Ellsberg Paradox vessels (Known 50/50 vs. Veiled 100-marble urn) with optional pay-to-peek 12-marble sampling via `revealAmbiguityPeek()`.
6. `temporal_impulse`: 4-ring expanding aperture timing task (inspired by BART) measuring stop ratio and post-burst chasing/tilt.
7. `meta_intervention`: Fourth-wall breaches (`ghost_replay`, `inverted_ui`, `self_audit`, `free_will_challenge`) grounded in real captured hover paths and observed reactance.

### Room Zero — The Interrogation Desk (`src/engine/interrogation.js`)
An optional, skippable opening interview executed before Cycle I so the model starts with informed Bayesian priors rather than flat `0.5` beliefs:

- **Decks & Pool:** `INTERROGATION_DECKS` defines 5 Case Decks (`midnight_witness`, `architect_bargain`, `the_alibi`, `velvet_mirror`, `last_train`), backed by `INTERROGATION_QUESTIONS` (**32 unique questions**: 6 per deck + 2 wildcards `wc-1`/`wc-2`), each with 3 trait-weighted options.
- **Zero-Repeat Replay Selection:** `pickInterrogationSet({ seenIds, lastDeckId, rng, count = 6 })` rotates away from `lastDeckId`, prioritizes unseen IDs (yielding **30/30 unique items across 5 consecutive replays**), guarantees at least 1 `timed: true` question (`timeLimitSec: 7–9`) and 1 `pressProbe` lie-detector interrupt, and shuffles option order deterministically via `rng`.
- **Scoring & Interrupts:** `scoreInterrogationAnswer(model, telemetry, question, optionId, meta)` applies precision-weighted Bayesian updates plus tempo (`< 2400ms` reflex vs `> 6500ms` guarded), timeout, hover oscillation (`>= 2`), and press-probe hold/revise adjustments, emitting `{ stamp, reaction, tempoTag, readPct, traitsUpdated, timedOut, revised }`.
- **Cold Read:** `buildColdRead(model, answers, deck, telemetry)` synthesizes `{ deckId, deckTitle, caseCode, answersCount, readPct, headline, profileLines, predictedWeakness, openingBet, stamps, tempoLabel, revisions, timedOuts }` and surfaces an `intakeRead` summary inside both the Glass Box snapshot and the Act IV Monograph (with a `comparisonNote` auditing Turn 1 play against `openingBet`).

### Active-Learning Director & Act Progression (`src/engine/director.js`)
Every cycle lasts `CYCLE_LENGTH = 12` turns mapped across the narrative arc:

`prologue` → `interrogation` *(optional, skippable)* → `observation` (turns 0–3) → `hypothesis` (turns 4–7) → `confrontation` (turns 8–11) → `monograph`

- **Cycle I** follows a guaranteed blueprint ensuring all 7 archetypes appear, all 3 visibility modes (`sealed`, `announced`, `bluff`) are tested, and a linked Prospect Theory **Mirror Pair** runs at turn 0 (gain frame) and turn 4 (loss frame) — spaced 4 turns apart (within the 3–5 turn target).
- **Cycle II+ (`adversarial` / `counterfactual`)** dynamically selects archetypes to maximize expected information gain (summing trait `variance` for each archetype's mapped traits), preventing back-to-back repeats while ensuring missing archetypes are covered and extreme traits are stress-tested in adversarial mode.
- At cycle end, `buildMonograph(session)` synthesizes the bespoke dossier: `archetype`, `subtitle`, `summary`, `verdict`, `metrics`, concrete `receipts`, `traitCurve`, `traits`, `contradictions`, `calibrationBins`, `counterfactualNote`, `cycleAdvice`, and (when completed) `intakeRead`.

### Session Orchestrator (`src/engine/session.js`)
`createSession(options?)` accepts deterministic dependency injection (`rng`, `seed`, `saltFactory`, `cycleMode`, `savedState`) so automated tests reproduce exact runs. Room Zero exposes `startInterrogation`, `getInterrogationState`, `submitInterrogationAnswer` (handling `needsPress` lie-detector interrupts), `completeInterrogation` (retaining learned priors into Cycle I Turn 1), and `skipInterrogation`. Interactive multi-step instruments (`entropy_duel`, `trust_game`, `ambiguity_vault`) expose dedicated live helpers (`evaluateEntropyRound`, `evaluateTrustRound`, `peekAmbiguityVault`), and `submitResponse()` cleanly finalizes them without double-counting.

**Scoring.** Every round is worth exactly one point: NOESIS takes it if its guess held, otherwise the player does (`awardPoint` in `encounters.js`). All rounds but `entropy_duel` seal that guess before the player acts; `trust_game` is scored on the opening move, `temporal_impulse` on banking early vs. pushing, and `entropy_duel` on who wins more of the 14 taps (a 7–7 tie goes to the player).

---

## 7. Presentation Layer: *The Living Archival Instrument*

- **Palette & Typography:** Cotton-paper alabaster (`#F4F1EA`), iron-gall ink (`#171614`), graphite muted ink (`#5E5950`), fine archival rules (`#CFC9BC`), vermilion-ochre accent (`#C84B31`), and mineral verdigris accent (`#2A6F68`), paired with `Cormorant Garamond`, `IBM Plex Sans`, and `IBM Plex Mono`. During `data-act="interrogation"`, Room Zero shifts to an original warm sepia-tungsten darkened screening room (`#0d0b09` → `#13100d`, *loosely inspired by darkened lecture-room cinema*) framing a beaded silver-white pull-down screen (`#EFECE4`).
- **Adaptive Atmosphere:** `src/main.js` syncs `document.documentElement` attributes (`data-act`, `data-tone`) and CSS custom properties (`--tension`, `--trust`, `--entropy`) from `getVisualSignals(session)` on every state change.
- **Ambient Geometric Canvas (`src/ui/canvas.js`):** DPR-scaled Canvas 2D ink-compass and Lissajous harmonic phase portrait reacting smoothly to latent tension/trust/entropy, pointer velocity, and surprise impulses — transitioning in `interrogation` mode into a volumetric flickering 35mm projector beam with 40 drifting dust motes, exposure-reactive spill, and an understated optical calibration aperture ring (honoring `prefers-reduced-motion`). Exposes `setInterrogationState({ readPct, urgency, pressActive, exposure, screenLifted })`, `triggerShutterBlink()`, and `triggerScreenLift()`.
- **Screening Room Projector UI (`src/ui/interrogation.js`):** Clickable `.projector-screen-frame` hanging from `.projector-roller` with `.projector-flicker`, `.projector-shutter` blinks, bottom `.projector-pull-cord` / `.pull-ring`, Slide 00 blank calibration gate, procedural matte-obsidian `.slide-plate` canvas paired with a `LAMP EXPOSURE` dial (`.exposure-slider`) revealing minimalist geometric arcs/compass marks and margin notes, timed filament wire, spotlight `.press-interrupt-panel` (`H`/`R`), bottom-slat punched stamps, and smooth spring-roller retraction revealing `.behind-screen-wall` with `.wall-eyes-glint` optical aperture ring and glowing pale-parchment `.cold-read-dossier`.
- **Glass Box Drawer (`src/ui/glassbox.js`):** Accessible slide-over inspector (`role="dialog"`, `aria-modal="true"`, Escape to close) displaying the 12 Gaussian trait posteriors with uncertainty bands, optional Room Zero Intake Case File summary, calibration curve & Brier score, silent versus spoken hit-rate gap, contradiction & evidence log, local storage footprint, JSON export, and two-step inline erasure.
- **Act IV Monograph (`src/ui/monograph.js`):** Editorial dossier with `@media print` folio layout, concrete receipts, trait posterior chart, counterfactual note, Cycle II triggers, and full JSON export.
- **Local-Only Persistence (`src/storage.js`):** Stores serialized session state under `localStorage` key `noesis.state.v1` and separate Room Zero replay memory (`{ seenIds, lastDeckId, runsCompleted }`) under `noesis.intake.v1` via `loadInterrogationMemory()`, `saveInterrogationMemory()`, and `clearInterrogationMemory()`, with automatic in-memory fallback when `localStorage` is unavailable.
- **Optional Audio (`src/audio.js`):** Procedural Web Audio API harmonic synthesizer, 6 interview foley cues (`playDeskLampOn`, `playTapeClick`, `playInterrogatorLine`, `playPressAlert`, `playDossierStamp`, `playTimerTick`), and 4 analog 35mm projector cues (`playSlideClack`, `playShutterBlink`, `playScreenRetract`, `playBulbHumStart`), **muted by default**, gracefully no-oping when `AudioContext` is absent.
