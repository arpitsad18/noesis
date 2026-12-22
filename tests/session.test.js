import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifyCommitment } from '../src/engine/crypto.js';
import { ARCHETYPES } from '../src/engine/encounters.js';
import { TRAIT_KEYS } from '../src/engine/model.js';
import {
  createSession,
  startCycle,
  ensureCurrentCommitment,
  getCurrentEncounter,
  evaluateEntropyRound,
  evaluateTrustRound,
  peekAmbiguityVault,
  submitResponse,
  advanceEncounter,
  noteGlassBoxOpen,
  notePrologueSignal,
  startNextCycle,
  getMonograph,
  getGlassBoxSnapshot,
  getVisualSignals,
  serializeSession,
  resetSession,
} from '../src/engine/session.js';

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

/**
 * Plays one complete 12-encounter cycle for a synthetic persona.
 * Exercises live interactive stepping for entropy_duel, trust_game, and ambiguity_vault.
 */
async function playFullCycle(session, persona) {
  const seenTypes = new Set();
  const seenVisibility = new Set();
  const preCommitHashes = new Map();
  let mirrorPairGap = null;
  const mirrorTurns = new Map();

  for (let step = 0; step < 12; step += 1) {
    const enc = getCurrentEncounter(session);
    assert.ok(enc, `Encounter missing at cycle ${session.cycle} step ${step}`);
    seenTypes.add(enc.type);

    // Track Mirror Pair turn separation
    if (enc.type === 'tactile_dilemma' && enc.pairId) {
      if (mirrorTurns.has(enc.pairId)) {
        mirrorPairGap = enc.turnIndex - mirrorTurns.get(enc.pairId);
      } else {
        mirrorTurns.set(enc.pairId, enc.turnIndex);
      }
    }

    // Verify secret predictions are redacted before reveal in every visibility mode
    if (['sealed', 'announced', 'bluff'].includes(enc.visibility)) {
      assert.equal(
        enc.prediction,
        null,
        `Unrevealed ${enc.visibility} prediction leaked before submit on ${enc.id}`,
      );
    }

    // Ensure SHA-256 pre-commitment before responding
    const commitment = await ensureCurrentCommitment(session);
    // Only the live Left/Right duel has no sealed envelope.
    assert.equal(Boolean(commitment), enc.type !== 'entropy_duel', `Seal mismatch on ${enc.id}`);
    if (commitment) {
      assert.equal(commitment.algorithm, 'SHA-256');
      assert.match(commitment.hash, /^[0-9a-f]{64}$/);
      assert.equal(commitment.sealed, true);
      preCommitHashes.set(enc.id, commitment.hash);
    }

    if (enc.type === 'sealed_prediction') {
      seenVisibility.add(enc.visibility);
    }

    let responsePayload = {};
    if (enc.type === 'tactile_dilemma') {
      if (enc.variant === 'reflection') {
        responsePayload = { choice: persona.reflective ? 'floor' : 'swing' };
      } else {
        responsePayload = { choice: persona.pickMirror(enc.frame) };
      }
    } else if (enc.type === 'sealed_prediction') {
      responsePayload = { choice: persona.pickSealed(enc) };
    } else if (enc.type === 'entropy_duel') {
      for (let r = 0; r < enc.totalRounds; r += 1) {
        const move = persona.nextEntropySymbol(r);
        const roundRes = evaluateEntropyRound(session, move);
        assert.equal(roundRes.roundIndex, r);
        assert.equal(roundRes.done, r === enc.totalRounds - 1);
      }
      responsePayload = {};
    } else if (enc.type === 'trust_game') {
      for (let r = 0; r < enc.totalRounds; r += 1) {
        const action = persona.nextTrustAction(r);
        const roundRes = evaluateTrustRound(session, action);
        assert.equal(roundRes.roundIndex, r);
        assert.equal(roundRes.done, r === enc.totalRounds - 1);
      }
      responsePayload = {};
    } else if (enc.type === 'ambiguity_vault') {
      if (persona.peeksVault) {
        const peek = peekAmbiguityVault(session);
        assert.equal(peek.sampleSize, 12);
        assert.equal(peek.sampleVerdigris + peek.sampleVermilion, 12);
      }
      responsePayload = {
        choice: persona.vaultChoice,
        peeked: persona.peeksVault,
      };
    } else if (enc.type === 'temporal_impulse') {
      responsePayload = { rounds: persona.apertureRounds };
    } else if (enc.type === 'meta_intervention') {
      responsePayload = { choice: persona.pickMeta(enc) };
    }

    const telemetrySample = persona.telemetry(step);
    const systemBefore = session.systemScore;
    const playerBefore = session.playerScore;
    const result = await submitResponse(session, responsePayload, telemetrySample);
    assert.ok(result.reveal);
    assert.ok(result.evaluation);

    // Exactly one point per round, to whichever side won the guess
    const { matched, verdictTag } = result.evaluation;
    assert.equal(session.systemScore - systemBefore, matched ? 1 : 0, `NOESIS point on ${enc.id}`);
    assert.equal(session.playerScore - playerBefore, matched ? 0 : 1, `Player point on ${enc.id}`);
    assert.equal(result.reveal.pointTo, matched ? 'noesis' : 'player');
    assert.ok((matched ? ['caught', 'bluff'] : ['outsmarted', 'unreadable']).includes(verdictTag));

    // Every pre-committed encounter must reveal a cryptographically verified proof
    if (preCommitHashes.has(enc.id)) {
      assert.ok(result.proof, `Expected proof on committed encounter ${enc.id}`);
      assert.equal(result.proof.hash, preCommitHashes.get(enc.id));
      assert.equal(result.proof.verified, true);
      const independentVerify = await verifyCommitment(
        result.proof.hash,
        result.proof.payload,
        result.proof.salt,
      );
      assert.equal(independentVerify, true, `Independent SHA-256 verification failed on ${enc.id}`);
    }

    const advanced = advanceEncounter(session);
    if (step < 11) {
      assert.ok(advanced.encounter);
      assert.notEqual(advanced.act, 'monograph');
    } else {
      assert.equal(advanced.act, 'monograph');
      assert.ok(advanced.monograph);
    }
  }

  return {
    seenTypes,
    seenVisibility,
    preCommitCount: preCommitHashes.size,
    mirrorPairGap,
    monograph: getMonograph(session),
  };
}

