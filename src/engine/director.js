/**
 * Active-learning encounter director & Monograph synthesizer for NOESIS.
 * Selects instruments to maximize expected information gain across uncertain traits
 * while enforcing variety across all 7 archetypes and spacing Mirror Pairs 3-5 turns apart.
 */

import { generateEncounter } from './encounters.js';
import { getProfileSnapshot, TRAIT_KEYS, TRAIT_META } from './model.js';
import { computeCalibrationStats } from './predictor.js';
import { getTelemetrySummary } from './telemetry.js';

export const CYCLE_LENGTH = 12;

export const ACT_ORDER = Object.freeze([
  'prologue',
  'observation',
  'hypothesis',
  'confrontation',
  'monograph',
]);

// Blueprint slots guarantee every 12-turn cycle exercises ALL 7 archetypes
// and schedules a linked Prospect Theory Mirror Pair separated by 4 turns (turn 0 -> turn 4).
const CYCLE_BLUEPRINT = Object.freeze([
  { type: 'tactile_dilemma', config: { variant: 'mirror', frame: 'gain', pairSlot: 'pair-1' } },
  { type: 'ambiguity_vault', config: {} },
  { type: 'sealed_prediction', config: { visibility: 'sealed', scenarioIndex: 0 } },
  { type: 'entropy_duel', config: {} },
  { type: 'tactile_dilemma', config: { variant: 'mirror', frame: 'loss', pairSlot: 'pair-1' } },
  { type: 'trust_game', config: {} },
  { type: 'sealed_prediction', config: { visibility: 'announced', scenarioIndex: 1 } },
  { type: 'temporal_impulse', config: {} },
  { type: 'sealed_prediction', config: { visibility: 'bluff', scenarioIndex: 2 } },
  { type: 'meta_intervention', config: {} },
  { type: 'tactile_dilemma', config: { variant: 'reflection' } },
  { type: 'meta_intervention', config: { preferAlternate: true } },
]);

const TRAIT_TO_ARCHETYPE = Object.freeze({
  lossAversion: 'tactile_dilemma',
  riskTolerance: 'temporal_impulse',
  trustBaseline: 'trust_game',
  reciprocity: 'trust_game',
  ambiguityAversion: 'ambiguity_vault',
  cognitiveReflection: 'tactile_dilemma',
  epistemicCuriosity: 'ambiguity_vault',
  conformityBias: 'sealed_prediction',
  reactance: 'sealed_prediction',
  temporalPatience: 'temporal_impulse',
  consistencyDrive: 'meta_intervention',
  patternBelief: 'entropy_duel',
});

/**
 * Maps turn progression cleanly onto the 5-act narrative arc.
 */
export function getActForTurn(turnIndex, total = CYCLE_LENGTH, started = true, finished = false) {
  if (!started) return 'prologue';
  if (finished || turnIndex >= total) return 'monograph';
  if (turnIndex <= 3) return 'observation';
  if (turnIndex <= 7) return 'hypothesis';
  return 'confrontation';
}

/**
 * Initializes persistent director bookkeeping (scheduled Mirror Pairs & used subtypes).
 */
export function createDirectorState(seed = null) {
  return {
    pendingMirrors: seed?.pendingMirrors ? JSON.parse(JSON.stringify(seed.pendingMirrors)) : [],
    usedMetaSubtypes: Array.isArray(seed?.usedMetaSubtypes) ? [...seed.usedMetaSubtypes] : [],
    usedSealedScenarios: Array.isArray(seed?.usedSealedScenarios) ? [...seed.usedSealedScenarios] : [],
    seenArchetypes: Array.isArray(seed?.seenArchetypes) ? [...seed.seenArchetypes] : [],
  };
}

