/**
 * NOESIS — Act I: HOLD THE BEAM (35mm Projector Escape UI)
 *
 * Tactile, replayable 6-hall tactical escape projected inside the dark
 * sepia-tungsten auditorium. Zero personality questionnaire — immediate goal,
 * clear risk (Fuses + Frames), visual lens tell, Feint decoys to backfire the
 * building's bolts, full desktop keyboard/mouse + phone tap/swipe support,
 * and a post-run SVG replay map showing every move vs. every bolt.
 */

import { DOOR_LABELS, DOORS, resolveSwipeDirection } from '../engine/escape.js';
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

function renderFusePips(fuses, maxFuses) {
  let html = '';
  for (let i = 0; i < maxFuses; i += 1) {
    const lit = i < fuses;
    html += `<span class="esc-fuse${lit ? ' is-lit' : ' is-blown'}" aria-hidden="true"></span>`;
  }
  return html;
}

function renderBreakerPips(backfires, target) {
  let html = '';
  for (let i = 0; i < target; i += 1) {
    const cracked = i < backfires;
    html += `<span class="esc-breaker-pip${cracked ? ' is-cracked' : ''}" aria-hidden="true"></span>`;
  }
  return html;
}

function renderFeintPips(feints, maxFeints) {
  let html = '';
  for (let i = 0; i < maxFeints; i += 1) {
    const charged = i < feints;
    html += `<span class="esc-feint-pip${charged ? ' is-charged' : ''}" aria-hidden="true"></span>`;
  }
  return html;
}

function renderTrailStrip(trail, totalHalls, currentHallIndex) {
  let html = '';
  for (let i = 0; i < totalHalls; i += 1) {
    const entry = trail.find((t) => t.index === i);
    const active = i === currentHallIndex;
    if (entry) {
      const cls = entry.baited
        ? 'esc-trail-cell is-baited'
        : entry.hit
          ? 'esc-trail-cell is-hit'
          : 'esc-trail-cell is-clear';
      const tip = `Hall 0${i + 1}: you ${entry.clearedDoor || '-'}, bolt ${entry.predictedDoor}`;
      html += `<span class="${cls}" title="${escapeHtml(tip)}">
        <span class="esc-trail-num">${i + 1}</span>
        <span class="esc-trail-code">${escapeHtml(entry.baited ? '✦' : entry.predictedDoor)}</span>
      </span>`;
    } else {
      html += `<span class="esc-trail-cell${active ? ' is-active' : ''}">
        <span class="esc-trail-num">${i + 1}</span>
        <span class="esc-trail-code">${active ? '·' : ''}</span>
      </span>`;
    }
  }
  return html;
}

