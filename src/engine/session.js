/**
 * Headless session controller for NOESIS.
 * Orchestrates the 5-act cycle, SHA-256 pre-commitments & reveal proofs,
 * Bayesian trait updates, Markov parity duels, telemetry, Glass Box snapshots,
 * adaptive visual mood signals, and multi-cycle adversarial continuation.
 */

import { createCommitment, verifyCommitment } from './crypto.js';
import {
  buildMonograph,
  createDirectorState,
  CYCLE_LENGTH,
  getActForTurn,
  selectNextEncounter,
} from './director.js';
import {
  evaluateEncounter,
  revealAmbiguityPeek,
  stepEntropyDuel,
  stepTrustGame,
} from './encounters.js';
import {
  buildColdRead,
  pickInterrogationSet,
  scoreInterrogationAnswer,
} from './interrogation.js';
import {
  createModel,
  deserializeModel,
  getProfileSnapshot,
  serializeModel,
  TRAIT_KEYS,
  updateTrait,
} from './model.js';
import {
  computeCalibrationStats,
  createMarkovEnsemble,
  deserializeMarkovEnsemble,
  serializeMarkovEnsemble,
} from './predictor.js';
import {
  createTelemetry,
  getTelemetrySummary,
  recordInteraction,
  serializeTelemetry,
} from './telemetry.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function captureCurvePoint(session, encounterType) {
  const traits = {};
  let confSum = 0;
  for (const key of TRAIT_KEYS) {
    traits[key] = Number(session.model.traits[key].mean.toFixed(4));
    confSum += 1 - Math.min(session.model.traits[key].variance, 0.08) / 0.08;
  }
  session.traitCurve.push({
    step: session.traitCurve.length,
    cycle: session.cycle,
    turnIndex: session.turnIndex,
    act: session.act,
    encounterType,
    traits,
    meanConfidence: Number((confSum / TRAIT_KEYS.length).toFixed(4)),
  });
}

function buildPublicCommitmentView(secretCommitment) {
  return {
    hash: secretCommitment.hash,
    algorithm: secretCommitment.algorithm,
    sealed: true,
    verified: null,
  };
}

function shouldCommitEncounter(encounter) {
  return Boolean(
    encounter &&
      encounter.prediction &&
      encounter.prediction.predictedId &&
      (encounter.type === 'sealed_prediction' ||
        encounter.type === 'tactile_dilemma' ||
        encounter.type === 'ambiguity_vault' ||
        encounter.type === 'meta_intervention' ||
        // Saves made before these two rounds were sealed carry visibility 'none'.
        ((encounter.type === 'trust_game' || encounter.type === 'temporal_impulse') &&
          encounter.visibility === 'sealed')),
  );
}

/**
 * Creates a fresh or restored NOESIS session.
 *
 * @param {object} [options]
 * @param {() => number} [options.rng] Deterministic PRNG returning [0, 1)
 * @param {number} [options.seed] Numeric seed used to build mulberry32 PRNG when rng is omitted
 * @param {() => string} [options.saltFactory] Optional deterministic salt generator for tests
 * @param {'standard'|'adversarial'|'counterfactual'} [options.cycleMode='standard']
 * @param {object} [options.savedState] Previously serialized session object
 */
