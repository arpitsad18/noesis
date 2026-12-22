/**
 * Prediction engine for NOESIS.
 * Includes:
 * - Variable-order Markov ensemble (orders 0, 1, 2, 3) with recency decay,
 *   alternation detector, and streak-avoidance detector (Shannon 1953).
 * - Shannon entropy computation.
 * - Bayesian trait-based choice predictor with uncertainty-aware softmax.
 * - Calibration statistics (accuracy, Brier score, log-loss, reliability bins, reactance delta).
 */

import { getTrait, TRAIT_META } from './model.js';

const DEFAULT_SYMBOLS = Object.freeze(['L', 'R']);

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function normalizeDist(probs, symbols) {
  let sum = 0;
  for (const s of symbols) sum += Math.max(0, probs[s] ?? 0);
  const out = {};
  if (sum <= 0) {
    for (const s of symbols) out[s] = 1 / symbols.length;
    return out;
  }
  for (const s of symbols) out[s] = Math.max(0, probs[s] ?? 0) / sum;
  return out;
}

function getContextKey(history, order) {
  if (order === 0) return '';
  if (history.length < order) return null;
  return history.slice(-order).join('|');
}

function getTrailingStreak(history) {
  if (!history.length) return { symbol: null, length: 0, bucket: '0' };
  const symbol = history[history.length - 1];
  let length = 1;
  for (let i = history.length - 2; i >= 0; i -= 1) {
    if (history[i] === symbol) length += 1;
    else break;
  }
  const bucket = length >= 3 ? '3+' : String(length);
  return { symbol, length, bucket };
}

function computeComponentDistributions(ensemble, history, symbols) {
  const alpha = ensemble.alpha;
  const K = symbols.length;
  const components = {};

  // Variable-order Markov models (orders 0, 1, 2, 3)
  for (const order of ensemble.orders) {
    const key = getContextKey(history, order);
    if (key === null) continue;
    const counts = ensemble.tables[order][key];
    let total = 0;
    const probs = {};
    if (counts) {
      for (const s of symbols) total += counts[s] ?? 0;
      for (const s of symbols) {
        probs[s] = ((counts[s] ?? 0) + alpha) / (total + alpha * K);
      }
    } else {
      for (const s of symbols) probs[s] = 1 / K;
    }
    const maturity = total / (total + (order === 0 ? 0.5 : 0.85));
    const specificityBonus = order === 0 ? 0.72 : 1 + order * 0.22;
    components[`order-${order}`] = {
      probs: normalizeDist(probs, symbols),
      skill: ensemble.skills[`order-${order}`] ?? 1,
      maturity: Math.max(0.12, maturity),
      specificity: specificityBonus,
      observations: total,
    };
  }

  // Global alternation / switch detector
  if (history.length >= 1) {
    const last = history[history.length - 1];
    const sw = ensemble.altCounts.switch + alpha;
    const st = ensemble.altCounts.stay + alpha;
    const total = sw + st;
    const pSwitch = sw / total;
    const pStay = st / total;
    const probs = {};
    for (const s of symbols) {
      if (s === last) probs[s] = pStay;
      else probs[s] = K > 1 ? pSwitch / (K - 1) : pStay;
    }
    components.alternation = {
      probs: normalizeDist(probs, symbols),
      skill: ensemble.skills.alternation ?? 1,
      maturity: Math.max(0.15, (ensemble.altCounts.switch + ensemble.altCounts.stay) / (ensemble.altCounts.switch + ensemble.altCounts.stay + 1.0)),
      specificity: 1.15,
      observations: ensemble.altCounts.switch + ensemble.altCounts.stay,
    };
  }

  // Streak-avoidance detector (run-length conditioned switch vs stay)
  if (history.length >= 2) {
    const streak = getTrailingStreak(history);
    const bucket = ensemble.streakCounts[streak.bucket] || { switch: 0, stay: 0 };
    const sw = bucket.switch + alpha;
    const st = bucket.stay + alpha;
    const total = sw + st;
    const rawTotal = bucket.switch + bucket.stay;
    const pSwitch = sw / total;
    const pStay = st / total;
    const probs = {};
    for (const s of symbols) {
      if (s === streak.symbol) probs[s] = pStay;
      else probs[s] = K > 1 ? pSwitch / (K - 1) : pStay;
    }
    components['streak-avoidance'] = {
      probs: normalizeDist(probs, symbols),
      skill: ensemble.skills['streak-avoidance'] ?? 1,
      maturity: Math.max(0.12, rawTotal / (rawTotal + 0.9)),
      specificity: streak.length >= 2 ? 1.32 : 1.08,
      observations: rawTotal,
    };
  }

  return components;
}