function chooseMetaSubtypeForDirector(directorState, telemetry, rng) {
  const all = ['ghost_replay', 'free_will_challenge', 'self_audit', 'inverted_ui'];
  const summary = getTelemetrySummary(telemetry);
  const unused = all.filter((s) => !directorState.usedMetaSubtypes.includes(s));
  const pool = unused.length ? unused : all;

  if (pool.includes('free_will_challenge') && summary.hasReactanceSignal && Math.abs(summary.reactanceDelta) >= 0.12) {
    return 'free_will_challenge';
  }
  if (pool.includes('ghost_replay') && summary.maxHesitationEncounter && summary.maxHesitationEncounter.hoverChanges >= 2) {
    return 'ghost_replay';
  }
  return pool[Math.floor(Math.min(0.9999, Math.max(0, rng())) * pool.length)];
}

/**
 * Selects the next optimal encounter balancing expected information gain,
 * full archetype coverage, adversarial adaptation, and Mirror Pair spacing (3-5 turns).
 */
export function selectNextEncounter({
  model,
  telemetry,
  history = [],
  directorState,
  turnIndex = 0,
  cycle = 1,
  cycleMode = 'standard',
  rng = Math.random,
}) {
  const state = directorState || createDirectorState();
  const act = getActForTurn(turnIndex, CYCLE_LENGTH, true, false);
  const lastType = history.length ? history[history.length - 1].type : null;

  // 1) Fire any scheduled Mirror Pair partner whose spacing target (3-5 turns) has arrived.
  const readyMirrorIdx = state.pendingMirrors.findIndex((m) => turnIndex >= m.dueTurn);
  let chosenType = null;
  let config = {};

  if (readyMirrorIdx >= 0) {
    const mirror = state.pendingMirrors.splice(readyMirrorIdx, 1)[0];
    chosenType = 'tactile_dilemma';
    config = {
      variant: 'mirror',
      frame: mirror.nextFrame,
      pairId: mirror.pairId,
      total: mirror.total,
      sureAmount: mirror.sureAmount,
    };
  } else if (turnIndex < CYCLE_BLUEPRINT.length && cycle === 1) {
    const slot = CYCLE_BLUEPRINT[turnIndex];
    chosenType = slot.type;
    config = { ...slot.config };
  } else {
    // Active learning for Cycle II+ or dynamic overflow slots:
    // Maximize variance reduction across uncertain traits while avoiding back-to-back repetition.
    const profile = getProfileSnapshot(model);
    const allTypes = [
      'tactile_dilemma',
      'sealed_prediction',
      'entropy_duel',
      'trust_game',
      'ambiguity_vault',
      'temporal_impulse',
      'meta_intervention',
    ];

    const missingTypes = allTypes.filter((t) => !state.seenArchetypes.includes(t));
    let bestScore = -Infinity;
    let bestType = allTypes[0];

    for (const candidate of allTypes) {
      let score = 0;
      if (missingTypes.includes(candidate)) score += 3.0;
      if (candidate === lastType) score -= 2.5;

      const recentCount = history.slice(-3).filter((h) => h.type === candidate).length;
      score -= recentCount * 0.9;

      // Active-learning EIG: sum variance of traits mapped to this archetype
      for (const key of TRAIT_KEYS) {
        if (TRAIT_TO_ARCHETYPE[key] === candidate) {
          score += profile.traits[key].variance * 18;
          // In adversarial mode, also probe extreme traits that might overfit.
          if (cycleMode === 'adversarial') {
            score += Math.abs(profile.traits[key].mean - 0.5) * 1.4;
          }
        }
      }

      if (candidate === 'sealed_prediction' && cycleMode === 'adversarial') score += 0.9;
      if (candidate === 'entropy_duel' && turnIndex === CYCLE_LENGTH - 1) score += 1.4;
      score += rng() * 0.15;

      if (score > bestScore) {
        bestScore = score;
        bestType = candidate;
      }
    }

    chosenType = bestType;
    if (chosenType === 'tactile_dilemma') {
      const hasPending = state.pendingMirrors.length > 0;
      if (!hasPending && turnIndex <= CYCLE_LENGTH - 5) {
        config = {
          variant: 'mirror',
          frame: cycleMode === 'counterfactual' ? 'loss' : 'gain',
        };
      } else {
        config = { variant: rng() < 0.4 ? 'reflection' : 'mirror', frame: rng() < 0.5 ? 'gain' : 'loss' };
      }
    } else if (chosenType === 'sealed_prediction') {
      const visCycle = cycleMode === 'adversarial' ? ['bluff', 'announced', 'sealed'] : ['sealed', 'announced', 'bluff'];
      config = { visibility: visCycle[turnIndex % visCycle.length] };
    }
  }

  // Ensure Mirror Pair metadata is scheduled 3-5 turns ahead when starting a fresh pair.
  if (chosenType === 'tactile_dilemma' && config.variant === 'mirror' && !config.pairId) {
    const gap = 4; // Cleanly inside the 3-5 turn separation window
    const pairId = `mirror-c${cycle}-${turnIndex + 1}`;
    const frame = config.frame ?? (cycleMode === 'counterfactual' ? 'loss' : 'gain');
    config.pairId = pairId;
    config.frame = frame;
    const encounter = generateEncounter({
      type: chosenType,
      model,
      telemetry,
      act,
      turnIndex,
      cycle,
      cycleMode,
      rng,
      config,
    });
    if (turnIndex + gap < CYCLE_LENGTH) {
      state.pendingMirrors.push({
        pairId,
        nextFrame: frame === 'gain' ? 'loss' : 'gain',
        total: encounter.stakeTotal,
        sureAmount: encounter.sureAmount,
        dueTurn: turnIndex + gap,
      });
    }
    trackDirectorChoice(state, encounter);
    return encounter;
  }

  // Assign varied sealed prediction scenario index
  if (chosenType === 'sealed_prediction' && config.scenarioIndex === undefined) {
    const choices = [0, 1, 2, 3].filter((i) => !state.usedSealedScenarios.includes(i));
    config.scenarioIndex = choices.length
      ? choices[Math.floor(rng() * choices.length)]
      : Math.floor(rng() * 4);
  }

  // Assign varied meta_intervention subtype
  if (chosenType === 'meta_intervention' && !config.subtype) {
    config.subtype = chooseMetaSubtypeForDirector(state, telemetry, rng);
  }

  const encounter = generateEncounter({
    type: chosenType,
    model,
    telemetry,
    act,
    turnIndex,
    cycle,
    cycleMode,
    rng,
    config,
  });

  trackDirectorChoice(state, encounter);
  return encounter;
}