export function createSession(options = {}) {
  const rng =
    typeof options.rng === 'function'
      ? options.rng
      : Number.isFinite(options.seed)
        ? mulberry32(options.seed)
        : Math.random;
  const saltFactory = typeof options.saltFactory === 'function' ? options.saltFactory : null;

  const saved = options.savedState && typeof options.savedState === 'object' ? options.savedState : null;

  const session = {
    version: 1,
    act: saved?.act ?? 'prologue',
    cycle: Math.max(1, Math.floor(Number(saved?.cycle) || 1)),
    cycleMode: saved?.cycleMode ?? options.cycleMode ?? 'standard',
    turnIndex: Math.max(0, Math.floor(Number(saved?.turnIndex) || 0)),
    totalTurns: CYCLE_LENGTH,
    model: saved?.model ? deserializeModel(saved.model) : createModel(),
    ensemble: saved?.ensemble ? deserializeMarkovEnsemble(saved.ensemble) : createMarkovEnsemble(),
    telemetry: createTelemetry(saved?.telemetry ?? null),
    directorState: createDirectorState(saved?.directorState ?? null),
    currentEncounter: saved?.currentEncounter ? JSON.parse(JSON.stringify(saved.currentEncounter)) : null,
    pendingSecrets: saved?.pendingSecrets ? JSON.parse(JSON.stringify(saved.pendingSecrets)) : {},
    history: Array.isArray(saved?.history) ? JSON.parse(JSON.stringify(saved.history)) : [],
    predictions: Array.isArray(saved?.predictions) ? JSON.parse(JSON.stringify(saved.predictions)) : [],
    proofs: Array.isArray(saved?.proofs) ? JSON.parse(JSON.stringify(saved.proofs)) : [],
    traitCurve: Array.isArray(saved?.traitCurve) ? JSON.parse(JSON.stringify(saved.traitCurve)) : [],
    completedCycles: Array.isArray(saved?.completedCycles) ? JSON.parse(JSON.stringify(saved.completedCycles)) : [],
    monograph: saved?.monograph ? JSON.parse(JSON.stringify(saved.monograph)) : null,
    lastReveal: saved?.lastReveal ? JSON.parse(JSON.stringify(saved.lastReveal)) : null,
    outsmartCount: Math.max(0, Math.floor(Number(saved?.outsmartCount) || 0)),
    systemScore: Math.max(0, Math.floor(Number(saved?.systemScore) || 0)),
    playerScore: Math.max(0, Math.floor(Number(saved?.playerScore) || 0)),
    lastSurprise: clamp01(Number(saved?.lastSurprise) || 0),
    glassBoxNudgeCount: Math.max(0, Math.floor(Number(saved?.glassBoxNudgeCount) || 0)),
    glassBoxCountedThisTurn: Boolean(saved?.glassBoxCountedThisTurn),
    interrogation: saved?.interrogation ? JSON.parse(JSON.stringify(saved.interrogation)) : null,
    _rng: rng,
    _saltFactory: saltFactory,
  };

  if (session.traitCurve.length === 0) {
    captureCurvePoint(session, 'prior');
  }

  return session;
}

/**
 * Starts Cycle I from the prologue and generates the opening instrument.
 */
export function startCycle(session) {
  session.act = 'observation';
  session.turnIndex = 0;
  session.lastReveal = null;
  session.monograph = null;
  session.glassBoxCountedThisTurn = false;
  session.currentEncounter = selectNextEncounter({
    model: session.model,
    telemetry: session.telemetry,
    history: session.history,
    directorState: session.directorState,
    turnIndex: session.turnIndex,
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    rng: session._rng,
  });
  return getCurrentEncounter(session);
}

/**
 * Starts Room Zero — The Interrogation Desk with a replay-proof Case Deck.
 */
export function startInterrogation(session, { seenIds = [], lastDeckId = null, count = 6 } = {}) {
  const { deck, questions, cycledPool } = pickInterrogationSet({
    seenIds,
    lastDeckId,
    rng: session._rng,
    count,
  });

  session.act = 'interrogation';
  session.lastReveal = null;
  session.monograph = null;
  session.currentEncounter = null;
  session.glassBoxCountedThisTurn = false;
  session.interrogation = {
    deck,
    questions,
    index: 0,
    answers: [],
    stamps: [],
    readPct: 14,
    activePress: null,
    coldRead: null,
    cycledPool,
    startedAt: Date.now(),
  };

  return getInterrogationState(session);
}

/**
 * Returns a clean serialized view of the current Room Zero interrogation state.
 */
export function getInterrogationState(session) {
  const state = session.interrogation;
  if (!state) return null;
  const total = state.questions.length;
  const done = state.index >= total;
  const currentQuestion = done ? null : state.questions[state.index];

  return {
    deck: JSON.parse(JSON.stringify(state.deck)),
    questions: JSON.parse(JSON.stringify(state.questions)),
    currentQuestion: currentQuestion ? JSON.parse(JSON.stringify(currentQuestion)) : null,
    index: state.index,
    total,
    answers: JSON.parse(JSON.stringify(state.answers)),
    stamps: [...state.stamps],
    readPct: state.readPct,
    activePress: state.activePress ? JSON.parse(JSON.stringify(state.activePress)) : null,
    coldRead: state.coldRead ? JSON.parse(JSON.stringify(state.coldRead)) : null,
    cycledPool: Boolean(state.cycledPool),
    done,
    startedAt: state.startedAt,
  };
}

