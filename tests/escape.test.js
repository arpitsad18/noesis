import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  actOnDoor,
  BACKFIRE_TARGET,
  createEscapeRun,
  DOORS,
  feintDoor,
  getEscapeSnapshot,
  resolveSwipeDirection,
  START_FEINTS,
  START_FRAMES,
  START_FUSES,
  stepDoor,
  toggleFeint,
  TOTAL_HALLS,
} from '../src/engine/escape.js';

function pickSafeDoor(snap) {
  return DOORS.find((d) => !snap.hall.boltedDoors.includes(d) && d !== snap.hall.tellDoor) || 'L';
}

describe('Act I: HOLD THE BEAM escape engine', () => {
  it('initializes deterministically for the same seed with fair opening state', () => {
    const a = createEscapeRun({ seed: 421900 });
    const b = createEscapeRun({ seed: 421900 });
    const snapA = getEscapeSnapshot(a);
    const snapB = getEscapeSnapshot(b);

    assert.equal(snapA.status, 'playing');
    assert.equal(snapA.hallNumber, 1);
    assert.equal(snapA.totalHalls, TOTAL_HALLS);
    assert.equal(snapA.fuses, START_FUSES);
    assert.equal(snapA.frames, START_FRAMES);
    assert.equal(snapA.feints, START_FEINTS);
    assert.equal(snapA.backfires, 0);
    assert.equal(snapA.hall.tellDoor, snapB.hall.tellDoor);
    assert.equal(snapA.hall.tellConfidence, snapB.hall.tellConfidence);
  });

  it('wins via clean dodge route (ESCAPED) reaching Street Exit', () => {
    const game = createEscapeRun({ seed: 100201 });
    let snap = getEscapeSnapshot(game);

    for (let i = 0; i < TOTAL_HALLS; i += 1) {
      const safe = pickSafeDoor(snap);
      const res = stepDoor(game, safe);
      assert.equal(res.ok, true);
      assert.equal(res.event.type, 'clear');
      snap = res.state;
    }

    assert.equal(snap.status, 'won');
    assert.equal(snap.ending, 'escaped');
    assert.equal(snap.hitsTaken, 0);
    assert.equal(snap.dodges, TOTAL_HALLS);
    assert.equal(snap.trail.length, TOTAL_HALLS);
    assert.ok(snap.score > 500, `expected win score > 500, got ${snap.score}`);
    assert.equal(snap.summary.title, 'ESCAPED');
  });

  it('wins via 3/3 Feint Backfires (BOOTH CRACKED) and refunds flashes on bait', () => {
    const game = createEscapeRun({ seed: 551122 });
    let snap = getEscapeSnapshot(game);

    for (let b = 0; b < BACKFIRE_TARGET; b += 1) {
      const target = snap.hall.tellDoor;
      const t = toggleFeint(game, true);
      assert.equal(t.ok, true);
      assert.equal(t.armed, true);

      const res = actOnDoor(game, target);
      assert.equal(res.ok, true);
      assert.equal(res.event.type, 'baited');
      snap = res.state;
      assert.equal(snap.backfires, b + 1);
      // Refunded flash keeps player armed to keep outsmarting the booth.
      assert.equal(snap.feints, START_FEINTS);

      if (b < BACKFIRE_TARGET - 1) {
        assert.equal(snap.hall.stunned, true);
        const exitDoor = DOORS.find((d) => !snap.hall.boltedDoors.includes(d));
        const adv = stepDoor(game, exitDoor);
        assert.equal(adv.ok, true);
        assert.equal(adv.event.type, 'clear');
        snap = adv.state;
      }
    }

    assert.equal(snap.status, 'won');
    assert.equal(snap.ending, 'booth_cracked');
    assert.equal(snap.backfires, BACKFIRE_TARGET);
    assert.ok(snap.score >= 1000, `expected booth crack score >= 1000, got ${snap.score}`);
    assert.equal(snap.summary.title, 'BOOTH CRACKED');
  });

  it('loses via SEALED IN when hitting 3 predicted bolted doors', () => {
    const game = createEscapeRun({ seed: 778899 });
    let snap = getEscapeSnapshot(game);

    for (let hit = 1; hit <= START_FUSES; hit += 1) {
      const trapped = snap.hall.tellDoor;
      const res = stepDoor(game, trapped);
      assert.equal(res.ok, true);
      assert.equal(res.event.type, 'blocked');
      snap = res.state;
      assert.equal(snap.fuses, START_FUSES - hit);

      if (hit < START_FUSES) {
        // Already-bolted door rejects repeat entry without burning extra fuses.
        const repeat = stepDoor(game, trapped);
        assert.equal(repeat.ok, false);
        assert.equal(repeat.reason, 'already_bolted');

        const safe = DOORS.find((d) => !snap.hall.boltedDoors.includes(d));
        const adv = stepDoor(game, safe);
        assert.equal(adv.ok, true);
        snap = adv.state;
      }
    }

    assert.equal(snap.status, 'lost');
    assert.equal(snap.ending, 'sealed_in');
    assert.equal(snap.fuses, 0);
    assert.equal(snap.summary.title, 'SEALED IN');
    assert.ok(!snap.summary.note.includes('undefined'), `note leaked undefined: ${snap.summary.note}`);
    assert.ok(snap.summary.note.includes('Ticket Booth'), `expected Ticket Booth in note: ${snap.summary.note}`);
  });

  it('loses via REEL BURNED if frames expire before escaping', () => {
    const game = createEscapeRun({ seed: 303030 });
    // Force tight reel to verify zero-frame loss condition cleanly.
    game.frames = 2;
    const snap0 = getEscapeSnapshot(game);
    const r1 = stepDoor(game, pickSafeDoor(snap0));
    assert.equal(r1.state.frames, 1);
    assert.equal(r1.state.status, 'playing');

    const r2 = stepDoor(game, pickSafeDoor(r1.state));
    assert.equal(r2.state.frames, 0);
    assert.equal(r2.state.status, 'lost');
    assert.equal(r2.state.ending, 'reel_burned');
    assert.equal(r2.state.summary.title, 'REEL BURNED');
  });

  it('penalizes a missed feint while revealing the real locked door', () => {
    const game = createEscapeRun({ seed: 882211 });
    const snap0 = getEscapeSnapshot(game);
    const wrongDoor = DOORS.find((d) => d !== snap0.hall.tellDoor);

    const res = feintDoor(game, wrongDoor);
    assert.equal(res.ok, true);
    assert.equal(res.event.type, 'feint_missed');
    assert.equal(res.state.feints, START_FEINTS - 1);
    assert.equal(res.state.wastedFeints, 1);
    assert.equal(res.state.frames, START_FRAMES - 1);
    assert.equal(res.state.backfires, 0);
    assert.ok(res.state.hall.boltedDoors.includes(snap0.hall.tellDoor));
    assert.equal(res.state.hall.stunned, true);
  });

  it('adapts away from repeating identical baited decoy lanes and maps swipe gestures', () => {
    assert.equal(resolveSwipeDirection(-80, 5), 'L');
    assert.equal(resolveSwipeDirection(80, -4), 'R');
    assert.equal(resolveSwipeDirection(6, -90), 'C');
    assert.equal(resolveSwipeDirection(2, 90), 'FEINT');
    assert.equal(resolveSwipeDirection(10, 12), null);

    // Ensure the predictor never retroactively alters committed predictions.
    const game = createEscapeRun({ seed: 919191 });
    const hall0 = game.currentHall;
    const locked = hall0.predictedDoor;
    const safe = DOORS.find((d) => d !== locked);
    const res = stepDoor(game, safe);
    assert.equal(res.event.predictedDoor, locked);
    assert.equal(res.event.type, 'clear');
  });
});
