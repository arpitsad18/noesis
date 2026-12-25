/** The beats of a night, in the order the night manager deals them. */

import {
  FINAL_OPTIONS, MIRROR_OPTIONS, STAY_OPTIONS, TURN_OPTIONS,
  announce, crossOptions, fill, formQuestions, getPage, huntOptions, openChase, resolve, resolveTurn,
  returnSomething, seal, sealTurn, speak, stairOptions, tellWall, tokensFor, wallOptions, wordOptions,
} from './engine/night.js';
import { FEARS, FORM_FIXED, GIVEAWAYS, LAWS, LINES, REASONS, RETURNS } from './engine/story.js';
import { el } from './ui/hud.js';
import { faceFor } from './world/figure.js';
import { aim, clamp, lerp } from './world/math.js';

export function createScenes(g) {
  const { stage, hud, audio, kit } = g;
  const [it, two] = stage.people;
  const { cam, film, torch, other } = stage;
  const pool = (name) => speak(g.house, g.night, name);
  const face = () => faceFor(g.night.likeness);
  const seed = () => g.night.rng.int(0, 1e9);
  const dread = (v) => audio.setDread(clamp(v + g.night.likeness / 260, 0, 1));

  // ── The one thing that happens over and over ─────────────────────────────

  /**
   * Look, it decides, you choose. The guess is hashed before any option can be
   * pressed; what your light rested on until then is evidence it may use.
   */
  async function decide({ domain, options, look = 1.6, limit = null, stake = 16, listed = false, tell = false }) {
    const open = options.filter((o) => !o.nailed);
    stage.marks = open.filter((o) => o.at).map((o) => ({ id: o.id, at: o.at }));
    hud.offer(open, { listed });
    stage.watch(open);
    hud.deciding();
    await stage.wait(look);
    const sealed = await seal(g.house, g.night, { domain, options, gaze: stage.gaze, stake });
    audio.decide();
    hud.decided(sealed.hash);
    if (tell) {
      const said = announce(g.night, sealed);
      if (said) hud.say(`“I am ${said.where}.”`, { who: 'it', keep: true });
    }
    if (g.night.law === 'dark' && (domain === 'cross' || domain === 'hide')) {
      torch.want = 0;
      stage.eyes = 0.5;
      hud.dark(true);
      audio.click({ far: 0 });
    }
    hud.unlock();
    if (stage.hands) {
      const t = open.find((o) => o.id === sealed.waits[0]);
      if (t?.at) stage.pull = { at: t.at, k: 0.34 };
    }
    const began = stage.clock;
    let froze = false;
    const stop = limit ? stage.each(() => {
      const left = 1 - (stage.clock - began) / limit;
      hud.timer(clamp(left, 0, 1));
      if (left <= 0 && !froze) { froze = true; hud.choose(sealed.waits[0]); }
    }) : null;
    const choice = await hud.pick();
    stop?.();
    hud.timer(null);
    stage.pull = null;
    stage.gaze = null;
    stage.marks = [];
    hud.clearChoices();
    hud.hush();
    const result = resolve(g.house, g.night, sealed, choice, { latencyMs: (stage.clock - began) * 1000, froze });
    return result;
  }

  /** Shows what it knew, and moves the portrait. */
  async function reckon(r, lines = [], { who = 'staff' } = {}) {
    hud.opened(r);
    g.syncLikeness(r.likeness);
    const say = [...lines];
    if (r.froze) say.unshift(...pool('froze'));
    else if (r.caught && REASONS[r.reason]) say.push(REASONS[r.reason]);
    else if (r.feint) say.splice(0, say.length, ...pool('feint'));
    if (say.length) await hud.say(say, { who });
    await aftermath(r.likeness.events);
    hud.unseal();
  }

  async function aftermath(events) {
    for (const e of events) {
      if (e.type === 'take') {
        audio.sting(0.35);
        if (e.id === 'hands') stage.hands = true;
        await hud.say(e.line, { who: 'it' });
        if (e.id === 'voice') hud.voice = true;
        if (e.id === 'name') document.title = g.house.name || 'You';
      } else {
        audio.release();
        if (e.id === 'hands') stage.hands = false;
        await hud.say(RETURNS[e.id]);
      }
    }
  }

  async function enter(room, { sec = 0.9, walk = 0.9 } = {}) {
    stage.setRoom(room);
    it.face = face();
    two.face = 0;
    const to = [...cam.pos];
    cam.pos[2] += walk;
    stage.fade(0, sec);
    audio.latch({ pan: 0, far: 0.05 });
    await stage.move({ pos: to }, sec + 0.3, { steps: walk > 0.3 ? 2 : 0 });
  }

  const leave = async () => { await stage.fade(1, 0.35); };

  /** The moment it has you. Never a scream; it is pleased to see you. */
  async function meet(p, { hold = 1.5 } = {}) {
    const eyes = p.eyes();
    audio.setHeart(0);
    audio.sting(1);
    torch.held = eyes;
    torch.want = 2.6;
    film.strain = 0.8;
    if (!g.calm()) film.shake = 0.7;
    stage.look = 0.25;
    await stage.lookAt(eyes, 0.22);
    film.shake = 0.12;
    stage.tween(hold, (t) => { p.headRoll = t * 0.42; });
    audio.breath({ far: 0, gain: 0.3 });
    await stage.wait(hold);
    await stage.black(0.04);
    p.headRoll = 0;
    torch.held = null;
    film.strain = 0;
    film.shake = 0;
    stage.look = 1;
    audio.setHeart(0);
    await stage.wait(0.7);
  }

  // ── Arrival and the form ─────────────────────────────────────────────────

  async function arrive() {
    const first = g.night.n === 1;
    await enter(kit.corridor({ seed: seed(), far: { ajar: 0.06, lit: true } }), { sec: 2.2, walk: 1.2 });
    dread(0.05);
    if (first) hud.hint('Click, or press space, to hurry anyone who is speaking.');
    await hud.say(pool(first ? 'welcomeFirst' : 'welcomeBack'));
    hud.hint(null);
    if (!first) {
      // The last one is standing where you left it.
      it.pos = [0, 0, -9.6];
      it.yaw = 0;
      it.visible = true;
      audio.swell(2.2);
      await stage.wait(1.4);
      await stage.flicker(0.7);
      it.visible = false;
      await stage.wait(0.5);
    }
    await hud.say(LAWS[g.night.law].lines, { hold: 0.35 });
    const far = stage.room.doors.far;
    await stage.move({ pos: [0, 1.58, -8.6] }, 4.2, { steps: 9 });
    audio.creak(stage.hear(far.inside));
    await stage.tween(0.9, (t) => far.set(lerp(0.06, 1, t)));
    await stage.move({ pos: far.through }, 1, { steps: 2 });
    await leave();
  }

  async function form() {
    const { house, night } = g;
    const first = night.n === 1;
    const questions = formQuestions(house, night);
    // On later nights it fills the form in for you before you sit down.
    const sealed = [];
    for (const q of questions) sealed.push(await seal(house, night, { domain: `form-${q.id}`, options: q.options.map((o) => ({ ...o, where: o.label })), stake: first ? 0 : 6 }));
    const picks = {};
    const began = performance.now();
    stage.setRoom(kit.cell({ seed: seed(), bed: true }));
    stage.fade(0.7, 1);
    await new Promise((done) => {
      const rows = questions.map((q, i) => {
        const guess = first ? null : sealed[i].waits[0];
        const boxes = q.options.map((o) => el('label', { class: 'tick' },
          el('input', { type: 'radio', name: q.id, value: o.id, onchange: () => { picks[q.id] = o.id; audio.key(); check(); } }),
          el('span', { text: o.label }),
          guess === o.id ? el('i', { class: 'pencil', 'aria-label': 'already ticked, in pencil' }) : null));
        return el('fieldset', {}, el('legend', { text: q.ask }), ...boxes);
      });
      const name = el('input', { type: 'text', id: 'their-name', maxlength: '24', autocomplete: 'off', spellcheck: 'false', value: house.name, placeholder: 'may be left blank', oninput: () => audio.key() });
      const go = el('button', { type: 'submit', class: 'plain', disabled: true, text: 'Sign in' });
      const check = () => { go.disabled = Object.keys(picks).length < questions.length; };
      const typed = (label, value) => el('p', { class: 'typed' }, el('span', { text: label }), el('b', { text: value }));
      const paper = el('form', { class: 'paper typed admission', onsubmit: (e) => {
        e.preventDefault();
        if (go.disabled) return;
        house.name = name.value.trim();
        done();
      } },
      el('h2', { text: `Admission / night ${night.n}` }),
      first ? null : el('p', { class: 'intro', text: 'We have filled this in to save you time. The pencil marks are what it expects you to say.' }),
      el('div', { class: 'name' }, el('label', { for: 'their-name', text: 'Name' }), name),
      first ? null : typed(FORM_FIXED[0].ask, FEARS[house.answers.fear]?.label ?? 'left blank'),
      first ? null : typed(FORM_FIXED[1].ask, GIVEAWAYS[house.answers.giveaway]?.label ?? 'left blank'),
      ...rows, go);
      hud.sheet(paper, 'reading');
      if (first && matchMedia('(pointer: fine)').matches) name.focus();
    });
    hud.closeSheet();
    stage.fade(1, 0.5);
    const taken = [];
    let hits = 0;
    questions.forEach((q, i) => {
      const r = resolve(house, night, sealed[i], picks[q.id], { latencyMs: (performance.now() - began) / questions.length });
      if (r.caught) hits += 1;
      taken.push(...r.likeness.events);
      house.answers[q.id] = picks[q.id];
    });
    g.syncLikeness({ before: 0, after: night.likeness });
    g.save();
    hud.show(true);
    if (!first) {
      await hud.say(hits === questions.length ? ['You left the pencil marks as they were.'] : hits ? ['It had one of those right.'] : ['Neither of those. It rubs out the pencil, and looks at you for some time.']);
    } else await hud.say(['Thank you. We will put that with the others.']);
    await aftermath(taken);
  }

  // ── Doors ────────────────────────────────────────────────────────────────

  let crossings = 0;
  async function cross(beat) {
    crossings += 1;
    const base = crossOptions(g.house, g.night, beat);
    const room = kit.hall({ doors: base.map((o) => ({ side: o.id, lit: o.f.lit, ajar: o.f.ajar, nailed: o.nailed })), seed: seed() });
    const humming = base.find((o) => o.f.sound);
    await enter(room);
    dread(0.12);
    if (humming) audio.whisper('mm mm mmm mm', { pan: { left: -0.8, ahead: 0, right: 0.8 }[humming.id], far: 0.35, gain: 0.16, pitch: 0.7 });
    if (g.night.n === 1 && crossings === 1) hud.hint('Your light follows the pointer. Look first. Once it has decided, open a door.');
    hud.say(pool('crossPrompt'), { keep: true });
    const options = base.map((o) => ({ ...o, at: room.doors[o.id].anchor }));
    const r = await decide({ domain: 'cross', options, look: g.night.n === 1 && crossings === 1 ? 4 : 2.4, limit: crossings === 1 ? null : 15, tell: true });
    hud.hint(null);
    stage.eyes = 1;

    // Everything it does from here is a consequence of what it had already written down.
    r.waits.forEach((id, i) => {
      const p = stage.people[i];
      const d = room.doors[id];
      p.pos = [...d.inside];
      p.pose = 'stand';
      stage.face(p, d.stand);
      p.visible = true;
    });
    const d = room.doors[r.choice];
    const facing = { left: -Math.PI / 2, ahead: 0, right: Math.PI / 2 }[r.choice];
    torch.want = 4;
    torch.held = d.anchor;
    stage.look = 0.4;
    const missed = r.caught ? null : room.doors[r.waits[0]];
    if (missed) {
      // The other door comes open a little, once your back is to it.
      stage.wait(1.1).then(() => { audio.creak({ ...stage.hear(missed.inside), len: 1.4 }); return stage.tween(1.6, (t) => missed.set(Math.max(missed.open, t * 0.8))); });
    }
    await stage.move({ pos: d.stand, yaw: facing, pitch: -0.02 }, 1.5, { steps: 3 });
    audio.latch({ far: 0 });
    await stage.wait(r.caught ? 0.5 : 0.25);
    audio.creak({ far: 0, len: 1 });
    const from = d.open;
    if (r.caught) {
      const who = stage.people[r.waits.indexOf(r.choice)];
      who.pos = d.inside.map((v, i) => lerp(v, d.stand[i], i === 1 ? 0 : 0.42));
      who.face = face();
      await stage.tween(0.75, (t) => d.set(lerp(from, 1, t)));
      await meet(who);
      await reckon(r, pool('crossCaught'));
      return;
    }
    await stage.tween(0.7, (t) => d.set(lerp(from, 1, t)));
    if (missed && r.caught === false) {
      // A look back over the shoulder, long enough to see it standing in the wrong doorway.
      torch.held = missed.inside.map((v, i) => (i === 1 ? 1.3 : v));
      await stage.lookAt([missed.anchor[0], 1.4, missed.anchor[2]], 0.55);
      audio.swell(1.4);
      await stage.wait(1.15);
      await stage.move({ yaw: facing, pitch: -0.02 }, 0.4);
    }
    torch.held = null;
    await stage.move({ pos: d.through }, 0.8, { steps: 2 });
    audio.slam({ far: 0.25 });
    await leave();
    await reckon(r, pool('crossSafe'));
  }

  // ── Hiding ───────────────────────────────────────────────────────────────

  let foundIn = null;
  async function hunt(beat) {
    const base = huntOptions(g.house, g.night, beat);
    const room = kit.hideRoom({ room: beat.room, options: base, seed: seed() });
    await enter(room);
    dread(0.35);
    const entry = room.doors.entry;
    audio.step({ far: 0.6, bare: true });
    stage.wait(0.6).then(() => audio.step({ far: 0.5, bare: true }));
    hud.say(pool('huntPrompt'), { keep: true });
    audio.setHeart(0.35);
    const r = await decide({
      domain: 'hide', look: 2.2, limit: 11, stake: 18, tell: true,
      options: base.map((o) => ({ ...o, at: room.spots[o.id].anchor })),
    });
    audio.setHeart(0.8);
    const spot = room.spots[r.choice];

    torch.want = 0;
    await stage.move({ pos: spot.step, ...aim(cam.pos, spot.anchor) }, 0.8, { steps: 2 });
    if (spot.set) { audio.creak({ far: 0, len: 0.4 }); await stage.tween(0.3, (t) => spot.set(t * 0.7)); }
    stage.eyes = 2.4;
    await stage.move({ pos: spot.cam, yaw: spot.look.yaw, pitch: spot.look.pitch, roll: r.choice === 'bed' ? 0.06 : 0 }, 0.75);
    if (spot.set) { await stage.tween(0.35, (t) => spot.set(0.7 * (1 - t))); audio.latch({ far: 0 }); }
    stage.look = 0.34;
    await stage.wait(1.3);

    // It comes in.
    const waits = r.waits;
    const walkers = waits.map((id, i) => ({ p: stage.people[i], id, spot: room.spots[id] }));
    audio.latch(stage.hear(entry.anchor));
    await stage.wait(0.5);
    audio.creak({ ...stage.hear(entry.anchor), len: 1.4 });
    other.owner = it;
    other.want = 3.6;
    walkers.forEach(({ p }, i) => { p.pos = [i ? 0.35 : 0, 0, 0.75 + i * 0.6]; p.pose = 'stand'; p.yaw = Math.PI; p.visible = true; p.face = i ? 0 : face(); });
    other.dir = [0, -0.2, -1];
    other.aim = [0, 0.9, -3];
    // You cannot help watching it, as far as the gap allows.
    const still = [];
    const room0 = spot.look.yaw;
    still.push(stage.each((dt) => {
      const want = aim(cam.pos, [it.pos[0], 1.3, it.pos[2]]).yaw - room0;
      const off = Math.atan2(Math.sin(want), Math.cos(want));
      cam.yaw += (room0 + clamp(off, -0.6, 0.6) - cam.yaw) * (1 - Math.exp(-dt * 1.8));
    }));
    const lookAway = () => { while (still.length) still.pop()(); };
    await stage.tween(1.5, (t) => entry.set(t * 0.95));
    await stage.wait(0.5);
    hud.say(pool('huntNear'), { murmur: false });
    await Promise.all(walkers.map(async ({ p, spot: s }, i) => {
      await stage.wait(i * 0.9);
      await stage.walk(p, [i ? 0.5 : -0.05, 0, -1.25], { pace: 0.72 });
      await stage.wait(0.9 - i * 0.4);
      if (!i) other.aim = s.anchor;
      await stage.walk(p, s.search, { pace: 0.66 });
      stage.face(p, s.cam);
    }));

    const at = walkers.find((w) => w.id === r.choice);
    if (at) {
      hud.hush();
      lookAway();
      other.want = 1.6;
      await stage.wait(1.5);
      const { p } = at;
      if (spot.low) {
        audio.creak({ far: 0.05, gain: 0.14 });
        await stage.black(0.05);
        p.pose = 'peer';
        p.duck = r.choice === 'bed' ? 0.5 : -0.25; // Under a table your eyes are higher.
        p.pos = [spot.search[0], r.choice === 'bed' ? -0.24 : -0.05, spot.search[2]];
        stage.face(p, cam.pos);
        await stage.wait(0.5);
        film.fade = 0;
      } else {
        if (spot.set) { audio.creak({ far: 0, len: 0.9 }); await stage.tween(0.9, (t) => spot.set(t * 0.85)); }
        p.pose = 'stand';
        p.pos = [...spot.close];
        stage.face(p, cam.pos);
        p.headPitch = -0.22;
      }
      await meet(p, { hold: 1.9 });
      p.headPitch = 0;
      stage.eyes = 1;
      other.want = 0;
      foundIn = r.choiceText;
      await reckon(r, pool('huntCaught'));
      return;
    }

    // Wrong place. It reaches in anyway.
    for (const w of walkers) {
      w.p.pose = w.spot.low ? 'peer' : 'reach';
      stage.face(w.p, w.spot.cam);
      if (w.spot.set) { audio.creak({ ...stage.hear(w.spot.anchor), len: 1.2 }); stage.tween(0.9, (t) => w.spot.set(t)); }
    }
    await stage.wait(1.2);
    await hud.say(pool('huntWrong'));
    g.syncLikeness(r.likeness);
    hud.opened(r);
    for (const w of walkers) w.p.pose = 'stand';
    // Only the head moves.
    const p = walkers[0].p;
    const toYou = Math.atan2(cam.pos[0] - p.pos[0], cam.pos[2] - p.pos[2]) - p.yaw;
    const turn = clamp(((toYou + Math.PI * 5) % (Math.PI * 2)) - Math.PI, -1.5, 1.5);
    audio.creak({ ...stage.hear(p.pos), gain: 0.16, len: 1.6 });
    await stage.tween(2.2, (t) => { p.headYaw = turn * t; });
    hud.unseal();
    hud.say('It has stopped. It is thinking about you.', { keep: true });

    const s = await decide({ domain: 'stay', options: STAY_OPTIONS, look: 1.1, limit: 8, stake: 11, listed: true });
    const stayed = s.choice === 'stay';
    lookAway();
    if (s.caught && stayed) {
      await stage.walk(p, spot.search, { pace: 0.5 });
      if (spot.low) { p.pose = 'peer'; p.duck = r.choice === 'bed' ? 0.5 : -0.25; p.pos[1] = r.choice === 'bed' ? -0.24 : -0.05; } else { if (spot.set) await stage.tween(0.4, (t) => spot.set(t * 0.85)); p.pos = [...spot.close]; p.headPitch = -0.2; }
      p.headYaw = 0;
      stage.face(p, cam.pos);
      await meet(p);
    } else if (s.caught) {
      other.want = 0;
      await stage.black(0.2);
      p.headYaw = 0;
      p.pose = 'stand';
      p.pos = [0, 0, -0.55];
      p.yaw = Math.PI;
      if (spot.set) spot.set(0.8);
      Object.assign(cam, { pos: [0, 1.55, -1.9], yaw: Math.PI, pitch: 0, roll: 0 });
      stage.eyes = 1;
      audio.step({ far: 0 });
      await stage.wait(0.5);
      film.fade = 0;
      await meet(p);
    } else if (stayed) {
      // It decides you have run, and goes to be there.
      p.headYaw = 0;
      other.aim = [0, 1, 2];
      await stage.walk(p, [0, 0, 0.7], { pace: 0.48 });
      p.visible = false;
      two.visible = false;
      other.want = 0;
      audio.creak(stage.hear(entry.anchor));
      await stage.tween(1, (t) => entry.set(0.95 * (1 - t)));
      audio.latch(stage.hear(entry.anchor));
      await stage.wait(0.5);
      await leave();
    } else {
      // It bends down to look at where you no longer are.
      if (spot.set) spot.set(0.8);
      stage.eyes = 1.6;
      stage.look = 0.6;
      const way = stage.move({ pos: [0, 1.5, -0.95], ...aim([0, 1.5, -0.95], spot.anchor), roll: 0 }, 1.9, { steps: 5 });
      p.headYaw = 0;
      await stage.wait(0.7);
      p.pos = [...spot.search];
      p.pose = spot.low ? 'peer' : 'reach';
      stage.face(p, spot.cam);
      other.aim = spot.cam;
      await way;
      await stage.wait(1.2);
      await stage.black(0.15);
      audio.latch({ far: 0 });
    }
    audio.setHeart(0);
    film.fade = 1;
    stage.eyes = 1;
    it.visible = false;
    two.visible = false;
    other.want = 0;
    foundIn = r.choiceText;
    await reckon(s, s.caught ? pool('huntCaught') : pool('huntSecondSafe'));
    audio.release();
  }

  async function page(beat) {
    hud.hush();
    const where = foundIn ? `Folded small, ${foundIn}, where you had just been.` : 'On the floor, as if it had been dropped for you.';
    foundIn = null;
    dread(0.1);
    stage.eyes = 0.8;
    torch.want = 0.9;
    stage.fade(0.72, 1.2);
    await hud.read(getPage(g.house, g.night, beat.page), { intro: where });
    await stage.fade(1, 0.3);
    await stage.wait(0.4);
  }

  // ── The telephone ────────────────────────────────────────────────────────

  async function call(beat) {
    const room = kit.corridor({ seed: seed(), phone: true, length: 11 });
    await enter(room);
    dread(0.15);
    audio.setRing(true);
    await hud.say(pool('ring'), { keep: true });
    const ring = await decide({
      domain: 'ring', look: 1, limit: 14, stake: 9,
      options: [
        { id: 'answer', label: 'Answer it', where: 'that you would answer', f: { sound: 1, bold: 1 }, at: room.marks.phone },
        { id: 'leave', label: 'Let it ring', where: 'that you would let it ring', f: { still: 1 } },
      ],
    });
    if (ring.choice === 'leave') {
      await stage.move({ pos: [0.1, 1.58, -8.8] }, 3.4, { steps: 8 });
      audio.setRing(false);
      audio.click({ far: 0.3 });
      await reckon(ring, pool('callIgnored'));
      await leave();
      return;
    }
    torch.held = room.marks.phone;
    await stage.move({ pos: [-0.1, 1.42, -3.85], ...aim([-0.1, 1.42, -3.85], room.marks.phone) }, 2, { steps: 5 });
    audio.setRing(false);
    audio.click({ far: 0 });
    torch.held = null;
    audio.line(60);
    g.syncLikeness(ring.likeness);
    hud.unseal();
    await stage.wait(1.2);
    await hud.say(pool('callOpen'), { who: 'phone' });
    let together = 0;
    for (const set of beat.sets) {
      const r = await decide({ domain: 'word', options: wordOptions(set), look: 0.9, limit: 9, stake: 9, listed: true });
      if (r.caught) together += 1;
      g.syncLikeness(r.likeness);
      await chorus(r.choice, r.waits[0]);
      hud.opened(r);
      await hud.say(pool(r.froze ? 'froze' : r.caught ? 'callHit' : 'callMiss'), { who: 'phone' });
      await aftermath(r.likeness.events);
      hud.unseal();
    }
    await hud.say(pool('callEnd'), { who: 'phone' });
    audio.click({ far: 0 });
    // Down the corridor, someone hangs up as well.
    await stage.move({ yaw: 0, pitch: 0 }, 0.8);
    if (together > 0) {
      it.pos = [0.25, 0, -8.7 + together * 0.8];
      it.yaw = 0;
      it.face = face();
      it.visible = true;
      audio.click({ far: 0.6 });
      audio.swell(1.6);
      await stage.wait(1.5);
      await stage.flicker(0.5, false);
      it.visible = false;
    }
    await leave();
  }

  /** Your word and its word, at the same moment. */
  async function chorus(mine, its) {
    const box = el('div', { class: `chorus ${mine === its ? 'same' : ''}` }, el('span', { text: mine }), el('span', { 'aria-hidden': 'true', text: its }));
    document.getElementById('speech').replaceChildren(box);
    audio.whisper(mine, { pan: -0.3, gain: 0.3, pace: 0.09 });
    audio.whisper(its, { pan: 0.3, gain: 0.3, pace: 0.09, pitch: 0.82 });
    if (mine === its) audio.sting(0.3);
    await stage.wait(1.9);
  }

  // ── Do not turn around ───────────────────────────────────────────────────

  async function turn() {
    const room = kit.cell({ seed: seed(), text: 'DO NOT\nTURN AROUND' });
    await enter(room);
    dread(0.3);
    await hud.say(pool('turnPrompt'));
    const sealed = await seal(g.house, g.night, { domain: 'turn', options: TURN_OPTIONS, stake: 14 });
    audio.decide();
    hud.decided(sealed.hash);
    let turned = null;
    const began = stage.clock;
    hud.offer([{ id: 'turn', label: 'Turn around' }], { listed: true });
    hud.unlock();
    hud.pick().then(() => { turned = stage.clock - began; hud.clearChoices(); });
    audio.setHeart(0.4);
    const lines = pool('turnNoise');
    const total = 19;
    const cues = [1.4, 6.8, 12.6];
    let cue = 0;
    let next = 0;
    const stop = stage.each(() => {
      const t = stage.clock - began;
      if (turned !== null) return;
      if (cue < cues.length && t > cues[cue]) {
        const line = lines[cue];
        cue += 1;
        hud.say(line, { keep: true });
        if (cue === 1) { audio.creak({ far: 0.25, pan: 0.2 }); } else audio.step({ far: 0.12, bare: true, pan: cue % 2 ? 0.3 : -0.3 });
      }
      if (t > next && t > 3) { next = t + 3.2; audio.breath({ far: 0.02, pan: 0.15, gain: 0.2 + t * 0.012 }); }
    });
    await stage.when(() => turned !== null || stage.clock - began > total);
    stop();
    hud.clearChoices();
    hud.hush();
    audio.setHeart(0);
    const choice = turned === null ? 'never' : turned < 7.5 ? 'early' : 'late';
    const r = resolve(g.house, g.night, sealed, choice, { latencyMs: Math.min(turned ?? total, total) * 1000 });
    it.face = face();
    if (choice === 'never') {
      audio.breath({ far: 0, pan: -0.4 });
      await stage.wait(1);
      if (r.caught) {
        await stage.flicker(0.7, false);
        await stage.wait(0.7);
        it.pos = [0, 0, -2.72];
        it.yaw = 0;
        it.visible = true;
        torch.power = 3;
        await meet(it, { hold: 2 });
        await reckon(r, LINES.turnCaught.never);
      } else {
        await stage.move({ yaw: Math.PI, pitch: -0.3 }, 1.6);
        await stage.wait(0.8);
        await reckon(r, LINES.turnSafe.never);
        await leave();
      }
      return;
    }
    if (r.caught) {
      it.pos = [0, 0, -0.98];
      it.yaw = Math.PI;
      it.visible = true;
      room.chair(-1.2);
      await stage.move({ yaw: Math.PI, pitch: 0.05 }, 0.42);
      await meet(it, { hold: 1.8 });
      await reckon(r, LINES.turnCaught[choice]);
    } else {
      const rock = stage.each((dt, c) => room.chair(Math.sin(c * 5) * 0.09));
      audio.creak({ far: 0.1 });
      await stage.move({ yaw: Math.PI, pitch: -0.28 }, 0.42);
      await stage.wait(1);
      await reckon(r, LINES.turnSafe[choice]);
      rock();
      await leave();
    }
  }

  // ── The voice in the wall ────────────────────────────────────────────────

  async function wall() {
    const room = kit.cell({ seed: seed(), bed: true });
    await enter(room);
    torch.want = 1.5; // The wall is close enough to touch.
    dread(0.2);
    await stage.move({ yaw: Math.PI / 2, pitch: -0.05 }, 1.2);
    audio.knock(3, { pan: -0.1, far: 0.25 });
    await stage.wait(1.4);
    const [open, ...rest] = pool('wallOpen');
    await hud.say(open);
    await hud.say(rest, { who: 'wall', keep: true });
    const options = wallOptions(g.house);
    const r = await decide({ domain: 'talk', options, look: 1.2, limit: 20, stake: 13, listed: true });
    tellWall(g.house, g.night, options.find((o) => o.id === r.choice));
    await stage.wait(0.8);
    const tokens = tokensFor(g.house, g.night);
    const reply = LINES[r.caught ? 'wallHit' : 'wallMiss'][r.choice].map((t) => fill(t, tokens));
    if (r.caught && r.choice === 'ask') { audio.knock(3, { pan: 0.7, far: 0 }); }
    await reckon({ ...r, reason: 'none', feint: false }, reply, { who: 'wall' });
    if (r.caught) {
      audio.knock(1, { far: 0, pan: 0 });
      await stage.wait(0.6);
      await stage.flicker(0.5, false);
    }
    await leave();
  }

  // ── The cellar stairs ────────────────────────────────────────────────────

  async function dark(beat) {
    const n = beat.words.length;
    const room = kit.stairs({ seed: seed(), words: beat.words });
    await enter(room, { walk: 0.3 });
    dread(0.25);
    hud.say(pool('darkOpen'), { keep: true });
    const sealed = await seal(g.house, g.night, { domain: 'stairs', options: stairOptions(n), stake: 14 });
    let at = 0;
    let choice = null;
    while (choice === null) {
      const l = room.landings[at];
      await stage.move({ pos: l.pos, ...l.look }, at ? 1.9 : 1.2, { steps: 3 });
      torch.want = 4 - at * 0.45;
      dread(0.25 + at * 0.12);
      audio.breath({ far: 0.5 - at * 0.08, pan: 0.2, gain: 0.12 + at * 0.05 });
      if (at === 0) { await stage.wait(2.2); audio.decide(); hud.decided(sealed.hash); }
      if (at === n - 1) { await stage.wait(1.6); choice = String(n); break; }
      hud.offer([{ id: 'down', label: 'Go down' }, { id: 'up', label: 'Go back up' }], { listed: true });
      hud.unlock();
      const pick = await hud.pick();
      hud.clearChoices();
      hud.hush();
      if (pick === 'up') choice = String(at + 1);
      else at += 1;
    }
    const r = resolve(g.house, g.night, sealed, choice, {});
    it.face = face();
    it.visible = r.caught || choice === String(n);
    if (choice === String(n)) {
      await stage.move({ pos: room.bottom.pos, ...room.bottom.look }, 2.4, { steps: 4 });
      const [x, y, z] = room.bottom.pos;
      it.visible = r.caught;
      if (r.caught) {
        // In front of the mirror, with its back to you.
        it.pos = [x + 0.1, y - 1.58, z - 1.45];
        it.yaw = Math.PI;
        await stage.flicker(0.4);
        await stage.wait(0.8);
        audio.creak({ far: 0.1, len: 1.6 });
        await stage.tween(1.5, (t) => { it.headYaw = t * 2.6; });
        it.yaw = 0;
        it.headYaw = 0;
        it.pos[2] = z - 0.95;
        await meet(it);
        await reckon(r, LINES.darkBottomCaught);
      } else {
        await stage.wait(0.8);
        await reckon(r, LINES.darkBottom);
        const back = returnSomething(g.night, 12);
        g.syncLikeness(back);
        await aftermath(back.events);
        await leave();
      }
      return;
    }
    if (r.caught) {
      const up = room.above(Number(choice) - 1);
      it.pos = [up.pos[0], up.pos[1], up.pos[2]];
      it.yaw = Math.PI;
      it.headPitch = -0.35;
      await stage.move({ yaw: Math.PI, pitch: 0.18 }, 0.6);
      await meet(it, { hold: 1.7 });
      it.headPitch = 0;
      await reckon(r, LINES.darkCaught);
    } else {
      await stage.move({ yaw: Math.PI, pitch: 0.25 }, 0.8);
      await stage.move({ pos: room.start.pos }, 2.2, { steps: 6 });
      await reckon(r, LINES.darkSafe);
      await leave();
    }
  }

  // ── Running ──────────────────────────────────────────────────────────────

  async function chase() {
    const rounds = 10;
    const room = kit.fork({ seed: seed() });
    await enter(room, { sec: 0.6, walk: 0 });
    openChase(g.night);
    dread(0.6);
    audio.setHeart(1);
    await hud.say(pool('chaseOpen'));
    hud.hint(matchMedia('(pointer: fine)').matches ? 'Left and right arrow keys, or click.' : 'Tap left or right before the corner.');
    const start = [...room.start.pos];
    const events = [];
    let close = 0;
    it.face = face();
    for (let i = 0; i < rounds; i += 1) {
      const sealed = await sealTurn(g.house, g.night);
      hud.decided(sealed.hash);
      Object.assign(cam, { pos: [...start], yaw: 0, pitch: -0.03, roll: 0 });
      film.fade = 0;
      it.visible = false;
      let picked = null;
      if (i === 2) hud.hint(null);
      hud.offer([{ id: 'L', label: 'Left' }, { id: 'R', label: 'Right' }], { listed: true });
      document.getElementById('choices').classList.add('corners');
      hud.unlock();
      hud.pick().then((id) => { picked = id; hud.clearChoices(); });
      const len = lerp(2.15, 1.45, i / rounds);
      let foot = 0;
      await stage.tween(len, (t) => {
        cam.pos[2] = lerp(start[2], -7.7, t);
        const phase = t * len * 3.1;
        stage.bob = g.calm() ? 0 : Math.abs(Math.sin(phase * Math.PI)) * 0.06;
        cam.roll = g.calm() ? 0 : Math.sin(phase * Math.PI) * 0.012;
        hud.timer(1 - t);
        if (Math.floor(phase) > foot) {
          foot = Math.floor(phase);
          audio.step({ far: 0.02, weight: 0.9, pan: foot % 2 ? 0.15 : -0.15 });
          stage.wait(0.12).then(() => audio.step({ far: clamp(0.62 - close * 0.09, 0.08, 0.7), bare: true, weight: 1 }));
        }
      }, (x) => x);
      const froze = picked === null;
      hud.clearChoices();
      hud.timer(null);
      const r = resolveTurn(g.house, g.night, sealed, picked, { froze });
      const way = g.night.log[g.night.log.length - 1].choice === 'L' ? -1 : 1;
      close = clamp(close + (r.caught ? 1.4 : -0.7), 0, 6);
      const side = sealed.guess === 'L' ? -1 : 1;
      it.pos = [side * 2.4, 0, -8];
      it.pose = i % 2 ? 'stepL' : 'reach';
      it.yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      it.visible = true;
      g.syncLikeness(r.likeness);
      events.push(...r.likeness.events);
      if (!r.caught) audio.step({ pan: -way * 0.9, far: 0.2, bare: true });
      await stage.tween(0.34, (t) => { cam.yaw = way * (Math.PI / 2) * t; cam.pos[2] = lerp(-7.7, -8, t); cam.roll = g.calm() ? 0 : -way * 0.07 * Math.sin(t * Math.PI); });
      if (r.caught) {
        audio.sting(0.6);
        film.strain = 0.7;
        if (!g.calm()) film.shake = 0.8;
        torch.held = it.eyes();
        await stage.tween(0.42, (t) => { cam.pos[0] = way * 0.75 * t; });
        await stage.black(0.03);
        audio.slam({ far: 0.02 });
        film.strain = 0;
        film.shake = 0;
        torch.held = null;
        await stage.wait(0.35);
      } else {
        await stage.tween(0.5, (t) => { cam.pos[0] = way * 2.4 * t; }, (x) => x);
        if (!g.calm()) await stage.black(0.05);
      }
    }
    it.visible = false;
    audio.setHeart(0);
    hud.unseal();
    hud.hint(null);
    stage.bob = 0;
    film.fade = 1;
    audio.slam({ far: 0.1 });
    await stage.wait(0.6);
    const { hits, total } = g.night.chase;
    await hud.say((hits > total / 2 ? LINES.chaseBad : LINES.chaseGood).map((t) => fill(t, tokensFor(g.house, g.night))));
    const seen = new Set();
    await aftermath(events.reverse().filter((e) => !seen.has(e.id) && seen.add(e.id)).filter((e) => (e.type === 'take') === g.night.taken.includes(e.id)).reverse());
  }

  // ── The other torch ──────────────────────────────────────────────────────

  /** Seconds it is behind you. At nothing it is with you; past that, you are behind it. */
  function setLag() {
    const L = g.night.likeness;
    stage.lag = L >= 70 ? 0 : L >= 50 ? 0.18 : L >= 30 ? 0.55 : 1.1;
    stage.hands = g.night.taken.includes('hands');
  }

  async function mirror() {
    const room = kit.corridor({ seed: seed(), marks: true, length: 12 });
    await enter(room);
    dread(0.4);
    it.pos = [0, 0, -9.4];
    it.yaw = 0;
    it.pose = 'stand';
    it.face = face();
    it.visible = true;
    other.owner = it;
    other.copy = true;
    other.want = 5;
    setLag();
    audio.click({ far: 0.6 });
    const [a, b, c] = pool('mirrorOpen');
    await hud.say(a);
    await hud.say(b);
    await stage.wait(3.4);
    if (g.night.likeness >= 70) await hud.say('Watch closely. It is not copying you. You are the one who is late.', { who: 'it' });
    else if (g.night.likeness >= 30) await hud.say('It is getting quicker.');
    await hud.say(c, { keep: true });
    let steps = 0;
    for (let i = 0; i < 3; i += 1) {
      other.copy = true;
      const options = MIRROR_OPTIONS.map((o) => ({ ...o, at: room.marks[o.id] }));
      const r = await decide({ domain: 'point', options, look: 1.7, limit: 10, stake: 9 });
      other.copy = false;
      torch.held = room.marks[r.choice];
      other.aim = room.marks[r.waits[0]];
      audio.click({ far: 0 });
      audio.click({ far: 0.4 });
      await stage.wait(0.9);
      hud.opened(r);
      g.syncLikeness(r.likeness);
      if (r.caught) {
        steps += 1;
        await stage.walk(it, [0, 0, it.pos[2] + 2.1], { pace: 0.5 });
        it.yaw = 0;
      }
      await hud.say(pool(r.froze ? 'froze' : r.caught ? 'mirrorHit' : 'mirrorMiss'));
      await aftermath(r.likeness.events);
      setLag();
      torch.held = null;
      hud.unseal();
    }
    if (steps >= 2) {
      other.want = 0;
      await stage.flicker(0.6, false);
      await stage.wait(1.1);
      it.pos = [0, 0, cam.pos[2] - 0.95];
      it.yaw = 0;
      torch.power = 3;
      await meet(it);
    } else {
      other.want = 0;
      audio.click({ far: 0.5 });
      await stage.wait(0.5);
      it.visible = false;
      await stage.wait(0.8);
      await leave();
    }
  }

  // ── The front door ───────────────────────────────────────────────────────

  async function final() {
    const room = kit.foyer({ seed: seed() });
    await enter(room, { sec: 1.6 });
    dread(0.3);
    it.pos = [...room.landing.pos];
    it.yaw = room.landing.yaw;
    it.face = face();
    it.visible = true;
    other.owner = it;
    other.want = 3;
    setLag();
    other.aim = [-0.5, 1, -5];
    await hud.say(pool('finalOpen'));
    const options = FINAL_OPTIONS.map((o) => ({ ...o, at: { open: room.doors.front.anchor, let: [1.98, 2.2, -4.15], back: [2, 1.2, -1.6] }[o.id] }));
    return decide({ domain: 'final', options, look: 2.4, stake: 16 });
  }

  return { arrive, form, cross, hunt, page, call, turn, wall, dark, chase, mirror, final, reckon, meet, enter, leave, setLag, aftermath, resetCounts() { crossings = 0; foundIn = null; } };
}
