/**
 * NOESIS — Living Geometric Subject & Interrogator Apparatus (Canvas 2D)
 *
 * A DPR-scaled archival ink-compass, watching iris aperture, and Lissajous
 * harmonic phase portrait. During `act === 'interrogation'` (Room Zero), it
 * shifts into an across-the-table Interrogator presence with a soft overhead
 * lamp cone, gaze-tracking arch rings, urgency narrowing, and rubber-stamp
 * ripple feedback. Respects `prefers-reduced-motion` and tab visibility.
 */

const INK = [23, 22, 20];
const GRAPHITE = [94, 89, 80];
const RULE = [207, 201, 188];
const PARCHMENT = [245, 240, 230];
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

function seededOffset(index, phase) {
  return Math.sin(index * 12.9898 + phase * 78.233) * 0.5;
}

export function createAmbientCanvas(canvas) {
  const noop = {
    setSignals() {},
    setAct() {},
    setInterrogationState() {},
    setFocusTarget() {},
    clearFocusTarget() {},
    triggerSurprise() {},
    triggerCaught() {},
    triggerOutsmart() {},
    triggerBluff() {},
    triggerPulse() {},
    triggerStamp() {},
    triggerPressAlert() {},
    resize() {},
    destroy() {},
  };

  if (!canvas || typeof canvas.getContext !== 'function') return noop;
  const ctx = canvas.getContext('2d');
  if (!ctx) return noop;

  const reducedMotionQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  let reducedMotion = Boolean(reducedMotionQuery?.matches);

  const target = {
    tension: 0.22,
    trust: 0.52,
    entropy: 0.45,
    surprise: 0.0,
    confidence: 0.22,
    anchorX: 0.5,
    anchorY: 0.47,
    presence: 0.96,
  };

  const current = { ...target };

  const interrogation = {
    readPct: 0,
    smoothRead: 0,
    urgency: 0,
    smoothUrgency: 0,
    pressActive: false,
    smoothPress: 0,
  };

  const pointer = {
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    clientX: null,
    clientY: null,
    lastClientX: null,
    lastClientY: null,
    energy: 0,
  };

  const focus = {
    active: false,
    x: 0.5,
    y: 0.5,
    smoothX: 0.5,
    smoothY: 0.5,
    alpha: 0,
  };

  let surprisePulse = 0;
  let surprisePhase = 0;
  let caughtPulse = 0;
  let outsmartPulse = 0;
  let bluffPulse = 0;
  let heartbeatPulse = 0;
  let stampPulse = 0;
  let pressAlertPulse = 0;
  const shards = [];

  let width = 1280;
  let height = 720;
  let dpr = 1;
  let time = 0;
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
        target.anchorY = 0.46;
        target.presence = 1.05;
        break;
      case 'interrogation':
        target.anchorX = 0.5;
        target.anchorY = 0.22;
        target.presence = 0.92;
        break;
      case 'observation':
        target.anchorX = wide ? 0.78 : 0.5;
        target.anchorY = wide ? 0.5 : 0.27;
        target.presence = 0.76;
        break;
      case 'hypothesis':
        target.anchorX = wide ? 0.21 : 0.5;
        target.anchorY = wide ? 0.54 : 0.25;
        target.presence = 0.82;
        break;
      case 'confrontation':
        target.anchorX = 0.5;
        target.anchorY = 0.49;
        target.presence = 0.98;
        break;
      case 'monograph':
        target.anchorX = wide ? 0.79 : 0.5;
        target.anchorY = wide ? 0.34 : 0.22;
        target.presence = 0.7;
        break;
      default:
        target.anchorX = 0.5;
        target.anchorY = 0.5;
        target.presence = 0.78;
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

  function spawnShards(count, rgb, baseSpeed = 140) {
    const cx = width * current.anchorX + pointer.x * 16;
    const cy = height * current.anchorY + pointer.y * 12;
    const minDim = Math.min(width, height);
    const r0 = Math.max(90, Math.min(260, minDim * 0.28));

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.28;
      const spd = baseSpeed * (0.65 + Math.random() * 0.95);
      shards.push({
        x: cx + Math.cos(angle) * r0 * (0.55 + Math.random() * 0.4),
        y: cy + Math.sin(angle) * r0 * (0.55 + Math.random() * 0.4),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        len: 8 + Math.random() * 18,
        angle: angle + (Math.random() - 0.5) * 0.6,
        spin: (Math.random() - 0.5) * 2.4,
        life: 1.0,
        rgb,
      });
    }
  }

  function drawInterrogatorScene(cx, cy) {
    const lean = interrogation.smoothRead * 0.2 + interrogation.smoothPress * 0.24;
    const urgency = interrogation.smoothUrgency;
    const scale = 1 + lean + heartbeatPulse * 0.04;
    const baseR = Math.max(76, Math.min(138, Math.min(width, height) * 0.16)) * scale;

    // 1) Overhead banker's-lamp light cone falling onto the center desk
    ctx.save();
    const cone = ctx.createLinearGradient(cx, 0, cx, height * 0.92);
    cone.addColorStop(0, rgba(PARCHMENT, 0.14 + urgency * 0.05));
    cone.addColorStop(0.55, rgba(PARCHMENT, 0.05));
    cone.addColorStop(1, rgba(PARCHMENT, 0));
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(cx - Math.min(width * 0.18, 170), 0);
    ctx.lineTo(cx + Math.min(width * 0.18, 170), 0);
    ctx.lineTo(cx + Math.min(width * 0.52, 540), height);
    ctx.lineTo(cx - Math.min(width * 0.52, 540), height);
    ctx.closePath();
    ctx.fill();

    // Subtle tabletop horizon hairline
    ctx.strokeStyle = rgba(PARCHMENT, 0.12);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.26);
    ctx.lineTo(width, height * 0.26);
    ctx.stroke();

    // 2) Twin poised geometric arch / gaze rings tracking cursor/hovered card
    const gazeX = (focus.active ? (focus.smoothX - 0.5) * 2 : pointer.x) * 22;
    const gazeY = (focus.active ? (focus.smoothY - 0.4) * 1.6 : pointer.y) * 11;
    const eyeSpan = baseR * 0.88;
    const eyeOpen = Math.max(0.24, 0.52 - urgency * 0.24 - interrogation.smoothPress * 0.16);

    // Outer calibrated compass arc (light parchment ink on warm dark backdrop)
    ctx.strokeStyle = rgba(
      interrogation.smoothPress > 0.2 || urgency > 0.55 ? VERMILION : PARCHMENT,
      0.24 + interrogation.smoothRead * 0.14
    );
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 1.24, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 1.24, Math.PI * 1.14, Math.PI * 1.86);
    ctx.stroke();

    // Progress arc reflecting real `readPct`
    const readSweep = Math.PI * 2 * Math.max(0.05, interrogation.smoothRead);
    ctx.strokeStyle = rgba(VERMILION, 0.42 + interrogation.smoothPress * 0.25);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 1.08, -Math.PI / 2, -Math.PI / 2 + readSweep);
    ctx.stroke();

    // Minimalist watching iris arch
    ctx.strokeStyle = rgba(PARCHMENT, 0.34);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - eyeSpan, cy);
    ctx.quadraticCurveTo(cx, cy - eyeSpan * eyeOpen, cx + eyeSpan, cy);
    ctx.quadraticCurveTo(cx, cy + eyeSpan * eyeOpen, cx - eyeSpan, cy);
    ctx.stroke();

    // Dual inner tracking rings
    const irisR = Math.max(12, 18 + interrogation.smoothRead * 12 + heartbeatPulse * 4);
    ctx.strokeStyle = rgba(
      urgency > 0.5 || interrogation.smoothPress > 0.2 ? VERMILION : PARCHMENT,
      0.42 + urgency * 0.24
    );
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx + gazeX * 0.72, cy + gazeY * 0.6, irisR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = rgba(
      interrogation.smoothPress > 0.2 || urgency > 0.48 ? VERMILION : PARCHMENT,
      0.56
    );
    ctx.beginPath();
    ctx.arc(cx + gazeX * 0.85, cy + gazeY * 0.68, 4.2 + interrogation.smoothRead * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Stamp ripple & press alert waves
    if (stampPulse > 0.02) {
      const sr = baseR * (0.45 + (1 - stampPulse) * 1.9);
      ctx.strokeStyle = rgba(VERMILION, stampPulse * 0.52);
      ctx.lineWidth = 2.0 * stampPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (pressAlertPulse > 0.02) {
      const pr1 = baseR * (0.35 + (1 - pressAlertPulse) * 1.5);
      const pr2 = baseR * (0.55 + (1 - pressAlertPulse) * 2.15);
      ctx.strokeStyle = rgba(VERMILION, pressAlertPulse * 0.65);
      ctx.lineWidth = 1.8 * pressAlertPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, pr1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(PARCHMENT, pressAlertPulse * 0.32);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, pr2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawCompassRings(cx, cy, radius, fracture) {
    const baseAlpha = current.presence;
    const pulseExpand = heartbeatPulse * 14 - caughtPulse * 18;
    const outerR = Math.max(40, radius * (1.16 + current.entropy * 0.08) + pulseExpand);
    const midR = Math.max(32, radius * (0.94 - current.confidence * 0.05) + pulseExpand * 0.5);
    const innerR = Math.max(18, radius * (0.45 + (1 - current.confidence) * 0.08));

    ctx.save();
    ctx.strokeStyle = rgba(RULE, 0.4 * baseAlpha);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();

    const diag = Math.max(width, height) * 0.75;
    ctx.strokeStyle = rgba(GRAPHITE, 0.075 * baseAlpha);
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.moveTo(cx - diag, cy - diag * 0.58);
    ctx.lineTo(cx + diag, cy + diag * 0.58);
    ctx.moveTo(cx - diag, cy + diag * 0.58);
    ctx.lineTo(cx + diag, cy - diag * 0.58);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const arcCount = fracture > 0.04 ? 14 : 6;
    const slowRot = time * (0.018 + current.tension * 0.03);
    ctx.save();
    ctx.lineWidth = 0.85 + heartbeatPulse * 0.45;
    for (let i = 0; i < arcCount; i += 1) {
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
        caughtPulse > 0.12
          ? rgba(VERMILION, (0.24 + caughtPulse * 0.42) * baseAlpha)
          : outsmartPulse > 0.12 && i % 2 === 0
            ? rgba(VERDIGRIS, (0.2 + outsmartPulse * 0.36) * baseAlpha)
            : fracture > 0.25 && i % 3 === 0
              ? rgba(VERMILION, (0.22 + fracture * 0.28) * baseAlpha)
              : rgba(INK, (0.12 + current.confidence * 0.08) * baseAlpha);
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, Math.max(20, outerR + radialShift), start, end);
      ctx.stroke();
    }
    ctx.restore();

    const ticks = 72;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-time * (0.012 + current.tension * 0.014));
    for (let i = 0; i < ticks; i += 1) {
      const angle = (i / ticks) * Math.PI * 2;
      const isCardinal = i % 18 === 0;
      const isMajor = i % 6 === 0;
      const len = isCardinal ? 16 : isMajor ? 9 : 4.5;
      const jitter = fracture > 0.05 ? seededOffset(i, surprisePhase) * fracture * 12 : 0;
      const r0 = midR + jitter;
      const r1 = r0 + len + caughtPulse * (isMajor ? 9 : 4);
      ctx.strokeStyle = isCardinal
        ? rgba(VERMILION, (0.26 + current.tension * 0.22 + caughtPulse * 0.35) * baseAlpha)
        : isMajor
          ? rgba(INK, 0.17 * baseAlpha)
          : rgba(GRAPHITE, 0.09 * baseAlpha);
      ctx.lineWidth = isCardinal ? 1.2 : 0.7;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * r0, Math.sin(angle) * r0);
      ctx.lineTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = rgba(
      current.trust >= current.tension ? VERDIGRIS : VERMILION,
      (0.18 + Math.abs(current.trust - current.tension) * 0.16) * baseAlpha
    );
    ctx.lineWidth = 0.9;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const confStart = -Math.PI / 2;
    const confSpan = Math.PI * 2 * Math.max(0.08, current.confidence);
    ctx.strokeStyle = rgba(VERDIGRIS, (0.24 + current.confidence * 0.22) * baseAlpha);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR + 6, confStart, confStart + confSpan);
    ctx.stroke();

    const lookX = (focus.active ? (focus.smoothX - 0.5) * 2 : pointer.x) * 8.5;
    const lookY = (focus.active ? (focus.smoothY - 0.5) * 2 : pointer.y) * 6.5;
    const eyeW = 24 + current.tension * 6 + heartbeatPulse * 4;
    const eyeH = 10 + current.tension * 7 + caughtPulse * 4;

    ctx.strokeStyle = rgba(INK, (0.19 + current.tension * 0.16) * baseAlpha);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - eyeW, cy);
    ctx.quadraticCurveTo(cx, cy - eyeH, cx + eyeW, cy);
    ctx.quadraticCurveTo(cx, cy + eyeH, cx - eyeW, cy);
    ctx.stroke();

    const irisR = Math.max(3.6, 5.2 + current.confidence * 2.8 + heartbeatPulse * 2);
    ctx.strokeStyle = rgba(
      caughtPulse > 0.1 ? VERMILION : outsmartPulse > 0.1 ? VERDIGRIS : INK,
      (0.28 + current.confidence * 0.18 + caughtPulse * 0.4) * baseAlpha
    );
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(cx + lookX, cy + lookY, irisR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = rgba(
      caughtPulse > 0.1 || current.tension > 0.62 ? VERMILION : INK,
      (0.32 + current.tension * 0.2) * baseAlpha
    );
    ctx.beginPath();
    ctx.arc(cx + lookX, cy + lookY, 2.3 + heartbeatPulse * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLissajous(cx, cy, radius, fracture) {
    const baseAlpha = current.presence;
    const samples = 240;

    const freqX = 2 + current.entropy * 1.45;
    const freqY = 3 + current.tension * 1.85;
    const drift = time * (0.16 + current.tension * 0.26 + current.entropy * 0.12);
    const phaseBase = drift + current.trust * 1.1 + pointer.energy * 0.55;
    const ampX = radius * (0.86 + current.tension * 0.08 + heartbeatPulse * 0.05);
    const ampY = radius * (0.76 + (1 - current.trust) * 0.12 + heartbeatPulse * 0.05);

    const layers = [
      { rgb: INK, alpha: (0.17 + current.confidence * 0.08) * baseAlpha, width: 1.05, phaseShift: 0, scale: 1 },
      { rgb: VERDIGRIS, alpha: (0.11 + current.trust * 0.16 + outsmartPulse * 0.34) * baseAlpha, width: 0.85 + outsmartPulse * 0.6, phaseShift: 0.24 - current.trust * 0.12, scale: 0.94 + outsmartPulse * 0.06 },
      { rgb: VERMILION, alpha: (0.09 + current.tension * 0.18 + fracture * 0.32 + caughtPulse * 0.32) * baseAlpha, width: 0.85 + fracture * 0.45 + caughtPulse * 0.5, phaseShift: -0.28 - current.tension * 0.2, scale: 1.03 + fracture * 0.08 - caughtPulse * 0.08 },
    ];

    for (let l = 0; l < layers.length; l += 1) {
      const layer = layers[l];
      ctx.save();
      ctx.strokeStyle = rgba(layer.rgb, layer.alpha);
      ctx.lineWidth = layer.width;
      ctx.beginPath();

      for (let i = 0; i <= samples; i += 1) {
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

    const beadRadius = radius * 0.94;
    ctx.save();
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + time * 0.045 * (i % 2 === 0 ? 1 : -0.7);
      const breath = Math.sin(time * 0.9 + i * 0.85) * (3 + current.entropy * 6);
      const r = beadRadius + breath + fracture * seededOffset(i, surprisePhase) * 26 - caughtPulse * 12;
      const bx = cx + Math.cos(a) * r + pointer.x * 6;
      const by = cy + Math.sin(a) * r + pointer.y * 6;

      ctx.fillStyle =
        i % 3 === 0
          ? rgba(VERMILION, (0.2 + current.tension * 0.25 + caughtPulse * 0.3) * baseAlpha)
          : i % 3 === 1
            ? rgba(VERDIGRIS, (0.18 + current.trust * 0.24 + outsmartPulse * 0.3) * baseAlpha)
            : rgba(INK, 0.22 * baseAlpha);
      ctx.beginPath();
      ctx.arc(bx, by, i % 4 === 0 ? 2.5 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWatchingTether(cx, cy) {
    if (focus.alpha <= 0.015 || currentAct === 'prologue' || currentAct === 'monograph') return;
    const tx = focus.smoothX * width;
    const ty = focus.smoothY * height;
    const dist = Math.hypot(tx - cx, ty - cy);
    if (dist < 40) return;

    const midX = (cx + tx) / 2 + Math.sin(time * 0.9) * 18;
    const midY = (cy + ty) / 2 - 22;
    const isInt = currentAct === 'interrogation';

    ctx.save();
    ctx.strokeStyle = rgba(
      focus.active ? VERMILION : isInt ? PARCHMENT : GRAPHITE,
      focus.alpha * (focus.active ? 0.24 : 0.1)
    );
    ctx.lineWidth = focus.active ? 0.95 : 0.65;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(midX, midY, tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = rgba(VERMILION, focus.alpha * 0.28);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(tx, ty, 6 + Math.sin(time * 3.5) * 1.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawReactiveWaves(cx, cy, radius, fracture) {
    const baseAlpha = current.presence;

    if (fracture > 0.02) {
      const expand = 1 - fracture;
      const waveR = radius * (0.28 + expand * 1.45);
      ctx.save();
      ctx.strokeStyle = rgba(VERMILION, fracture * 0.42 * baseAlpha);
      ctx.lineWidth = 1.4 * fracture;
      ctx.beginPath();
      ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (caughtPulse > 0.02) {
      const shrinkR = radius * (0.34 + caughtPulse * 1.15);
      ctx.save();
      ctx.strokeStyle = rgba(VERMILION, caughtPulse * 0.58 * baseAlpha);
      ctx.lineWidth = 2.0 * caughtPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, shrinkR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (shrinkR - 14), cy + Math.sin(a) * (shrinkR - 14));
        ctx.lineTo(cx + Math.cos(a) * (shrinkR + 12), cy + Math.sin(a) * (shrinkR + 12));
        ctx.stroke();
      }
      ctx.restore();
    }

    if (outsmartPulse > 0.02) {
      const expandR = radius * (0.35 + (1 - outsmartPulse) * 1.55);
      ctx.save();
      ctx.strokeStyle = rgba(VERDIGRIS, outsmartPulse * 0.56 * baseAlpha);
      ctx.lineWidth = 1.8 * outsmartPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, expandR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (bluffPulse > 0.02) {
      const rOuter = radius * (0.45 + (1 - bluffPulse) * 1.35);
      const rInner = radius * (0.28 + (1 - bluffPulse) * 0.85);
      ctx.save();
      ctx.strokeStyle = rgba(VERMILION, bluffPulse * 0.5 * baseAlpha);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = rgba(INK, bluffPulse * 0.45 * baseAlpha);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (heartbeatPulse > 0.02) {
      const hr = radius * (0.5 + (1 - heartbeatPulse) * 0.65);
      ctx.save();
      ctx.strokeStyle = rgba(VERMILION, heartbeatPulse * 0.25 * baseAlpha);
      ctx.lineWidth = 1.2 * heartbeatPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, hr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (shards.length > 0) {
      ctx.save();
      for (const s of shards) {
        ctx.strokeStyle = rgba(s.rgb, s.life * 0.55);
        ctx.lineWidth = 1.25 * s.life;
        ctx.beginPath();
        ctx.moveTo(s.x - Math.cos(s.angle) * s.len * 0.5, s.y - Math.sin(s.angle) * s.len * 0.5);
        ctx.lineTo(s.x + Math.cos(s.angle) * s.len * 0.5, s.y + Math.sin(s.angle) * s.len * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, width, height);

    const cx = width * current.anchorX + pointer.x * 16;
    const cy = height * current.anchorY + pointer.y * 12;
    const minDim = Math.min(width, height);
    const radius = Math.max(120, Math.min(315, minDim * 0.34));
    const fracture = Math.max(0, Math.min(1, surprisePulse + current.surprise * 0.28));

    if (currentAct === 'interrogation') {
      drawInterrogatorScene(cx, cy);
      drawWatchingTether(cx, cy);
      return;
    }

    drawCompassRings(cx, cy, radius, fracture);
    drawLissajous(cx, cy, radius, fracture);
    drawWatchingTether(cx, cy);
    drawReactiveWaves(cx, cy, radius, fracture);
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

    const smooth = 1 - Math.exp(-dt * 2.8);
    current.tension = lerp(current.tension, target.tension, smooth);
    current.trust = lerp(current.trust, target.trust, smooth);
    current.entropy = lerp(current.entropy, target.entropy, smooth);
    current.surprise = lerp(current.surprise, target.surprise, smooth);
    current.confidence = lerp(current.confidence, target.confidence, smooth);
    current.anchorX = lerp(current.anchorX, target.anchorX, 1 - Math.exp(-dt * 2.1));
    current.anchorY = lerp(current.anchorY, target.anchorY, 1 - Math.exp(-dt * 2.1));
    current.presence = lerp(current.presence, target.presence, 1 - Math.exp(-dt * 2.4));

    interrogation.smoothRead = lerp(interrogation.smoothRead, interrogation.readPct, 1 - Math.exp(-dt * 3.0));
    interrogation.smoothUrgency = lerp(interrogation.smoothUrgency, interrogation.urgency, 1 - Math.exp(-dt * 4.2));
    interrogation.smoothPress = lerp(interrogation.smoothPress, interrogation.pressActive ? 1 : 0, 1 - Math.exp(-dt * 4.5));

    const pSmooth = 1 - Math.exp(-dt * 4.5);
    pointer.x = lerp(pointer.x, pointer.targetX, pSmooth);
    pointer.y = lerp(pointer.y, pointer.targetY, pSmooth);
    pointer.energy *= Math.exp(-dt * 3.2);

    const targetFX = focus.active ? focus.x : pointer.clientX !== null ? pointer.clientX / width : 0.5;
    const targetFY = focus.active ? focus.y : pointer.clientY !== null ? pointer.clientY / height : 0.5;
    focus.smoothX = lerp(focus.smoothX, targetFX, 1 - Math.exp(-dt * 5.2));
    focus.smoothY = lerp(focus.smoothY, targetFY, 1 - Math.exp(-dt * 5.2));
    focus.alpha = lerp(focus.alpha, focus.active ? 1.0 : pointer.clientX !== null ? 0.35 : 0.0, 1 - Math.exp(-dt * 4.2));

    surprisePulse = surprisePulse > 0.004 ? surprisePulse * Math.exp(-dt * 1.65) : 0;
    caughtPulse = caughtPulse > 0.004 ? caughtPulse * Math.exp(-dt * 1.45) : 0;
    outsmartPulse = outsmartPulse > 0.004 ? outsmartPulse * Math.exp(-dt * 1.35) : 0;
    bluffPulse = bluffPulse > 0.004 ? bluffPulse * Math.exp(-dt * 1.25) : 0;
    heartbeatPulse = heartbeatPulse > 0.004 ? heartbeatPulse * Math.exp(-dt * 2.4) : 0;
    stampPulse = stampPulse > 0.004 ? stampPulse * Math.exp(-dt * 2.0) : 0;
    pressAlertPulse = pressAlertPulse > 0.004 ? pressAlertPulse * Math.exp(-dt * 1.6) : 0;

    for (let i = shards.length - 1; i >= 0; i -= 1) {
      const s = shards[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-dt * 2.2);
      s.vy *= Math.exp(-dt * 2.2);
      s.angle += s.spin * dt;
      s.life -= dt * 1.05;
      if (s.life <= 0.02) shards.splice(i, 1);
    }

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
    pointer.clientX = event.clientX;
    pointer.clientY = event.clientY;
    const nx = (event.clientX / width - 0.5) * 2;
    const ny = (event.clientY / height - 0.5) * 2;
    pointer.targetX = Math.max(-1, Math.min(1, nx));
    pointer.targetY = Math.max(-1, Math.min(1, ny));

    if (pointer.lastClientX !== null && pointer.lastClientY !== null) {
      const speed = Math.hypot(event.clientX - pointer.lastClientX, event.clientY - pointer.lastClientY);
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
      Object.assign(current, target);
      interrogation.smoothRead = interrogation.readPct;
      interrogation.smoothUrgency = interrogation.urgency;
      interrogation.smoothPress = interrogation.pressActive ? 1 : 0;
      surprisePulse = caughtPulse = outsmartPulse = bluffPulse = heartbeatPulse = stampPulse = pressAlertPulse = 0;
      shards.length = 0;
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
      if (signals.readPct !== undefined) {
        interrogation.readPct = clamp01(Number(signals.readPct) / 100, interrogation.readPct);
      }
      if (reducedMotion) {
        Object.assign(current, target);
        interrogation.smoothRead = interrogation.readPct;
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
    setInterrogationState({ readPct, urgency, pressActive } = {}) {
      if (readPct !== undefined) {
        const norm = Number(readPct) > 1 ? Number(readPct) / 100 : Number(readPct);
        interrogation.readPct = clamp01(norm, interrogation.readPct);
      }
      if (urgency !== undefined) {
        interrogation.urgency = clamp01(urgency, interrogation.urgency);
      }
      if (pressActive !== undefined) {
        interrogation.pressActive = Boolean(pressActive);
      }
      if (reducedMotion) {
        interrogation.smoothRead = interrogation.readPct;
        interrogation.smoothUrgency = interrogation.urgency;
        interrogation.smoothPress = interrogation.pressActive ? 1 : 0;
        render();
      } else {
        ensureLoop();
      }
    },
    setFocusTarget(xNorm, yNorm) {
      focus.active = true;
      focus.x = clamp01(xNorm, 0.5);
      focus.y = clamp01(yNorm, 0.5);
      ensureLoop();
    },
    clearFocusTarget() {
      focus.active = false;
    },
    triggerSurprise(intensity = 1) {
      if (reducedMotion) return;
      surprisePhase += 1.37;
      surprisePulse = Math.max(surprisePulse, Math.min(1.15, Math.max(0.35, intensity)));
      ensureLoop();
    },
    triggerCaught() {
      if (reducedMotion) return;
      caughtPulse = 1.05;
      heartbeatPulse = Math.max(heartbeatPulse, 0.65);
      ensureLoop();
    },
    triggerOutsmart() {
      if (reducedMotion) return;
      outsmartPulse = 1.05;
      surprisePhase += 0.91;
      surprisePulse = Math.max(surprisePulse, 0.65);
      spawnShards(18, VERDIGRIS, 165);
      ensureLoop();
    },
    triggerBluff() {
      if (reducedMotion) return;
      bluffPulse = 1.1;
      caughtPulse = Math.max(caughtPulse, 0.65);
      spawnShards(14, VERMILION, 145);
      ensureLoop();
    },
    triggerPulse(intensity = 0.7) {
      if (reducedMotion) return;
      heartbeatPulse = Math.max(heartbeatPulse, Math.min(1, Math.max(0.25, intensity)));
      ensureLoop();
    },
    triggerStamp() {
      if (reducedMotion) return;
      stampPulse = 1.0;
      ensureLoop();
    },
    triggerPressAlert() {
      if (reducedMotion) return;
      pressAlertPulse = 1.05;
      heartbeatPulse = Math.max(heartbeatPulse, 0.72);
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
