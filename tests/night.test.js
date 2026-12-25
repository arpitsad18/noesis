import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyCommitment } from '../src/engine/crypto.js';
import * as N from '../src/engine/night.js';
import { CASES, LAWS } from '../src/engine/story.js';

const pickFor = (style) => (options, i) => (style === 'first' ? options[0].id : options[i % options.length].id);

/** Plays a whole night without a screen. */
async function playNight(house, seed, style = 'turns', now = new Date(2026, 0, 1)) {
  const night = N.planNight(house, { seed, now });
  const pick = pickFor(style);
  let i = seed;
  const decide = async (domain, options, stake = 16) => {
    const open = options.filter((o) => !o.nailed);
    const sealed = await N.seal(house, night, { domain, options, stake });
    return N.resolve(house, night, sealed, pick(open, (i += 1)), { latencyMs: 800 });
  };
  const seenOptions = [];
  let last;
  for (const beat of night.beats) {
    if (beat.type === 'cross') { const o = N.crossOptions(house, night, beat); seenOptions.push(o); await decide('cross', o); }
    if (beat.type === 'hunt') { const o = N.huntOptions(house, night, beat); seenOptions.push(o); await decide('hide', o, 18); }
    if (beat.type === 'call') for (const w of beat.sets) await decide('word', N.wordOptions(w), 9);
    if (beat.type === 'wall') { const o = N.wallOptions(house); const r = await decide('talk', o, 13); N.tellWall(house, night, o.find((x) => x.id === r.choice)); }
    if (beat.type === 'chase') { N.openChase(night); for (let k = 0; k < 10; k += 1) N.resolveTurn(house, night, await N.sealTurn(house, night), k % 3 ? 'L' : 'R'); }
    if (beat.type === 'final') last = await decide('final', N.FINAL_OPTIONS);
  }
  const ending = N.chooseEnding(night, last.choice, last.caught);
  await N.endNight(house, night, ending, now);
  return { night, ending, seenOptions };
}

test('the first night teaches the rule and ends at the front door', () => {
  const night = N.planNight(N.createHouse(), { seed: 1 });
  const types = night.beats.map((b) => b.type);
  assert.deepEqual(types.slice(0, 3), ['arrive', 'form', 'cross']);
  assert.equal(types.at(-1), 'final');
  assert.equal(night.law, 'plain');
  assert.equal(night.beats[2].doors.length, 2, 'the first choice is a simple one');
});

test('nights do not repeat until there is nothing left to show', async () => {
  const house = N.createHouse();
  const nights = [];
  for (let k = 0; k < 7; k += 1) nights.push((await playNight(house, 500 + k)).night);
  const later = nights.slice(1);
  const laws = Object.keys(LAWS).length - 1;
  assert.equal(new Set(later.slice(0, laws).map((n) => n.law)).size, laws, 'every rule is seen before any comes back');
  assert.equal(new Set(nights.slice(0, 5).map((n) => n.caseId)).size, 5, 'a different file each night');
  assert.equal(new Set(later.slice(0, 4).map((n) => n.beats.map((b) => b.type).join())).size, 4, 'a different shape each night');
  for (let k = 1; k < nights.length; k += 1) {
    const rooms = (n) => n.beats.filter((b) => b.type === 'hunt').map((b) => b.room);
    assert.equal(new Set(rooms(nights[k])).size, 2, 'never the same room twice in a night');
    assert.ok(!nights[k].questions.some((q) => nights[k - 1].questions.includes(q)), 'never the same question two nights running');
  }
});

test('occupant 0 waits until you have a history', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const house = N.createHouse();
    house.nights.push({ n: 1, at: 1, ended: 2, likeness: 10, right: 1, total: 4, ending: 'home' });
    assert.notEqual(N.planNight(house, { seed }).caseId, 'zero');
  }
  assert.ok(CASES.zero.needsNights >= 2);
});

test('there is always more than one way to go', async () => {
  const house = N.createHouse();
  for (let k = 0; k < 14; k += 1) {
    const { seenOptions } = await playNight(house, 40 + k, 'first');
    for (const options of seenOptions) assert.ok(options.filter((o) => !o.nailed).length >= 2);
  }
});

