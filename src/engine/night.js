/**
 * The night manager: plans each night, seals every guess before the choice exists,
 * keeps the likeness, and remembers you between visits. No DOM, no drawing.
 */

import { createCommitment, verifyCommitment } from './crypto.js';
import { createMind, getHabits, getUsual, learn, learnTurn, read, readTurn, reasonFor, serializeMind } from './mind.js';
import { createRng } from './rng.js';
import {
  CASES, ENDINGS, FEARS, FORM_FIXED, FORM_POOL, GIVEAWAYS, HIDE, LAWS, LINES, ROOMS, STAIRS, TAKES, WORDS,
} from './story.js';

export const HOUSE_VERSION = 1;
const START_LIKENESS = 12;
const RETURN_SLACK = 12;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ── The house, which persists ──────────────────────────────────────────────

export function createHouse(data = null) {
  const ok = data && typeof data === 'object' && data.v === HOUSE_VERSION;
  return {
    v: HOUSE_VERSION,
    name: ok && typeof data.name === 'string' ? data.name.slice(0, 24) : '',
    answers: ok ? { ...(data.answers ?? {}) } : {},
    nights: ok && Array.isArray(data.nights) ? data.nights.slice(-60) : [],
    seen: ok ? structuredClone(data.seen ?? {}) : {},
    endings: ok && Array.isArray(data.endings) ? data.endings.filter((e) => ENDINGS[e]) : [],
    parting: ok ? data.parting ?? null : null,
    mind: createMind(ok ? data.mind : null),
  };
}

export function serializeHouse(house) {
  return { ...structuredClone({ ...house, mind: null }), mind: serializeMind(house.mind) };
}

/** Takes something unseen from a list. When all have been seen it starts again, holding back the most recent third. */
export function drawUnseen(house, rng, bucket, ids, count = 1) {
  const seen = (house.seen[bucket] ??= []);
  const picked = [];
  const pool = [...ids];
  while (picked.length < Math.min(count, pool.length)) {
    let fresh = pool.filter((id) => !seen.includes(id) && !picked.includes(id));
    if (!fresh.length) {
      const recent = pool.length > 1 ? Math.max(1, Math.floor(pool.length / 3)) : 0;
      seen.splice(0, seen.length - recent);
      fresh = pool.filter((id) => !seen.includes(id) && !picked.includes(id));
      if (!fresh.length) fresh = pool.filter((id) => !picked.includes(id));
    }
    const id = rng.pick(fresh);
    seen.push(id);
    picked.push(id);
  }
  return picked;
}

/** A spoken line from a pool, filled with what is true tonight. */
export function speak(house, night, pool) {
  const list = LINES[pool];
  const [i] = drawUnseen(house, night.rng, `say:${pool}`, list.map((_, k) => k));
  return list[i].map((t) => fill(t, tokensFor(house, night)));
}

// ── Planning ───────────────────────────────────────────────────────────────

function planCross(rng, count) {
  const sides = count === 2 ? rng.pick([['left', 'right'], ['left', 'ahead'], ['ahead', 'right']]) : ['left', 'ahead', 'right'];
  const litOne = rng.pick(sides);
  const ajarOne = rng.pick(sides);
  const noise = rng.chance(0.5) ? rng.pick(sides) : null;
  return {
    type: 'cross',
    doors: sides.map((side) => ({ side, lit: side === litOne, ajar: side === ajarOne, sound: side === noise })),
    look: rng.int(0, 1e6),
  };
}

function planHunt(rng, room) {
  const kinds = rng.shuffle(ROOMS[room].kinds);
  return { type: 'hunt', room, kinds, look: rng.int(0, 1e6) };
}

const TEMPLATES = [
  ['hunt', 'page', 'cross', 'S', 'cross', 'S', 'page', 'chase', 'hunt', 'page', 'mirror'],
  ['S', 'cross', 'hunt', 'page', 'S', 'cross', 'page', 'hunt', 'chase', 'page', 'mirror'],
  ['cross', 'chase', 'page', 'S', 'hunt', 'page', 'S', 'cross', 'hunt', 'page', 'S'],
  ['S', 'hunt', 'page', 'S', 'cross', 'S', 'page', 'hunt', 'cross', 'page', 'chase'],
];
const FIRST_NIGHT = ['cross', 'cross', 'S', 'hunt', 'page', 'cross', 'S', 'hunt', 'page', 'chase', 'page', 'mirror'];

