/**
 * NOESIS — Tactile Instrument Views
 *
 * Renders the Prologue, all 7 interactive psychological instruments
 * (with keyboard shortcuts, live Canvas 2D vessels & apertures, SVG ghost
 * path replays, and pointer-hesitation telemetry), and the cryptographic
 * reveal transition panel.
 */

import { computeAperturePayout, TRUST_PAYOFF_MATRIX } from '../engine/encounters.js';
import { escapeHtml } from './glassbox.js';

export { escapeHtml };

function createPointerTracker(zoneEl) {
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

    if (!firstPoint) {
      firstPoint = { x, y };
    }
    if (lastPoint) {
      totalDist += Math.hypot(x - lastPoint.x, y - lastPoint.y);
    }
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

function renderSealStamp(encounter) {
  const c = encounter.commitment;
  const vis = encounter.visibility;
  const pub = encounter.publicPrediction;

  if (!c?.hash && !pub) return '';

  const isBluff = vis === 'bluff';
  const modeLabel = isBluff
    ? 'Decoy Test · True Pick Sealed'
    : vis === 'announced'
      ? 'Openly Announced · Sealed'
      : 'SHA-256 Pre-Commitment Sealed';

  const hashPrefix = c?.hash ? `${c.hash.slice(0, 24)}…` : 'Computing digest…';
  const announceHtml = pub
    ? `
      <div class="seal-announce">
        ${
          isBluff
            ? `Displayed label: <strong>${escapeHtml(pub.label)}</strong>`
            : `NOESIS predicts: <strong>${escapeHtml(pub.label)}</strong>`
        }
        <span class="mono" style="font-size:0.74rem;color:var(--muted);margin-left:0.45rem;">(${Math.round((pub.confidence ?? 0.5) * 100)}% conf)</span>
      </div>
      <div class="seal-note">${escapeHtml(pub.note || '')}</div>
    `
    : `<div class="seal-note">This digest locks in NOESIS’s prediction before you interact. The salt and plaintext reveal afterward for independent verification.</div>`;

  return `
    <div class="seal-box ${isBluff ? 'seal-bluff' : ''}" role="region" aria-label="Cryptographic prediction commitment">
      <div class="seal-header">
        <span class="seal-status ${isBluff ? 'seal-bluff' : ''}">${isBluff ? '◆' : '●'} ${escapeHtml(modeLabel)}</span>
        <span class="mono" style="font-size:0.66rem;letter-spacing:0.1em;color:var(--muted);">${escapeHtml(c?.algorithm || 'SHA-256')}</span>
      </div>
      <div class="seal-hash" title="${escapeHtml(c?.hash || '')}">
        <span style="color:var(--muted);">DIGEST:</span> ${escapeHtml(hashPrefix)}
      </div>
      ${
        c?.hash
          ? `<details style="font-family:var(--font-mono);font-size:0.68rem;color:var(--muted);">
               <summary style="cursor:pointer;">Inspect full 64-char hash</summary>
               <div class="seal-hash" style="margin-top:0.35rem;">${escapeHtml(c.hash)}</div>
             </details>`
          : ''
      }
      ${announceHtml}
    </div>
  `;
}

function renderInstrumentShell(encounter, bodyHtml, hintText) {
  const turnNum = Number(encounter.turnIndex ?? 0) + 1;
  const totalTurns = Number(encounter.totalTurns ?? 12);
  const actLabel = String(encounter.act || 'observation').replace(/^./, (c) => c.toUpperCase());

  return `
    <section class="instrument view-enter" data-encounter-type="${escapeHtml(encounter.type)}">
      <div class="instrument-meta">
        <span><span class="instrument-archetype">${escapeHtml(encounter.eyebrow || encounter.type)}</span></span>
        <span>${escapeHtml(actLabel)} · ${turnNum} / ${totalTurns}</span>
      </div>
      <h1 class="instrument-title">${escapeHtml(encounter.title || 'Instrument')}</h1>
      ${
        encounter.subtitle
          ? `<p class="instrument-context" style="font-family:var(--font-display);font-style:italic;font-size:1.12rem;color:var(--muted);">${escapeHtml(encounter.subtitle)}</p>`
          : ''
      }
      <p class="instrument-prompt">${escapeHtml(encounter.prompt || '')}</p>
      <div class="instrument-body">
        ${bodyHtml}
      </div>
      <div class="instrument-footer">
        <span class="instrument-hint">${escapeHtml(hintText)}</span>
        <span>${escapeHtml(encounter.citation || '')}</span>
      </div>
    </section>
  `;
}

/**
 * Draws an archival glass vessel on a DPR-scaled Canvas 2D element.
 */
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

  // Archival vessel contour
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
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Clip interior for marbles / veil
  ctx.save();
  ctx.clip();

  const cols = 10;
  const rows = 8;
  let index = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const mx = cx - 44 + c * 9.8 + (r % 2 === 0 ? 0 : 3.2);
      const my = 126 - r * 9.6;
      if (known) {
        // Exact alternating 50/50 mineral verdigris / vermilion-ochre layout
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
      index += 1;
    }
  }
  ctx.globalAlpha = 1;

  if (!known) {
    // Diagonal linen veil hatching
    ctx.strokeStyle = 'rgba(23, 22, 20, 0.16)';
    ctx.lineWidth = 1;
    for (let x = -80; x < cssW + 80; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 65, cssH);
      ctx.stroke();
    }

    // Center question seal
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

    // If player paid to peek, show the 12 sampled marbles cleanly across the rim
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

  // Glass lip line
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 32, 16);
  ctx.lineTo(cx + 32, 16);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the Prologue title sheet.
 */
