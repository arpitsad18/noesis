/**
 * NOESIS — Room Zero: The Interrogation Desk UI
 *
 * Interactive opening interview with noir-archival desk chrome, typewriter
 * spoken cadence, timed instinct pressure wires, lie-detector press interrupts,
 * accumulating rubber stamps, and the closing Cold Read dossier slip.
 */

import { escapeHtml } from './glassbox.js';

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
  if (!list.length) return `<div class="dossier-tray" aria-label="Collected profile stamps"></div>`;
  return `
    <div class="dossier-tray" aria-label="Collected profile stamps">
      ${list.map((s) => `<span class="dossier-stamp">${escapeHtml(s)}</span>`).join('')}
    </div>
  `;
}

/**
 * Renders the active Room Zero interrogation question desk.
 */
export function renderInterrogation(container, state, handlers = {}) {
  if (!container || !state?.currentQuestion) return () => {};

  const {
    onAnswer,
    onSkip,
    onDeskClick,
    onInterrogatorLine,
    onPressAlert,
    onStamp,
    onUrgencyTick,
    onCardFocus,
    onCardBlur,
    onHoverReversal,
    onInterrogationUpdate,
  } = handlers;

  const q = state.currentQuestion;
  const deck = state.deck || {};
  const qNum = Number(state.index ?? 0) + 1;
  const total = Number(state.total ?? 6);
  const readPct = Math.max(0, Math.min(100, Math.round(Number(state.readPct ?? 12))));
  const options = Array.isArray(q.options) ? q.options : [];
  const isTimed = Boolean(q.timed);
  const timeLimitSec = Math.max(5, Number(q.timeLimitSec || 8));

  let startTime = performance.now();
  let hoverChanges = 0;
  let lastHoveredId = null;
  let reversalWhispered = false;
  let phase = state.activePress ? 'press' : 'asking'; // 'asking' | 'press' | 'revising' | 'reaction' | 'done'
  let pendingPress = state.activePress ? state.activePress.press : null;
  let pendingOptionId = state.activePress ? state.activePress.pendingOptionId : null;
  let lastReaction = null;

  let typeTimer = null;
  let typeDone = false;
  let pressureRaf = null;
  let pressureStart = 0;
  let lastTickSec = -1;
  let advanceTimer = null;
  let destroyed = false;
  const tiltCleanups = [];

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
    onInterrogationUpdate?.({ urgency: 0, readPct, pressActive: phase === 'press' });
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
          btn.style.setProperty('--ry', `${(px * 5.8).toFixed(2)}deg`);
          btn.style.setProperty('--rx', `${(-py * 4.6).toFixed(2)}deg`);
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
      if (readoutEl) {
        readoutEl.textContent = `${remaining.toFixed(1)}s`;
      }
      onInterrogationUpdate?.({ urgency, readPct, pressActive: false });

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

  function renderPanel() {
    if (destroyed) return;
    const liveRead = lastReaction?.readPct ?? readPct;
    const stampsToShow = lastReaction?.stamps ?? state.stamps;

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

    const pressHtml =
      phase === 'press' && pendingPress
        ? `
          <div class="press-interrupt-panel" role="alertdialog" aria-label="Interrogator pushback">
            <div class="press-eyebrow">Hold on — think about that</div>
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
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.4rem;">
              <span class="tempo-tag ${tempoClass(lastReaction.tempoTag)}">${escapeHtml(lastReaction.tempoTag || 'STEADY')}</span>
              <span class="dossier-stamp">${escapeHtml(lastReaction.stamp || 'NOTED')}</span>
            </div>
            <p style="margin:0;font-family:var(--font-display);font-style:italic;font-size:1.22rem;line-height:1.4;color:var(--ink);">
              “${escapeHtml(lastReaction.reaction || 'Noted.')}”
            </p>
            <p class="mono" style="margin:0.55rem 0 0;font-size:0.64rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);">
              Click or press Enter to continue
            </p>
          </div>
        `
        : '';

    const timedHtml =
      isTimed && phase === 'asking'
        ? `
          <div style="display:flex;align-items:center;gap:0.75rem;margin-top:0.95rem;">
            <div class="pressure-bar-wrap" style="flex:1 1 auto;">
              <div class="pressure-bar-fill" style="width:100%;"></div>
            </div>
            <span class="pressure-readout">${timeLimitSec.toFixed(1)}s</span>
          </div>
        `
        : '';

    const revisingHint =
      phase === 'revising'
        ? `<p class="mono" style="margin:0 0 0.7rem;font-size:0.69rem;letter-spacing:0.1em;text-transform:uppercase;color:var(--vermilion-ink);">Changed your story — pick another option.</p>`
        : '';

    container.innerHTML = `
      <section class="interrogation-stage view-enter" aria-label="Room Zero — Interrogation Desk">
        <div class="desk-case-bar">
          <div class="desk-case-left">
            <span class="desk-case-code">${escapeHtml(deck.caseCode || 'CASE 00')}</span>
            <span class="desk-case-title">${escapeHtml(deck.title || 'Intake Desk')}</span>
          </div>
          <div class="desk-case-right">
            <span class="rec-badge"><span class="rec-dot" aria-hidden="true"></span>REC · Q ${String(qNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
            <div class="read-meter" aria-label="Model read progress ${liveRead}%">
              <span>READ ${liveRead}%</span>
              <div class="read-meter-wrap"><div class="read-meter-fill" style="width:${liveRead}%;"></div></div>
            </div>
          </div>
        </div>

        <div class="interrogator-strip" data-action="finish-type">
          <div class="interrogator-label">Room Zero · ${escapeHtml(isTimed ? 'Quick Instinct' : q.kind || 'Inquiry')}</div>
          <h1 class="interrogator-prompt">${escapeHtml(phase === 'asking' && !typeDone && !prefersReducedMotion() ? '' : q.prompt)}${phase === 'asking' && !typeDone && !prefersReducedMotion() ? '<span class="interrogator-caret" aria-hidden="true"></span>' : ''}</h1>
          ${q.sub ? `<p class="interrogator-sub">${escapeHtml(q.sub)}</p>` : ''}
          ${timedHtml}
        </div>

        ${pressHtml}
        ${reactionHtml}
        ${revisingHint}

        ${phase === 'reaction' ? '' : `<div class="interrogation-options">${optionsHtml}</div>`}

        ${renderStampsTray(stampsToShow)}

        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;margin-top:0.25rem;">
          <span class="mono" style="font-size:0.65rem;letter-spacing:0.1em;text-transform:uppercase;color:rgba(245,240,230,0.68);">
            ${phase === 'press' ? 'Keys: H (Hold) · R (Revise)' : isTimed ? 'Answer before the wire runs out' : 'Keys: 1 · 2 · 3'}
          </span>
          <button type="button" class="interrogation-skip" data-action="skip-interrogation">Skip straight to the duel</button>
        </div>
      </section>
    `;

    attachTilts();
  }

  function advanceAfterReaction() {
    if (phase !== 'reaction') return;
    if (advanceTimer !== null) {
      window.clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    phase = 'done';
    onDeskClick?.();
    lastReaction?.onAdvance?.();
  }

  function submitChoice(optionId, extraMeta = {}) {
    if (phase !== 'asking' && phase !== 'revising' && !extraMeta.resolvedPress) return;
    stopTypewriter(q.prompt);
    stopPressure();
    onDeskClick?.();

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
      onInterrogationUpdate?.({ urgency: 0.72, readPct, pressActive: true });
      renderPanel();
      container.querySelector('[data-action="press-hold"]')?.focus();
      return;
    }

    const r = res.result || {};
    onStamp?.();
    onInterrogationUpdate?.({ urgency: 0, readPct: r.readPct ?? readPct, pressActive: false });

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
    renderPanel();

    advanceTimer = window.setTimeout(() => {
      advanceAfterReaction();
    }, 1350);
  }

  function skipTypewriterEarly() {
    if (typeDone) return;
    stopTypewriter(q.prompt);
    if (phase === 'asking' && isTimed && pressureRaf === null) {
      startTime = performance.now();
      startPressureTimer();
    }
  }

  function handleClick(event) {
    if (event.target.closest('[data-action="finish-type"]') && !typeDone) {
      skipTypewriterEarly();
      return;
    }
    const skipBtn = event.target.closest('[data-action="skip-interrogation"]');
    if (skipBtn) {
      stopPressure();
      onSkip?.();
      return;
    }
    if (event.target.closest('[data-action="advance-now"]')) {
      advanceAfterReaction();
      return;
    }
    if (event.target.closest('[data-action="press-hold"]') && phase === 'press') {
      submitChoice(pendingOptionId, {
        resolvedPress: true,
        pressed: true,
        revised: false,
      });
      return;
    }
    if (event.target.closest('[data-action="press-revise"]') && phase === 'press') {
      onDeskClick?.();
      phase = 'revising';
      onInterrogationUpdate?.({ urgency: 0.35, readPct, pressActive: false });
      renderPanel();
      container.querySelector('.int-option:not(:disabled)')?.focus();
      return;
    }
    const optBtn = event.target.closest('.int-option');
    if (optBtn && !optBtn.disabled) {
      submitChoice(optBtn.dataset.optionId);
    }
  }

  function handleKeyDown(event) {
    if (isDrawerOpen()) return;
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
        onDeskClick?.();
        phase = 'revising';
        onInterrogationUpdate?.({ urgency: 0.35, readPct, pressActive: false });
        renderPanel();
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

  renderPanel();
  onInterrogationUpdate?.({ urgency: 0, readPct, pressActive: phase === 'press' });

  // Fast tactile typewriter cadence (instant-complete on click/key)
  if (phase === 'asking' && !prefersReducedMotion()) {
    onInterrogatorLine?.();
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
    }, 22);
  } else {
    typeDone = true;
    startPressureTimer();
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    destroyed = true;
    stopTypewriter();
    stopPressure();
    clearTilts();
    if (advanceTimer !== null) window.clearTimeout(advanceTimer);
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

/**
 * Renders the closing Cold Read dossier slip slid across the Room Zero desk.
 */
export function renderColdRead(container, coldRead, handlers = {}) {
  if (!container || !coldRead) return () => {};
  const { onStartDuel, onNewCase, onOpenGlassBox } = handlers;

  const lines = Array.isArray(coldRead.profileLines) ? coldRead.profileLines : [];
  const stamps = Array.isArray(coldRead.stamps) ? coldRead.stamps : [];

  container.innerHTML = `
    <article class="cold-read-dossier view-enter" aria-label="Room Zero Cold Read Dossier">
      <div class="cold-read-top">
        <span class="cold-read-case">${escapeHtml(coldRead.caseCode || 'CASE 00')} · ${escapeHtml(coldRead.deckTitle || 'Cold Read')} · ${escapeHtml(coldRead.tempoLabel || 'Measured')}</span>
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
        <button type="button" class="btn-ghost" data-action="new-case">Try Another Case File</button>
        <button type="button" class="btn-quiet" data-action="open-glassbox">Inspect my notes</button>
      </div>
    </article>
  `;

  function handleClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'begin-duel') onStartDuel?.();
    else if (btn.dataset.action === 'new-case') onNewCase?.();
    else if (btn.dataset.action === 'open-glassbox') onOpenGlassBox?.();
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !isDrawerOpen() && !event.target.closest('button')) {
      event.preventDefault();
      onStartDuel?.();
    }
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);
  container.querySelector('[data-action="begin-duel"]')?.focus();

  return () => {
    container.removeEventListener('click', handleClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
