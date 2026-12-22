/**
 * Self-normalized behavioral telemetry tracker.
 * Uses the player's own rolling median and MAD (median absolute deviation)
 * for latency normalization instead of hard-coded timing thresholds.
 */

const ROLLING_WINDOW = 30;
const MAX_INTERACTIONS = 160;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function computeMedian(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeMAD(values, median = computeMedian(values)) {
  if (!values.length) return 0;
  const deviations = values.map((v) => Math.abs(v - median));
  return computeMedian(deviations);
}

function computeLatencyStats(windowValues, currentLatency) {
  const sampleCount = windowValues.length;
  if (sampleCount === 0) {
    return {
      median: currentLatency,
      mad: 0,
      zScore: 0,
      normalizedLatency: 0.5,
      isSlow: false,
      isFast: false,
      calibrated: false,
      sampleCount: 0,
    };
  }

  const median = computeMedian(windowValues);
  const mad = computeMAD(windowValues, median);
  // 1.4826 scales MAD to be consistent with normal std; 0.6745 = 1 / 1.4826.
  // Use a proportional floor only until real spread is observed across samples.
  const fallbackScale = Math.max(120, median * 0.22);
  const robustScale = mad > 0 ? mad / 0.6745 : fallbackScale;
  const zScore = (currentLatency - median) / Math.max(1, robustScale);
  const normalizedLatency = clamp01(1 / (1 + Math.exp(-zScore * 0.85)));

  return {
    median,
    mad,
    zScore,
    normalizedLatency,
    isSlow: sampleCount >= 3 && zScore >= 1.15,
    isFast: sampleCount >= 3 && zScore <= -1.15,
    calibrated: sampleCount >= 4,
    sampleCount,
  };
}

/**
 * Creates a fresh telemetry store.
 */
export function createTelemetry(seed = null) {
  return {
    interactions: Array.isArray(seed?.interactions) ? seed.interactions.map((x) => ({ ...x })) : [],
    latencies: Array.isArray(seed?.latencies) ? seed.latencies.filter(Number.isFinite) : [],
    framingObservations: Array.isArray(seed?.framingObservations)
      ? seed.framingObservations.map((x) => ({ ...x }))
      : [],
    framingPairs: Array.isArray(seed?.framingPairs) ? seed.framingPairs.map((x) => ({ ...x })) : [],
    predictionOutcomes: Array.isArray(seed?.predictionOutcomes)
      ? seed.predictionOutcomes.map((x) => ({ ...x }))
      : [],
    glassBoxVisits: Math.max(0, Math.floor(Number(seed?.glassBoxVisits) || 0)),
    prologue: seed?.prologue
      ? {
          waitMs: Math.max(0, Number(seed.prologue.waitMs) || 0),
          pointerDistance: Math.max(0, Number(seed.prologue.pointerDistance) || 0),
          recorded: Boolean(seed.prologue.recorded),
        }
      : { waitMs: 0, pointerDistance: 0, recorded: false },
  };
}

/**
 * Records a user interaction normalized against the player's own rolling latency baseline.
 */
export function recordInteraction(
  telemetry,
  {
    encounterId = null,
    type = 'unknown',
    latencyMs = null,
    hoverChanges = 0,
    pathDirectness = 1,
    visitedGlassBox = false,
    rawMeta = null,
  } = {},
) {
  const validLatency =
    latencyMs !== null && latencyMs !== undefined && Number.isFinite(Number(latencyMs))
      ? Math.max(0, Number(latencyMs))
      : null;

  const priorWindow = telemetry.latencies.slice(-ROLLING_WINDOW);
  const latencyStats =
    validLatency !== null
      ? computeLatencyStats(priorWindow, validLatency)
      : {
          median: priorWindow.length ? computeMedian(priorWindow) : 0,
          mad: priorWindow.length ? computeMAD(priorWindow) : 0,
          zScore: 0,
          normalizedLatency: 0.5,
          isSlow: false,
          isFast: false,
          calibrated: priorWindow.length >= 4,
          sampleCount: priorWindow.length,
        };

  if (validLatency !== null) {
    telemetry.latencies.push(validLatency);
    if (telemetry.latencies.length > MAX_INTERACTIONS) {
      telemetry.latencies.shift();
    }
  }

  const safeHovers = Math.max(0, Number(hoverChanges) || 0);
  const safeDirectness = clamp01(
    pathDirectness === null || pathDirectness === undefined ? 1 : Number(pathDirectness),
  );
  const hoverComponent = clamp01(safeHovers / 6);
  const indirectComponent = 1 - safeDirectness;
  const latencyWeight = priorWindow.length >= 2 && validLatency !== null ? 0.32 : 0.14;
  const remaining = 1 - latencyWeight;
  const hesitationScore = clamp01(
    latencyWeight * latencyStats.normalizedLatency +
      remaining * 0.58 * hoverComponent +
      remaining * 0.42 * indirectComponent,
  );

  if (visitedGlassBox) {
    telemetry.glassBoxVisits += 1;
  }

  const entry = {
    encounterId: encounterId !== null ? String(encounterId) : null,
    type: String(type),
    latencyMs: validLatency,
    latencyMedianMs: latencyStats.median,
    latencyMadMs: latencyStats.mad,
    latencyZ: Number(latencyStats.zScore.toFixed(4)),
    normalizedLatency: Number(latencyStats.normalizedLatency.toFixed(4)),
    isSlow: latencyStats.isSlow,
    isFast: latencyStats.isFast,
    calibrated: latencyStats.calibrated,
    hoverChanges: safeHovers,
    pathDirectness: Number(safeDirectness.toFixed(4)),
    hesitationScore: Number(hesitationScore.toFixed(4)),
    visitedGlassBox: Boolean(visitedGlassBox),
    rawMeta: rawMeta && typeof rawMeta === 'object' ? { ...rawMeta } : null,
    timestamp: Date.now(),
  };

  telemetry.interactions.push(entry);
  if (telemetry.interactions.length > MAX_INTERACTIONS) {
    telemetry.interactions.shift();
  }

  return entry;
}

/**
 * Records one half of a Mirror Pair framing observation and detects preference reversals.
 */
export function recordFramingObservation(
  telemetry,
  { pairId, frame, mathChoice, context = null } = {},
) {
  const entry = {
    pairId: String(pairId || 'pair-unknown'),
    frame: String(frame || 'neutral'),
    mathChoice: String(mathChoice || ''),
    context: context && typeof context === 'object' ? { ...context } : null,
    timestamp: Date.now(),
  };

  const prior = telemetry.framingObservations.find(
    (item) => item.pairId === entry.pairId && item.frame !== entry.frame,
  );
  telemetry.framingObservations.push(entry);

  if (prior) {
    const reversed = prior.mathChoice !== entry.mathChoice;
    const pairResult = {
      pairId: entry.pairId,
      firstFrame: prior.frame,
      firstChoice: prior.mathChoice,
      secondFrame: entry.frame,
      secondChoice: entry.mathChoice,
      reversed,
      timestamp: entry.timestamp,
    };
    const existingIdx = telemetry.framingPairs.findIndex((p) => p.pairId === entry.pairId);
    if (existingIdx >= 0) {
      telemetry.framingPairs[existingIdx] = pairResult;
    } else {
      telemetry.framingPairs.push(pairResult);
    }
    return { paired: true, reversed, pairId: entry.pairId, first: prior, second: entry, pairResult };
  }

  return { paired: false, reversed: false, pairId: entry.pairId, entry };
}

/**
 * Logs whether NOESIS's prediction held across sealed, announced, or bluff visibility modes.
 */
export function recordPredictionOutcome(
  telemetry,
  {
    visibility = 'sealed',
    predictedCorrect = false,
    confidence = 0.5,
    bluffed = false,
    outsmarted = false,
    fled = null, // Spoken-bet rounds only: did the player go against what was said?
  } = {},
) {
  const normalizedVisibility =
    visibility === 'announced' || visibility === 'bluff' || visibility === 'sealed' || visibility === 'none'
      ? visibility
      : 'none';

  const entry = {
    visibility: normalizedVisibility,
    predictedCorrect: Boolean(predictedCorrect),
    confidence: clamp01(Number(confidence)),
    bluffed: Boolean(bluffed),
    outsmarted: Boolean(outsmarted),
    fled: typeof fled === 'boolean' ? fled : null,
    timestamp: Date.now(),
  };

  telemetry.predictionOutcomes.push(entry);
  return entry;
}

/**
 * Computes an aggregate, privacy-local summary of all captured behavioral telemetry.
 */
export function getTelemetrySummary(telemetry) {
  const windowLatencies = telemetry.latencies.slice(-ROLLING_WINDOW);
  const medianLatencyMs = computeMedian(windowLatencies);
  const madLatencyMs = computeMAD(windowLatencies, medianLatencyMs);
  const meanLatencyMs = windowLatencies.length
    ? windowLatencies.reduce((acc, v) => acc + v, 0) / windowLatencies.length
    : 0;

  const interactions = telemetry.interactions;
  const meanHoverChanges = interactions.length
    ? interactions.reduce((acc, item) => acc + item.hoverChanges, 0) / interactions.length
    : 0;
  const meanPathDirectness = interactions.length
    ? interactions.reduce((acc, item) => acc + item.pathDirectness, 0) / interactions.length
    : 1;
  const meanHesitation = interactions.length
    ? interactions.reduce((acc, item) => acc + item.hesitationScore, 0) / interactions.length
    : 0;

  let maxHesitationEncounter = null;
  for (const item of interactions) {
    if (!maxHesitationEncounter || item.hesitationScore > maxHesitationEncounter.hesitationScore) {
      maxHesitationEncounter = item;
    }
  }

  const framingPairsCount = telemetry.framingPairs.length;
  const framingReversalsCount = telemetry.framingPairs.filter((p) => p.reversed).length;
  const framingConsistency =
    framingPairsCount > 0 ? 1 - framingReversalsCount / framingPairsCount : null;

  const outcomes = telemetry.predictionOutcomes;
  const sealed = outcomes.filter((o) => o.visibility === 'sealed');
  const announced = outcomes.filter((o) => o.visibility === 'announced');
  const bluff = outcomes.filter((o) => o.visibility === 'bluff');

  const avgCorrect = (arr) =>
    arr.length ? arr.reduce((sum, item) => sum + (item.predictedCorrect ? 1 : 0), 0) / arr.length : null;

  const sealedAccuracy = avgCorrect(sealed);
  const announcedAccuracy = avgCorrect(announced);
  const bluffAccuracy = avgCorrect(bluff);
  const hasReactanceSignal = sealed.length > 0 && announced.length > 0;
  const reactanceDelta = hasReactanceSignal ? sealedAccuracy - announcedAccuracy : 0;

  return {
    interactionCount: interactions.length,
    medianLatencyMs: Math.round(medianLatencyMs),
    madLatencyMs: Math.round(madLatencyMs),
    meanLatencyMs: Math.round(meanLatencyMs),
    meanHoverChanges: Number(meanHoverChanges.toFixed(3)),
    meanPathDirectness: Number(meanPathDirectness.toFixed(3)),
    meanHesitation: Number(meanHesitation.toFixed(3)),
    maxHesitationEncounter: maxHesitationEncounter ? { ...maxHesitationEncounter } : null,
    framingObservationsCount: telemetry.framingObservations.length,
    framingPairsCount,
    framingReversalsCount,
    framingConsistency,
    predictionCount: outcomes.length,
    sealedCount: sealed.length,
    announcedCount: announced.length,
    bluffCount: bluff.length,
    sealedAccuracy,
    announcedAccuracy,
    bluffAccuracy,
    hasReactanceSignal,
    reactanceDelta: Number(reactanceDelta.toFixed(4)),
    outsmartCount: outcomes.filter((o) => o.outsmarted).length,
    glassBoxVisits: telemetry.glassBoxVisits,
    prologue: { ...telemetry.prologue },
    lastInteraction: interactions.length ? { ...interactions[interactions.length - 1] } : null,
  };
}

/**
 * Serializes telemetry state to a plain JSON-safe object.
 */
export function serializeTelemetry(telemetry) {
  return {
    interactions: telemetry.interactions.map((x) => ({ ...x, rawMeta: x.rawMeta ? { ...x.rawMeta } : null })),
    latencies: [...telemetry.latencies],
    framingObservations: telemetry.framingObservations.map((x) => ({ ...x })),
    framingPairs: telemetry.framingPairs.map((x) => ({ ...x })),
    predictionOutcomes: telemetry.predictionOutcomes.map((x) => ({ ...x })),
    glassBoxVisits: telemetry.glassBoxVisits,
    prologue: { ...telemetry.prologue },
  };
}
