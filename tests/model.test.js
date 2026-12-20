import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRAIT_KEYS,
  TRAIT_META,
  PRIOR_MEAN,
  PRIOR_VARIANCE,
  MIN_VARIANCE,
  MAX_VARIANCE,
  createModel,
  updateTrait,
  recordContradiction,
  getTrait,
  getProfileSnapshot,
  serializeModel,
  deserializeModel,
} from '../src/engine/model.js';

const EXPECTED_TRAITS = [
  'lossAversion',
  'riskTolerance',
  'trustBaseline',
  'reciprocity',
  'ambiguityAversion',
  'cognitiveReflection',
  'epistemicCuriosity',
  'conformityBias',
  'reactance',
  'temporalPatience',
  'consistencyDrive',
  'patternBelief',
];

describe('model.js — Bayesian latent trait model', () => {
  it('exposes the exact 12 TRAIT_KEYS and complete TRAIT_META entries', () => {
    assert.equal(TRAIT_KEYS.length, 12);
    assert.deepEqual([...TRAIT_KEYS], EXPECTED_TRAITS);
    assert.ok(Object.isFrozen(TRAIT_KEYS));

    for (const key of TRAIT_KEYS) {
      const meta = TRAIT_META[key];
      assert.ok(meta, `Missing TRAIT_META for ${key}`);
      assert.equal(typeof meta.label, 'string');
      assert.ok(meta.label.length > 0);
      assert.equal(typeof meta.lowLabel, 'string');
      assert.ok(meta.lowLabel.length > 0);
      assert.equal(typeof meta.highLabel, 'string');
      assert.ok(meta.highLabel.length > 0);
      assert.equal(typeof meta.description, 'string');
      assert.ok(meta.description.length > 0);
      assert.equal(typeof meta.citation, 'string');
      assert.ok(meta.citation.length > 0);
    }
  });

  it('initializes every trait at prior mean/variance with zero confidence and count', () => {
    const model = createModel();
    for (const key of TRAIT_KEYS) {
      const t = getTrait(model, key);
      assert.equal(t.mean, PRIOR_MEAN);
      assert.equal(t.variance, PRIOR_VARIANCE);
      assert.equal(t.confidence, 0);
      assert.equal(t.count, 0);
      assert.deepEqual(t.history, []);
      assert.ok(t.ciLow >= 0 && t.ciLow <= t.mean);
      assert.ok(t.ciHigh <= 1 && t.ciHigh >= t.mean);
    }
    assert.throws(() => getTrait(model, 'notATrait'), /Unknown trait key/);
    assert.throws(() => updateTrait(model, 'notATrait', 0.5, 1), /Unknown trait key/);
  });

  it('performs precision-weighted Bayesian updates and shrinks variance monotonically on consistent evidence', () => {
    const model = createModel();
    let prevVar = PRIOR_VARIANCE;
    let prevConf = 0;

    for (let i = 0; i < 6; i += 1) {
      const res = updateTrait(model, 'riskTolerance', 0.85, 1.0, `Obs ${i + 1}`);
      assert.ok(res.mean > PRIOR_MEAN, 'Mean should shift toward 0.85');
      assert.ok(res.variance < prevVar, `Variance should shrink at step ${i + 1}`);
      assert.ok(res.confidence > prevConf, `Confidence should rise at step ${i + 1}`);
      assert.equal(res.conflict, false);
      prevVar = res.variance;
      prevConf = res.confidence;
    }

    // Verify exact precision weighting: higher weight pulls posterior closer to observation.
    const lowW = createModel();
    const highW = createModel();
    const rLow = updateTrait(lowW, 'trustBaseline', 0.9, 0.3, 'weak');
    const rHigh = updateTrait(highW, 'trustBaseline', 0.9, 2.5, 'strong');
    assert.ok(rHigh.mean > rLow.mean, 'Higher weight should exert stronger posterior pull');
    assert.ok(rHigh.variance < rLow.variance, 'Higher weight should shrink variance more');
  });

  it('enforces [0, 1] bounds for mean, confidence, CI, and clamps extreme observations/weights', () => {
    const model = createModel();
    const high = updateTrait(model, 'lossAversion', 999, 100, 'extreme high');
    assert.ok(high.mean >= 0 && high.mean <= 1);
    assert.ok(high.confidence >= 0 && high.confidence <= 1);
    assert.ok(high.variance >= MIN_VARIANCE && high.variance <= MAX_VARIANCE);

    const low = updateTrait(model, 'ambiguityAversion', -42, 0.0001, 'extreme low');
    assert.ok(low.mean >= 0 && low.mean <= 1);
    assert.ok(low.confidence >= 0 && low.confidence <= 1);
    assert.ok(low.variance >= MIN_VARIANCE && low.variance <= MAX_VARIANCE);

    const snap = getProfileSnapshot(model);
    for (const key of TRAIT_KEYS) {
      const t = snap.traits[key];
      assert.ok(t.mean >= 0 && t.mean <= 1);
      assert.ok(t.confidence >= 0 && t.confidence <= 1);
      assert.ok(t.ciLow >= 0 && t.ciLow <= 1);
      assert.ok(t.ciHigh >= 0 && t.ciHigh <= 1);
    }
  });

  it('flags conflicting high-weight evidence and softens certainty relative to consistent evidence', () => {
    const consistent = createModel();
    const conflicted = createModel();

    for (let i = 0; i < 4; i += 1) {
      updateTrait(consistent, 'reactance', 0.12, 1.4, 'compliant');
      updateTrait(conflicted, 'reactance', 0.12, 1.4, 'compliant');
    }

    const rConsistent = updateTrait(consistent, 'reactance', 0.14, 2.0, 'still compliant');
    const rConflict = updateTrait(conflicted, 'reactance', 0.95, 2.0, 'sudden defiance', {
      encounterId: 'enc-9',
    });

    assert.equal(rConsistent.conflict, false);
    assert.equal(rConflict.conflict, true, 'Sharp reversal with high weight must trigger conflict');
    assert.ok(rConflict.zScore >= 1.15);
    assert.ok(
      rConflict.variance > rConsistent.variance,
      'Conflicting evidence must leave higher posterior variance than consistent evidence of equal weight',
    );
    assert.ok(
      rConflict.confidence < rConsistent.confidence,
      'Conflicting evidence must yield lower certainty than consistent evidence',
    );
    assert.ok(rConflict.contradiction, 'Conflict should auto-create a contradiction record');
    assert.equal(rConflict.contradiction.id, 'conflict-reactance');
    assert.ok(rConflict.contradiction.pairIds.includes('enc-9'));
    assert.equal(conflicted.contradictions.length, 1);

    // Silent conflict should not push into contradictions log.
    const silentModel = createModel();
    updateTrait(silentModel, 'reactance', 0.1, 1.5, 'seed');
    updateTrait(silentModel, 'reactance', 0.1, 1.5, 'seed');
    const silentRes = updateTrait(silentModel, 'reactance', 0.95, 2.0, 'silent flip', {
      silent: true,
    });
    assert.equal(silentRes.conflict, true);
    assert.equal(silentRes.contradiction, null);
    assert.equal(silentModel.contradictions.length, 0);
  });

  it('deduplicates recordContradiction entries by id and merges metadata', () => {
    const model = createModel();
    const first = recordContradiction(model, {
      id: 'framing-pair-1',
      type: 'framing_reversal',
      title: 'Framing Reversal',
      detail: 'Initial reversal',
      severity: 0.6,
      pairIds: ['pair-1'],
    });
    assert.equal(first.occurrences, 1);
    assert.equal(model.contradictions.length, 1);

    const second = recordContradiction(model, {
      id: 'framing-pair-1',
      type: 'framing_reversal',
      title: 'Framing Reversal',
      detail: 'Repeated reversal',
      severity: 0.92,
      pairIds: ['pair-2'],
    });
    assert.equal(model.contradictions.length, 1, 'Duplicate ids should merge instead of duplicating');
    assert.equal(second.occurrences, 2);
    assert.equal(second.severity, 0.92);
    assert.deepEqual(second.pairIds, ['pair-1', 'pair-2']);
    assert.equal(second.detail, 'Repeated reversal');
  });

  it('roundtrips cleanly through serializeModel -> JSON -> deserializeModel', () => {
    const model = createModel();
    updateTrait(model, 'lossAversion', 0.88, 1.2, 'Loss-sensitive choice', { encounterId: 'e1' });
    updateTrait(model, 'trustBaseline', 0.15, 1.5, 'Defected early', { encounterId: 'e2' });
    updateTrait(model, 'trustBaseline', 0.92, 1.8, 'Suddenly trusted', { encounterId: 'e3' });
    recordContradiction(model, {
      id: 'manual-c1',
      type: 'custom',
      title: 'Manual',
      detail: 'Note',
      severity: 0.7,
      pairIds: ['a', 'b'],
    });

    const serialized = serializeModel(model);
    const json = JSON.stringify(serialized);
    const restored = deserializeModel(JSON.parse(json));

    assert.equal(restored.revision, model.revision);
    assert.equal(restored.createdAt, model.createdAt);
    assert.deepEqual(restored.contradictions, model.contradictions);
    assert.deepEqual(restored.evidenceLog, model.evidenceLog);

    for (const key of TRAIT_KEYS) {
      const a = getTrait(model, key);
      const b = getTrait(restored, key);
      assert.equal(b.mean, a.mean);
      assert.equal(b.variance, a.variance);
      assert.equal(b.confidence, a.confidence);
      assert.equal(b.count, a.count);
      assert.deepEqual(b.history, a.history);
    }

    // Mutating restored must not leak back to original.
    updateTrait(restored, 'patternBelief', 0.95, 1.5, 'mutated');
    assert.equal(getTrait(model, 'patternBelief').count, 0);
    assert.equal(getTrait(restored, 'patternBelief').count, 1);
  });

  it('orders uncertainTraits descending by variance in getProfileSnapshot', () => {
    const model = createModel();
    updateTrait(model, 'temporalPatience', 0.8, 2.0, 'observed');
    updateTrait(model, 'temporalPatience', 0.82, 2.0, 'observed again');
    const snap = getProfileSnapshot(model);
    assert.equal(snap.orderedKeys.length, 12);
    assert.equal(snap.uncertainTraits[snap.uncertainTraits.length - 1], 'temporalPatience');
    assert.equal(snap.evidenceCount, 2);
    assert.ok(snap.meanConfidence > 0);
  });
});
