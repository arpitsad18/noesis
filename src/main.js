/** Opens the house, runs the night, listens to the player's hands. */

import { createAudio } from './sound.js';
import { createEndings } from './endings.js';
import { chooseEnding, clockFor, createHouse, endNight, openParting, planNight, serializeHouse, speak } from './engine/night.js';
import { ENDINGS } from './engine/story.js';
import { createScenes } from './scenes.js';
import { createStage } from './stage.js';
import { burnHouse, loadHouse, saveHouse } from './memory.js';
import { createHud, el } from './ui/hud.js';
import { createFigureFactory, faceFor } from './world/figure.js';
import { createBlindRenderer, createRenderer } from './world/renderer.js';
import { createKit } from './world/rooms.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const number = (key) => (query.has(key) && Number.isFinite(Number(query.get(key))) ? Number(query.get(key)) : undefined);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TITLE = 'NOESIS — It only guesses';

const calm = () => reduced.matches;
const audio = createAudio();
const hud = createHud({ audio, calm });
const renderer = createRenderer($('world')) ?? createBlindRenderer();
const figures = createFigureFactory(renderer);
const stage = createStage({
  renderer, figures, audio, hud,
  options: { calm, speed: number('speed'), scale: number('scale'), adapt: !query.has('scale') },
});
hud.stage = stage;
if (!renderer.gl) document.body.classList.add('blind');

const g = {
  stage, hud, audio, calm,
  kit: createKit(renderer),
  house: createHouse(loadHouse()),
  night: null,
  save: () => saveHouse(serializeHouse(g.house)),
  burn() {
    burnHouse();
    g.house = createHouse();
    g.burned = true;
  },
  syncLikeness(l) {
    hud.setLikeness(l.after, g.night.taken, g.house.name);
    stage.hands = g.night.taken.includes('hands');
    if (Math.abs(l.after - l.before) > 0.5 && l.before > 0) hud.pulse(l.after > l.before);
  },
  showTitle, hideTitle,
};
const scenes = createScenes(g);
const endings = createEndings(g, scenes);
let playing = false;
let soft = calm();

// ── The front page ─────────────────────────────────────────────────────────

function showTitle({ possessed = false } = {}) {
  const nights = g.house.nights.length;
  const room = g.kit.corridor({ seed: 40 + nights, length: 12, far: { ajar: 0.5, lit: false } });
  stage.setRoom(room);
  // Keep the end of the corridor clear of the words.
  const wide = window.innerWidth > window.innerHeight;
  stage.cam.yaw = wide ? -0.3 : 0;
  stage.cam.pitch = wide ? -0.04 : -0.34;
  stage.look = 0.7;
  stage.torch.want = 3.2;
  const it = stage.people[0];
  // On the first visit the corridor is empty. After that it is not.
  if (nights && !possessed) {
    it.pose = 'stand';
    it.face = faceFor(g.house.nights[nights - 1].likeness);
    it.pos = [nights % 2 ? 0.45 : -0.45, 0, Math.min(-3.4, -10.2 + nights * 0.9)];
    it.yaw = 0;
    it.visible = true;
  }
  const record = $('record');
  record.replaceChildren();
  if (nights) {
    record.append(
      el('p', { text: `You have spent ${nights === 1 ? 'one night' : `${nights} nights`} here${g.house.name ? `, ${g.house.name}` : ''}.` }),
      el('p', { class: 'ends' }, ...Object.entries(ENDINGS).map(([id, e]) => el('span', { class: g.house.endings.includes(id) ? 'had' : '', text: g.house.endings.includes(id) ? e.title : 'not yet' }))),
      el('button', { type: 'button', id: 'burn', class: 'minor', text: 'Burn the file', onclick: burnFromTitle }),
    );
  }
  $('go').textContent = nights ? 'Go back in' : 'Go in';
  $('gentle').checked = soft;
  $('title').hidden = false;
  $('title').inert = possessed;
  document.body.dataset.screen = 'title';
}

function hideTitle() {
  $('title').hidden = true;
  $('title').inert = false;
  document.body.dataset.screen = 'night';
}

function burnFromTitle(e) {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Burn it. It will forget all of your nights.'; return; }
  g.burn();
  stage.fade(1, 0.3).then(() => { showTitle(); stage.fade(0, 1); });
}

async function toTitle() {
  playing = false;
  stage.reset();
  hud.clear();
  hud.show(false);
  hud.voice = false;
  audio.silence();
  audio.setHeart(0);
  audio.setRing(false);
  audio.setDread(0.1);
  document.body.classList.remove('glass', 'possessed');
  $('glass').hidden = true;
  $('cursor').hidden = true;
  document.title = TITLE;
  stage.film.fade = 1;
  stage.film.veil = [0, 0, 0];
  showTitle();
  stage.fade(0, 1.8);
}

// ── A night ────────────────────────────────────────────────────────────────