/**
 * Creates a fresh variable-order Markov ensemble predictor.
 */
export function createMarkovEnsemble(options = {}) {
  const skills = {
    'order-0': 1.0,
    'order-1': 1.0,
    'order-2': 1.0,
    'order-3': 1.0,
    alternation: 1.0,
    'streak-avoidance': 1.0,
  };

  return {
    decay: clamp(Number(options.decay ?? 0.9), 0.5, 0.99),
    alpha: clamp(Number(options.alpha ?? 0.35), 0.05, 2.0),
    orders: [0, 1, 2, 3],
    tables: { 0: {}, 1: {}, 2: {}, 3: {} },
    skills,
    altCounts: { switch: 0, stay: 0 },
    streakCounts: {},
    totalObserved: 0,
    hits: 0,
    recentHits: [],
  };
}

/**
 * Predicts the next symbol given prior history and allowed symbol alphabet.
 */
export function predictNextSymbol(ensemble, history = [], symbols = DEFAULT_SYMBOLS) {
  const alphabet = Array.isArray(symbols) && symbols.length > 0 ? symbols : DEFAULT_SYMBOLS;
  const K = alphabet.length;
  const components = computeComponentDistributions(ensemble, history, alphabet);
  const keys = Object.keys(components);

  const weights = {};
  let totalWeight = 0;
  for (const name of keys) {
    const comp = components[name];
    // Favor predictors with strong recent prequential likelihood & mature context counts.
    const w = Math.max(0.001, Math.pow(comp.skill, 1.35) * comp.maturity * comp.specificity);
    weights[name] = w;
    totalWeight += w;
  }

  const normalizedWeights = {};
  const probabilities = {};
  for (const s of alphabet) probabilities[s] = 0;

  let dominantMechanism = 'order-0';
  let maxWeight = -1;
  for (const name of keys) {
    const nw = totalWeight > 0 ? weights[name] / totalWeight : 1 / keys.length;
    normalizedWeights[name] = nw;
    if (nw > maxWeight) {
      maxWeight = nw;
      dominantMechanism = name;
    }
    for (const s of alphabet) {
      probabilities[s] += nw * components[name].probs[s];
    }
  }

  const finalProbs = normalizeDist(probabilities, alphabet);
  let predicted = alphabet[0];
  let maxProb = -1;
  for (const s of alphabet) {
    if (finalProbs[s] > maxProb) {
      maxProb = finalProbs[s];
      predicted = s;
    }
  }

  const confidence = K > 1 ? clamp01((maxProb - 1 / K) / (1 - 1 / K)) : 1;
  const rationaleMap = {
    'order-0': 'Base frequency drift',
    'order-1': 'First-order transition habit',
    'order-2': 'Two-step sequence motif',
    'order-3': 'Three-step rhythm loop',
    alternation: 'Alternation bias detector',
    'streak-avoidance': 'Streak-avoidance reflex',
  };

  return {
    predicted,
    probabilities: finalProbs,
    confidence,
    orderWeights: normalizedWeights,
    dominantMechanism,
    rationale: rationaleMap[dominantMechanism] || 'Markov ensemble mixture',
  };
}

/**
 * Updates the Markov ensemble prequentially after observing the player's actual move.
 * Scores each component BEFORE mutating its counts.
 */
