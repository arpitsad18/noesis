/**
 * Precision-weighted Bayesian latent trait model for NOESIS.
 * Models 12 orthogonal behavioral tendencies as Gaussian posteriors over [0, 1]
 * with innovation-gated variance inflation on conflicting high-weight evidence.
 */

export const TRAIT_KEYS = Object.freeze([
  'lossAversion',
  'riskTolerance',
  'trustBaseline',
  'reciprocity',
  'ambiguityAversion',
  'cognitiveReflection',
  'epistemicCuriosity',
  'conformityBias',
  'reactance',
  'temporalPatience',
  'consistencyDrive',
  'patternBelief',
]);

export const TRAIT_META = Object.freeze({
  lossAversion: Object.freeze({
    label: 'Loss Aversion',
    lowLabel: 'Symmetric Evaluator',
    highLabel: 'Loss-Sensitive',
    description: 'Degree to which potential losses weigh more heavily than equivalent gains.',
    citation: 'Kahneman & Tversky (1979), Econometrica',
  }),
  riskTolerance: Object.freeze({
    label: 'Risk Tolerance',
    lowLabel: 'Certainty-Anchored',
    highLabel: 'Variance-Seeking',
    description: 'Willingness to accept outcome variance in exchange for higher upside.',
    citation: 'Holt & Laury (2002), American Economic Review',
  }),
  trustBaseline: Object.freeze({
    label: 'Trust Baseline',
    lowLabel: 'Guarded Prior',
    highLabel: 'Generous Prior',
    description: 'Default expectation of goodwill before counterpart behavior is revealed.',
    citation: 'Berg, Dickhaut & McCabe (1995), Games and Economic Behavior',
  }),
  reciprocity: Object.freeze({
    label: 'Reciprocity',
    lowLabel: 'Unconditional',
    highLabel: 'Contingent Mirror',
    description: 'Tendency to reward cooperation and penalize defection proportionally.',
    citation: 'Axelrod (1984); Fehr & Gächter (2000), AER',
  }),
  ambiguityAversion: Object.freeze({
    label: 'Ambiguity Aversion',
    lowLabel: 'Opacity-Tolerant',
    highLabel: 'Known-Odds Seeking',
    description: 'Preference for known probabilities over unknown, veiled distributions.',
    citation: 'Ellsberg (1961), Quarterly Journal of Economics',
  }),
  cognitiveReflection: Object.freeze({
    label: 'Cognitive Reflection',
    lowLabel: 'Intuitive-Fast',
    highLabel: 'Deliberative',
    description: 'Tendency to pause and override appealing but misleading intuitive shortcuts.',
    citation: 'Frederick (2005), Journal of Economic Perspectives',
  }),
  epistemicCuriosity: Object.freeze({
    label: 'Epistemic Curiosity',
    lowLabel: 'Information-Sparing',
    highLabel: 'Signal-Hungry',
    description: 'Drive to pay a cost or inspect underlying mechanisms to close knowledge gaps.',
    citation: 'Loewenstein (1994), Psychological Bulletin',
  }),
  conformityBias: Object.freeze({
    label: 'Conformity Bias',
    lowLabel: 'Contrarian',
    highLabel: 'Consensus-Aligned',
    description: 'Pull toward choices endorsed by majority norms or social baselines.',
    citation: 'Asch (1951); Cialdini & Goldstein (2004)',
  }),
  reactance: Object.freeze({
    label: 'Reactance',
    lowLabel: 'Prediction-Indifferent',
    highLabel: 'Defiance-Prone',
    description: 'Impulse to deviate specifically when you feel modeled, announced, or constrained.',
    citation: 'Brehm (1966), A Theory of Psychological Reactance',
  }),
  temporalPatience: Object.freeze({
    label: 'Temporal Patience',
    lowLabel: 'Impulse-Tilted',
    highLabel: 'Controlled Timing',
    description: 'Composure across progressive tension and resistance to post-burst chasing.',
    citation: 'Ainslie (1975); Laibson (1997), QJE',
  }),
  consistencyDrive: Object.freeze({
    label: 'Consistency Drive',
    lowLabel: 'Context-Fluid',
    highLabel: 'Frame-Invariant',
    description: 'Stability of underlying mathematical preference when framing is inverted.',
    citation: 'Festinger (1957); Cialdini (1984)',
  }),
  patternBelief: Object.freeze({
    label: 'Pattern Belief',
    lowLabel: 'Entropy-Aware',
    highLabel: 'Order-Imposing',
    description: 'Tendency to over-alternate, avoid streaks, or generate non-random rhythms.',
    citation: 'Shannon (1953); Tversky & Kahneman (1971)',
  }),
});

export const PRIOR_MEAN = 0.5;
export const PRIOR_VARIANCE = 0.08;
export const MIN_VARIANCE = 0.004;
export const MAX_VARIANCE = 0.14;
const BASE_OBS_VARIANCE = 0.12;
const MAX_HISTORY_PER_TRAIT = 40;
const MAX_EVIDENCE_LOG = 120;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function computeConfidence(variance) {
  return clamp01(1 - Math.min(variance, PRIOR_VARIANCE) / PRIOR_VARIANCE);
}

