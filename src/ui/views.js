/**
 * NOESIS — Tactile Instrument Views & Reveal Choreography
 *
 * Archival psychological-thriller interface: folded wax-sealed envelopes,
 * kinetic 3D choice plates with hover-tether tracking, all 7 interactive
 * instruments, dramatic cracking-seal + 3D card-flip + ink-slam reveals,
 * and collapsible cryptographic verification proofs.
 */

import { computeAperturePayout, TRUST_PAYOFF_MATRIX } from '../engine/encounters.js';
import { escapeHtml } from './glassbox.js';

export { escapeHtml };

const TRAIT_PLAIN_NAMES = Object.freeze({
  lossAversion: 'Guard against loss',
  riskTolerance: 'Appetite for risk',
  trustBaseline: 'Instinct to trust',
  reciprocity: 'Mirroring fairness',
  ambiguityAversion: 'Discomfort with blind odds',
  cognitiveReflection: 'Second-thought check',
  epistemicCuriosity: 'Hunger to peek',
  conformityBias: 'Pull toward the crowd',
  reactance: 'Defiance under watch',
  temporalPatience: 'Holding your nerve',
  consistencyDrive: 'Staying frame-true',
  patternBelief: 'Hidden rhythm',
});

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

function createPointerTracker(zoneEl, { onHoverReversal } = {}) {
  const startTime = performance.now();
  let hoverChanges = 0;
  let lastHovered = null;
  let totalDist = 0;
  let lastPoint = null;
  let firstPoint = null;
  const hoverPath = [];
  let lastSampleTime = 0;

  function onPointerMove(event) {
    if (!zoneEl) return;
    const rect = zoneEl.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY;

    if (!firstPoint) firstPoint = { x, y };
    if (lastPoint) totalDist += Math.hypot(x - lastPoint.x, y - lastPoint.y);
    lastPoint = { x, y };

    const now = performance.now();
    if (now - lastSampleTime >= 55 && hoverPath.length < 48 && rect.width > 0 && rect.height > 0) {
      lastSampleTime = now;
      const nx = Math.max(2, Math.min(98, ((x - rect.left) / rect.width) * 100));
      const ny = Math.max(2, Math.min(98, ((y - rect.top) / rect.height) * 100));
      hoverPath.push({
        x: Number(nx.toFixed(1)),
        y: Number(ny.toFixed(1)),
        t: Math.round(now - startTime),
      });
    }
  }

  function recordHover(optionId) {
    if (optionId && lastHovered && lastHovered !== optionId) {
      hoverChanges += 1;
      onHoverReversal?.(hoverChanges);
    }
    lastHovered = optionId || lastHovered;
  }

  function snapshot(visitedGlassBox = false) {
    const latencyMs = Math.max(50, Math.round(performance.now() - startTime));
    let pathDirectness = 1;
    if (firstPoint && lastPoint && totalDist > 12) {
      const straight = Math.hypot(lastPoint.x - firstPoint.x, lastPoint.y - firstPoint.y);
      pathDirectness = Math.max(0.08, Math.min(1, straight / totalDist));
    }
    return {
      latencyMs,
      hoverChanges,
      pathDirectness: Number(pathDirectness.toFixed(3)),
      visitedGlassBox: Boolean(visitedGlassBox),
      rawMeta: {
        hoverPath: hoverPath.slice(-36),
        pointerDistance: Math.round(totalDist),
      },
    };
  }

  zoneEl?.addEventListener('pointermove', onPointerMove, { passive: true });

  return {
    recordHover,
    snapshot,
    destroy() {
      zoneEl?.removeEventListener('pointermove', onPointerMove);
    },
  };
}

/**
 * Attaches tactile 3D tilt (--rx, --ry) and watching-compass tether focus to cards.
 */
function attachCardTiltAndTether(container, { onCardFocus, onCardBlur } = {}) {
  const reduced = prefersReducedMotion();
  const cards = [...container.querySelectorAll('.choice-card, .urn-card')];
  const cleanups = [];

  for (const card of cards) {
    const onMove = (event) => {
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!reduced && card.classList.contains('choice-card')) {
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        card.style.setProperty('--ry', `${(px * 6.5).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${(-py * 5.2).toFixed(2)}deg`);
      }
      const cx = (rect.left + rect.width / 2) / Math.max(1, window.innerWidth);
      const cy = (rect.top + rect.height / 2) / Math.max(1, window.innerHeight);
      onCardFocus?.(cx, cy);
    };

    const onEnter = () => {
      const rect = card.getBoundingClientRect();
      const cx = (rect.left + rect.width / 2) / Math.max(1, window.innerWidth);
      const cy = (rect.top + rect.height / 2) / Math.max(1, window.innerHeight);
      onCardFocus?.(cx, cy);
    };

    const onLeave = () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      onCardBlur?.();
    };

    card.addEventListener('pointermove', onMove, { passive: true });
    card.addEventListener('pointerenter', onEnter, { passive: true });
    card.addEventListener('pointerleave', onLeave, { passive: true });
    cleanups.push(() => {
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerenter', onEnter);
      card.removeEventListener('pointerleave', onLeave);
    });
  }

  return () => {
    onCardBlur?.();
    for (const fn of cleanups) fn();
  };
}

/**
 * Diegetic folded archival envelope with SVG vermilion/verdigris wax seal.
 * Raw SHA-256 hex digest is tucked cleanly behind "Verify it didn't cheat".
 */