export function observeSymbol(ensemble, history = [], actual, symbols = DEFAULT_SYMBOLS) {
  const alphabet = Array.isArray(symbols) && symbols.length > 0 ? symbols : DEFAULT_SYMBOLS;
  if (!alphabet.includes(actual)) {
    throw new Error(`Symbol "${actual}" not in alphabet [${alphabet.join(', ')}]`);
  }

  // 1) Prequential scoring BEFORE mutation
  const prediction = predictNextSymbol(ensemble, history, alphabet);
  const components = computeComponentDistributions(ensemble, history, alphabet);

  let maxSkill = 0;
  for (const [name, comp] of Object.entries(components)) {
    const pActual = Math.max(0.06, comp.probs[actual] ?? 1 / alphabet.length);
    const updated = Math.pow(ensemble.skills[name] ?? 1, 0.84) * Math.pow(pActual, 0.9);
    ensemble.skills[name] = Math.max(0.02, updated);
    if (ensemble.skills[name] > maxSkill) maxSkill = ensemble.skills[name];
  }
  if (maxSkill > 0) {
    for (const name of Object.keys(ensemble.skills)) {
      ensemble.skills[name] = Math.max(0.02, ensemble.skills[name] / maxSkill);
    }
  }

  // 2) Update decayed transition tables for each order
  const decay = ensemble.decay;
  for (const order of ensemble.orders) {
    const key = getContextKey(history, order);
    if (key === null) continue;
    if (!ensemble.tables[order][key]) {
      ensemble.tables[order][key] = {};
    }
    const counts = ensemble.tables[order][key];
    for (const s of Object.keys(counts)) {
      counts[s] *= decay;
    }
    counts[actual] = (counts[actual] ?? 0) + 1;
  }

  // 3) Update alternation counts
  if (history.length >= 1) {
    const last = history[history.length - 1];
    ensemble.altCounts.switch *= decay;
    ensemble.altCounts.stay *= decay;
    if (actual !== last) ensemble.altCounts.switch += 1;
    else ensemble.altCounts.stay += 1;
  }

  // 4) Update streak-avoidance counts
  if (history.length >= 2) {
    const streak = getTrailingStreak(history);
    if (!ensemble.streakCounts[streak.bucket]) {
      ensemble.streakCounts[streak.bucket] = { switch: 0, stay: 0 };
    }
    const bucket = ensemble.streakCounts[streak.bucket];
    bucket.switch *= decay;
    bucket.stay *= decay;
    if (actual !== streak.symbol) bucket.switch += 1;
    else bucket.stay += 1;
  }

  // 5) Track running ensemble hit rate
  const matched = prediction.predicted === actual;
  ensemble.totalObserved += 1;
  if (matched) ensemble.hits += 1;
  ensemble.recentHits.push(matched ? 1 : 0);
  if (ensemble.recentHits.length > 24) ensemble.recentHits.shift();

  return {
    ...prediction,
    actual,
    matched,
    probabilityAssigned: prediction.probabilities[actual] ?? 0,
  };
}

/**
 * Serializes a Markov ensemble cleanly for storage.
 */
export function serializeMarkovEnsemble(ensemble) {
  return JSON.parse(JSON.stringify(ensemble));
}

/**
 * Reconstructs a Markov ensemble from serialized state.
 */
export function deserializeMarkovEnsemble(data) {
  const base = createMarkovEnsemble(data || {});
  if (!data || typeof data !== 'object') return base;
  if (data.tables) {
    for (const order of base.orders) {
      if (data.tables[order] && typeof data.tables[order] === 'object') {
        base.tables[order] = JSON.parse(JSON.stringify(data.tables[order]));
      }
    }
  }
  if (data.skills && typeof data.skills === 'object') {
    base.skills = { ...base.skills, ...data.skills };
  }
  if (data.altCounts) base.altCounts = { ...data.altCounts };
  if (data.streakCounts) base.streakCounts = JSON.parse(JSON.stringify(data.streakCounts));
  base.totalObserved = Math.max(0, Math.floor(Number(data.totalObserved) || 0));
  base.hits = Math.max(0, Math.floor(Number(data.hits) || 0));
  base.recentHits = Array.isArray(data.recentHits) ? [...data.recentHits] : [];
  return base;
}

/**
 * Computes Shannon entropy in bits per symbol for a sequence.
 * For binary alphabets (['L', 'R']), the range is naturally [0, 1].
 *
 * @param {string[]} symbols
 * @returns {number} Entropy in bits/move
 */
export function computeShannonEntropy(symbols = []) {
  if (!Array.isArray(symbols) || symbols.length === 0) return 0;
  const counts = new Map();
  for (const s of symbols) {
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  if (counts.size <= 1) return 0;
  const n = symbols.length;
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / n;
    if (p > 0) entropy -= p * Math.log2(p);
  }
  return Math.max(0, entropy);
}

/**
 * Rich Shannon entropy breakdown including normalized [0, 1] entropy for any alphabet size.
 */
