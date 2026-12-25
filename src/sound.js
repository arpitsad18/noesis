/**
 * Everything you hear is synthesised here. No files.
 * `pan` runs from -1 (left) to 1 (right); `far` from 0 (at your ear) to 1 (other side of the house).
 */

/** How far the things that happen stand out from the house itself. */
const NEAR = 2.3;

export function createAudio() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ctx = null;
  let master;
  let wet;
  let noise;
  let bed;
  let on = false;
  let soft = false;
  let dread = 0;
  let heart = null;
  let ringing = null;

  function start() {
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      const squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -14;
      squash.ratio.value = 5;
      master.connect(squash).connect(ctx.destination);

      const len = ctx.sampleRate * 2;
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;

      // A house-shaped echo.
      const ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
      for (let c = 0; c < 2; c += 1) {
        const x = ir.getChannelData(c);
        let low = 0;
        for (let i = 0; i < x.length; i += 1) {
          const t = i / x.length;
          low += (Math.random() * 2 - 1 - low) * (0.5 - 0.42 * t);
          x[i] = low * (1 - t) ** 3.2;
        }
      }
      const verb = ctx.createConvolver();
      verb.buffer = ir;
      wet = ctx.createGain();
      wet.gain.value = 0.9;
      wet.connect(verb).connect(master);
      makeBed();
    }
    ctx.resume?.();
    on = true;
    master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.4);
    return true;
  }

  function stop() {
    on = false;
    if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  /** The house itself: two slow beating tones, air, and a high thread that tightens with dread. */
  function makeBed() {
    const out = ctx.createGain();
    out.gain.value = 0.36;
    out.connect(master);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 130;
    lp.connect(out);
    const low = [41.2, 41.75, 61.9].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'sine' : 'sawtooth';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 2 ? 0.1 : 0.12;
      o.connect(g).connect(lp);
      o.start();
      return o;
    });
    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    air.playbackRate.value = 0.4;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 320;
    band.Q.value = 0.7;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;
    air.connect(band).connect(airGain).connect(out);
    air.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain).connect(band.frequency);
    lfo.start();
    const thread = ctx.createGain();
    thread.gain.value = 0;
    thread.connect(wet);
    for (const f of [932, 987, 1046.5]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const vib = ctx.createOscillator();
      vib.frequency.value = 3 + Math.random() * 3;
      const vg = ctx.createGain();
      vg.gain.value = 5;
      vib.connect(vg).connect(o.frequency);
      vib.start();
      const g = ctx.createGain();
      g.gain.value = 0.012;
      o.connect(g).connect(thread);
      o.start();
    }
    bed = { lp, thread, low, airGain };
  }

  function setDread(v) {
    dread = Math.max(0, Math.min(1, v));
    if (!ctx) return;
    const t = ctx.currentTime;
    bed.lp.frequency.setTargetAtTime(110 + dread * 260, t, 1.6);
    bed.thread.gain.setTargetAtTime(dread > 0.35 ? (dread - 0.35) * 1.5 : 0, t, 2.2);
    bed.airGain.gain.setTargetAtTime(0.045 + dread * 0.05, t, 1.5);
    bed.low[1].detune.setTargetAtTime(dread * 60, t, 2);
  }

  const live = () => on && ctx && ctx.state !== 'closed';

  function place(gain, { pan = 0, far = 0.2, dry = 1 } = {}) {
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9000 * (1 - far) ** 2 + 350;
    const g = ctx.createGain();
    g.gain.value = NEAR * gain * (1 - far * 0.55);
    lp.connect(p).connect(g);
    const d = ctx.createGain();
    d.gain.value = dry * (1 - far * 0.75);
    g.connect(d).connect(master);
    const w = ctx.createGain();
    w.gain.value = 0.18 + far * 0.6;
    g.connect(w).connect(wet);
    return lp;
  }

  function tone(dest, { f, to = f, type = 'sine', gain = 0.2, a = 0.005, len = 0.3, at = 0, curve = 'exp' }) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency[curve === 'exp' ? 'exponentialRampToValueAtTime' : 'linearRampToValueAtTime'](to, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + len + 0.05);
    return o;
  }

  function hiss(dest, { f = 1000, to = f, q = 1, type = 'bandpass', gain = 0.2, a = 0.004, len = 0.2, at = 0 }) {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.setValueAtTime(f, t);
    if (to !== f) b.frequency.exponentialRampToValueAtTime(to, t + len);
    b.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(b).connect(g).connect(dest);
    s.start(t, Math.random() * 1.5);
    s.stop(t + len + 0.05);
  }

  const guard = (fn) => (...args) => {
    if (!live()) return;
    try { fn(...args); } catch { /* A missed sound is only a silence. */ }
  };

  const step = guard((opts = {}) => {
    const { bare = false, weight = 1 } = opts;
    const d = place(0.55 * weight, opts);
    const j = 0.9 + Math.random() * 0.2;
    tone(d, { f: 88 * j, to: 42, gain: 0.55, len: 0.16 });
    hiss(d, { f: bare ? 420 : 900 * j, q: 0.8, gain: bare ? 0.16 : 0.2, len: bare ? 0.09 : 0.055 });
    if (bare) hiss(d, { f: 2400, q: 1.4, gain: 0.04, a: 0.02, len: 0.1, at: 0.05 });
    if (Math.random() < 0.3) creak({ ...opts, gain: 0.12 });
  });

  const creak = guard((opts = {}) => {
    const d = place((opts.gain ?? 0.28) * 2.8, opts);
    const len = opts.len ?? 0.5 + Math.random() * 0.6;
    const base = 90 + Math.random() * 130;
    const t0 = ctx.currentTime;
    // A hinge is a series of tiny slips.
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const g = ctx.createGain();
    g.gain.value = 0;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 7;
    bp.frequency.value = base * 7;
    let t = t0;
    while (t < t0 + len) {
      const k = (t - t0) / len;
      o.frequency.setValueAtTime(base * (0.7 + k * 0.7 + Math.random() * 0.2), t);
      bp.frequency.setValueAtTime(base * (5 + 4 * Math.sin(k * 3)), t);
      g.gain.setValueAtTime(Math.sin(k * Math.PI) * (0.25 + Math.random() * 0.5), t);
      g.gain.setValueAtTime(0.0, t + 0.012);
      t += 0.018 + Math.random() * 0.03;
    }
    g.gain.setValueAtTime(0, t0 + len);
    o.connect(bp).connect(g).connect(d);
    o.start(t0);
    o.stop(t0 + len + 0.05);
  });

  const latch = guard((opts = {}) => {
    const d = place(0.4, opts);
    hiss(d, { f: 2600, q: 3, gain: 0.3, len: 0.03 });
    tone(d, { f: 320, to: 180, type: 'triangle', gain: 0.25, len: 0.07, at: 0.05 });
    hiss(d, { f: 1700, q: 3, gain: 0.25, len: 0.035, at: 0.06 });
  });

  const slam = guard((opts = {}) => {
    const d = place(soft ? 0.12 : 0.6, { far: 0.1, ...opts });
    tone(d, { f: 95, to: 30, gain: 0.9, len: 0.5 });
    hiss(d, { f: 700, to: 160, q: 0.5, gain: 0.7, len: 0.24 });
    hiss(d, { f: 2300, q: 2, gain: 0.14, len: 0.3, at: 0.05 });
  });

  const knock = guard((n = 3, opts = {}) => {
    const d = place(0.7, opts);
    for (let i = 0; i < n; i += 1) {
      const at = i * 0.42 + Math.random() * 0.03;
      tone(d, { f: 190, to: 110, type: 'triangle', gain: 0.6, len: 0.1, at });
      hiss(d, { f: 1100, q: 2, gain: 0.25, len: 0.03, at });
    }
  });

  /** The sound of it making up its mind. */
  const decide = guard(() => {
    const d = place(0.8, { pan: Math.random() * 1.2 - 0.6, far: 0.3 });
    tone(d, { f: 70, to: 48, gain: 0.7, len: 0.35 });
    hiss(d, { f: 480, q: 4, gain: 0.3, len: 0.08 });
  });

  const heartbeat = guard((gain = 0.5) => {
    const d = place(gain * 0.6, { far: 0.05 });
    tone(d, { f: 62, to: 38, gain: 0.9, len: 0.16 });
    tone(d, { f: 54, to: 34, gain: 0.6, len: 0.2, at: 0.2 });
  });
  function setHeart(rate) {
    clearInterval(heart);
    heart = null;
    if (rate > 0) heart = setInterval(() => heartbeat(0.3 + rate * 0.25), 60000 / (52 + rate * 62));
  }

  const breath = guard((opts = {}) => {
    const d = place((opts.gain ?? 0.34) * 2.2, { far: 0, ...opts });
    hiss(d, { f: 700, to: 1500, q: 1.1, gain: 0.34, a: 0.6, len: 1.15 });
    hiss(d, { f: 1300, to: 420, q: 0.9, gain: 0.42, a: 0.25, len: 1.5, at: 1.35 });
  });

  /** Whispering with roughly the vowels of the words on screen. */
  const VOWELS = { a: [760, 1250], e: [520, 1900], i: [330, 2300], o: [480, 900], u: [340, 820], y: [360, 2100] };
  const whisper = guard((text, opts = {}) => {
    const d = place((opts.gain ?? 0.3) * 1.9, { far: 0, ...opts });
    const pace = opts.pace ?? 0.052;
    let t = 0;
    for (const ch of text.toLowerCase().slice(0, 150)) {
      const v = VOWELS[ch];
      if (v) {
        for (const [i, f] of v.entries()) hiss(d, { f: f * (opts.pitch ?? 1), q: 7, gain: i ? 0.3 : 0.5, a: 0.02, len: pace * 2.4, at: t });
        t += pace * 1.4;
      } else if ('sfzxc'.includes(ch)) { hiss(d, { f: 5600, q: 1.6, gain: 0.12, a: 0.02, len: 0.09, at: t }); t += pace; }
      else if ('tkpdbg'.includes(ch)) { hiss(d, { f: 2600, q: 1, gain: 0.13, len: 0.03, at: t }); t += pace * 0.8; }
      else if (ch === ' ') t += pace * 0.7;
      else if ('.,?—'.includes(ch)) t += pace * 4;
      else t += pace * 0.5;
    }
  });

  /** Low strings, badly tuned, arriving all at once. */
  const sting = guard((level = 1) => {
    const d = place((soft ? 0.16 : 1.15) * level, { far: 0.08 });
    for (const [f, k] of [[55, 1], [58.3, 0.9], [110.6, 0.5], [233, 0.22], [247, 0.22], [698, 0.07], [739, 0.07]]) tone(d, { f, to: f * 0.94, type: 'sawtooth', gain: 0.24 * k, a: soft ? 0.5 : 0.03, len: 2.8 });
    if (!soft) hiss(d, { f: 1800, to: 300, q: 0.4, gain: 0.3 * level, len: 0.7 });
  });

  const swell = guard((len = 3) => {
    const d = place(0.3, { far: 0.2 });
    for (const f of [58, 61.5, 116, 174]) tone(d, { f, to: f * 1.06, type: 'sawtooth', gain: 0.18, a: len * 0.85, len, curve: 'lin' });
  });

  /** Relief. It is not entirely in tune either. */
  const release = guard(() => {
    const d = place(0.2, { far: 0.5 });
    for (const [i, f] of [196, 246.9, 293.7, 392].entries()) tone(d, { f, to: f * 0.998, gain: 0.22, a: 0.3, len: 2.6, at: i * 0.07 });
  });

  const click = guard((opts = {}) => {
    const d = place(0.35, opts);
    hiss(d, { f: 3200, q: 2, gain: 0.35, len: 0.018 });
    tone(d, { f: 900, to: 500, type: 'square', gain: 0.07, len: 0.02 });
  });

  const key = guard(() => {
    const d = place(0.16, { far: 0.1, pan: Math.random() * 0.4 - 0.2 });
    hiss(d, { f: 2100 + Math.random() * 900, q: 1.4, gain: 0.5, len: 0.028 });
    tone(d, { f: 210, to: 140, type: 'triangle', gain: 0.25, len: 0.04 });
  });

  const paper = guard(() => {
    const d = place(0.3, { far: 0.05 });
    for (let i = 0; i < 5; i += 1) hiss(d, { f: 3400 + Math.random() * 2500, q: 0.8, gain: 0.1 + Math.random() * 0.14, a: 0.02, len: 0.07 + Math.random() * 0.08, at: i * 0.045 });
  });

  const ringOnce = guard((opts = {}) => {
    const d = place(0.4, { far: 0.3, pan: -0.35, ...opts });
    for (const at of [0, 0.62]) {
      for (let i = 0; i < 9; i += 1) for (const f of [1180, 1415]) tone(d, { f, type: 'triangle', gain: 0.24, len: 0.07, at: at + i * 0.045 });
    }
  });
  function setRing(active, opts) {
    clearInterval(ringing);
    ringing = null;
    if (active) { ringOnce(opts); ringing = setInterval(() => ringOnce(opts), 3100); }
  }

  const line = guard((len = 2) => {
    const d = place(0.12, { far: 0, pan: -0.5 });
    hiss(d, { f: 2600, q: 0.5, gain: 0.22, a: 0.05, len });
    tone(d, { f: 100, type: 'sawtooth', gain: 0.05, a: 0.05, len });
  });

  const tick = guard((opts = {}) => {
    const d = place(0.22, { far: 0.25, ...opts });
    hiss(d, { f: 2700, q: 9, gain: 0.6, len: 0.02 });
    tone(d, { f: 1500, to: 900, gain: 0.08, len: 0.03 });
  });

  const birds = guard(() => {
    const d = place(0.05, { far: 0.55, pan: 0.4 });
    for (let i = 0; i < 7; i += 1) {
      const f = 2600 + Math.random() * 1500;
      tone(d, { f, to: f * (0.8 + Math.random() * 0.5), gain: 0.5, a: 0.01, len: 0.09, at: i * 0.21 + Math.random() * 0.1 });
    }
  });

  function silence() {
    setHeart(0);
    setRing(false);
    if (ctx) {
      bed.lp.frequency.setTargetAtTime(60, ctx.currentTime, 0.3);
      bed.thread.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      bed.airGain.gain.setTargetAtTime(0.012, ctx.currentTime, 0.4);
    }
  }

  return {
    start, stop, setDread, setHeart, setRing, silence,
    isOn: () => on,
    setSoft: (v) => { soft = Boolean(v); },
    step, creak, latch, slam, knock, decide, breath, whisper, sting, swell, release, click, key, paper, line, tick, birds,
  };
}