export function renderPrologue(container, { hasSaved = false, savedSummary = null, onStart, onResume } = {}) {
  if (!container) return () => {};

  const startTime = performance.now();
  let pointerDistance = 0;
  let lastPt = null;

  function onPointerMove(event) {
    if (lastPt) {
      pointerDistance += Math.hypot(event.clientX - lastPt.x, event.clientY - lastPt.y);
    }
    lastPt = { x: event.clientX, y: event.clientY };
  }

  container.innerHTML = `
    <section class="prologue view-enter">
      <p class="prologue-eyebrow">An Archival Instrument of Mind &amp; Prediction</p>
      <h1 class="prologue-title">NOESIS</h1>
      <p class="prologue-subtitle">A mirror that predicts — and lets you watch it think.</p>
      <p class="prologue-lead">
        Twelve calibrated instruments test how you weigh certainty against opacity, fairness against vigilance, and expectation against defiance. Every sealed forecast is locked with SHA-256 before you move — and every belief the machine forms sits open inside the Glass Box.
      </p>

      <div class="prologue-actions">
        <button type="button" class="btn-primary" data-action="start-fresh">Enter the Instrument</button>
        ${
          hasSaved
            ? `<button type="button" class="btn-ghost" data-action="resume-session">Resume Session</button>`
            : ''
        }
      </div>

      ${
        hasSaved && savedSummary
          ? `<div class="prologue-meta"><span>Saved Locally: ${escapeHtml(savedSummary)}</span></div>`
          : `<div class="prologue-meta"><span>7 Instrument Archetypes</span><span>·</span><span>SHA-256 Commitments</span><span>·</span><span>12 Latent Dimensions</span></div>`
      }

      <p class="privacy-pledge">
        <strong>Privacy by architecture.</strong> Zero servers, zero trackers, zero outbound telemetry. All Bayesian inference, sequence modeling, and cryptographic proofs execute locally inside your browser and may be inspected or erased at any moment.
      </p>
    </section>
  `;

  function handleClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const signal = {
      waitMs: Math.round(performance.now() - startTime),
      pointerDistance: Math.round(pointerDistance),
    };
    if (btn.dataset.action === 'start-fresh') {
      onStart?.(signal);
    } else if (btn.dataset.action === 'resume-session') {
      onResume?.();
    }
  }

  container.addEventListener('click', handleClick);
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  return () => {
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
  } = handlers;

  const visitedGlassBoxFn = typeof ctx.didVisitGlassBox === 'function' ? ctx.didVisitGlassBox : () => false;

  if (encounter.type === 'entropy_duel') {
    return mountEntropyDuel(container, encounter, { onEntropyRound, onSubmit, onTick, onSurprise }, visitedGlassBoxFn);
  }
  if (encounter.type === 'trust_game') {
    return mountTrustGame(container, encounter, { onTrustRound, onSubmit, onTick }, visitedGlassBoxFn);
  }
  if (encounter.type === 'ambiguity_vault') {
    return mountAmbiguityVault(container, encounter, { onPeekVault, onSubmit, onTick }, visitedGlassBoxFn);
  }
  if (encounter.type === 'temporal_impulse') {
    return mountTemporalImpulse(container, encounter, { onSubmit, onPulse, onBurst, onSurprise }, visitedGlassBoxFn);
  }
  if (encounter.type === 'meta_intervention') {
    return mountMetaIntervention(container, encounter, { onSubmit, onTick }, visitedGlassBoxFn);
  }
  // tactile_dilemma & sealed_prediction share tactile choice plates + seal stamp
  return mountChoiceInstrument(container, encounter, { onSubmit, onTick }, visitedGlassBoxFn);
}