/**
 * Submits an answer at the Interrogation Desk, returning a dramatic pressProbe
 * interrupt before scoring when triggered and unresolved.
 */
export function submitInterrogationAnswer(session, optionId, meta = {}) {
  const st = session.interrogation;
  if (!st || st.index >= st.questions.length) {
    throw new Error('No active interrogation question.');
  }

  const question = st.questions[st.index];
  if (
    !meta.resolvedPress &&
    !meta.timedOut &&
    question.pressProbe &&
    Array.isArray(question.pressProbe.triggerOptionIds) &&
    question.pressProbe.triggerOptionIds.includes(optionId)
  ) {
    st.activePress = {
      questionId: question.id,
      pendingOptionId: optionId,
      press: question.pressProbe,
    };
    return {
      needsPress: true,
      press: JSON.parse(JSON.stringify(question.pressProbe)),
      pendingOptionId: optionId,
      state: getInterrogationState(session),
    };
  }

  const wasPressed = Boolean(meta.resolvedPress || meta.pressed || st.activePress);
  st.activePress = null;

  const result = scoreInterrogationAnswer(session.model, session.telemetry, question, optionId, {
    ...meta,
    pressed: wasPressed,
  });

  st.answers.push({
    questionId: question.id,
    optionId: result.optionId,
    stamp: result.stamp,
    reaction: result.reaction,
    tempoTag: result.tempoTag,
    latencyMs: meta.latencyMs ?? null,
    timedOut: result.timedOut,
    pressed: wasPressed,
    revised: result.revised,
  });
  st.stamps.push(result.stamp);
  st.readPct = result.readPct;
  st.index += 1;

  const done = st.index >= st.questions.length;
  let coldRead = null;
  if (done) {
    coldRead = buildColdRead(session.model, st.answers, st.deck, session.telemetry);
    st.coldRead = coldRead;
    st.readPct = coldRead.readPct;
  }

  session.lastSurprise = result.revised ? 0.68 : result.timedOut ? 0.72 : 0.28;

  return {
    needsPress: false,
    result,
    done,
    coldRead: coldRead ? JSON.parse(JSON.stringify(coldRead)) : null,
    state: getInterrogationState(session),
  };
}

/**
 * Finalizes Room Zero keeping accumulated Bayesian priors and telemetry,
 * transitions cleanly into Cycle I Turn 1, and attaches the Cold Read opening callback.
 */
export function completeInterrogation(session) {
  const st = session.interrogation;
  if (st && !st.coldRead && st.answers.length > 0) {
    st.coldRead = buildColdRead(session.model, st.answers, st.deck, session.telemetry);
  }
  const coldRead = st?.coldRead ? JSON.parse(JSON.stringify(st.coldRead)) : null;
  const openingCallback = coldRead
    ? `${coldRead.caseCode} ("${coldRead.headline}") is still on the table. ${coldRead.openingBet}`
    : null;

  startCycle(session);
  if (session.currentEncounter && openingCallback) {
    session.currentEncounter.openingCallback = openingCallback;
  }
  return {
    encounter: getCurrentEncounter(session),
    coldRead,
    openingCallback,
  };
}

/**
 * Bypasses Room Zero and starts Cycle I immediately from a blank prior.
 */
export function skipInterrogation(session) {
  session.interrogation = null;
  return startCycle(session);
}

/**
 * Ensures the active encounter has a real SHA-256 pre-commitment recorded BEFORE the user responds.
 * Secret salt and payload are stored separately in pendingSecrets until reveal.
 */
