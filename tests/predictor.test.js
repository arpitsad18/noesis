import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  randomSalt,
  canonicalStringify,
  createCommitment,
  verifyCommitment,
} from '../src/engine/crypto.js';
import {
  createMarkovEnsemble,
  predictNextSymbol,
  observeSymbol,
  serializeMarkovEnsemble,
  deserializeMarkovEnsemble,
  computeShannonEntropy,
  computeSequenceEntropyDetails,
  predictChoice,
  computeCalibrationStats,
} from '../src/engine/predictor.js';
import { createModel, updateTrait } from '../src/engine/model.js';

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

function runSequence(sequence, symbols = ['L', 'R']) {
  const ensemble = createMarkovEnsemble();
  const history = [];
  let hits = 0;
  let postWarmupHits = 0;
  let postWarmupCount = 0;

  for (let i = 0; i < sequence.length; i += 1) {
    const actual = sequence[i];
    const pred = predictNextSymbol(ensemble, history, symbols);
    const res = observeSymbol(ensemble, history, actual, symbols);
    assert.equal(res.predicted, pred.predicted);
    assert.equal(res.matched, pred.predicted === actual);
    if (res.matched) hits += 1;
    if (i >= 6) {
      postWarmupCount += 1;
      if (res.matched) postWarmupHits += 1;
    }
    history.push(actual);
  }
  return {
    accuracy: hits / sequence.length,
    postWarmupAccuracy: postWarmupCount > 0 ? postWarmupHits / postWarmupCount : 0,
    ensemble,
  };
}

describe('crypto.js — SHA-256 commitment scheme', () => {
  it('generates distinct random hex salts of expected byte length', () => {
    const s1 = randomSalt(16);
    const s2 = randomSalt(16);
    assert.match(s1, /^[0-9a-f]{32}$/);
    assert.match(s2, /^[0-9a-f]{32}$/);
    assert.notEqual(s1, s2);
    assert.match(randomSalt(24), /^[0-9a-f]{48}$/);
  });

  it('creates and verifies real SHA-256 commitments with canonical key sorting', async () => {
    const payloadA = {
      z: 1,
      a: 'predicted-choice',
      nested: { b: true, a: [3, { y: 2, x: 1 }] },
    };
    const payloadB = {
      nested: { a: [3, { x: 1, y: 2 }], b: true },
      a: 'predicted-choice',
      z: 1,
    };

    assert.equal(canonicalStringify(payloadA), canonicalStringify(payloadB));

    const commitment = await createCommitment(payloadA, 'fixed-salt-001');
    assert.equal(commitment.algorithm, 'SHA-256');
    assert.match(commitment.hash, /^[0-9a-f]{64}$/);
    assert.equal(commitment.salt, 'fixed-salt-001');

    // Verifies with differently ordered keys and uppercase hash
    assert.equal(await verifyCommitment(commitment.hash, payloadB, commitment.salt), true);
    assert.equal(
      await verifyCommitment(commitment.hash.toUpperCase(), payloadB, commitment.salt),
      true,
    );

    // Deterministic for identical payload + salt
    const repeat = await createCommitment(payloadB, 'fixed-salt-001');
    assert.equal(repeat.hash, commitment.hash);
    assert.equal(repeat.serialized, commitment.serialized);
  });

  it('rejects tampered payload, tampered salt, tampered hash, and empty inputs', async () => {
    const payload = { encounterId: 'enc-1', predictedId: 'sure', confidence: 0.72 };
    const commitment = await createCommitment(payload);

    assert.equal(
      await verifyCommitment(commitment.hash, { ...payload, predictedId: 'risk' }, commitment.salt),
      false,
    );
    assert.equal(
      await verifyCommitment(commitment.hash, { ...payload, confidence: 0.7201 }, commitment.salt),
      false,
    );
    assert.equal(
      await verifyCommitment(commitment.hash, payload, `${commitment.salt}0`),
      false,
    );
    const flippedHash =
      commitment.hash.slice(0, -1) + (commitment.hash.endsWith('0') ? '1' : '0');
    assert.equal(await verifyCommitment(flippedHash, payload, commitment.salt), false);
    assert.equal(await verifyCommitment('', payload, commitment.salt), false);
    assert.equal(await verifyCommitment(commitment.hash, payload, 12345), false);
  });
});