export function planNight(house, { seed, now = new Date() } = {}) {
  const rng = createRng(seed);
  const n = house.nights.length + 1;
  const first = n === 1;

  const law = first ? 'plain' : drawUnseen(house, rng, 'laws', Object.keys(LAWS).filter((k) => k !== 'plain'))[0];
  let caseId;
  if (first) {
    caseId = 'eleven';
    (house.seen.cases ??= []).push('eleven');
  } else {
    const open = Object.values(CASES).filter((c) => (c.needsNights ?? 0) <= house.nights.length).map((c) => c.id);
    caseId = drawUnseen(house, rng, 'cases', open)[0];
  }

  const template = first ? FIRST_NIGHT : TEMPLATES[drawUnseen(house, rng, 'shape', TEMPLATES.map((_, i) => i))[0]];
  const specials = first
    ? [rng.pick(['call', 'turn']), rng.pick(['wall', 'dark'])]
    : rng.shuffle(['call', 'turn', 'dark', 'wall']);
  const rooms = drawUnseen(house, rng, 'rooms', Object.keys(ROOMS), 2);

  let page = 0;
  let crosses = 0;
  const beats = [{ type: 'arrive' }, { type: 'form' }];
  for (const slot of template) {
    if (slot === 'S') {
      const type = specials.shift();
      if (type === 'call') beats.push({ type, sets: drawUnseen(house, rng, 'words', WORDS.map((_, i) => i), 3) });
      else if (type === 'dark') beats.push({ type, words: STAIRS[drawUnseen(house, rng, 'stairs', STAIRS.map((_, i) => i))[0]] });
      else beats.push({ type });
    } else if (slot === 'cross') {
      beats.push(planCross(rng, first && crosses === 0 ? 2 : 3));
      crosses += 1;
    } else if (slot === 'hunt') {
      beats.push(planHunt(rng, rooms.shift()));
    } else if (slot === 'page') {
      beats.push({ type: 'page', page: page++ });
    } else {
      beats.push({ type: slot });
    }
  }
  beats.push({ type: 'final' });

  const questions = drawUnseen(house, rng, 'questions', FORM_POOL.map((q) => q.id), first ? 1 : 2);
  const last = house.nights[house.nights.length - 1];
  return {
    n, rng, law, caseId, beats, questions,
    at: 0,
    startedAt: now.getTime(),
    likeness: first ? START_LIKENESS : clamp(START_LIKENESS + (last?.likeness ?? 0) * 0.22, START_LIKENESS, 34),
    taken: [],
    log: [],
    tip: null,
    chase: null,
    ending: null,
    hiddenIn: null,
  };
}

/** The clock in the corner. It always gets to 5:58, however you play. */
export function clockFor(night) {
  const span = 5 * 60 + 54;
  const minutes = 4 + Math.round((night.at / Math.max(1, night.beats.length - 1)) * span);
  const h = Math.floor(minutes / 60);
  return `${h === 0 ? 12 : h}:${String(minutes % 60).padStart(2, '0')}`;
}

// ── Options for each kind of decision ──────────────────────────────────────

const SIDE_LABEL = { left: 'Take the left door', ahead: 'Take the door ahead', right: 'Take the right door' };

export function crossOptions(house, night, beat) {
  const lastSide = house.mind.domains.cross?.last;
  return beat.doors.map((d) => ({
    id: d.side,
    key: d.side,
    label: SIDE_LABEL[d.side],
    note: [d.lit && 'a light under it', d.ajar && 'not quite shut', d.sound && 'something humming'].filter(Boolean).join(', ') || 'dark, shut',
    where: { left: 'behind the left door', ahead: 'behind the door ahead', right: 'behind the right door' }[d.side],
    nailed: night.law === 'nailed' && beat.doors.length > 2 && d.side === lastSide,
    f: { [d.side]: 1, lit: +d.lit, ajar: +d.ajar, sound: +d.sound },
  }));
}

export function huntOptions(house, night, beat) {
  const room = ROOMS[beat.room];
  const last = house.mind.domains.hide?.last;
  return beat.kinds.map((kind, slot) => ({
    id: kind,
    key: kind,
    slot,
    label: room.label?.[kind] ?? HIDE[kind].label,
    where: room.where?.[kind] ?? HIDE[kind].where,
    nailed: night.law === 'nailed' && kind === last,
    f: { ...HIDE[kind].f, near: slot === 3 ? 1 : 0, told: night.tip?.kind === kind ? 1 : 0 },
  }));
}