export async function ensureCurrentCommitment(session) {
  const encounter = session.currentEncounter;
  if (!shouldCommitEncounter(encounter)) {
    return null;
  }
  if (encounter.commitment?.hash && session.pendingSecrets[encounter.id]) {
    return { ...encounter.commitment };
  }

  const payload = {
    encounterId: encounter.id,
    type: encounter.type,
    cycle: encounter.cycle,
    visibility: encounter.visibility,
    predictedId: encounter.prediction.predictedId,
    confidence: Number((encounter.prediction.probabilities?.[encounter.prediction.predictedId] ?? encounter.prediction.confidence ?? 0.5).toFixed(4)),
    decoyId: encounter.prediction.decoyId ?? null,
    // The label said or shown before the choice, sealed alongside the guess.
    shownId: encounter.publicPrediction?.predictedId ?? null,
    committedAt: Date.now(),
  };

  const customSalt = session._saltFactory ? session._saltFactory() : undefined;
  const commitment = await createCommitment(payload, customSalt);
  session.pendingSecrets[encounter.id] = commitment;
  encounter.commitment = buildPublicCommitmentView(commitment);
  return { ...encounter.commitment };
}

/**
 * Returns the active encounter without leaking unrevealed sealed secrets.
 */
export function getCurrentEncounter(session) {
  if (!session.currentEncounter) return null;
  const clone = JSON.parse(JSON.stringify(session.currentEncounter));
  // Hide raw sealed prediction details until revealed so UI never exposes them prematurely.
  if (['sealed', 'announced', 'bluff'].includes(clone.visibility) && !session.lastReveal) {
    clone.prediction = null;
  }
  return clone;
}

/**
 * Evaluates a single live round of an active entropy_duel encounter.
 */
export function evaluateEntropyRound(session, symbol) {
  const encounter = session.currentEncounter;
  if (!encounter || encounter.type !== 'entropy_duel') {
    throw new Error('No active entropy_duel encounter.');
  }
  const round = stepEntropyDuel(encounter, session.ensemble, symbol);
  session.lastSurprise = round.streakBroke ? 0.92 : round.matched ? 0.15 : 0.48;
  return round;
}

/**
 * Optional helper for live round-by-round play during an active trust_game encounter.
 */
export function evaluateTrustRound(session, action) {
  const encounter = session.currentEncounter;
  if (!encounter || encounter.type !== 'trust_game') {
    throw new Error('No active trust_game encounter.');
  }
  const round = stepTrustGame(encounter, action);
  session.lastSurprise = round.counterpartMove === 'defect' && action !== 'take' ? 0.72 : 0.2;
  return round;
}

/**
 * Reveals the pre-sampled 12-marble glimpse for an active ambiguity_vault encounter.
 */
export function peekAmbiguityVault(session) {
  const encounter = session.currentEncounter;
  if (!encounter || encounter.type !== 'ambiguity_vault') {
    throw new Error('No active ambiguity_vault encounter.');
  }
  return revealAmbiguityPeek(encounter);
}

/**
 * Submits the player's response for the current encounter, verifies its SHA-256 commitment
 * if present, updates model + telemetry + scores, and returns the reveal package.
 */
