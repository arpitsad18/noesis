/**
 * NOESIS — Living Geometric Subject & Screening-Room Projector Beam (Canvas 2D)
 *
 * A DPR-scaled archival ink-compass, watching iris aperture, and Lissajous
 * harmonic phase portrait during the main duel. During `act === 'interrogation'`
 * (Room Zero), transforms into a darkened 35mm screening auditorium with a
 * flickering volumetric projector beam, drifting dust motes, exposure-reactive
 * ambiance, restrained twin-point gaze pinpoints behind the screen, shutter
 * blinks, and screen-lift illumination. Respects `prefers-reduced-motion`.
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

function createDustMotes(count = 38) {
  const motes = [];
  for (let i = 0; i < count; i += 1) {
    motes.push({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.012,
      vy: 0.004 + Math.random() * 0.012,
      r: 0.75 + Math.random() * 1.45,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.42,
    });
  }
  return motes;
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
    triggerShutterBlink() {},
    triggerScreenLift() {},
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
    exposure: 0.08,
    smoothExposure: 0.08,
    screenLifted: false,
    smoothLift: 0,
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

  const dust = createDustMotes(40);
  let surprisePulse = 0;
  let surprisePhase = 0;
  let caughtPulse = 0;
  let outsmartPulse = 0;
  let bluffPulse = 0;
  let heartbeatPulse = 0;
  let stampPulse = 0;
  let pressAlertPulse = 0;
  let shutterBlinkPulse = 0;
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
    if (currentAct !== 'interrogation' && currentAct !== 'escape') {
      interrogation.screenLifted = false;
    }
    switch (currentAct) {
      case 'prologue':
        target.anchorX = 0.5;
        target.anchorY = 0.46;
        target.presence = 1.05;
        break;
      case 'interrogation':
      case 'escape':
        target.anchorX = 0.5;
        target.anchorY = 0.36;
        target.presence = 1.0;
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

  function drawScreeningRoom(dt = 0) {
    // Warm sepia-tungsten darkened archival screening room
    const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.42, 60, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    bgGrad.addColorStop(0, '#181410');
    bgGrad.addColorStop(0.55, '#100D0B');
    bgGrad.addColorStop(1, '#090807');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const flicker = reducedMotion
      ? 1.0
      : 0.96 +
        Math.sin(time * 31.3) * 0.015 +
        Math.sin(time * 13.7) * 0.012 +
        Math.cos(time * 5.2) * 0.013;

    // Brief lamp shutter cut during slide change
    const shutterGain = Math.max(0.06, 1 - shutterBlinkPulse * 0.92);
    const exposureBoost = 0.72 + interrogation.smoothExposure * 0.85;
    const beamIntensity = flicker * shutterGain * (0.11 + interrogation.smoothLift * 0.06) * exposureBoost;

    // Diagonal / overhead volumetric 35mm projector beam sweeping onto the screen
    const srcX = width * 0.5 + Math.min(width * 0.24, 240) * 0.14;
    const srcY = height + 40;
    const screenLeft = width * 0.5 - Math.min(width * 0.44, 460);
    const screenRight = width * 0.5 + Math.min(width * 0.44, 460);
    const screenTop = height * 0.09;

    ctx.save();
    const beamGrad = ctx.createLinearGradient(srcX, srcY, width * 0.5, screenTop);
    beamGrad.addColorStop(0, rgba(PARCHMENT, beamIntensity * 0.55));
    beamGrad.addColorStop(0.55, rgba(PARCHMENT, beamIntensity * 0.95));
    beamGrad.addColorStop(1, rgba(PARCHMENT, beamIntensity * 0.35));
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(srcX - 18, srcY);
    ctx.lineTo(srcX + 18, srcY);
    ctx.lineTo(screenRight + 32, screenTop);
    ctx.lineTo(screenLeft - 32, screenTop);
    ctx.closePath();
    ctx.fill();

    // Soft tungsten screen wall spill
    const spill = ctx.createRadialGradient(
      width * 0.5,
      height * 0.4,
      40,
      width * 0.5,
      height * 0.42,
      Math.max(width * 0.42, 340)
    );
    spill.addColorStop(0, rgba(PARCHMENT, (0.14 + interrogation.smoothExposure * 0.06) * shutterGain));
    spill.addColorStop(0.65, rgba(PARCHMENT, 0.032 * shutterGain));
    spill.addColorStop(1, rgba(PARCHMENT, 0));
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, width, height);

    // Subtle floating dust motes catching light inside the projector beam
    for (const m of dust) {
      if (!reducedMotion && dt > 0) {
        m.x += (m.vx + Math.sin(time * 0.4 + m.phase) * 0.004) * dt;
        m.y -= m.vy * dt;
        if (m.y < -0.02) {
          m.y = 1.04;
          m.x = Math.random();
        }
        if (m.x < -0.02) m.x = 1.02;
        if (m.x > 1.02) m.x = -0.02;
      }

      const mx = m.x * width;
      const my = m.y * height;
      const distFromCenter = Math.abs(mx - width * 0.5);
      const beamHalfW = lerp(45, Math.min(width * 0.48, 480), 1 - my / Math.max(1, height));
      if (distFromCenter > beamHalfW + 80) continue;

      const beamFade = Math.max(0, 1 - distFromCenter / (beamHalfW + 80));
      const twinkle = 0.72 + Math.sin(time * 2.1 + m.phase) * 0.28;
      ctx.fillStyle = rgba(PARCHMENT, m.alpha * beamFade * twinkle * shutterGain * (0.65 + interrogation.smoothExposure * 0.75));
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Abstract optical lens calibration ring & hairline crosshair behind screen
    const lensAlpha =
      (0.08 +
        interrogation.smoothExposure * 0.2 +
        interrogation.smoothRead * 0.16 +
        interrogation.smoothPress * 0.24 +
        interrogation.smoothUrgency * 0.14 +
        interrogation.smoothLift * 0.22) *
      shutterGain;
    const lx = width * 0.5 + (focus.active ? (focus.smoothX - 0.5) * 14 : pointer.x * 7);
    const ly = height * (interrogation.screenLifted ? 0.15 : 0.12) + (focus.active ? (focus.smoothY - 0.4) * 5 : pointer.y * 3);
    const lensR = 18 + interrogation.smoothRead * 9 + interrogation.smoothLift * 6 - interrogation.smoothUrgency * 4;
    const lensRGB =
      interrogation.smoothPress > 0.25 || interrogation.smoothUrgency > 0.62 ? VERMILION : PARCHMENT;

    ctx.strokeStyle = rgba(lensRGB, Math.min(0.62, lensAlpha));
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(lx, ly, lensR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = rgba(PARCHMENT, Math.min(0.32, lensAlpha * 0.72));
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(lx - lensR - 14, ly);
    ctx.lineTo(lx - lensR + 4, ly);
    ctx.moveTo(lx + lensR - 4, ly);
    ctx.lineTo(lx + lensR + 14, ly);
    ctx.moveTo(lx, ly - lensR - 8);
    ctx.lineTo(lx, ly - lensR + 3);
    ctx.moveTo(lx, ly + lensR - 3);
    ctx.lineTo(lx, ly + lensR + 8);
    ctx.stroke();

    ctx.fillStyle = rgba(lensRGB, Math.min(0.75, lensAlpha * 1.15));
    ctx.beginPath();
    ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Subtle stamp ripple in the auditorium dust when a slide stamps
    if (stampPulse > 0.02) {
      const sr = 60 + (1 - stampPulse) * Math.min(width, height) * 0.42;
      ctx.strokeStyle = rgba(VERMILION, stampPulse * 0.35);
      ctx.lineWidth = 1.4 * stampPulse;
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.44, sr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Press-probe interrupt subtle dim-ring pulse
    if (pressAlertPulse > 0.02) {
      const pr = 90 + (1 - pressAlertPulse) * Math.min(width, height) * 0.48;
      ctx.strokeStyle = rgba(VERMILION, pressAlertPulse * 0.55);
      ctx.lineWidth = 1.8 * pressAlertPulse;
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.4, pr, 0, Math.PI * 2);
      ctx.stroke();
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
    if (focus.alpha <= 0.015 || currentAct === 'prologue' || currentAct === 'monograph' || currentAct === 'interrogation') return;
    const tx = focus.smoothX * width;
    const ty = focus.smoothY * height;
    const dist = Math.hypot(tx - cx, ty - cy);
    if (dist < 40) return;

    const midX = (cx + tx) / 2 + Math.sin(time * 0.9) * 18;
    const midY = (cy + ty) / 2 - 22;

    ctx.save();
    ctx.strokeStyle = rgba(focus.active ? VERMILION : GRAPHITE, focus.alpha * (focus.active ? 0.24 : 0.1));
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

  function render(dt = 0) {
    ctx.clearRect(0, 0, width, height);

    if (currentAct === 'interrogation' || currentAct === 'escape') {
      drawScreeningRoom(dt);
      return;
    }

    const cx = width * current.anchorX + pointer.x * 16;
    const cy = height * current.anchorY + pointer.y * 12;
    const minDim = Math.min(width, height);
    const radius = Math.max(120, Math.min(315, minDim * 0.34));
    const fracture = Math.max(0, Math.min(1, surprisePulse + current.surprise * 0.28));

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
    interrogation.smoothExposure = lerp(interrogation.smoothExposure, interrogation.exposure, 1 - Math.exp(-dt * 5.0));
    interrogation.smoothLift = lerp(interrogation.smoothLift, interrogation.screenLifted ? 1 : 0, 1 - Math.exp(-dt * 2.6));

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
    shutterBlinkPulse = shutterBlinkPulse > 0.01 ? shutterBlinkPulse * Math.exp(-dt * 12.0) : 0;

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

    render(dt);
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
      interrogation.smoothExposure = interrogation.exposure;
      interrogation.smoothLift = interrogation.screenLifted ? 1 : 0;
      surprisePulse = caughtPulse = outsmartPulse = bluffPulse = heartbeatPulse = stampPulse = pressAlertPulse = shutterBlinkPulse = 0;
      shards.length = 0;
      render(0);
    } else {
      ensureLoop();
    }
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  reducedMotionQuery?.addEventListener?.('change', handleReducedMotionChange);

  resize();
  render(0);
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
        render(0);
      }
    },
    setAct(act) {
      updateAnchorForAct(act);
      if (reducedMotion) {
        current.anchorX = target.anchorX;
        current.anchorY = target.anchorY;
        current.presence = target.presence;
        render(0);
      }
    },
    setInterrogationState({ readPct, urgency, pressActive, exposure, screenLifted } = {}) {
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
      if (exposure !== undefined) {
        interrogation.exposure = clamp01(exposure, interrogation.exposure);
      }
      if (screenLifted !== undefined) {
        interrogation.screenLifted = Boolean(screenLifted);
      }
      if (reducedMotion) {
        interrogation.smoothRead = interrogation.readPct;
        interrogation.smoothUrgency = interrogation.urgency;
        interrogation.smoothPress = interrogation.pressActive ? 1 : 0;
        interrogation.smoothExposure = interrogation.exposure;
        interrogation.smoothLift = interrogation.screenLifted ? 1 : 0;
        render(0);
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
    triggerShutterBlink() {
      if (reducedMotion) return;
      shutterBlinkPulse = 1.0;
      ensureLoop();
    },
    triggerScreenLift() {
      interrogation.screenLifted = true;
      if (reducedMotion) {
        interrogation.smoothLift = 1;
        render(0);
        return;
      }
      stampPulse = Math.max(stampPulse, 0.75);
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
