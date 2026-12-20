/**
 * NOESIS — Room Zero: 35mm Slide-Projector Screening Room UI
 *
 * Darkened auditorium aesthetic inspired by analog slide projection:
 * Slide 00 dark-plate intro gate, flickering beaded silver screen, stark
 * black pareidolia/optical exposure plates with live `LAMP EXPOSURE` dial,
 * shutter-blink transitions, timed filament instinct wires, spotlight press
 * interrupts, bottom-slat ink punches, and a physical pull-cord roller screen
 * that retracts upward to reveal the Cold Read dossier behind the screen.
 */

import { escapeHtml } from './glassbox.js';

const SLIDE_WHISPERS = Object.freeze([
  'A quiet doorway.',
  'It widens when you stare.',
  'True center, faint drift.',
  'The hall tilts slightly left.',
  'Three rings out of phase.',
  'A split horizon arc.',
  'One square left blank.',
]);

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isDrawerOpen() {
  return document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false';
}

function tempoClass(tempoTag) {
  const t = String(tempoTag || '').toUpperCase();
  if (t === 'REFLEX') return 'is-reflex';
  if (t === 'GUARDED') return 'is-guarded';
  if (t === 'FROZEN') return 'is-frozen';
  return '';
}

function renderStampsTray(stamps) {
  const list = Array.isArray(stamps) ? stamps : [];
  return `
    <div class="dossier-tray" aria-label="Collected profile stamps">
      ${list.map((s) => `<span class="dossier-stamp">${escapeHtml(s)}</span>`).join('')}
    </div>
  `;
}

/**
 * Draws a minimalist optical / pareidolia dark plate on Canvas 2D.
 * Nearly pure matte black at default exposure (0.08); raising the
 * `LAMP EXPOSURE` dial reveals faint buried archival geometry.
 */
