/**
 * NOESIS — Living Geometric Subject (Canvas 2D)
 *
 * A DPR-scaled archival ink-compass and Lissajous harmonic phase portrait.
 * Drawn in iron-gall ink with hairline vermilion-ochre and mineral verdigris
 * interference lines that smoothly morph with the engine's live belief state.
 */

const INK = [23, 22, 20];
const GRAPHITE = [94, 89, 80];
const RULE = [207, 201, 188];
const VERMILION = [200, 75, 49];
const VERDIGRIS = [42, 111, 104];

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(4)})`;
}

function clamp01(value, fallback = 0.5) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Deterministic lightweight hash for fracture segment angles so surprise
 * glitches look like intentional drafting plates rather than random noise.
 */
function seededOffset(index, phase) {
  return Math.sin(index * 12.9898 + phase * 78.233) * 0.5;
}

export function createAmbientCanvas(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return {
      setSignals() {},
      setAct() {},
      triggerSurprise() {},
      resize() {},
      destroy() {},
    };
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      setSignals() {},
      setAct() {},
      triggerSurprise() {},
      resize() {},
      destroy() {},
    };
  }

  const reducedMotionQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  let reducedMotion = Boolean(reducedMotionQuery?.matches);

  const target = {
    tension: 0.28,
    trust: 0.52,
    entropy: 0.45,
    surprise: 0.0,
    confidence: 0.22,
    anchorX: 0.5,
    anchorY: 0.48,
    presence: 0.92,
  };

  const current = { ...target };

  const pointer = {
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lastClientX: null,
    lastClientY: null,
    energy: 0,
  };

  let width = 1280;
  let height = 720;
  let dpr = 1;
  let time = 0;
  let surprisePulse = 0;
  let surprisePhase = 0;
  let rafId = null;
  let lastFrame = 0;
  let destroyed = false;
  let currentAct = 'prologue';

  function updateAnchorForAct(act) {
    currentAct = act || 'prologue';
    const wide = width >= 960;
    switch (currentAct) {
      case 'prologue':
        target.anchorX = 0.5;
        target.anchorY = 0.47;
        target.presence = 1.0;
        break;
      case 'observation':
        target.anchorX = wide ? 0.78 : 0.5;
        target.anchorY = wide ? 0.52 : 0.28;
        target.presence = 0.72;
        break;
      case 'hypothesis':
        target.anchorX = wide ? 0.22 : 0.5;
        target.anchorY = wide ? 0.56 : 0.26;
        target.presence = 0.78;
        break;
      case 'confrontation':
        target.anchorX = 0.5;
        target.anchorY = 0.5;
        target.presence = 0.94;
        break;
      case 'monograph':
        target.anchorX = wide ? 0.79 : 0.5;
        target.anchorY = wide ? 0.34 : 0.22;
        target.presence = 0.68;
        break;
      default:
        target.anchorX = 0.5;
        target.anchorY = 0.5;
        target.presence = 0.76;
    }
  }

  function resize() {
    if (destroyed) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, window.innerWidth || canvas.clientWidth || 1280);
    height = Math.max(320, window.innerHeight || canvas.clientHeight || 720);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    updateAnchorForAct(currentAct);
    if (reducedMotion) render();
  }

  function drawCompassRings(cx, cy, radius, fracture) {
    const baseAlpha = current.presence;
    const outerR = radius * (1.16 + current.entropy * 0.08);
    const midR = radius * (0.94 - current.confidence * 0.05);
    const innerR = radius * (0.46 + (1 - current.confidence) * 0.08);

    // Subtle hairline horizon crosshairs
    ctx.save();
    ctx.strokeStyle = rgba(RULE, 0.38 * baseAlpha);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();

    // Diagonal vernier drafting guides
    const diag = Math.max(width, height) * 0.75;
    ctx.strokeStyle = rgba(GRAPHITE, 0.07 * baseAlpha);
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.moveTo(cx - diag, cy - diag * 0.58);
    ctx.lineTo(cx + diag, cy + diag * 0.58);
    ctx.moveTo(cx - diag, cy + diag * 0.58);
    ctx.lineTo(cx + diag, cy - diag * 0.58);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Outer segmented archival ring (breaks briefly on surprise)
    const arcCount = fracture > 0.04 ? 14 : 6;
    const slowRot = time * (0.018 + current.tension * 0.025);
    ctx.save();
    ctx.lineWidth = 0.85;
    for (let i = 0; i < arcCount; i++) {
      const span = (Math.PI * 2) / arcCount;
      const gap = fracture > 0.04 ? 0.06 + fracture * 0.14 : 0.035;
      const start = i * span + slowRot + gap;
      const end = (i + 1) * span + slowRot - gap;
      const radialShift =
        fracture > 0.04 ? seededOffset(i, surprisePhase) * 28 * fracture : 0;
      const ox =
        fracture > 0.04 ? Math.cos(start) * fracture * 8 * seededOffset(i + 3, surprisePhase) : 0;
      const oy =
        fracture > 0.04 ? Math.sin(start) * fracture * 8 * seededOffset(i + 7, surprisePhase) : 0;

      ctx.strokeStyle =
        fracture > 0.25 && i % 3 === 0
          ? rgba(VERMILION, (0.22 + fracture * 0.28) * baseAlpha)
          : rgba(INK, (0.11 + current.confidence * 0.07) * baseAlpha);
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, Math.max(20, outerR + radialShift), start, end);
      ctx.stroke();
    }
    ctx.restore();

    // Degree tick marks around mid ring (72 hairline divisions like a brass astrolabe)
    const ticks = 72;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-time * 0.012);
    for (let i = 0; i < ticks; i++) {
      const angle = (i / ticks) * Math.PI * 2;
      const isCardinal = i % 18 === 0;
      const isMajor = i % 6 === 0;
      const len = isCardinal ? 15 : isMajor ? 9 : 4.5;
      const jitter = fracture > 0.05 ? seededOffset(i, surprisePhase) * fracture * 12 : 0;
      const r0 = midR + jitter;
      const r1 = r0 + len;
      ctx.strokeStyle = isCardinal
        ? rgba(VERMILION, (0.24 + current.tension * 0.2) * baseAlpha)
        : isMajor
          ? rgba(INK, 0.16 * baseAlpha)
          : rgba(GRAPHITE, 0.09 * baseAlpha);
      ctx.lineWidth = isCardinal ? 1.15 : 0.7;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * r0, Math.sin(angle) * r0);
      ctx.lineTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
      ctx.stroke();
    }
    ctx.restore();

    // Inner calibration ring tinted by trust (verdigris) vs tension (vermilion)
    ctx.save();
    ctx.strokeStyle = rgba(
      current.trust >= current.tension ? VERDIGRIS : VERMILION,
      (0.16 + Math.abs(current.trust - current.tension) * 0.16) * baseAlpha
    );
    ctx.lineWidth = 0.9;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Solid confidence ring arc (fills proportionally to model certainty)
    const confStart = -Math.PI / 2;
    const confSpan = Math.PI * 2 * Math.max(0.08, current.confidence);
    ctx.strokeStyle = rgba(VERDIGRIS, (0.22 + current.confidence * 0.22) * baseAlpha);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR + 6, confStart, confStart + confSpan);
    ctx.stroke();

    // Small center pivot mark
    ctx.fillStyle = rgba(INK, 0.22 * baseAlpha);
    ctx.beginPath();
    ctx.arc(cx, cy, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLissajous(cx, cy, radius, fracture) {
    const baseAlpha = current.presence;
    const samples = 240;

    // Harmonic ratios subtly evolve from calm 2:3 toward complex 3:5 / 4:5 under entropy
    const freqX = 2 + current.entropy * 1.45;
    const freqY = 3 + current.tension * 1.85;
    const drift = time * (0.16 + current.tension * 0.26 + current.entropy * 0.12);
    const phaseBase = drift + current.trust * 1.1 + pointer.energy * 0.55;
    const ampX = radius * (0.86 + current.tension * 0.08);
    const ampY = radius * (0.76 + (1 - current.trust) * 0.12);

    const layers = [
      {
        rgb: INK,
        alpha: (0.17 + current.confidence * 0.08) * baseAlpha,
        width: 1.05,
        phaseShift: 0,
        scale: 1,
      },
      {
        rgb: VERDIGRIS,
        alpha: (0.11 + current.trust * 0.16) * baseAlpha,
        width: 0.85,
        phaseShift: 0.24 - current.trust * 0.12,
        scale: 0.94,
      },
      {
        rgb: VERMILION,
        alpha: (0.09 + current.tension * 0.18 + fracture * 0.34) * baseAlpha,
        width: 0.85 + fracture * 0.45,
        phaseShift: -0.28 - current.tension * 0.2,
        scale: 1.03 + fracture * 0.08,
      },
    ];

    for (let l = 0; l < layers.length; l++) {
      const layer = layers[l];
      ctx.save();
      ctx.strokeStyle = rgba(layer.rgb, layer.alpha);
      ctx.lineWidth = layer.width;
      ctx.beginPath();

      for (let i = 0; i <= samples; i++) {
        const t = (i / samples) * Math.PI * 2;
        const wobble =
          fracture > 0.02
            ? Math.sin(t * 17 + surprisePhase * 4 + l) * fracture * 20
            : Math.sin(t * 7 + time * 0.4) * current.entropy * 4.2;

        const px =
          cx +
          Math.sin(freqX * t + phaseBase + layer.phaseShift) * (ampX * layer.scale + wobble) +
          pointer.x * (12 + l * 4);
        const py =
          cy +
          Math.sin(freqY * t + layer.phaseShift * 0.7) * (ampY * layer.scale - wobble * 0.65) +
          pointer.y * (10 + l * 3);

        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 12 quiet orbital phase beads representing the 12 latent psychological dimensions
    const beadRadius = radius * 0.94;
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + time * 0.045 * (i % 2 === 0 ? 1 : -0.7);
      const breath = Math.sin(time * 0.9 + i * 0.85) * (3 + current.entropy * 6);
      const r = beadRadius + breath + fracture * seededOffset(i, surprisePhase) * 26;
      const bx = cx + Math.cos(a) * r + pointer.x * 6;
      const by = cy + Math.sin(a) * r + pointer.y * 6;

      ctx.fillStyle =
        i % 3 === 0
          ? rgba(VERMILION, (0.2 + current.tension * 0.25) * baseAlpha)
          : i % 3 === 1
            ? rgba(VERDIGRIS, (0.18 + current.trust * 0.24) * baseAlpha)
            : rgba(INK, 0.22 * baseAlpha);
      ctx.beginPath();
      ctx.arc(bx, by, i % 4 === 0 ? 2.4 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSurpriseShockwave(cx, cy, radius, fracture) {
    if (fracture <= 0.02) return;
    const baseAlpha = current.presence;
    const expand = 1 - fracture;
    const waveR = radius * (0.28 + expand * 1.45);
    ctx.save();
    ctx.strokeStyle = rgba(VERMILION, fracture * 0.44 * baseAlpha);
    ctx.lineWidth = 1.4 * fracture;
    ctx.beginPath();
    ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
    ctx.stroke();

    // Fracture drafting ticks radiating briefly
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + surprisePhase * 0.3;
      const r0 = waveR - 10;
      const r1 = waveR + 18 + Math.abs(seededOffset(i, surprisePhase)) * 34;
      ctx.strokeStyle = rgba(i % 2 === 0 ? VERMILION : INK, fracture * 0.3 * baseAlpha);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, width, height);

    const cx = width * current.anchorX + pointer.x * 16;
    const cy = height * current.anchorY + pointer.y * 12;
    const minDim = Math.min(width, height);
    const radius = Math.max(120, Math.min(310, minDim * 0.34));
    const fracture = Math.max(0, Math.min(1, surprisePulse + current.surprise * 0.35));

    drawCompassRings(cx, cy, radius, fracture);
    drawLissajous(cx, cy, radius, fracture);
    drawSurpriseShockwave(cx, cy, radius, fracture);
  }

  function tick(now) {
    if (destroyed) return;
    if (document.hidden) {
      rafId = null;
      return;
    }

    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
    lastFrame = now;
    time += dt;

    // Smoothly approach targets
    const smooth = 1 - Math.exp(-dt * 2.8);
    current.tension = lerp(current.tension, target.tension, smooth);
    current.trust = lerp(current.trust, target.trust, smooth);
    current.entropy = lerp(current.entropy, target.entropy, smooth);
    current.surprise = lerp(current.surprise, target.surprise, smooth);
    current.confidence = lerp(current.confidence, target.confidence, smooth);
    current.anchorX = lerp(current.anchorX, target.anchorX, 1 - Math.exp(-dt * 2.1));
    current.anchorY = lerp(current.anchorY, target.anchorY, 1 - Math.exp(-dt * 2.1));
    current.presence = lerp(current.presence, target.presence, 1 - Math.exp(-dt * 2.4));

    // Smooth pointer parallax & velocity energy decay
    const pSmooth = 1 - Math.exp(-dt * 4.5);
    pointer.x = lerp(pointer.x, pointer.targetX, pSmooth);
    pointer.y = lerp(pointer.y, pointer.targetY, pSmooth);
    pointer.energy *= Math.exp(-dt * 3.2);
    surprisePulse *= Math.exp(-dt * 1.65);
    if (surprisePulse < 0.004) surprisePulse = 0;

    render();
    rafId = window.requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (destroyed || reducedMotion || document.hidden || rafId !== null) return;
    lastFrame = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function handlePointerMove(event) {
    if (width <= 0 || height <= 0) return;
    const nx = (event.clientX / width - 0.5) * 2;
    const ny = (event.clientY / height - 0.5) * 2;
    pointer.targetX = Math.max(-1, Math.min(1, nx));
    pointer.targetY = Math.max(-1, Math.min(1, ny));

    if (pointer.lastClientX !== null && pointer.lastClientY !== null) {
      const dx = event.clientX - pointer.lastClientX;
      const dy = event.clientY - pointer.lastClientY;
      const speed = Math.hypot(dx, dy);
      pointer.energy = Math.min(1.2, pointer.energy + speed * 0.0032);
    }
    pointer.lastClientX = event.clientX;
    pointer.lastClientY = event.clientY;
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else {
      ensureLoop();
    }
  }

  function handleReducedMotionChange(event) {
    reducedMotion = Boolean(event.matches);
    if (reducedMotion) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      current.tension = target.tension;
      current.trust = target.trust;
      current.entropy = target.entropy;
      current.confidence = target.confidence;
      current.anchorX = target.anchorX;
      current.anchorY = target.anchorY;
      current.presence = target.presence;
      surprisePulse = 0;
      render();
    } else {
      ensureLoop();
    }
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  reducedMotionQuery?.addEventListener?.('change', handleReducedMotionChange);

  resize();
  render();
  ensureLoop();

  return {
    setSignals(signals = {}) {
      if (signals.tension !== undefined) target.tension = clamp01(signals.tension, target.tension);
      if (signals.trust !== undefined) target.trust = clamp01(signals.trust, target.trust);
      if (signals.entropy !== undefined) target.entropy = clamp01(signals.entropy, target.entropy);
      if (signals.surprise !== undefined) target.surprise = clamp01(signals.surprise, 0);
      if (signals.confidence !== undefined) {
        target.confidence = clamp01(signals.confidence, target.confidence);
      }
      if (reducedMotion) {
        Object.assign(current, target);
        render();
      }
    },
    setAct(act) {
      updateAnchorForAct(act);
      if (reducedMotion) {
        current.anchorX = target.anchorX;
        current.anchorY = target.anchorY;
        current.presence = target.presence;
        render();
      }
    },
    triggerSurprise(intensity = 1) {
      if (reducedMotion) return;
      surprisePhase += 1.37;
      surprisePulse = Math.max(surprisePulse, Math.min(1.15, Math.max(0.35, intensity)));
      ensureLoop();
    },
    resize,
    destroy() {
      destroyed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery?.removeEventListener?.('change', handleReducedMotionChange);
    },
  };
}
