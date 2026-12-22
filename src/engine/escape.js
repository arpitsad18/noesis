/**
 * NOESIS — Act I: HOLD THE BEAM (Round 2 Headless Escape Engine)
 *
 * Pure ES2022 zero-DOM state machine for a short, replayable 6-hall tactical
 * escape played through a 35mm projector beam.
 *
 * Round 2 design changes:
 * - True habit-based predictor (`predictDoor`): learns favorite side, repeat
 *   stickiness, order-1 Markov transitions, drift/alternation, post-bolt
 *   reaction (flee vs retry vs shift), cache-chase rate, lens-dodge rate, and
 *   decoy-to-real offset.
 * - Noisy / sometimes-bluffing lens (`lensDoor` != `predictedDoor` on bluffs):
 *   starts noisy, gets sharper as it learns, and strategically bluffs once it
 *   sees the player blindly avoiding or trusting the lens.
 * - Real decoy costs: NO flash refund on bait; limited flashes (2 start, max 3
 *   via risky cache). Repeated or misread feints are ignored, bolting the decoy
 *   door while keeping a hidden re-bolt active on another door!
 * - Tighter risk: 2 Fuses (3 max), 9 Frames (modifier-adjusted), hitting a
 *   bolted door costs -1 Fuse AND -2 Frames. Bonus caches sit away from the
 *   safest door (on the hidden bolt or secondary read).
 * - Hall 06 ("The Return") mirrors Hall 01 using a forecast sealed right
 *   after Hall 01 (backed by real SHA-256 via `crypto.js` in async UI flow),
 *   changing the ending scene (`ESCAPED · UNREAD` vs `ESCAPED · ECHOED`).
 * - Seeded hall rotation + 5 run modifiers + S/A/B/C grade for replay pull.
 */

export const DOORS = Object.freeze(['L', 'C', 'R']);

export const DOOR_LABELS = Object.freeze({
  L: 'Left',
  C: 'Center',
  R: 'Right',
});

export const TOTAL_HALLS = 6;
export const START_FUSES = 2;
export const MAX_FUSES = 3;
export const START_FRAMES = 9;
export const START_FEINTS = 2;
export const MAX_FEINTS = 3;
export const BACKFIRE_TARGET = 3;
export const BLOCKED_FRAME_COST = 2;

export const MIDDLE_HALL_POOL = Object.freeze([
  'Coat Check',
  'Ticket Booth',
  'Projection Well',
  'Reel Vault',
  'Splice Alcove',
  'Fuse Closet',
  'Velvet Landing',
]);

export const RUN_MODIFIERS = Object.freeze([
  Object.freeze({
    id: 'standard_print',
    label: 'Standard Print',
    shortDesc: 'Balanced reel · 2 fuses · 9 frames · 2 flashes',
    fuseDelta: 0,
    frameDelta: 0,
    feintDelta: 0,
    scoreBonus: 0,
    bluffBias: 0,
    hideLowConfLens: false,
  }),
  Object.freeze({
    id: 'short_reel',
    label: 'Short Reel',
    shortDesc: 'Speed cut · −1 frame · +260 win bonus',
    fuseDelta: 0,
    frameDelta: -1,
    feintDelta: 0,
    scoreBonus: 260,
    bluffBias: 0,
    hideLowConfLens: false,
  }),
  Object.freeze({
    id: 'blind_lens',
    label: 'Blind Lens',
    shortDesc: 'Dim gate · lens hides when unsure · +1 frame',
    fuseDelta: 0,
    frameDelta: 1,
    feintDelta: 0,
    scoreBonus: 180,
    bluffBias: 0.06,
    hideLowConfLens: true,
  }),
  Object.freeze({
    id: 'static_gate',
    label: 'Static Gate',
    shortDesc: 'Aggressive bluffs · +1 starting flash',
    fuseDelta: 0,
    frameDelta: 0,
    feintDelta: 1,
    scoreBonus: 140,
    bluffBias: 0.14,
    hideLowConfLens: false,
  }),
  Object.freeze({
    id: 'second_take',
    label: 'Second Take',
    shortDesc: '+1 fuse · tighter 8-frame reel · sharp reads',
    fuseDelta: 1,
    frameDelta: -1,
    feintDelta: 0,
    scoreBonus: 120,
    bluffBias: 0.08,
    hideLowConfLens: false,
  }),
]);

