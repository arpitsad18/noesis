import assert from 'node:assert/strict';
import test from 'node:test';
import { HABITS } from '../src/engine/mind.js';
import * as N from '../src/engine/night.js';
import * as S from '../src/engine/story.js';

const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

test('every blank in the script is one that can be filled', () => {
  const fresh = N.createHouse();
  const known = new Set([...Object.keys(N.tokensFor(fresh, N.planNight(fresh, { seed: 1 }))), 'seconds']);
  for (const text of strings([S.LINES, S.CASES, S.GLASS, S.FEARS, S.LAWS, S.ENDINGS])) {
    for (const [, token] of text.matchAll(/\{(\w+)\}/g)) assert.ok(known.has(token), `{${token}} in: ${text}`);
  }
});

test('every file has four pages, readable by someone it knows nothing about', () => {
  for (const id of Object.keys(S.CASES)) {
    const house = N.createHouse();
    const night = N.planNight(house, { seed: 1 });
    night.caseId = id;
    for (let i = 0; i < 4; i += 1) {
      const page = N.getPage(house, night, i);
      assert.ok(page.head && page.body.length, `${id} page ${i}`);
      assert.doesNotMatch([page.head, ...page.body].join(' '), /undefined|null|NaN|\{\w+\}/);
    }
  }
});

test('a night never asks for more pages than there are', () => {
  const house = N.createHouse();
  for (let k = 0; k < 6; k += 1) {
    const pages = N.planNight(house, { seed: k }).beats.filter((b) => b.type === 'page').map((b) => b.page);
    assert.deepEqual(pages, pages.map((_, i) => i));
    assert.ok(pages.length <= 4);
    house.nights.push({ n: k + 1, at: 1, ended: 2, likeness: 10, right: 1, total: 4, ending: 'home' });
  }
});

test('every room offers hiding places that exist', () => {
  for (const room of Object.values(S.ROOMS)) {
    assert.ok(room.kinds.length >= 4);
    for (const kind of room.kinds) assert.ok(S.HIDE[kind]);
  }
});

test('every reason it gives is for something it can actually notice', () => {
  for (const key of Object.keys(HABITS)) assert.ok(S.REASONS[key], key);
});

test('words, stairs and questions are well formed', () => {
  for (const set of S.WORDS) assert.equal(new Set(set.map(([w]) => w)).size, 4);
  for (const words of S.STAIRS) assert.equal(words.length, 5);
  for (const q of S.FORM_POOL) assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length);
});