async function play({ sound }) {
  if (playing) return;
  playing = true;
  g.burned = false;
  audio.setSoft(soft);
  if (sound) audio.start();
  audio.latch({ far: 0.2 });
  stage.fade(1, 0.8);
  await stage.wait(0.9);
  hideTitle();

  const { house } = g;
  const night = planNight(house, { seed: number('seed') });
  g.night = night;
  scenes.resetCounts();
  stage.hands = false;
  hud.jumpLikeness(night.likeness);
  hud.setLikeness(night.likeness, night.taken, house.name);
  hud.setClock(clockFor(night));
  hud.show(night.n > 1);

  const only = query.get('beat')?.split(',');
  const letter = await openParting(house);
  let result = null;
  for (const [i, beat] of night.beats.entries()) {
    if (only && !only.includes(beat.type)) continue;
    night.at = i;
    hud.setClock(clockFor(night));
    if (beat.type === 'arrive' && letter?.genuine) await envelope(letter);
    result = await scenes[beat.type](beat);
  }

  if (only && !only.includes('final')) { toTitle(); return; }
  const ending = query.get('ending') in ENDINGS ? query.get('ending') : chooseEnding(night, result?.choice ?? 'open', result?.caught ?? false);
  hud.unseal();
  if (result) hud.opened(result);
  await stage.wait(1.6);
  hud.unseal();
  document.body.classList.add('ending');
  await endings.play(ending);
  document.body.classList.remove('ending');
  hud.clear();
  await stage.black(0.3);
  await endNight(house, night, ending);
  g.save();
  hud.show(false);
  audio.setDread(0.12);
  await endings.file();
  await endings.glass();
  toTitle();
}

/** What it sealed when you left last time, opened now. */
async function envelope(letter) {
  await hud.read({
    form: 'hand', head: 'For when you come back',
    body: [`${letter.text}.`],
  }, { button: letter.right ? 'It was right' : 'It was wrong', intro: 'On the mat, sealed, dated the last time you left.' });
}

// ── Hands ──────────────────────────────────────────────────────────────────

const pause = $('pause');
const setSoft = (v) => {
  soft = v;
  audio.setSoft(v);
  $('gentle').checked = v;
  $('softer').textContent = `Fewer sudden noises: ${v ? 'on' : 'off'}`;
};

function openPause() {
  if (!playing || pause.open || document.body.classList.contains('possessed')) return;
  stage.pause(true);
  audio.stop();
  $('sound').textContent = `Sound: ${wantsSound ? 'on' : 'off'}`;
  pause.showModal();
}
function closePause() {
  stage.pause(false);
  if (wantsSound) audio.start();
}

let wantsSound = false;
$('go').addEventListener('click', () => { wantsSound = true; play({ sound: true }); });
$('go-silent').addEventListener('click', () => { wantsSound = false; play({ sound: false }); });
$('gentle').addEventListener('change', (e) => setSoft(e.target.checked));
$('menu').addEventListener('click', openPause);
$('resume').addEventListener('click', () => pause.close());
$('sound').addEventListener('click', () => { wantsSound = !wantsSound; $('sound').textContent = `Sound: ${wantsSound ? 'on' : 'off'}`; });
$('softer').addEventListener('click', () => setSoft(!soft));
$('quit').addEventListener('click', () => {
  // What it learned tonight goes with the night: reload what was last written down.
  g.house = createHouse(loadHouse());
  pause.close();
  toTitle();
});
pause.addEventListener('close', closePause);

const move = (e) => {
  if (document.body.classList.contains('possessed')) return;
  stage.point(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
};
window.addEventListener('pointermove', move, { passive: true });
window.addEventListener('pointerdown', (e) => {
  move(e);
  if (!e.target.closest('button, input, label, dialog, #sheet')) hurry();
}, { passive: true });

function hurry() {
  hud.hurry = true;
  stage.skip();
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { if (!pause.open) { e.preventDefault(); openPause(); } return; }
  if (!playing || pause.open || !$('sheet').hidden) return;
  if (/^[1-9]$/.test(e.key)) { hud.press(Number(e.key) - 1); return; }
  const side = { ArrowLeft: 'L', a: 'L', A: 'L', ArrowRight: 'R', d: 'R', D: 'R' }[e.key];
  if (side && $('choices').classList.contains('corners')) { e.preventDefault(); hud.choose(side); return; }
  // Without a pointer, the arrows carry the torch.
  const nudge = { ArrowLeft: [-0.06, 0], ArrowRight: [0.06, 0], ArrowUp: [0, -0.07], ArrowDown: [0, 0.07] }[e.key];
  if (nudge) { e.preventDefault(); stage.point(stage.pointer.x + nudge[0], stage.pointer.y + nudge[1]); return; }
  if ((e.key === ' ' || e.key === 'Enter') && !e.target.closest?.('button, input, summary')) { e.preventDefault(); hurry(); }
});

let leftAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    leftAt = performance.now();
    if (playing) { stage.pause(true); document.title = 'It moved'; if (wantsSound) audio.stop(); }
    return;
  }
  if (!playing) return;
  document.title = TITLE;
  if (pause.open) return;
  stage.pause(false);
  if (wantsSound) audio.start();
  const seconds = Math.round((performance.now() - leftAt) / 1000);
  if (seconds >= 5 && g.night && hud.silent() && $('sheet').hidden && $('glass').hidden) {
    hud.say(speak(g.house, g.night, 'away').map((t) => t.replace('{seconds}', seconds)));
  }
});

// Only for development: ?speed= ?seed= ?beat=hunt,final ?ending=home ?scale=
if (query.has('debug')) window.noesis = g;

stage.run();
toTitle();
