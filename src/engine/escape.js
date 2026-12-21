/**
 * NOESIS — Act I: HOLD THE BEAM (Headless Escape Engine)
 *
 * Pure ES2022 zero-DOM state machine for a short, replayable 6-hall tactical
 * escape played through a 35mm projector beam.
 *
 * Core loop:
 * - Every hall (01 -> 06) presents 3 doors ahead: L (left), C (center), R (right).
 * - Before you act, the building's online predictor commits a lock (`predictedDoor`)
 *   using sequence memory, side bias, drift/alternation detection, pickup lure
 *   weight, and feint adaptation. It never changes its prediction retroactively.
 * - Walking into the locked door slams an iron bolt (-1 Fuse, -1 Frame).
 * - Arming a Shutter Feint throws a decoy strobe at a door:
 *     * If the building takes the bait (`door === predictedDoor`): BACKFIRE!
 *       Sparks fly, Flash is refunded (+1), the remaining 2 doors stay safe,
 *       and Booth Load climbs toward 3/3 (instant `booth_cracked` victory!).
 *     * If the building sees through the decoy: wasted Flash (-1) and Frame (-1),
 *       and the real locked door slams visibly ahead.
 *
 * Runs identically in Node 22 and modern browsers.
 */

export const DOORS = Object.freeze(['L', 'C', 'R']);

export const DOOR_LABELS = Object.freeze({
  L: 'Left',
  C: 'Center',
  R: 'Right',
});

export const TOTAL_HALLS = 6;
export const START_FUSES = 3;
export const MAX_FUSES = 3;
export const START_FRAMES = 12;
export const START_FEINTS = 2;
export const MAX_FEINTS = 3;
export const BACKFIRE_TARGET = 3;

export const HALL_NAMES = Object.freeze([
  'Lobby Gate',
  'Coat Check',
  'Ticket Booth',
  'Projection Well',
  'Reel Vault',
  'Street Exit',
]);

/**
 * Deterministic mulberry32 PRNG keyed by a numeric seed.
 * @param {number} seed
 * @returns {() => number}
 */