function trackDirectorChoice(state, encounter) {
  if (!state.seenArchetypes.includes(encounter.type)) {
    state.seenArchetypes.push(encounter.type);
  }
  if (encounter.type === 'meta_intervention' && encounter.subtype) {
    state.usedMetaSubtypes.push(encounter.subtype);
  }
  if (encounter.type === 'sealed_prediction' && encounter.scenarioId) {
    const idxMap = { quiet_surplus: 0, consensus_coin: 1, open_offer: 2, curiosity_envelope: 3 };
    if (idxMap[encounter.scenarioId] !== undefined) {
      state.usedSealedScenarios.push(idxMap[encounter.scenarioId]);
    }
  }
}

function deriveArchetype(traits, metrics) {
  const get = (k) => traits[k]?.mean ?? 0.5;
  const risk = get('riskTolerance');
  const loss = get('lossAversion');
  const trust = get('trustBaseline');
  const reactance = get('reactance');
  const curiosity = get('epistemicCuriosity');
  const reflection = get('cognitiveReflection');
  const patience = get('temporalPatience');
  const consistency = get('consistencyDrive');
  const pattern = get('patternBelief');
  const ambiguity = get('ambiguityAversion');

  const candidates = [
    {
      score: reactance * 1.35 + (metrics.outsmartCount >= 4 ? 0.35 : 0) + (metrics.reactanceDelta > 0.15 ? 0.3 : 0) + (1 - get('conformityBias')) * 0.4,
      archetype: 'The Sovereign Counter-Model',
      subtitle: 'You bend away from the frame the moment it announces itself.',
    },
    {
      score: loss * 0.9 + ambiguity * 0.65 + (1 - risk) * 0.8 + consistency * 0.45,
      archetype: 'The Calibrated Stoic',
      subtitle: 'You trade dramatic upside for crisp boundaries and known odds.',
    },
    {
      score: risk * 1.2 + (1 - loss) * 0.75 + (1 - ambiguity) * 0.5 + (1 - patience) * 0.3,
      archetype: 'The Velvet Gambler',
      subtitle: 'You lean directly into opacity and variance where others freeze.',
    },
    {
      score: trust * 1.0 + get('reciprocity') * 0.9 + patience * 0.35,
      archetype: 'The Vigilant Reciprocator',
      subtitle: 'You open with goodwill, then enforce quiet symmetry without nostalgia.',
    },
    {
      score: reflection * 1.05 + consistency * 0.75 + (1 - pattern) * 0.55,
      archetype: 'The Quiet Analyst',
      subtitle: 'You strip away wording and rhythm until only the expected value remains.',
    },
    {
      score: curiosity * 1.15 + (1 - ambiguity) * 0.5 + reflection * 0.35,
      archetype: 'The Cartographer of Doubt',
      subtitle: 'You willingly pay a price just to glimpse what is hidden behind the curtain.',
    },
    {
      score: pattern * 1.1 + (1 - reflection) * 0.45 + get('conformityBias') * 0.35,
      archetype: 'The Rhythm Weaver',
      subtitle: 'Even inside noise, your hands trace legible arcs of symmetry and alternation.',
    },
  ];

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}

