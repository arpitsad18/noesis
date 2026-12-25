import assert from 'node:assert/strict';
import test from 'node:test';
import { createMind, getHabits, getUsual, learn, learnTurn, read, readTurn, reasonFor, serializeMind } from '../src/engine/mind.js';
import { createMarkovEnsemble, deserializeMarkovEnsemble, observeSymbol, predictNextSymbol, serializeMarkovEnsemble } from '../src/engine/markov.js';
import { createRng } from '../src/engine/rng.js';

const DOORS = [
  { id: 'left', label: 'Left', where: 'left', slot: 0, f: { left: 1, edge: 1 } },
  { id: 'ahead', label: 'Ahead', where: 'ahead', slot: 1, f: { ahead: 1 } },
  { id: 'right', label: 'Right', where: 'right', slot: 2, f: { right: 1, edge: 1 } },
];
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test('a reading is a proper distribution over what was on offer', () => {
  const r = read(createMind(), { domain: 'cross', options: DOORS });
  assert.ok(Math.abs(sum(r.probs) - 1) < 1e-9);
  assert.deepEqual([...r.order].sort(), ['ahead', 'left', 'right']);
});

test('it learns where a creature of habit goes, and can say why', () => {
  const mind = createMind();
  for (let i = 0; i < 10; i += 1) learn(mind, read(mind, { domain: 'cross', options: DOORS }), 'left', { latencyMs: 900 });
  const r = read(mind, { domain: 'cross', options: DOORS });
  assert.equal(r.order[0], 'left');
  assert.ok(r.probs.left > 0.6, `expected conviction, got ${r.probs.left}`);
  assert.ok(['left', 'same', 'edge'].includes(reasonFor(mind, r, 'left')));
  assert.equal(getUsual(mind, 'cross'), 'left');
});

test('it follows the light, until the light starts lying', () => {
  const rng = createRng(4);
  const play = (honest) => {
    const mind = createMind();
    let hits = 0;
    for (let i = 0; i < 80; i += 1) {
      const long = rng.pick(DOORS).id;
      const gaze = { first: long, dwell: Object.fromEntries(DOORS.map((d) => [d.id, d.id === long ? 900 : 200])) };
      const r = read(mind, { domain: 'cross', options: DOORS, gaze });
      const choice = honest ? long : rng.pick(DOORS.filter((d) => d.id !== long)).id;
      if (i >= 20 && r.order[0] === choice) hits += 1;
      learn(mind, r, choice);
    }
    return hits / 60;
  };
  assert.ok(play(true) > 0.85, 'someone who goes where they look is easy to read');
  assert.ok(play(false) < 0.75, 'someone who feints is not');
});

test('against a coin it does no better than chance', () => {
  const rng = createRng(11);
  let hits = 0;
  let total = 0;
  for (let k = 0; k < 30; k += 1) {
    const mind = createMind();
    for (let i = 0; i < 40; i += 1) {
      const r = read(mind, { domain: 'cross', options: DOORS });
      const choice = rng.pick(DOORS).id;
      hits += r.order[0] === choice ? 1 : 0;
      total += 1;
      learn(mind, r, choice);
    }
  }
  assert.ok(Math.abs(hits / total - 1 / 3) < 0.05, `hit rate ${hits / total}`);
});

test('habits are counted as they are worded, and never said twice', () => {
  const mind = createMind();
  for (let i = 0; i < 9; i += 1) learn(mind, read(mind, { domain: 'cross', options: DOORS }), 'left');
  const habits = getHabits(mind);
  assert.ok(habits.length > 0);
  for (const h of habits) assert.ok(h.times <= h.offered && h.times >= h.offered / 2, `${h.s}: ${h.times} of ${h.offered}`);
  assert.equal(habits.filter((h) => ['left', 'right', 'ahead'].includes(h.key)).length, 1);
});

test('a mind survives being written down', () => {
  const mind = createMind();
  for (let i = 0; i < 5; i += 1) { learn(mind, read(mind, { domain: 'cross', options: DOORS }), 'right'); learnTurn(mind, i % 2 ? 'L' : 'R'); }
  const copy = createMind(JSON.parse(JSON.stringify(serializeMind(mind))));
  assert.deepEqual(read(copy, { domain: 'cross', options: DOORS }).probs, read(mind, { domain: 'cross', options: DOORS }).probs);
  assert.deepEqual(readTurn(copy), readTurn(mind));
  assert.doesNotThrow(() => createMind({ weights: 'nonsense', turns: 7, tallies: null }));
});

test('in the chase it picks up an alternating runner', () => {
  const mind = createMind();
  let late = 0;
  for (let i = 0; i < 40; i += 1) {
    const turn = i % 2 ? 'L' : 'R';
    if (i >= 25 && readTurn(mind).guess === turn) late += 1;
    learnTurn(mind, turn);
  }
  assert.ok(late >= 13, `${late} of 15`);
});

test('the sequence model stays normalised and restores exactly', () => {
  const m = createMarkovEnsemble();
  const history = [];
  for (const s of 'LLRLLRLLRLLR') { observeSymbol(m, history, s, ['L', 'R']); history.push(s); }
  const p = predictNextSymbol(m, history, ['L', 'R']);
  assert.ok(Math.abs(sum(p.probabilities) - 1) < 1e-9);
  assert.equal(p.predicted, 'L');
  const again = deserializeMarkovEnsemble(JSON.parse(JSON.stringify(serializeMarkovEnsemble(m))));
  assert.deepEqual(predictNextSymbol(again, history, ['L', 'R']).probabilities, p.probabilities);
});