function mountChoiceInstrument(container, encounter, { onSubmit, onTick }, didVisitGlassBox) {
  let submitted = false;
  const options = Array.isArray(encounter.options) ? encounter.options : [];
  const sealHtml = renderSealStamp(encounter);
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
            <span>Select plate ${escapeHtml(opt.key || idx + 1)}</span>
            <span>→</span>
          </div>
        </button>
      `
    )
    .join('');

  container.innerHTML = renderInstrumentShell(
    encounter,
    `${sealHtml}<div class="${gridClass}">${cardsHtml}</div>`,
    'Keys: 1 / 2 or Arrow keys · Glass Box available anytime'
  );

  const tracker = createPointerTracker(container.querySelector('.instrument-body'));

  function commitChoice(optionId, btnEl) {
    if (submitted || !optionId) return;
    submitted = true;
    onTick?.();
    btnEl?.classList.add('is-selected');
    container.querySelectorAll('.choice-card').forEach((el) => {
      el.disabled = true;
    });
    const telemetry = tracker.snapshot(didVisitGlassBox());
    onSubmit?.({ choice: optionId }, telemetry);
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
    if (submitted || event.target.closest('#glassbox-drawer') || document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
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
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountEntropyDuel(container, encounter, { onEntropyRound, onSubmit, onTick, onSurprise }, didVisitGlassBox) {
  let finished = false;
  let timerId = null;
  const total = Number(encounter.totalRounds || 14);
  const existingRounds = Array.isArray(encounter.entropyState?.rounds) ? [...encounter.entropyState.rounds] : [];
  let lastFeedback = 'Press LEFT or RIGHT to start the Markov stream.';
  let lastClass = '';

  const startTime = performance.now();

  function renderDuel() {
    const doneCount = existingRounds.length;
    const sysHits = existingRounds.filter((r) => r.matched).length;
    const streakBreaks = existingRounds.filter((r) => r.streakBroke).length;
    const latest = existingRounds[doneCount - 1] || null;
    const acc = doneCount > 0 ? Math.round((sysHits / doneCount) * 100) : 0;
    const entropyBits = latest ? Number(latest.runningEntropy).toFixed(2) : '—';

    const cellsHtml = Array.from({ length: total }, (_, idx) => {
      const r = existingRounds[idx];
      if (!r) {
        return `<div class="duel-cell${idx === doneCount ? ' is-current' : ''}"><span>${idx + 1}</span></div>`;
      }
      const cls = r.matched ? 'is-match' : 'is-outsmart';
      const shock = r.streakBroke && idx === doneCount - 1 ? ' is-shock' : '';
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
              <span class="duel-meter-label">Machine Hits</span>
              <span class="duel-meter-value">${doneCount > 0 ? `${acc}%` : '—'}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${doneCount > 0 ? acc : 0}%;background:${acc >= 58 ? 'var(--vermilion)' : 'var(--verdigris)'}"></div></div>
            </div>
            <div class="duel-meter">
              <span class="duel-meter-label">Shannon Entropy</span>
              <span class="duel-meter-value">${entropyBits}${latest ? ' b' : ''}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${latest ? Math.min(100, Number(latest.runningEntropy) * 100) : 0}%;background:var(--verdigris)"></div></div>
            </div>
            <div class="duel-meter">
              <span class="duel-meter-label">Streaks Broken</span>
              <span class="duel-meter-value">${streakBreaks}</span>
              <div class="duel-meter-bar"><div class="duel-meter-fill" style="width:${Math.min(100, streakBreaks * 20)}%;background:var(--ink)"></div></div>
            </div>
          </div>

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
      'Top letter = your move · Bottom letter = NOESIS forecast · 1.00 bits/move = fair coin'
    );
  }

  function step(symbol) {
    if (finished || existingRounds.length >= total) return;
    onTick?.();
    const round = onEntropyRound?.(symbol);
    if (!round) return;
    existingRounds.push(round);

    if (round.streakBroke) {
      lastClass = 'is-outsmart';
      lastFeedback = `Streak broken — NOESIS leaned ${round.predicted} (${Math.round(round.confidence * 100)}% conf) and you emitted ${round.symbol}.`;
      onSurprise?.(0.95);
    } else if (round.matched) {
      lastClass = 'is-match';
      lastFeedback = `Machine matched ${round.symbol} via ${round.dominantMechanism || 'Markov rhythm'}.`;
    } else {
      lastClass = 'is-outsmart';
      lastFeedback = `Missed — predicted ${round.predicted}, received ${round.symbol}.`;
    }

    if (round.done || existingRounds.length >= total) {
      finished = true;
      renderDuel();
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

    renderDuel();
  }

  function handleClick(event) {
    const btn = event.target.closest('.duel-btn');
    if (btn) step(btn.dataset.symbol);
  }

  function handleKeyDown(event) {
    if (finished || document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
    if (event.key === 'ArrowLeft' || event.key === '1' || event.key === 'l' || event.key === 'L') {
      event.preventDefault();
      step('L');
    } else if (event.key === 'ArrowRight' || event.key === '2' || event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      step('R');
    }
  }

  renderDuel();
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

function mountTrustGame(container, encounter, { onTrustRound, onSubmit, onTick }, didVisitGlassBox) {
  let finished = false;
  let timerId = null;
  const totalRounds = Number(encounter.totalRounds || 5);
  const rounds = Array.isArray(encounter.trustState?.rounds) ? [...encounter.trustState.rounds] : [];
  const options = Array.isArray(encounter.options) ? encounter.options : [];
  const tracker = createPointerTracker(container);

  function renderLedger() {
    const playerTotal = rounds.reduce((acc, r) => acc + r.playerPayoff, 0);
    const otherTotal = rounds.reduce((acc, r) => acc + r.counterpartPayoff, 0);
    const rowsHtml = Array.from({ length: totalRounds }, (_, i) => {
      const r = rounds[i];
      if (!r) {
        return `
          <div class="ledger-round${i === rounds.length ? ' is-current' : ''}">
            <span>Rd ${i + 1}</span>
            <span style="color:var(--muted-light);">${i === rounds.length ? 'Awaiting move…' : '—'}</span>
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
              <th>Your Action</th>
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
            <span>Your Total: ${playerTotal}</span>
            <span>Other Total: ${otherTotal}</span>
            <span>Delta</span>
          </div>
          ${rowsHtml}
        </div>

        <div class="ledger-actions">${actionsHtml}</div>
        ${
          finished
            ? `<div class="ledger-reveal">Round ${totalRounds} recorded. Revealing counterpart’s hidden strategy rule…</div>`
            : ''
        }
      `,
      'Keys: 1 (Entrust) · 2 (Split) · 3 (Take) · Rule reveals after Round 5'
    );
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

  function handleKeyDown(event) {
    if (finished || document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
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
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    tracker.destroy();
    if (timerId !== null) window.clearTimeout(timerId);
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountAmbiguityVault(container, encounter, { onPeekVault, onSubmit, onTick }, didVisitGlassBox) {
  let submitted = false;
  let peeked = Boolean(encounter.veiledState?.peeked);
  let sampleVerdigris = Number(encounter.veiledState?.sampleVerdigris ?? 0);
  let sampleSize = Number(encounter.veiledState?.sampleSize ?? 12);
  let peekedSampleKnown = peeked;
  const sealHtml = renderSealStamp(encounter);
  const tracker = createPointerTracker(container);

  function renderVault() {
    const prizeText = escapeHtml(Number(encounter.prize || 1000).toLocaleString('en-US'));
    const veiledAria = peekedSampleKnown
      ? `Choose Vessel II — Veiled unknown distribution, sampled ${escapeHtml(sampleVerdigris)} of ${escapeHtml(sampleSize)} Verdigris, Verdigris draw pays +${prizeText}`
      : `Choose Vessel II — Veiled unknown distribution, 100 marbles, Verdigris draw pays +${prizeText}`;
    const knownAria = `Choose Vessel I — Known 50/50 distribution, 50 Verdigris and 50 Vermilion, Verdigris draw pays +${prizeText}`;

    container.innerHTML = renderInstrumentShell(
      encounter,
      `
        <div class="urn-stage">
          ${sealHtml}
          <div class="urn-pair">
            <button type="button" class="urn-card is-known" data-urn="known" aria-label="${knownAria}" ${submitted ? 'disabled' : ''}>
              <canvas class="urn-canvas" id="urn-known-canvas" aria-hidden="true"></canvas>
              <span class="choice-key">1</span>
              <span class="urn-title">Vessel I · Known</span>
              <span class="urn-ratio">50 Verdigris · 50 Vermilion</span>
              <span class="choice-sub">Verdigris draw pays +${prizeText}</span>
            </button>

            <button type="button" class="urn-card is-veiled" data-urn="veiled" aria-label="${veiledAria}" ${submitted ? 'disabled' : ''}>
              <canvas class="urn-canvas" id="urn-veiled-canvas" aria-hidden="true"></canvas>
              <span class="choice-key">2</span>
              <span class="urn-title">Vessel II · Veiled</span>
              <span class="urn-ratio">${
                peekedSampleKnown
                  ? `Sampled ${escapeHtml(sampleVerdigris)}/${escapeHtml(sampleSize)} Verdigris`
                  : '100 Marbles · Undisclosed Split'
              }</span>
              <span class="choice-sub">Verdigris draw pays +${prizeText}</span>
            </button>
          </div>

          <div class="urn-peek">
            ${
              peekedSampleKnown
                ? `<span class="urn-peek-result">Inspection paid (−${escapeHtml(encounter.peekCost)} credits): ${sampleVerdigris} Verdigris, ${sampleSize - sampleVerdigris} Vermilion in 12-marble draw.</span>`
                : `<span>Curious before committing? Draw a 12-marble sample from Vessel II.</span>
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
  }

  function choose(choice, cardEl) {
    if (submitted) return;
    submitted = true;
    onTick?.();
    cardEl?.classList.add('is-selected');
    container.querySelectorAll('button').forEach((b) => {
      b.disabled = true;
    });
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
    if (submitted || document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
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
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

function mountTemporalImpulse(container, encounter, { onSubmit, onPulse, onBurst, onSurprise }, didVisitGlassBox) {
  const totalRounds = Number(encounter.totalRounds || 4);
  const thresholds = Array.isArray(encounter.burstThresholds) ? encounter.burstThresholds : [0.65, 0.55, 0.72, 0.6];
  const results = [];
  let roundIdx = 0;
  let phase = 'idle'; // 'idle' | 'expanding' | 'paused' | 'done'
  let ratio = 0.06;
  let rafId = null;
  let lastFrame = 0;
  let pulseStep = 0;
  let pauseTimer = null;
  let message = 'Press Begin (or Space) to expand Ring 1. Stop before the tension breaks.';
  const startTime = performance.now();

  container.innerHTML = renderInstrumentShell(
    encounter,
    `
      <div class="aperture-stage">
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
            <span class="aperture-readout-label">Total Banked</span>
            <span class="aperture-readout-value" id="ap-banked">0</span>
          </div>
        </div>
        <div id="ap-msg" class="mono" style="font-size:0.75rem;color:var(--muted);text-align:center;" aria-live="polite"></div>
        <div class="aperture-actions">
          <button type="button" class="btn-primary" id="ap-main-btn">Begin Ring 1</button>
        </div>
        <div class="aperture-rounds" id="ap-rounds"></div>
      </div>
    `,
    'Spacebar or button to expand & stop · Unannounced snap threshold per ring'
  );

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

    if (mainBtn) {
      if (phase === 'idle') {
        mainBtn.disabled = false;
        mainBtn.textContent = `Begin Ring ${roundIdx + 1}`;
      } else if (phase === 'expanding') {
        mainBtn.disabled = false;
        mainBtn.textContent = 'STOP & BANK';
      } else if (phase === 'paused') {
        mainBtn.disabled = true;
        mainBtn.textContent = roundIdx < totalRounds ? `Preparing Ring ${roundIdx + 1}…` : 'Compiling Result…';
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

    // Outer calibration bezel
    ctx.strokeStyle = '#CFC9BC';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle ticks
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
      // Fracture ring on ink snap
      ctx.strokeStyle = '#C84B31';
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i += 1) {
        const a0 = (i / 12) * Math.PI * 2 + 0.08;
        const a1 = a0 + 0.34;
        const shift = (i % 2 === 0 ? 1 : -1) * 7;
        ctx.beginPath();
        ctx.arc(cx, cy, curR + shift, a0, a1);
        ctx.stroke();
      }
      ctx.fillStyle = '#9C341F';
      ctx.font = '600 18px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SNAPPED', cx, cy);
      return;
    }

    // Active aperture fill & ink stroke transitioning calmly toward vermilion
    const strokeCol = ratio > 0.72 ? '#C84B31' : ratio > 0.48 ? '#8D4932' : '#171614';
    ctx.fillStyle =
      ratio > 0.72
        ? 'rgba(200, 75, 49, 0.14)'
        : ratio > 0.48
          ? 'rgba(200, 75, 49, 0.07)'
          : 'rgba(42, 111, 104, 0.09)';
    ctx.beginPath();
    ctx.arc(cx, cy, curR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.6 + ratio * 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, curR, 0, Math.PI * 2);
    ctx.stroke();

    // Inner value readout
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
      onSurprise?.(0.9);
      message = `Ring ${roundIdx + 1} snapped at ${Math.round(clampedStop * 100)}%. Payout forfeited.`;
    } else {
      message = `Ring ${roundIdx + 1} banked +${payout} at ${Math.round(clampedStop * 100)}%.`;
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
        message = `Ring ${roundIdx + 1} armed.${burst ? ' Watch whether you chase or retreat.' : ''}`;
        drawAperture(false);
        updateHud();
      }
    }, 850);
  }

  function stepFrame(now) {
    if (phase !== 'expanding') return;
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
    lastFrame = now;
    // Steady progressive tension curve ~4.5s from 6% to 100%
    ratio += dt * (0.205 + ratio * 0.08);
    if (Math.floor(ratio * 12) > pulseStep) {
      pulseStep = Math.floor(ratio * 12);
      onPulse?.(ratio);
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
      message = 'Expanding — stop whenever the risk feels heavy.';
      updateHud();
      rafId = window.requestAnimationFrame(stepFrame);
    } else if (phase === 'expanding') {
      finishRound(false);
    }
  }

  function handleKeyDown(event) {
    if (document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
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
      .map((pt) => `<circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="2.2" fill="#C84B31" opacity="0.55" />`)
      .join('');

    return `
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Replay of your actual captured hover path during peak hesitation">
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#E3DDD0" stroke-width="1" stroke-dasharray="3 5" />
        <line x1="${w / 2}" y1="0" x2="${w / 2}" y2="${h}" stroke="#E3DDD0" stroke-width="1" stroke-dasharray="3 5" />
        <path d="${d}" fill="none" stroke="#171614" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.8" />
        ${dots}
        <circle cx="${sx(start.x)}" cy="${sy(start.y)}" r="4" fill="#2A6F68" />
        <circle cx="${sx(end.x)}" cy="${sy(end.y)}" r="5" fill="#C84B31" />
        <text x="12" y="${h - 10}" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">Captured trail (${path.length} pts · ${metaContext?.hoverChanges ?? 0} switches)</text>
      </svg>
    `;
  }

  return `
    <div style="text-align:center;padding:1.5rem;font-family:var(--font-mono);font-size:0.76rem;color:var(--muted);">
      Keyboard-driven choice recorded (${metaContext?.latencyMs ? `${(metaContext.latencyMs / 1000).toFixed(1)}s pause` : 'no mouse sweep captured'}).
    </div>
  `;
}

function mountMetaIntervention(container, encounter, { onSubmit, onTick }, didVisitGlassBox) {
  let submitted = false;
  const subtype = encounter.subtype;
  const sealHtml = renderSealStamp(encounter);
  const rawOptions = Array.isArray(encounter.options) ? encounter.options : [];
  // Intentionally swap plate positions for inverted_ui fourth-wall test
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
        Notice: plate positions were intentionally reversed (Key 2 sits on the left, Key 1 sits on the right).
      </div>
    `;
  } else if (subtype === 'self_audit') {
    prefixHtml = `
      <div class="inverted-notice" style="border-left-color:var(--ink);background:rgba(23,22,20,0.05);color:var(--ink-soft);">
        Focus dimension: <strong>${escapeHtml(String(encounter.metaContext?.focusTrait || '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()))}</strong> · ${escapeHtml(encounter.metaContext?.evidenceCount ?? 0)} prior observations recorded locally.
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
            <span>${subtype === 'inverted_ui' ? 'Reversed placement' : `Select plate ${escapeHtml(opt.key || '')}`}</span>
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
        ${sealHtml}
        ${prefixHtml}
        <div class="${gridClass}">${cardsHtml}</div>
      </div>
    `,
    'Fourth-wall breach · Keys: 1 / 2 match each plate’s labeled key'
  );

  const tracker = createPointerTracker(container.querySelector('.meta-frame'));

  function commit(id, el) {
    if (submitted || !id) return;
    submitted = true;
    onTick?.();
    el?.classList.add('is-selected');
    container.querySelectorAll('.choice-card').forEach((c) => {
      c.disabled = true;
    });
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
    if (submitted || document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') return;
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
    tracker.destroy();
    container.removeEventListener('click', handleClick);
    container.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

/**
 * Renders the crisp cryptographic reveal & interpretation panel after any encounter.
 */
export function renderReveal(container, reveal, { onContinue, onOpenGlassBox } = {}) {
  if (!container || !reveal) return () => {};

  const panelCls = reveal.outsmarted ? 'is-outsmarted' : reveal.matched ? 'is-matched' : '';
  const badgeCls = reveal.bluffed
    ? 'is-bluff'
    : reveal.outsmarted
      ? 'is-outsmarted'
      : reveal.matched
        ? 'is-matched'
        : '';

  const proof = reveal.proof;
  const proofHtml = proof
    ? `
      <div class="reveal-proof ${proof.verified ? (reveal.bluffed ? 'is-bluff' : '') : 'is-broken'}">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.35rem;">
          <strong>${proof.verified ? '✓ Hash verified against salt + payload' : '✕ Hash verification mismatch'}</strong>
          <span>${escapeHtml(proof.algorithm || 'SHA-256')}</span>
        </div>
        <div><span style="color:var(--muted);">HASH:</span> ${escapeHtml(proof.hash)}</div>
        <details style="margin-top:0.45rem;">
          <summary style="cursor:pointer;color:var(--muted);">Inspect salt &amp; canonical JSON</summary>
          <div style="margin-top:0.35rem;"><span style="color:var(--muted);">SALT:</span> ${escapeHtml(proof.salt)}</div>
          <div style="margin-top:0.25rem;"><span style="color:var(--muted);">PAYLOAD:</span> ${escapeHtml(proof.serialized)}</div>
        </details>
      </div>
    `
    : '';

  let extraMetrics = `
    <div class="reveal-metric">
      <span class="reveal-metric-label">Your Choice</span>
      <span class="reveal-metric-value" style="font-size:0.9rem;">${escapeHtml(reveal.chosenLabel || reveal.chosenId)}</span>
    </div>
    <div class="reveal-metric">
      <span class="reveal-metric-label">${reveal.visibility === 'bluff' ? 'True Sealed Guess' : 'NOESIS Forecast'}</span>
      <span class="reveal-metric-value" style="font-size:0.9rem;">${escapeHtml(reveal.predictedLabel || reveal.predictedId)}</span>
    </div>
    <div class="reveal-metric">
      <span class="reveal-metric-label">Confidence</span>
      <span class="reveal-metric-value">${Math.round((reveal.predictionConfidence ?? 0.5) * 100)}%</span>
    </div>
    <div class="reveal-metric">
      <span class="reveal-metric-label">Ledger</span>
      <span class="reveal-metric-value">${escapeHtml(reveal.scores?.playerScore ?? 0)} – ${escapeHtml(reveal.scores?.systemScore ?? 0)}</span>
    </div>
  `;

  if (reveal.type === 'entropy_duel' && reveal.extra) {
    extraMetrics = `
      <div class="reveal-metric">
        <span class="reveal-metric-label">Entropy Rate</span>
        <span class="reveal-metric-value">${Number(reveal.extra.entropyBits ?? 0).toFixed(2)} b</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Machine Accuracy</span>
        <span class="reveal-metric-value">${Math.round((reveal.extra.systemAccuracy ?? 0) * 100)}%</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Alternation</span>
        <span class="reveal-metric-value">${Math.round((reveal.extra.alternationRate ?? 0) * 100)}%</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Longest Run</span>
        <span class="reveal-metric-value">${escapeHtml(reveal.extra.maxRunLength ?? 1)}</span>
      </div>
    `;
  } else if (reveal.type === 'trust_game' && reveal.extra) {
    extraMetrics = `
      <div class="reveal-metric">
        <span class="reveal-metric-label">Your Total</span>
        <span class="reveal-metric-value">${escapeHtml(reveal.extra.playerTotal)}</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Counterpart</span>
        <span class="reveal-metric-value">${escapeHtml(reveal.extra.counterpartTotal)}</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Reciprocity</span>
        <span class="reveal-metric-value">${Math.round((reveal.extra.reciprocityRate ?? 0) * 100)}%</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Rule</span>
        <span class="reveal-metric-value" style="font-size:0.86rem;">${escapeHtml(reveal.extra.strategy?.name || '')}</span>
      </div>
    `;
  } else if (reveal.type === 'temporal_impulse' && reveal.extra) {
    extraMetrics = `
      <div class="reveal-metric">
        <span class="reveal-metric-label">Total Banked</span>
        <span class="reveal-metric-value">${escapeHtml(Number(reveal.extra.totalBanked ?? 0).toLocaleString('en-US'))}</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Mean Stop</span>
        <span class="reveal-metric-value">${Math.round((reveal.extra.meanStopRatio ?? 0) * 100)}%</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Snaps</span>
        <span class="reveal-metric-value">${escapeHtml(reveal.extra.bursts ?? 0)} / 4</span>
      </div>
      <div class="reveal-metric">
        <span class="reveal-metric-label">Post-Snap Tilt</span>
        <span class="reveal-metric-value">${reveal.extra.postBurstTilt >= 0 ? '+' : ''}${Math.round((reveal.extra.postBurstTilt ?? 0) * 100)}%</span>
      </div>
    `;
  }

  const updates = Array.isArray(reveal.traitUpdates) ? reveal.traitUpdates.slice(0, 3) : [];
  const updateNote = updates.length
    ? `<p class="chart-caption" style="margin-top:1rem;">Model shift: ${updates.map((u) => `${escapeHtml(u.traitKey)} → ${Math.round((u.mean ?? 0.5) * 100)}%`).join(' · ')}</p>`
    : '';

  container.innerHTML = `
    <article class="reveal-panel ${panelCls}">
      <span class="reveal-badge ${badgeCls}">${escapeHtml(reveal.badge || (reveal.matched ? 'Matched' : 'Diverged'))}</span>
      <h2 class="reveal-title">${escapeHtml(reveal.headline || 'Observation Recorded')}</h2>
      <div class="reveal-metrics">${extraMetrics}</div>
      <p class="reveal-narrative">${escapeHtml(reveal.narrative || '')}</p>
      ${proofHtml}
      ${updateNote}
      <div class="reveal-actions">
        <button type="button" class="btn-primary" data-action="continue">
          ${reveal.isCycleComplete ? 'Unseal Act IV Monograph' : 'Continue to Next Instrument'}
        </button>
        <button type="button" class="btn-quiet" data-action="open-glassbox">Inspect Glass Box</button>
      </div>
    </article>
  `;

  function handleClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'continue') onContinue?.();
    else if (btn.dataset.action === 'open-glassbox') onOpenGlassBox?.();
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && document.getElementById('glassbox-drawer')?.getAttribute('aria-hidden') === 'false') {
      return;
    }
    if (event.key === 'Enter' && !event.target.closest('summary, details, button')) {
      event.preventDefault();
      onContinue?.();
    }
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);
  container.querySelector('[data-action="continue"]')?.focus();

  return () => {
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