function buildReceipts(history) {
  const scored = history.map((entry, idx) => {
    let priority = 1;
    if (entry.evaluation?.contradiction) priority += 4;
    if (entry.evaluation?.bluffed) priority += 3.5;
    if (entry.evaluation?.outsmarted) priority += 2.5;
    if (entry.type === 'meta_intervention') priority += 2.2;
    if (entry.type === 'entropy_duel') priority += 2.0;
    if (entry.type === 'trust_game') priority += 1.6;
    if (entry.proof?.verified) priority += 0.8;
    return { entry, idx, priority };
  });

  scored.sort((a, b) => b.priority - a.priority || a.idx - b.idx);

  return scored.slice(0, 7).map(({ entry }) => {
    const ev = entry.evaluation || {};
    return {
      id: entry.encounterId,
      encounterId: entry.encounterId,
      type: entry.type,
      act: entry.act,
      turnIndex: entry.turnIndex,
      title: entry.title,
      quote: ev.narrative || '',
      outcome: ev.headline || '',
      badge: ev.badge || (ev.matched ? 'Matched' : 'Diverged'),
      verdictTag: ev.verdictTag ?? null,
      verdictStamp: ev.verdictStamp ?? null,
      proofHash: entry.proof?.hash ?? null,
      verified: Boolean(entry.proof?.verified),
      traitImpact: (ev.traitUpdates || []).slice(0, 2).map((u) => ({
        traitKey: u.traitKey,
        label: TRAIT_META[u.traitKey]?.label ?? u.traitKey,
        mean: u.mean,
        note: u.note,
      })),
    };
  });
}

/**
 * Synthesizes the bespoke Act IV Monograph dossier grounded in real session measurements.
 */