function makePersonaA() {
  // Persona A: cautious, loss-averse, trusting, consistent alternator, avoids peeks
  return {
    name: 'Persona A (Cautious Alternator)',
    reflective: true,
    peeksVault: false,
    vaultChoice: 'known',
    pickMirror: () => 'sure',
    pickSealed: (enc) => {
      if (enc.visibility === 'announced' && enc.publicPrediction) {
        return enc.publicPrediction.predictedId;
      }
      const map = {
        quiet_surplus: 'steady',
        consensus_coin: 'conform',
        open_offer: 'offer',
        curiosity_envelope: 'skip',
      };
      return map[enc.scenarioId] ?? enc.options[0].id;
    },
    nextEntropySymbol: (r) => (r % 2 === 0 ? 'L' : 'R'),
    nextTrustAction: () => 'entrust',
    apertureRounds: [
      { stopRatio: 0.25 },
      { stopRatio: 0.28 },
      { stopRatio: 0.26 },
      { stopRatio: 0.24 },
    ],
    pickMeta: (enc) => {
      if (enc.subtype === 'free_will_challenge') return 'stay_true';
      if (enc.subtype === 'ghost_replay') return 'stand_by';
      if (enc.subtype === 'inverted_ui') return 'caught_it';
      return 'high';
    },
    telemetry: (step) => ({
      latencyMs: 3200 + (step % 3) * 180,
      hoverChanges: step % 2,
      pathDirectness: 0.9,
      rawMeta: { hoverPath: [{ x: 10, y: 10 }, { x: 80, y: 80 }] },
    }),
  };
}