function makeDefaultTraitState(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return {
      mean: clamp01(seed),
      variance: PRIOR_VARIANCE,
      count: 0,
      history: [],
    };
  }
  if (seed && typeof seed === 'object') {
    return {
      mean: clamp01(seed.mean ?? PRIOR_MEAN),
      variance: clamp(seed.variance ?? PRIOR_VARIANCE, MIN_VARIANCE, MAX_VARIANCE),
      count: Math.max(0, Math.floor(Number(seed.count) || 0)),
      history: Array.isArray(seed.history) ? seed.history.slice(-MAX_HISTORY_PER_TRAIT).map((h) => ({ ...h })) : [],
    };
  }
  return {
    mean: PRIOR_MEAN,
    variance: PRIOR_VARIANCE,
    count: 0,
    history: [],
  };
}

/**
 * Creates a fresh Bayesian latent trait model.
 *
 * @param {object} [seedState] Optional initial state or per-trait seed map.
 */
export function createModel(seedState = null) {
  const traitSeeds = seedState?.traits && typeof seedState.traits === 'object' ? seedState.traits : seedState;
  const traits = {};
  for (const key of TRAIT_KEYS) {
    traits[key] = makeDefaultTraitState(traitSeeds?.[key]);
  }

  return {
    version: 1,
    createdAt: typeof seedState?.createdAt === 'number' ? seedState.createdAt : Date.now(),
    revision: Math.max(0, Math.floor(Number(seedState?.revision) || 0)),
    traits,
    contradictions: Array.isArray(seedState?.contradictions)
      ? seedState.contradictions.map((c) => ({ ...c, pairIds: Array.isArray(c.pairIds) ? [...c.pairIds] : [] }))
      : [],
    evidenceLog: Array.isArray(seedState?.evidenceLog)
      ? seedState.evidenceLog.slice(-MAX_EVIDENCE_LOG).map((e) => ({ ...e }))
      : [],
  };
}

/**
 * Records a behavioral contradiction or Bayesian surprise flag on the model.
 * Deduplicates entries sharing the same id by refreshing severity and detail.
 */
export function recordContradiction(model, { id, type, title, detail, severity = 0.5, pairIds = [] } = {}) {
  const normalizedId = String(id || `contra-${model.contradictions.length + 1}`);
  const record = {
    id: normalizedId,
    type: String(type || 'belief_conflict'),
    title: String(title || 'Observed Contradiction'),
    detail: String(detail || ''),
    severity: clamp01(Number(severity)),
    pairIds: Array.isArray(pairIds) ? pairIds.map(String) : [],
    timestamp: Date.now(),
    occurrences: 1,
  };

  const existing = model.contradictions.find((item) => item.id === normalizedId);
  if (existing) {
    existing.severity = Math.max(existing.severity, record.severity);
    existing.detail = record.detail || existing.detail;
    existing.title = record.title || existing.title;
    existing.pairIds = Array.from(new Set([...existing.pairIds, ...record.pairIds]));
    existing.occurrences += 1;
    existing.timestamp = record.timestamp;
    return { ...existing, pairIds: [...existing.pairIds] };
  }

  model.contradictions.push(record);
  return { ...record, pairIds: [...record.pairIds] };
}

/**
 * Performs a precision-weighted Gaussian-Bayesian update on a single trait.
 * High-weight conflicting evidence triggers innovation-gated variance inflation
 * and automatically flags a contradiction on the model.
 *
 * @param {object} model
 * @param {string} traitKey
 * @param {number} observation Evidence value in [0, 1]
 * @param {number} [weight=1] Relative evidence precision in [0.05, 4]
 * @param {string} [evidenceNote=''] Concise human-readable explanation
 * @param {object} [meta] Optional { encounterId, pairId, silent }
 */