export function createSeededRng(seed) {
  let state = (Math.floor(Number(seed)) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a fresh compact positive integer seed for replays.
 * @returns {number}
 */
export function randomSeed() {
  try {
    if (globalThis.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      return (buf[0] % 899999) + 100000;
    }
  } catch {
    // Fall back to Math.random when crypto is unavailable.
  }
  return Math.floor(Math.random() * 899999) + 100000;
}

function emptyCounts() {
  return { L: 0, C: 0, R: 0 };
}

function doorIndex(door) {
  return DOORS.indexOf(door);
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function normalizeProbs(scores) {
  const safe = {
    L: Math.max(0.01, Number(scores.L) || 0.01),
    C: Math.max(0.01, Number(scores.C) || 0.01),
    R: Math.max(0.01, Number(scores.R) || 0.01),
  };
  const total = safe.L + safe.C + safe.R;
  return {
    L: safe.L / total,
    C: safe.C / total,
    R: safe.R / total,
  };
}

function createPredictorState() {
  return {
    counts: emptyCounts(),
    transitions: {
      L: emptyCounts(),
      C: emptyCounts(),
      R: emptyCounts(),
    },
    deltas: {
      '-2': 0,
      '-1': 0,
      0: 0,
      1: 0,
      2: 0,
    },
    moves: [],
    feints: [],
    blockedDoors: [],
    lastPredicted: null,
  };
}

/**
 * Predict the player's next door choice for the upcoming hall.
 * Deterministic given `predictor`, `hallIndex`, `cache`, and `rng`.
 */
export function predictDoor(predictor, hallIndex, cache = null, rng = Math.random) {
  const scores = { L: 0.9, C: 1.05, R: 0.9 };
  const doorReasons = { L: '', C: 'Center Lean', R: '' };

  if (hallIndex === 0 || predictor.moves.length === 0) {
    // Opening hall gently leans toward Center (human default), with slight seed tilt.
    scores.L = 0.72 + rng() * 0.22;
    scores.C = 1.65 + rng() * 0.3;
    scores.R = 0.72 + rng() * 0.22;
    doorReasons.C = 'Opening Center Bias';
    doorReasons.L = 'Opening Drift';
    doorReasons.R = 'Opening Drift';
  } else {
    const moves = predictor.moves;
    const lastDoor = moves[moves.length - 1];
    const lastIdx = doorIndex(lastDoor);

    // 1. Decayed side preference
    const totalCount = predictor.counts.L + predictor.counts.C + predictor.counts.R;
    if (totalCount > 0) {
      for (const d of DOORS) {
        const share = predictor.counts[d] / totalCount;
        scores[d] += share * 1.45;
        if (share >= 0.45 && !doorReasons[d]) {
          doorReasons[d] = `${DOOR_LABELS[d]} Habit`;
        }
      }
    }

    // 2. Order-1 Markov transitions from lastDoor
    const trans = predictor.transitions[lastDoor];
    const transTotal = trans.L + trans.C + trans.R;
    if (transTotal > 0) {
      for (const d of DOORS) {
        scores[d] += (trans[d] / transTotal) * 2.15;
        if (trans[d] >= 1) {
          doorReasons[d] = `After ${DOOR_LABELS[lastDoor]} → ${DOOR_LABELS[d]}`;
        }
      }
    }

    // 3. Stickiness / alternation detection over the last 2–3 moves
    if (moves.length >= 2) {
      const prevDoor = moves[moves.length - 2];
      const prevIdx = doorIndex(prevDoor);
      const lastDelta = lastIdx - prevIdx;
      const projectedIdx = lastIdx + lastDelta;
      if (lastDelta === 0) {
        scores[lastDoor] += 0.95;
        doorReasons[lastDoor] = 'Repeat Streak';
      } else if (projectedIdx >= 0 && projectedIdx < DOORS.length) {
        const driftDoor = DOORS[projectedIdx];
        scores[driftDoor] += 1.0;
        doorReasons[driftDoor] = 'Drift Line';
      } else if (prevDoor !== lastDoor) {
        scores[prevDoor] += 0.85;
        doorReasons[prevDoor] = 'Alternation';
      }
    } else {
      scores[lastDoor] += 0.35;
      if (!doorReasons[lastDoor]) doorReasons[lastDoor] = 'Repeat Read';
    }

    // 4. Feint adaptation: after being baited, the building grows suspicious of the exact
    // same decoy lane and leans slightly toward the open alternate.
    if (predictor.feints.length > 0) {
      const recentFeint = predictor.feints[predictor.feints.length - 1];
      const sameDoorBaits = predictor.feints.filter((f) => f === recentFeint).length;
      if (sameDoorBaits >= 2) {
        scores[recentFeint] = Math.max(0.15, scores[recentFeint] - 0.85);
        for (const d of DOORS) {
          if (d !== recentFeint) {
            scores[d] += 0.38;
            doorReasons[d] = 'Feint Adapted';
          }
        }
      }
    }
  }

  // 5. Pickup lure bias — greedy players chase green caches.
  if (cache && DOORS.includes(cache.door)) {
    scores[cache.door] += cache.type === 'fuse' ? 0.52 : 0.34;
    doorReasons[cache.door] = 'Cache Lure';
  }

  // Subtle deterministic tie-breaker jitter so seeds feel distinct without breaking patterns.
  for (const d of DOORS) {
    scores[d] += rng() * 0.16;
  }

  const probabilities = normalizeProbs(scores);
  let predictedDoor = 'C';
  let maxProb = -1;
  for (const d of DOORS) {
    if (probabilities[d] > maxProb) {
      maxProb = probabilities[d];
      predictedDoor = d;
    }
  }

  const confidence = clamp(maxProb, 0.35, 0.94);
  const tellLevel =
    hallIndex === 0 ? 'faint' : confidence >= 0.54 ? 'bright' : 'clear';

  return {
    door: predictedDoor,
    probabilities,
    confidence,
    tellLevel,
    reason: doorReasons[predictedDoor] || 'Pattern Read',
  };
}

function observeMove(predictor, door) {
  const prev = predictor.moves.length > 0 ? predictor.moves[predictor.moves.length - 1] : null;
  // Gentle decay so recent habits weigh more heavily than stale ones.
  for (const d of DOORS) {
    predictor.counts[d] *= 0.86;
  }
  predictor.counts[door] += 1;

  if (prev) {
    predictor.transitions[prev][door] += 1;
    const deltaKey = String(doorIndex(door) - doorIndex(prev));
    predictor.deltas[deltaKey] = (predictor.deltas[deltaKey] || 0) + 1;
  }
  predictor.moves.push(door);
}

function generateCacheForHall(hallIndex, predictedDoor, fuses, feints, rng) {
  // Hall 01 stays pure and uncluttered so the first move is crystal clear.
  if (hallIndex === 0 || hallIndex >= TOTAL_HALLS - 1) return null;
  // Spawn caches on most mid-run halls (2–5) to create genuine risk/reward lines.
  const spawnRoll = rng();
  if (spawnRoll > 0.72) return null;

  const door = DOORS[Math.floor(rng() * DOORS.length)];
  const wantsFuse = fuses < MAX_FUSES && (fuses <= 1 || rng() < 0.45);
  const type = wantsFuse ? 'fuse' : feints < MAX_FEINTS ? 'feint' : 'fuse';
  return {
    door,
    type,
    isTrap: door === predictedDoor,
  };
}

function buildHall(game, hallIndex) {
  const tentativeCache = null;
  const prediction = predictDoor(game.predictor, hallIndex, tentativeCache, game.rng);
  const cache = generateCacheForHall(hallIndex, prediction.door, game.fuses, game.feints, game.rng);
  // If a cache spawned, re-evaluate lure influence ONLY if not yet shown to player.
  const finalPred = cache
    ? predictDoor(game.predictor, hallIndex, cache, () => 0.08)
    : prediction;

  game.predictor.lastPredicted = finalPred.door;
  return {
    index: hallIndex,
    name: HALL_NAMES[hallIndex] || `Hall 0${hallIndex + 1}`,
    predictedDoor: finalPred.door,
    probabilities: finalPred.probabilities,
    confidence: finalPred.confidence,
    tellLevel: finalPred.tellLevel,
    reason: finalPred.reason,
    cache,
    cacheCollected: false,
    boltedDoors: [],
    stunned: false,
    baitedDoor: null,
    clearedDoor: null,
    actions: [],
  };
}

/**
 * Create a fresh playable Act I Escape run.
 * @param {{ seed?: number, bestScore?: number }} [options]
 */
export function createEscapeRun(options = {}) {
  const seed = Number.isFinite(Number(options.seed)) ? Math.floor(Number(options.seed)) : randomSeed();
  const rng = createSeededRng(seed);
  const game = {
    seed,
    rng,
    status: 'playing', // 'playing' | 'won' | 'lost'
    ending: null, // null | 'escaped' | 'booth_cracked' | 'sealed_in' | 'reel_burned'
    hallIndex: 0,
    totalHalls: TOTAL_HALLS,
    fuses: START_FUSES,
    maxFuses: MAX_FUSES,
    frames: START_FRAMES,
    maxFrames: START_FRAMES,
    feints: START_FEINTS,
    maxFeints: MAX_FEINTS,
    backfires: 0,
    backfireTarget: BACKFIRE_TARGET,
    feintArmed: false,
    dodges: 0,
    hitsTaken: 0,
    wastedFeints: 0,
    cachesPicked: 0,
    streak: 0,
    maxStreak: 0,
    predictor: createPredictorState(),
    hallHistory: [],
    currentHall: null,
    lastEvent: null,
    score: 0,
    bestScore: Math.max(0, Number(options.bestScore) || 0),
    startedAt: Date.now(),
    endedAt: null,
  };

  game.currentHall = buildHall(game, 0);
  return game;
}

/**
 * Toggle or set whether the player's next door selection throws a decoy strobe.
 * @param {object} game
 * @param {boolean} [forceState]
 */
export function toggleFeint(game, forceState) {
  if (!game || game.status !== 'playing') {
    return { ok: false, armed: false, reason: 'inactive' };
  }
  const hall = game.currentHall;
  if (!hall || hall.stunned) {
    game.feintArmed = false;
    return { ok: false, armed: false, reason: 'hall_stunned' };
  }
  const next = typeof forceState === 'boolean' ? forceState : !game.feintArmed;
  if (next && game.feints <= 0) {
    game.feintArmed = false;
    return { ok: false, armed: false, reason: 'no_feints' };
  }
  game.feintArmed = next;
  return { ok: true, armed: game.feintArmed };
}

function finalizeRun(game, status, ending) {
  game.status = status;
  game.ending = ending;
  game.feintArmed = false;
  game.endedAt = Date.now();
  if (game.currentHall && !game.hallHistory.includes(game.currentHall)) {
    game.hallHistory.push(game.currentHall);
  }
  game.score = computeScore(game);
  if (game.score > game.bestScore) {
    game.bestScore = game.score;
  }
}

export function computeScore(game) {
  const won = game.status === 'won';
  const base =
    game.ending === 'booth_cracked'
      ? 720
      : game.ending === 'escaped'
        ? 520
        : game.hallIndex * 55;
  const total =
    base +
    game.backfires * 150 +
    game.dodges * 100 +
    (won ? game.fuses * 90 + game.frames * 35 : 0) +
    game.maxStreak * 60 +
    game.cachesPicked * 75 -
    game.wastedFeints * 40;
  return Math.max(0, Math.round(total));
}

/**
 * Commit an action at `door` ('L' | 'C' | 'R').
 * Automatically fires a decoy if `game.feintArmed` is true, otherwise steps through.
 */
export function actOnDoor(game, door, { mode = null } = {}) {
  const effectiveMode = mode || (game?.feintArmed ? 'feint' : 'step');
  if (effectiveMode === 'feint') {
    return feintDoor(game, door);
  }
  return stepDoor(game, door);
}

/**
 * Throw a Shutter Feint decoy at `door`.
 */
export function feintDoor(game, door) {
  if (!game || game.status !== 'playing') {
    return { ok: false, reason: 'inactive' };
  }
  if (!DOORS.includes(door)) {
    return { ok: false, reason: 'invalid_door' };
  }
  const hall = game.currentHall;
  if (!hall || hall.stunned) {
    game.feintArmed = false;
    return { ok: false, reason: 'hall_stunned' };
  }
  if (hall.boltedDoors.includes(door)) {
    game.feintArmed = false;
    return { ok: false, reason: 'already_bolted' };
  }
  if (game.feints <= 0) {
    game.feintArmed = false;
    return { ok: false, reason: 'no_feints' };
  }

  game.feintArmed = false;
  game.feints -= 1;
  game.frames = Math.max(0, game.frames - 1);
  game.predictor.feints.push(door);

  if (door === hall.predictedDoor) {
    // JACKPOT — Building slammed empty air and cracked its own breaker!
    game.backfires += 1;
    game.feints = Math.min(game.maxFeints, game.feints + 1);
    game.streak += 1;
    game.maxStreak = Math.max(game.maxStreak, game.streak);
    hall.boltedDoors.push(door);
    hall.baitedDoor = door;
    hall.stunned = true;

    const ev = {
      type: 'baited',
      hallIndex: hall.index,
      door,
      predictedDoor: hall.predictedDoor,
      reason: hall.reason,
      backfires: game.backfires,
      headline: game.backfires >= game.backfireTarget ? 'BREAKER BLOWN.' : 'BAITED.',
      note:
        game.backfires >= game.backfireTarget
          ? `Three false slams shattered the projector lens. Every gate ahead just flew open.`
          : `It bolted your shadow on ${DOOR_LABELS[door]} — Flash refunded (${game.backfires}/${game.backfireTarget} load). Pick either open door.`,
    };
    hall.actions.push(ev);
    game.lastEvent = ev;

    if (game.backfires >= game.backfireTarget) {
      finalizeRun(game, 'won', 'booth_cracked');
      return { ok: true, event: ev, state: getEscapeSnapshot(game) };
    }
    if (game.frames <= 0) {
      finalizeRun(game, 'lost', 'reel_burned');
      return { ok: true, event: ev, state: getEscapeSnapshot(game) };
    }
    return { ok: true, event: ev, state: getEscapeSnapshot(game) };
  }

  // Building ignored the decoy and locked its real target visibly.
  game.wastedFeints += 1;
  game.streak = 0;
  if (!hall.boltedDoors.includes(hall.predictedDoor)) {
    hall.boltedDoors.push(hall.predictedDoor);
  }
  hall.stunned = true;

  const ev = {
    type: 'feint_missed',
    hallIndex: hall.index,
    door,
    predictedDoor: hall.predictedDoor,
    reason: hall.reason,
    headline: 'SAW THROUGH IT.',
    note: `It didn't blink at ${DOOR_LABELS[door]} — its real bolt slammed ${DOOR_LABELS[hall.predictedDoor]} instead. (−1 Flash, −1 Frame.)`,
  };
  hall.actions.push(ev);
  game.lastEvent = ev;

  if (game.frames <= 0) {
    finalizeRun(game, 'lost', 'reel_burned');
  }
  return { ok: true, event: ev, state: getEscapeSnapshot(game) };
}

/**
 * Commit to stepping through `door`.
 */
export function stepDoor(game, door) {
  if (!game || game.status !== 'playing') {
    return { ok: false, reason: 'inactive' };
  }
  if (!DOORS.includes(door)) {
    return { ok: false, reason: 'invalid_door' };
  }
  const hall = game.currentHall;
  if (!hall || hall.boltedDoors.includes(door)) {
    return { ok: false, reason: 'already_bolted' };
  }

  game.feintArmed = false;
  game.frames = Math.max(0, game.frames - 1);

  if (!hall.stunned && door === hall.predictedDoor) {
    // SLAMMED — walked straight into the building's pre-committed bolt!
    game.fuses = Math.max(0, game.fuses - 1);
    game.hitsTaken += 1;
    game.streak = 0;
    hall.boltedDoors.push(door);
    hall.stunned = true; // Remaining 2 doors in this hall are guaranteed open.
    observeMove(game.predictor, door);

    const ev = {
      type: 'blocked',
      hallIndex: hall.index,
      door,
      predictedDoor: hall.predictedDoor,
      reason: hall.reason,
      fusesLeft: game.fuses,
      headline: game.fuses <= 0 ? 'SEALED IN.' : 'BOLTED.',
      note:
        game.fuses <= 0
          ? `It read ${DOOR_LABELS[door]} (${hall.reason}) and blew your last fuse.`
          : `It predicted ${DOOR_LABELS[door]} (${hall.reason}). −1 Fuse. Pick either remaining door.`,
    };
    hall.actions.push(ev);
    game.lastEvent = ev;

    if (game.fuses <= 0) {
      finalizeRun(game, 'lost', 'sealed_in');
    } else if (game.frames <= 0) {
      finalizeRun(game, 'lost', 'reel_burned');
    }
    return { ok: true, event: ev, state: getEscapeSnapshot(game) };
  }

  // CLEAR — slipped past the projector into the next hall!
  const wasPredicted = door === hall.predictedDoor;
  let cachePicked = null;
  if (hall.cache && !hall.cacheCollected && hall.cache.door === door) {
    hall.cacheCollected = true;
    game.cachesPicked += 1;
    cachePicked = hall.cache.type;
    if (cachePicked === 'fuse') {
      if (game.fuses < game.maxFuses) game.fuses += 1;
      else game.frames += 1; // Never waste a cache at full fuses.
    } else if (cachePicked === 'feint') {
      if (game.feints < game.maxFeints) game.feints += 1;
      else game.frames += 1;
    }
  }

  game.dodges += 1;
  if (!wasPredicted) {
    game.streak += 1;
    game.maxStreak = Math.max(game.maxStreak, game.streak);
  }
  hall.clearedDoor = door;
  observeMove(game.predictor, door);

  const ev = {
    type: 'clear',
    hallIndex: hall.index,
    door,
    predictedDoor: hall.predictedDoor,
    reason: hall.reason,
    cachePicked,
    wasStunned: hall.stunned,
    headline: hall.index >= game.totalHalls - 1 ? 'OUT.' : cachePicked ? 'CLEAR + CACHE.' : 'CLEAR.',
    note:
      hall.index >= game.totalHalls - 1
        ? `Street air. You beat the beam out of Hall 06.`
        : cachePicked
          ? `Clean slip through ${DOOR_LABELS[door]}. Grabbed +1 ${cachePicked === 'fuse' ? 'Fuse' : 'Flash'} (bolt fell on ${DOOR_LABELS[hall.predictedDoor]}).`
          : `Clean slip through ${DOOR_LABELS[door]}. The bolt missed on ${DOOR_LABELS[hall.predictedDoor]}.`,
  };
  hall.actions.push(ev);
  game.lastEvent = ev;
  game.hallHistory.push(hall);

  if (hall.index >= game.totalHalls - 1) {
    finalizeRun(game, 'won', 'escaped');
    return { ok: true, event: ev, state: getEscapeSnapshot(game) };
  }
  if (game.frames <= 0) {
    finalizeRun(game, 'lost', 'reel_burned');
    return { ok: true, event: ev, state: getEscapeSnapshot(game) };
  }

  game.hallIndex += 1;
  game.currentHall = buildHall(game, game.hallIndex);
  return { ok: true, event: ev, state: getEscapeSnapshot(game) };
}

/**
 * Return a safe UI snapshot without leaking raw future logic.
 * Exposes the diegetic lens tell (`focusDoor`, `confidence`, `tellLevel`) and
 * only reveals `boltedDoors` once slammed.
 */
export function getEscapeSnapshot(game) {
  if (!game) return null;
  const hall = game.currentHall;
  const finished = game.status !== 'playing';

  // Read-only past hall strip for visual pattern spotting (honest game memory).
  const trail = game.hallHistory.map((h) => ({
    index: h.index,
    name: h.name,
    predictedDoor: h.predictedDoor,
    clearedDoor: h.clearedDoor,
    baitedDoor: h.baitedDoor,
    boltedDoors: [...h.boltedDoors],
    hit: h.actions.some((a) => a.type === 'blocked'),
    baited: h.actions.some((a) => a.type === 'baited'),
    reason: h.reason,
  }));

  const currentScore = finished ? game.score : computeScore(game);
  const predictionHits = game.hitsTaken;
  const totalEvaluated = game.hitsTaken + game.dodges;
  const buildingReadPct =
    totalEvaluated > 0 ? Math.round((predictionHits / totalEvaluated) * 100) : 0;

  return {
    seed: game.seed,
    status: game.status,
    ending: game.ending,
    hallIndex: game.hallIndex,
    hallNumber: Math.min(game.totalHalls, game.hallIndex + 1),
    totalHalls: game.totalHalls,
    hallName: hall?.name || HALL_NAMES[game.hallIndex] || 'Exit',
    fuses: game.fuses,
    maxFuses: game.maxFuses,
    frames: game.frames,
    maxFrames: game.maxFrames,
    feints: game.feints,
    maxFeints: game.maxFeints,
    feintArmed: game.feintArmed,
    backfires: game.backfires,
    backfireTarget: game.backfireTarget,
    dodges: game.dodges,
    hitsTaken: game.hitsTaken,
    wastedFeints: game.wastedFeints,
    cachesPicked: game.cachesPicked,
    streak: game.streak,
    maxStreak: game.maxStreak,
    score: currentScore,
    bestScore: game.bestScore,
    buildingReadPct,
    hall: hall
      ? {
          index: hall.index,
          name: hall.name,
          boltedDoors: [...hall.boltedDoors],
          stunned: hall.stunned,
          baitedDoor: hall.baitedDoor,
          cache: hall.cache && !hall.cacheCollected ? { ...hall.cache } : null,
          // Diegetic lens tell: projector visibly lingers slightly brighter on the door it expects.
          tellDoor: hall.stunned ? null : hall.predictedDoor,
          tellLevel: hall.stunned ? 'none' : hall.tellLevel,
          tellConfidence: hall.stunned ? 0 : Number(hall.confidence.toFixed(2)),
          tellReason: hall.stunned ? null : hall.reason,
        }
      : null,
    lastEvent: game.lastEvent ? { ...game.lastEvent } : null,
    trail,
    summary: finished ? buildRunSummary(game, buildingReadPct) : null,
  };
}

function buildRunSummary(game, buildingReadPct) {
  if (game.ending === 'booth_cracked') {
    return {
      title: 'BOOTH CRACKED',
      subtitle: 'You turned the projector’s own bolts against it.',
      note: `${game.backfires} false slams shattered the booth breaker with ${game.frames} frames left on the reel.`,
    };
  }
  if (game.ending === 'escaped') {
    return {
      title: 'ESCAPED',
      subtitle: 'You made it to Street Exit ahead of the beam.',
      note:
        game.backfires > 0
          ? `Outsmarted the lens ${game.backfires}× and hit ${game.hitsTaken} locked shutter${game.hitsTaken === 1 ? '' : 's'} (building read: ${buildingReadPct}%).`
          : `Slipped past the shutters with ${game.fuses}/${game.maxFuses} fuses left. Next run, try baiting the beam 3× to blow the booth.`,
    };
  }
  if (game.ending === 'sealed_in') {
    const hallLabel = game.currentHall?.name || HALL_NAMES[game.hallIndex] || `Hall 0${game.hallIndex + 1}`;
    return {
      title: 'SEALED IN',
      subtitle: 'All three fuses blew against iron shutters.',
      note: `Stopped at Hall 0${game.hallIndex + 1} (${hallLabel}). Watch the warm lens reticle — then Feint (↓ / F) on that door to backfire the bolt.`,
    };
  }
  return {
    title: 'REEL BURNED',
    subtitle: 'The film ran out before the exit opened.',
    note: `Out of frames at Hall 0${game.hallIndex + 1}. Keep moving — missed feints and blocked doors burn frames fast.`,
  };
}

/**
 * Resolve a touch swipe vector into an Act I command ('L' | 'C' | 'R' | 'FEINT' | null).
 * @param {number} dx
 * @param {number} dy
 * @param {number} [threshold=34]
 */
export function resolveSwipeDirection(dx, dy, threshold = 34) {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.max(absX, absY) < threshold) return null;
  if (absX >= absY) {
    return dx < 0 ? 'L' : 'R';
  }
  return dy < 0 ? 'C' : 'FEINT';
}