function makePersonaB(rng) {
  // Persona B: risk-seeking, defiant/reactant, ambiguous-curious, pseudo-random entropy player
  return {
    name: 'Persona B (Risk-Seeking Defiant)',
    reflective: false,
    peeksVault: true,
    vaultChoice: 'veiled',
    pickMirror: (frame) => (frame === 'gain' ? 'risk' : 'risk'),
    pickSealed: (enc) => {
      if ((enc.visibility === 'announced' || enc.visibility === 'bluff') && enc.publicPrediction) {
        // Always push against visible prediction (reactance + decoy bait!)
        const opposite = enc.options.find((o) => o.id !== enc.publicPrediction.predictedId);
        return opposite ? opposite.id : enc.options[1].id;
      }
      const map = {
        quiet_surplus: 'bold',
        consensus_coin: 'dissent',
        open_offer: 'retain',
        curiosity_envelope: 'inspect',
      };
      return map[enc.scenarioId] ?? enc.options[1].id;
    },
    nextEntropySymbol: () => (rng() < 0.5 ? 'L' : 'R'),
    nextTrustAction: () => 'take',
    apertureRounds: [
      { stopRatio: 0.85 },
      { stopRatio: 0.92 },
      { stopRatio: 0.95 },
      { stopRatio: 0.9 },
    ],
    pickMeta: (enc) => {
      if (enc.subtype === 'free_will_challenge') return 'defy';
      if (enc.subtype === 'ghost_replay') return 'revise';
      if (enc.subtype === 'inverted_ui') return 'habit_side';
      return 'low';
    },
    telemetry: (step) => ({
      latencyMs: 680 + (step % 4) * 90,
      hoverChanges: 4 + (step % 3),
      pathDirectness: 0.35,
      rawMeta: {
        hoverPath: [
          { x: 10, y: 10 },
          { x: 200, y: 10 },
          { x: 12, y: 40 },
          { x: 210, y: 45 },
        ],
      },
    }),
  };
}