export function updateTrait(model, traitKey, observation, weight = 1, evidenceNote = '', meta = {}) {
  if (!Object.prototype.hasOwnProperty.call(model.traits, traitKey)) {
    throw new Error(`Unknown trait key: ${traitKey}`);
  }

  const trait = model.traits[traitKey];
  const obs = clamp01(Number(observation));
  const w = clamp(Number(weight), 0.05, 4.0);

  const priorMean = trait.mean;
  const priorVariance = trait.variance;
  const priorPrecision = 1 / priorVariance;
  const obsVariance = BASE_OBS_VARIANCE / w;
  const obsPrecision = 1 / obsVariance;

  const delta = obs - priorMean;
  const predictiveStd = Math.sqrt(priorVariance + obsVariance);
  const zScore = Math.abs(delta) / predictiveStd;

  const posteriorPrecision = priorPrecision + obsPrecision;
  const postMean = clamp01((priorPrecision * priorMean + obsPrecision * obs) / posteriorPrecision);
  let postVariance = 1 / posteriorPrecision;

  // Detect genuinely surprising high-weight conflict relative to accumulated belief.
  const isConflict =
    trait.count >= 1 &&
    w >= 0.7 &&
    Math.abs(delta) >= 0.28 &&
    zScore >= 1.15;

  if (isConflict) {
    const inflation = 1 + Math.min(0.65, (zScore - 1.0) * 0.45);
    postVariance = clamp(postVariance * inflation, MIN_VARIANCE, MAX_VARIANCE);
  } else {
    postVariance = clamp(postVariance, MIN_VARIANCE, MAX_VARIANCE);
  }

  trait.mean = postMean;
  trait.variance = postVariance;
  trait.count += 1;
  model.revision += 1;

  const timestamp = Date.now();
  const note = String(evidenceNote || '').trim();
  const entry = {
    step: model.revision,
    observation: round4(obs),
    weight: round4(w),
    priorMean: round4(priorMean),
    postMean: round4(postMean),
    priorVariance: round5(priorVariance),
    postVariance: round5(postVariance),
    zScore: round4(zScore),
    conflict: isConflict,
    note,
    encounterId: meta?.encounterId ?? null,
    timestamp,
  };

  trait.history.push(entry);
  if (trait.history.length > MAX_HISTORY_PER_TRAIT) {
    trait.history.shift();
  }

  model.evidenceLog.push({
    traitKey,
    label: TRAIT_META[traitKey].label,
    ...entry,
  });
  if (model.evidenceLog.length > MAX_EVIDENCE_LOG) {
    model.evidenceLog.shift();
  }

  let contradiction = null;
  if (isConflict && !meta?.silent) {
    const direction = delta > 0 ? 'higher' : 'lower';
    contradiction = recordContradiction(model, {
      id: `conflict-${traitKey}`,
      type: 'bayesian_conflict',
      title: `${TRAIT_META[traitKey].label} Reversal`,
      detail: `High-weight signal pulled ${TRAIT_META[traitKey].label} sharply ${direction} (${round2(priorMean)} -> ${round2(obs)}, z=${round2(zScore)}). Certainty temporarily softened.`,
      severity: clamp01((zScore - 0.9) / 1.8),
      pairIds: meta?.encounterId ? [String(meta.encounterId)] : [],
    });
  }

  return {
    key: traitKey,
    mean: postMean,
    variance: postVariance,
    confidence: computeConfidence(postVariance),
    count: trait.count,
    priorMean,
    priorVariance,
    conflict: isConflict,
    zScore,
    contradiction,
  };
}

/**
 * Returns a safe, enriched read view of a single trait posterior.
 */
export function getTrait(model, key) {
  if (!Object.prototype.hasOwnProperty.call(model.traits, key)) {
    throw new Error(`Unknown trait key: ${key}`);
  }
  const trait = model.traits[key];
  const std = Math.sqrt(trait.variance);
  return {
    key,
    mean: trait.mean,
    variance: trait.variance,
    std,
    confidence: computeConfidence(trait.variance),
    ciLow: clamp01(trait.mean - 1.645 * std),
    ciHigh: clamp01(trait.mean + 1.645 * std),
    count: trait.count,
    history: trait.history.map((h) => ({ ...h })),
  };
}

/**
 * Returns a full serializable snapshot of the 12-trait belief state.
 */
export function getProfileSnapshot(model) {
  const traits = {};
  const traitVector = {};
  let confSum = 0;
  let totalObs = 0;

  for (const key of TRAIT_KEYS) {
    const view = getTrait(model, key);
    traits[key] = {
      ...view,
      meta: TRAIT_META[key],
    };
    traitVector[key] = view.mean;
    confSum += view.confidence;
    totalObs += view.count;
  }

  const uncertainTraits = [...TRAIT_KEYS].sort(
    (a, b) => model.traits[b].variance - model.traits[a].variance,
  );

  return {
    orderedKeys: [...TRAIT_KEYS],
    traits,
    traitVector,
    contradictions: model.contradictions.map((c) => ({ ...c, pairIds: [...c.pairIds] })),
    evidenceLog: model.evidenceLog.map((e) => ({ ...e })),
    evidenceCount: totalObs,
    revision: model.revision,
    meanConfidence: confSum / TRAIT_KEYS.length,
    uncertainTraits,
  };
}

/**
 * Produces a plain JSON-safe representation of the model.
 */
export function serializeModel(model) {
  const traits = {};
  for (const key of TRAIT_KEYS) {
    const t = model.traits[key];
    traits[key] = {
      mean: t.mean,
      variance: t.variance,
      count: t.count,
      history: t.history.map((h) => ({ ...h })),
    };
  }
  return {
    version: 1,
    createdAt: model.createdAt,
    revision: model.revision,
    traits,
    contradictions: model.contradictions.map((c) => ({ ...c, pairIds: [...c.pairIds] })),
    evidenceLog: model.evidenceLog.map((e) => ({ ...e })),
  };
}

/**
 * Reconstructs a validated model instance from serialized data.
 */
export function deserializeModel(data) {
  return createModel(data);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function round5(n) {
  return Math.round(n * 100000) / 100000;
}