export const STAY_OPTIONS = Object.freeze([
  { id: 'stay', label: 'Stay where you are', where: 'exactly where you were', f: { still: 1 } },
  { id: 'run', label: 'Slip out behind its back', where: 'at the door, before you', f: { bold: 1, near: 1 } },
]);
export const TURN_OPTIONS = Object.freeze([
  { id: 'early', where: 'that you would turn round almost at once', f: { bold: 1 } },
  { id: 'late', where: 'that you would hold out, and then turn round', f: { honest: 1 } },
  { id: 'never', where: 'that you would not turn round', f: { still: 1 } },
]);
export const MIRROR_OPTIONS = Object.freeze([
  { id: 'picture', label: 'The picture', where: 'at the picture', f: { left: 1, edge: 1 } },
  { id: 'ceiling', label: 'The ceiling', where: 'at the ceiling', f: { exposed: 1 } },
  { id: 'floor', label: 'The floor', where: 'at the floor', f: { low: 1 } },
  { id: 'clock', label: 'The clock', where: 'at the clock', f: { right: 1, edge: 1 } },
]);
export const FINAL_OPTIONS = Object.freeze([
  { id: 'open', label: 'Open the front door', where: 'that you would open the front door', f: { bold: 1, near: 1, lit: 1 } },
  { id: 'let', label: 'Let it go first', where: 'that you would let it go first', f: { still: 1, honest: 1 } },
  { id: 'back', label: 'Go back upstairs and hide', where: 'that you would go back and hide', f: { same: 1, enclosed: 1 } },
]);

export function wordOptions(setIndex) {
  return WORDS[setIndex].map(([word, tone], i) => ({
    id: word,
    key: `place-${i}`,
    label: `“${word}”`,
    where: `“${word}”`,
    f: { edge: i === 0 || i === 3 ? 1 : 0, kind: tone === 'kind' ? 1 : 0, grim: tone === 'grim' ? 1 : 0 },
  }));
}

export function wallOptions(house) {
  const kind = getUsual(house.mind, 'hide') ?? 'wardrobe';
  const other = kind === 'curtain' ? 'bed' : 'curtain';
  return [
    { id: 'truth', kind, label: `Tell it: ${HIDE[kind].where}`, where: 'that you would tell it the truth', f: { honest: 1 } },
    { id: 'lie', kind: other, label: `Tell it: ${HIDE[other].where}`, where: 'that you would lie to it', f: { bold: 1 } },
    { id: 'silence', label: 'Say nothing', where: 'that you would say nothing', f: { still: 1 } },
    { id: 'ask', label: 'Ask how long it has been in there', where: 'that you would ask it a question', f: { bold: 1, sound: 1 } },
  ];
}

export function stairOptions(total) {
  return Array.from({ length: total }, (_, i) => ({
    id: String(i + 1),
    key: `stair-${i + 1}`,
    where: i + 1 === total ? 'that you would go all the way down' : `that you would turn back on stair ${i + 1}`,
    f: { bold: i / (total - 1), edge: i === 0 || i === total - 1 ? 1 : 0, near: i < 2 ? 1 : 0 },
  }));
}

export function formQuestions(house, night) {
  const pool = night.questions.map((id) => FORM_POOL.find((q) => q.id === id));
  return night.n === 1 ? [...FORM_FIXED, ...pool] : pool;
}

// ── Sealing and resolving ──────────────────────────────────────────────────

const PLACES = new Set(['cross', 'hide']);

/**
 * Forms the guess and locks it with SHA-256. The returned `waits` is where it is
 * standing: the scene may use it to place the figure, but must not show it.
 */
export async function seal(house, night, { domain, options, gaze = null, stake = 16 }) {
  const open = options.filter((o) => !o.nailed);
  const reading = read(house.mind, { domain, options: open, gaze });
  let waits = [reading.order[0]];
  if (PLACES.has(domain)) {
    if (domain === 'hide' && night.tip && open.some((o) => o.id === night.tip.kind)) {
      // You told the wall something. Whether it believes you depends on what it knows of you.
      waits = [night.tip.believed ? night.tip.kind : reading.order.find((id) => id !== night.tip.kind)];
    } else if (night.law === 'contrary') {
      waits = [reading.order[reading.order.length - 1]];
    } else if (night.law === 'two' && open.length >= 3) {
      waits = reading.order.slice(0, 2);
    }
  }
  const payload = {
    night: night.n,
    entry: night.log.length + 1,
    asked: domain,
    from: open.map((o) => o.id),
    guess: waits,
    sureness: Number(waits.reduce((s, id) => s + reading.probs[id], 0).toFixed(3)),
    sealedAt: new Date().toISOString(),
  };
  const { hash, salt } = await createCommitment(payload);
  return { domain, options: open, reading, waits, payload, hash, salt, stake, chance: waits.length / open.length, sealedMs: Date.now() };
}