export function computeSequenceEntropyDetails(symbols = [], alphabetSize = 2) {
  const bits = computeShannonEntropy(symbols);
  const maxBits = Math.log2(Math.max(2, alphabetSize));
  const counts = {};
  if (Array.isArray(symbols)) {
    for (const s of symbols) counts[s] = (counts[s] ?? 0) + 1;
  }
  return {
    bits,
    maxBits,
    normalized: clamp01(bits / maxBits),
    uniqueCount: Object.keys(counts).length,
    counts,
  };
}

/**
 * Predicts a player's choice among structured option features using the Bayesian trait model.
 *
 * @param {object} model Bayesian trait model
 * @param {Array<{ id: string, label?: string, features?: Record<string, number>, bias?: number, isDefiant?: boolean, isConsensus?: boolean }>} optionFeatures
 * @param {object} [context]
 */
export function predictChoice(model, optionFeatures = [], context = {}) {
  if (!Array.isArray(optionFeatures) || optionFeatures.length === 0) {
    return {
      predictedId: null,
      probabilities: {},
      confidence: 0,
      rationale: 'No options available.',
      dominantTrait: null,
      scores: {},
    };
  }

  const visibility = context.visibility ?? 'sealed';
  const baseTemp = clamp(Number(context.temperature ?? 0.55), 0.15, 2.0);
  const scores = {};
  const contributionByOption = {};

  let totalConfidence = 0;
  let traitMentions = 0;

  for (const opt of optionFeatures) {
    let score = Number(opt.bias ?? 0);
    let topTrait = null;
    let topAbs = 0;

    const features = opt.features && typeof opt.features === 'object' ? opt.features : {};
    for (const [traitKey, loading] of Object.entries(features)) {
      if (!Object.prototype.hasOwnProperty.call(model.traits, traitKey)) continue;
      const trait = getTrait(model, traitKey);
      const centered = (trait.mean - 0.5) * 2; // [-1, 1]
      const reliability = 0.38 + 0.62 * trait.confidence;
      const contrib = Number(loading) * centered * reliability;
      score += contrib;
      totalConfidence += trait.confidence;
      traitMentions += 1;

      if (Math.abs(contrib) > topAbs) {
        topAbs = Math.abs(contrib);
        topTrait = { key: traitKey, value: trait.mean, contrib };
      }
    }

    // Account for reactance when a system prediction is openly announced.
    if (visibility === 'announced' && opt.isDefiant) {
      const r = getTrait(model, 'reactance');
      const reactanceLift = 0.55 * (r.mean - 0.42) * (0.45 + 0.55 * r.confidence);
      score += reactanceLift;
      if (Math.abs(reactanceLift) > topAbs) {
        topAbs = Math.abs(reactanceLift);
        topTrait = { key: 'reactance', value: r.mean, contrib: reactanceLift };
      }
    }

    scores[opt.id] = score;
    contributionByOption[opt.id] = topTrait;
  }

  const meanConf = traitMentions > 0 ? totalConfidence / traitMentions : 0;
  // Slightly cooler temperature as epistemic confidence grows; softer when uncertain.
  const effectiveTemp = baseTemp * (1.28 - 0.52 * meanConf);

  const scoreValues = optionFeatures.map((o) => scores[o.id]);
  const maxScore = Math.max(...scoreValues);
  const exps = optionFeatures.map((o) => Math.exp((scores[o.id] - maxScore) / effectiveTemp));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;

  const probabilities = {};
  let predictedId = optionFeatures[0].id;
  let maxProb = -1;
  for (let i = 0; i < optionFeatures.length; i += 1) {
    const id = optionFeatures[i].id;
    const p = exps[i] / sumExp;
    probabilities[id] = p;
    if (p > maxProb) {
      maxProb = p;
      predictedId = id;
    }
  }

  const n = optionFeatures.length;
  const confidence = n > 1 ? clamp01((maxProb - 1 / n) / (1 - 1 / n)) : 1;
  const dominant = contributionByOption[predictedId];
  const dominantTrait = dominant?.key ?? null;
  const predictedOpt = optionFeatures.find((o) => o.id === predictedId);

  let rationale;
  if (dominantTrait && TRAIT_META[dominantTrait]) {
    const meta = TRAIT_META[dominantTrait];
    const pole = dominant.value >= 0.5 ? meta.highLabel : meta.lowLabel;
    rationale = `Anchored on ${meta.label} (${pole}, ${Math.round(dominant.value * 100)}%) favoring "${predictedOpt?.label ?? predictedId}".`;
  } else {
    rationale = `Weak prior across options; near-baseline tilt toward "${predictedOpt?.label ?? predictedId}".`;
  }

  return {
    predictedId,
    probabilities,
    confidence,
    rationale,
    dominantTrait,
    scores,
  };
}