export const ENDING_KEYS = Object.freeze([
  'escaped_unread',
  'escaped_echoed',
  'booth_cracked',
  'sealed_in',
  'reel_burned',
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

function buildHallNames(rng) {
  const pool = [...MIDDLE_HALL_POOL];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return ['Lobby Gate', pool[0], pool[1], pool[2], pool[3], 'The Return'];
}

function pickModifier(rng, modifierId = null) {
  if (modifierId) {
    const found = RUN_MODIFIERS.find((m) => m.id === modifierId);
    if (found) return found;
  }
  return RUN_MODIFIERS[Math.floor(rng() * RUN_MODIFIERS.length)];
}

function createPredictorState() {
  return {
    counts: emptyCounts(),
    transitions: {
      L: emptyCounts(),
      C: emptyCounts(),
      R: emptyCounts(),
    },
    moves: [],
    feints: [],
    // Behavior tracking across halls
    lastBoltDoor: null,
    postBoltAvoid: 0,
    postBoltRetry: 0,
    postBoltTotal: 0,
    lensObserved: 0,
    lensAvoided: 0,
    lensFollowed: 0,
    cacheOffered: 0,
    cacheChased: 0,
    feintOffsets: { '-2': 0, '-1': 0, 0: 0, 1: 0, 2: 0 },
    lastFeintDoor: null,
    lastPredicted: null,
    lastLensDoor: null,
    lastLensWasBluff: false,
    bluffsPlayed: 0,
    honestPlayed: 0,
    hallOneClearedDoor: null,
    hallOneBoltDoor: null,
  };
}

/**
 * Predict the player's next door choice strictly from observed habits plus
 * any available cache lure. Returns ranked probabilities, dominant door,
 * honest per-door reading notes, and whether the learning model is warm.
 */
export function predictDoor(predictor, hallIndex, cache = null, rng = Math.random, options = {}) {
  const scores = { L: 0.92, C: 1.0, R: 0.92 };
  const doorReasons = {
    L: 'Left default scan',
    C: 'Center default scan',
    R: 'Right default scan',
  };
  const modWarm = options.warmStart ? 0.35 : 0;
  let signalStrength = modWarm;

  if (hallIndex === 0 || predictor.moves.length === 0) {
    // Opening hall: mild Center prior with real seed variation (not fixed).
    scores.L = 0.85 + rng() * 0.45;
    scores.C = 1.18 + rng() * 0.42;
    scores.R = 0.85 + rng() * 0.45;
    doorReasons.C = 'Opening Center lean';
    doorReasons.L = 'Opening Left drift';
    doorReasons.R = 'Opening Right drift';
  } else {
    const moves = predictor.moves;
    const lastDoor = moves[moves.length - 1];
    const lastIdx = doorIndex(lastDoor);

    // 1. Decayed side preference (favorite door habit)
    const totalCount = predictor.counts.L + predictor.counts.C + predictor.counts.R;
    if (totalCount > 0) {
      signalStrength += Math.min(0.35, totalCount * 0.08);
      for (const d of DOORS) {
        const share = predictor.counts[d] / totalCount;
        scores[d] += share * 1.55;
        if (share >= 0.44) {
          doorReasons[d] = `Habit: favored ${DOOR_LABELS[d]}`;
        }
      }
    }

    // 2. Order-1 Markov transition from lastDoor
    const trans = predictor.transitions[lastDoor];
    const transTotal = trans.L + trans.C + trans.R;
    if (transTotal > 0) {
      signalStrength += Math.min(0.4, transTotal * 0.16);
      for (const d of DOORS) {
        if (trans[d] > 0) {
          scores[d] += (trans[d] / transTotal) * 2.15;
          doorReasons[d] = `Repeat after ${DOOR_LABELS[lastDoor]} → ${DOOR_LABELS[d]}`;
        }
      }
    }

    // 3. Repeat / drift / alternation pattern
    if (moves.length >= 2) {
      const prevDoor = moves[moves.length - 2];
      const prevIdx = doorIndex(prevDoor);
      const lastDelta = lastIdx - prevIdx;
      const projectedIdx = lastIdx + lastDelta;
      if (lastDelta === 0) {
        scores[lastDoor] += 1.05;
        signalStrength += 0.25;
        doorReasons[lastDoor] = `Repeat streak on ${DOOR_LABELS[lastDoor]}`;
      } else if (projectedIdx >= 0 && projectedIdx < DOORS.length) {
        const driftDoor = DOORS[projectedIdx];
        scores[driftDoor] += 0.92;
        signalStrength += 0.18;
        doorReasons[driftDoor] = `Drift line toward ${DOOR_LABELS[driftDoor]}`;
      } else if (prevDoor !== lastDoor) {
        scores[prevDoor] += 0.88;
        signalStrength += 0.18;
        doorReasons[prevDoor] = `Alternating back to ${DOOR_LABELS[prevDoor]}`;
      }
    } else {
      scores[lastDoor] += 0.42;
      doorReasons[lastDoor] = `Tested your ${DOOR_LABELS[lastDoor]} repeat`;
    }

    // 4. Reaction to the LAST bolt (flee vs retry)
    if (predictor.lastBoltDoor && predictor.postBoltTotal >= 1) {
      const avoidRatio = predictor.postBoltAvoid / predictor.postBoltTotal;
      const retryRatio = predictor.postBoltRetry / predictor.postBoltTotal;
      if (retryRatio >= 0.5 && retryRatio > avoidRatio) {
        scores[predictor.lastBoltDoor] += 0.88;
        signalStrength += 0.2;
        doorReasons[predictor.lastBoltDoor] = `Read your stubborn return to ${DOOR_LABELS[predictor.lastBoltDoor]}`;
      } else if (avoidRatio >= 0.6) {
        for (const d of DOORS) {
          if (d !== predictor.lastBoltDoor) {
            scores[d] += 0.44;
            if (!doorReasons[d].startsWith('Habit:') && !doorReasons[d].startsWith('Repeat')) {
              doorReasons[d] = `Fled ${DOOR_LABELS[predictor.lastBoltDoor]} after last bolt`;
            }
          }
        }
        signalStrength += 0.2;
      }
    }

    // 5. Lens reaction adaptation (catches players who blindly dodge OR trust the lens!)
    if (predictor.lensObserved >= 2 && predictor.lastLensDoor) {
      const avoidRate = predictor.lensAvoided / predictor.lensObserved;
      const followRate = predictor.lensFollowed / predictor.lensObserved;
      if (avoidRate >= 0.67) {
        // Player systematically flees the lens -> push bolt onto the non-lens side!
        for (const d of DOORS) {
          if (d !== predictor.lastLensDoor) {
            scores[d] += 0.72;
            doorReasons[d] = 'Countered your lens-dodging';
          }
        }
        signalStrength += 0.25;
      } else if (followRate >= 0.67) {
        scores[predictor.lastLensDoor] += 0.78;
        doorReasons[predictor.lastLensDoor] = 'Read you trusting the bluff';
        signalStrength += 0.25;
      }
    }

    // 6. Decoy-to-real offset tracking
    if (predictor.lastFeintDoor) {
      const bestOffset = Object.entries(predictor.feintOffsets).sort((a, b) => b[1] - a[1])[0];
      if (bestOffset && bestOffset[1] >= 1) {
        const offIdx = doorIndex(predictor.lastFeintDoor) + Number(bestOffset[0]);
        if (offIdx >= 0 && offIdx < DOORS.length) {
          const likelyReal = DOORS[offIdx];
          scores[likelyReal] += 0.65;
          doorReasons[likelyReal] = `Read your decoy shift from ${DOOR_LABELS[predictor.lastFeintDoor]}`;
          signalStrength += 0.16;
        }
      }
    }

    // 7. Returning Hall 06 echoes Hall 01 tendency softly when player has been consistent.
    if (hallIndex === TOTAL_HALLS - 1 && predictor.hallOneClearedDoor) {
      const h1 = predictor.hallOneClearedDoor;
      const repeatBias = predictor.counts[h1] / Math.max(1, totalCount);
      if (repeatBias >= 0.35) {
        scores[h1] += 0.7;
        doorReasons[h1] = `Echoed your Hall 01 step (${DOOR_LABELS[h1]})`;
      } else {
        for (const d of DOORS) {
          if (d !== h1) {
            scores[d] += 0.38;
            doorReasons[d] = `Bet you'd break from Hall 01 (${DOOR_LABELS[h1]})`;
          }
        }
      }
    }
  }

  // 8. Cache lure weight (stronger if player previously chased caches!)
  if (cache && DOORS.includes(cache.door)) {
    const chaseRate = predictor.cacheOffered > 0 ? predictor.cacheChased / predictor.cacheOffered : 0.45;
    scores[cache.door] += (cache.type === 'fuse' ? 0.56 : 0.4) * (0.65 + chaseRate * 0.9);
    doorReasons[cache.door] =
      predictor.cacheChased > 0
        ? `Chased the +${cache.type === 'fuse' ? 'Fuse' : 'Flash'} lure before`
        : `Bait lure (+${cache.type === 'fuse' ? 'Fuse' : 'Flash'})`;
  }

  // Small deterministic jitter to keep seeds lively without erasing learned habits.
  for (const d of DOORS) {
    scores[d] += rng() * 0.28;
  }

  const probabilities = normalizeProbs(scores);
  const ranked = [...DOORS].sort((a, b) => probabilities[b] - probabilities[a]);
  const predictedDoor = ranked[0];
  const learningLevel = clamp(signalStrength, 0, 1);
  const confidence = clamp(probabilities[predictedDoor] + learningLevel * 0.14, 0.34, 0.92);

  return {
    door: predictedDoor,
    ranked,
    probabilities,
    confidence,
    learningLevel,
    reason: doorReasons[predictedDoor] || 'Habit read',
  };
}

/**
 * Decide which door the visible red `LENS` reticle illuminates.
 * Early halls are noisy; as the projector learns the player (especially if the
 * player blindly dodges the lens!), it mixes real tells with strategic bluffs.
 */
export function selectLensDoor(prediction, predictor, hallIndex, modifier, rng) {
  // Base honesty rises slightly from Hall 01 noise as the lens warms up,
  // yet stays meaningfully imperfect so avoiding the lens is NEVER a free win.
  let honestProb = hallIndex === 0 ? 0.5 : 0.52 + prediction.learningLevel * 0.16;

  // If the player systematically dodges the lens, punish it with more bluffs!
  if (predictor.lensObserved >= 2) {
    const avoidRate = predictor.lensAvoided / predictor.lensObserved;
    const followRate = predictor.lensFollowed / predictor.lensObserved;
    if (avoidRate >= 0.65) {
      honestProb -= 0.24;
    } else if (followRate >= 0.65) {
      honestProb += 0.2;
    }
  }

  honestProb -= Number(modifier?.bluffBias || 0);
  honestProb = clamp(honestProb, 0.26, 0.74);

  const isHonest = rng() < honestProb;
  let lensDoor = prediction.door;
  if (!isHonest) {
    // Bluff onto one of the other two doors (preferring the 2nd-ranked door so it looks plausible).
    const decoys = prediction.ranked.slice(1);
    lensDoor = rng() < 0.68 ? decoys[0] : decoys[1];
  }

  // Blind Lens modifier hides the reticle on very low-confidence halls.
  const hidden = Boolean(modifier?.hideLowConfLens && hallIndex > 0 && prediction.confidence < 0.52 && rng() < 0.55);

  const tellLevel = hidden
    ? 'hidden'
    : hallIndex === 0
      ? 'faint'
      : prediction.confidence >= 0.62
        ? 'bright'
        : 'clear';

  return {
    lensDoor: hidden ? null : lensDoor,
    isBluff: !hidden && lensDoor !== prediction.door,
    honestProb: Number(honestProb.toFixed(2)),
    tellLevel,
  };
}

function observeMove(predictor, door, hall) {
  const prev = predictor.moves.length > 0 ? predictor.moves[predictor.moves.length - 1] : null;
  for (const d of DOORS) {
    predictor.counts[d] *= 0.85;
  }
  predictor.counts[door] += 1;

  if (prev) {
    predictor.transitions[prev][door] += 1;
  }

  // Track reaction to the PREVIOUS hall's bolt
  if (predictor.lastBoltDoor) {
    predictor.postBoltTotal += 1;
    if (door === predictor.lastBoltDoor) predictor.postBoltRetry += 1;
    else predictor.postBoltAvoid += 1;
  }
  predictor.lastBoltDoor = hall?.predictedDoor || null;

  // Track lens dodging vs trusting (only when lens was visible and hall wasn't already stunned!)
  if (hall && hall.lensDoor && !hall.hadFeintMiss && !hall.baitedDoor && !hall.hadBlockedHit) {
    predictor.lensObserved += 1;
    if (door === hall.lensDoor) predictor.lensFollowed += 1;
    else predictor.lensAvoided += 1;
  }

  // Track cache greed
  if (hall?.cache) {
    predictor.cacheOffered += 1;
    if (hall.cache.door === door) predictor.cacheChased += 1;
  }

  // Track decoy-to-real offset if player feinted earlier in this hall
  if (hall?.feintMissedDoor) {
    const offset = String(doorIndex(door) - doorIndex(hall.feintMissedDoor));
    predictor.feintOffsets[offset] = (predictor.feintOffsets[offset] || 0) + 1;
    predictor.lastFeintDoor = hall.feintMissedDoor;
  }

  predictor.moves.push(door);
}

/**
 * Place bonus cache strictly AWAY from the safest (lowest-probability) door,
 * creating a real gamble (~42% on the hidden bolt, ~58% on secondary read).
 */
function generateCacheForHall(hallIndex, rankedDoors, fuses, feints, rng) {
  if (hallIndex === 0 || hallIndex >= TOTAL_HALLS - 1) return null;
  if (rng() > 0.78) return null;

  const [boltDoor, secondaryDoor] = rankedDoors;
  const door = rng() < 0.42 ? boltDoor : secondaryDoor;
  const wantsFuse = fuses < MAX_FUSES && (fuses <= 1 || rng() < 0.42);
  const type = wantsFuse ? 'fuse' : feints < MAX_FEINTS ? 'feint' : 'fuse';
  return {
    door,
    type,
    isOnBolt: door === boltDoor,
  };
}

function buildHall(game, hallIndex) {
  const warmStart = game.modifier.id === 'second_take';
  const basePred = predictDoor(game.predictor, hallIndex, null, game.rng, { warmStart });
  const cache = generateCacheForHall(hallIndex, basePred.ranked, game.fuses, game.feints, game.rng);
  const finalPred = cache
    ? predictDoor(game.predictor, hallIndex, cache, () => 0.14, { warmStart })
    : basePred;
  const lens = selectLensDoor(finalPred, game.predictor, hallIndex, game.modifier, game.rng);

  if (lens.lensDoor) {
    if (lens.isBluff) game.predictor.bluffsPlayed += 1;
    else game.predictor.honestPlayed += 1;
  }
  game.predictor.lastPredicted = finalPred.door;
  game.predictor.lastLensDoor = lens.lensDoor;
  game.predictor.lastLensWasBluff = lens.isBluff;

  return {
    index: hallIndex,
    name: game.hallNames[hallIndex] || `Hall 0${hallIndex + 1}`,
    isReturnHall: hallIndex === TOTAL_HALLS - 1,
    predictedDoor: finalPred.door,
    rankedDoors: finalPred.ranked,
    probabilities: finalPred.probabilities,
    confidence: finalPred.confidence,
    reason: finalPred.reason,
    lensDoor: lens.lensDoor,
    lensIsBluff: lens.isBluff,
    // A false beam over the previous bolt leaves a double exposure.
    doubleImage: lens.isBluff && lens.lensDoor === game.hallHistory.at(-1)?.predictedDoor,
    lensHonestProb: lens.honestProb,
    tellLevel: lens.tellLevel,
    cache,
    cacheCollected: false,
    boltedDoors: [],
    stunned: false,
    hadBlockedHit: false,
    hadFeintMiss: false,
    feintMissedDoor: null,
    baitedDoor: null,
    clearedDoor: null,
    actions: [],
  };
}

// A seeded opening wager, independent of the adaptive door predictor.
function buildReturnForecast(game, hallOneDoor, hallOneBolt) {
  // Forecast whether player repeats their Hall 01 door or breaks away on Hall 06.
  const willBreak = hallOneDoor === 'C' ? game.rng() < 0.62 : game.rng() < 0.55;
  const forecastMode = willBreak ? 'break' : 'repeat';
  const summary =
    forecastMode === 'repeat'
      ? `Opening guess — you'd return to ${DOOR_LABELS[hallOneDoor]} at Hall 06.`
      : `Opening guess — you'd break away from ${DOOR_LABELS[hallOneDoor]} at Hall 06.`;
  return {
    hallOneDoor,
    hallOneBolt,
    mode: forecastMode,
    summary,
    sealStatus: 'pending',
    algorithm: 'SHA-256',
    hash: null,
    salt: null,
    payload: {
      seed: game.seed,
      hallOneDoor,
      hallOneBolt,
      mode: forecastMode,
      createdAt: 'hall-01',
      target: 'hall-06-cleared-door',
    },
    verified: null,
    revealed: false,
    matched: null,
  };
}

/**
 * Attach a real Web Crypto SHA-256 commitment hash/salt to the Hall 06 forecast.
 * @param {object} game
 * @param {{ hash: string, salt: string, payload: object }} commitment
 */
export function attachReturnSeal(game, commitment) {
  if (!game?.returnForecast || !commitment?.hash) return;
  game.returnForecast.hash = commitment.hash;
  game.returnForecast.salt = commitment.salt;
  game.returnForecast.verified = null;
  game.returnForecast.sealStatus = 'checking';
}

/**
 * Resolve the Hall 06 forecast only on clearing Hall 06, matching the Hall 01 rule.
 */
function resolveReturnForecast(game, chosenDoor) {
  const rf = game.returnForecast;
  if (!rf || rf.revealed) return;
  const repeated = chosenDoor === rf.hallOneDoor;
  const matched = rf.mode === 'repeat' ? repeated : !repeated;
  rf.revealed = true;
  rf.actualDoor = chosenDoor;
  rf.repeated = repeated;
  rf.matched = matched;
  rf.verdict = matched
    ? 'FORECAST HELD'
    : 'FORECAST BROKEN';
  rf.detail = repeated
    ? `You cleared Lobby Gate via ${DOOR_LABELS[rf.hallOneDoor]}. You cleared The Return via ${DOOR_LABELS[chosenDoor]} again.`
    : `You cleared Lobby Gate via ${DOOR_LABELS[rf.hallOneDoor]}. You cleared The Return via ${DOOR_LABELS[chosenDoor]}.`;
}

/**
 * Create a fresh playable Act I Escape run.
 * @param {{ seed?: number, bestScore?: number, modifierId?: string, unlockedEndings?: string[] }} [options]
 */
export function createEscapeRun(options = {}) {
  const seed = Number.isFinite(Number(options.seed)) ? Math.floor(Number(options.seed)) : randomSeed();
  const rng = createSeededRng(seed);
  const modifier = pickModifier(rng, options.modifierId || null);
  const hallNames = buildHallNames(rng);

  const startFuses = clamp(START_FUSES + modifier.fuseDelta, 1, MAX_FUSES);
  const startFrames = clamp(START_FRAMES + modifier.frameDelta, 6, 12);
  const startFeints = clamp(START_FEINTS + modifier.feintDelta, 1, MAX_FEINTS);

  const game = {
    seed,
    rng,
    modifier,
    modifierId: options.modifierId || null,
    hallNames,
    status: 'playing', // 'playing' | 'won' | 'lost'
    ending: null, // 'escaped_unread' | 'escaped_echoed' | 'booth_cracked' | 'sealed_in' | 'reel_burned'
    hallIndex: 0,
    totalHalls: TOTAL_HALLS,
    fuses: startFuses,
    maxFuses: MAX_FUSES,
    startFuses,
    frames: startFrames,
    maxFrames: startFrames,
    feints: startFeints,
    maxFeints: MAX_FEINTS,
    backfires: 0,
    backfireTarget: BACKFIRE_TARGET,
    feintArmed: false,
    dodges: 0,
    hitsTaken: 0,
    wastedFeints: 0,
    ignoredFeints: 0,
    cachesPicked: 0,
    streak: 0,
    maxStreak: 0,
    predictor: createPredictorState(),
    returnForecast: null,
    hallHistory: [],
    currentHall: null,
    lastEvent: null,
    score: 0,
    grade: null,
    bestScore: Math.max(0, Number(options.bestScore) || 0),
    unlockedEndings: Array.isArray(options.unlockedEndings) ? [...options.unlockedEndings] : [],
    startedAt: Date.now(),
    endedAt: null,
  };

  game.currentHall = buildHall(game, 0);
  return game;
}

/**
 * Toggle or set whether the player's next door selection throws a decoy strobe.
 */
export function toggleFeint(game, forceState) {
  if (!game || game.status !== 'playing') {
    return { ok: false, armed: false, reason: 'inactive' };
  }
  const hall = game.currentHall;
  if (!hall || hall.stunned || hall.hadFeintMiss) {
    game.feintArmed = false;
    return { ok: false, armed: false, reason: 'hall_unavailable' };
  }
  const next = typeof forceState === 'boolean' ? forceState : !game.feintArmed;
  if (next && game.feints <= 0) {
    game.feintArmed = false;
    return { ok: false, armed: false, reason: 'no_feints' };
  }
  game.feintArmed = next;
  return { ok: true, armed: game.feintArmed };
}

function computeGrade(game) {
  if (game.status !== 'won') return 'C';
  if (game.score >= 1650 || game.ending === 'booth_cracked' || game.ending === 'escaped_unread' && game.hitsTaken === 0) {
    return 'S';
  }
  if (game.score >= 1200 || game.ending === 'escaped_unread') return 'A';
  return 'B';
}

export function computeScore(game) {
  const won = game.status === 'won';
  const base =
    game.ending === 'booth_cracked'
      ? 760
      : game.ending === 'escaped_unread'
        ? 640
        : game.ending === 'escaped_echoed'
          ? 480
          : game.hallIndex * 65;
  const total =
    base +
    (won ? Number(game.modifier?.scoreBonus || 0) : 0) +
    game.backfires * 190 +
    game.dodges * 100 +
    (won ? game.fuses * 120 + game.frames * 45 : 0) +
    game.maxStreak * 60 +
    game.cachesPicked * 95 -
    game.wastedFeints * 55;
  return Math.max(0, Math.round(total));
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
  game.grade = computeGrade(game);
  if (game.score > game.bestScore) {
    game.bestScore = game.score;
  }
  if (ending && !game.unlockedEndings.includes(ending)) {
    game.unlockedEndings.push(ending);
  }
}

/**
 * Commit an action at `door` ('L' | 'C' | 'R').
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
 * Round 2 rules:
 * - NO flash refund (spending a flash is a real finite decision!).
 * - Building can IGNORE repeated feints (after baiting once, it learns!).
 * - On a missed OR ignored feint: decoy burns (-1 Flash, -1 Frame), the decoy
 *   door bolts shut, and the building RE-BOLTS a hidden lock on one of the two
 *   remaining doors — shrinking your choices without revealing the safe door!
 */
export function feintDoor(game, door) {
  if (!game || game.status !== 'playing') {
    return { ok: false, reason: 'inactive' };
  }
  if (!DOORS.includes(door)) {
    return { ok: false, reason: 'invalid_door' };
  }
  const hall = game.currentHall;
  if (!hall || hall.stunned || hall.hadFeintMiss) {
    game.feintArmed = false;
    return { ok: false, reason: 'hall_unavailable' };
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
  game.predictor.lastFeintDoor = door;

  // Chance the building ignores even an on-target decoy rises after repeated feints!
  const priorFeints = game.predictor.feints.length - 1;
  const ignoreChance = priorFeints === 0 ? 0.08 : priorFeints === 1 ? 0.34 : 0.56;
  const fellForDecoy = door === hall.predictedDoor && game.rng() >= ignoreChance;

  if (fellForDecoy) {
    // JACKPOT — NO flash refund, real resource spent to crack the breaker!
    game.backfires += 1;
    game.streak += 1;
    game.maxStreak = Math.max(game.maxStreak, game.streak);
    hall.boltedDoors.push(door);
    hall.baitedDoor = door;
    hall.stunned = true;

    const cracked = game.backfires >= game.backfireTarget;
    const ev = {
      type: 'baited',
      hallIndex: hall.index,
      door,
      predictedDoor: hall.predictedDoor,
      lensDoor: hall.lensDoor,
      lensIsBluff: hall.lensIsBluff,
      reason: hall.reason,
      backfires: game.backfires,
      headline: cracked ? 'BREAKER BLOWN.' : 'BAITED.',
      note: cracked
        ? 'Three false slams shattered the projector lens. Every gate ahead just flew open.'
        : `It bolted your decoy on ${DOOR_LABELS[door]} (Load ${game.backfires}/${game.backfireTarget}). Flash spent — pick either open door.`,
    };
    hall.actions.push(ev);
    game.lastEvent = ev;

    if (cracked) {
      finalizeRun(game, 'won', 'booth_cracked');
      return { ok: true, event: ev, state: getEscapeSnapshot(game) };
    }
    if (game.frames <= 0) {
      finalizeRun(game, 'lost', 'reel_burned');
      return { ok: true, event: ev, state: getEscapeSnapshot(game) };
    }
    return { ok: true, event: ev, state: getEscapeSnapshot(game) };
  }

  // MISSED OR IGNORED — decoy burns the door it hit, and the building quietly re-bolts another!
  const wasIgnored = door === hall.predictedDoor;
  if (wasIgnored) game.ignoredFeints += 1;
  game.wastedFeints += 1;
  game.streak = 0;
  hall.hadFeintMiss = true;
  hall.feintMissedDoor = door;
  hall.boltedDoors.push(door);

  // Re-bolt onto one of the remaining 2 open doors (hidden — no free radar!).
  const remaining = DOORS.filter((d) => !hall.boltedDoors.includes(d));
  if (remaining.length >= 1) {
    // Prefer the door the predictor expects next, keeping it deterministic & fair.
    const nextLock = remaining.includes(hall.predictedDoor) && !wasIgnored
      ? hall.predictedDoor
      : remaining[Math.floor(game.rng() * remaining.length)];
    hall.predictedDoor = nextLock;
    hall.reason = wasIgnored
      ? `Ignored your decoy; re-bolted behind the curtain`
      : `Shifted lock after wasted decoy on ${DOOR_LABELS[door]}`;
  }
  hall.lensDoor = null; // Lens flickers dark after a burned decoy!
  hall.tellLevel = 'hidden';

  const ev = {
    type: 'feint_missed',
    hallIndex: hall.index,
    door,
    predictedDoor: hall.predictedDoor,
    wasIgnored,
    reason: hall.reason,
    headline: wasIgnored ? 'IGNORED.' : 'DECOY BURNED.',
    note: wasIgnored
      ? `It stopped buying that trick. ${DOOR_LABELS[door]} bolted shut — and it shifted its lock onto one of the two left. (−1 Flash, −1 Frame)`
      : `Decoy missed. ${DOOR_LABELS[door]} slammed shut — one of the two remaining doors is still bolted. (−1 Flash, −1 Frame)`,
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

  if (!hall.stunned && door === hall.predictedDoor) {
    // SLAMMED — walked straight into the building's pre-committed bolt!
    game.frames = Math.max(0, game.frames - BLOCKED_FRAME_COST);
    game.fuses = Math.max(0, game.fuses - 1);
    game.hitsTaken += 1;
    game.streak = 0;
    hall.hadBlockedHit = true;
    hall.boltedDoors.push(door);
    hall.stunned = true; // Remaining unbolted door(s) stay open.
    observeMove(game.predictor, door, hall);

    const ev = {
      type: 'blocked',
      hallIndex: hall.index,
      door,
      predictedDoor: hall.predictedDoor,
      lensDoor: hall.lensDoor,
      lensIsBluff: hall.lensIsBluff,
      reason: hall.reason,
      fusesLeft: game.fuses,
      headline: game.fuses <= 0 ? 'SEALED IN.' : game.frames <= 0 ? 'REEL BURNED.' : 'BOLTED.',
      note:
        game.fuses <= 0
          ? `${DOOR_LABELS[door]} slammed shut — last fuse blown.`
          : game.frames <= 0
            ? `${DOOR_LABELS[door]} slammed shut — burned your last frames.`
            : `${DOOR_LABELS[door]} slammed shut (−1 Fuse, −${BLOCKED_FRAME_COST} Frames). Remaining door${DOORS.filter((d) => !hall.boltedDoors.includes(d)).length === 1 ? ' is' : 's are'} open.`,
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

  // CLEAR — slipped through!
  game.frames = Math.max(0, game.frames - 1);

  let cachePicked = null;
  let frameRefunded = false;
  if (hall.cache && !hall.cacheCollected && hall.cache.door === door) {
    hall.cacheCollected = true;
    game.cachesPicked += 1;
    cachePicked = hall.cache.type;
    if (cachePicked === 'fuse') {
      if (game.fuses < game.maxFuses) game.fuses += 1;
      else frameRefunded = true;
    } else if (cachePicked === 'feint') {
      if (game.feints < game.maxFeints) game.feints += 1;
      else frameRefunded = true;
    }
    if (frameRefunded) game.frames += 1;
  }

  game.dodges += 1;
  if (!hall.hadBlockedHit) {
    game.streak += 1;
    game.maxStreak = Math.max(game.maxStreak, game.streak);
  }
  hall.clearedDoor = door;
  observeMove(game.predictor, door, hall);

  // Seal the Hall 06 returning forecast right after leaving Hall 01!
  let sealedNow = false;
  if (hall.index === 0) {
    game.predictor.hallOneClearedDoor = door;
    game.predictor.hallOneBoltDoor = hall.predictedDoor;
    game.returnForecast = buildReturnForecast(game, door, hall.predictedDoor);
    sealedNow = true;
  }

  // Fix #5: honest, context-accurate clear message (NEVER "bolt missed" if you walked into it!)
  let note;
  const bluffTag = hall.lensIsBluff && hall.lensDoor && !hall.doubleImage ? ' The red lens was a bluff.' : '';
  if (hall.isReturnHall) {
    resolveReturnForecast(game, door);
    note = game.returnForecast?.matched
      ? `Street air — though my opening guess held.`
      : `Street air — and you broke my opening guess.`;
  } else if (hall.hadBlockedHit) {
    note = `Pushed through ${DOOR_LABELS[door]} after taking the slam on ${DOOR_LABELS[hall.predictedDoor]}.`;
  } else if (hall.baitedDoor) {
    note = `Slipped out ${DOOR_LABELS[door]} while the bolt held your decoy on ${DOOR_LABELS[hall.baitedDoor]}.`;
  } else if (hall.hadFeintMiss) {
    note = `Through ${DOOR_LABELS[door]} after burning a decoy on ${DOOR_LABELS[hall.feintMissedDoor]}.`;
  } else {
    note = `Clean slip through ${DOOR_LABELS[door]}. Real bolt fell on ${DOOR_LABELS[hall.predictedDoor]}.${bluffTag}`;
  }
  if (hall.doubleImage && hall.lensDoor) note += ' Double image — the lit door was safe.';
  if (cachePicked) {
    note += frameRefunded ? ' Full cache — recovered 1 Frame.' : ` Grabbed +1 ${cachePicked === 'fuse' ? 'Fuse' : 'Flash'}.`;
  }

  const ev = {
    type: 'clear',
    hallIndex: hall.index,
    door,
    predictedDoor: hall.predictedDoor,
    lensDoor: hall.lensDoor,
    lensIsBluff: hall.lensIsBluff,
    reason: hall.reason,
    cachePicked,
    wasStunned: hall.stunned,
    hadBlockedHit: hall.hadBlockedHit,
    sealedForecastNow: sealedNow,
    headline: hall.isReturnHall
      ? game.returnForecast?.matched
        ? 'OUT · ECHOED.'
        : 'OUT · UNREAD.'
      : cachePicked
        ? 'CLEAR + CACHE.'
        : 'CLEAR.',
    note,
  };
  hall.actions.push(ev);
  game.lastEvent = ev;
  game.hallHistory.push(hall);

  if (hall.isReturnHall) {
    const ending = game.returnForecast?.matched ? 'escaped_echoed' : 'escaped_unread';
    finalizeRun(game, 'won', ending);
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
 * Return a safe UI snapshot. During play, exposes only the noisy `lensDoor`
 * (never the hidden `predictedDoor`!). Full trail & reads unlock at end.
 */
export function getEscapeSnapshot(game) {
  if (!game) return null;
  const hall = game.currentHall;
  const finished = game.status !== 'playing';

  const trail = game.hallHistory.map((h) => ({
    index: h.index,
    name: h.name,
    predictedDoor: h.predictedDoor,
    lensDoor: h.lensDoor,
    lensIsBluff: h.lensIsBluff,
    clearedDoor: h.clearedDoor,
    baitedDoor: h.baitedDoor,
    boltedDoors: [...h.boltedDoors],
    hit: h.hadBlockedHit,
    baited: Boolean(h.baitedDoor),
    feintMissed: h.hadFeintMiss,
    reason: h.reason,
  }));

  const currentScore = finished ? game.score : computeScore(game);
  const totalEvaluated = game.hitsTaken + game.dodges;
  const buildingReadPct =
    totalEvaluated > 0 ? Math.round((game.hitsTaken / totalEvaluated) * 100) : 0;

  return {
    seed: game.seed,
    modifier: {
      id: game.modifier.id,
      label: game.modifier.label,
      shortDesc: game.modifier.shortDesc,
      scoreBonus: game.modifier.scoreBonus,
    },
    status: game.status,
    ending: game.ending,
    grade: finished ? game.grade : null,
    hallIndex: game.hallIndex,
    hallNumber: Math.min(game.totalHalls, game.hallIndex + 1),
    totalHalls: game.totalHalls,
    hallName: hall?.name || game.hallNames[game.hallIndex] || 'Exit',
    isReturnHall: Boolean(hall?.isReturnHall),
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
    ignoredFeints: game.ignoredFeints,
    cachesPicked: game.cachesPicked,
    streak: game.streak,
    maxStreak: game.maxStreak,
    score: currentScore,
    bestScore: game.bestScore,
    unlockedEndings: [...game.unlockedEndings],
    buildingReadPct,
    returnForecast: game.returnForecast
      ? {
          hallOneDoor: game.returnForecast.hallOneDoor,
          hallOneBolt: game.returnForecast.hallOneBolt,
          revealed: game.returnForecast.revealed,
          matched: game.returnForecast.matched,
          repeated: game.returnForecast.repeated,
          verdict: game.returnForecast.verdict || null,
          summary: game.returnForecast.revealed ? game.returnForecast.summary : null,
          detail: game.returnForecast.revealed ? game.returnForecast.detail : null,
          hash: game.returnForecast.hash || null,
          salt: game.returnForecast.revealed ? game.returnForecast.salt : null,
          payload: game.returnForecast.revealed ? game.returnForecast.payload : null,
          algorithm: game.returnForecast.algorithm,
          sealStatus: game.returnForecast.sealStatus,
          verified: game.returnForecast.verified,
        }
      : null,
    hall: hall
      ? {
          index: hall.index,
          name: hall.name,
          isReturnHall: hall.isReturnHall,
          boltedDoors: [...hall.boltedDoors],
          stunned: hall.stunned,
          baitedDoor: hall.baitedDoor,
          cache: hall.cache && !hall.cacheCollected ? { door: hall.cache.door, type: hall.cache.type } : null,
          doubleImage: Boolean(hall.doubleImage && hall.lensDoor && !hall.stunned),
          hadFeintMiss: hall.hadFeintMiss,
          // Diegetic noisy lens reticle (may be a bluff or hidden on Blind Lens!)
          tellDoor: hall.stunned ? null : hall.lensDoor,
          tellLevel: hall.stunned ? 'none' : hall.tellLevel,
          tellConfidence: hall.stunned ? 0 : Number(hall.confidence.toFixed(2)),
          echoDoor: hall.isReturnHall ? game.predictor.hallOneClearedDoor : null,
          echoBolt: hall.isReturnHall ? game.predictor.hallOneBoltDoor : null,
        }
      : null,
    lastEvent: game.lastEvent?.type === 'feint_missed' && !finished
      ? { ...game.lastEvent, predictedDoor: undefined }
      : game.lastEvent ? { ...game.lastEvent } : null,
    trail,
    reads: finished
      ? trail.map((t) => ({
          hall: t.index + 1,
          name: t.name,
          read: t.reason,
          bluff: Boolean(t.lensIsBluff && t.lensDoor),
          hit: t.hit,
          baited: t.baited,
        }))
      : [],
    summary: finished ? buildRunSummary(game, buildingReadPct) : null,
  };
}

function buildRunSummary(game, buildingReadPct) {
  const hallLabel = game.currentHall?.name || game.hallNames[game.hallIndex] || `Hall 0${game.hallIndex + 1}`;
  if (game.ending === 'booth_cracked') {
    return {
      title: 'BOOTH CRACKED',
      subtitle: 'Three false slams shattered the projector glass.',
      note: `Turned the building's locks against itself with ${game.frames} frames left on ${game.modifier.label}.`,
    };
  }
  if (game.ending === 'escaped_unread') {
    return {
      title: 'ESCAPED · UNREAD',
      subtitle: 'You beat the beam — and broke the Hall 01 forecast.',
      note: `Slipped out with ${game.fuses}/${game.maxFuses} fuses and ${game.frames} frames left. Steps blocked: ${buildingReadPct}%.`,
    };
  }
  if (game.ending === 'escaped_echoed') {
    return {
      title: 'ESCAPED · ECHOED',
      subtitle: 'You made the street — my opening guess held.',
      note: `Reached exit with ${game.fuses}/${game.maxFuses} fuses left, and the exit matched my wager.`,
    };
  }
  if (game.ending === 'sealed_in') {
    return {
      title: 'SEALED IN',
      subtitle: 'Every fuse blew before the exit opened.',
      note: `Stopped at Hall 0${game.hallIndex + 1} (${hallLabel}). Below is what the projector thought you would do on each hall.`,
    };
  }
  return {
    title: 'REEL BURNED',
    subtitle: 'The film ran out in the dark.',
    note: `Stopped at Hall 0${game.hallIndex + 1} (${hallLabel}). Below is where each frame went — and how the lens read you.`,
  };
}

/**
 * Resolve a swipe vector into an Act I command ('L' | 'C' | 'R' | 'FEINT' | null).
 */
export function resolveSwipeDirection(dx, dy, threshold = 48) {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.max(absX, absY) < Math.max(threshold, Math.min(absX, absY) * 1.6)) return null;
  if (absX >= absY) {
    return dx < 0 ? 'L' : 'R';
  }
  return dy < 0 ? 'C' : 'FEINT';
}
