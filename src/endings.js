/** Five ways out, the file they keep on you, and the last thing on the screen. */

import { getScore, huntOptions, verifyLog } from './engine/night.js';
import { getHabits, read } from './engine/mind.js';
import { ENDINGS, FEARS, GLASS, ROOMS } from './engine/story.js';
import { el } from './ui/hud.js';
import { aim, lerp } from './world/math.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function createEndings(g, scenes) {
  const { stage, hud, audio, kit } = g;
  const [it] = stage.people;
  const { cam, film, torch, other } = stage;
  const say = (lines, opts) => hud.say(lines, { who: 'it', ...opts });
  const seed = () => g.night.rng.int(0, 1e9);

  /** Opens the front door and lets in the morning. */
  async function dawn(room, sec = 1.6) {
    room.dawn.hidden = false;
    audio.latch({ far: 0.1 });
    audio.creak({ far: 0.1, len: sec });
    audio.birds();
    const from = room.dawnLight.power;
    await stage.tween(sec, (t) => {
      room.front.set(t);
      room.dawnLight.power = lerp(from, 4.6, t);
      room.dawnLight.radius = lerp(5.5, 11, t);
    });
  }

  // ── Released: it goes home, and you are what is left ─────────────────────

  async function released() {
    const room = stage.room;
    const front = room.doors.front;
    await stage.move({ pos: [-0.5, 1.58, -5.35], yaw: 0, pitch: -0.1 }, 2.6, { steps: 5 });
    audio.latch({ far: 0 });
    await stage.wait(0.7);
    audio.latch({ far: 0 });
    await hud.say(['The handle does not turn.', 'It only turns for the occupant.']);
    hud.hush();
    audio.step({ far: 0, bare: true });
    await stage.black(0.05);
    await stage.wait(1.6);

    // The cupboard under the stairs. You have been in here for some time.
    const eye = [1.32, 1.12, -3.15];
    const at = aim(eye, [-0.5, 1.15, -6.1]);
    Object.assign(cam, { pos: eye, yaw: at.yaw, pitch: at.pitch, roll: 0 });
    const c = Math.cos(at.yaw);
    const s = Math.sin(at.yaw);
    const d = 0.34;
    room.slats.matrix = new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, eye[0] + s * d, eye[1] - 0.03, eye[2] - c * d, 1]);
    room.slats.hidden = false;
    torch.want = 0;
    torch.power = 0;
    stage.eyes = 3.6;
    stage.look = 0.16;
    other.copy = false;
    other.owner = it;
    other.want = 4.5;
    it.face = 1;
    it.pos = [-0.4, 0, -1.7];
    it.visible = true;
    other.aim = [-0.5, 1, -5.8];
    await stage.fade(0, 1.6);
    await stage.walk(it, [-0.5, 0, -5.05], { pace: 0.72 });
    it.yaw = Math.PI;
    await say('It knows the way. You showed it.');
    other.want = 0;
    await dawn(room, 2);
    await stage.wait(0.7);
    // It remembers you.
    await stage.tween(1.4, (t) => { it.headYaw = -t * 1.1; });
    await stage.wait(0.5);
    it.headYaw = 0;
    stage.face(it, eye);
    it.pose = 'wave';
    await say(g.house.name ? `“Goodnight, ${g.house.name},” it says. It says it so well.` : '“Goodnight,” it says. It says it so well.');
    it.pose = 'stand';
    await stage.walk(it, [-0.5, 0, -7.3], { pace: 0.6 });
    it.visible = false;
    audio.creak({ far: 0.3, len: 1.2 });
    await stage.tween(1.3, (t) => { front.set(1 - t); room.dawnLight.power = lerp(4.6, 0.02, t); });
    audio.slam({ far: 0.35 });
    stage.eyes = 0.6;
    await stage.wait(1.4);
    await stage.fade(1, 1.2);
    await stage.wait(1.2);
    await itPlays();
  }

  /** The title screen again. Someone else is moving the pointer, the way you do. */
  async function itPlays() {
    const track = stage.pointer.track.filter((_, i) => i % 3 === 0).slice(-150);
    const cursor = document.getElementById('cursor');
    document.body.classList.add('possessed');
    hud.show(false);
    g.showTitle({ possessed: true });
    await stage.fade(0, 1.4);
    const go = document.getElementById('go').getBoundingClientRect();
    const target = [go.left + go.width * 0.55, go.top + go.height * 0.6];
    const w = window.innerWidth;
    const h = window.innerHeight;
    cursor.hidden = false;
    const put = (x, y) => { cursor.style.transform = `translate(${x}px, ${y}px)`; stage.point(x / w, y / h); };
    let end = [w * 0.6, h * 0.4];
    if (track.length > 10) {
      await stage.tween(4.6, (t) => {
        const p = track[Math.min(track.length - 1, Math.floor(t * track.length))];
        end = [p[1] * w, p[2] * h];
        put(...end);
      }, (x) => x);
    }
    await stage.tween(1.5, (t) => put(lerp(end[0], target[0], t), lerp(end[1], target[1], t)));
    document.getElementById('go').classList.add('hover');
    await stage.wait(1.1);
    audio.click({ far: 0 });
    document.getElementById('go').classList.remove('hover');
    cursor.hidden = true;
    film.fade = 1;
    g.hideTitle();
    document.body.classList.remove('possessed');
    await stage.wait(1);
    await say(['It has come back in to play.', 'You will be one of the doors.']);
  }

  // ── Two lights: nobody can say which of you is which ─────────────────────

  async function lights() {
    const room = stage.room;
    await stage.move({ pos: [-0.5, 1.58, -4.7], yaw: 0, pitch: -0.02 }, 2.4, { steps: 5 });
    it.visible = false;
    other.want = 0;
    room.beyond.hidden = false;
    room.dawnLight.power = 0.02;
    it.pos = [-0.5, 0, -12.6];
    it.yaw = 0;
    it.pose = 'stand';
    it.face = 1;
    it.visible = true;
    audio.latch({ far: 0 });
    audio.creak({ far: 0, len: 1.6 });
    await stage.tween(1.7, (t) => room.front.set(t));
    other.owner = it;
    other.copy = true;
    stage.lag = 0.35;
    other.want = 5;
    audio.click({ far: 0.6 });
    await say('There is no street. There is a corridor, and at the end of it someone has just opened a door.');
    await stage.wait(1);
    await say('They have a torch.');
    await stage.wait(2.4);
    // Then its light moves, and yours goes after it.
    other.copy = false;
    const path = [[-1.4, 1.3, -8.8], [0.4, 2.2, -9], [-0.5, 0.1, -8.6], [-0.5, 1.5, -9.6]];
    torch.held = [-0.5, 1.4, -10];
    await say('Now keep still.', { keep: true });
    for (const p of path) {
      other.aim = p;
      await stage.wait(0.55);
      const from = torch.held;
      stage.tween(0.5, (t) => { torch.held = from.map((v, i) => lerp(v, p[i], t)); });
      await stage.wait(0.75);
    }
    await say('That was not it copying you.');
    other.aim = [...cam.pos];
    torch.held = null;
    audio.setHeart(0.6);
    await Promise.all([stage.walk(it, [-0.5, 0, -7.6], { pace: 0.42, stride: 0.7 }), say('It says: “Which one are you?”', { keep: true })]);
    await stage.wait(0.6);
    await say('You both say your name.', { keep: true });
    await stage.wait(0.5);
    audio.setHeart(0);
    audio.whisper(g.house.name || 'me', { pan: 0.4, gain: 0.35 });
    audio.whisper(g.house.name || 'me', { pan: -0.4, gain: 0.35, pitch: 0.96 });
    await stage.wait(1.2);
    audio.slam({ far: 0 });
    film.fade = 1;
    hud.hush();
    await stage.wait(1.4);
    await say('One of you closed the door.');
  }

  // ── Remainder: it does not want you ──────────────────────────────────────

  async function remainder() {
    let sec = 2.4;
    for (let i = 0; i < 3; i += 1) {
      const room = stage.room;
      if (i === 0) {
        it.visible = true;
        room.beyond.hidden = false;
      } else {
        room.beyond.hidden = false;
        it.pos = [...room.landing.pos];
        it.yaw = room.landing.yaw;
        it.visible = true;
        it.face = 0;
        // Each time it has turned a little further away.
        it.headYaw = -0.9 * i;
        other.owner = it;
        other.want = 1.4;
        other.aim = [2, 1, -5];
      }
      room.dawnLight.power = 0.4 / (i + 1);
      const front = stage.move({ pos: [-0.5, 1.58, -5.3], yaw: 0, pitch: -0.03 }, sec, { steps: 5 });
      if (i === 1) hud.say('The front door leads to the front hall.', { keep: true });
      if (i === 2) hud.say('The front door leads to the front hall.', { keep: true });
      await front;
      audio.latch({ far: 0 });
      audio.creak({ far: 0, len: 0.6 });
      await stage.tween(sec * 0.4, (t) => room.front.set(t));
      await stage.move({ pos: [-0.5, 1.58, -6.9] }, sec * 0.35, { steps: 2 });
      await stage.black(0.12);
      hud.hush();
      if (i < 2) {
        stage.setRoom(kit.foyer({ seed: seed() }));
        stage.fade(0, 0.4);
      }
      sec *= 0.62;
    }
    it.headYaw = 0;
    stage.setRoom(kit.corridor({ seed: seed(), length: 12 }));
    it.pos = [0, 0, -2];
    it.yaw = Math.PI;
    it.face = 0;
    it.visible = true;
    torch.want = 3;
    await stage.wait(0.8);
    await stage.fade(0, 1.4);
    await say(['It looked at you all night.', 'You gave it nothing it could wear.']);
    await stage.wait(0.5);
    // It does not turn round.
    await stage.walk(it, [0, 0, -9], { pace: 0.6 });
    await say('It is not letting you go. It is only losing interest.');
    torch.want = 0;
    audio.click({ far: 0 });
    await stage.wait(1.4);
    await say('That is worse. Things it has lost interest in stay here.');
    film.fade = 1;
  }

  // ── My turn: you do the guessing ─────────────────────────────────────────

  async function understudy() {
    const foyer = stage.room;
    await stage.move({ pos: [0.4, 1.58, -2.2], ...aim([0.4, 1.58, -2.2], [-0.5, 1.2, -6]) }, 1.6, { steps: 3 });
    other.copy = false;
    it.pos = [-0.4, 0, -3];
    it.pose = 'stand';
    it.yaw = Math.PI;
    it.visible = true;
    other.aim = [-0.5, 1, -6];
    await stage.walk(it, [-0.5, 0, -5.1], { pace: 0.7 });
    it.yaw = Math.PI;
    await dawn(foyer, 1.8);
    await say('It did not expect that. It stands there for a moment, with the door open.');
    await stage.walk(it, [-0.5, 0, -7.2], { pace: 0.6 });
    it.visible = false;
    await stage.tween(1.2, (t) => { foyer.front.set(1 - t); foyer.dawnLight.power = lerp(4.6, 0.02, t); });
    audio.slam({ far: 0.2 });
    await stage.fade(1, 0.8);
    await say(['Somebody has to do the guessing.', 'Tomorrow night, a stranger comes in out of the rain.', 'You cannot see them. You cannot hear them.', 'But you know what people are like.']);

    const { rng } = g.night;
    const roomId = rng.pick(Object.keys(ROOMS));
    const options = huntOptions(g.house, { ...g.night, law: 'plain' }, { kinds: ROOMS[roomId].kinds, room: roomId, look: rng.int(0, 1e6) });
    // They hide where you would.
    const truth = read(g.house.mind, { domain: 'hide', options }).order[0];
    const room = kit.hideRoom({ room: roomId, options, seed: seed() });
    await scenes.enter(room, { sec: 1.6 });
    audio.setDread(0.3);
    let left = options.map((o) => ({ ...o, at: room.spots[o.id].anchor, label: `Look ${o.where.replace(', in plain sight', '')}` }));
    let tries = 0;
    let found = false;
    hud.voice = false;
    while (!found) {
      hud.say(tries ? 'Not there. Think. Where would you be?' : 'They are in this room, holding their breath. Where?', { who: 'it', keep: true });
      stage.marks = left.map((o) => ({ id: o.id, at: o.at }));
      hud.offer(left);
      hud.unlock();
      const pick = await hud.pick();
      hud.clearChoices();
      hud.hush();
      tries += 1;
      const spot = room.spots[pick];
      await stage.move({ pos: [spot.search[0], 1.62, spot.search[2]], ...aim([spot.search[0], 1.62, spot.search[2]], spot.cam) }, 2, { steps: 4 });
      found = pick === truth;
      if (found) {
        // The one in there is looking at you the way you have been looking at it.
        it.pose = spot.low ? 'peer' : 'stand';
        const lowY = pick === 'bed' ? -0.24 : -0.05;
        it.pos = spot.low ? [lerp(spot.cam[0], spot.search[0], 0.35), lowY, lerp(spot.cam[2], spot.search[2], 0.35)] : [spot.cam[0], 0, spot.cam[2]];
        it.face = 1;
        stage.face(it, cam.pos);
        it.visible = true;
        audio.setHeart(0.7);
      }
      if (spot.low) await stage.move({ pos: [cam.pos[0], 0.72, cam.pos[2]], ...aim([cam.pos[0], 0.72, cam.pos[2]], [spot.cam[0], 0.4, spot.cam[2]]) }, 0.9);
      if (spot.set) { audio.creak({ far: 0, len: 1 }); await stage.tween(1, (t) => spot.set(t)); }
      if (!found) {
        audio.breath({ far: 0.3, pan: 0.6 });
        await stage.wait(1.1);
        if (spot.set) await stage.tween(0.4, (t) => spot.set(1 - t));
        await stage.move({ pos: [...room.start.pos], yaw: room.start.yaw, pitch: room.start.pitch }, 1.6, { steps: 3 });
        left = left.filter((o) => o.id !== pick);
      }
    }
    torch.held = it.eyes();
    await stage.lookAt(it.eyes(), 0.6);
    await stage.wait(1.6);
    audio.setHeart(0);
    await say(tries === 1 ? ['There you are.', 'First time. You did not even have to think.'] : ['There you are.', 'It is always the place you would have chosen. You will learn.']);
    await say('They are so frightened. You try to look the way they do, so that they will not be.', { keep: true });
    const face = [...cam.pos];
    const eyes = it.eyes();
    await stage.move({ pos: face.map((v, i) => lerp(v, eyes[i], 0.5)) }, 3.4);
    await stage.black(0.3);
    torch.held = null;
    hud.hush();
    await stage.wait(0.8);
  }

  // ── Home: the best that can be hoped for ─────────────────────────────────

  async function home() {
    const room = stage.room;
    await stage.move({ pos: [-0.5, 1.58, -5.2], yaw: 0, pitch: -0.03 }, 2.4, { steps: 5 });
    it.visible = false;
    other.want = 0;
    await dawn(room, 2.2);
    await stage.wait(0.8);
    await Promise.all([stage.move({ pos: [-0.5, 1.58, -8.2] }, 2.6, { steps: 5 }), stage.tween(2.6, (t) => { film.veil = [t, t * 0.95, t * 0.87]; film.fade = t; })]);
    audio.setDread(0);
    await stage.wait(1);
    await stage.tween(3, (t) => { film.veil = [1 - t, (1 - t) * 0.95, (1 - t) * 0.87]; });
    film.veil = [0, 0, 0];
    const f = g.house.answers.fear;
    const place = {
      bed: ['You do not look under the bed.', 'It thought that you would not.'],
      wardrobe: ['The wardrobe is shut. You are almost sure that you left it open.', 'You do not check. It thought that you would not.'],
      door: ['You leave the bedroom door open, all the way, flat against the wall.', 'It does not go flat against the wall.'],
      window: ['You draw the curtains without looking at the glass.', 'It thought that you would.'],
      none: ['You check everywhere, once. There is nothing. There was never anything.', 'It let you check.'],
    }[f] ?? ['You check everywhere, once.', 'It let you check.'];
    await hud.say([
      'It is raining a little. Nobody follows you.',
      'Your key works. The rooms are the way that you left them.',
      'You lock the door behind you. You lock it again.',
      'You get into bed, on the side you always sleep on.',
      ...place,
    ], { hold: 0.6 });
    await stage.wait(1.6);
    audio.breath({ far: 0, pan: -0.5, gain: 0.22 });
    await say('It did not follow you home. It guessed that you would come here.', { hold: 1.4 });
  }

  // ── The file ─────────────────────────────────────────────────────────────

  async function file() {
    const { house, night } = g;
    const score = getScore(night);
    const ending = ENDINGS[night.ending];
    const genuine = await verifyLog(night);
    const habits = getHabits(house.mind, { limit: 5 });
    const pct = (v) => `${Math.round(v * 100)}%`;
    const bar = (label, rate, text) => el('div', { class: 'bar' }, el('span', { text: label }), el('i', { 'aria-hidden': 'true' }, el('b', { style: `width:${pct(rate)}` })), el('em', { text }));
    const parts = { reflection: 'your reflection', voice: 'your voice', hands: 'your hands', name: 'your name' };
    const kept = night.taken.map((t) => parts[t]);
    const sentence = kept.length ? cap(kept.length > 1 ? `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]}` : kept[0]) : 'Nothing';
    const asked = { cross: 'which door', hide: 'where you would hide', stay: 'whether you would stay or run', word: 'which word', ring: 'whether you would answer', turn: 'when you would turn round', talk: 'what you would tell it', stairs: 'which stair', point: 'what you would point at', final: 'who would open the door', corner: 'which corner' };
    const secs = (ms) => (ms < 950 ? `${Math.max(0.1, ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);

    await new Promise((done) => {
      let armed = false;
      const node = el('article', { class: 'paper typed file' },
        el('header', {},
          el('h2', { text: `Occupant: ${house.name || 'name withheld'}` }),
          el('p', { text: `Night ${night.n}. Likeness ${Math.round(night.likeness)}%.` })),
        el('div', { class: `stamp ${night.ending}`, text: ending.stamp }),
        el('p', { class: 'outcome', text: ending.line }),
        el('section', {},
          el('h3', { text: 'How well it knew you tonight' }),
          bar('It guessed', score.rate, `${score.right} of ${score.total}`),
          bar('Chance would', score.chanceRate, `${score.expected} of ${score.total}`)),
        habits.length ? el('section', {},
          el('h3', { text: 'What it has learned' }),
          el('ul', {}, ...habits.map((h) => el('li', {}, `This occupant ${h.s}. `, el('small', { text: `${h.times} times out of ${h.offered}` }))))) : null,
        el('section', {},
          el('h3', { text: 'What it is keeping' }),
          el('p', { text: `${sentence}.` })),
        el('details', {},
          el('summary', { text: `It wrote down all ${score.total} guesses before you chose. ${genuine ? 'Every seal checked, none broken.' : 'Some seals did not match.'}` }),
          el('ol', {}, ...night.log.map((e) => el('li', { class: e.caught ? 'right' : 'wrong' },
            el('span', { text: `${cap(asked[e.domain] ?? 'your answer on the form')}: it said ${e.guessText.toLowerCase()}${e.caught ? '. Right.' : `. You: ${String(e.choiceText).toLowerCase()}.`}` }),
            el('code', { text: `${e.hash.slice(0, 16)}… ${secs(e.leadMs)} early` }))))),
        el('section', { class: 'ways' },
          el('h3', { text: `Ways this has ended for you: ${house.endings.length} of ${Object.keys(ENDINGS).length}` }),
          el('p', {}, ...Object.entries(ENDINGS).map(([id, e]) => el('span', { class: house.endings.includes(id) ? 'had' : '', text: house.endings.includes(id) ? e.title : 'not yet' })))),
        el('footer', {},
          el('button', { type: 'button', class: 'plain', 'data-focus': true, text: 'Turn off the light', onclick: () => { hud.closeSheet(); done(); } }),
          el('button', { type: 'button', class: 'minor', text: 'Burn this file', onclick: (e) => {
            if (!armed) { armed = true; e.target.textContent = 'Burn it. It will forget all of your nights.'; return; }
            g.burn();
            e.target.textContent = 'Burned. It does not know you.';
            e.target.disabled = true;
            audio.release();
          } })));
      hud.sheet(node, 'reading');
    });
  }

  // ── The glass ────────────────────────────────────────────────────────────

  /**
   * The screen goes black, and stays black. The words sit low so that the rest
   * of the glass can do what black glass does.
   */
  async function glass() {
    const pane = document.getElementById('glass');
    const { rng } = g.night;
    stage.setRoom(kit.cell({ seed: 1 }));
    film.fade = 1;
    torch.want = 0;
    hud.clear();
    hud.show(false);
    audio.click({ far: 0 });
    audio.silence();
    pane.hidden = false;
    pane.replaceChildren();
    document.body.classList.add('glass');
    const n = g.night.n;
    const tokens = { time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) };
    const line = async (text, hold = 0) => {
      const p = el('p', { text: text.replace(/\{time\}/g, tokens.time) });
      pane.replaceChildren(p);
      await stage.wait(0.05);
      p.classList.add('on');
      await stage.wait(2.3 + text.length * 0.052 + hold);
      p.classList.remove('on');
      await stage.wait(1.5);
      p.remove();
    };
    const at = (list) => list[(n - 1) % list.length];
    await stage.wait(3.4);
    for (const t of at(GLASS.first)) await line(t);
    await stage.wait(1.6);
    for (const t of rng.pick(GLASS.here)) await line(t);
    for (const t of FEARS[g.house.answers.fear]?.glass ?? FEARS.none.glass) await line(t);
    await stage.wait(4);
    for (const t of rng.pick(GLASS.face)) await line(t, 0.8);
    // Nothing at all, for long enough to look.
    await stage.wait(5.5);
    audio.creak({ far: 0.12, pan: -0.55, gain: 0.1, len: 1.1 });
    await stage.wait(3.2);
    for (const t of rng.pick(GLASS.last)) await line(t, 1);
    audio.breath({ far: 0, pan: 0.5, gain: 0.16 });
    await stage.wait(4.5);
    document.title = 'one of us leaves';
    for (const t of GLASS.coda) await line(t, 1);
    await stage.wait(1.5);
    pane.hidden = true;
    document.body.classList.remove('glass');
  }

  const play = { released, lights, remainder, understudy, home };
  return { play: (id) => play[id](), file, glass };
}
