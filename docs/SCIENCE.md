# Scientific Foundations & Honest Boundaries

NOESIS borrows classic experimental paradigms from behavioral economics, information theory, social psychology, and decision theory. It is an interactive **self-experiment and algorithmic mirror** — not a clinical diagnostic, psychometric IQ test, or personality horoscope.

This document maps each implemented mechanism to its peer-reviewed literature, states where NOESIS simplifies the lab paradigm for an interactive browser session, and documents explicit ethical boundaries.

---

## 1. Core Paradigms

### Prospect Theory & Framing Effects
- **Literature:** Kahneman, D., & Tversky, A. (1979). *Prospect Theory: An Analysis of Decision under Risk.* Econometrica, 47(2), 263–291. Tversky, A., & Kahneman, D. (1981). *The Framing of Decisions and the Psychology of Choice.* Science, 211(4481), 453–458. Tversky, A., & Kahneman, D. (1992). *Advances in Prospect Theory.* Journal of Risk and Uncertainty, 5(4), 297–323.
- **Core Finding:** People evaluate outcomes relative to a reference point rather than final wealth. Losses loom larger than equivalent gains (*loss aversion*), and preferences invert across gain versus loss frames (*reflection effect*: risk-averse in gains, risk-seeking in losses).
- **NOESIS Implementation:** The **Tactile Dilemma** (`tactile_dilemma`) generates choice scenarios parameterized near the player's current estimated indifference threshold and schedules linked **Mirror Pairs** separated by 3–5 encounters. Both halves of a pair preserve identical expected value (EV) and underlying outcome distributions while inverting gain/loss wording. A reversal between paired frames is recorded as a concrete framing contradiction rather than flattened into a generic score.
- **Simplification:** Stakes are hypothetical points inside a single browser session rather than real monetary payouts, which typically attenuates the magnitude of loss aversion compared with incentivized laboratory tasks.

### Knightian Uncertainty & The Ellsberg Paradox
- **Literature:** Knight, F. H. (1921). *Risk, Uncertainty, and Profit.* Houghton Mifflin. Ellsberg, D. (1961). *Risk, Ambiguity, and the Savage Axioms.* Quarterly Journal of Economics, 75(4), 643–669.
- **Core Finding:** Decision makers generally prefer lotteries with known probabilities (*risk*) over lotteries with unknown probabilities (*ambiguity*), even when symmetry arguments assign the same subjective prior probability to both.
- **NOESIS Implementation:** The **Ambiguity Vault** (`ambiguity_vault`) presents two vessels side by side: a transparent vessel with a disclosed token composition and a veiled vessel whose composition is hidden. An optional pay-to-peek token lets the player trade a small stake for information before committing, separating *ambiguity aversion* from *epistemic curiosity* (information seeking when uncertainty can be reduced).
- **Simplification:** Because the player sees only a single-shot or small-sample draw per encounter, choices capture immediate preference for transparency vs. mystery rather than a tightly fitted α-maxmin ambiguity parameter.