/** What it says out loud under the "tells" law. True a little over half the time. */
export function announce(night, sealed) {
  if (night.law !== 'tells' || !PLACES.has(sealed.domain)) return null;
  const honest = night.rng.chance(0.55);
  const id = honest ? sealed.waits[0] : night.rng.pick(sealed.options.filter((o) => !sealed.waits.includes(o.id))).id;
  return { id, honest, where: sealed.options.find((o) => o.id === id).where };
}

function moveLikeness(night, delta) {
  const before = night.likeness;
  night.likeness = clamp(night.likeness + delta, 0, 100);
  const events = [];
  for (const take of TAKES) {
    const has = night.taken.includes(take.id);
    if (!has && night.likeness >= take.at) {
      night.taken.push(take.id);
      events.push({ type: 'take', id: take.id, line: take.line });
    } else if (has && night.likeness < take.at - RETURN_SLACK) {
      night.taken = night.taken.filter((id) => id !== take.id);
      events.push({ type: 'return', id: take.id });
    }
  }
  return { before, after: night.likeness, events };
}

export function resolve(house, night, sealed, choiceId, { latencyMs = null, froze = false } = {}) {
  const choice = froze ? sealed.waits[0] : choiceId;
  const caught = sealed.waits.includes(choice);
  const delta = caught ? sealed.stake * (1 - sealed.chance) * 1.55 : -sealed.stake * sealed.chance * 0.95;
  const reason = caught ? reasonFor(house.mind, sealed.reading, choice) : 'none';
  const longest = sealed.reading.options.find((o) => o.f.long)?.id ?? null;
  const feint = !caught && longest !== null && sealed.waits.includes(longest) && longest !== choice;

  if (!froze) learn(house.mind, sealed.reading, choice, { latencyMs });
  const likeness = moveLikeness(night, delta);
  const entry = {
    domain: sealed.domain, choice, waits: sealed.waits, caught, froze,
    choiceText: sealed.options.find((o) => o.id === choice)?.where ?? choice,
    guessText: sealed.waits.map((id) => sealed.options.find((o) => o.id === id)?.where ?? id).join(', or '),
    chance: sealed.chance, sureness: sealed.payload.sureness,
    payload: sealed.payload, hash: sealed.hash, salt: sealed.salt,
    leadMs: Date.now() - sealed.sealedMs,
  };
  night.log.push(entry);
  if (sealed.domain === 'hide') {
    night.hiddenIn = choice;
    night.tip = null;
  }
  return { ...entry, reason, feint, likeness };
}

/** Records what you told the voice in the wall, and whether it believes you. */
export function tellWall(house, night, option) {
  if (!option.kind) return;
  const trust = house.mind.weights.honest ?? 0;
  night.tip = { kind: option.kind, believed: trust > -0.15 };
}

export function returnSomething(night, amount = 10) {
  return moveLikeness(night, -amount);
}

// ── Running ────────────────────────────────────────────────────────────────

export function openChase(night) {
  night.chase = { hits: 0, total: 0 };
}

export async function sealTurn(house, night) {
  const { guess, probs } = readTurn(house.mind);
  const payload = { night: night.n, entry: night.log.length + 1, asked: 'corner', from: ['L', 'R'], guess: [guess], sureness: Number(probs[guess].toFixed(3)), sealedAt: new Date().toISOString() };
  const { hash, salt } = await createCommitment(payload);
  return { guess, payload, hash, salt, sealedMs: Date.now() };
}

export function resolveTurn(house, night, sealed, actual, { froze = false } = {}) {
  const choice = froze ? sealed.guess : actual;
  const caught = choice === sealed.guess;
  if (!froze) learnTurn(house.mind, choice);
  night.chase.total += 1;
  night.chase.hits += caught ? 1 : 0;
  const words = { L: 'left', R: 'right' };
  night.log.push({
    domain: 'corner', choice, waits: [sealed.guess], caught, froze, choiceText: words[choice], guessText: words[sealed.guess],
    chance: 0.5, sureness: sealed.payload.sureness, payload: sealed.payload, hash: sealed.hash, salt: sealed.salt, leadMs: Date.now() - sealed.sealedMs,
  });
  return { caught, likeness: moveLikeness(night, caught ? 4.2 : -3.4) };
}

// ── Endings ────────────────────────────────────────────────────────────────

