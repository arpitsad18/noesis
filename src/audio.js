/**
 * Optional procedural Web Audio API harmonic & foley synthesizer for NOESIS.
 * Muted by default until the user explicitly toggles sound on.
 * Graceful no-op whenever AudioContext is unavailable or blocked.
 */

function clamp01(value, fallback = 0.5) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function getAudioContextConstructor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

/**
 * Create a lightweight procedural harmonic & archival foley audio engine.
 */
export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let bedGain = null;
  let bedFilter = null;
  let oscRoot = null;
  let oscHarmonic = null;
  let oscAir = null;
  let noiseBuffer = null;

  let enabled = false;
  let mood = { tension: 0.18, trust: 0.5, entropy: 0.5 };

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0;
      masterGain.connect(ctx.destination);

      // Subtle archival harmonic bed (very quiet bowed-glass drone)
      bedFilter = ctx.createBiquadFilter();
      bedFilter.type = 'lowpass';
      bedFilter.frequency.value = 420;
      bedFilter.Q.value = 0.85;

      bedGain = ctx.createGain();
      bedGain.gain.value = 0;
      bedFilter.connect(bedGain);
      bedGain.connect(masterGain);

      oscRoot = ctx.createOscillator();
      oscRoot.type = 'sine';
      oscRoot.frequency.value = 146.83; // D3

      oscHarmonic = ctx.createOscillator();
      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.value = 220.0; // A3 (open fifth)

      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.24;

      oscAir = ctx.createOscillator();
      oscAir.type = 'sine';
      oscAir.frequency.value = 293.66; // D4

      const airGain = ctx.createGain();
      airGain.gain.value = 0.12;

      oscRoot.connect(bedFilter);
      oscHarmonic.connect(harmGain);
      harmGain.connect(bedFilter);
      oscAir.connect(airGain);
      airGain.connect(bedFilter);

      oscRoot.start();
      oscHarmonic.start();
      oscAir.start();

      // Reusable 0.35s white noise buffer for tactile nib ticks, paper tears & projector foley
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.35));
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }

      applyMood(0.05);
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function applyMood(rampSec = 0.65) {
    if (!ctx || !bedFilter || !oscHarmonic || !oscAir || !bedGain) return;
    try {
      const now = ctx.currentTime;
      const { tension, trust, entropy } = mood;

      // Consonant fifth when trust is high; subtle suspended tension interval when tense.
      const harmonicRatio = 1.5 - tension * 0.16 + (trust - 0.5) * 0.03;
      const baseHz = 146.83; // D3
      const harmonicHz = baseHz * harmonicRatio;
      const airHz = baseHz * (2 + entropy * 0.045 - tension * 0.015);
      const cutoffHz = 280 + entropy * 260 + tension * 210;
      const targetBed = enabled ? 0.028 + tension * 0.014 : 0;

      oscHarmonic.frequency.cancelScheduledValues(now);
      oscHarmonic.frequency.setTargetAtTime(harmonicHz, now, rampSec);

      oscAir.frequency.cancelScheduledValues(now);
      oscAir.frequency.setTargetAtTime(airHz, now, rampSec);

      bedFilter.frequency.cancelScheduledValues(now);
      bedFilter.frequency.setTargetAtTime(cutoffHz, now, rampSec);

      bedGain.gain.cancelScheduledValues(now);
      bedGain.gain.setTargetAtTime(targetBed, now, enabled ? 0.45 : 0.18);
    } catch {
      // Ignore scheduling failures during context suspension.
    }
  }

  function playTone({
    freq,
    endFreq = null,
    type = 'sine',
    gain = 0.04,
    attack = 0.012,
    duration = 0.24,
    delay = 0,
    filterFreq = null,
  }) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac || !masterGain) return;

    try {
      const start = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const env = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
      }

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(gain, start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      if (filterFreq) {
        const filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterFreq, start);
        osc.connect(filter);
        filter.connect(env);
      } else {
        osc.connect(env);
      }
      env.connect(masterGain);

      osc.start(start);
      osc.stop(start + duration + 0.04);
    } catch {
      // Graceful no-op.
    }
  }

  function playNoise({
    filterType = 'bandpass',
    freq = 1800,
    endFreq = null,
    q = 1.6,
    gain = 0.03,
    attack = 0.004,
    duration = 0.045,
    delay = 0,
  }) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac || !masterGain || !noiseBuffer) return;

    try {
      const start = ac.currentTime + delay;
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ac.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, start);
      if (endFreq && endFreq !== freq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
      }
      filter.Q.setValueAtTime(q, start);

      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(gain, start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      src.connect(filter);
      filter.connect(env);
      env.connect(masterGain);

      src.start(start);
      src.stop(start + duration + 0.025);
    } catch {
      // Graceful no-op.
    }
  }

  function isEnabled() {
    return enabled;
  }

  function toggle() {
    enabled = !enabled;
    const ac = enabled ? ensureContext() : ctx;

    if (!ac || !masterGain) {
      return enabled;
    }

    try {
      const now = ac.currentTime;
      if (enabled) {
        if (ac.state === 'suspended' && typeof ac.resume === 'function') {
          Promise.resolve(ac.resume()).catch(() => {});
        }
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(0.9, now, 0.08);
        applyMood(0.25);
        playTone({ freq: 293.66, type: 'sine', gain: 0.028, attack: 0.015, duration: 0.42 });
      } else {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(0, now, 0.06);
        applyMood(0.15);
      }
    } catch {
      // Ignore audio transition failures.
    }

    return enabled;
  }

  function setMood(next = {}) {
    mood = {
      tension: clamp01(next.tension, mood.tension),
      trust: clamp01(next.trust, mood.trust),
      entropy: clamp01(next.entropy, mood.entropy),
    };
    applyMood(0.65);
  }

  function playTick() {
    if (!enabled) return;
    playNoise({ filterType: 'bandpass', freq: 2100 + mood.entropy * 500, q: 2.2, gain: 0.022, duration: 0.022 });
    playTone({ freq: 620, endFreq: 420, type: 'sine', gain: 0.012, attack: 0.002, duration: 0.028 });
  }

  function playWhisperTick() {
    if (!enabled) return;
    // Muted wooden typewriter click for diegetic observer whispers
    playNoise({ filterType: 'bandpass', freq: 1450 + Math.random() * 240, q: 3.1, gain: 0.011, attack: 0.002, duration: 0.014 });
    playTone({ freq: 380, endFreq: 210, type: 'sine', gain: 0.007, attack: 0.001, duration: 0.018 });
  }

  function playSeal() {
    if (!enabled) return;
    // Tactile wax/brass thud + quiet crystalline notary ping
    playTone({ freq: 112, endFreq: 68, type: 'triangle', gain: 0.065, attack: 0.006, duration: 0.22 });
    playNoise({ filterType: 'lowpass', freq: 620, q: 0.9, gain: 0.028, duration: 0.055 });
    playTone({ freq: 587.33, type: 'sine', gain: 0.022, attack: 0.01, duration: 0.55, delay: 0.045 });
  }

  function playSealStamp() {
    if (!enabled) return;
    // Heavy archival brass signet press into warm sealing wax
    playTone({ freq: 132, endFreq: 44, type: 'sine', gain: 0.095, attack: 0.004, duration: 0.26 });
    playTone({ freq: 88, endFreq: 38, type: 'triangle', gain: 0.06, attack: 0.006, duration: 0.2, filterFreq: 260 });
    playNoise({ filterType: 'lowpass', freq: 480, endFreq: 180, q: 0.85, gain: 0.042, attack: 0.003, duration: 0.075 });
    playTone({ freq: 784, type: 'sine', gain: 0.014, attack: 0.004, duration: 0.24, delay: 0.035 });
  }

  function playEnvelopeOpen() {
    if (!enabled) return;
    // Crisp dry cotton-paper tear & flap slide
    playNoise({ filterType: 'bandpass', freq: 920, endFreq: 2650, q: 1.5, gain: 0.042, attack: 0.012, duration: 0.135 });
    playNoise({ filterType: 'highpass', freq: 2400, endFreq: 3800, q: 0.8, gain: 0.016, attack: 0.018, duration: 0.09, delay: 0.055 });
    playTone({ freq: 196, endFreq: 118, type: 'triangle', gain: 0.022, attack: 0.005, duration: 0.09, filterFreq: 420 });
  }

  function playHeartbeat(intensity = 0.6) {
    if (!enabled) return;
    const lvl = clamp01(intensity, 0.6);
    const vol = 0.03 + lvl * 0.065;
    // Lub
    playTone({ freq: 68, endFreq: 38, type: 'sine', gain: vol, attack: 0.012, duration: 0.18, delay: 0, filterFreq: 155 });
    playTone({ freq: 92, endFreq: 46, type: 'triangle', gain: vol * 0.35, attack: 0.01, duration: 0.11, delay: 0, filterFreq: 140 });
    // Dub
    playTone({ freq: 56, endFreq: 34, type: 'sine', gain: vol * 0.72, attack: 0.012, duration: 0.16, delay: 0.22, filterFreq: 145 });
  }

  function playCaught() {
    if (!enabled) return;
    // Ominous low brass-like tritone dyad + sharp wood stamp thud
    playTone({ freq: 120, endFreq: 46, type: 'triangle', gain: 0.08, attack: 0.004, duration: 0.22, filterFreq: 340 });
    playNoise({ filterType: 'lowpass', freq: 650, endFreq: 210, q: 1.0, gain: 0.04, duration: 0.065 });
    playTone({ freq: 146.83, type: 'sawtooth', gain: 0.024, attack: 0.02, duration: 0.78, delay: 0.03, filterFreq: 380 });
    playTone({ freq: 103.83, type: 'sawtooth', gain: 0.02, attack: 0.028, duration: 0.84, delay: 0.045, filterFreq: 310 });
  }

  function playOutsmart() {
    if (!enabled) return;
    // Bright crystalline shatter shimmer + triumphant open fifth harmonic
    playNoise({ filterType: 'highpass', freq: 3200, endFreq: 6400, q: 1.2, gain: 0.026, attack: 0.002, duration: 0.05 });
    playTone({ freq: 587.33, type: 'sine', gain: 0.028, attack: 0.006, duration: 0.42, delay: 0 });
    playTone({ freq: 880.0, type: 'sine', gain: 0.026, attack: 0.006, duration: 0.52, delay: 0.045 });
    playTone({ freq: 1174.66, type: 'triangle', gain: 0.014, attack: 0.008, duration: 0.62, delay: 0.095 });
    playTone({ freq: 1318.5, type: 'sine', gain: 0.012, attack: 0.008, duration: 0.72, delay: 0.145 });
  }

  function playBluff() {
    if (!enabled) return;
    // Sly double-take motif: E4 -> C#4 -> F#4 with quick paper snap
    playNoise({ filterType: 'bandpass', freq: 1900, endFreq: 1200, q: 1.8, gain: 0.028, duration: 0.055 });
    playTone({ freq: 329.63, type: 'triangle', gain: 0.034, attack: 0.006, duration: 0.18, delay: 0, filterFreq: 950 });
    playTone({ freq: 277.18, type: 'triangle', gain: 0.032, attack: 0.006, duration: 0.18, delay: 0.11, filterFreq: 860 });
    playTone({ freq: 369.99, type: 'sine', gain: 0.03, attack: 0.008, duration: 0.48, delay: 0.23 });
  }

  function playReveal(matched, outsmarted) {
    if (!enabled) return;
    if (outsmarted) {
      playOutsmart();
      return;
    }

    if (matched) {
      // System convergence: calm poised downward fifth (F#4 -> D4 -> A3)
      playTone({ freq: 369.99, type: 'sine', gain: 0.03, duration: 0.36, delay: 0 });
      playTone({ freq: 293.66, type: 'sine', gain: 0.026, duration: 0.46, delay: 0.095 });
      playTone({ freq: 220.0, type: 'triangle', gain: 0.016, duration: 0.6, delay: 0.18 });
      return;
    }

    // Neutral resolution dyad
    playTone({ freq: 293.66, type: 'sine', gain: 0.024, duration: 0.32, delay: 0 });
    playTone({ freq: 392.0, type: 'sine', gain: 0.02, duration: 0.48, delay: 0.07 });
  }

  function playPulse(ratio = 0.5) {
    if (!enabled) return;
    const r = clamp01(ratio, 0.5);
    const freq = 220 * Math.pow(2, r * 1.15);
    playTone({ freq, endFreq: freq * 1.03, type: 'sine', gain: 0.022 + r * 0.015, attack: 0.008, duration: 0.11 });
    playNoise({ filterType: 'bandpass', freq: 900 + r * 1400, q: 1.8, gain: 0.008 + r * 0.008, duration: 0.024 });
  }

  function playBurst() {
    if (!enabled) return;
    // Dignified ink-snap transient + damped drop
    playNoise({ filterType: 'bandpass', freq: 1400, q: 0.9, gain: 0.06, duration: 0.12 });
    playTone({ freq: 155, endFreq: 48, type: 'triangle', gain: 0.07, attack: 0.004, duration: 0.28 });
  }

  function playChime() {
    if (!enabled) return;
    // Archival monograph harmonic chord (D major add9)
    const chord = [293.66, 369.99, 440.0, 659.25];
    chord.forEach((freq, idx) => {
      playTone({
        freq,
        type: idx === 0 ? 'triangle' : 'sine',
        gain: idx === 0 ? 0.022 : 0.026 / (idx * 0.4 + 0.8),
        attack: 0.025,
        duration: 1.45 - idx * 0.12,
        delay: idx * 0.09,
      });
    });
  }

  // --- Room Zero: Interrogation Desk Foley ---

  function playDeskLampOn() {
    if (!enabled) return;
    // Tactile brass pull-chain click + warm filament hum bloom
    playNoise({ filterType: 'bandpass', freq: 2650, endFreq: 1600, q: 3.4, gain: 0.042, attack: 0.002, duration: 0.018 });
    playTone({ freq: 980, endFreq: 420, type: 'triangle', gain: 0.018, attack: 0.001, duration: 0.026 });
    playNoise({ filterType: 'bandpass', freq: 1850, q: 2.8, gain: 0.022, attack: 0.002, duration: 0.016, delay: 0.04 });
    playTone({ freq: 110, endFreq: 146.83, type: 'sine', gain: 0.024, attack: 0.09, duration: 0.72, delay: 0.03, filterFreq: 280 });
  }

  function playTapeClick() {
    if (!enabled) return;
    // Crisp analog reel-to-reel mechanical advance click
    playNoise({ filterType: 'bandpass', freq: 1750, q: 2.6, gain: 0.032, attack: 0.002, duration: 0.02 });
    playTone({ freq: 310, endFreq: 140, type: 'triangle', gain: 0.024, attack: 0.002, duration: 0.032, filterFreq: 680 });
    playNoise({ filterType: 'bandpass', freq: 2450, q: 3.2, gain: 0.018, attack: 0.002, duration: 0.014, delay: 0.028 });
  }

  function playInterrogatorLine() {
    if (!enabled) return;
    // Muted fountain-nib scratch / desk keystroke whisper
    playNoise({ filterType: 'bandpass', freq: 1320 + Math.random() * 280, q: 3.2, gain: 0.012, attack: 0.003, duration: 0.022 });
    playTone({ freq: 290, endFreq: 185, type: 'sine', gain: 0.008, attack: 0.002, duration: 0.024 });
  }

  function playPressAlert() {
    if (!enabled) return;
    // Taut double-heartbeat + chair-lean low sting when the Interrogator interrupts
    playTone({ freq: 72, endFreq: 38, type: 'sine', gain: 0.085, attack: 0.008, duration: 0.19, delay: 0, filterFreq: 165 });
    playTone({ freq: 58, endFreq: 34, type: 'sine', gain: 0.072, attack: 0.008, duration: 0.17, delay: 0.19, filterFreq: 155 });
    playTone({ freq: 146.83, type: 'sawtooth', gain: 0.018, attack: 0.04, duration: 0.62, delay: 0.05, filterFreq: 320 });
    playTone({ freq: 207.65, type: 'triangle', gain: 0.015, attack: 0.06, duration: 0.54, delay: 0.12, filterFreq: 420 });
  }

  function playDossierStamp() {
    if (!enabled) return;
    // Heavy archival rubber-stamp thump on thick manila stock
    playTone({ freq: 102, endFreq: 36, type: 'sine', gain: 0.105, attack: 0.003, duration: 0.24 });
    playTone({ freq: 148, endFreq: 52, type: 'triangle', gain: 0.052, attack: 0.004, duration: 0.14, filterFreq: 300 });
    playNoise({ filterType: 'lowpass', freq: 520, endFreq: 190, q: 0.85, gain: 0.052, attack: 0.002, duration: 0.065 });
  }

  function playTimerTick(urgency = 0.5) {
    if (!enabled) return;
    const u = clamp01(urgency, 0.5);
    const freq = 1350 + u * 1250;
    const vol = 0.012 + u * 0.016;
    playNoise({ filterType: 'bandpass', freq, q: 4.0, gain: vol, attack: 0.001, duration: 0.014 });
    playTone({ freq: 440 + u * 260, endFreq: 260, type: 'sine', gain: vol * 0.55, attack: 0.001, duration: 0.018 });
  }

  // --- Room Zero: Analog 35mm Slide-Projector Foley ---

  function playSlideClack() {
    if (!enabled) return;
    // Classic Kodak Carousel mechanical dual-clunk ("clack-thchunk")
    // 1. Advance arm clack
    playNoise({ filterType: 'bandpass', freq: 1220, endFreq: 760, q: 2.1, gain: 0.052, attack: 0.002, duration: 0.028 });
    playTone({ freq: 185, endFreq: 78, type: 'triangle', gain: 0.048, attack: 0.002, duration: 0.042, filterFreq: 420 });
    // 2. Slide gravity drop + gate latch thchunk
    playNoise({ filterType: 'bandpass', freq: 2050, endFreq: 980, q: 2.6, gain: 0.036, attack: 0.002, duration: 0.022, delay: 0.072 });
    playTone({ freq: 108, endFreq: 46, type: 'sine', gain: 0.078, attack: 0.003, duration: 0.072, delay: 0.078, filterFreq: 290 });
    playNoise({ filterType: 'lowpass', freq: 640, endFreq: 220, q: 1.0, gain: 0.046, attack: 0.002, duration: 0.045, delay: 0.08 });
  }

  function playShutterBlink() {
    if (!enabled) return;
    // Crisp short mechanical aperture snap
    playNoise({ filterType: 'bandpass', freq: 2650, endFreq: 920, q: 2.9, gain: 0.034, attack: 0.001, duration: 0.019 });
    playTone({ freq: 520, endFreq: 190, type: 'triangle', gain: 0.016, attack: 0.001, duration: 0.022, filterFreq: 1200 });
  }

  function playScreenRetract() {
    if (!enabled) return;
    // Spring-roller canvas zip rising upward into metal housing + slat rattle
    playNoise({ filterType: 'bandpass', freq: 680, endFreq: 2150, q: 1.2, gain: 0.036, attack: 0.02, duration: 0.34, delay: 0 });
    playNoise({ filterType: 'bandpass', freq: 1450, endFreq: 2650, q: 1.4, gain: 0.028, attack: 0.02, duration: 0.28, delay: 0.28 });
    // Subtle spring ratchet clicks
    for (let i = 0; i < 4; i += 1) {
      playNoise({ filterType: 'bandpass', freq: 1950 + i * 240, q: 3.4, gain: 0.014, attack: 0.001, duration: 0.012, delay: 0.09 + i * 0.1 });
    }
    // Bottom slat catching gently against roller housing
    playTone({ freq: 142, endFreq: 56, type: 'triangle', gain: 0.056, attack: 0.003, duration: 0.085, delay: 0.56, filterFreq: 380 });
    playTone({ freq: 192, endFreq: 86, type: 'triangle', gain: 0.028, attack: 0.002, duration: 0.055, delay: 0.625, filterFreq: 520 });
  }

  function playBulbHumStart() {
    if (!enabled) return;
    // Brief non-looping warm filament/fan onset swell (fades cleanly out)
    playNoise({ filterType: 'bandpass', freq: 340, endFreq: 520, q: 1.2, gain: 0.016, attack: 0.16, duration: 0.92 });
    playTone({ freq: 118, endFreq: 120, type: 'sine', gain: 0.018, attack: 0.14, duration: 1.05, filterFreq: 260 });
    playTone({ freq: 240, endFreq: 240, type: 'triangle', gain: 0.006, attack: 0.2, duration: 0.85, filterFreq: 420 });
  }

  function playBoltSlam() {
    if (!enabled) return;
    // Heavy iron shutter bolt slamming down + filament rattle
    playTone({ freq: 148, endFreq: 38, type: 'sawtooth', gain: 0.11, attack: 0.002, duration: 0.18, filterFreq: 480 });
    playNoise({ filterType: 'bandpass', freq: 920, endFreq: 320, q: 1.6, gain: 0.08, attack: 0.002, duration: 0.16 });
    playTone({ freq: 62, endFreq: 29, type: 'sine', gain: 0.12, attack: 0.003, duration: 0.28, filterFreq: 220 });
  }

  function playDoorClear() {
    if (!enabled) return;
    // Quick brass latch release + forward room whoosh
    playTone({ freq: 240, endFreq: 360, type: 'triangle', gain: 0.055, attack: 0.004, duration: 0.12, filterFreq: 1400 });
    playNoise({ filterType: 'bandpass', freq: 650, endFreq: 1350, q: 1.4, gain: 0.025, attack: 0.01, duration: 0.15 });
  }

  function playFeintArm() {
    if (!enabled) return;
    // Shutter capacitor whine tick
    playTone({ freq: 520, endFreq: 780, type: 'sine', gain: 0.04, attack: 0.005, duration: 0.09, filterFreq: 2000 });
  }

  function playBaited() {
    if (!enabled) return;
    // Bright camera strobe pop + empty steel slam + rising spark chord
    playNoise({ filterType: 'highpass', freq: 1800, gain: 0.055, attack: 0.001, duration: 0.06 });
    playTone({ freq: 130, endFreq: 52, type: 'triangle', gain: 0.075, attack: 0.003, duration: 0.15, delay: 0.05, filterFreq: 420 });
    playTone({ freq: 392, type: 'sine', gain: 0.045, attack: 0.006, duration: 0.34, delay: 0.09, filterFreq: 1800 });
    playTone({ freq: 587.33, type: 'sine', gain: 0.038, attack: 0.008, duration: 0.42, delay: 0.14, filterFreq: 2200 });
  }

  function playBreakerCrack() {
    if (!enabled) return;
    // Projector glass shatter + open-door flood chord
    playNoise({ filterType: 'highpass', freq: 2200, endFreq: 900, gain: 0.09, attack: 0.001, duration: 0.24 });
    [261.63, 392, 523.25, 659.25].forEach((f, idx) => {
      playTone({ freq: f, type: 'triangle', gain: 0.045, attack: 0.02, duration: 0.9, delay: 0.08 + idx * 0.055, filterFreq: 2000 });
    });
  }

  function playEscapeWin() {
    if (!enabled) return;
    [293.66, 440, 587.33].forEach((f, idx) => {
      playTone({ freq: f, type: 'sine', gain: 0.048, attack: 0.02, duration: 0.85, delay: idx * 0.075, filterFreq: 1800 });
    });
  }

  return {
    isEnabled,
    toggle,
    setMood,
    playTick,
    playWhisperTick,
    playSeal,
    playSealStamp,
    playEnvelopeOpen,
    playHeartbeat,
    playCaught,
    playOutsmart,
    playBluff,
    playReveal,
    playPulse,
    playBurst,
    playChime,
    playDeskLampOn,
    playTapeClick,
    playInterrogatorLine,
    playPressAlert,
    playDossierStamp,
    playTimerTick,
    playSlideClack,
    playShutterBlink,
    playScreenRetract,
    playBulbHumStart,
    playBoltSlam,
    playDoorClear,
    playFeintArm,
    playBaited,
    playBreakerCrack,
    playEscapeWin,
  };
}