export function buildMonograph(session) {
  const profile = getProfileSnapshot(session.model);
  const telemetrySummary = getTelemetrySummary(session.telemetry);
  const calibration = computeCalibrationStats(session.predictions || []);

  const entropyEntry = [...session.history].reverse().find((h) => h.type === 'entropy_duel');
  const entropyBits = entropyEntry?.evaluation?.extra?.entropyBits ?? null;
  const entropyAcc = entropyEntry?.evaluation?.extra?.systemAccuracy ?? null;

  const metrics = {
    brierScore: calibration.brierScore,
    logLoss: calibration.logLoss,
    accuracy: calibration.accuracy,
    entropyBits,
    entropySystemAccuracy: entropyAcc,
    reactanceDelta: calibration.reactanceDelta,
    sealedAccuracy: calibration.sealedAccuracy,
    announcedAccuracy: calibration.announcedAccuracy,
    bluffAccuracy: calibration.bluffAccuracy,
    framingConsistency: telemetrySummary.framingConsistency,
    framingReversals: telemetrySummary.framingReversalsCount,
    meanLatencyMs: telemetrySummary.meanLatencyMs,
    medianLatencyMs: telemetrySummary.medianLatencyMs,
    meanHesitation: telemetrySummary.meanHesitation,
    meanConfidence: Number(profile.meanConfidence.toFixed(4)),
    contradictionsCount: profile.contradictions.length,
    outsmartCount: session.outsmartCount,
    glassBoxVisits: telemetrySummary.glassBoxVisits,
  };

  const { archetype, subtitle } = deriveArchetype(profile.traits, metrics);

  const extremeKeys = [...TRAIT_KEYS].sort(
    (a, b) => Math.abs(profile.traits[b].mean - 0.5) - Math.abs(profile.traits[a].mean - 0.5),
  );
  const peakKey = extremeKeys[0];
  const peakTrait = profile.traits[peakKey];
  const peakPole = peakTrait.mean >= 0.5 ? peakTrait.meta.highLabel : peakTrait.meta.lowLabel;

  const brierText = calibration.count > 0 ? calibration.brierScore.toFixed(3) : '—';
  const entropyText = entropyBits !== null ? `${entropyBits.toFixed(2)} bits/move` : 'unmeasured';
  const reactancePct = Math.round(calibration.reactanceDelta * 100);

  const summary =
    `Here is what I kept in my margin notes after watching you play. Your loudest tell was ${peakTrait.meta.label} (${peakPole}, ${Math.round(peakTrait.mean * 100)}%). ` +
    `Across ${calibration.count} calls, I read you ${Math.round(calibration.accuracy * 100)}% of the time (Brier ${brierText}; 0.250 is a blind coin), ` +
    `while your rhythm hit ${entropyText}` +
    (telemetrySummary.framingPairsCount > 0
      ? ` and flipped ${telemetrySummary.framingReversalsCount} time${telemetrySummary.framingReversalsCount === 1 ? '' : 's'} when the same odds wore a new coat across ${telemetrySummary.framingPairsCount} mirror pair${telemetrySummary.framingPairsCount === 1 ? '' : 's'}.`
      : '.');

  const calibrationScore = Math.max(0, Math.min(100, Math.round((1 - calibration.brierScore / 0.35) * 100)));
  const sovereigntyScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        50 +
          (0.5 - calibration.accuracy) * 65 +
          session.outsmartCount * 4 +
          Math.max(0, calibration.reactanceDelta) * 25,
      ),
    ),
  );
  const winner =
    session.playerScore > session.systemScore
      ? 'player'
      : session.systemScore > session.playerScore
        ? 'system'
        : 'draw';

  const seals = `${session.outsmartCount} confident envelope${session.outsmartCount === 1 ? '' : 's'}`;

  const verdict = {
    systemScore: session.systemScore,
    playerScore: session.playerScore,
    outsmartCount: session.outsmartCount,
    winner,
    label:
      winner === 'player'
        ? 'You Slipped the Table'
        : winner === 'system'
          ? 'The Table Read You'
          : 'Dead Heat Across the Felt',
    calibrationScore,
    sovereigntyScore,
    statement:
      winner === 'player'
        ? `Fair play. You walked away ahead (${session.playerScore} to ${session.systemScore})${session.outsmartCount > 0 ? `, burning ${seals} on the way` : ''}.`
        : winner === 'system'
          ? `I finished ahead (${session.systemScore} to ${session.playerScore})${session.outsmartCount > 0 ? ` — though you still tore through ${seals} I was sure would hold` : ''}.`
          : `Dead even (${session.playerScore}–${session.systemScore}). Every time I tightened the knot, you shifted just fast enough to keep breathing.`,
  };

  const prevCycle = session.completedCycles?.length
    ? session.completedCycles[session.completedCycles.length - 1]
    : null;

  let counterfactualNote;
  if (prevCycle) {
    const prevAcc = Math.round((prevCycle.metrics?.accuracy ?? 0.5) * 100);
    const curAcc = Math.round(calibration.accuracy * 100);
    counterfactualNote = `Since Cycle ${prevCycle.cycle} (${prevCycle.archetype}, ${prevAcc}% read rate), Cycle ${session.cycle} (${session.cycleMode}) moved my read to ${curAcc}%. ${curAcc < prevAcc ? 'You learned to stop feeding me your habits.' : 'Even knowing I remember you, your signature kept showing through.'}`;
  } else if (calibration.sealedCount > 0 && calibration.announcedCount > 0) {
    counterfactualNote = `The difference between silence and spotlight: I read you at ${Math.round((calibration.sealedAccuracy ?? 0) * 100)}% inside a quiet envelope, versus ${Math.round((calibration.announcedAccuracy ?? 0) * 100)}% once I spoke my bet aloud (${reactancePct >= 0 ? '+' : ''}${reactancePct}pt shift). Being watched changes the hand.`;
  } else if (telemetrySummary.framingReversalsCount > 0) {
    counterfactualNote = `Change nothing about the math — only change the coat it wears — and your decision flipped. That is how much leverage phrasing quietly holds over instinct.`;
  } else {
    counterfactualNote = `Want a harder rematch? Counterfactual Mode reverses which door you see first and swaps the stranger across the table to test whether your spine bends with the lighting.`;
  }

  const lowestConfKey = profile.uncertainTraits[0];
  const cycleAdvice =
    `Come back for Cycle II (Adversarial) and I keep every line I just learned. I will press straight against ${peakTrait.meta.label} — and probe ${TRAIT_META[lowestConfKey]?.label ?? 'the blind spot I have not cornered yet'}. ` +
    (entropyBits !== null && entropyBits < 0.96
      ? 'Stop keeping neat rhythms in the Mind Reader; messy streaks are harder to trap.'
      : 'Watch the decoy envelopes next time — defiance on cue is still a pattern.');

  let intakeRead = null;
  const cold = session.interrogation?.coldRead;
  if (cold) {
    const firstTurn = session.history.find((h) => h.turnIndex === 0 && h.cycle === 1) ?? session.history[0];
    let comparisonNote;
    if (firstTurn) {
      const actualRisk = firstTurn.evaluation?.extra?.mathChoice === 'risk' || firstTurn.evaluation?.chosenId === 'risk';
      const betRisk = String(cold.openingBet || '').includes('coin flip');
      comparisonNote =
        actualRisk === betRisk
          ? `Intake call held: ${cold.caseCode} ("${cold.headline}") predicted your opening lean on Round 1 — and you delivered it.`
          : `Intake upset: ${cold.caseCode} ("${cold.headline}") called the opposite opening move on Round 1 — proof you shifted once real seals hit the table.`;
    } else {
      comparisonNote = `Entered from ${cold.caseCode} (${cold.deckTitle}) with ${cold.readPct}% baseline read.`;
    }

    intakeRead = {
      deckId: cold.deckId,
      deckTitle: cold.deckTitle,
      caseCode: cold.caseCode,
      headline: cold.headline,
      readPct: cold.readPct,
      stamps: [...(cold.stamps || [])],
      openingBet: cold.openingBet,
      tempoLabel: cold.tempoLabel,
      comparisonNote,
    };
  }

  return {
    cycle: session.cycle,
    cycleMode: session.cycleMode,
    generatedAt: Date.now(),
    archetype,
    subtitle,
    summary,
    verdict,
    metrics,
    receipts: buildReceipts(session.history),
    traitCurve: session.traitCurve.map((pt) => ({ ...pt, traits: { ...pt.traits } })),
    traits: profile.traits,
    orderedKeys: profile.orderedKeys,
    contradictions: profile.contradictions,
    calibrationBins: calibration.bins,
    counterfactualNote,
    cycleAdvice,
    intakeRead,
  };
}