export async function submitResponse(session, responsePayload = {}, telemetrySample = {}) {
  const encounter = session.currentEncounter;
  if (!encounter) {
    throw new Error('No active encounter to submit a response for.');
  }

  // Always guarantee commitment exists before evaluating a commit-eligible encounter.
  if (shouldCommitEncounter(encounter) && !session.pendingSecrets[encounter.id]) {
    await ensureCurrentCommitment(session);
  }

  // Record player-relative telemetry sample without double-counting Glass Box visits
  // that were already incremented by noteGlassBoxOpen during the same turn.
  const prevGlassBoxVisits = session.telemetry.glassBoxVisits;
  const telemetryEntry = recordInteraction(session.telemetry, {
    encounterId: encounter.id,
    type: encounter.type,
    latencyMs: telemetrySample?.latencyMs ?? null,
    hoverChanges: telemetrySample?.hoverChanges ?? 0,
    pathDirectness: telemetrySample?.pathDirectness ?? 1,
    visitedGlassBox: Boolean(telemetrySample?.visitedGlassBox),
    rawMeta: telemetrySample?.rawMeta ?? null,
  });
  if (session.glassBoxCountedThisTurn && telemetrySample?.visitedGlassBox) {
    session.telemetry.glassBoxVisits = prevGlassBoxVisits;
  }

  const evaluation = evaluateEncounter({
    encounter,
    responsePayload,
    model: session.model,
    telemetry: session.telemetry,
    ensemble: session.ensemble,
    rng: session._rng,
  });

  // Verify SHA-256 commitment proof on reveal.
  let proof = null;
  const secret = session.pendingSecrets[encounter.id];
  if (secret) {
    const verified = await verifyCommitment(secret.hash, secret.payload, secret.salt);
    proof = {
      encounterId: encounter.id,
      type: encounter.type,
      visibility: encounter.visibility,
      hash: secret.hash,
      salt: secret.salt,
      payload: secret.payload,
      serialized: secret.serialized,
      algorithm: secret.algorithm,
      verified,
      matched: evaluation.matched,
      timestamp: Date.now(),
    };
    encounter.commitment = {
      ...encounter.commitment,
      salt: secret.salt,
      payload: secret.payload,
      serialized: secret.serialized,
      verified,
      sealed: false,
    };
    session.proofs.push(proof);
    delete session.pendingSecrets[encounter.id];
  }

  // Update scores and surprise pulse.
  session.systemScore += evaluation.systemDelta;
  session.playerScore += evaluation.playerDelta;
  if (evaluation.outsmarted) session.outsmartCount += 1;
  session.lastSurprise = evaluation.contradiction
    ? 0.96
    : evaluation.bluffed
      ? 0.85
      : evaluation.outsmarted
        ? 0.78
        : evaluation.matched
          ? 0.14
          : 0.42;

  // Record prediction calibration entry.
  const predictionRecord = {
    encounterId: encounter.id,
    type: encounter.type,
    visibility: evaluation.visibility,
    predictedId: evaluation.predictedId,
    chosenId: evaluation.chosenId,
    predictedCorrect: Boolean(evaluation.matched),
    confidence: Number((evaluation.predictionConfidence ?? 0.5).toFixed(4)),
    probability: Number((evaluation.predictionConfidence ?? 0.5).toFixed(4)),
    bluffed: Boolean(evaluation.bluffed),
    outsmarted: Boolean(evaluation.outsmarted),
    timestamp: Date.now(),
  };
  session.predictions.push(predictionRecord);

  // Save full turn record to history and trait curve.
  const historyEntry = {
    encounterId: encounter.id,
    type: encounter.type,
    title: encounter.title,
    act: encounter.act,
    turnIndex: encounter.turnIndex,
    cycle: encounter.cycle,
    visibility: encounter.visibility,
    response: responsePayload,
    telemetry: telemetryEntry,
    evaluation,
    proof,
    timestamp: Date.now(),
  };
  session.history.push(historyEntry);
  captureCurvePoint(session, encounter.type);

  const reveal = {
    encounterId: encounter.id,
    type: encounter.type,
    title: encounter.title,
    eyebrow: encounter.eyebrow,
    act: encounter.act,
    turnIndex: encounter.turnIndex,
    totalTurns: session.totalTurns,
    headline: evaluation.headline,
    badge: evaluation.badge,
    verdictTag: evaluation.verdictTag ?? (evaluation.bluffed ? 'bluff' : evaluation.outsmarted ? 'outsmarted' : evaluation.matched ? 'aligned' : 'unreadable'),
    verdictStamp: evaluation.verdictStamp ?? (evaluation.bluffed ? 'DOUBLE BLUFF.' : evaluation.outsmarted ? 'OUTSMARTED.' : evaluation.matched ? 'READ YOU.' : 'SLIPPED.'),
    envelopeHook: encounter.envelopeHook ?? null,
    narrative: evaluation.narrative,
    matched: evaluation.matched,
    outsmarted: evaluation.outsmarted,
    bluffed: evaluation.bluffed,
    reactedAgainst: evaluation.reactedAgainst,
    visibility: evaluation.visibility,
    chosenId: evaluation.chosenId,
    predictedId: evaluation.predictedId,
    chosenLabel:
      (encounter.guesses ?? encounter.options)?.find((o) => o.id === evaluation.chosenId)?.label ??
      String(evaluation.chosenId),
    predictedLabel:
      (encounter.guesses ?? encounter.options)?.find((o) => o.id === evaluation.predictedId)?.label ??
      String(evaluation.predictedId),
    pointTo: evaluation.matched ? 'noesis' : 'player',
    publicPredictedLabel: encounter.publicPrediction?.label ?? null,
    predictionConfidence: evaluation.predictionConfidence,
    traitUpdates: evaluation.traitUpdates,
    contradiction: evaluation.contradiction,
    proof,
    citation: encounter.citation,
    extra: evaluation.extra,
    scores: {
      systemScore: session.systemScore,
      playerScore: session.playerScore,
      outsmartCount: session.outsmartCount,
    },
    isCycleComplete: session.turnIndex >= session.totalTurns - 1,
  };

  session.lastReveal = reveal;
  const calibration = computeCalibrationStats(session.predictions);
  const visualSignals = getVisualSignals(session);

  return {
    encounter: JSON.parse(JSON.stringify(encounter)),
    response: responsePayload,
    evaluation,
    reveal,
    proof,
    calibration,
    visualSignals,
    isCycleComplete: reveal.isCycleComplete,
  };
}