function renderEnvelope(encounter) {
  const c = encounter.commitment;
  const vis = encounter.visibility;
  const pub = encounter.publicPrediction;

  if (!c?.hash && !pub) return '';

  const isBluff = vis === 'bluff';
  const isAnnounced = vis === 'announced';
  const isConfident = Number(pub?.confidence ?? 0) >= 0.62;

  const stripCls = [
    'envelope-strip',
    isBluff ? 'is-bluff' : '',
    isAnnounced ? 'is-announced' : '',
    isConfident ? 'is-confident' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const tag = isBluff
    ? 'Warning · Possible decoy'
    : isAnnounced
      ? 'Spoken bet · Real call sealed'
      : 'Sealed before you read this';

  const hook =
    encounter.envelopeHook ||
    (isBluff
      ? 'A label on top, a guess under the wax.'
      : isAnnounced
        ? 'I say my bet out loud. Under the wax: whether you take it, or run.'
        : 'NOESIS already wrote down your answer.');

  const pubLine = pub
    ? `<div class="envelope-decoy">${
        isBluff
          ? `Displayed label: <strong>${escapeHtml(pub.label)}</strong>`
          : `NOESIS says: <strong>${escapeHtml(pub.label)}</strong>`
      }${pub.note ? ` <span style="color:var(--muted);font-size:0.8rem;">— ${escapeHtml(pub.note)}</span>` : ''}</div>`
    : '';

  const proofHtml = c?.hash
    ? `
      <details class="seal-proof-toggle">
        <summary>Verify it didn't cheat</summary>
        <div class="seal-proof-body">
          Keep this SHA-256 digest. Compare it with the salt and payload at the reveal.
          <code class="seal-hash">${escapeHtml(c.hash)}</code>
        </div>
      </details>
    `
    : '';

  return `
    <div class="${stripCls}" role="region" aria-label="Sealed prediction envelope">
      <div class="envelope-main">
        <div class="wax-seal" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.2" opacity="0.85" />
            <path d="M12 5.5v13M5.5 12h13" stroke="currentColor" stroke-width="1" opacity="0.6" />
            <circle cx="12" cy="12" r="2.1" fill="currentColor" />
          </svg>
        </div>
        <div class="envelope-copy">
          <span class="envelope-tag">${escapeHtml(tag)}</span>
          <p class="envelope-hook">${escapeHtml(hook)}</p>
          ${pubLine}
        </div>
      </div>
      ${proofHtml}
    </div>
  `;
}

function renderInstrumentShell(encounter, bodyHtml, hintText) {
  const turnNum = Number(encounter.turnIndex ?? 0) + 1;
  const totalTurns = Number(encounter.totalTurns ?? 12);
  const actMap = {
    observation: 'Act I · Read',
    hypothesis: 'Act II · Test',
    confrontation: 'Act III · Duel',
  };
  const actLabel = actMap[encounter.act] || 'In Play';

  return `
    <section class="instrument view-enter" data-encounter-type="${escapeHtml(encounter.type)}">
      <div class="instrument-meta">
        <span><span class="instrument-archetype">${escapeHtml(encounter.eyebrow || encounter.type)}</span></span>
        <span>${escapeHtml(actLabel)} · ${turnNum} / ${totalTurns}</span>
      </div>
      <h1 class="instrument-title">${escapeHtml(encounter.title || 'Instrument')}</h1>
      ${
        encounter.subtitle
          ? `<p class="instrument-context" style="font-family:var(--font-display);font-style:italic;font-size:1.15rem;color:var(--muted);">${escapeHtml(encounter.subtitle)}</p>`
          : ''
      }
      <p class="instrument-prompt">${escapeHtml(encounter.prompt || '')}</p>
      <div class="instrument-body">
        ${bodyHtml}
      </div>
      <div class="instrument-footer">
        <span class="instrument-hint">${escapeHtml(hintText)}</span>
        <span></span>
      </div>
    </section>
  `;
}

function drawVesselCanvas(canvas, { known, peeked, sampleVerdigris = 0, sampleSize = 12 }) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = 220;
  const cssH = 150;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, cssW, cssH);

  const cx = cssW / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 28, 16);
  ctx.lineTo(cx + 28, 16);
  ctx.lineTo(cx + 28, 30);
  ctx.bezierCurveTo(cx + 68, 44, cx + 72, 108, cx + 44, 134);
  ctx.lineTo(cx - 44, 134);
  ctx.bezierCurveTo(cx - 72, 108, cx - 68, 44, cx - 28, 30);
  ctx.closePath();
  ctx.fillStyle = known ? 'rgba(248, 246, 241, 0.92)' : 'rgba(232, 226, 213, 0.96)';
  ctx.fill();
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.save();
  ctx.clip();

  const cols = 10;
  const rows = 8;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const mx = cx - 44 + c * 9.8 + (r % 2 === 0 ? 0 : 3.2);
      const my = 126 - r * 9.6;
      if (known) {
        const isVerdigris = (r + c) % 2 === 0;
        ctx.fillStyle = isVerdigris ? '#2A6F68' : '#C84B31';
        ctx.globalAlpha = 0.88;
      } else {
        ctx.fillStyle = '#5E5950';
        ctx.globalAlpha = 0.16;
      }
      ctx.beginPath();
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  if (!known) {
    ctx.strokeStyle = 'rgba(23, 22, 20, 0.16)';
    ctx.lineWidth = 1;
    for (let x = -80; x < cssW + 80; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 65, cssH);
      ctx.stroke();
    }

    ctx.fillStyle = '#F4F1EA';
    ctx.strokeStyle = '#171614';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, 84, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#171614';
    ctx.font = '600 20px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, 85);

    if (peeked) {
      const startX = cx - ((sampleSize - 1) * 9.5) / 2;
      for (let i = 0; i < sampleSize; i += 1) {
        ctx.fillStyle = i < sampleVerdigris ? '#2A6F68' : '#C84B31';
        ctx.beginPath();
        ctx.arc(startX + i * 9.5, 42, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F4F1EA';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 32, 16);
  ctx.lineTo(cx + 32, 16);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the Prologue title sheet with breathing iris, sound whisper, and live hesitation line.
 */
export function renderPrologue(
  container,
  { hasSaved = false, savedSummary = null, audioEnabled = false, bestScore = 0, savedHall = null, onPlayActOne, onStart, onResume, onSkipToDuel, onToggleAudio } = {}
) {
  if (!container) return () => {};

  const startTime = performance.now();
  let pointerDistance = 0;
  let lastPt = null;
  let hesitationTimer = null;

  function onPointerMove(event) {
    if (lastPt) {
      pointerDistance += Math.hypot(event.clientX - lastPt.x, event.clientY - lastPt.y);
    }
    lastPt = { x: event.clientX, y: event.clientY };
  }

  container.innerHTML = `
    <section class="prologue view-enter">
      <p class="prologue-eyebrow">35mm Projector Escape · Act I</p>
      <div class="prologue-iris">
        <h1 class="prologue-title">NOESIS</h1>
      </div>
      <p class="prologue-subtitle">The projector predicts your escape and bolts the door. Its lens might be lying.</p>
      <p class="prologue-lead">
        Slip through six halls before the film runs out. Each step costs one frame. A bolt burns two and blows a fuse. Lose the last fuse and you’re trapped.
      </p>

      <div class="prologue-cta-wrap">
        <div class="prologue-actions">
          ${hasSaved ? '<button type="button" class="btn-primary" data-action="resume-session">Resume Archive</button>' : ''}
          <button type="button" class="${hasSaved ? 'btn-ghost' : 'btn-primary'}" data-action="play-act-one">${savedHall ? `Resume Act I · 0${savedHall}` : 'Play Act I'}</button>
        </div>
        <div class="prologue-secondary-row">
          ${hasSaved
            ? '<button type="button" class="btn-quiet" data-action="request-start-over">Start Over · Archive</button>'
            : `<button type="button" class="btn-quiet" data-action="start-fresh">Room Zero Slides</button>
               <span aria-hidden="true">·</span>
               <button type="button" class="btn-quiet" data-action="skip-to-duel">Open Duel</button>`}
        </div>
        <button type="button" class="sound-whisper${audioEnabled ? ' is-active' : ''}" data-action="toggle-audio" aria-pressed="${String(audioEnabled)}">
          <span>${audioEnabled ? '♪ Sound: On' : '♪ Sound: Off · Best with sound'}</span>
        </button>
        <p class="prologue-hesitation" id="prologue-hesitation" aria-live="polite"></p>
      </div>

      ${
        hasSaved && savedSummary
          ? `<div class="prologue-meta"><span>Saved archive: ${escapeHtml(savedSummary)}</span>${bestScore > 0 ? `<span>·</span><span>Act I Best: ${bestScore}</span>` : ''}</div>`
          : `<div class="prologue-meta"><span>6 Halls</span><span>·</span><span>3 Doors</span><span>·</span><span>1 Bolt</span><span>·</span><span>5 Endings</span>${bestScore > 0 ? `<span>·</span><span>Best: ${bestScore}</span>` : ''}</div>`
      }

      <p class="privacy-pledge">
        <strong>Private by design.</strong> No accounts, no servers, no trackers. Everything runs inside this tab and can be inspected or wiped anytime inside the Glass Box.
      </p>
    </section>
  `;

  hesitationTimer = window.setTimeout(() => {
    const el = container.querySelector('#prologue-hesitation');
    if (el) {
      el.textContent = 'The reel is already warming up.';
      el.classList.add('is-visible');
    }
  }, 4200);

  function showStartOverConfirm() {
    let confirmEl = container.querySelector('.start-over-confirm');
    if (!confirmEl) {
      confirmEl = document.createElement('div');
      confirmEl.className = 'inline-confirm start-over-confirm';
      confirmEl.setAttribute('role', 'alert');
      confirmEl.innerHTML = `
        <span>Start over? Either choice erases your saved archive. Act I stays safe.</span>
        <span class="start-over-buttons">
          <button type="button" class="btn-danger btn-sm" data-action="start-fresh">Erase and start Room Zero</button>
          <button type="button" class="btn-danger btn-sm" data-action="skip-to-duel">Erase and start duel</button>
          <button type="button" class="btn-ghost btn-sm" data-action="cancel-start-over">Keep my game</button>
        </span>
      `;
      container.querySelector('.prologue-actions')?.after(confirmEl);
    }
    confirmEl.querySelector('[data-action="cancel-start-over"]')?.focus();
  }

  function handleClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'toggle-audio') {
      const next = Boolean(onToggleAudio?.());
      btn.setAttribute('aria-pressed', String(next));
      btn.classList.toggle('is-active', next);
      const span = btn.querySelector('span');
      if (span) span.textContent = next ? '♪ Sound: On' : '♪ Sound: Off · Best with sound';
      return;
    }
    if (btn.dataset.action === 'request-start-over') {
      showStartOverConfirm();
      return;
    }
    if (btn.dataset.action === 'cancel-start-over') {
      container.querySelector('.start-over-confirm')?.remove();
      container.querySelector('[data-action="request-start-over"]')?.focus();
      return;
    }
    const signal = {
      waitMs: Math.round(performance.now() - startTime),
      pointerDistance: Math.round(pointerDistance),
    };
    if (btn.dataset.action === 'play-act-one') {
      onPlayActOne?.(signal);
    } else if (btn.dataset.action === 'start-fresh') {
      onStart?.(signal);
    } else if (btn.dataset.action === 'resume-session') {
      onResume?.();
    } else if (btn.dataset.action === 'skip-to-duel') {
      onSkipToDuel?.(signal);
    }
  }

  container.addEventListener('click', handleClick);
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  return () => {
    if (hesitationTimer !== null) window.clearTimeout(hesitationTimer);
    container.removeEventListener('click', handleClick);
    window.removeEventListener('pointermove', onPointerMove);
  };
}

/**
 * Renders the active encounter for any of the 7 instrument archetypes.
 */
export function renderEncounter(container, encounter, handlers = {}, ctx = {}) {
  if (!container || !encounter) return () => {};

  const {
    onSubmit,
    onEntropyRound,
    onTrustRound,
    onPeekVault,
    onTick,
    onPulse,
    onBurst,
    onSurprise,
    onOutsmart,
    onHeartbeat,
    onHoverReversal,
    onCardFocus,
    onCardBlur,
  } = handlers;

  const visitedGlassBoxFn = typeof ctx.didVisitGlassBox === 'function' ? ctx.didVisitGlassBox : () => false;

  if (encounter.type === 'entropy_duel') {
    return mountEntropyDuel(container, encounter, { onEntropyRound, onSubmit, onTick, onSurprise, onOutsmart }, visitedGlassBoxFn);
  }
  if (encounter.type === 'trust_game') {
    return mountTrustGame(container, encounter, { onTrustRound, onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, visitedGlassBoxFn);
  }
  if (encounter.type === 'ambiguity_vault') {
    return mountAmbiguityVault(container, encounter, { onPeekVault, onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, visitedGlassBoxFn);
  }
  if (encounter.type === 'temporal_impulse') {
    return mountTemporalImpulse(container, encounter, { onSubmit, onPulse, onBurst, onSurprise, onHeartbeat }, visitedGlassBoxFn);
  }
  if (encounter.type === 'meta_intervention') {
    return mountMetaIntervention(container, encounter, { onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, visitedGlassBoxFn);
  }
  return mountChoiceInstrument(container, encounter, { onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, visitedGlassBoxFn);
}

function mountChoiceInstrument(container, encounter, { onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, didVisitGlassBox) {
  let submitted = false;
  const options = Array.isArray(encounter.options) ? encounter.options : [];
  const envelopeHtml = renderEnvelope(encounter);
  const gridClass = options.length === 3 ? 'choice-grid is-three' : 'choice-grid';

  const cardsHtml = options
    .map(
      (opt, idx) => `
        <button type="button" class="choice-card" data-option-id="${escapeHtml(opt.id)}" data-option-key="${escapeHtml(opt.key || idx + 1)}">
          <div>
            <span class="choice-key">${escapeHtml(opt.key || idx + 1)}</span>
            <span class="choice-label">${escapeHtml(opt.label)}</span>
            <span class="choice-sub">${escapeHtml(opt.sub || '')}</span>
          </div>
          <div class="choice-hover-trace">
            <span>Commit · Key ${escapeHtml(opt.key || idx + 1)}</span>
            <span>→</span>
          </div>
        </button>
      `
    )
    .join('');

  container.innerHTML = renderInstrumentShell(
    encounter,
    `${envelopeHtml}<div class="${gridClass}">${cardsHtml}</div>`,
    'Keys: 1 / 2 or Arrow keys'
  );

  const tracker = createPointerTracker(container.querySelector('.instrument-body'), { onHoverReversal });
  const detachTilt = attachCardTiltAndTether(container, { onCardFocus, onCardBlur });

  function commitChoice(optionId, btnEl) {
    if (submitted || !optionId) return;
    submitted = true;
    onTick?.();
    btnEl?.classList.add('is-selected');
    container.querySelectorAll('.choice-card').forEach((el) => {
      el.disabled = true;
    });
    onCardBlur?.();
    onSubmit?.({ choice: optionId }, tracker.snapshot(didVisitGlassBox()));
  }

  function handleClick(event) {
    const card = event.target.closest('.choice-card');
    if (card) commitChoice(card.dataset.optionId, card);
  }

  function handlePointerOver(event) {
    const card = event.target.closest('.choice-card');
    if (card) tracker.recordHover(card.dataset.optionId);
  }

  function handleKeyDown(event) {
    if (submitted || isDrawerOpen() || event.target.closest('summary, details')) return;
    if (event.key === '1' && options[0]) {
      event.preventDefault();
      commitChoice(options[0].id, container.querySelector(`[data-option-id="${options[0].id}"]`));
    } else if (event.key === '2' && options[1]) {
      event.preventDefault();
      commitChoice(options[1].id, container.querySelector(`[data-option-id="${options[1].id}"]`));
    } else if (event.key === 'ArrowLeft' && options[0]) {
      container.querySelector(`[data-option-id="${options[0].id}"]`)?.focus();
    } else if (event.key === 'ArrowRight' && options[1]) {
      container.querySelector(`[data-option-id="${options[1].id}"]`)?.focus();
    }
  }

  container.addEventListener('click', handleClick);
  container.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    detachTilt();
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountEntropyDuel(container, encounter, { onEntropyRound, onSubmit, onTick, onSurprise, onOutsmart }, didVisitGlassBox) {
  let finished = false;
  let timerId = null;
  const total = Number(encounter.totalRounds || 14);
  const existingRounds = Array.isArray(encounter.entropyState?.rounds) ? [...encounter.entropyState.rounds] : [];
  let lastFeedback = 'Make your first move. Try to act like a fair coin.';
  let lastClass = '';
  let playerStreak = 0;
  let machineStreak = 0;
  const startTime = performance.now();

  // Recompute streaks if resuming mid-duel
  for (const r of existingRounds) {
    if (r.matched) {
      machineStreak += 1;
      playerStreak = 0;
    } else {
      playerStreak += 1;
      machineStreak = 0;
    }
  }

  function renderDuel(flashLast = false) {
    const doneCount = existingRounds.length;
    const sysHits = existingRounds.filter((r) => r.matched).length;
    const streakBreaks = existingRounds.filter((r) => r.streakBroke).length;
    const latest = existingRounds[doneCount - 1] || null;
    const acc = doneCount > 0 ? Math.round((sysHits / doneCount) * 100) : 0;
    const entropyBits = latest ? Number(latest.runningEntropy).toFixed(2) : '—';

    const streakBadge =
      machineStreak >= 2
        ? `<span class="streak-pill is-hunted">NOESIS streak ×${machineStreak}</span>`
        : playerStreak >= 2
          ? `<span class="streak-pill is-hot">Slipping it ×${playerStreak}</span>`
          : '';

    const cellsHtml = Array.from({ length: total }, (_, idx) => {
      const r = existingRounds[idx];
      if (!r) {
        return `<div class="duel-cell${idx === doneCount ? ' is-current' : ''}"><span>${idx + 1}</span></div>`;
      }
      const cls = r.matched ? 'is-match' : 'is-outsmart';
      const shock = flashLast && idx === doneCount - 1 ? (r.streakBroke ? ' is-shock entropy-hit-flash is-outsmart' : ' entropy-hit-flash') : '';
      return `
        <div class="duel-cell ${cls}${shock}" title="Move ${escapeHtml(r.symbol)} · NOESIS predicted ${escapeHtml(r.predicted)}">
          <span>${escapeHtml(r.symbol)}</span>
          <span class="duel-cell-pred">${escapeHtml(r.predicted)}</span>
        </div>
      `;
    }).join('');

    container.innerHTML = renderInstrumentShell(
      encounter,
      `
        <div class="duel-stage">
          <div class="duel-meters">
            <div class="duel-meter">
              <span class="duel-meter-label">Round</span>
              <span class="duel-meter-value">${doneCount} / ${total}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${(doneCount / total) * 100}%"></div></div>
            </div>
            <div class="duel-meter">
              <span class="duel-meter-label">Tap hit rate</span>
              <span class="duel-meter-value">${doneCount > 0 ? `${acc}%` : '—'}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${doneCount > 0 ? acc : 0}%;background:${acc >= 58 ? 'var(--vermilion)' : 'var(--verdigris)'}"></div></div>
            </div>
            <div class="duel-meter">
              <span class="duel-meter-label">L/R Balance</span>
              <span class="duel-meter-value">${entropyBits}${latest ? ' b' : ''}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${latest ? Math.min(100, Number(latest.runningEntropy) * 100) : 0}%;background:var(--verdigris)"></div></div>
            </div>
            <div class="duel-meter">
              <span class="duel-meter-label">Streaks Broken</span>
              <span class="duel-meter-value">${streakBreaks}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${Math.min(100, streakBreaks * 20)}%;background:var(--ink)"></div></div>
            </div>
          </div>

          ${streakBadge ? `<div style="display:flex;justify-content:flex-end;">${streakBadge}</div>` : ''}

          <div class="duel-strip" aria-label="Round history: your move above NOESIS forecast">
            ${cellsHtml}
          </div>

          <div class="duel-feedback ${lastClass}" aria-live="polite">${escapeHtml(lastFeedback)}</div>

          <div class="duel-controls">
            <button type="button" class="duel-btn" data-symbol="L" ${finished ? 'disabled' : ''}>
              <span>LEFT</span>
              <span class="duel-btn-key">← ArrowLeft / 1</span>
            </button>
            <button type="button" class="duel-btn" data-symbol="R" ${finished ? 'disabled' : ''}>
              <span>RIGHT</span>
              <span class="duel-btn-key">→ ArrowRight / 2</span>
            </button>
          </div>
        </div>
      `,
      'Top = your move · Bottom = my guess · 1 bit = equal counts, even if you alternate every tap'
    );
  }

  function step(symbol) {
    if (finished || existingRounds.length >= total) return;
    onTick?.();
    const round = onEntropyRound?.(symbol);
    if (!round) return;
    existingRounds.push(round);

    if (round.matched) {
      machineStreak += 1;
      playerStreak = 0;
    } else {
      playerStreak += 1;
      machineStreak = 0;
    }

    if (round.streakBroke) {
      lastClass = 'is-outsmart';
      lastFeedback = `BROKEN — I leaned ${round.predicted} (${Math.round(round.confidence * 100)}% sure) and you threw ${round.symbol}.`;
      onOutsmart?.();
    } else if (round.matched) {
      lastClass = 'is-match';
      lastFeedback = machineStreak >= 2 ? `Got you again (${round.symbol}). ${machineStreak} in a row.` : `Read ${round.symbol}. I caught that rhythm.`;
      if (machineStreak >= 3) onSurprise?.(0.6);
    } else {
      lastClass = 'is-outsmart';
      lastFeedback = `Missed — guessed ${round.predicted}, got ${round.symbol}.`;
    }

    if (round.done || existingRounds.length >= total) {
      finished = true;
      renderDuel(true);
      timerId = window.setTimeout(() => {
        onSubmit?.({}, {
          latencyMs: Math.round(performance.now() - startTime),
          hoverChanges: 0,
          pathDirectness: 1,
          visitedGlassBox: didVisitGlassBox(),
        });
      }, 420);
      return;
    }

    renderDuel(true);
  }

  function handleClick(event) {
    const btn = event.target.closest('.duel-btn');
    if (btn) step(btn.dataset.symbol);
  }

  function handleKeyDown(event) {
    if (finished || isDrawerOpen()) return;
    if (event.key === 'ArrowLeft' || event.key === '1' || event.key === 'l' || event.key === 'L') {
      event.preventDefault();
      step('L');
    } else if (event.key === 'ArrowRight' || event.key === '2' || event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      step('R');
    }
  }

  renderDuel(false);
  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);

  if (existingRounds.length >= total) {
    finished = true;
    timerId = window.setTimeout(() => {
      onSubmit?.({}, { latencyMs: 400, hoverChanges: 0, pathDirectness: 1, visitedGlassBox: didVisitGlassBox() });
    }, 300);
  }

  return () => {
    if (timerId !== null) window.clearTimeout(timerId);
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountTrustGame(container, encounter, { onTrustRound, onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, didVisitGlassBox) {
  let finished = false;
  let timerId = null;
  const totalRounds = Number(encounter.totalRounds || 5);
  const rounds = Array.isArray(encounter.trustState?.rounds) ? [...encounter.trustState.rounds] : [];
  const options = Array.isArray(encounter.options) ? encounter.options : [];
  const tracker = createPointerTracker(container, { onHoverReversal });
  let detachTilt = () => {};

  function renderLedger() {
    detachTilt();
    const playerTotal = rounds.reduce((acc, r) => acc + r.playerPayoff, 0);
    const otherTotal = rounds.reduce((acc, r) => acc + r.counterpartPayoff, 0);
    const rowsHtml = Array.from({ length: totalRounds }, (_, i) => {
      const r = rounds[i];
      if (!r) {
        return `
          <div class="ledger-round${i === rounds.length ? ' is-current' : ''}">
            <span>Rd ${i + 1}</span>
            <span style="color:var(--muted-light);">${i === rounds.length ? 'Your move…' : '—'}</span>
            <span style="color:var(--muted-light);">—</span>
            <span style="color:var(--muted-light);">—</span>
          </div>
        `;
      }
      const otherLabel = r.counterpartMove === 'cooperate' ? 'Returned' : 'Withheld';
      const otherColor = r.counterpartMove === 'cooperate' ? 'var(--verdigris-ink)' : 'var(--vermilion-ink)';
      return `
        <div class="ledger-round">
          <span>Rd ${i + 1}</span>
          <span>You: <strong>${escapeHtml(r.playerAction)}</strong></span>
          <span style="color:${otherColor};">Them: <strong>${otherLabel}</strong></span>
          <span>+${r.playerPayoff} / +${r.counterpartPayoff}</span>
        </div>
      `;
    }).join('');

    const actionsHtml = options
      .map(
        (opt, idx) => `
          <button type="button" class="choice-card" data-trust-action="${escapeHtml(opt.id)}" ${finished ? 'disabled' : ''}>
            <div>
              <span class="choice-key">${escapeHtml(opt.key || idx + 1)}</span>
              <span class="choice-label" style="font-size:1.22rem;">${escapeHtml(opt.label)}</span>
              <span class="choice-sub">${escapeHtml(opt.sub || '')}</span>
            </div>
          </button>
        `
      )
      .join('');

    const pm = encounter.payoffMatrix || TRUST_PAYOFF_MATRIX;

    container.innerHTML = renderInstrumentShell(
      encounter,
      `
        <table class="ledger-table" aria-label="Round payoff matrix (Your credits / Counterpart credits)">
          <thead>
            <tr>
              <th>Your Move</th>
              <th>If Returned</th>
              <th>If Withheld</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Entrust ×3</strong></td>
              <td>+${pm.entrust.cooperate.player} / +${pm.entrust.cooperate.counterpart}</td>
              <td>+${pm.entrust.defect.player} / +${pm.entrust.defect.counterpart}</td>
            </tr>
            <tr>
              <td><strong>Split</strong></td>
              <td>+${pm.split.cooperate.player} / +${pm.split.cooperate.counterpart}</td>
              <td>+${pm.split.defect.player} / +${pm.split.defect.counterpart}</td>
            </tr>
            <tr>
              <td><strong>Take</strong></td>
              <td>+${pm.take.cooperate.player} / +${pm.take.cooperate.counterpart}</td>
              <td>+${pm.take.defect.player} / +${pm.take.defect.counterpart}</td>
            </tr>
          </tbody>
        </table>

        <div class="ledger-rounds">
          <div class="ledger-round" style="border-bottom:1px solid var(--ink);color:var(--muted);font-size:0.68rem;letter-spacing:0.12em;text-transform:uppercase;">
            <span>Round</span>
            <span>You: ${playerTotal}</span>
            <span>Them: ${otherTotal}</span>
            <span>Pay</span>
          </div>
          ${rowsHtml}
        </div>

        <p class="chart-caption">Your first move decides the point.</p>
        <div class="ledger-actions">${actionsHtml}</div>
        ${renderEnvelope(encounter)}
        ${
          finished
            ? `<div class="ledger-reveal">All ${totalRounds} rounds locked. Turning over their rule card…</div>`
            : ''
        }
      `,
      'Keys: 1 (Entrust) · 2 (Split) · 3 (Take) · Rule flips after Round 5'
    );

    detachTilt = attachCardTiltAndTether(container, { onCardFocus, onCardBlur });
  }

  function playAction(action) {
    if (finished || rounds.length >= totalRounds) return;
    onTick?.();
    const res = onTrustRound?.(action);
    if (!res) return;
    rounds.push(res);

    if (res.done || rounds.length >= totalRounds) {
      finished = true;
      renderLedger();
      timerId = window.setTimeout(() => {
        onSubmit?.({}, tracker.snapshot(didVisitGlassBox()));
      }, 520);
      return;
    }
    renderLedger();
  }

  function handleClick(event) {
    const btn = event.target.closest('[data-trust-action]');
    if (btn) playAction(btn.dataset.trustAction);
  }

  function handlePointerOver(event) {
    const btn = event.target.closest('[data-trust-action]');
    if (btn) tracker.recordHover(btn.dataset.trustAction);
  }

  function handleKeyDown(event) {
    if (finished || isDrawerOpen()) return;
    if (event.key === '1') {
      event.preventDefault();
      playAction('entrust');
    } else if (event.key === '2') {
      event.preventDefault();
      playAction('split');
    } else if (event.key === '3') {
      event.preventDefault();
      playAction('take');
    }
  }

  renderLedger();
  container.addEventListener('click', handleClick);
  container.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    detachTilt();
    tracker.destroy();
    if (timerId !== null) window.clearTimeout(timerId);
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountAmbiguityVault(container, encounter, { onPeekVault, onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, didVisitGlassBox) {
  let submitted = false;
  let peeked = Boolean(encounter.veiledState?.peeked);
  let sampleVerdigris = Number(encounter.veiledState?.sampleVerdigris ?? 0);
  let sampleSize = Number(encounter.veiledState?.sampleSize ?? 12);
  let peekedSampleKnown = peeked;
  const envelopeHtml = renderEnvelope(encounter);
  const tracker = createPointerTracker(container, { onHoverReversal });
  let detachTilt = () => {};

  function renderVault() {
    detachTilt();
    const prizeText = escapeHtml(Number(encounter.prize || 1000).toLocaleString('en-US'));
    const veiledAria = peekedSampleKnown
      ? `Choose Vessel II — Veiled unknown distribution, sampled ${escapeHtml(sampleVerdigris)} of ${escapeHtml(sampleSize)} Verdigris, Verdigris draw pays +${prizeText}`
      : `Choose Vessel II — Veiled unknown distribution, 100 marbles, Verdigris draw pays +${prizeText}`;
    const knownAria = `Choose Vessel I — Known 50/50 distribution, 50 Verdigris and 50 Vermilion, Verdigris draw pays +${prizeText}`;

    container.innerHTML = renderInstrumentShell(
      encounter,
      `
        <div class="urn-stage">
          ${envelopeHtml}
          <div class="urn-pair">
            <button type="button" class="urn-card is-known" data-urn="known" aria-label="${knownAria}" ${submitted ? 'disabled' : ''}>
              <canvas class="urn-canvas" id="urn-known-canvas" aria-hidden="true"></canvas>
              <span class="choice-key">1</span>
              <span class="urn-title">Vessel I · Known</span>
              <span class="urn-ratio">50 Verdigris · 50 Vermilion</span>
              <span class="choice-sub">Verdigris pays +${prizeText}</span>
            </button>

            <button type="button" class="urn-card is-veiled" data-urn="veiled" aria-label="${veiledAria}" ${submitted ? 'disabled' : ''}>
              <canvas class="urn-canvas" id="urn-veiled-canvas" aria-hidden="true"></canvas>
              <span class="choice-key">2</span>
              <span class="urn-title">Vessel II · Veiled</span>
              <span class="urn-ratio">${
                peekedSampleKnown
                  ? `Sampled ${escapeHtml(sampleVerdigris)}/${escapeHtml(sampleSize)} Verdigris`
                  : '100 Marbles · Unknown Split'
              }</span>
              <span class="choice-sub">Verdigris pays +${prizeText}</span>
            </button>
          </div>

          <div class="urn-peek">
            ${
              peekedSampleKnown
                ? `<span class="urn-peek-result">Peeking cost −${escapeHtml(encounter.peekCost)}: you saw ${escapeHtml(sampleVerdigris)} Verdigris, ${escapeHtml(sampleSize - sampleVerdigris)} Vermilion.</span>`
                : `<span>Hate guessing blind? Buy a 12-marble glimpse inside Vessel II.</span>
                   <button type="button" class="btn-ghost btn-sm" data-action="peek-vault">Pay ${escapeHtml(encounter.peekCost)} to Peek</button>`
            }
          </div>
        </div>
      `,
      'Keys: 1 (Vessel I) · 2 (Vessel II) · P (Peek)'
    );

    drawVesselCanvas(container.querySelector('#urn-known-canvas'), { known: true, peeked: false });
    drawVesselCanvas(container.querySelector('#urn-veiled-canvas'), {
      known: false,
      peeked: peekedSampleKnown,
      sampleVerdigris,
      sampleSize,
    });
    detachTilt = attachCardTiltAndTether(container, { onCardFocus, onCardBlur });
  }

  function choose(choice, cardEl) {
    if (submitted) return;
    submitted = true;
    onTick?.();
    cardEl?.classList.add('is-selected');
    container.querySelectorAll('button').forEach((b) => {
      b.disabled = true;
    });
    onCardBlur?.();
    onSubmit?.({ choice, peeked }, tracker.snapshot(didVisitGlassBox()));
  }

  function doPeek() {
    if (submitted || peeked) return;
    onTick?.();
    const res = onPeekVault?.();
    peeked = true;
    peekedSampleKnown = true;
    if (res) {
      sampleVerdigris = res.sampleVerdigris;
      sampleSize = res.sampleSize;
    }
    renderVault();
  }

  function handleClick(event) {
    const peekBtn = event.target.closest('[data-action="peek-vault"]');
    if (peekBtn) {
      doPeek();
      return;
    }
    const urn = event.target.closest('.urn-card');
    if (urn) choose(urn.dataset.urn, urn);
  }

  function handlePointerOver(event) {
    const urn = event.target.closest('.urn-card');
    if (urn) tracker.recordHover(urn.dataset.urn);
  }

  function handleKeyDown(event) {
    if (submitted || isDrawerOpen() || event.target.closest('summary, details')) return;
    if (event.key === '1') {
      event.preventDefault();
      choose('known', container.querySelector('[data-urn="known"]'));
    } else if (event.key === '2') {
      event.preventDefault();
      choose('veiled', container.querySelector('[data-urn="veiled"]'));
    } else if ((event.key === 'p' || event.key === 'P') && !peeked) {
      event.preventDefault();
      doPeek();
    }
  }

  renderVault();
  container.addEventListener('click', handleClick);
  container.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    detachTilt();
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountTemporalImpulse(container, encounter, { onSubmit, onPulse, onBurst, onSurprise, onHeartbeat }, didVisitGlassBox) {
  const totalRounds = Number(encounter.totalRounds || 4);
  const thresholds = Array.isArray(encounter.burstThresholds) ? encounter.burstThresholds : [0.65, 0.55, 0.72, 0.6];
  const results = [];
  let roundIdx = 0;
  let phase = 'idle';
  let ratio = 0.06;
  let rafId = null;
  let lastFrame = 0;
  let pulseStep = 0;
  let pauseTimer = null;
  let message = 'The point: will you bank early or push it? Press Begin (or Space). Bank before it snaps.';
  const startTime = performance.now();

  container.innerHTML = renderInstrumentShell(
    encounter,
    `
      <div class="aperture-stage" id="ap-stage">
        <canvas class="aperture-canvas" id="aperture-live-canvas" aria-label="Expanding ink aperture ring"></canvas>
        <div class="aperture-readout">
          <div>
            <span class="aperture-readout-label">Live Stake</span>
            <span class="aperture-readout-value" id="ap-stake">0</span>
          </div>
          <div>
            <span class="aperture-readout-label">Tension</span>
            <span class="aperture-readout-value" id="ap-ratio">6%</span>
          </div>
          <div>
            <span class="aperture-readout-label">Banked</span>
            <span class="aperture-readout-value" id="ap-banked">0</span>
          </div>
        </div>
        <div id="ap-msg" class="mono" style="font-size:0.75rem;color:var(--muted);text-align:center;" aria-live="polite"></div>
        <div class="aperture-actions">
          <button type="button" class="btn-primary" id="ap-main-btn">Begin Ring 1</button>
        </div>
        <div class="aperture-rounds" id="ap-rounds"></div>
        ${renderEnvelope(encounter)}
      </div>
    `,
    'Point: did you bank early or push it (average 50%, or two snaps)? · Spacebar or button'
  );

  const stageEl = container.querySelector('#ap-stage');
  const canvas = container.querySelector('#aperture-live-canvas');
  const ctx = canvas?.getContext('2d');
  const stakeEl = container.querySelector('#ap-stake');
  const ratioEl = container.querySelector('#ap-ratio');
  const bankedEl = container.querySelector('#ap-banked');
  const msgEl = container.querySelector('#ap-msg');
  const mainBtn = container.querySelector('#ap-main-btn');
  const roundsEl = container.querySelector('#ap-rounds');

  const cssW = 340;
  const cssH = 270;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas && ctx) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function updateHud() {
    const banked = results.reduce((sum, r) => sum + r.payout, 0);
    if (stakeEl) stakeEl.textContent = phase === 'expanding' || phase === 'paused' ? String(computeAperturePayout(ratio)) : '0';
    if (ratioEl) ratioEl.textContent = `${Math.round(ratio * 100)}%`;
    if (bankedEl) bankedEl.textContent = banked.toLocaleString('en-US');
    if (msgEl) msgEl.textContent = message;
    stageEl?.classList.toggle('is-danger', phase === 'expanding' && ratio >= 0.62);

    if (mainBtn) {
      if (phase === 'idle') {
        mainBtn.disabled = false;
        mainBtn.textContent = `Begin Ring ${roundIdx + 1}`;
      } else if (phase === 'expanding') {
        mainBtn.disabled = false;
        mainBtn.textContent = 'STOP & BANK';
      } else if (phase === 'paused') {
        mainBtn.disabled = true;
        mainBtn.textContent = roundIdx < totalRounds ? `Arming Ring ${roundIdx + 1}…` : 'Breaking open verdict…';
      } else {
        mainBtn.disabled = true;
        mainBtn.textContent = 'Complete';
      }
    }

    if (roundsEl) {
      roundsEl.innerHTML = Array.from({ length: totalRounds }, (_, i) => {
        const r = results[i];
        if (!r) {
          return `<div class="aperture-round${i === roundIdx && phase !== 'done' ? ' is-active' : ''}">Ring ${i + 1}</div>`;
        }
        return r.burst
          ? `<div class="aperture-round is-burst">R${i + 1} · Snap</div>`
          : `<div class="aperture-round is-banked">R${i + 1} · +${r.payout}</div>`;
      }).join('');
    }
  }

  function drawAperture(snapped = false) {
    if (!ctx) return;
    ctx.clearRect(0, 0, cssW, cssH);
    const cx = cssW / 2;
    const cy = cssH / 2;
    const maxR = 112;
    const curR = 18 + ratio * (maxR - 18);

    ctx.strokeStyle = '#CFC9BC';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = maxR - (i % 6 === 0 ? 8 : 4);
      ctx.strokeStyle = i % 6 === 0 ? '#5E5950' : '#CFC9BC';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
      ctx.stroke();
    }

    if (snapped) {
      ctx.strokeStyle = '#C84B31';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 12; i += 1) {
        const a0 = (i / 12) * Math.PI * 2 + 0.08;
        const a1 = a0 + 0.34;
        const shift = (i % 2 === 0 ? 1 : -1) * 8;
        ctx.beginPath();
        ctx.arc(cx, cy, curR + shift, a0, a1);
        ctx.stroke();
      }
      ctx.fillStyle = '#9C341F';
      ctx.font = '600 20px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SNAPPED', cx, cy);
      return;
    }

    const strokeCol = ratio > 0.68 ? '#C84B31' : ratio > 0.45 ? '#8D4932' : '#171614';
    ctx.fillStyle =
      ratio > 0.68
        ? 'rgba(200, 75, 49, 0.16)'
        : ratio > 0.45
          ? 'rgba(200, 75, 49, 0.08)'
          : 'rgba(42, 111, 104, 0.09)';
    ctx.beginPath();
    ctx.arc(cx, cy, curR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.6 + ratio * 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, curR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#171614';
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${computeAperturePayout(ratio)}`, cx, cy - 2);
  }

  function finishRound(burst) {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    const clampedStop = Math.max(0.05, Math.min(1, ratio));
    const payout = burst ? 0 : computeAperturePayout(clampedStop);
    results.push({ stopRatio: Number(clampedStop.toFixed(3)), burst, payout });

    if (burst) {
      onBurst?.();
      onSurprise?.(0.95);
      stageEl?.classList.remove('stage-shake');
      void stageEl?.offsetWidth;
      stageEl?.classList.add('stage-shake');
      message = `SNAPPED at ${Math.round(clampedStop * 100)}%. Pot gone.`;
    } else {
      message = `Banked +${payout} at ${Math.round(clampedStop * 100)}%.`;
    }

    roundIdx += 1;
    phase = roundIdx >= totalRounds ? 'done' : 'paused';
    drawAperture(burst);
    updateHud();

    pauseTimer = window.setTimeout(() => {
      if (roundIdx >= totalRounds) {
        onSubmit?.(
          { rounds: results },
          {
            latencyMs: Math.round(performance.now() - startTime),
            hoverChanges: 0,
            pathDirectness: 1,
            visitedGlassBox: didVisitGlassBox(),
          }
        );
      } else {
        ratio = 0.06;
        pulseStep = 0;
        phase = 'idle';
        message = `Ring ${roundIdx + 1} armed.${burst ? ' Do you chase it back — or flinch?' : ''}`;
        drawAperture(false);
        updateHud();
      }
    }, 850);
  }

  function stepFrame(now) {
    if (phase !== 'expanding') return;
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
    lastFrame = now;
    ratio += dt * (0.205 + ratio * 0.08);
    if (Math.floor(ratio * 12) > pulseStep) {
      pulseStep = Math.floor(ratio * 12);
      onPulse?.(ratio);
      if (ratio >= 0.62) onHeartbeat?.(ratio);
    }

    const threshold = thresholds[roundIdx] ?? 0.65;
    if (ratio >= threshold || ratio >= 0.99) {
      ratio = Math.min(ratio, threshold);
      finishRound(true);
      return;
    }

    drawAperture(false);
    updateHud();
    rafId = window.requestAnimationFrame(stepFrame);
  }

  function handleAction() {
    if (phase === 'idle') {
      phase = 'expanding';
      lastFrame = 0;
      message = 'Hold your nerve — or bank before it breaks.';
      updateHud();
      rafId = window.requestAnimationFrame(stepFrame);
    } else if (phase === 'expanding') {
      finishRound(false);
    }
  }

  function handleKeyDown(event) {
    if (isDrawerOpen()) return;
    if (event.key === ' ' || event.key === 'Enter') {
      if (event.target.closest('button') && event.target !== mainBtn) return;
      event.preventDefault();
      handleAction();
    }
  }

  mainBtn?.addEventListener('click', handleAction);
  document.addEventListener('keydown', handleKeyDown);
  drawAperture(false);
  updateHud();

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    if (pauseTimer !== null) window.clearTimeout(pauseTimer);
    mainBtn?.removeEventListener('click', handleAction);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function renderGhostPathSvg(hoverPath, metaContext) {
  const path = Array.isArray(hoverPath) ? hoverPath : [];
  const w = 520;
  const h = 180;
  const sx = (x) => ((x / 100) * w).toFixed(1);
  const sy = (y) => ((y / 100) * h).toFixed(1);

  if (path.length >= 2) {
    const d = path.map((pt, i) => `${i === 0 ? 'M' : 'L'}${sx(pt.x)},${sy(pt.y)}`).join(' ');
    const start = path[0];
    const end = path[path.length - 1];
    const dots = path
      .filter((_, i) => i % 4 === 0)
      .map((pt) => `<circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="2.2" fill="#C84B31" opacity="0.58" />`)
      .join('');

    return `
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Replay of your actual captured hover path during peak hesitation">
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#E3DDD0" stroke-width="1" stroke-dasharray="3 5" />
        <line x1="${w / 2}" y1="0" x2="${w / 2}" y2="${h}" stroke="#E3DDD0" stroke-width="1" stroke-dasharray="3 5" />
        <path d="${d}" fill="none" stroke="#171614" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />
        ${dots}
        <circle cx="${sx(start.x)}" cy="${sy(start.y)}" r="4" fill="#2A6F68" />
        <circle cx="${sx(end.x)}" cy="${sy(end.y)}" r="5" fill="#C84B31" />
        <text x="12" y="${h - 10}" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">Watch how you hesitated · ${escapeHtml(metaContext?.hoverChanges ?? 0)} switch${metaContext?.hoverChanges === 1 ? '' : 'es'}</text>
      </svg>
    `;
  }

  return `
    <div style="text-align:center;padding:1.5rem;font-family:var(--font-mono);font-size:0.76rem;color:var(--muted);">
      No mouse trail — keyboard strike (${metaContext?.latencyMs ? `${(metaContext.latencyMs / 1000).toFixed(1)}s pause` : 'instant decision'}).
    </div>
  `;
}

function mountMetaIntervention(container, encounter, { onSubmit, onTick, onHoverReversal, onCardFocus, onCardBlur }, didVisitGlassBox) {
  let submitted = false;
  const subtype = encounter.subtype;
  const envelopeHtml = renderEnvelope(encounter);
  const rawOptions = Array.isArray(encounter.options) ? encounter.options : [];
  const displayedOptions = subtype === 'inverted_ui' && rawOptions.length === 2 ? [rawOptions[1], rawOptions[0]] : rawOptions;

  let prefixHtml = '';
  if (subtype === 'ghost_replay') {
    prefixHtml = `
      <div class="ghost-overlay">
        ${renderGhostPathSvg(encounter.metaContext?.hoverPath, encounter.metaContext)}
      </div>
    `;
  } else if (subtype === 'inverted_ui') {
    prefixHtml = `
      <div class="inverted-notice">
        Look closely — I swapped left and right on purpose. Let’s see whether your eyes beat your thumb.
      </div>
    `;
  } else if (subtype === 'self_audit') {
    const plainTrait = TRAIT_PLAIN_NAMES[encounter.metaContext?.focusTrait] || String(encounter.metaContext?.focusTrait || 'trait');
    prefixHtml = `
      <div class="inverted-notice" style="border-left-color:var(--ink);background:rgba(23,22,20,0.05);color:var(--ink-soft);">
        Mirror check: <strong>${escapeHtml(plainTrait)}</strong> · ${escapeHtml(encounter.metaContext?.evidenceCount ?? 0)} clues gathered so far.
      </div>
    `;
  }

  const gridClass = subtype === 'self_audit' ? 'self-audit-grid' : 'choice-grid';
  const cardsHtml = displayedOptions
    .map(
      (opt) => `
        <button type="button" class="choice-card${subtype === 'inverted_ui' ? ' is-inverted' : ''}" data-option-id="${escapeHtml(opt.id)}">
          <div>
            <span class="choice-key">${escapeHtml(opt.key || '')}</span>
            <span class="choice-label">${escapeHtml(opt.label)}</span>
            <span class="choice-sub">${escapeHtml(opt.sub || '')}</span>
          </div>
          <div class="choice-hover-trace">
            <span>${subtype === 'inverted_ui' ? 'Swapped position' : `Key ${escapeHtml(opt.key || '')}`}</span>
            <span>→</span>
          </div>
        </button>
      `
    )
    .join('');

  container.innerHTML = renderInstrumentShell(
    encounter,
    `
      <div class="meta-frame">
        ${envelopeHtml}
        ${prefixHtml}
        <div class="${gridClass}">${cardsHtml}</div>
      </div>
    `,
    'Off the record · Keys match each plate’s labeled number'
  );

  const tracker = createPointerTracker(container.querySelector('.meta-frame'), { onHoverReversal });
  const detachTilt = attachCardTiltAndTether(container, { onCardFocus, onCardBlur });

  function commit(id, el) {
    if (submitted || !id) return;
    submitted = true;
    onTick?.();
    el?.classList.add('is-selected');
    container.querySelectorAll('.choice-card').forEach((c) => {
      c.disabled = true;
    });
    onCardBlur?.();
    onSubmit?.({ choice: id }, tracker.snapshot(didVisitGlassBox()));
  }

  function handleClick(event) {
    const card = event.target.closest('.choice-card');
    if (card) commit(card.dataset.optionId, card);
  }

  function handlePointerOver(event) {
    const card = event.target.closest('.choice-card');
    if (card) tracker.recordHover(card.dataset.optionId);
  }

  function handleKeyDown(event) {
    if (submitted || isDrawerOpen() || event.target.closest('summary, details')) return;
    const match = rawOptions.find((o) => String(o.key) === event.key);
    if (match) {
      event.preventDefault();
      commit(match.id, container.querySelector(`[data-option-id="${match.id}"]`));
    }
  }

  container.addEventListener('click', handleClick);
  container.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    detachTilt();
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function resolveVerdictVisuals(reveal) {
  const tag = reveal.verdictTag;
  if (tag === 'bluff' || reveal.bluffed) {
    return { cls: 'is-bluff', stamp: reveal.verdictStamp || 'DOUBLE BLUFF.', pulse: 'is-matched' };
  }
  if (tag === 'caught') {
    return { cls: 'is-caught', stamp: reveal.verdictStamp || 'CAUGHT.', pulse: 'is-matched' };
  }
  if (tag === 'outsmarted' || reveal.outsmarted) {
    return { cls: 'is-outsmarted', stamp: reveal.verdictStamp || 'OUTSMARTED.', pulse: 'is-outsmarted' };
  }
  if (tag === 'aligned') {
    return { cls: 'is-aligned', stamp: reveal.verdictStamp || 'NO DRIFT.', pulse: 'is-outsmarted' };
  }
  if (tag === 'unreadable') {
    return { cls: 'is-unreadable', stamp: reveal.verdictStamp || 'UNREADABLE.', pulse: 'is-outsmarted' };
  }
  if (reveal.matched) {
    return { cls: 'is-caught', stamp: reveal.verdictStamp || 'READ YOU.', pulse: 'is-matched' };
  }
  return { cls: 'is-outsmarted', stamp: reveal.verdictStamp || 'SLIPPED.', pulse: 'is-outsmarted' };
}

/**
 * Dramatic cracking-wax-seal suspense beat -> 3D card flip -> letterpress ink stamp reveal.
 */
export function renderReveal(
  container,
  reveal,
  { onContinue, onOpenGlassBox, onEnvelopeOpen, onStampSlam, skipSuspense = false } = {}
) {
  if (!container || !reveal) return () => {};

  let destroyed = false;
  let suspenseTimer = null;
  let keyCleanup = () => {};
  const verdict = resolveVerdictVisuals(reveal);

  function renderFinalCard(animateSlam) {
    if (destroyed) return;

    const panelCls =
      verdict.cls === 'is-outsmarted' || verdict.cls === 'is-aligned' || verdict.cls === 'is-unreadable'
        ? 'is-outsmarted'
        : 'is-matched';
    const shakeCls =
      animateSlam && (verdict.cls === 'is-caught' || verdict.cls === 'is-bluff') ? ' stage-shake' : '';

    const proof = reveal.proof;
    const proofHtml = proof
      ? `
        <details class="seal-proof-toggle" style="margin-top:1.25rem;">
          <summary class="proof-verified">${
            proof.verified ? 'Verify seal · ✓ Digest matched' : 'Verify seal · ✕ Mismatch'
          }</summary>
          <div class="seal-proof-body">
            <div><strong class="proof-verified">${
              proof.verified
                ? '✓ SHA-256 matches the salt and canonical payload.'
                : '✕ Hash verification mismatch.'
            }</strong></div>
            <div>HASH:<code class="seal-hash">${escapeHtml(proof.hash)}</code></div>
            <div>SALT:<code class="seal-hash">${escapeHtml(proof.salt)}</code></div>
            <div>PAYLOAD:<code class="seal-hash">${escapeHtml(proof.serialized)}</code></div>
          </div>
        </details>
      `
      : '';

    let bodyMetrics = `
      <div class="reveal-duet">
        <div class="reveal-duet-card is-system">
          <span class="reveal-metric-label">${reveal.visibility === 'bluff' ? 'Inside the real envelope' : 'NOESIS sealed'}</span>
          <div class="reveal-metric-value" style="font-size:1rem;font-family:var(--font-display);font-weight:600;margin-top:0.25rem;">${escapeHtml(reveal.predictedLabel || reveal.predictedId)}</div>
          <span class="chart-caption" style="display:block;margin-top:0.2rem;">${Math.round((reveal.predictionConfidence ?? 0.5) * 100)}% sure</span>
          ${
            reveal.publicPredictedLabel
              ? `<span class="chart-caption" style="display:block;margin-top:0.2rem;">${reveal.visibility === 'bluff' ? 'Label shown' : 'Said out loud'}: ${escapeHtml(reveal.publicPredictedLabel)}</span>`
              : ''
          }
        </div>
        <div class="reveal-duet-card is-player">
          <span class="reveal-metric-label">You chose</span>
          <div class="reveal-metric-value" style="font-size:1rem;font-family:var(--font-display);font-weight:600;margin-top:0.25rem;">${escapeHtml(reveal.chosenLabel || reveal.chosenId)}</div>
          <span class="chart-caption" style="display:block;margin-top:0.2rem;">Score: ${escapeHtml(reveal.scores?.playerScore ?? 0)} — ${escapeHtml(reveal.scores?.systemScore ?? 0)}</span>
        </div>
      </div>
    `;

    if (reveal.type === 'entropy_duel' && reveal.extra) {
      bodyMetrics = `
        <div class="reveal-metrics">
          <div class="reveal-metric">
            <span class="reveal-metric-label">L/R Balance</span>
            <span class="reveal-metric-value">${reveal.extra.entropyBits == null ? '—' : Number(reveal.extra.entropyBits).toFixed(2) + ' b'}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Tap hit rate</span>
            <span class="reveal-metric-value">${reveal.extra.systemAccuracy == null ? '—' : Math.round(reveal.extra.systemAccuracy * 100) + '%'}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Switch Rate</span>
            <span class="reveal-metric-value">${reveal.extra.alternationRate == null ? '—' : Math.round(reveal.extra.alternationRate * 100) + '%'}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Longest Run</span>
            <span class="reveal-metric-value">${escapeHtml(reveal.extra.maxRunLength ?? '—')}</span>
          </div>
        </div>
      `;
    } else if (reveal.type === 'trust_game' && reveal.extra) {
      bodyMetrics = `
        <div class="reveal-metrics">
          <div class="reveal-metric">
            <span class="reveal-metric-label">You</span>
            <span class="reveal-metric-value">${escapeHtml(reveal.extra.playerTotal)}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Them</span>
            <span class="reveal-metric-value">${escapeHtml(reveal.extra.counterpartTotal)}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Reciprocated</span>
            <span class="reveal-metric-value">${Math.round((reveal.extra.reciprocityRate ?? 0) * 100)}%</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Their Rule</span>
            <span class="reveal-metric-value" style="font-size:0.9rem;">${escapeHtml(reveal.extra.strategy?.name || '')}</span>
          </div>
        </div>
      `;
    } else if (reveal.type === 'temporal_impulse' && reveal.extra) {
      bodyMetrics = `
        <div class="reveal-metrics">
          <div class="reveal-metric">
            <span class="reveal-metric-label">Banked</span>
            <span class="reveal-metric-value">${escapeHtml(Number(reveal.extra.totalBanked ?? 0).toLocaleString('en-US'))}</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Avg Release</span>
            <span class="reveal-metric-value">${Math.round((reveal.extra.meanStopRatio ?? 0) * 100)}%</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Snaps</span>
            <span class="reveal-metric-value">${escapeHtml(reveal.extra.bursts ?? 0)} / 4</span>
          </div>
          <div class="reveal-metric">
            <span class="reveal-metric-label">Post-Snap Shift</span>
            <span class="reveal-metric-value">${reveal.extra.postBurstTilt >= 0 ? '+' : ''}${Math.round((reveal.extra.postBurstTilt ?? 0) * 100)}%</span>
          </div>
        </div>
      `;
    }

    if (reveal.type === 'trust_game' || reveal.type === 'temporal_impulse') {
      bodyMetrics += `
        <p class="reveal-guess">
          NOESIS ${reveal.proof ? 'sealed' : 'guessed'}: <strong>${escapeHtml(reveal.predictedLabel)}</strong><br />
          ${reveal.type === 'trust_game' ? 'You opened with' : 'You played'}: <strong>${escapeHtml(reveal.chosenLabel)}</strong>
        </p>
      `;
    }

    const pointHtml = reveal.pointTo
      ? `<p class="reveal-point ${reveal.pointTo === 'player' ? 'is-player' : 'is-system'}">+1 ${reveal.pointTo === 'player' ? 'You' : 'NOESIS'}</p>`
      : '';

    const humanNotes = Array.isArray(reveal.traitUpdates)
      ? reveal.traitUpdates
          .slice(0, 2)
          .map((u) => TRAIT_PLAIN_NAMES[u.traitKey] || u.traitKey)
          .filter(Boolean)
      : [];

    container.innerHTML = `
      <div class="reveal-flip-stage">
        <div class="reveal-card-inner">
          <article class="reveal-panel ${panelCls}${shakeCls}" style="position:relative;overflow:hidden;">
            <span class="reveal-pulse-ring ${verdict.pulse}" aria-hidden="true"></span>
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
              <span class="verdict-stamp ${verdict.cls}">${escapeHtml(verdict.stamp)}</span>
              ${
                reveal.badge
                  ? `<span class="reveal-badge ${verdict.cls === 'is-outsmarted' ? 'is-outsmarted' : verdict.cls === 'is-bluff' ? 'is-bluff' : 'is-matched'}">${escapeHtml(reveal.badge)}</span>`
                  : ''
              }
            </div>
            <h2 class="reveal-title">${escapeHtml(reveal.headline || 'Envelope Unsealed')}</h2>
            ${pointHtml}
            ${bodyMetrics}
            <p class="reveal-narrative">${escapeHtml(reveal.narrative || '')}</p>
            ${
              humanNotes.length
                ? `<p class="chart-caption" style="margin-top:0.9rem;">Logged under: ${humanNotes.map((n) => escapeHtml(n)).join(' · ')} <span style="opacity:0.75;">(open Glass Box for raw math)</span></p>`
                : ''
            }
            ${proofHtml}
            <div class="reveal-actions">
              <button type="button" class="btn-primary" data-action="continue">
                ${reveal.isCycleComplete ? 'Open Your Closing Dossier' : 'Next Round'}
              </button>
              <button type="button" class="btn-quiet" data-action="open-glassbox">Peek Inside Glass Box</button>
            </div>
          </article>
        </div>
      </div>
    `;

    if (animateSlam) {
      onStampSlam?.(
        verdict.cls === 'is-bluff'
          ? 'bluff'
          : verdict.cls === 'is-caught'
            ? 'caught'
            : verdict.cls === 'is-outsmarted' || verdict.cls === 'is-unreadable'
              ? 'outsmarted'
              : 'aligned'
      );
    }

    const handleClick = (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'continue') onContinue?.();
      else if (btn.dataset.action === 'open-glassbox') onOpenGlassBox?.();
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Enter' && isDrawerOpen()) return;
      if (event.key === 'Enter' && !event.target.closest('summary, details, button')) {
        event.preventDefault();
        onContinue?.();
      }
    };

    container.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    container.querySelector('[data-action="continue"]')?.focus();

    keyCleanup = () => {
      container.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }

  // Dramatic 720ms wax-crack suspense beat (skipped on reduced-motion or reload resume)
  if (!skipSuspense && !prefersReducedMotion() && reveal.proof) {
    onEnvelopeOpen?.();
    container.innerHTML = `
      <div class="reveal-suspense" role="status" aria-live="polite">
        <div class="wax-crack-stage" aria-hidden="true">
          <span class="wax-crack-left"></span>
          <span class="wax-crack-right"></span>
        </div>
        <p class="suspense-caption">Breaking the wax seal…</p>
      </div>
    `;
    suspenseTimer = window.setTimeout(() => {
      renderFinalCard(true);
    }, 740);
  } else {
    renderFinalCard(!skipSuspense && !prefersReducedMotion());
  }

  return () => {
    destroyed = true;
    if (suspenseTimer !== null) window.clearTimeout(suspenseTimer);
    keyCleanup();
  };
}
