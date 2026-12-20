import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTelemetry,
  recordInteraction,
  recordFramingObservation,
  recordPredictionOutcome,
  getTelemetrySummary,
  serializeTelemetry,
} from '../src/engine/telemetry.js';

describe('telemetry.js — MAD-normalized latency, hesitation, framing & reactance', () => {
  it('normalizes latency relative to the player own rolling median and MAD baseline', () => {
    const tFast = createTelemetry();
    const tSlow = createTelemetry();

    // Fast player baseline around ~900ms (with spread so MAD > 0)
    for (const ms of [800, 900, 950, 880, 920]) {
      recordInteraction(tFast, { encounterId: 'f', type: 'tactile_dilemma', latencyMs: ms });
    }
    // Slow deliberate player baseline around ~5000ms
    for (const ms of [4800, 5000, 5200, 4900, 5100]) {
      recordInteraction(tSlow, { encounterId: 's', type: 'tactile_dilemma', latencyMs: ms });
    }

    // Same 2500ms latency: slow outlier for fast player, fast outlier for slow player!
    const fastProbe = recordInteraction(tFast, {
      encounterId: 'probe',
      type: 'tactile_dilemma',
      latencyMs: 2500,
    });
    const slowProbe = recordInteraction(tSlow, {
      encounterId: 'probe',
      type: 'tactile_dilemma',
      latencyMs: 2500,
    });

    assert.equal(fastProbe.calibrated, true);
    assert.equal(slowProbe.calibrated, true);
    assert.equal(fastProbe.isSlow, true);
    assert.equal(fastProbe.isFast, false);
    assert.equal(slowProbe.isFast, true);
    assert.equal(slowProbe.isSlow, false);
    assert.ok(fastProbe.latencyZ > 2);
    assert.ok(slowProbe.latencyZ < -2);
    assert.ok(fastProbe.normalizedLatency > 0.8);
    assert.ok(slowProbe.normalizedLatency < 0.2);
    assert.ok(fastProbe.latencyMadMs > 0);
    assert.ok(slowProbe.latencyMadMs > 0);

    // Check rolling window median & MAD values reflect actual samples
    const summaryFast = getTelemetrySummary(tFast);
    assert.equal(summaryFast.interactionCount, 6);
    assert.ok(summaryFast.medianLatencyMs >= 880 && summaryFast.medianLatencyMs <= 950);
  });

  it('scores hover oscillation and indirect paths higher in hesitationScore', () => {
    const t = createTelemetry();
    for (const ms of [1200, 1250, 1180, 1220]) {
      recordInteraction(t, {
        encounterId: 'base',
        type: 'tactile_dilemma',
        latencyMs: ms,
        hoverChanges: 0,
        pathDirectness: 1,
      });
    }

    const decisive = recordInteraction(t, {
      encounterId: 'decisive',
      type: 'tactile_dilemma',
      latencyMs: 1200,
      hoverChanges: 0,
      pathDirectness: 0.98,
    });
    const hesitant = recordInteraction(t, {
      encounterId: 'hesitant',
      type: 'tactile_dilemma',
      latencyMs: 1200,
      hoverChanges: 7,
      pathDirectness: 0.25,
      visitedGlassBox: true,
    });

    assert.ok(hesitant.hesitationScore > decisive.hesitationScore);
    assert.ok(hesitant.hesitationScore > 0.6);
    assert.ok(decisive.hesitationScore < 0.25);

    const summary = getTelemetrySummary(t);
    assert.equal(summary.maxHesitationEncounter?.encounterId, 'hesitant');
    assert.equal(summary.glassBoxVisits, 1);
    assert.ok(summary.meanHoverChanges > 0);
    assert.ok(summary.meanPathDirectness < 1);
  });

  it('detects framing reversals and frame-invariant consistency across Mirror Pairs', () => {
    const t = createTelemetry();

    const firstA = recordFramingObservation(t, {
      pairId: 'pair-1',
      frame: 'gain',
      mathChoice: 'sure',
    });
    assert.equal(firstA.paired, false);
    assert.equal(firstA.reversed, false);

    // Opposite mathChoice under inverted frame => reversal!
    const secondA = recordFramingObservation(t, {
      pairId: 'pair-1',
      frame: 'loss',
      mathChoice: 'risk',
    });
    assert.equal(secondA.paired, true);
    assert.equal(secondA.reversed, true);

    // Consistent pair => no reversal
    recordFramingObservation(t, { pairId: 'pair-2', frame: 'gain', mathChoice: 'sure' });
    const secondB = recordFramingObservation(t, {
      pairId: 'pair-2',
      frame: 'loss',
      mathChoice: 'sure',
    });
    assert.equal(secondB.paired, true);
    assert.equal(secondB.reversed, false);

    const summary = getTelemetrySummary(t);
    assert.equal(summary.framingObservationsCount, 4);
    assert.equal(summary.framingPairsCount, 2);
    assert.equal(summary.framingReversalsCount, 1);
    assert.equal(summary.framingConsistency, 0.5);
  });

  it('tracks prediction outcomes across sealed/announced/bluff and computes reactance delta', () => {
    const t = createTelemetry();
    recordPredictionOutcome(t, { visibility: 'sealed', predictedCorrect: true, confidence: 0.7 });
    recordPredictionOutcome(t, { visibility: 'sealed', predictedCorrect: true, confidence: 0.8 });
    recordPredictionOutcome(t, { visibility: 'sealed', predictedCorrect: true, confidence: 0.65 });
    recordPredictionOutcome(t, {
      visibility: 'announced',
      predictedCorrect: false,
      confidence: 0.75,
      outsmarted: true,
    });
    recordPredictionOutcome(t, {
      visibility: 'announced',
      predictedCorrect: false,
      confidence: 0.7,
      outsmarted: true,
    });
    recordPredictionOutcome(t, {
      visibility: 'announced',
      predictedCorrect: true,
      confidence: 0.6,
    });
    recordPredictionOutcome(t, {
      visibility: 'bluff',
      predictedCorrect: true,
      confidence: 0.7,
      bluffed: true,
    });
    recordPredictionOutcome(t, {
      visibility: 'none',
      predictedCorrect: false,
      confidence: 0.5,
    });

    const summary = getTelemetrySummary(t);
    assert.equal(summary.predictionCount, 8);
    assert.equal(summary.sealedCount, 3);
    assert.equal(summary.announcedCount, 3);
    assert.equal(summary.bluffCount, 1);
    assert.equal(summary.sealedAccuracy, 1);
    assert.ok(Math.abs(summary.announcedAccuracy - 1 / 3) < 1e-6);
    assert.equal(summary.bluffAccuracy, 1);
    assert.equal(summary.hasReactanceSignal, true);
    assert.ok(Math.abs(summary.reactanceDelta - 2 / 3) < 1e-3);
    assert.equal(summary.outsmartCount, 2);
  });

  it('handles missing/null latency and roundtrips through serializeTelemetry', () => {
    const t = createTelemetry();
    const entry = recordInteraction(t, {
      encounterId: 'null-lat',
      type: 'entropy_duel',
      latencyMs: null,
      hoverChanges: 2,
      pathDirectness: null,
      rawMeta: { note: 'ok' },
    });
    assert.equal(entry.latencyMs, null);
    assert.equal(entry.pathDirectness, 1);
    assert.equal(entry.normalizedLatency, 0.5);

    const copy = createTelemetry(JSON.parse(JSON.stringify(serializeTelemetry(t))));
    assert.deepEqual(copy.interactions, t.interactions);
    assert.deepEqual(copy.latencies, t.latencies);
  });
});