/**
 * Advances to the next encounter or transitions into Act IV Monograph when complete.
 */
export function advanceEncounter(session) {
  session.lastReveal = null;
  session.glassBoxCountedThisTurn = false;
  session.turnIndex += 1;

  if (session.turnIndex >= session.totalTurns) {
    session.act = 'monograph';
    session.currentEncounter = null;
    session.monograph = buildMonograph(session);
    return {
      act: 'monograph',
      encounter: null,
      monograph: session.monograph,
      visualSignals: getVisualSignals(session),
    };
  }

  session.act = getActForTurn(session.turnIndex, session.totalTurns, true, false);
  session.currentEncounter = selectNextEncounter({
    model: session.model,
    telemetry: session.telemetry,
    history: session.history,
    directorState: session.directorState,
    turnIndex: session.turnIndex,
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    rng: session._rng,
  });

  return {
    act: session.act,
    encounter: getCurrentEncounter(session),
    monograph: null,
    visualSignals: getVisualSignals(session),
  };
}

/**
 * Tracks when the player opens the transparent Glass Box inspector.
 * Nudges epistemicCuriosity mildly up to 3 times to prevent saturation.
 */
export function noteGlassBoxOpen(session) {
  session.telemetry.glassBoxVisits += 1;
  session.glassBoxCountedThisTurn = true;
  if (session.glassBoxNudgeCount < 3) {
    session.glassBoxNudgeCount += 1;
    updateTrait(
      session.model,
      'epistemicCuriosity',
      0.86,
      0.28,
      'Opened the local Glass Box to inspect the model.',
      { silent: true },
    );
  }
  return getGlassBoxSnapshot(session);
}

/**
 * Captures subtle prologue hesitation & exploration telemetry once before Cycle I begins.
 */
export function notePrologueSignal(session, { waitMs = 0, pointerDistance = 0 } = {}) {
  if (session.telemetry.prologue.recorded) {
    return { ...session.telemetry.prologue };
  }
  const safeWait = Math.max(0, Number(waitMs) || 0);
  const safeDist = Math.max(0, Number(pointerDistance) || 0);
  session.telemetry.prologue = {
    waitMs: Math.round(safeWait),
    pointerDistance: Math.round(safeDist),
    recorded: true,
  };

  if (safeWait >= 4500) {
    updateTrait(session.model, 'temporalPatience', 0.68, 0.22, `Calm prologue pause (${(safeWait / 1000).toFixed(1)}s).`, { silent: true });
  } else if (safeWait > 0 && safeWait <= 1400) {
    updateTrait(session.model, 'temporalPatience', 0.36, 0.18, `Rapid prologue entry (${(safeWait / 1000).toFixed(1)}s).`, { silent: true });
  }
  if (safeDist >= 550) {
    updateTrait(session.model, 'epistemicCuriosity', 0.66, 0.2, 'Exploratory cursor movement during prologue.', { silent: true });
  }
  return { ...session.telemetry.prologue };
}

