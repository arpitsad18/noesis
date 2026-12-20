import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERROGATION_DECKS,
  INTERROGATION_QUESTIONS,
  pickInterrogationSet,
  scoreInterrogationAnswer,
  buildColdRead,
} from '../src/engine/interrogation.js';
import { createModel, getProfileSnapshot, TRAIT_KEYS } from '../src/engine/model.js';
import { createTelemetry } from '../src/engine/telemetry.js';
import {
  createSession,
  startInterrogation,
  getInterrogationState,
  submitInterrogationAnswer,
  completeInterrogation,
  skipInterrogation,
  ensureCurrentCommitment,
  getCurrentEncounter,
  evaluateEntropyRound,
  evaluateTrustRound,
  submitResponse,
  advanceEncounter,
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

function pickOptionForPersona(question, persona) {
  let best = question.options[0];
  let bestScore = -Infinity;
  for (const opt of question.options) {
    let score = 0;
    for (const tr of opt.traits) {
      const target = persona.targets[tr.key];
      if (target !== undefined) {
        score -= Math.abs(tr.value - target) * (tr.weight ?? 1);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = opt;
    }
  }
  return best;
}

describe('interrogation.js — Room Zero decks, questions, replay proof & scoring', () => {
  it('defines 5 distinct decks and >=30 unique, schema-valid questions with balanced timed and pressProbe items', () => {
    assert.equal(INTERROGATION_DECKS.length, 5);
    const deckIds = new Set(INTERROGATION_DECKS.map((d) => d.id));
    assert.equal(deckIds.size, 5);
    for (const deck of INTERROGATION_DECKS) {
      assert.ok(deck.caseCode && deck.title && deck.subtitle && deck.opener && deck.closingLead);
    }

    assert.ok(
      INTERROGATION_QUESTIONS.length >= 30,
      `Expected >= 30 questions, got ${INTERROGATION_QUESTIONS.length}`,
    );
    const qIds = new Set();
    let timedCount = 0;
    let pressCount = 0;

    for (const q of INTERROGATION_QUESTIONS) {
      assert.equal(typeof q.id, 'string');
      assert.ok(!qIds.has(q.id), `Duplicate question id: ${q.id}`);
      qIds.add(q.id);
      assert.ok(q.prompt && q.prompt.trim().length > 0, `Empty prompt on ${q.id}`);
      assert.equal(q.options.length, 3, `Expected 3 options on ${q.id}`);

      const optIds = new Set();
      for (const opt of q.options) {
        assert.ok(opt.id && !optIds.has(opt.id), `Duplicate/missing option id on ${q.id}`);
        optIds.add(opt.id);
        assert.ok(opt.label && opt.stamp && opt.reaction);
        assert.ok(Array.isArray(opt.traits) && opt.traits.length > 0);
        for (const t of opt.traits) {
          assert.ok(TRAIT_KEYS.includes(t.key), `Invalid trait key ${t.key} on ${q.id}/${opt.id}`);
          assert.ok(t.value >= 0 && t.value <= 1, `Out-of-range value ${t.value} on ${q.id}/${opt.id}`);
        }
      }

      if (q.timed) {
        timedCount += 1;
        assert.ok(q.timeLimitSec >= 7 && q.timeLimitSec <= 9, `Unexpected timeLimitSec ${q.timeLimitSec} on ${q.id}`);
      }
      if (q.pressProbe) {
        pressCount += 1;
        assert.ok(Array.isArray(q.pressProbe.triggerOptionIds) && q.pressProbe.triggerOptionIds.length > 0);
        assert.ok(q.pressProbe.line && q.pressProbe.holdLabel && q.pressProbe.reviseLabel);
      }
    }

    assert.ok(timedCount >= 5, `Expected balanced timed items (>=5), got ${timedCount}`);
    assert.ok(pressCount >= 5, `Expected balanced pressProbe items (>=5), got ${pressCount}`);
  });

  it('produces 30/30 unique questions across 5 consecutive replays with deck rotation and required timed/press beats', () => {
    const rng = mulberry32(2026);
    const seenIds = [];
    const seenSet = new Set();
    let lastDeckId = null;
    const deckOrder = [];

    for (let run = 0; run < 5; run += 1) {
      const picked = pickInterrogationSet({ seenIds, lastDeckId, rng, count: 6 });
      assert.equal(picked.questions.length, 6);
      assert.equal(picked.cycledPool, false, `Run ${run + 1} should not cycle pool yet`);
      assert.notEqual(picked.deck.id, lastDeckId, `Deck repeated back-to-back on run ${run + 1}`);
      assert.ok(
        picked.questions.some((q) => q.timed === true),
        `Run ${run + 1} missing timed instinct question`,
      );
      assert.ok(
        picked.questions.some((q) => Boolean(q.pressProbe)),
        `Run ${run + 1} missing pressProbe lie-detector question`,
      );

      for (const q of picked.questions) {
        assert.ok(!seenSet.has(q.id), `Repeated question ${q.id} on run ${run + 1}`);
        seenSet.add(q.id);
        seenIds.push(q.id);
      }

      lastDeckId = picked.deck.id;
      deckOrder.push(picked.deck.id);
    }

    assert.equal(seenSet.size, 30, 'Expected 30/30 unique question IDs across 5 replays');
    assert.equal(new Set(deckOrder).size, 5, 'Expected all 5 distinct decks across 5 replays');
  });

  it('updates Bayesian posteriors, distinguishes REFLEX vs GUARDED tempo, and handles pressProbe hold vs revise', () => {
    const q = INTERROGATION_QUESTIONS.find((item) => Boolean(item.pressProbe));
    assert.ok(q);
    const triggerOptId = q.pressProbe.triggerOptionIds[0];
    const altOpt = q.options.find((o) => o.id !== triggerOptId);

    const modelFast = createModel();
    const telFast = createTelemetry();
    const priorVar = getProfileSnapshot(modelFast).traits[q.options[0].traits[0].key].variance;

    const fastRes = scoreInterrogationAnswer(modelFast, telFast, q, triggerOptId, {
      latencyMs: 1200,
      timedOut: false,
      hoverChanges: 0,
      pressed: true,
      revised: false,
    });
    assert.equal(fastRes.tempoTag, 'REFLEX');
    assert.ok(fastRes.traitsUpdated.length > 0);
    assert.ok(
      getProfileSnapshot(modelFast).traits[q.options.find((o) => o.id === triggerOptId).traits[0].key].count >= 1,
    );

    const modelSlow = createModel();
    const telSlow = createTelemetry();
    const slowRes = scoreInterrogationAnswer(modelSlow, telSlow, q, altOpt.id, {
      latencyMs: 8200,
      timedOut: false,
      hoverChanges: 3,
      pressed: true,
      revised: true,
      revisedFromId: triggerOptId,
    });
    assert.equal(slowRes.tempoTag, 'GUARDED');
    assert.equal(slowRes.revised, true);
    assert.ok(slowRes.readPct >= 1 && slowRes.readPct <= 100);

    // ConsistencyDrive should diverge cleanly between holding vs revising under pressure
    assert.notEqual(
      getProfileSnapshot(modelFast).traits.consistencyDrive.mean,
      getProfileSnapshot(modelSlow).traits.consistencyDrive.mean,
    );
    assert.ok(getProfileSnapshot(modelFast).meanConfidence > 0);
    assert.ok(priorVar > 0);

    // Timeout path maps cleanly to FROZEN
    const modelTimeout = createModel();
    const telTimeout = createTelemetry();
    const toRes = scoreInterrogationAnswer(modelTimeout, telTimeout, q, q.options[0].id, {
      latencyMs: 9000,
      timedOut: true,
    });
    assert.equal(toRes.tempoTag, 'FROZEN');
    assert.equal(toRes.timedOut, true);
  });
});

describe('session.js — Room Zero full lifecycle, Cold Read divergence & Monograph intakeRead', () => {
  async function runInterview(session, persona) {
    const startSnap = startInterrogation(session);
    assert.equal(startSnap.index, 0);
    assert.equal(startSnap.total, 6);
    assert.equal(startSnap.done, false);
    assert.equal(session.act, 'interrogation');
    assert.equal(getVisualSignals(session).act, 'interrogation');

    let pressSeen = 0;
    for (let step = 0; step < 6; step += 1) {
      const state = getInterrogationState(session);
      const q = state.currentQuestion;
      assert.ok(q, `Missing question at step ${step}`);
      const chosen = pickOptionForPersona(q, persona);
      let res = submitInterrogationAnswer(session, chosen.id, {
        latencyMs: persona.latencyMs,
        hoverChanges: persona.hoverChanges,
      });

      if (res.needsPress) {
        pressSeen += 1;
        assert.ok(res.press && res.press.line);
        const finalOpt = persona.reviseOnPress
          ? q.options.find((o) => o.id !== chosen.id)?.id ?? chosen.id
          : chosen.id;
        res = submitInterrogationAnswer(session, finalOpt, {
          latencyMs: persona.latencyMs + 900,
          hoverChanges: persona.hoverChanges + 1,
          pressed: true,
          revised: persona.reviseOnPress,
          revisedFromId: chosen.id,
          resolvedPress: true,
        });
        assert.equal(res.needsPress, false);
      }

      if (step < 5) {
        assert.equal(res.done, false);
      } else {
        assert.equal(res.done, true);
        assert.ok(res.coldRead);
      }
    }

    const doneState = getInterrogationState(session);
    assert.ok(doneState.coldRead);
    assert.ok(doneState.coldRead.headline);
    assert.equal(doneState.coldRead.profileLines.length, 3);
    assert.ok(doneState.coldRead.openingBet);
    assert.ok(doneState.coldRead.readPct >= 52 && doneState.coldRead.readPct <= 84);
    assert.ok(getGlassBoxSnapshot(session).intakeRead);
    return { coldRead: doneState.coldRead, pressSeen };
  }

  it('transitions from Room Zero to Cycle I with elevated confidence, populates Monograph intakeRead, and diverges across personas', async () => {
    const cautiousPersona = {
      latencyMs: 7400,
      hoverChanges: 2,
      reviseOnPress: true,
      targets: {
        lossAversion: 0.9,
        ambiguityAversion: 0.9,
        riskTolerance: 0.1,
        trustBaseline: 0.85,
        reciprocity: 0.8,
        cognitiveReflection: 0.9,
        consistencyDrive: 0.8,
        reactance: 0.15,
        temporalPatience: 0.9,
      },
    };
    const boldPersona = {
      latencyMs: 1100,
      hoverChanges: 0,
      reviseOnPress: false,
      targets: {
        lossAversion: 0.1,
        ambiguityAversion: 0.1,
        riskTolerance: 0.95,
        trustBaseline: 0.15,
        reciprocity: 0.25,
        cognitiveReflection: 0.2,
        consistencyDrive: 0.2,
        reactance: 0.95,
        temporalPatience: 0.15,
      },
    };

    const sessionA = createSession({ seed: 303 });
    const sessionB = createSession({ seed: 303 });
    const sessionBlank = createSession({ seed: 303 });
    skipInterrogation(sessionBlank);

    const runA = await runInterview(sessionA, cautiousPersona);
    const runB = await runInterview(sessionB, boldPersona);

    // Distinct Cold Reads & posteriors
    const snapA = getProfileSnapshot(sessionA.model);
    const snapB = getProfileSnapshot(sessionB.model);
    const snapBlank = getProfileSnapshot(sessionBlank.model);
    assert.ok(snapA.meanConfidence > snapBlank.meanConfidence + 0.1);
    assert.ok(snapB.meanConfidence > snapBlank.meanConfidence + 0.1);
    assert.notDeepEqual(runA.coldRead.profileLines, runB.coldRead.profileLines);
    assert.notEqual(runA.coldRead.headline, runB.coldRead.headline);

    // Serialization preserves Room Zero state
    const restored = createSession({ savedState: JSON.parse(JSON.stringify(serializeSession(sessionA))) });
    assert.equal(getInterrogationState(restored).coldRead.headline, runA.coldRead.headline);

    // Complete interrogation -> Cycle I Turn 1 keeping priors
    const handoff = completeInterrogation(sessionA);
    assert.equal(sessionA.act, 'observation');
    assert.ok(handoff.encounter);
    assert.ok(handoff.openingCallback);
    assert.ok(getProfileSnapshot(sessionA.model).meanConfidence > snapBlank.meanConfidence + 0.1);

    // Finish Cycle I and verify Monograph intakeRead populates
    for (let i = 0; i < 12; i += 1) {
      const enc = getCurrentEncounter(sessionA);
      await ensureCurrentCommitment(sessionA);
      let resp = {};
      if (enc.type === 'tactile_dilemma') resp = { choice: enc.variant === 'reflection' ? 'floor' : 'sure' };
      else if (enc.type === 'sealed_prediction') resp = { choice: enc.options[0].id };
      else if (enc.type === 'entropy_duel') {
        for (let k = 0; k < enc.totalRounds; k += 1) evaluateEntropyRound(sessionA, k % 2 ? 'R' : 'L');
      } else if (enc.type === 'trust_game') {
        for (let k = 0; k < enc.totalRounds; k += 1) evaluateTrustRound(sessionA, 'entrust');
      } else if (enc.type === 'ambiguity_vault') resp = { choice: 'known', peeked: false };
      else if (enc.type === 'temporal_impulse') resp = { rounds: [{ stopRatio: 0.3 }, { stopRatio: 0.3 }, { stopRatio: 0.3 }, { stopRatio: 0.3 }] };
      else if (enc.type === 'meta_intervention') resp = { choice: enc.options[0].id };
      await submitResponse(sessionA, resp, { latencyMs: 1800 });
      advanceEncounter(sessionA);
    }

    const mono = getMonograph(sessionA);
    assert.ok(mono.intakeRead, 'Expected Monograph intakeRead to be populated');
    assert.equal(mono.intakeRead.headline, runA.coldRead.headline);
    assert.ok(mono.intakeRead.comparisonNote);

    // resetSession clears interrogation cleanly
    resetSession(sessionA);
    assert.equal(sessionA.interrogation, null);
    assert.equal(sessionA.act, 'prologue');
  });

  it('supports buildColdRead standalone and skipInterrogation cleanly', () => {
    const model = createModel();
    const deck = INTERROGATION_DECKS[0];
    const read = buildColdRead(model, [], deck, createTelemetry());
    assert.equal(read.deckId, deck.id);
    assert.ok(read.headline && read.openingBet);

    const s = createSession({ seed: 9 });
    const enc = skipInterrogation(s);
    assert.equal(s.act, 'observation');
    assert.equal(s.interrogation, null);
    assert.ok(enc);
  });
});
