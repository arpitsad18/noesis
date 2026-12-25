/**
 * The thing in the house.
 *
 * It reads a choice as a set of options with plain, nameable features (left, lit,
 * low, looked-at-first...) and keeps four experts that argue about what you will do:
 *
 *   taste     a conditional logit over those features, learned online
 *   routine   how often you have picked this exact thing before
 *   contrary  the inverse of taste, for players who try to be difficult
 *   chance    a floor, so that it can be honestly unsure
 *
 * Experts are weighted by how well each has predicted this player so far. Nothing
 * here is theatre: the guess is formed before the choice, and every sentence the
 * house says about you is derived from the tallies below.
 */

import {
  createMarkovEnsemble,
  deserializeMarkovEnsemble,
  observeSymbol,
  predictNextSymbol,
  serializeMarkovEnsemble,
} from './markov.js';

/** What it assumes about everybody, before it has met you. */
export const PRIORS = Object.freeze({
  left: -0.05,
  ahead: 0.1,
  right: 0.12,
  lit: 0.35,
  ajar: 0.2,
  sound: -0.35,
  enclosed: 0.3,
  low: 0.15,
  exposed: -0.55,
  near: 0.05,
  edge: -0.2,
  kind: 0.1,
  grim: 0.05,
  first: 0.25,
  long: 0.6,
  unlooked: -0.45,
  same: -0.25,
  novel: 0.2,
  bold: 0,
  still: 0.25,
  honest: 0.1,
  told: 0,
});

/**
 * Third-person ("s") and bare ("b") phrasing for each tendency, in both directions.
 * The bare form works after I / you / they, which lets different documents in the
 * house describe the same true habit in different voices.
 */
export const HABITS = Object.freeze({
  left: { up: ['takes the left-hand door', 'take the left-hand door'], down: ['avoids the left', 'avoid the left'] },
  ahead: { up: ['goes straight on', 'go straight on'], down: ['will not go straight on', 'will not go straight on'] },
  right: { up: ['takes the right-hand door', 'take the right-hand door'], down: ['avoids the right', 'avoid the right'] },
  lit: { up: ['goes toward the light', 'go toward the light'], down: ['does not trust a lit door', 'do not trust a lit door'] },
  ajar: { up: ['takes the door that is already open', 'take the door that is already open'], down: ['prefers a door that is shut', 'prefer a door that is shut'] },
  sound: { up: ['goes toward a noise', 'go toward a noise'], down: ['goes away from a noise', 'go away from a noise'] },
  enclosed: { up: ['hides behind something that closes', 'hide behind something that closes'], down: ['will not be shut in', 'will not be shut in'] },
  low: { up: ['gets down on the floor to hide', 'get down on the floor to hide'], down: ['will not hide on the floor', 'will not hide on the floor'] },
  exposed: { up: ['hides in plain sight', 'hide in plain sight'], down: ['never risks standing in the open', 'never risk standing in the open'] },
  near: { up: ['stays close to the way out', 'stay close to the way out'], down: ['gets as far from the door as possible', 'get as far from the door as possible'] },
  edge: { up: ['picks from the ends of a row', 'pick from the ends of a row'], down: ['picks from the middle of a row', 'pick from the middle of a row'] },
  kind: { up: ['chooses the kinder word', 'choose the kinder word'], down: ['passes over the kinder word', 'pass over the kinder word'] },
  grim: { up: ['chooses the uglier word', 'choose the uglier word'], down: ['passes over the uglier word', 'pass over the uglier word'] },
  first: { up: ['goes to the first thing they look at', 'go to the first thing you look at'], down: ['never goes to the first thing they look at', 'never go to the first thing you look at'] },
  long: { up: ['looks longest at the one they will choose', 'look longest at the one you will choose'], down: ['looks longest at the one they will not choose', 'look longest at the one you will not choose'] },
  unlooked: { up: ['chooses what they did not look at', 'choose what you did not look at'], down: ['always looks before choosing', 'always look before choosing'] },
  same: { up: ['repeats themselves', 'repeat yourself'], down: ['never does the same thing twice running', 'never do the same thing twice running'] },
  novel: { up: ['looks for somewhere new', 'look for somewhere new'], down: ['goes back to what worked', 'go back to what worked'] },
  still: { up: ['stays where they are when it is close', 'stay where you are when it is close'], down: ['runs when it is close', 'run when it is close'] },
  honest: { up: ['tells the truth to strangers', 'tell the truth to strangers'], down: ['does not tell strangers the truth', 'do not tell strangers the truth'] },
});