### Shannon's 1953 Mind-Reading Machine & Entropy
- **Literature:** Shannon, C. E. (1953). *A Mind-Reading (?) Machine.* Bell Laboratories Memorandum (republished in Sloane & Wyner, *Claude Elwood Shannon: Collected Papers*, 1993). Hagelbarger, D. W. (1956). *SEER, A Sequence Extrapolating Robot.* IRE Transactions on Electronic Computers, EC-5(1), 1–7. Rapoport, A., & Budescu, D. V. (1997). *Randomization in Individual Choice Behavior.* Psychological Review, 104(3), 603–617.
- **Core Finding:** Humans struggle to generate memoryless random sequences. They tend to alternate too frequently (*negative recency*), avoid long streaks (*gambler's fallacy*), and recycle short motifs. Low-order Markov predictors reliably exploit these regularities.
- **NOESIS Implementation:** The **Entropy Duel** (`entropy_duel`) runs a rapid 14-round binary (`L`/`R`) sequence contest driven by a variable-order Markov ensemble (orders 0 through 3) with recency decay plus explicit alternation-bias and streak-avoidance tracking. NOESIS reports live Shannon entropy in bits per move:

  $$H(X) = -\sum_{x \in \Sigma} p(x)\log_2 p(x)$$

  For a balanced binary source, `H = 1.0` bit/move is the theoretical maximum for marginal frequency (though higher-order predictability can still exist in transitions even when marginal counts balance — which is why the Markov ensemble evaluates orders 1–3 alongside marginal entropy).
- **Simplification:** 14 rounds is short enough to remain engaging and short enough to leave substantial sampling variance in `H`. NOESIS pairs observed entropy with out-of-sample hit rate against the player's choices so luck and predictability stay distinguishable.

### Psychological Reactance Theory
- **Literature:** Brehm, J. W. (1966). *A Theory of Psychological Reactance.* Academic Press. Brehm, S. S., & Brehm, J. W. (1981). *Psychological Reactance: A Theory of Freedom and Control.* Academic Press.
- **Core Finding:** When people perceive that an external observer is predicting, constraining, or steering their behavior, they experience motivational arousal to reassert autonomy — sometimes deliberately choosing against their own baseline preference just to remain unpredictable.
- **NOESIS Implementation:** The **Sealed Prediction** (`sealed_prediction`) compares accuracy across three visibility regimes:
  1. **Sealed:** Prediction is locked inside a SHA-256 commitment before the player acts, unseen until reveal.
  2. **Announced:** NOESIS says its read of the player out loud, inviting reactance. The scored guess is a separate sealed call on whether the player takes that bet or flees it.
  3. **Bluff:** A label is shown that is the real guess half the time and a decoy the other half, while the true prediction is cryptographically sealed inside the commitment.

  The **Reactance Delta** measures `sealedAccuracy - announcedAccuracy`. A positive delta indicates the player is measurably harder to predict when watched than when acting blind. **Meta-Intervention** (`meta_intervention`) encounters also probe this dynamic directly via fourth-wall checks (such as intentional button-position inversion and self-audit challenges).
- **Simplification:** Showing a decoy guess introduces a one-time strategic deception inside the game frame. NOESIS mitigates this ethically by cryptographically committing to the true guess beforehand, exposing the exact salt and payload immediately afterward, and labeling the bluff mode explicitly on reveal.

### Cognitive Reflection
- **Literature:** Frederick, S. (2005). *Cognitive Reflection and Decision Making.* Journal of Economic Perspectives, 19(4), 25–42. Evans, J. St. B. T., & Stanovich, K. E. (2013). *Dual-Process Theories of Higher Cognition.* Perspectives on Psychological Science, 8(3), 223–241.
- **Core Finding:** Certain tasks evoke an immediate, intuitive answer (Type 1) that conflicts with a deliberative check (Type 2). Willingness to pause and override the lure varies across individuals and contexts.
- **NOESIS Implementation:** Rather than reusing overexposed classic CRT riddles (which many players already know by heart), NOESIS estimates `cognitiveReflection` from structural signals across instruments: resisting framing reversals on Mirror Pairs, distinguishing expected value from salient wording, pausing before responding relative to the player's *own* rolling median + MAD baseline, and recognizing rule structure in the Trust Game and Meta-Intervention self-audits.
- **Simplification:** Response latency is noisy and confounded by reading speed, device input, distractions, and fatigue. NOESIS normalizes latency strictly against the player's own baseline and treats timing as weak supporting evidence — never as a stand-alone measure of intelligence or reflection.

### Iterated Game Theory & The Trust Game
- **Literature:** Axelrod, R. (1984). *The Evolution of Cooperation.* Basic Books. Berg, J., Dickhaut, J., & McCabe, K. (1995). *Trust, Reciprocity, and Social History.* Games and Economic Behavior, 10(1), 122–142.
- **Core Finding:** In repeated social dilemmas, players navigate tension between short-term defection and long-term mutual gain. Strategies that open cooperatively and respond proportionally (*reciprocity*) often outperform pure selfishness or unconditional trust against adaptive partners.
- **NOESIS Implementation:** The **Trust Game** (`trust_game`) runs multi-round interactions with three moves (**Entrust ×3**, **Split**, **Take**) against an adaptive counterpart shaped by the player's current belief profile. At the end of the game, NOESIS reveals the counterpart's actual decision rule so the player can audit whether they inferred its incentives accurately.
- **Simplification:** Playing against a disclosed algorithm differs socially from playing against another human; social-preference estimates (`trustBaseline`, `reciprocity`) therefore describe strategic trust inside an interactive model, not interpersonal trust in real relationships.

### Balloon Analogue Risk Task (BART)
- **Literature:** Lejuez, C. W., Read, J. P., Kahler, C. W., Richards, J. B., Ramsey, S. E., Stuart, G. L., Strong, D. R., & Brown, R. A. (2002). *Evaluation of a Behavioral Measure of Risk Taking: The Balloon Analogue Risk Task (BART).* Journal of Experimental Psychology: Applied, 8(2), 75–84.
- **Core Finding:** Sequential pumping with an uncertain explosion point captures risk-taking tradeoffs under escalating reward — and reveals behavioral shifts immediately following a bust (*post-burst adjustment* or loss-chasing tilt).
- **NOESIS Implementation:** The **Temporal Impulse** (`temporal_impulse`) instrument replaces the balloon metaphor with an expanding ink aperture across 4 rounds with stochastic burst thresholds. Stopping early locks in modest returns; holding pushes stake upward until the ink snaps. NOESIS tracks both average stop ratio and whether the player expands more aggressively or pulls back immediately after a burst.
- **Simplification:** Four rounds produce an evocative behavioral trace rather than a clinically normed BART score (which typically uses 30 trials).

### Calibration, Proper Scoring Rules & The Brier Score
- **Literature:** Brier, G. W. (1950). *Verification of Forecasts Expressed in Terms of Probability.* Monthly Weather Review, 78(1), 1–3. Gneiting, T., & Raftery, A. E. (2007). *Strictly Proper Scoring Rules, Prediction, and Estimation.* Journal of the American Statistical Association, 102(477), 359–378.
- **Core Finding:** Accuracy alone hides overconfidence. Strictly proper scoring rules reward probabilistic forecasters for reporting their true beliefs.
- **NOESIS Implementation:** Every probabilistic forecast NOESIS makes is scored with the **Brier Score** and **Log-Loss**:

  $$\text{BS} = \frac{1}{N}\sum_{i=1}^{N}(p_i - y_i)^2$$

  where `p_i` is the assigned probability of the realized outcome (or predicted binary event) and `y_i ∈ {0, 1}`. For a binary forecast, `0.00` is perfect certainty, `0.25` matches uninformative 50/50 guessing, and values above `0.25` mean the model was worse than chance (typically overconfident on the wrong choices). Both metrics are exposed live inside the Glass Box drawer and in the Act IV Monograph — NOESIS grades itself publicly instead of hiding misses.

---

## 2. Anti-Pseudoscience Commitments

1. **No Horoscopes or Barnum Prose:** Every narrative observation in the Monograph or reveal card must anchor to an observable receipt (a specific Mirror Pair reversal, a verified SHA-256 hash result, a measured entropy value, or a round-by-round Trust Game move).
2. **Uncertainty Is Shown, Not Hidden:** The 12 latent traits are stored and rendered as Gaussian posteriors (`mean`, `variance`, `confidence`, `count`). Early-session estimates visibly carry wide uncertainty bands rather than presenting crisp-looking fake precision.
3. **Self-Correction Over Certainty:** When high-weight evidence contradicts an existing belief, NOESIS softens certainty and logs the contradiction explicitly instead of silently burying it.
4. **Local State, Not Destiny:** A single session captures a snapshot of decision habits under one mood, device, and time of day. Entering Cycle II (`adversarial` or `counterfactual`) tests whether habits persist once the player sees their own profile.
5. **No Hidden Psychometrics:** NOESIS does not compute IQ, diagnose psychiatric or neurological conditions, infer protected attributes, or make claims about moral worth, employability, or relationships.

---

## 3. Privacy & Ethical Boundaries

- **100% Client-Side Execution:** All inference, Markov updates, Bayesian math, SHA-256 commitment hashing, and Monograph synthesis run locally in the browser using standard Web APIs (`crypto.subtle`, `localStorage`, Canvas 2D, optional Web Audio).
- **Zero Behavioral Telemetry Exfiltration:** No analytics scripts, advertising pixels, cookies, server databases, or session-replay uploads exist. Your hover traces and latency samples never leave your device.
- **Inspectable & Erasable Glass Box:** The Glass Box drawer exposes the exact latent vector, calibration curve, contradiction log, and raw storage footprint at any time. Users can export their full JSON profile or permanently erase local state with one two-step confirmation.
- **Verifiable Honesty in Adversarial Play:** Whenever NOESIS claims to have predicted your choice before you acted — including when testing reactance with a decoy bluff — it binds the true prediction with a SHA-256 commitment (`hash = SHA-256(canonicalStringify({ payload, salt }))`, implemented in [crypto.js](../src/engine/crypto.js)) before input and reveals the salt and payload afterward so anyone can verify independently that predictions were never retroactively rewritten.
- **Opt-In Sensory Layer:** Procedural audio starts muted by default, and animations respect `prefers-reduced-motion`.

---

## 4. Further Reading

- Axelrod, R. (1984). *The Evolution of Cooperation.* Basic Books.
- Berg, J., Dickhaut, J., & McCabe, K. (1995). Trust, reciprocity, and social history. *Games and Economic Behavior*, 10(1), 122–142.
- Brehm, J. W. (1966). *A Theory of Psychological Reactance.* Academic Press.
- Brier, G. W. (1950). Verification of forecasts expressed in terms of probability. *Monthly Weather Review*, 78(1), 1–3.
- Ellsberg, D. (1961). Risk, ambiguity, and the Savage axioms. *Quarterly Journal of Economics*, 75(4), 643–669.
- Frederick, S. (2005). Cognitive reflection and decision making. *Journal of Economic Perspectives*, 19(4), 25–42.
- Gneiting, T., & Raftery, A. E. (2007). Strictly proper scoring rules, prediction, and estimation. *JASA*, 102(477), 359–378.
- Hagelbarger, D. W. (1956). SEER, a sequence extrapolating robot. *IRE Transactions on Electronic Computers*, EC-5(1), 1–7.
- Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. *Econometrica*, 47(2), 263–291.
- Lejuez, C. W., et al. (2002). Evaluation of a behavioral measure of risk taking: The Balloon Analogue Risk Task (BART). *JEP: Applied*, 8(2), 75–84.
- Rapoport, A., & Budescu, D. V. (1997). Randomization in individual choice behavior. *Psychological Review*, 104(3), 603–617.
- Shannon, C. E. (1953). *A Mind-Reading (?) Machine.* Bell Laboratories Memorandum.
- Tversky, A., & Kahneman, D. (1981). The framing of decisions and the psychology of choice. *Science*, 211(4481), 453–458.
- Tversky, A., & Kahneman, D. (1992). Advances in prospect theory: Cumulative representation of uncertainty. *Journal of Risk and Uncertainty*, 5(4), 297–323.