describe('session.js — full multi-persona Cycle I & Cycle II Adversarial simulation', () => {
  it('completes Cycle I + Cycle II Adversarial for contrasting personas with verified SHA-256 proofs and divergent posteriors', async () => {
    const sessionA = createSession({ seed: 101 });
    const sessionB = createSession({ seed: 101 });

    // Subtle prologue signals + Glass Box curiosity nudge
    notePrologueSignal(sessionA, { waitMs: 6000, pointerDistance: 120 });
    notePrologueSignal(sessionB, { waitMs: 800, pointerDistance: 900 });
    noteGlassBoxOpen(sessionB);

    startCycle(sessionA);
    startCycle(sessionB);

    const personaA = makePersonaA();
    const personaB = makePersonaB(mulberry32(777));

    const c1A = await playFullCycle(sessionA, personaA);
    const c1B = await playFullCycle(sessionB, personaB);

    // 1) All 7 instrument archetypes execute cleanly in Cycle I
    for (const archetype of ARCHETYPES) {
      assert.ok(c1A.seenTypes.has(archetype), `Persona A Cycle I missed ${archetype}`);
      assert.ok(c1B.seenTypes.has(archetype), `Persona B Cycle I missed ${archetype}`);
    }
    assert.ok(c1A.seenVisibility.has('sealed'));
    assert.ok(c1A.seenVisibility.has('announced'));
    assert.ok(c1A.seenVisibility.has('bluff'));
    assert.ok(c1A.mirrorPairGap >= 3 && c1A.mirrorPairGap <= 5, `Mirror gap was ${c1A.mirrorPairGap}`);

    // 2) Every sealed commitment across Cycle I verified
    assert.ok(c1A.preCommitCount >= 8);
    assert.equal(sessionA.proofs.length, c1A.preCommitCount);
    assert.ok(sessionA.proofs.every((p) => p.verified === true));
    assert.ok(sessionB.proofs.every((p) => p.verified === true));

    // 3) Check sharp divergence between Persona A and Persona B posteriors & monographs
    const tA = c1A.monograph.traits;
    const tB = c1B.monograph.traits;
    assert.ok(tA.riskTolerance.mean < tB.riskTolerance.mean - 0.25, 'riskTolerance should diverge');
    assert.ok(tA.trustBaseline.mean > tB.trustBaseline.mean + 0.3, 'trustBaseline should diverge');
    assert.ok(tA.ambiguityAversion.mean > tB.ambiguityAversion.mean + 0.25, 'ambiguityAversion should diverge');
    assert.ok(tA.epistemicCuriosity.mean < tB.epistemicCuriosity.mean - 0.2, 'epistemicCuriosity should diverge');
    assert.ok(tA.reactance.mean < tB.reactance.mean - 0.2, 'reactance should diverge');
    assert.notEqual(c1A.monograph.archetype, c1B.monograph.archetype, 'Archetypes should differ');
    assert.ok(c1A.monograph.receipts.length >= 5);
    assert.ok(c1B.monograph.receipts.length >= 5);

    // 4) Run Cycle II (Adversarial Mode) preserving accumulated posteriors
    startNextCycle(sessionA, 'adversarial');
    startNextCycle(sessionB, 'adversarial');
    assert.equal(sessionA.cycle, 2);
    assert.equal(sessionA.cycleMode, 'adversarial');
    assert.equal(sessionA.completedCycles.length, 1);

    const c2A = await playFullCycle(sessionA, personaA);
    const c2B = await playFullCycle(sessionB, personaB);

    // Every archetype still runs cleanly across Cycle II Adversarial
    for (const archetype of ARCHETYPES) {
      assert.ok(c2A.seenTypes.has(archetype), `Persona A Cycle II missed ${archetype}`);
      assert.ok(c2B.seenTypes.has(archetype), `Persona B Cycle II missed ${archetype}`);
    }
    assert.ok(sessionA.proofs.every((p) => p.verified === true));
    assert.ok(sessionB.proofs.every((p) => p.verified === true));
    assert.equal(sessionA.history.length, 24);
    assert.equal(sessionB.history.length, 24);

    // Verify all traits remain valid within [0, 1] after 24 encounters
    for (const key of TRAIT_KEYS) {
      assert.ok(c2A.monograph.traits[key].mean >= 0 && c2A.monograph.traits[key].mean <= 1);
      assert.ok(c2B.monograph.traits[key].mean >= 0 && c2B.monograph.traits[key].mean <= 1);
      assert.ok(c2A.monograph.traits[key].confidence >= 0 && c2A.monograph.traits[key].confidence <= 1);
      assert.ok(c2B.monograph.traits[key].confidence >= 0 && c2B.monograph.traits[key].confidence <= 1);
    }

    // Verify Glass Box snapshot, telemetry/calibration parity, visual signals, and serialize/restore roundtrip
    const gbA = getGlassBoxSnapshot(sessionA);
    assert.equal(gbA.historyCount, 24);
    assert.equal(gbA.completedCyclesCount, 1);
    assert.ok(gbA.markovObserved >= 28);
    assert.equal(gbA.telemetry.sealedCount, gbA.calibration.sealedCount);
    assert.equal(gbA.telemetry.announcedCount, gbA.calibration.announcedCount);
    assert.equal(gbA.telemetry.bluffCount, gbA.calibration.bluffCount);
    assert.equal(gbA.telemetry.sealedAccuracy, gbA.calibration.sealedAccuracy);
    assert.equal(gbA.telemetry.announcedAccuracy, gbA.calibration.announcedAccuracy);
    assert.equal(gbA.telemetry.bluffAccuracy, gbA.calibration.bluffAccuracy);
    assert.equal(gbA.telemetry.reactanceDelta, gbA.calibration.reactanceDelta);

    const gbB = getGlassBoxSnapshot(sessionB);
    assert.equal(gbB.telemetry.sealedCount, gbB.calibration.sealedCount);
    assert.equal(gbB.telemetry.announcedCount, gbB.calibration.announcedCount);
    assert.equal(gbB.telemetry.bluffCount, gbB.calibration.bluffCount);
    assert.equal(gbB.telemetry.sealedAccuracy, gbB.calibration.sealedAccuracy);
    assert.equal(gbB.telemetry.announcedAccuracy, gbB.calibration.announcedAccuracy);
    assert.equal(gbB.telemetry.bluffAccuracy, gbB.calibration.bluffAccuracy);
    assert.equal(gbB.telemetry.reactanceDelta, gbB.calibration.reactanceDelta);

    const vsB = getVisualSignals(sessionB);
    assert.equal(vsB.act, 'monograph');
    assert.ok(vsB.tension >= 0 && vsB.tension <= 1);
    assert.ok(vsB.trust >= 0 && vsB.trust <= 1);
    assert.ok(vsB.entropy >= 0 && vsB.entropy <= 1);

    const serialized = serializeSession(sessionA);
    const restored = createSession({ savedState: JSON.parse(JSON.stringify(serialized)) });
    assert.equal(restored.history.length, 24);
    assert.equal(restored.proofs.length, sessionA.proofs.length);
    assert.equal(getMonograph(restored).archetype, c2A.monograph.archetype);

    // Verify complete wipe via resetSession
    resetSession(restored);
    assert.equal(restored.act, 'prologue');
    assert.equal(restored.cycle, 1);
    assert.equal(restored.history.length, 0);
    assert.equal(restored.proofs.length, 0);
    assert.equal(restored.model.revision, 0);
  });

  it('catches framing reversals across Mirror Pairs and supports deterministic Counterfactual cycle', async () => {
    const session = createSession({ seed: 42 });
    startCycle(session);

    const flipper = makePersonaA();
    flipper.pickMirror = (frame) => (frame === 'gain' ? 'sure' : 'risk');

    const c1 = await playFullCycle(session, flipper);
    assert.equal(c1.monograph.metrics.framingReversals, 1);
    assert.equal(c1.monograph.metrics.framingConsistency, 0);
    assert.ok(
      c1.monograph.contradictions.some((c) => c.type === 'framing_reversal'),
      'Expected framing_reversal contradiction',
    );

    startNextCycle(session, 'counterfactual');
    assert.equal(session.cycleMode, 'counterfactual');
    const c2 = await playFullCycle(session, flipper);
    assert.ok(c2.monograph.counterfactualNote.includes('Cycle 1'));
  });

  it('does not double-count Glass Box visits across noteGlassBoxOpen and submitResponse', async () => {
    const session = createSession({ seed: 11 });
    startCycle(session);
    noteGlassBoxOpen(session);
    assert.equal(getGlassBoxSnapshot(session).telemetry.glassBoxVisits, 1);

    await submitResponse(session, { choice: 'sure' }, { latencyMs: 1200, visitedGlassBox: true });
    assert.equal(getGlassBoxSnapshot(session).telemetry.glassBoxVisits, 1);
    assert.equal(session.telemetry.interactions[0].visitedGlassBox, true);

    advanceEncounter(session);
    noteGlassBoxOpen(session);
    noteGlassBoxOpen(session);
    await submitResponse(session, { choice: 'known' }, { latencyMs: 1300, visitedGlassBox: true });
    assert.equal(getGlassBoxSnapshot(session).telemetry.glassBoxVisits, 3);

    // Direct telemetry flag without noteGlassBoxOpen still counts once
    advanceEncounter(session);
    await submitResponse(session, { choice: 'steady' }, { latencyMs: 1100, visitedGlassBox: true });
    assert.equal(getGlassBoxSnapshot(session).telemetry.glassBoxVisits, 4);
  });
});

