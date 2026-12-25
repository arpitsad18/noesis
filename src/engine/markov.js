/**
 * The chase brain: a variable-order Markov ensemble in the spirit of Shannon's
 * 1953 mind-reading machine. Orders 0-3 with recency decay, plus alternation and
 * streak-avoidance detectors, each weighted by how well it has been guessing you.
 */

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