function renderDoorCard(door, snap) {
  const hall = snap.hall;
  const isBolted = hall.boltedDoors.includes(door);
  const isBaited = hall.baitedDoor === door;
  const isTell = !hall.stunned && !isBolted && hall.tellDoor === door;
  const isSafe = hall.stunned && !isBolted;
  const cache = hall.cache && hall.cache.door === door ? hall.cache : null;
  const isExitHall = snap.hallIndex >= snap.totalHalls - 1;
  const lastEvent = snap.lastEvent;
  const justBlocked = lastEvent?.type === 'blocked' && lastEvent.hallIndex === hall.index && lastEvent.door === door;
  const justBaited = lastEvent?.type === 'baited' && lastEvent.hallIndex === hall.index && lastEvent.door === door;
  const keyHint = door === 'L' ? '←' : door === 'C' ? '↑' : '→';
  const dirLabel = DOOR_LABELS[door];

  const classes = [
    'esc-door',
    `esc-door-${door.toLowerCase()}`,
    isBolted ? 'is-bolted' : '',
    isBaited ? 'is-baited' : '',
    isTell ? `is-tell is-tell-${hall.tellLevel}` : '',
    isSafe ? 'is-safe' : '',
    snap.feintArmed && !isBolted && !hall.stunned ? 'is-feint-target' : '',
    justBlocked ? 'just-slammed' : '',
    justBaited ? 'just-baited' : '',
    isExitHall && !isBolted ? 'is-exit' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ariaParts = [`${dirLabel} door`];
  if (isBolted) ariaParts.push('bolted shut');
  else if (isSafe) ariaParts.push('open and safe');
  else if (isTell) ariaParts.push('warm projector reticle visible');
  if (cache && !isBolted) ariaParts.push(`contains ${cache.type === 'fuse' ? 'fuse' : 'flash'} cache`);
  if (snap.feintArmed && !isBolted && !hall.stunned) ariaParts.push('throw decoy flash');

  const cacheBadge =
    cache && !isBolted
      ? `<span class="esc-cache-badge is-${cache.type}">+${cache.type === 'fuse' ? 'FUSE' : 'FLASH'}</span>`
      : '';

  const statusTag = isBaited
    ? `<span class="esc-door-stamp is-baited">BAITED</span>`
    : isBolted
      ? `<span class="esc-door-stamp is-bolted">BOLTED</span>`
      : isSafe
        ? `<span class="esc-door-stamp is-safe">OPEN</span>`
        : snap.feintArmed && !hall.stunned
          ? `<span class="esc-door-stamp is-decoy">DECOY</span>`
          : '';

  const reticle = isTell
    ? `<span class="esc-tell-reticle" aria-hidden="true"></span>
       <span class="esc-tell-pip" aria-hidden="true">LENS</span>`
    : '';

  const boltBars = isBolted
    ? `<span class="esc-bolt-bars" aria-hidden="true">
         <i></i><i></i><i></i>
       </span>`
    : '';

  return `
    <button
      type="button"
      class="${classes}"
      data-door="${door}"
      ${isBolted ? 'disabled aria-disabled="true"' : ''}
      aria-label="${escapeHtml(ariaParts.join(', '))}"
    >
      <span class="esc-door-transom">
        <span class="esc-door-key">${keyHint}</span>
        ${cacheBadge}
      </span>
      <span class="esc-door-arch">
        <span class="esc-door-glow" aria-hidden="true"></span>
        ${reticle}
        ${boltBars}
        <span class="esc-door-knob" aria-hidden="true"></span>
        ${statusTag}
      </span>
      <span class="esc-door-label">${escapeHtml(dirLabel)}</span>
    </button>
  `;
}

function renderReplayMapSvg(trail, totalHalls) {
  const w = 520;
  const h = 112;
  const colW = w / totalHalls;
  const laneY = { L: 26, C: 56, R: 86 };

  const pathPts = [];
  let cells = '';
  for (let i = 0; i < totalHalls; i += 1) {
    const cx = colW * i + colW / 2;
    const entry = trail.find((t) => t.index === i);

    cells += `<text x="${cx}" y="12" text-anchor="middle" class="esc-map-hdr">0${i + 1}</text>`;
    for (const d of DOORS) {
      const cy = laneY[d];
      const isPred = entry && entry.predictedDoor === d;
      const isCleared = entry && entry.clearedDoor === d;
      const isBaited = entry && entry.baitedDoor === d;
      const isHit = entry && entry.hit && entry.predictedDoor === d;

      cells += `<circle cx="${cx}" cy="${cy}" r="7" class="esc-map-node${isCleared ? ' is-cleared' : ''}${isPred && !isBaited ? ' is-bolt' : ''}${isBaited ? ' is-baited' : ''}" />`;
      if (isPred && !isBaited) {
        cells += `<path d="M${cx - 4},${cy - 4} L${cx + 4},${cy + 4} M${cx + 4},${cy - 4} L${cx - 4},${cy + 4}" class="esc-map-x${isHit ? ' is-hit' : ''}" />`;
      }
      if (isBaited) {
        cells += `<circle cx="${cx}" cy="${cy}" r="11" class="esc-map-ring" />`;
      }
      if (isCleared) {
        pathPts.push(`${cx},${cy}`);
      }
    }
  }

  const polyline =
    pathPts.length >= 2 ? `<polyline points="${pathPts.join(' ')}" class="esc-map-path" />` : '';

  return `
    <svg class="esc-replay-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Replay map of your route and every projector bolt">
      <text x="6" y="${laneY.L + 3}" class="esc-map-lane">L</text>
      <text x="6" y="${laneY.C + 3}" class="esc-map-lane">C</text>
      <text x="6" y="${laneY.R + 3}" class="esc-map-lane">R</text>
      ${polyline}
      ${cells}
    </svg>
  `;
}

function renderEndScreen(snap) {
  const won = snap.status === 'won';
  const cracked = snap.ending === 'booth_cracked';
  const summary = snap.summary || { title: won ? 'ESCAPED' : 'SEALED IN', subtitle: '', note: '' };
  const stampCls = cracked ? 'is-cracked' : won ? 'is-won' : 'is-lost';

  return `
    <div class="esc-end-card ${stampCls}">
      <div class="esc-end-eyebrow">ACT I · REEL #${snap.seed}</div>
      <div class="esc-end-stamp ${stampCls}">${escapeHtml(summary.title)}</div>
      <p class="esc-end-sub">${escapeHtml(summary.subtitle)}</p>
      <p class="esc-end-note">${escapeHtml(summary.note)}</p>

      <div class="esc-end-stats">
        <div><span>Score</span><strong>${snap.score}</strong></div>
        <div><span>Best</span><strong>${snap.bestScore}</strong></div>
        <div><span>Hall</span><strong>${snap.hallNumber}/${snap.totalHalls}</strong></div>
        <div><span>Backfires</span><strong>${snap.backfires}/${snap.backfireTarget}</strong></div>
        <div><span>Fuses</span><strong>${snap.fuses}/${snap.maxFuses}</strong></div>
        <div><span>Frames</span><strong>${snap.frames}</strong></div>
      </div>

      <div class="esc-replay-wrap">
        <div class="esc-replay-legend">
          <span><i class="dot-clear"></i> Your step</span>
          <span><i class="dot-bolt"></i> Locked bolt</span>
          <span><i class="dot-bait"></i> Baited decoy</span>
        </div>
        ${renderReplayMapSvg(snap.trail, snap.totalHalls)}
      </div>

      <div class="esc-end-actions">
        <button type="button" class="btn-primary esc-btn-replay" data-esc-action="replay-fresh">Play Again</button>
        <button type="button" class="btn-ghost esc-btn-same" data-esc-action="replay-same">Same Seed</button>
      </div>
      <div class="esc-end-links">
        <button type="button" class="btn-quiet" data-esc-action="open-room-zero">Room Zero</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="btn-quiet" data-esc-action="open-duel">Full Archive</button>
      </div>
    </div>
  `;
}

/**
 * Mount the playable Act I 35mm Projector Escape UI.
 * @param {HTMLElement} container
 * @param {object} initialSnapshot
 * @param {object} handlers
 * @returns {() => void} cleanup function
 */
export function renderEscapeAct(
  container,
  initialSnapshot,
  {
    onDoorAction,
    onToggleFeint,
    onReplayFresh,
    onReplaySame,
    onOpenRoomZero,
    onOpenDuel,
    onCardFocus,
    onCardBlur,
  } = {}
) {
  if (!container || !initialSnapshot) return () => {};

  let snap = initialSnapshot;
  let lastEventKey = null;
  let swipeStart = null;
  let suppressNextClick = false;
  let swipeHintTimer = null;
  let activeSwipeLabel = '';

  function renderFrame() {
    const isPlaying = snap.status === 'playing';
    const ev = snap.lastEvent;
    const evKey = ev ? `${ev.hallIndex}:${ev.type}:${ev.door}:${snap.frames}:${snap.backfires}` : null;
    const isNewEv = Boolean(evKey && evKey !== lastEventKey);
    lastEventKey = evKey;

    const animClass =
      isNewEv && !prefersReducedMotion()
        ? ev.type === 'blocked'
          ? ' is-shake-hit'
          : ev.type === 'baited'
            ? ' is-strobe-bait'
            : ev.type === 'clear'
              ? ' is-zoom-clear'
              : ev.type === 'feint_missed'
                ? ' is-shake-soft'
                : ''
        : '';

    const crackedOverlay =
      snap.backfires >= snap.backfireTarget || snap.ending === 'booth_cracked'
        ? `<svg class="esc-lens-cracks" viewBox="0 0 800 420" preserveAspectRatio="none" aria-hidden="true">
             <path d="M400 185 L310 90 L240 20 M400 185 L495 105 L610 15 M400 185 L470 295 L560 400 M400 185 L295 270 L180 390 M400 185 L400 10 M400 185 L120 190 M400 185 L680 175" />
           </svg>`
        : '';

    const statusLine = !ev
      ? 'Reach Street Exit. The lens heats the door it expects to bolt.'
      : ev.note;

    const statusTag = !ev
      ? 'HALL 01 · READY'
      : `${ev.headline}`;

    const bodyHtml = isPlaying
      ? `
        <div class="esc-stage${snap.feintArmed ? ' is-feint-armed' : ''}" data-esc-swipe="true">
          <div class="esc-corridor-lines" aria-hidden="true"></div>
          <div class="esc-doors">
            ${DOORS.map((d) => renderDoorCard(d, snap)).join('')}
          </div>
          ${crackedOverlay}
          <div class="esc-swipe-badge${activeSwipeLabel ? ' is-visible' : ''}" aria-hidden="true">${escapeHtml(activeSwipeLabel)}</div>
        </div>

        <div class="esc-status-bar${ev ? ` is-${ev.type}` : ''}" role="status" aria-live="polite">
          <span class="esc-status-tag">${escapeHtml(statusTag)}</span>
          <span class="esc-status-text">${escapeHtml(statusLine)}</span>
        </div>

        <div class="esc-controls">
          <button
            type="button"
            class="esc-feint-btn${snap.feintArmed ? ' is-armed' : ''}"
            data-esc-action="toggle-feint"
            aria-pressed="${String(snap.feintArmed)}"
            ${snap.feints <= 0 || snap.hall.stunned ? 'disabled' : ''}
          >
            <span class="esc-feint-btn-main">${snap.feintArmed ? 'DECOY ARMED — PICK DOOR' : 'FEINT DECOY'}</span>
            <span class="esc-feint-btn-sub">${
              snap.hall.stunned
                ? 'BOLT SPENT · PICK OPEN DOOR'
                : snap.feints <= 0
                  ? 'NO FLASHES'
                  : 'SWIPE ↓ · KEY F'
            }</span>
          </button>

          <div class="esc-trail" aria-label="Hall history and locked bolts">
            ${renderTrailStrip(snap.trail, snap.totalHalls, snap.hallIndex)}
          </div>
        </div>
      `
      : `
        ${crackedOverlay}
        ${renderEndScreen(snap)}
      `;

    const framesLow = snap.frames <= 4;
    const hudHtml = `
      <div class="esc-hud">
        <div class="esc-hud-left">
          <span class="esc-hud-reel">REEL #${snap.seed}</span>
          <span class="esc-hud-hall">HALL 0${snap.hallNumber}/0${snap.totalHalls} · ${escapeHtml(snap.hallName)}</span>
        </div>
        <div class="esc-hud-meters">
          <div class="esc-meter" title="Fuses remaining">
            <span class="esc-meter-lbl">FUSES</span>
            <span class="esc-pips">${renderFusePips(snap.fuses, snap.maxFuses)}</span>
          </div>
          <div class="esc-meter${framesLow ? ' is-urgent' : ''}" title="Film frames remaining">
            <span class="esc-meter-lbl">FRAMES</span>
            <strong class="esc-meter-num">${String(snap.frames).padStart(2, '0')}</strong>
          </div>
          <div class="esc-meter" title="Shutter flash feint charges">
            <span class="esc-meter-lbl">FLASH</span>
            <span class="esc-pips">${renderFeintPips(snap.feints, snap.maxFeints)}</span>
          </div>
          <div class="esc-meter" title="Bait the projector 3 times to shatter the booth">
            <span class="esc-meter-lbl">BREAKER</span>
            <span class="esc-pips">${renderBreakerPips(snap.backfires, snap.backfireTarget)}</span>
          </div>
        </div>
      </div>
    `;

    container.innerHTML = `
      <section class="projector-room esc-room view-enter" aria-label="Act I: Hold the Beam escape game">
        <div class="projector-assembly esc-assembly">
          <div class="projector-roller" aria-hidden="true"></div>
          <div class="projector-screen-wrap">
            <div class="projector-screen-frame esc-screen${animClass}">
              <div class="projector-flicker"></div>
              <div class="projector-shutter${isNewEv && !prefersReducedMotion() ? ' is-blinking' : ''}" aria-hidden="true"></div>
              ${hudHtml}
              <div class="esc-body">
                ${bodyHtml}
              </div>
            </div>
          </div>
          <div class="projector-bottom-slat" aria-hidden="true"></div>
        </div>
        <div class="esc-footer-hint">
          <span>Keys: ← ↑ → doors · F / ↓ feint · R replay</span>
          <span class="esc-footer-links">
            <button type="button" class="btn-quiet" data-esc-action="open-room-zero">Room Zero</button>
            <span aria-hidden="true">·</span>
            <button type="button" class="btn-quiet" data-esc-action="open-duel">Full Archive</button>
          </span>
        </div>
      </section>
    `;

    if (!isPlaying) {
      const replayBtn = container.querySelector('[data-esc-action="replay-fresh"]');
      replayBtn?.focus({ preventScroll: true });
    }
  }

  function showSwipeHint(label) {
    activeSwipeLabel = label;
    const badge = container.querySelector('.esc-swipe-badge');
    if (badge) {
      badge.textContent = label;
      badge.classList.add('is-visible');
    }
    if (swipeHintTimer !== null) window.clearTimeout(swipeHintTimer);
    swipeHintTimer = window.setTimeout(() => {
      activeSwipeLabel = '';
      badge?.classList.remove('is-visible');
    }, 420);
  }

  function applySnapshot(nextSnap) {
    if (!nextSnap) return;
    snap = nextSnap;
    renderFrame();
  }

  function triggerDoor(door) {
    if (snap.status !== 'playing') return;
    const next = onDoorAction?.(door);
    if (next) applySnapshot(next);
  }

  function triggerFeintToggle() {
    if (snap.status !== 'playing') return;
    const next = onToggleFeint?.();
    if (next) applySnapshot(next);
  }

  function handleClick(event) {
    if (suppressNextClick) {
      suppressNextClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const doorBtn = event.target.closest('[data-door]');
    if (doorBtn && !doorBtn.disabled) {
      triggerDoor(doorBtn.dataset.door);
      return;
    }
    const actionBtn = event.target.closest('[data-esc-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.escAction;
    if (action === 'toggle-feint') {
      triggerFeintToggle();
    } else if (action === 'replay-fresh') {
      const next = onReplayFresh?.();
      if (next) applySnapshot(next);
    } else if (action === 'replay-same') {
      const next = onReplaySame?.();
      if (next) applySnapshot(next);
    } else if (action === 'open-room-zero') {
      onOpenRoomZero?.();
    } else if (action === 'open-duel') {
      onOpenDuel?.();
    }
  }

  function handlePointerEnter(event) {
    const doorBtn = event.target.closest?.('[data-door]');
    if (!doorBtn || doorBtn.disabled) return;
    const rect = doorBtn.getBoundingClientRect();
    onCardFocus?.(
      (rect.left + rect.width / 2) / Math.max(1, window.innerWidth),
      (rect.top + rect.height / 2) / Math.max(1, window.innerHeight)
    );
  }

  function handlePointerLeave(event) {
    if (event.target.closest?.('[data-door]')) {
      onCardBlur?.();
    }
  }

  function handlePointerDown(event) {
    suppressNextClick = false;
    if (snap.status !== 'playing') return;
    if (event.button && event.button !== 0) return;
    if (!event.target.closest?.('[data-esc-swipe]')) return;
    swipeStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    };
  }

  function handlePointerUp(event) {
    if (!swipeStart || snap.status !== 'playing') {
      swipeStart = null;
      return;
    }
    if (event.pointerId !== undefined && swipeStart.id !== undefined && event.pointerId !== swipeStart.id) {
      return;
    }
    const start = swipeStart;
    swipeStart = null;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const cmd = resolveSwipeDirection(dx, dy, 34);
    if (!cmd) return;

    suppressNextClick = true;
    window.setTimeout(() => {
      suppressNextClick = false;
    }, 120);

    if (cmd === 'FEINT') {
      showSwipeHint('↓ FEINT');
      triggerFeintToggle();
    } else {
      showSwipeHint(cmd === 'L' ? '← LEFT' : cmd === 'C' ? '↑ CENTER' : '→ RIGHT');
      triggerDoor(cmd);
    }
  }

  function handlePointerCancel() {
    swipeStart = null;
  }

  function handleKeyDown(event) {
    if (isDrawerOpen()) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key;

    if (snap.status !== 'playing') {
      if (key === 'r' || key === 'R' || key === 'Enter') {
        event.preventDefault();
        const next = onReplayFresh?.();
        if (next) applySnapshot(next);
      }
      return;
    }

    if (key === 'ArrowLeft' || key === 'a' || key === 'A' || key === '1') {
      event.preventDefault();
      triggerDoor('L');
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === '2') {
      event.preventDefault();
      triggerDoor('C');
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D' || key === '3') {
      event.preventDefault();
      triggerDoor('R');
    } else if (key === 'ArrowDown' || key === 's' || key === 'S' || key === 'f' || key === 'F') {
      event.preventDefault();
      triggerFeintToggle();
    } else if (key === 'r' || key === 'R') {
      event.preventDefault();
      const next = onReplayFresh?.();
      if (next) applySnapshot(next);
    }
  }

  container.addEventListener('click', handleClick, true);
  container.addEventListener('pointerover', handlePointerEnter, { passive: true });
  container.addEventListener('pointerout', handlePointerLeave, { passive: true });
  container.addEventListener('pointerdown', handlePointerDown, { passive: true });
  window.addEventListener('pointerup', handlePointerUp, { passive: true });
  window.addEventListener('pointercancel', handlePointerCancel, { passive: true });
  window.addEventListener('keydown', handleKeyDown);

  renderFrame();

  return () => {
    if (swipeHintTimer !== null) window.clearTimeout(swipeHintTimer);
    onCardBlur?.();
    container.removeEventListener('click', handleClick, true);
    container.removeEventListener('pointerover', handlePointerEnter);
    container.removeEventListener('pointerout', handlePointerLeave);
    container.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
    window.removeEventListener('keydown', handleKeyDown);
  };
}