/**
 * Computes calibration metrics across a sequence of predictions.
 * Supports `{ predictedCorrect, confidence/probability, visibility }`.
 */
export function computeCalibrationStats(predictions = []) {
  // A tap duel is scored as a game point after the sequence. Its retrospective
  // accuracy is not a probability forecast. Skip older unsealed rounds too.
  const list = (Array.isArray(predictions) ? predictions : []).filter(item =>
    item?.visibility !== 'none' && item?.type !== 'entropy_duel' &&
    Number.isFinite(item?.probability ?? item?.confidence) &&
    typeof (item.predictedCorrect ?? item.correct ?? item.matched) === 'boolean'
  );
  const count = list.length;

  const emptyBins = Array.from({ length: 5 }, (_, index) => {
    const low = index * 0.2;
    const high = (index + 1) * 0.2;
    return {
      index,
      range: `${Math.round(low * 100)}-${Math.round(high * 100)}%`,
      low,
      high,
      count: 0,
      meanConfidence: null,
      empiricalAccuracy: null,
      gap: null,
    };
  });

  if (count === 0) {
    return {
      count: 0,
      accuracy: null,
      brierScore: null,
      logLoss: null,
      bins: emptyBins,
      sealedAccuracy: null,
      announcedAccuracy: null,
      bluffAccuracy: null,
      sealedCount: 0,
      announcedCount: 0,
      bluffCount: 0,
      reactanceDelta: null,
    };
  }

  let correctSum = 0;
  let brierSum = 0;
  let logLossSum = 0;
  let sealedHits = 0;
  let sealedCount = 0;
  let announcedHits = 0;
  let announcedCount = 0;
  let bluffHits = 0;
  let bluffCount = 0;

  const binAcc = emptyBins.map(() => ({ confSum: 0, hitSum: 0, count: 0 }));

  for (const item of list) {
    const rawConf = item.probability ?? item.confidence ?? 0.5;
    const p = clamp01(Number(rawConf));
    const y = item.predictedCorrect ?? item.correct ?? item.matched ? 1 : 0;

    correctSum += y;
    brierSum += (p - y) * (p - y);
    const pSafe = clamp(p, 1e-6, 1 - 1e-6);
    logLossSum += -(y * Math.log(pSafe) + (1 - y) * Math.log(1 - pSafe));

    const binIdx = Math.min(4, Math.floor(p * 5));
    binAcc[binIdx].confSum += p;
    binAcc[binIdx].hitSum += y;
    binAcc[binIdx].count += 1;

    if (item.visibility === 'sealed') {
      sealedCount += 1;
      sealedHits += y;
    } else if (item.visibility === 'announced') {
      announcedCount += 1;
      announcedHits += y;
    } else if (item.visibility === 'bluff') {
      bluffCount += 1;
      bluffHits += y;
    }
  }

  const bins = emptyBins.map((bin, idx) => {
    const acc = binAcc[idx];
    if (acc.count === 0) return bin;
    const meanConfidence = acc.confSum / acc.count;
    const empiricalAccuracy = acc.hitSum / acc.count;
    return {
      ...bin,
      count: acc.count,
      meanConfidence: Number(meanConfidence.toFixed(4)),
      empiricalAccuracy: Number(empiricalAccuracy.toFixed(4)),
      gap: Number((meanConfidence - empiricalAccuracy).toFixed(4)),
    };
  });

  const sealedAccuracy = sealedCount > 0 ? sealedHits / sealedCount : null;
  const announcedAccuracy = announcedCount > 0 ? announcedHits / announcedCount : null;
  const bluffAccuracy = bluffCount > 0 ? bluffHits / bluffCount : null;
  const reactanceDelta =
    sealedAccuracy !== null && announcedAccuracy !== null
      ? Number((sealedAccuracy - announcedAccuracy).toFixed(4))
      : null;

  return {
    count,
    accuracy: Number((correctSum / count).toFixed(4)),
    brierScore: Number((brierSum / count).toFixed(4)),
    logLoss: Number((logLossSum / count).toFixed(4)),
    bins,
    sealedAccuracy,
    announcedAccuracy,
    bluffAccuracy,
    sealedCount,
    announcedCount,
    bluffCount,
    reactanceDelta,
  };
}