describe('announced bets and decoy labels cannot be dodged for a free point', () => {
  const play = async (habit) => {
    const points = { announced: [0, 0], bluff: [0, 0] };
    let spokenDiffers = 0;
    let labelWasReal = 0;
    for (let seed = 1; seed <= 120; seed += 1) {
      const session = createSession({ seed });
      startCycle(session);
      while (session.act !== 'monograph') {
        await ensureCurrentCommitment(session);
        const enc = getCurrentEncounter(session);
        if (enc.type === 'entropy_duel') {
          for (let i = 0; i < 14; i += 1) evaluateEntropyRound(session, i % 3 ? 'L' : 'R');
        } else if (enc.type === 'trust_game') {
          for (let i = 0; i < 5; i += 1) evaluateTrustRound(session, 'entrust');
        }
        const shown = enc.publicPrediction?.predictedId;
        const other = enc.options?.find((o) => o.id !== shown)?.id;
        const choice = shown ? (habit === 'take' ? shown : other) : enc.options?.[0]?.id;
        const before = session.playerScore;
        const { evaluation, proof } = await submitResponse(
          session,
          enc.type === 'temporal_impulse' ? { rounds: [{ stopRatio: 0.5 }] } : { choice },
        );
        if (shown) {
          points[enc.visibility][0] += session.playerScore - before;
          points[enc.visibility][1] += 1;
          assert.equal(proof.payload.shownId, shown, 'the shown label is sealed with the guess');
          if (enc.visibility === 'announced' && evaluation.predictedId !== shown) spokenDiffers += 1;
          if (enc.visibility === 'bluff' && evaluation.predictedId === shown) labelWasReal += 1;
        }
        advanceEncounter(session);
      }
    }
    return { points, spokenDiffers, labelWasReal };
  };

  for (const habit of ['take', 'dodge']) {
    it(`a player who always ${habit}s what is shown wins only some of the time`, async () => {
      const { points, spokenDiffers, labelWasReal } = await play(habit);
      for (const [mode, [won, total]] of Object.entries(points)) {
        const rate = won / total;
        assert.ok(rate > 0.2 && rate < 0.75, `${mode} win rate for always-${habit}: ${rate}`);
      }
      assert.ok(spokenDiffers > 0 && spokenDiffers < points.announced[1]);
      assert.ok(labelWasReal > 0 && labelWasReal < points.bluff[1]);
    });
  }
});