describe('predictor.js — Markov ensemble, entropy, choice predictor & calibration', () => {
  it('beats >70% against predictable alternating, periodic, and streak-avoiding sequences', () => {
    const alternating = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 'L' : 'R'));
    const altRes = runSequence(alternating);
    assert.ok(
      altRes.accuracy > 0.7,
      `Expected alternating accuracy > 0.70, got ${altRes.accuracy.toFixed(3)}`,
    );
    assert.ok(altRes.postWarmupAccuracy >= 0.9);

    const periodic3 = Array.from({ length: 45 }, (_, i) => ['L', 'L', 'R'][i % 3]);
    const p3Res = runSequence(periodic3);
    assert.ok(
      p3Res.accuracy > 0.7,
      `Expected period-3 accuracy > 0.70, got ${p3Res.accuracy.toFixed(3)}`,
    );

    // Streak-avoiding player: never allows a run longer than 2.
    const rng = mulberry32(2026);
    const streakAvoid = [];
    for (let i = 0; i < 60; i += 1) {
      if (i >= 2 && streakAvoid[i - 1] === streakAvoid[i - 2]) {
        streakAvoid.push(streakAvoid[i - 1] === 'L' ? 'R' : 'L');
      } else {
        streakAvoid.push(rng() < 0.5 ? 'L' : 'R');
      }
    }
    const ensemble = createMarkovEnsemble();
    let streakOpp = 0;
    let streakHits = 0;
    const hist = [];
    for (const actual of streakAvoid) {
      const pred = predictNextSymbol(ensemble, hist);
      if (hist.length >= 2 && hist[hist.length - 1] === hist[hist.length - 2]) {
        if (hist.length >= 12) {
          streakOpp += 1;
          if (pred.predicted === actual) streakHits += 1;
        }
      }
      observeSymbol(ensemble, hist, actual);
      hist.push(actual);
    }
    const streakAcc = streakOpp > 0 ? streakHits / streakOpp : 0;
    assert.ok(
      streakAcc > 0.7,
      `Expected streak-avoidance detection accuracy > 0.70, got ${streakAcc.toFixed(3)} (${streakHits}/${streakOpp})`,
    );
  });

  it('stays near ~50% against pseudo-random binary sequences', () => {
    const rng = mulberry32(987654321);
    const randomSeq = Array.from({ length: 200 }, () => (rng() < 0.5 ? 'L' : 'R'));
    const res = runSequence(randomSeq);
    assert.ok(
      res.accuracy >= 0.35 && res.accuracy <= 0.65,
      `Expected pseudo-random accuracy near 0.50, got ${res.accuracy.toFixed(3)}`,
    );
  });

  it('supports ternary alphabets and serializes/deserializes cleanly', () => {
    const seq = Array.from({ length: 30 }, (_, i) => ['A', 'B', 'C'][i % 3]);
    const res = runSequence(seq, ['A', 'B', 'C']);
    assert.ok(res.accuracy > 0.7);
    assert.throws(() => observeSymbol(res.ensemble, ['A'], 'Z', ['A', 'B', 'C']));

    const copy = deserializeMarkovEnsemble(JSON.parse(JSON.stringify(serializeMarkovEnsemble(res.ensemble))));
    const pOrig = predictNextSymbol(res.ensemble, seq.slice(-4), ['A', 'B', 'C']);
    const pCopy = predictNextSymbol(copy, seq.slice(-4), ['A', 'B', 'C']);
    assert.deepEqual(pCopy, pOrig);
  });

  it('distinguishes equal L/R counts from an easy-to-read alternating sequence', () => {
    const seq = [...'LR'.repeat(7)];
    assert.equal(computeShannonEntropy(seq), 1);
    assert.ok(runSequence(seq).accuracy > 0.8);
  });

  it('computes exact Shannon entropy for binary and ternary sequences', () => {
    assert.equal(computeShannonEntropy([]), 0);
    assert.equal(computeShannonEntropy(['L', 'L', 'L', 'L']), 0);
    assert.equal(computeShannonEntropy(['L', 'R', 'L', 'R']), 1);
    const skewed = computeShannonEntropy(['L', 'L', 'L', 'R']);
    const expected = -(0.75 * Math.log2(0.75) + 0.25 * Math.log2(0.25));
    assert.ok(Math.abs(skewed - expected) < 1e-12);

    const details = computeSequenceEntropyDetails(['A', 'B', 'C', 'A', 'B', 'C'], 3);
    assert.ok(Math.abs(details.bits - Math.log2(3)) < 1e-12);
    assert.ok(Math.abs(details.normalized - 1) < 1e-12);
    assert.equal(details.uniqueCount, 3);
  });

  it('predicts choices from trait posteriors and reflects announced reactance', () => {
    const options = [
      {
        id: 'safe',
        label: 'Safe',
        features: { lossAversion: 0.9, riskTolerance: -0.9 },
        isDefiant: false,
      },
      {
        id: 'risky',
        label: 'Risky',
        features: { lossAversion: -0.9, riskTolerance: 0.9 },
        isDefiant: true,
      },
    ];

    const cautious = createModel();
    updateTrait(cautious, 'lossAversion', 0.92, 2.0, 'high loss');
    updateTrait(cautious, 'riskTolerance', 0.08, 2.0, 'low risk');
    const pCautious = predictChoice(cautious, options, { visibility: 'sealed' });
    assert.equal(pCautious.predictedId, 'safe');
    assert.ok(pCautious.probabilities.safe > 0.7);
    assert.ok(Math.abs(pCautious.probabilities.safe + pCautious.probabilities.risky - 1) < 1e-9);
    assert.ok(pCautious.dominantTrait);
    assert.match(pCautious.rationale, /Safe/);

    const bold = createModel();
    updateTrait(bold, 'lossAversion', 0.1, 2.0, 'low loss');
    updateTrait(bold, 'riskTolerance', 0.92, 2.0, 'high risk');
    const pBold = predictChoice(bold, options, { visibility: 'sealed' });
    assert.equal(pBold.predictedId, 'risky');

    // High reactance should raise the probability of the defiant option when announced.
    const defiant = createModel();
    updateTrait(defiant, 'reactance', 0.98, 2.5, 'very defiant');
    updateTrait(defiant, 'reactance', 0.98, 2.5, 'very defiant again');
    const sealed = predictChoice(defiant, options, { visibility: 'sealed' });
    const announced = predictChoice(defiant, options, { visibility: 'announced' });
    assert.ok(
      announced.probabilities.risky > sealed.probabilities.risky,
      'Announced visibility should boost defiant option probability for reactant player',
    );
  });

  it('computes accurate Brier score, log-loss, reliability bins, and reactance delta', () => {
    const empty = computeCalibrationStats([]);
    assert.equal(empty.count, 0);
    assert.equal(empty.brierScore, null);
    assert.equal(empty.logLoss, null);
    assert.equal(empty.bins.length, 5);
    assert.equal(empty.reactanceDelta, null);

    assert.equal(empty.accuracy, null);
    const blind = computeCalibrationStats([
      { type: 'entropy_duel', predictedCorrect: true, confidence: 0.99 },
      { visibility: 'sealed', predictedCorrect: false, probability: 0.5 },
    ]);
    assert.equal(blind.count, 1);
    assert.equal(blind.brierScore, 0.25);
    assert.equal(blind.reactanceDelta, null);

    const preds = [
      { visibility: 'sealed', predictedCorrect: true, confidence: 0.8 },
      { visibility: 'sealed', predictedCorrect: true, confidence: 0.8 },
      { visibility: 'announced', predictedCorrect: false, confidence: 0.7 },
      { visibility: 'announced', predictedCorrect: true, confidence: 0.7 },
      { visibility: 'bluff', predictedCorrect: true, confidence: 0.6 },
    ];
    const stats = computeCalibrationStats(preds);
    assert.equal(stats.count, 5);
    assert.equal(stats.accuracy, 0.8);
    assert.equal(stats.sealedCount, 2);
    assert.equal(stats.announcedCount, 2);
    assert.equal(stats.bluffCount, 1);
    assert.equal(stats.sealedAccuracy, 1);
    assert.equal(stats.announcedAccuracy, 0.5);
    assert.equal(stats.bluffAccuracy, 1);
    assert.equal(stats.reactanceDelta, 0.5);

    const expectedBrier =
      (Math.pow(0.8 - 1, 2) +
        Math.pow(0.8 - 1, 2) +
        Math.pow(0.7 - 0, 2) +
        Math.pow(0.7 - 1, 2) +
        Math.pow(0.6 - 1, 2)) /
      5;
    assert.ok(Math.abs(stats.brierScore - expectedBrier) < 1e-4);

    const expectedLogLoss =
      -(
        Math.log(0.8) +
        Math.log(0.8) +
        Math.log(0.3) +
        Math.log(0.7) +
        Math.log(0.6)
      ) / 5;
    assert.ok(Math.abs(stats.logLoss - expectedLogLoss) < 1e-4);

    const bin60 = stats.bins[3]; // [0.6, 0.8)
    assert.equal(bin60.count, 3); // 0.7, 0.7, 0.6
    const bin80 = stats.bins[4]; // [0.8, 1.0]
    assert.equal(bin80.count, 2); // 0.8, 0.8
    assert.equal(bin80.empiricalAccuracy, 1);
  });
});