function drawDarkPlate(canvas, motifIndex = 0, exposure = 0.08) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(120, Math.round(rect.width || 220));
  const cssH = Math.max(110, Math.round(rect.height || 168));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const e = Math.max(0, Math.min(1, Number(exposure) || 0));
  // Subtle ambient lift across the black canvas as lamp exposure climbs
  const baseL = Math.round(8 + e * 24);
  ctx.fillStyle = `rgb(${baseL}, ${baseL}, ${baseL + 2})`;
  ctx.fillRect(0, 0, cssW, cssH);

  // Reserve bottom strip so optical linework never collides with caption text
  const captionReserve = 28;
  const maxY = Math.max(70, cssH - captionReserve);
  const cx = cssW / 2;
  const cy = maxY / 2;
  const vig = ctx.createRadialGradient(cx, cy, cssW * 0.08, cx, cy, cssW * 0.72);
  vig.addColorStop(0, `rgba(244, 238, 224, ${(0.015 + e * 0.11).toFixed(3)})`);
  vig.addColorStop(1, `rgba(0, 0, 0, ${(0.48 - e * 0.2).toFixed(3)})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, cssW, cssH);

  // Buried geometric optical linework (invisible/barely felt at low exposure)
  const alpha = Math.min(0.88, Math.pow(e, 1.35) * 0.92 + 0.014);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, cssW, maxY);
  ctx.clip();
  ctx.strokeStyle = `rgba(232, 225, 210, ${alpha.toFixed(3)})`;
  ctx.fillStyle = `rgba(232, 225, 210, ${(alpha * 0.85).toFixed(3)})`;
  ctx.lineWidth = 1.05;

  const motif = Math.abs(Math.floor(motifIndex)) % 7;
  if (motif === 0) {
    // Intro: stark minimalist doorway arch + faint horizon
    const dw = cssW * 0.26;
    const dh = maxY * 0.62;
    const topY = cy - dh / 2;
    ctx.strokeRect(cx - dw / 2, topY, dw, dh);
    ctx.beginPath();
    ctx.moveTo(cx - cssW * 0.4, topY + dh);
    ctx.lineTo(cx + cssW * 0.4, topY + dh);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - dh * 0.08, 3.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 1) {
    // Concentric optical eye aperture
    ctx.beginPath();
    ctx.ellipse(cx, cy, cssW * 0.3, maxY * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, maxY * 0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 2) {
    // Minimalist archival compass crosshair and concentric arc
    ctx.strokeRect(cx - cssW * 0.32, cy - maxY * 0.36, cssW * 0.64, maxY * 0.72);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(cssW, maxY) * 0.22, 0.25, Math.PI * 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy);
    ctx.lineTo(cx + 14, cy);
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx, cy + 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 3) {
    // Tilted corridor perspective lines bounded cleanly above caption strip
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cx - 24, cy - 18);
    ctx.moveTo(cssW, 0);
    ctx.lineTo(cx + 22, cy - 20);
    ctx.moveTo(0, maxY);
    ctx.lineTo(cx - 24, cy + 18);
    ctx.moveTo(cssW, maxY);
    ctx.lineTo(cx + 22, cy + 14);
    ctx.stroke();
    ctx.strokeRect(cx - 24, cy - 18, 46, 36);
  } else if (motif === 4) {
    // Phase-shifted nested circles
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.arc(cx + i * 9, cy + i * 2, maxY * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (motif === 5) {
    // Split horizon slit
    ctx.beginPath();
    ctx.moveTo(cx - cssW * 0.38, cy);
    ctx.lineTo(cx + cssW * 0.38, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, maxY * 0.24, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, maxY * 0.17, 0, Math.PI);
    ctx.stroke();
  } else {
    // Fine hairline grid with one missing square
    const cols = 4;
    const rows = 3;
    const gw = cssW * 0.58;
    const gh = maxY * 0.68;
    const cw = gw / cols;
    const ch = gh / rows;
    const sx = cx - gw / 2;
    const sy = cy - gh / 2;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (r === 1 && c === 2) continue;
        ctx.strokeRect(sx + c * cw + 2, sy + r * ch + 2, cw - 4, ch - 4);
      }
    }
  }

  ctx.restore();

  // Subtle faint red edge mark when exposure pushes past threshold
  if (e >= 0.58) {
    ctx.strokeStyle = `rgba(200, 75, 49, ${((e - 0.55) * 0.65).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.strokeRect(6, 6, cssW - 12, maxY - 12);
  }
}

function renderProjectorChrome({ innerHtml, exposure, showPullReady = false, pullLabel = 'Pull at end of reel', showSkip = true, introClickable = false, isRetracting = false }) {
  const expPct = Math.round(exposure * 100);
  return `
    <section class="projector-room view-enter" aria-label="Room Zero — 35mm Screening Room">
      <div class="projector-assembly">
        <div class="projector-roller" aria-hidden="true"></div>
        <div class="projector-screen-wrap">
          <div class="projector-screen-frame${introClickable ? ' is-clickable' : ''}${isRetracting ? ' is-retracting' : ''}" id="proj-screen-frame">
            <div class="projector-flicker">
              ${innerHtml}
            </div>
            <div class="projector-shutter" id="proj-shutter" aria-hidden="true"></div>
          </div>
          <div class="projector-bottom-slat" aria-hidden="true"></div>
          <div class="projector-pull-cord${showPullReady ? ' is-ready' : ''}" id="proj-pull-cord">
            <button
              type="button"
              class="pull-ring${showPullReady ? ' is-ready' : ''}"
              data-action="${showPullReady ? 'pull-reveal' : 'pull-tease'}"
              aria-label="${showPullReady ? 'Pull screen up to reveal behind the screen' : 'Projector screen pull ring'}"
            ></button>
            <span class="pull-label${showPullReady ? ' is-ready' : ''}">${escapeHtml(pullLabel)}</span>
          </div>
        </div>
      </div>

      <div class="exposure-bar">
        <label class="exposure-control" for="lamp-exposure-slider">
          <span>Lamp Exposure</span>
          <input
            id="lamp-exposure-slider"
            class="exposure-slider"
            type="range"
            min="0"
            max="100"
            value="${expPct}"
            aria-label="Adjust projector lamp exposure on the dark plate"
          />
          <span class="exposure-value" id="lamp-exposure-value">${expPct}%</span>
        </label>
        ${
          showSkip
            ? `<button type="button" class="interrogation-skip" data-action="skip-interrogation">Skip straight to the duel</button>`
            : ''
        }
      </div>
    </section>
  `;
}

/**
 * Renders the active Room Zero slide inside the clickable 35mm projector screen.
 */
export function renderInterrogation(container, state, handlers = {}) {
  if (!container || !state?.currentQuestion) return () => {};

  const {
    onAnswer,
    onSkip,
    onSlideClack,
    onShutterBlink,
    onPressAlert,
    onStamp,
    onUrgencyTick,
    onExposurePeek,
    onCardFocus,
    onCardBlur,
    onHoverReversal,
    onInterrogationUpdate,
    showIntroGate = false,
    initialExposure = 0.08,
    onExposureChange,
  } = handlers;

  const q = state.currentQuestion;
  const deck = state.deck || {};
  const qNum = Number(state.index ?? 0) + 1;
  const total = Number(state.total ?? 6);
  const readPct = Math.max(0, Math.min(100, Math.round(Number(state.readPct ?? 12))));
  const options = Array.isArray(q.options) ? q.options : [];
  const isTimed = Boolean(q.timed);
  const timeLimitSec = Math.max(5, Number(q.timeLimitSec || 8));
  const motifIdx = showIntroGate ? 0 : qNum;

  let exposure = Math.max(0, Math.min(1, Number(initialExposure) || 0.08));
  let exposurePeekFired = exposure >= 0.55;
  let phase = showIntroGate ? 'intro' : state.activePress ? 'press' : 'asking';
  let startTime = performance.now();
  let hoverChanges = 0;
  let lastHoveredId = null;
  let reversalWhispered = false;
  let pendingPress = state.activePress ? state.activePress.press : null;
  let pendingOptionId = state.activePress ? state.activePress.pendingOptionId : null;
  let lastReaction = null;

  let typeTimer = null;
  let typeDone = false;
  let pressureRaf = null;
  let pressureStart = 0;
  let lastTickSec = -1;
  let advanceTimer = null;
  let shutterTimer = null;
  let destroyed = false;
  const tiltCleanups = [];

  function fireShutterBlink() {
    onShutterBlink?.();
    if (prefersReducedMotion()) return;
    const el = container.querySelector('#proj-shutter');
    if (!el) return;
    el.classList.remove('is-blinking');
    void el.offsetWidth;
    el.classList.add('is-blinking');
  }

  function redrawPlate() {
    const c = container.querySelector('#slide-plate-canvas');
    if (c) drawDarkPlate(c, phase === 'intro' ? 0 : qNum, exposure);
    const noteEl = container.querySelector('#slide-plate-note');
    if (noteEl) {
      noteEl.textContent =
        exposure >= 0.55
          ? SLIDE_WHISPERS[phase === 'intro' ? 0 : motifIdx]
          : exposure >= 0.28
            ? 'Hold the dial higher.'
            : 'Pure black.';
    }
    onInterrogationUpdate?.({
      urgency: 0,
      readPct: lastReaction?.readPct ?? readPct,
      pressActive: phase === 'press',
      exposure,
    });
  }

  function stopTypewriter(fullText = null) {
    if (typeTimer !== null) {
      window.clearInterval(typeTimer);
      typeTimer = null;
    }
    typeDone = true;
    const promptEl = container.querySelector('.interrogator-prompt');
    const caretEl = container.querySelector('.interrogator-caret');
    if (promptEl && fullText !== null) promptEl.textContent = fullText;
    if (caretEl) caretEl.remove();
  }

  function stopPressure() {
    if (pressureRaf !== null) {
      window.cancelAnimationFrame(pressureRaf);
      pressureRaf = null;
    }
  }

  function clearTilts() {
    while (tiltCleanups.length) {
      const fn = tiltCleanups.pop();
      try {
        fn();
      } catch {
        // Ignore teardown errors.
      }
    }
    onCardBlur?.();
  }

  function attachTilts() {
    clearTilts();
    const reduced = prefersReducedMotion();
    const buttons = [...container.querySelectorAll('.int-option')];
    for (const btn of buttons) {
      const onMove = (event) => {
        const rect = btn.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        if (!reduced) {
          const px = (event.clientX - rect.left) / rect.width - 0.5;
          const py = (event.clientY - rect.top) / rect.height - 0.5;
          btn.style.setProperty('--ry', `${(px * 4.5).toFixed(2)}deg`);
          btn.style.setProperty('--rx', `${(-py * 3.8).toFixed(2)}deg`);
        }
        onCardFocus?.(
          (rect.left + rect.width / 2) / Math.max(1, window.innerWidth),
          (rect.top + rect.height / 2) / Math.max(1, window.innerHeight)
        );
      };
      const onEnter = () => {
        btn.classList.add('is-hovered');
        const id = btn.dataset.optionId;
        if (id && lastHoveredId && lastHoveredId !== id) {
          hoverChanges += 1;
          if (hoverChanges >= 2 && !reversalWhispered) {
            reversalWhispered = true;
            onHoverReversal?.(hoverChanges);
          }
        }
        lastHoveredId = id || lastHoveredId;
      };
      const onLeave = () => {
        btn.classList.remove('is-hovered');
        btn.style.setProperty('--rx', '0deg');
        btn.style.setProperty('--ry', '0deg');
        onCardBlur?.();
      };
      btn.addEventListener('pointermove', onMove, { passive: true });
      btn.addEventListener('pointerenter', onEnter, { passive: true });
      btn.addEventListener('pointerleave', onLeave, { passive: true });
      tiltCleanups.push(() => {
        btn.removeEventListener('pointermove', onMove);
        btn.removeEventListener('pointerenter', onEnter);
        btn.removeEventListener('pointerleave', onLeave);
      });
    }
  }

  function startPressureTimer() {
    if (!isTimed || phase !== 'asking' || destroyed) return;
    const fillEl = container.querySelector('.pressure-bar-fill');
    const readoutEl = container.querySelector('.pressure-readout');
    pressureStart = performance.now();
    lastTickSec = timeLimitSec;

    const tick = (now) => {
      if (destroyed || phase !== 'asking') return;
      const elapsedSec = (now - pressureStart) / 1000;
      const remaining = Math.max(0, timeLimitSec - elapsedSec);
      const frac = remaining / timeLimitSec;
      const urgency = 1 - frac;

      if (fillEl) {
        fillEl.style.width = `${(frac * 100).toFixed(2)}%`;
        fillEl.classList.toggle('is-urgent', frac <= 0.34);
      }
      if (readoutEl) readoutEl.textContent = `${remaining.toFixed(1)}s`;
      onInterrogationUpdate?.({ urgency, readPct, pressActive: false, exposure });

      const whole = Math.ceil(remaining);
      if (whole < lastTickSec && whole >= 1) {
        lastTickSec = whole;
        onUrgencyTick?.(urgency);
      }

      if (remaining <= 0) {
        pressureRaf = null;
        submitChoice(options[0]?.id || '', { timedOut: true });
        return;
      }

      pressureRaf = window.requestAnimationFrame(tick);
    };

    pressureRaf = window.requestAnimationFrame(tick);
  }

  function startTypewriter() {
    if (phase !== 'asking') return;
    if (prefersReducedMotion()) {
      typeDone = true;
      startPressureTimer();
      return;
    }
    const full = String(q.prompt || '');
    let pos = 0;
    typeTimer = window.setInterval(() => {
      if (destroyed) {
        stopTypewriter();
        return;
      }
      pos += 3;
      const el = container.querySelector('.interrogator-prompt');
      if (el) {
        el.innerHTML = `${escapeHtml(full.slice(0, pos))}<span class="interrogator-caret" aria-hidden="true"></span>`;
      }
      if (pos >= full.length) {
        stopTypewriter(full);
        startTime = performance.now();
        startPressureTimer();
      }
    }, 20);
  }

  function skipTypewriterEarly() {
    if (typeDone) return;
    stopTypewriter(q.prompt);
    if (phase === 'asking' && isTimed && pressureRaf === null) {
      startTime = performance.now();
      startPressureTimer();
    }
  }

  function bindExposureSlider() {
    const slider = container.querySelector('#lamp-exposure-slider');
    const valEl = container.querySelector('#lamp-exposure-value');
    if (!slider) return;
    slider.addEventListener('input', () => {
      exposure = Math.max(0, Math.min(1, Number(slider.value) / 100));
      if (valEl) valEl.textContent = `${Math.round(exposure * 100)}%`;
      onExposureChange?.(exposure);
      redrawPlate();
      if (exposure >= 0.55 && !exposurePeekFired) {
        exposurePeekFired = true;
        onExposurePeek?.(exposure);
      }
    });
  }

  function renderSlide() {
    if (destroyed) return;
    const liveRead = lastReaction?.readPct ?? readPct;
    const stampsToShow = lastReaction?.stamps ?? state.stamps;
    const reelCode = String(deck.caseCode || 'REEL 01').replace(/CASE/i, 'REEL');

    const topBarHtml = `
      <div class="desk-case-bar">
        <div class="desk-case-left">
          <span class="desk-case-code">${escapeHtml(reelCode)}</span>
          <span class="desk-case-title">${escapeHtml(deck.title || 'Screening Room')}</span>
        </div>
        <div class="desk-case-right">
          <span class="rec-badge"><span class="rec-dot" aria-hidden="true"></span>LAMP · ${phase === 'intro' ? 'GATE' : `SLIDE ${String(qNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}`}</span>
          <div class="read-meter" aria-label="Model read progress ${liveRead}%">
            <span>READ ${liveRead}%</span>
            <div class="read-meter-wrap"><div class="read-meter-fill" style="width:${liveRead}%;"></div></div>
          </div>
        </div>
      </div>
    `;

    let innerHtml = '';
    if (phase === 'intro') {
      innerHtml = `
        ${topBarHtml}
        <div class="slide-stage">
          <div class="slide-intro-gate">
            <div class="slide-plate" aria-label="Stark dark projection plate">
              <canvas id="slide-plate-canvas"></canvas>
              <span class="slide-plate-note" id="slide-plate-note">Pure black.</span>
            </div>
            <p class="slide-intro-line">Every mind fills a blank screen differently. Click to begin.</p>
            <button type="button" class="btn-primary" data-action="enter-slide-one" style="margin-top:0.2rem;">Project Slide 01</button>
            <span class="slide-intro-cue">Slide 00 · Calibration · Click screen or press Enter</span>
          </div>
        </div>
        ${renderStampsTray(stampsToShow)}
      `;
    } else {
      const optionsHtml = options
        .map((opt, idx) => {
          const isLocked = phase === 'reaction' || phase === 'press' || phase === 'done';
          const isPrevPending = phase === 'revising' && opt.id === pendingOptionId;
          const isChosen = phase === 'reaction' && lastReaction?.optionId === opt.id;
          return `
            <button
              type="button"
              class="int-option${isChosen ? ' is-chosen' : ''}${isLocked || isPrevPending ? ' is-locked' : ''}"
              data-option-id="${escapeHtml(opt.id)}"
              data-key="${idx + 1}"
              ${isLocked || isPrevPending ? 'disabled' : ''}
            >
              <span class="int-option-key">${idx + 1}</span>
              <span class="int-option-label">${escapeHtml(opt.label)}</span>
              ${opt.sub ? `<span class="int-option-sub">${escapeHtml(opt.sub)}</span>` : ''}
            </button>
          `;
        })
        .join('');

      const timedHtml =
        isTimed && phase === 'asking'
          ? `
            <div style="display:flex;align-items:center;gap:0.75rem;margin-top:0.75rem;">
              <div class="pressure-bar-wrap" style="flex:1 1 auto;">
                <div class="pressure-bar-fill" style="width:100%;"></div>
              </div>
              <span class="pressure-readout">${timeLimitSec.toFixed(1)}s</span>
            </div>
          `
          : '';

      const pressHtml =
        phase === 'press' && pendingPress
          ? `
            <div class="press-interrupt-panel" role="alertdialog" aria-label="Projection interrupted">
              <div class="press-eyebrow">Lamp held — think twice</div>
              <p class="press-line">“${escapeHtml(pendingPress.line)}”</p>
              <div class="press-actions">
                <button type="button" class="btn-primary" data-action="press-hold">${escapeHtml(pendingPress.holdLabel || 'Stand by it')} <span class="mono" style="opacity:0.7;font-size:0.72rem;">[H]</span></button>
                <button type="button" class="btn-ghost" data-action="press-revise">${escapeHtml(pendingPress.reviseLabel || 'Revise answer')} <span class="mono" style="opacity:0.7;font-size:0.72rem;">[R]</span></button>
              </div>
            </div>
          `
          : '';

      const reactionHtml =
        phase === 'reaction' && lastReaction
          ? `
            <div class="interrogator-reaction" role="status" aria-live="polite" data-action="advance-now" style="cursor:pointer;">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.3rem;">
                <span class="tempo-tag ${tempoClass(lastReaction.tempoTag)}">${escapeHtml(lastReaction.tempoTag || 'STEADY')}</span>
                <span class="dossier-stamp">${escapeHtml(lastReaction.stamp || 'NOTED')}</span>
              </div>
              <p style="margin:0;font-family:var(--font-display);font-style:italic;font-size:1.14rem;line-height:1.38;color:var(--ink);">
                “${escapeHtml(lastReaction.reaction || 'Noted.')}”
              </p>
              <p class="mono" style="margin:0.42rem 0 0;font-size:0.61rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);">
                Click screen or press Enter for next slide
              </p>
            </div>
          `
          : '';

      const revisingHint =
        phase === 'revising'
          ? `<p class="mono" style="margin:0 0 0.45rem;font-size:0.66rem;letter-spacing:0.1em;text-transform:uppercase;color:var(--vermilion-ink);">Changed your story — pick another slide answer.</p>`
          : '';

      innerHtml = `
        ${topBarHtml}
        <div class="slide-stage">
          <div class="slide-split">
            <div class="slide-plate" aria-label="Dark optical projection plate">
              <canvas id="slide-plate-canvas"></canvas>
              <span class="slide-plate-note" id="slide-plate-note">Pure black.</span>
            </div>
            <div class="interrogator-strip" data-action="finish-type">
              <div class="interrogator-label">${escapeHtml(isTimed ? 'Flash Exposure' : `Slide ${String(qNum).padStart(2, '0')} · ${q.kind || 'Inquiry'}`)}</div>
              <h1 class="interrogator-prompt">${escapeHtml(phase === 'asking' && !typeDone && !prefersReducedMotion() ? '' : q.prompt)}${phase === 'asking' && !typeDone && !prefersReducedMotion() ? '<span class="interrogator-caret" aria-hidden="true"></span>' : ''}</h1>
              ${q.sub ? `<p class="interrogator-sub">${escapeHtml(q.sub)}</p>` : ''}
              ${timedHtml}
            </div>
          </div>

          ${pressHtml}
          ${reactionHtml}
          ${revisingHint}
          ${phase === 'reaction' ? '' : `<div class="interrogation-options">${optionsHtml}</div>`}
        </div>
        ${renderStampsTray(stampsToShow)}
      `;
    }

    container.innerHTML = renderProjectorChrome({
      innerHtml,
      exposure,
      showPullReady: false,
      pullLabel: 'Pull screen after Slide 06',
      showSkip: true,
      introClickable: phase === 'intro' || phase === 'reaction',
    });

    bindExposureSlider();
    redrawPlate();
    attachTilts();
  }

  function advanceIntroToSlideOne() {
    if (phase !== 'intro') return;
    onSlideClack?.();
    fireShutterBlink();
    shutterTimer = window.setTimeout(() => {
      phase = state.activePress ? 'press' : 'asking';
      startTime = performance.now();
      renderSlide();
      startTypewriter();
    }, prefersReducedMotion() ? 0 : 120);
  }

  function advanceAfterReaction() {
    if (phase !== 'reaction') return;
    if (advanceTimer !== null) {
      window.clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    phase = 'done';
    onSlideClack?.();
    fireShutterBlink();
    shutterTimer = window.setTimeout(() => {
      lastReaction?.onAdvance?.();
    }, prefersReducedMotion() ? 0 : 110);
  }

  function submitChoice(optionId, extraMeta = {}) {
    if (phase !== 'asking' && phase !== 'revising' && !extraMeta.resolvedPress) return;
    stopTypewriter(q.prompt);
    stopPressure();
    onSlideClack?.();
    fireShutterBlink();

    const latencyMs = Math.max(80, Math.round(performance.now() - startTime));
    const meta = {
      latencyMs,
      hoverChanges,
      timedOut: Boolean(extraMeta.timedOut),
      resolvedPress: Boolean(extraMeta.resolvedPress),
      pressed: Boolean(extraMeta.pressed || phase === 'revising'),
      revised: Boolean(extraMeta.revised || (phase === 'revising' && optionId !== pendingOptionId)),
      revisedFromId: extraMeta.revisedFromId ?? (phase === 'revising' ? pendingOptionId : null),
    };

    const res = onAnswer?.(optionId, meta);
    if (!res) return;

    if (res.needsPress) {
      phase = 'press';
      pendingPress = res.press;
      pendingOptionId = res.pendingOptionId;
      onPressAlert?.();
      onInterrogationUpdate?.({ urgency: 0.72, readPct, pressActive: true, exposure });
      renderSlide();
      container.querySelector('[data-action="press-hold"]')?.focus();
      return;
    }

    const r = res.result || {};
    onStamp?.();
    onInterrogationUpdate?.({ urgency: 0, readPct: r.readPct ?? readPct, pressActive: false, exposure });

    lastReaction = {
      optionId: r.optionId ?? optionId,
      stamp: r.stamp,
      reaction: r.reaction,
      tempoTag: r.tempoTag,
      readPct: r.readPct ?? readPct,
      stamps: res.state?.stamps ?? [...(state.stamps || []), r.stamp],
      onAdvance: () => res.advance?.(),
    };
    phase = 'reaction';
    renderSlide();

    advanceTimer = window.setTimeout(() => {
      advanceAfterReaction();
    }, 1500);
  }

  function handleClick(event) {
    if (event.target.closest('.exposure-bar') && !event.target.closest('[data-action="skip-interrogation"]')) {
      return;
    }
    if (event.target.closest('[data-action="skip-interrogation"]')) {
      stopPressure();
      onSkip?.();
      return;
    }
    if (event.target.closest('[data-action="pull-tease"]')) {
      onSlideClack?.();
      return;
    }
    if (phase === 'intro' && (event.target.closest('[data-action="enter-slide-one"]') || event.target.closest('#proj-screen-frame'))) {
      advanceIntroToSlideOne();
      return;
    }
    if (event.target.closest('[data-action="finish-type"]') && phase === 'asking' && !typeDone) {
      skipTypewriterEarly();
      return;
    }
    if (phase === 'reaction' && (event.target.closest('[data-action="advance-now"]') || event.target.closest('#proj-screen-frame'))) {
      advanceAfterReaction();
      return;
    }
    if (event.target.closest('[data-action="press-hold"]') && phase === 'press') {
      submitChoice(pendingOptionId, { resolvedPress: true, pressed: true, revised: false });
      return;
    }
    if (event.target.closest('[data-action="press-revise"]') && phase === 'press') {
      onSlideClack?.();
      phase = 'revising';
      onInterrogationUpdate?.({ urgency: 0.35, readPct, pressActive: false, exposure });
      renderSlide();
      container.querySelector('.int-option:not(:disabled)')?.focus();
      return;
    }
    const optBtn = event.target.closest('.int-option');
    if (optBtn && !optBtn.disabled) {
      submitChoice(optBtn.dataset.optionId);
    }
  }

  function handleKeyDown(event) {
    if (isDrawerOpen() || event.target.closest('input[type="range"]')) return;
    if (phase === 'intro' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      advanceIntroToSlideOne();
      return;
    }
    if (phase === 'reaction' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      advanceAfterReaction();
      return;
    }
    if (phase === 'press') {
      if (event.key === 'h' || event.key === 'H' || event.key === '1') {
        event.preventDefault();
        submitChoice(pendingOptionId, { resolvedPress: true, pressed: true, revised: false });
      } else if (event.key === 'r' || event.key === 'R' || event.key === '2') {
        event.preventDefault();
        onSlideClack?.();
        phase = 'revising';
        onInterrogationUpdate?.({ urgency: 0.35, readPct, pressActive: false, exposure });
        renderSlide();
      }
      return;
    }
    if (phase === 'asking' || phase === 'revising') {
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < options.length) {
        if (phase === 'revising' && options[idx].id === pendingOptionId) return;
        event.preventDefault();
        submitChoice(options[idx].id);
      } else if (!typeDone && (event.key === ' ' || event.key === 'Enter')) {
        skipTypewriterEarly();
      }
    }
  }

  renderSlide();
  if (phase === 'asking') {
    startTypewriter();
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    destroyed = true;
    stopTypewriter();
    stopPressure();
    clearTilts();
    if (advanceTimer !== null) window.clearTimeout(advanceTimer);
    if (shutterTimer !== null) window.clearTimeout(shutterTimer);
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

/**
 * Pull-to-reveal ending: rolls the projector screen UP into the housing
 * to expose the pale-parchment Cold Read dossier framed by the optical
 * calibration aperture on the dark wall behind it.
 */
export function renderColdRead(container, coldRead, handlers = {}) {
  if (!container || !coldRead) return () => {};
  const {
    onStartDuel,
    onNewCase,
    onOpenGlassBox,
    onScreenRetract,
    onSlideClack,
    skipPullGate = false,
  } = handlers;

  let revealed = Boolean(skipPullGate || prefersReducedMotion());
  let retracting = false;
  let retractTimer = null;
  let destroyed = false;

  const lines = Array.isArray(coldRead.profileLines) ? coldRead.profileLines : [];
  const stamps = Array.isArray(coldRead.stamps) ? coldRead.stamps : [];

  function renderPullReady() {
    const innerHtml = `
      <div class="desk-case-bar">
        <div class="desk-case-left">
          <span class="desk-case-code">${escapeHtml(coldRead.caseCode || 'REEL 01')}</span>
          <span class="desk-case-title">${escapeHtml(coldRead.deckTitle || 'Screening Complete')}</span>
        </div>
        <div class="desk-case-right">
          <span class="rec-badge"><span class="rec-dot" aria-hidden="true"></span>END OF REEL</span>
          <div class="read-meter">
            <span>READ ${Math.round(Number(coldRead.readPct ?? 60))}%</span>
            <div class="read-meter-wrap"><div class="read-meter-fill" style="width:${Math.round(Number(coldRead.readPct ?? 60))}%;"></div></div>
          </div>
        </div>
      </div>
      <div class="slide-stage">
        <div class="slide-intro-gate" style="padding:2.2rem 1rem 2rem;">
          <div class="slide-plate" style="width:min(14rem,65vw);height:8rem;" aria-hidden="true">
            <canvas id="slide-plate-canvas"></canvas>
          </div>
          <p class="slide-intro-line">Reel complete. Your reading is behind this screen.</p>
          <span class="slide-intro-cue">Pull the ring below · or press Enter</span>
        </div>
      </div>
      ${renderStampsTray(stamps)}
    `;

    container.innerHTML = renderProjectorChrome({
      innerHtml,
      exposure: 0.25,
      showPullReady: true,
      pullLabel: 'Pull to unveil',
      showSkip: false,
      introClickable: true,
    });

    const plate = container.querySelector('#slide-plate-canvas');
    if (plate) drawDarkPlate(plate, 2, 0.35);
  }

  function renderDossierBehindWall() {
    if (destroyed) return;
    container.innerHTML = `
      <section class="projector-room view-enter" aria-label="Cold Read Dossier behind the screen">
        <div class="projector-assembly">
          <div class="projector-roller" aria-hidden="true"></div>
          <div class="behind-screen-wall">
            <div class="wall-eyes-glint" aria-hidden="true"></div>
            <article class="cold-read-dossier view-enter" aria-label="Room Zero Cold Read Dossier">
              <div class="cold-read-top">
                <span class="cold-read-case">${escapeHtml(coldRead.caseCode || 'REEL 00')} · ${escapeHtml(coldRead.deckTitle || 'Cold Read')} · ${escapeHtml(coldRead.tempoLabel || 'Measured')}</span>
                <span class="cold-read-readpct">READ ${Math.round(Number(coldRead.readPct ?? 60))}%</span>
              </div>

              <h1 class="cold-read-headline">${escapeHtml(coldRead.headline || 'First Draft Complete')}</h1>

              <ul class="cold-read-lines">
                ${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
              </ul>

              ${
                coldRead.openingBet
                  ? `
                    <div class="cold-read-bet">
                      <div class="mono" style="font-size:0.65rem;letter-spacing:0.14em;text-transform:uppercase;color:var(--vermilion-ink);margin-bottom:0.25rem;">Opening Bet · Round 1</div>
                      <div><strong>My prediction:</strong> ${escapeHtml(coldRead.openingBet)}</div>
                    </div>
                  `
                  : ''
              }

              ${
                stamps.length
                  ? `<div class="cold-read-stamps">${stamps.map((s) => `<span class="dossier-stamp">${escapeHtml(s)}</span>`).join('')}</div>`
                  : ''
              }

              <div class="cold-read-actions">
                <button type="button" class="btn-primary" data-action="begin-duel">Begin the Duel</button>
                <button type="button" class="btn-ghost" data-action="new-case">Load Another Reel</button>
                <button type="button" class="btn-quiet" data-action="open-glassbox">Inspect my notes</button>
              </div>
            </article>
          </div>
        </div>
      </section>
    `;
    container.querySelector('[data-action="begin-duel"]')?.focus({ preventScroll: true });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }

  function triggerPullUp() {
    if (revealed || retracting) return;
    retracting = true;
    onScreenRetract?.();
    const frame = container.querySelector('#proj-screen-frame');
    const cord = container.querySelector('#proj-pull-cord');
    if (frame) frame.classList.add('is-retracting');
    if (cord) cord.style.opacity = '0';

    retractTimer = window.setTimeout(() => {
      revealed = true;
      retracting = false;
      renderDossierBehindWall();
    }, 620);
  }

  function handleClick(event) {
    if (!revealed) {
      if (event.target.closest('[data-action="pull-reveal"]') || event.target.closest('#proj-screen-frame')) {
        onSlideClack?.();
        triggerPullUp();
      }
      return;
    }
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'begin-duel') onStartDuel?.();
    else if (btn.dataset.action === 'new-case') onNewCase?.();
    else if (btn.dataset.action === 'open-glassbox') onOpenGlassBox?.();
  }

  function handleKeyDown(event) {
    if (isDrawerOpen()) return;
    if (!revealed && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      triggerPullUp();
      return;
    }
    if (revealed && event.key === 'Enter' && !event.target.closest('button')) {
      event.preventDefault();
      onStartDuel?.();
    }
  }

  if (revealed) {
    renderDossierBehindWall();
  } else {
    renderPullReady();
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    destroyed = true;
    if (retractTimer !== null) window.clearTimeout(retractTimer);
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