/**
 * Begins a subsequent cycle carrying forward the accumulated Bayesian posterior,
 * Markov ensemble, telemetry, and Cycle I archive.
 */
export function startNextCycle(session, mode = 'adversarial') {
  const normalizedMode = mode === 'counterfactual' ? 'counterfactual' : 'adversarial';
  const prevMonograph = session.monograph || buildMonograph(session);
  session.completedCycles.push({
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    archetype: prevMonograph.archetype,
    metrics: prevMonograph.metrics,
    verdict: prevMonograph.verdict,
  });

  session.cycle += 1;
  session.cycleMode = normalizedMode;
  session.turnIndex = 0;
  session.act = 'observation';
  session.lastReveal = null;
  session.monograph = null;
  session.glassBoxCountedThisTurn = false;
  session.directorState = createDirectorState();
  session.pendingSecrets = {};

  session.currentEncounter = selectNextEncounter({
    model: session.model,
    telemetry: session.telemetry,
    history: session.history,
    directorState: session.directorState,
    turnIndex: session.turnIndex,
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    rng: session._rng,
  });

  return getCurrentEncounter(session);
}

/**
 * Returns (and caches if missing) the current bespoke Act IV Monograph.
 */
export function getMonograph(session) {
  if (session.monograph?.metrics?.forecastCount == null) {
    session.monograph = buildMonograph(session);
  }
  return JSON.parse(JSON.stringify(session.monograph));
}

/**
 * Returns the complete inspectable state displayed inside the Glass Box drawer.
 */
export function getGlassBoxSnapshot(session) {
  const profile = getProfileSnapshot(session.model);
  const calibration = computeCalibrationStats(session.predictions);
  const telemetry = getTelemetrySummary(session.telemetry);
  const pendingCommitments = Object.values(session.pendingSecrets).map((secret) => ({
    encounterId: secret.payload?.encounterId ?? null,
    hash: secret.hash,
    algorithm: secret.algorithm,
  }));

  return {
    act: session.act,
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    turnIndex: session.turnIndex,
    totalTurns: session.totalTurns,
    scores: {
      systemScore: session.systemScore,
      playerScore: session.playerScore,
      outsmartCount: session.outsmartCount,
    },
    profile,
    calibration,
    telemetry,
    proofs: session.proofs.map((p) => ({ ...p })),
    pendingCommitments,
    lastReveal: session.lastReveal ? JSON.parse(JSON.stringify(session.lastReveal)) : null,
    historyCount: session.history.length,
    completedCyclesCount: session.completedCycles.length,
    modelRevision: session.model.revision,
    markovObserved: session.ensemble.totalObserved,
    intakeRead: session.interrogation?.coldRead
      ? JSON.parse(JSON.stringify(session.interrogation.coldRead))
      : null,
  };
}

/**
 * Produces normalized mood & geometric parameters driving CSS atmosphere and Canvas 2D.
 */