const LEARN_RATE = 0.42;
const PULL_TO_PRIOR = 0.03;
const EXPERTS = ['taste', 'routine', 'contrary', 'chance'];
const START_SKILL = { taste: 1, routine: 0.55, contrary: 0.35, chance: 0.4 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createMind(data = null) {
  const base = {
    weights: { ...PRIORS },
    skills: { ...START_SKILL },
    domains: {},
    tallies: {},
    latencies: [],
    turns: [],
    chase: createMarkovEnsemble(),
    observed: 0,
  };
  if (!data || typeof data !== 'object') return base;
  for (const key of Object.keys(PRIORS)) {
    if (Number.isFinite(data.weights?.[key])) base.weights[key] = data.weights[key];
  }
  for (const key of EXPERTS) {
    if (Number.isFinite(data.skills?.[key])) base.skills[key] = data.skills[key];
  }
  if (data.domains && typeof data.domains === 'object') base.domains = structuredClone(data.domains);
  if (data.tallies && typeof data.tallies === 'object') base.tallies = structuredClone(data.tallies);
  if (Array.isArray(data.latencies)) base.latencies = data.latencies.filter(Number.isFinite).slice(-40);
  if (Array.isArray(data.turns)) base.turns = data.turns.filter((t) => t === 'L' || t === 'R').slice(-60);
  if (data.chase) base.chase = deserializeMarkovEnsemble(data.chase);
  base.observed = Math.max(0, Number(data.observed) || 0);
  return base;
}

export function serializeMind(mind) {
  return { ...structuredClone({ ...mind, chase: null }), chase: serializeMarkovEnsemble(mind.chase) };
}

function normalise(values) {
  const sum = values.reduce((a, b) => a + b, 0);
  return sum > 0 ? values.map((v) => v / sum) : values.map(() => 1 / values.length);
}

/** Adds what only the moment can tell: where the light went, and what you did last time. */
function withContext(mind, domain, options, gaze) {
  const memory = mind.domains[domain];
  const looked = gaze?.dwell ? Object.values(gaze.dwell).some((ms) => ms > 120) : false;
  let longest = null;
  if (looked) {
    for (const o of options) {
      const ms = gaze.dwell[o.id] ?? 0;
      if (ms > 120 && (longest === null || ms > gaze.dwell[longest])) longest = o.id;
    }
  }
  return options.map((o) => {
    const key = o.key ?? o.id;
    const f = { ...(o.f ?? {}) };
    if (memory?.last) {
      if (memory.last === key) f.same = 1;
      if (!memory.counts[key]) f.novel = 1;
    }
    if (looked) {
      if (gaze.first === o.id) f.first = 1;
      if (longest === o.id) f.long = 1;
      if ((gaze.dwell[o.id] ?? 0) <= 120) f.unlooked = 1;
    }
    return { id: o.id, key, f };
  });
}

/**
 * Forms a reading. Pure: does not change the mind.
 * @returns {{ domain, options, probs: Record<string, number>, order: string[], experts, dominant }}
 */
export function read(mind, { domain, options, gaze = null }) {
  const opts = withContext(mind, domain, options, gaze);
  const n = opts.length;

  const scores = opts.map((o) =>
    Object.entries(o.f).reduce((sum, [k, x]) => sum + (mind.weights[k] ?? 0) * x, 0),
  );
  const top = Math.max(...scores);
  const taste = normalise(scores.map((s) => Math.exp((s - top) * 1.35)));

  const counts = mind.domains[domain]?.counts ?? {};
  const routine = normalise(opts.map((o) => (counts[o.key] ?? 0) + 0.6));
  const contrary = normalise(taste.map((p) => (1 - p) ** 2.4 + 1e-6));
  const chance = opts.map(() => 1 / n);

  const experts = { taste, routine, contrary, chance };
  const weights = {};
  let total = 0;
  for (const name of EXPERTS) {
    const w = mind.skills[name] ** 1.6;
    weights[name] = w;
    total += w;
  }

  const probs = {};
  opts.forEach((o, i) => {
    probs[o.id] = EXPERTS.reduce((sum, name) => sum + (weights[name] / total) * experts[name][i], 0);
  });
  const order = opts.map((o) => o.id).sort((a, b) => probs[b] - probs[a]);

  let dominant = 'taste';
  for (const name of ['routine', 'contrary']) if (weights[name] > weights[dominant]) dominant = name;

  return { domain, options: opts, probs, order, experts, dominant };
}

/** Which nameable feature argued hardest for this option. */
export function reasonFor(mind, reading, id) {
  const target = reading.options.find((o) => o.id === id);
  if (!target) return 'none';
  if (reading.dominant === 'contrary') return 'contrary';
  let best = 'none';
  let bestValue = 0.12;
  const keys = new Set(reading.options.flatMap((o) => Object.keys(o.f)));
  for (const k of keys) {
    const mean = reading.options.reduce((s, o) => s + (o.f[k] ?? 0), 0) / reading.options.length;
    const value = (mind.weights[k] ?? 0) * ((target.f[k] ?? 0) - mean);
    if ((target.f[k] ?? 0) > 0 && value > bestValue) {
      best = k;
      bestValue = value;
    }
  }
  return best;
}

/** Updates the mind with what you actually did. */
export function learn(mind, reading, choiceId, { latencyMs = null } = {}) {
  const i = reading.options.findIndex((o) => o.id === choiceId);
  if (i < 0) throw new Error(`Unknown choice "${choiceId}"`);
  const chosen = reading.options[i];
  const n = reading.options.length;

  // Judge the experts first, on the evidence they had.
  let best = 0;
  for (const name of EXPERTS) {
    const relative = clamp(reading.experts[name][i] * n, 0.12, 3);
    mind.skills[name] = clamp(mind.skills[name] ** 0.92 * relative ** 0.45, 0.05, 8);
    best = Math.max(best, mind.skills[name]);
  }
  for (const name of EXPERTS) mind.skills[name] = Math.max(0.08, mind.skills[name] / best);

  // Then move the taste weights toward the choice and very slightly back to the prior.
  const taste = reading.experts.taste;
  const keys = new Set(reading.options.flatMap((o) => Object.keys(o.f)));
  for (const k of keys) {
    const expected = reading.options.reduce((s, o, j) => s + taste[j] * (o.f[k] ?? 0), 0);
    const gradient = (chosen.f[k] ?? 0) - expected;
    const prior = PRIORS[k] ?? 0;
    const w = mind.weights[k] ?? prior;
    mind.weights[k] = clamp(w + LEARN_RATE * gradient - PULL_TO_PRIOR * (w - prior), -2.6, 2.6);

    // Tallies only count occasions on which the feature was a real alternative.
    const share = reading.options.reduce((s, o) => s + (o.f[k] ? 1 : 0), 0) / n;
    if (share > 0 && share < 1) {
      const t = (mind.tallies[k] ??= { n: 0, k: 0, e: 0, v: 0 });
      t.n += 1;
      t.k += chosen.f[k] ? 1 : 0;
      t.e += share;
      t.v += share * (1 - share);
    }
  }

  const memory = (mind.domains[reading.domain] ??= { counts: {}, last: null, total: 0 });
  for (const key of Object.keys(memory.counts)) memory.counts[key] *= 0.9;
  memory.counts[chosen.key] = (memory.counts[chosen.key] ?? 0) + 1;
  memory.last = chosen.key;
  memory.total += 1;

  if (Number.isFinite(latencyMs)) {
    mind.latencies.push(Math.round(latencyMs));
    if (mind.latencies.length > 40) mind.latencies.shift();
  }
  mind.observed += 1;
}

/** Habits that are two ways of saying the same thing; only the stronger is reported. */
const SAME_THING = { left: 'side', right: 'side', ahead: 'side', same: 'again', novel: 'again', first: 'looking', long: 'looking', unlooked: 'looking' };

/**
 * Your strongest true habits, strongest first. Empty until there is evidence.
 * `times` of `offered` counts the habit as it is worded, including habits of avoidance.
 */
export function getHabits(mind, { min = 3, limit = 6 } = {}) {
  const out = [];
  for (const [key, t] of Object.entries(mind.tallies)) {
    const phrases = HABITS[key];
    if (!phrases || t.n < min) continue;
    const z = (t.k - t.e) / Math.sqrt(Math.max(0.2, t.v));
    if (Math.abs(z) < 0.75) continue;
    const up = z > 0;
    const [s, b] = up ? phrases.up : phrases.down;
    out.push({ key, up, z, times: up ? t.k : t.n - t.k, offered: t.n, s, b });
  }
  const said = new Set();
  return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).filter(({ key }) => {
    const topic = SAME_THING[key] ?? key;
    return !said.has(topic) && said.add(topic);
  }).slice(0, limit);
}

/** The thing you have done most often in a domain (for example, your usual hiding place). */
export function getUsual(mind, domain) {
  const counts = mind.domains[domain]?.counts;
  if (!counts) return null;
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ?? null;
}

export function getMedianLatency(mind) {
  if (mind.latencies.length < 3) return null;
  const s = [...mind.latencies].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Next left/right turn when you are running. */
export function readTurn(mind) {
  const p = predictNextSymbol(mind.chase, mind.turns.slice(-12), ['L', 'R']);
  return { guess: p.predicted, probs: p.probabilities };
}

export function learnTurn(mind, actual) {
  observeSymbol(mind.chase, mind.turns.slice(-12), actual, ['L', 'R']);
  mind.turns.push(actual);
  if (mind.turns.length > 60) mind.turns.shift();
}
