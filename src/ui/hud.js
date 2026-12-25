/** Everything drawn in HTML over the house: speech, choices, the clock, the portrait, paper. */

const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** Once it has your voice, your choices are described to you. */
export function inTheirWords(label) {
  if (/^[“"]/.test(label)) return label;
  const text = label.replace(/\byour\b/g, 'their').replace(/\byou\b/g, 'they').replace(/^Tell it: /, 'Tell it they are ');
  return `They ${text[0].toLowerCase()}${text.slice(1)}`;
}

export function createHud({ audio, calm }) {
  const dom = {
    hud: $('hud'), clock: $('clock'), name: $('likeness-name'), value: $('likeness-value'), likeness: $('likeness'),
    marks: $('marks'), seal: $('seal'), timer: $('timer'), bar: $('timer').firstElementChild,
    speech: $('speech'), choices: $('choices'), sheet: $('sheet'), hint: $('hint'), portrait: $('portrait').getContext('2d'),
  };
  let shown = 0;
  let want = 0;
  let taken = [];
  let lastPortrait = 0;
  let buttons = [];
  let choose = null;
  let saying = 0;
  const hud = { stage: null, voice: false };

  // ── Speech ───────────────────────────────────────────────────────────────

  /** Types lines one at a time. Any click hurries them along. A newer line silences an older one. */
  hud.say = async (lines, { who = 'staff', hold = 0, keep = false, murmur = true } = {}) => {
    const { stage } = hud;
    const turn = (saying += 1);
    for (const text of [lines].flat()) {
      if (turn !== saying) return;
      const speaker = who === 'staff' && hud.voice ? 'it' : who;
      const p = el('p', { class: `line ${speaker}`, 'aria-label': text });
      const body = el('span', { 'aria-hidden': 'true' });
      p.append(body);
      dom.speech.replaceChildren(p);
      if (murmur && speaker !== 'staff') audio.whisper(text, { pan: speaker === 'wall' ? -0.8 : 0, gain: 0.2, far: speaker === 'wall' ? 0.3 : 0.02 });
      if (calm()) body.textContent = text;
      else {
        let hurried = false;
        for (let i = 1; i <= text.length && !hurried && turn === saying; i += 1) {
          body.textContent = text.slice(0, i);
          await stage.wait('.,?'.includes(text[i - 1]) ? 0.16 : 0.027, { skip: true });
          if (hud.hurry) { hurried = true; hud.hurry = false; }
        }
        body.textContent = text;
      }
      await stage.wait(0.65 + text.length * 0.027 + hold, { skip: true });
      hud.hurry = false;
    }
    if (!keep && turn === saying) hud.hush();
  };
  hud.hush = () => { saying += 1; dom.speech.replaceChildren(); };
  hud.silent = () => !dom.speech.childElementCount;

  // ── Choices ──────────────────────────────────────────────────────────────

  /**
   * Shows options. Those with a place in the room are pinned to it; the rest are listed.
   * They stay disabled until unlock().
   */
  hud.offer = (options, { listed = false } = {}) => {
    hud.clearChoices();
    dom.choices.classList.toggle('pinned', options.some((o) => o.at) && !listed);
    const make = (o, i, pinned) => el('button', {
      type: 'button', class: pinned ? 'mark' : 'choice', disabled: true, 'data-id': o.id,
      onclick: () => choose?.(o.id),
    }, pinned ? el('i') : null, el('span', { class: 'label' }, hud.voice ? inTheirWords(o.label) : o.label, o.note ? el('small', { text: o.note }) : null), el('kbd', { text: String(i + 1) }));
    options.forEach((o, i) => {
      const inList = make(o, i, false);
      dom.choices.append(inList);
      const pair = { id: o.id, list: inList, pin: null };
      if (o.at && !listed) {
        pair.pin = make(o, i, true);
        pair.pin.tabIndex = -1;
        pair.pin.style.visibility = 'hidden';
        dom.marks.append(pair.pin);
      }
      buttons.push(pair);
    });
    // Anything it says is written above the list, however tall the list is.
    const pinnedOnly = dom.choices.classList.contains('pinned') && window.innerWidth > 760;
    document.body.style.setProperty('--list', `${pinnedOnly ? 0 : dom.choices.offsetHeight}px`);
  };
  hud.unlock = () => {
    for (const b of buttons) for (const n of [b.list, b.pin]) if (n) n.disabled = false;
    dom.choices.classList.add('open');
    dom.marks.classList.add('open');
  };
  hud.pick = () => new Promise((done) => {
    choose = (id) => { choose = null; audio.click({ far: 0.05 }); done(id); };
  });
  hud.press = (index) => { const b = buttons[index]; if (b && choose && !b.list.disabled) choose(b.id); };
  hud.choose = (id) => { if (choose && buttons.some((b) => b.id === id && !b.list.disabled)) choose(id); };
  hud.dark = (v) => { document.body.classList.toggle('unlit', v); };
  hud.clearChoices = () => {
    buttons = [];
    choose = null;
    dom.choices.replaceChildren();
    dom.marks.replaceChildren();
    dom.choices.classList.remove('open', 'pinned', 'corners');
    dom.marks.classList.remove('open');
    document.body.style.removeProperty('--list');
    hud.dark(false);
  };
  hud.focusedChoice = () => {
    const a = document.activeElement;
    return a?.matches?.('.choice:focus-visible') ? a.dataset.id : null;
  };
  hud.place = (marks, project) => {
    const placed = [];
    // Labels stop short of the line where it is speaking.
    const floor = Math.min(window.innerHeight * 0.72, window.innerHeight * 0.85 - 128);
    const portrait = dom.likeness.getBoundingClientRect();
    for (const b of buttons) {
      if (!b.pin) continue;
      const m = marks.find((x) => x.id === b.id);
      if (!m) continue;
      const s = project(m.at);
      const x = Math.min(0.93, Math.max(0.07, s.x)) * window.innerWidth;
      let y = Math.min(floor, Math.max(0.18, s.y) * window.innerHeight);
      b.wide ||= b.pin.lastElementChild.previousElementSibling.offsetWidth;
      // At the edges of the screen a label hangs inward from its mark.
      const mid = x + (s.x < 0.07 ? b.wide / 2 : s.x > 0.93 ? -b.wide / 2 : 0);
      if (mid + b.wide / 2 > portrait.left) y = Math.max(y, Math.min(floor, portrait.bottom + 22));
      // Two places in the same direction: one label goes under the other.
      for (const [px, py, pw] of placed) if (Math.abs(px - mid) < (pw + b.wide) / 2 + 14 && Math.abs(py - y) < 64) y = py + 64 > floor + 30 ? py - 64 : py + 64;
      placed.push([mid, y, b.wide]);
      b.pin.style.visibility = '';
      b.pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      b.pin.classList.toggle('edge-l', s.x < 0.07);
      b.pin.classList.toggle('edge-r', s.x > 0.93);
    }
  };

  // ── The seal: proof that it had already decided ──────────────────────────

  hud.deciding = () => { dom.seal.className = 'thinking'; dom.seal.replaceChildren('It is deciding'); };
  hud.decided = (hash) => {
    dom.seal.className = 'sealed';
    dom.seal.replaceChildren('It has decided ', el('code', { text: `${hash.slice(0, 6)}…${hash.slice(-4)}`, title: `SHA-256 ${hash}` }));
  };
  hud.opened = (entry) => {
    const lead = (entry.leadMs / 1000).toFixed(1);
    dom.seal.className = `opened ${entry.caught ? 'right' : 'wrong'}`;
    dom.seal.replaceChildren(
      el('span', { text: `It had guessed: ${entry.guessText}` }),
      el('small', { text: `Written ${lead} seconds before you chose` }),
    );
  };
  hud.unseal = () => { dom.seal.className = ''; dom.seal.replaceChildren(); };

  hud.hint = (text) => { dom.hint.textContent = text ?? ''; dom.hint.classList.toggle('on', Boolean(text)); };

  hud.timer = (fraction) => {
    dom.timer.hidden = fraction === null;
    if (fraction !== null) dom.bar.style.transform = `scaleX(${fraction})`;
  };

  // ── Clock and portrait ───────────────────────────────────────────────────

  hud.show = (v) => { dom.hud.hidden = !v; };
  hud.setClock = (t) => { dom.clock.textContent = t; };
  hud.setLikeness = (value, nowTaken, name) => {
    want = value;
    taken = nowTaken;
    hud.voice = taken.includes('voice');
    dom.name.textContent = taken.includes('name') ? name || 'You' : 'Likeness';
    dom.likeness.classList.toggle('owned', taken.includes('name'));
  };
  hud.jumpLikeness = (value) => { shown = value; want = value; dom.value.textContent = `${Math.round(value)}%`; };
  hud.pulse = (up) => {
    dom.likeness.classList.remove('up', 'down');
    void dom.likeness.offsetWidth;
    dom.likeness.classList.add(up ? 'up' : 'down');
  };

  function drawPortrait(t) {
    const c = dom.portrait;
    const w = 96;
    const h = 120;
    const k = shown / 100;
    c.fillStyle = '#0b0a09';
    c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(48, 46, 6, 48, 60, 74);
    g.addColorStop(0, 'rgba(120,100,74,0.42)');
    g.addColorStop(1, 'rgba(10,8,7,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const turn = taken.includes('reflection') ? Math.sin(t * 0.4) * 5 : 0;
    const jitter = (1 - k) * 13;
    // Built out of slices that have not all arrived yet.
    for (let y = 14; y < h; y += 2) {
      const dy = (y - 48) / 32;
      const head = Math.abs(dy) < 1 ? 23 * Math.sqrt(1 - dy * dy) * (y > 58 ? 0.86 : 1) : 0;
      const neck = y > 70 && y < 92 ? 9 : 0;
      const body = y > 86 ? Math.min(43, 9 + (y - 86) * 3.4) : 0;
      const half = Math.max(head, neck, body);
      if (!half) continue;
      const n = Math.sin(y * 12.9 + Math.floor(t * 9) * 4.1) * jitter * (Math.sin(y * 3.3 + t) > 0.2 - k ? 0.35 : 1);
      if (Math.sin(y * 77.7 + Math.floor(t * 5)) > 0.5 + k * 0.6) continue;
      const tone = 74 + k * 96 - (y > 86 ? 46 : 0);
      c.fillStyle = `rgb(${tone},${tone * 0.93},${tone * 0.82})`;
      c.fillRect(48 - half + n + (y < 80 ? turn * 0.4 : 0), y, half * 2, 1.6);
    }
    if (k > 0.24) {
      const a = Math.min(1, (k - 0.24) * 1.7);
      c.fillStyle = `rgba(16,11,8,${a})`;
      for (const s of [-1, 1]) { c.beginPath(); c.ellipse(48 + s * 8.6 + turn, 46, 4.4, 2.7, 0, 0, 7); c.fill(); }
      if (k > 0.48) { c.fillRect(47 + turn * 1.2, 50, 2, 9); c.fillRect(41 + turn, 65, 14, 1.6 + (k > 0.86 ? 0.8 : 0)); }
      if (k > 0.68) { c.fillStyle = `rgba(226,205,170,${(k - 0.68) * 2.4})`; for (const s of [-1, 1]) c.fillRect(47.4 + s * 8.6 + turn * 1.3, 45, 1.6, 1.6); }
    }
  }

  hud.tick = (t) => {
    if (Math.abs(want - shown) > 0.05) {
      shown += (want - shown) * 0.05;
      dom.value.textContent = `${Math.round(shown)}%`;
    }
    if (!dom.hud.hidden && t - lastPortrait > 0.1) { lastPortrait = t; drawPortrait(t); }
    if (t < lastPortrait) lastPortrait = t;
  };

  // ── Paper ────────────────────────────────────────────────────────────────

  hud.sheet = (node, cls = '') => {
    dom.sheet.className = cls;
    dom.sheet.replaceChildren(node);
    dom.sheet.hidden = false;
    dom.sheet.scrollTop = 0;
    audio.paper();
    node.querySelector('[data-focus]')?.focus({ preventScroll: true });
  };
  hud.closeSheet = () => { dom.sheet.hidden = true; dom.sheet.replaceChildren(); };

  /** A found document. Resolves when it is put down. */
  hud.read = ({ form, head, body }, { button = 'Put it back', intro = null } = {}) => new Promise((done) => {
    const node = el('article', { class: `paper ${form}` },
      intro ? el('p', { class: 'intro', text: intro }) : null,
      el('h2', { text: head }),
      ...body.map((t) => el('p', { text: t })),
      el('button', { type: 'button', class: 'plain', 'data-focus': true, text: button, onclick: () => { hud.closeSheet(); audio.paper(); done(); } }));
    hud.sheet(node, 'reading');
  });

  hud.clear = () => {
    hud.hush();
    hud.clearChoices();
    hud.unseal();
    hud.timer(null);
    hud.hint(null);
    hud.closeSheet();
  };
  return hud;
}