export function getVisualSignals(session) {
  const profile = getProfileSnapshot(session.model);
  const summary = getTelemetrySummary(session.telemetry);
  const lastEntropy = [...session.history].reverse().find((h) => h.type === 'entropy_duel');
  const entropyBits = lastEntropy?.evaluation?.extra?.entropyBits ?? 0.52;

  const interrogation = session.interrogation;
  const interrogationTotal = interrogation?.questions?.length ?? 6;
  const interrogationIndex = interrogation?.index ?? 0;
  const readPct = interrogation?.readPct ?? Math.round(profile.meanConfidence * 100);

  const progress =
    session.act === 'prologue'
      ? 0
      : session.act === 'interrogation'
        ? clamp01(interrogationIndex / Math.max(1, interrogationTotal))
        : session.act === 'monograph'
          ? 1
          : clamp01(session.turnIndex / Math.max(1, session.totalTurns));

  const actTensionBase = {
    prologue: 0.14,
    interrogation: 0.36 + progress * 0.28,
    observation: 0.28,
    hypothesis: 0.5,
    confrontation: 0.72,
    monograph: 0.24,
  }[session.act] ?? 0.3;

  const tension = clamp01(
    actTensionBase * 0.65 +
      summary.meanHesitation * 0.2 +
      session.lastSurprise * 0.28,
  );
  const trust = clamp01(profile.traits.trustBaseline.mean * 0.72 + (1 - profile.traits.reactance.mean) * 0.28);
  const entropy = clamp01(entropyBits);
  const confidence = clamp01(profile.meanConfidence);
  const surprise = clamp01(session.lastSurprise);

  let tone = 'neutral';
  if (session.act === 'interrogation') {
    tone = interrogation?.activePress ? 'defiant' : 'tense';
  } else if (session.lastReveal?.outsmarted || session.lastReveal?.bluffed || (summary.hasReactanceSignal && summary.reactanceDelta >= 0.2)) {
    tone = 'defiant';
  } else if (session.lastReveal?.matched && session.lastReveal?.predictionConfidence >= 0.6) {
    tone = 'aligned';
  } else if (tension >= 0.58 || surprise >= 0.6) {
    tone = 'tense';
  }

  return {
    act: session.act,
    tone,
    tension: Number(tension.toFixed(4)),
    trust: Number(trust.toFixed(4)),
    entropy: Number(entropy.toFixed(4)),
    surprise: Number(surprise.toFixed(4)),
    confidence: Number(confidence.toFixed(4)),
    progress: Number(progress.toFixed(4)),
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    readPct,
    interrogationIndex,
    interrogationTotal,
  };
}

/**
 * Produces a complete JSON-safe snapshot of the session for localStorage persistence or export.
 */
export function serializeSession(session) {
  return {
    version: session.version,
    act: session.act,
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    turnIndex: session.turnIndex,
    totalTurns: session.totalTurns,
    model: serializeModel(session.model),
    ensemble: serializeMarkovEnsemble(session.ensemble),
    telemetry: serializeTelemetry(session.telemetry),
    directorState: JSON.parse(JSON.stringify(session.directorState)),
    currentEncounter: session.currentEncounter ? JSON.parse(JSON.stringify(session.currentEncounter)) : null,
    pendingSecrets: JSON.parse(JSON.stringify(session.pendingSecrets)),
    history: JSON.parse(JSON.stringify(session.history)),
    predictions: JSON.parse(JSON.stringify(session.predictions)),
    proofs: JSON.parse(JSON.stringify(session.proofs)),
    traitCurve: JSON.parse(JSON.stringify(session.traitCurve)),
    completedCycles: JSON.parse(JSON.stringify(session.completedCycles)),
    monograph: session.monograph ? JSON.parse(JSON.stringify(session.monograph)) : null,
    lastReveal: session.lastReveal ? JSON.parse(JSON.stringify(session.lastReveal)) : null,
    outsmartCount: session.outsmartCount,
    systemScore: session.systemScore,
    playerScore: session.playerScore,
    lastSurprise: session.lastSurprise,
    glassBoxNudgeCount: session.glassBoxNudgeCount,
    glassBoxCountedThisTurn: session.glassBoxCountedThisTurn,
    interrogation: session.interrogation ? JSON.parse(JSON.stringify(session.interrogation)) : null,
  };
}

/**
 * Completely erases and resets a session in place back to a clean Cycle I prologue.
 */
export function resetSession(session) {
  session.act = 'prologue';
  session.cycle = 1;
  session.cycleMode = 'standard';
  session.turnIndex = 0;
  session.model = createModel();
  session.ensemble = createMarkovEnsemble();
  session.telemetry = createTelemetry();
  session.directorState = createDirectorState();
  session.currentEncounter = null;
  session.pendingSecrets = {};
  session.history = [];
  session.predictions = [];
  session.proofs = [];
  session.traitCurve = [];
  session.completedCycles = [];
  session.monograph = null;
  session.lastReveal = null;
  session.outsmartCount = 0;
  session.systemScore = 0;
  session.playerScore = 0;
  session.lastSurprise = 0;
  session.glassBoxNudgeCount = 0;
  session.glassBoxCountedThisTurn = false;
  session.interrogation = null;
  captureCurvePoint(session, 'prior');
  return session;
}