test('the guess is sealed before the choice, and cannot be changed afterwards', async () => {
  const house = N.createHouse();
  const night = N.planNight(house, { seed: 3 });
  const options = N.crossOptions(house, night, night.beats[2]);
  const sealed = await N.seal(house, night, { domain: 'cross', options });
  assert.match(sealed.hash, /^[0-9a-f]{64}$/);
  assert.equal(await verifyCommitment(sealed.hash, sealed.payload, sealed.salt), true);
  assert.equal(await verifyCommitment(sealed.hash, { ...sealed.payload, guess: ['somewhere else'] }, sealed.salt), false);
  const caught = N.resolve(house, night, sealed, sealed.waits[0]);
  assert.equal(caught.caught, true);
  assert.equal(await N.verifyLog(night), true);
  night.log[0].payload.guess = ['somewhere else'];
  assert.equal(await N.verifyLog(night), false);
});

test('not choosing is a choice it makes for you', async () => {
  const house = N.createHouse();
  const night = N.planNight(house, { seed: 8 });
  const before = house.mind.observed;
  const sealed = await N.seal(house, night, { domain: 'cross', options: N.crossOptions(house, night, night.beats[2]) });
  const r = N.resolve(house, night, sealed, null, { froze: true });
  assert.ok(r.caught && r.froze);
  assert.equal(house.mind.observed, before, 'and it learns nothing from that');
});

test('it takes parts of you as it gets closer, and gives them back', () => {
  const house = N.createHouse();
  const night = N.planNight(house, { seed: 2 });
  assert.deepEqual(N.returnSomething(night, -90).events.map((e) => e.id), ['reflection', 'voice', 'hands', 'name']);
  assert.deepEqual(N.returnSomething(night, 60).events.map((e) => [e.type, e.id]), [['return', 'hands'], ['return', 'name']]);
});

test('every ending can be reached', () => {
  const at = (likeness, choice, caught = false) => N.chooseEnding({ likeness }, choice, caught);
  assert.equal(at(95, 'open'), 'released');
  assert.equal(at(65, 'open'), 'lights');
  assert.equal(at(40, 'open', true), 'lights');
  assert.equal(at(40, 'open'), 'remainder');
  assert.equal(at(20, 'open'), 'home');
  assert.equal(at(50, 'let'), 'understudy');
});

test('the clock runs from four minutes past twelve to two minutes to six', () => {
  const night = N.planNight(N.createHouse(), { seed: 5 });
  assert.equal(N.clockFor(night), '12:04');
  night.at = night.beats.length - 1;
  assert.equal(N.clockFor(night), '5:58');
});

test('a house survives being saved, and survives nonsense', async () => {
  const house = N.createHouse();
  house.name = 'Ada';
  await playNight(house, 77);
  const data = JSON.parse(JSON.stringify(N.serializeHouse(house)));
  const again = N.createHouse(data);
  assert.deepEqual(JSON.parse(JSON.stringify(N.serializeHouse(again))), data);
  assert.equal(N.planNight(again, { seed: 1 }).n, 2);
  for (const junk of [null, 7, 'x', [], { v: 99 }, { v: 1, nights: 'no', endings: 4, mind: [] }]) assert.equal(N.createHouse(junk).nights.length, 0);
});

test('the envelope is checked against when you really came back', async () => {
  const house = N.createHouse();
  const left = new Date(2026, 0, 1, 23);
  await playNight(house, 9, 'turns', left);
  assert.equal(house.parting.payload.guess, 'soon');
  assert.deepEqual(await N.openParting(house, new Date(left.getTime() + 20 * 60e3)), { text: 'You will be back within the hour', right: true, genuine: true });
  assert.equal((await N.openParting(house, new Date(left.getTime() + 5 * 3600e3))).right, false);
  house.parting.payload.guess = 'today';
  assert.equal((await N.openParting(house, left)).genuine, false);
});
