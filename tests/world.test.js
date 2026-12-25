import assert from 'node:assert/strict';
import test from 'node:test';
import { createFigureFactory } from '../src/world/figure.js';
import { angleLerp, aim, direction } from '../src/world/math.js';
import { createBlindRenderer } from '../src/world/renderer.js';
import { createKit } from '../src/world/rooms.js';
import { sculpt } from '../src/world/sculpt.js';
import { ROOMS, HIDE } from '../src/engine/story.js';

const kit = createKit(createBlindRenderer());
const finite = (v) => v.every(Number.isFinite);

test('looking at a point points at it', () => {
  const from = [1, 1.6, 2];
  const to = [-2, 0.4, -3];
  const { yaw, pitch } = aim(from, to);
  const d = direction(yaw, pitch);
  const len = Math.hypot(...to.map((v, i) => v - from[i]));
  to.forEach((v, i) => assert.ok(Math.abs(from[i] + d[i] * len - v) < 1e-6));
  assert.ok(Math.abs(angleLerp(3, -3, 0.5)) > 3, 'turns the short way round');
});

test('every hiding place in every room can be got into and looked out of', () => {
  for (const [room, def] of Object.entries(ROOMS)) {
    for (let seed = 0; seed < 6; seed += 1) {
      const options = def.kinds.map((id, slot) => ({ id, slot, nailed: false, ...HIDE[id] }));
      const built = kit.hideRoom({ room, options, seed });
      const { min, max } = built.bounds;
      for (const id of def.kinds) {
        const s = built.spots[id];
        assert.ok(s, `${room} has ${id}`);
        for (const key of ['cam', 'search', 'close', 'step', 'anchor']) assert.ok(finite(s[key]), `${room} ${id} ${key}`);
        assert.ok(s.cam[0] >= min[0] && s.cam[0] <= max[0] && s.cam[2] >= min[2] - 0.2 && s.cam[2] <= max[2], `${room} ${id} is inside the room`);
      }
    }
  }
});

test('the other rooms build, with the places the scenes need', () => {
  const doors = ['left', 'ahead', 'right'].map((side) => ({ side, lit: false, ajar: false }));
  const hall = kit.hall({ doors, seed: 1 });
  for (const d of doors) assert.ok(finite(hall.doors[d.side].inside));
  const marks = kit.corridor({ seed: 1, marks: true }).marks;
  for (const id of ['picture', 'ceiling', 'floor', 'clock']) assert.ok(finite(marks[id]));
  assert.ok(finite(kit.corridor({ seed: 1, phone: true }).marks.phone));
  assert.equal(kit.stairs({ seed: 1, words: ['A', 'B', 'C', 'D', 'E'] }).landings.length, 5);
  const foyer = kit.foyer({ seed: 1 });
  assert.ok(foyer.front && foyer.dawn && foyer.beyond && foyer.slats && foyer.landing);
  assert.equal(typeof kit.cell({ seed: 1, text: 'X' }).chair, 'function');
  assert.ok(kit.fork({ seed: 1 }));
});

test('the figure has no holes in it', () => {
  const { data, index: indices } = sculpt('head:1');
  assert.ok(indices.length > 1000);
  assert.equal(indices.length % 3, 0);
  assert.ok(data.every(Number.isFinite));
  // Closed: every edge has as many triangles on one side as on the other.
  const edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [p, q] = [indices[i + a], indices[i + b]].sort((x, y) => x - y);
      edges.set(`${p},${q}`, (edges.get(`${p},${q}`) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((n) => n % 2 === 0));
});

test('it holds its torch where its hand is, whichever way it faces', () => {
  const it = createFigureFactory(createBlindRenderer()).create();
  it.pos = [1, 0, -2];
  const a = it.hand();
  it.yaw = Math.PI;
  const b = it.hand();
  assert.ok(Math.abs(a[0] + b[0] - 2) < 1e-6 && Math.abs(a[2] + b[2] + 4) < 1e-6);
});
