import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  actOnDoor, createEscapeRun, createSeededRng, DOORS, getEscapeSnapshot,
  resolveSwipeDirection, toggleFeint,
} from '../src/engine/escape.js';
import { checkReelSeal, restoreReel, saveReel } from '../src/engine/reel.js';

function resume(game) {
  return restoreReel(JSON.parse(JSON.stringify(saveReel(game))));
}

test('replaying saved inputs restores an armed decoy, hidden re-bolt and subsequent RNG', () => {
  const game = createEscapeRun({ seed: 100000 });
  toggleFeint(game);
  const armed = resume(game);
  assert.equal(armed.feintArmed, true);
  const miss = actOnDoor(armed, 'R');
  assert.equal(miss.event.type, 'feint_missed');
  assert.equal(miss.state.lastEvent.predictedDoor, undefined);
  const copy = resume(armed);
  assert.equal(toggleFeint(copy).ok, false);
  assert.equal(actOnDoor(copy, 'C', { mode: 'feint' }).ok, false);
  assert.deepEqual(copy.currentHall, armed.currentHall);
  for (const door of 'CLL') {
    assert.deepEqual(actOnDoor(copy, door), actOnDoor(armed, door));
    assert.deepEqual(copy.currentHall, armed.currentHall);
  }
  assert.equal(saveReel(copy), null);
  assert.equal(restoreReel({ seed: 1, actions: [{ mode: 'step', door: 'X' }] }), null);
});

test('resumption checks the same hash against the reconstructed wager and rejects a mismatch', async () => {
  const game = createEscapeRun({ seed: 100000, modifierId: 'short_reel' });
  actOnDoor(game, DOORS.find(d => d !== game.currentHall.predictedDoor));
  const pending = resume(game);
  assert.equal(pending.returnForecast.sealStatus, 'pending');
  await checkReelSeal(pending.returnForecast);
  const saved = saveReel(pending);
  assert.equal(saved.seal.status, 'verified');
  const copy = restoreReel(saved);
  assert.equal(copy.returnForecast.verified, null);
  await checkReelSeal(copy.returnForecast);
  assert.equal(copy.returnForecast.hash, saved.seal.hash);
  assert.equal(copy.returnForecast.verified, true);
  assert.equal(getEscapeSnapshot(copy).returnForecast.payload, null);
  saved.seal.hash = '0'.repeat(64);
  const tampered = restoreReel(saved);
  await checkReelSeal(tampered.returnForecast);
  assert.equal(tampered.returnForecast.verified, false);
  assert.equal(tampered.returnForecast.sealStatus, 'mismatch');
  saved.seal = { status: 'unavailable' };
  assert.equal(restoreReel(saved).returnForecast.sealStatus, 'unavailable');
});

test('the return wager compares only cleared doors, including after a block', () => {
  const game = createEscapeRun({ seed: 100000 });
  for (const step of 'LCRLL') actOnDoor(game, step);
  assert.equal(game.currentHall.isReturnHall, true);
  assert.equal(actOnDoor(game, 'L').event.type, 'blocked');
  assert.equal(game.returnForecast.revealed, false);
  const cleared = actOnDoor(resume(game), 'C');
  assert.equal(cleared.state.status, 'won');
  assert.equal(cleared.state.returnForecast.repeated, false);
  assert.equal(cleared.state.ending, 'escaped_echoed');
  assert.match(cleared.state.returnForecast.detail, /Return via Center/);
});

test('short or ambiguous diagonals never resolve to a command', () => {
  for (const [x, y] of [[20, 3], [46, 0], [50, 51], [-61, 59], [-45, -55]]) {
    assert.equal(resolveSwipeDirection(x, y), null);
  }
});

test('reading the visible double image beats blanket avoidance across matched seeds', (t) => {
  const results = {};
  for (const strategy of ['random', 'avoid', 'follow', 'center', 'feint', 'read']) {
    let wins = 0;
    for (let i = 0; i < 2000; i++) {
      const seed = 100000 + i * 31;
      const rng = createSeededRng(seed * 997);
      const pick = doors => doors[Math.floor(rng() * doors.length)];
      const game = createEscapeRun({ seed });
      let snap = getEscapeSnapshot(game);
      while (snap.status === 'playing') {
        const open = DOORS.filter(d => !snap.hall.boltedDoors.includes(d));
        const lens = snap.hall.tellDoor;
        let door = pick(open);
        let mode = 'step';
        if (strategy === 'center') door = open.includes('C') ? 'C' : open[0];
        if (lens && strategy === 'follow') door = lens;
        if (lens && ['avoid', 'feint', 'read'].includes(strategy)) {
          door = pick(open.filter(d => d !== lens));
          if (strategy === 'read' && snap.hall.doubleImage) door = lens;
          if (strategy === 'feint' && snap.feints) {
            door = lens;
            mode = 'feint';
          }
        }
        const next = actOnDoor(game, door, { mode });
        assert.ok(next.ok);
        if (snap.hall.doubleImage && door === lens && mode === 'step') assert.equal(next.event.type, 'clear');
        snap = next.state;
      }
      if (snap.status === 'won') wins++;
    }
    results[strategy] = wins;
  }
  t.diagnostic(`Wins per 2,000 reels: ${JSON.stringify(results)}`);
  assert.ok(results.read > results.avoid + 200);
  assert.ok(results.read > results.random + 200 && results.read < 1700);
});
