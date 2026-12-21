import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCommitment, verifyCommitment } from '../src/engine/crypto.js';
import {
  actOnDoor,
  attachReturnSeal,
  BLOCKED_FRAME_COST,
  createEscapeRun,
  createSeededRng,
  DOORS,
  feintDoor,
  getEscapeSnapshot,
  predictDoor,
  resolveSwipeDirection,
  RUN_MODIFIERS,
  selectLensDoor,
  stepDoor,
  toggleFeint,
  TOTAL_HALLS,
} from '../src/engine/escape.js';

describe('Act I Round 2: HOLD THE BEAM engine', () => {
  it('initializes deterministically with seeded modifier and rotated hall names', () => {
    const a = createEscapeRun({ seed: 421900 });
    const b = createEscapeRun({ seed: 421900 });
    const c = createEscapeRun({ seed: 991234 });

    assert.equal(a.modifier.id, b.modifier.id);
    assert.deepEqual(a.hallNames, b.hallNames);
    assert.equal(a.hallNames[0], 'Lobby Gate');
    assert.equal(a.hallNames[TOTAL_HALLS - 1], 'The Return');
    assert.ok(RUN_MODIFIERS.some((m) => m.id === a.modifier.id));
    assert.notDeepEqual(a.hallNames, c.hallNames);
  });

  it('decouples lensDoor from predictedDoor (lens sometimes bluffs) and adapts to lens dodgers', () => {
    let bluffs = 0;
    let honest = 0;
    for (let i = 0; i < 120; i += 1) {
      const g = createEscapeRun({ seed: 5000 + i * 19, modifierId: 'standard_print' });
      const ch = g.currentHall;
      if (ch.lensDoor) {
        if (ch.lensIsBluff) bluffs += 1;
        else honest += 1;
      }
    }
    assert.ok(bluffs > 20, `expected meaningful bluffs in Hall 01, got ${bluffs}`);
    assert.ok(honest > 20, `expected meaningful honest tells in Hall 01, got ${honest}`);

    // Verify lens honesty drops when player repeatedly dodges the lens.
    const g = createEscapeRun({ seed: 12345, modifierId: 'standard_print' });
    const pred = predictDoor(g.predictor, 3, null, () => 0.1);
    const neutral = selectLensDoor(pred, g.predictor, 3, g.modifier, () => 0.99);
    g.predictor.lensObserved = 4;
    g.predictor.lensAvoided = 4;
    g.predictor.lensFollowed = 0;
    const dodger = selectLensDoor(pred, g.predictor, 3, g.modifier, () => 0.99);
    assert.ok(dodger.honestProb < neutral.honestProb, `expected lower honesty for lens dodger (${dodger.honestProb} vs ${neutral.honestProb})`);
  });

  it('learns favorite side and post-bolt reaction (flee vs retry)', () => {
    const g = createEscapeRun({ seed: 777111, modifierId: 'standard_print' });
    g.predictor.moves = ['L', 'L', 'L'];
    g.predictor.counts = { L: 2.8, C: 0.1, R: 0.1 };
    g.predictor.transitions.L = { L: 2, C: 0, R: 0 };
    const habitPred = predictDoor(g.predictor, 3, null, () => 0.05);
    assert.equal(habitPred.door, 'L');
    assert.ok(/repeat|habit/i.test(habitPred.reason), `unexpected habit reason: ${habitPred.reason}`);

    // Stubborn retry after bolt increases bolt probability on lastBoltDoor.
    const g2 = createEscapeRun({ seed: 888222, modifierId: 'standard_print' });
    g2.predictor.moves = ['R'];
    g2.predictor.lastBoltDoor = 'C';
    g2.predictor.postBoltTotal = 2;
    g2.predictor.postBoltRetry = 2;
    g2.predictor.postBoltAvoid = 0;
    const retryPred = predictDoor(g2.predictor, 3, null, () => 0.05);
    assert.equal(retryPred.door, 'C');
    assert.ok(/return/i.test(retryPred.reason), `unexpected retry reason: ${retryPred.reason}`);
  });

  it('charges real decoy cost (NO flash refund) and shrinks hall on missed/ignored feint', () => {
    // Pick a seed where feint succeeds (rng high enough vs ignoreChance=0.08)
    const g = createEscapeRun({ seed: 551122, modifierId: 'static_gate' });
    const startFlashes = g.feints;
    const startFrames = g.frames;
    const target = g.currentHall.predictedDoor;

    // Force rng >= 0.08 so first bait lands cleanly.
    const origRng = g.rng;
    g.rng = () => 0.9;
    toggleFeint(g, true);
    const bait = actOnDoor(g, target);
    assert.equal(bait.ok, true);
    assert.equal(bait.event.type, 'baited');
    assert.equal(bait.state.backfires, 1);
    assert.equal(bait.state.feints, startFlashes - 1, 'bait must NOT refund flash');
    assert.equal(bait.state.frames, startFrames - 1);
    g.rng = origRng;

    // Move to Hall 02 and fire a MISSED feint -> decoy door bolts & another door stays hidden-locked!
    const safeDoor = DOORS.find((d) => !bait.state.hall.boltedDoors.includes(d));
    stepDoor(g, safeDoor);
    const wrongDoor = DOORS.find((d) => d !== g.currentHall.predictedDoor);
    const missFlashes = g.feints;
    const miss = feintDoor(g, wrongDoor);
    assert.equal(miss.ok, true);
    assert.equal(miss.event.type, 'feint_missed');
    assert.equal(miss.state.feints, missFlashes - 1);
    assert.equal(miss.state.hall.stunned, false, 'missed feint must NOT unlock the hall safely');
    assert.ok(miss.state.hall.boltedDoors.includes(wrongDoor));
    assert.ok(DOORS.some((d) => !miss.state.hall.boltedDoors.includes(d) && d === g.currentHall.predictedDoor));
  });

  it('costs -1 fuse and -2 frames on a bolt hit and never writes "bolt missed" after taking a slam', () => {
    const g = createEscapeRun({ seed: 314159, modifierId: 'standard_print' });
    const startFuses = g.fuses;
    const startFrames = g.frames;
    const trapped = g.currentHall.predictedDoor;

    const hit = stepDoor(g, trapped);
    assert.equal(hit.event.type, 'blocked');
    assert.equal(hit.state.fuses, startFuses - 1);
    assert.equal(hit.state.frames, startFrames - BLOCKED_FRAME_COST);

    const open = DOORS.find((d) => !hit.state.hall.boltedDoors.includes(d));
    const cleared = stepDoor(g, open);
    assert.equal(cleared.event.type, 'clear');
    assert.ok(!/bolt missed/i.test(cleared.event.note), `stale copy after slam: ${cleared.event.note}`);
    assert.ok(/slam/i.test(cleared.event.note), `expected slam callback: ${cleared.event.note}`);
  });

  it('removes solution spoilers and undefined hall names on SEALED IN and provides per-hall reads', () => {
    const g = createEscapeRun({ seed: 246810, modifierId: 'standard_print' });
    while (g.status === 'playing') {
      stepDoor(g, g.currentHall.predictedDoor);
      if (g.status === 'playing' && g.currentHall.stunned) {
        stepDoor(g, DOORS.find((d) => !g.currentHall.boltedDoors.includes(d)));
      }
    }
    const snap = getEscapeSnapshot(g);
    assert.equal(snap.status, 'lost');
    assert.equal(snap.ending, 'sealed_in');
    assert.ok(!snap.summary.note.includes('undefined'), snap.summary.note);
    assert.ok(!/feint|watch the warm lens/i.test(snap.summary.note), `spoiler leaked: ${snap.summary.note}`);
    assert.ok(snap.reads.length >= 2, 'expected per-hall read debrief entries');
  });

  it('seals Hall 01 forecast for Hall 06 (SHA-256 verified) and branches escaped_unread vs escaped_echoed', async () => {
    const run = async (repeatAtEnd) => {
      const g = createEscapeRun({ seed: 606060, modifierId: 'standard_print' });
      const hall1Safe = DOORS.find((d) => d !== g.currentHall.predictedDoor);
      const r1 = stepDoor(g, hall1Safe);
      assert.equal(r1.event.sealedForecastNow, true);

      const commitment = await createCommitment(g.returnForecast.payload);
      attachReturnSeal(g, commitment);
      assert.equal(g.returnForecast.hash, commitment.hash);

      while (g.hallIndex < TOTAL_HALLS - 1 && g.status === 'playing') {
        const s = DOORS.find((d) => d !== g.currentHall.predictedDoor);
        stepDoor(g, s);
      }
      // Make sure Hall 06 door we want isn't locked for this deterministic branching test.
      const desired = repeatAtEnd ? hall1Safe : DOORS.find((d) => d !== hall1Safe);
      if (g.currentHall.predictedDoor === desired) {
        g.currentHall.predictedDoor = DOORS.find((d) => d !== desired);
      }
      const fin = stepDoor(g, desired);
      assert.equal(fin.state.status, 'won');
      assert.equal(fin.state.returnForecast.revealed, true);
      const verified = await verifyCommitment(
        fin.state.returnForecast.hash,
        fin.state.returnForecast.payload,
        fin.state.returnForecast.salt
      );
      assert.equal(verified, true);
      return fin.state;
    };

    const repeated = await run(true);
    const broken = await run(false);
    assert.notEqual(repeated.ending, broken.ending);
    assert.ok(['escaped_echoed', 'escaped_unread'].includes(repeated.ending));
    assert.ok(['escaped_echoed', 'escaped_unread'].includes(broken.ending));
  });

  it('never places bonus caches on the safest (lowest-probability) door', () => {
    let checked = 0;
    for (let i = 0; i < 150; i += 1) {
      const g = createEscapeRun({ seed: 9000 + i * 29 });
      for (let h = 0; h < TOTAL_HALLS && g.status === 'playing'; h += 1) {
        const ch = g.currentHall;
        if (ch.cache) {
          checked += 1;
          assert.notEqual(ch.cache.door, ch.rankedDoors[2], 'cache must not sit on the safest door');
        }
        stepDoor(g, DOORS.find((d) => d !== ch.predictedDoor));
      }
    }
    assert.ok(checked > 50, `expected >50 caches audited, got ${checked}`);
  });

  it('keeps random, avoid-lens, follow-lens, and decoy-spam well below 100% over 500 runs each', () => {
    const runSim = (strategy) => {
      let wins = 0;
      let reelBurned = 0;
      for (let i = 0; i < 500; i += 1) {
        const seed = 10000 + i * 31 + strategy.length * 7;
        const rng = createSeededRng(seed * 997);
        const g = createEscapeRun({ seed });
        let s = getEscapeSnapshot(g);
        let guard = 0;
        while (s.status === 'playing' && guard++ < 40) {
          const open = DOORS.filter((d) => !s.hall.boltedDoors.includes(d));
          const lens = s.hall.tellDoor;
          let door = open[Math.floor(rng() * open.length)];
          let feint = false;
          if (strategy === 'avoid-lens') {
            const alt = open.filter((d) => d !== lens);
            door = alt.length ? alt[Math.floor(rng() * alt.length)] : open[0];
          } else if (strategy === 'follow-lens') {
            door = lens && open.includes(lens) ? lens : open[0];
          } else if (strategy === 'decoy-spam') {
            if (!s.hall.stunned && s.feints > 0 && lens && open.includes(lens)) {
              feint = true;
              door = lens;
            } else {
              const alt = open.filter((d) => d !== lens);
              door = alt.length ? alt[Math.floor(rng() * alt.length)] : open[0];
            }
          }
          if (feint) toggleFeint(g, true);
          const res = actOnDoor(g, door);
          if (!res.ok) break;
          s = res.state;
        }
        if (s.status === 'won') wins += 1;
        if (s.ending === 'reel_burned') reelBurned += 1;
      }
      return { wins, reelBurned };
    };

    const r = runSim('random');
    const a = runSim('avoid-lens');
    const f = runSim('follow-lens');
    const d = runSim('decoy-spam');

    assert.ok(r.wins < 325, `random too high: ${r.wins}/500`);
    assert.ok(a.wins < 350, `avoid-lens too high: ${a.wins}/500`);
    assert.ok(f.wins < 200, `follow-lens too high: ${f.wins}/500`);
    assert.ok(d.wins < 300, `decoy-spam too high: ${d.wins}/500`);
    assert.ok(r.reelBurned > 20 && d.reelBurned > 100, `expected real reel_burned losses: ${r.reelBurned}, ${d.reelBurned}`);
    assert.equal(resolveSwipeDirection(-70, 5), 'L');
    assert.equal(resolveSwipeDirection(70, 5), 'R');
    assert.equal(resolveSwipeDirection(0, -70), 'C');
    assert.equal(resolveSwipeDirection(0, 70), 'FEINT');
  });
});