export function chooseEnding(night, choiceId, caught) {
  const L = night.likeness;
  if (choiceId === 'let') return 'understudy';
  if (choiceId === 'back') return L >= 45 ? 'released' : 'remainder';
  if (L >= 88) return 'released';
  if (caught || L >= 58) return 'lights';
  return L >= 34 ? 'remainder' : 'home';
}

export function getScore(night) {
  const total = night.log.length;
  const right = night.log.filter((e) => e.caught).length;
  const expected = night.log.reduce((s, e) => s + e.chance, 0);
  return {
    total, right, expected: Math.round(expected),
    rate: total ? right / total : 0,
    chanceRate: total ? expected / total : 0,
  };
}

const PARTING = { soon: 'You will be back within the hour', today: 'You will be back within the day', later: 'You will be back, but not for a while' };

function intervalBucket(ms) {
  if (ms < 60 * 60 * 1000) return 'soon';
  return ms < 24 * 60 * 60 * 1000 ? 'today' : 'later';
}

export async function endNight(house, night, ending, now = new Date()) {
  night.ending = ending;
  const score = getScore(night);
  const previous = house.nights[house.nights.length - 1];
  house.nights.push({
    n: night.n, at: night.startedAt, ended: now.getTime(), law: night.law, caseId: night.caseId, ending,
    likeness: Math.round(night.likeness), right: score.right, total: score.total,
    hide: night.hiddenIn,
  });
  if (!house.endings.includes(ending)) house.endings.push(ending);
  const guess = previous ? intervalBucket(night.startedAt - previous.ended) : 'soon';
  const payload = { guess, text: PARTING[guess], sealedAt: now.toISOString() };
  const { hash, salt } = await createCommitment(payload);
  house.parting = { payload, hash, salt, at: now.getTime() };
}

/** Opens the envelope it left when you last closed the door. */
export async function openParting(house, now = new Date()) {
  const p = house.parting;
  if (!p) return null;
  const actual = intervalBucket(now.getTime() - p.at);
  return { text: p.payload.text, right: actual === p.payload.guess, genuine: await verifyCommitment(p.hash, p.payload, p.salt) };
}

export async function verifyLog(night) {
  const checks = await Promise.all(night.log.map((e) => verifyCommitment(e.hash, e.payload, e.salt)));
  return checks.every(Boolean);
}

// ── Filling in the blanks ──────────────────────────────────────────────────

const VAGUE = [
  ['has given us very little so far', 'have given nothing away so far'],
  ['pauses before every door', 'pause before every door'],
];

export function tokensFor(house, night, now = new Date()) {
  const habits = getHabits(house.mind);
  const count = (h) => (h ? ` (${h.times} of ${h.offered})` : '');
  const usual = getUsual(house.mind, 'hide');
  const last = house.nights[house.nights.length - 1];
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const name = house.name || 'the occupant';
  const hide = usual ? HIDE[usual].where : 'in the first place they come to';
  return {
    name, Name: cap(name), n: night?.n ?? house.nights.length, nextNight: (night?.n ?? 0) + 1, time,
    habitS1: habits[0] ? habits[0].s + count(habits[0]) : VAGUE[0][0],
    habitS2: habits[1] ? habits[1].s + count(habits[1]) : VAGUE[1][0],
    habitB1: habits[0]?.b ?? VAGUE[0][1],
    habitB2: habits[1]?.b ?? VAGUE[1][1],
    hide, Hide: cap(hide),
    fear: FEARS[house.answers.fear]?.where ?? 'nowhere',
    giveaway: GIVEAWAYS[house.answers.giveaway]?.what ?? 'nothing',
    firstDate: house.nights[0] ? new Date(house.nights[0].at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : 'tonight',
    lastEnding: last ? ENDINGS[last.ending].title.toLowerCase() : 'none',
    lastRate: last ? `${last.right} of ${last.total}` : 'none',
    hits: night?.chase?.hits ?? 0,
    misses: (night?.chase?.total ?? 0) - (night?.chase?.hits ?? 0),
    total: night?.chase?.total ?? 0,
    seconds: '{seconds}',
  };
}

export function fill(text, tokens) {
  return text.replace(/\{(\w+)\}/g, (whole, key) => (key in tokens ? String(tokens[key]) : whole));
}

export function getPage(house, night, index) {
  const file = CASES[night.caseId];
  const page = file.pages[index];
  const tokens = tokensFor(house, night);
  return { form: file.form, title: file.title, head: fill(page.head, tokens), body: page.body.map((p) => fill(p, tokens)) };
}
