/**
 * NOESIS — Act I: HOLD THE BEAM (Round 2 35mm Projector Escape UI)
 *
 * Tactile, replayable 6-hall tactical escape inside the dark sepia-tungsten
 * auditorium:
 * - Run modifier badge, Fuses (2), Frames (9), finite Flashes (2, no refund),
 *   and Breaker Load (0/3).
 * - Noisy / sometimes-bluffing red `LENS` reticle (never guaranteed safe or real).
 * - Hall 06 ("The Return") visually echoes Hall 01 with a ghost `H1` mark and
 *   a SHA-256 forecast sealed after leaving Hall 01.
 * - End screen replaces solution spoilers with the Route + Bluff Map,
 *   "It read you as..." per-hall debrief, sealed forecast verification,
 *   S/A/B/C grade, and Endings Discovered (X/5).
 */

import { DOOR_LABELS, DOORS, ENDING_KEYS, resolveSwipeDirection } from '../engine/escape.js';
import { canonicalStringify } from '../engine/crypto.js';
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
    html += `<span class="esc-fuse${i < fuses ? ' is-lit' : ' is-blown'}" aria-hidden="true"></span>`;
  }
  return html;
}

function renderBreakerPips(backfires, target) {
  let html = '';
  for (let i = 0; i < target; i += 1) {
    html += `<span class="esc-breaker-pip${i < backfires ? ' is-cracked' : ''}" aria-hidden="true"></span>`;
  }
  return html;
}

function renderFeintPips(feints, maxFeints) {
  let html = '';
  for (let i = 0; i < maxFeints; i += 1) {
    html += `<span class="esc-feint-pip${i < feints ? ' is-charged' : ''}" aria-hidden="true"></span>`;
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
          : entry.feintMissed
            ? 'esc-trail-cell is-warn'
            : 'esc-trail-cell is-clear';
      const tip = `Hall 0${i + 1}: you ${entry.clearedDoor || '-'}, bolt ${entry.predictedDoor}${entry.lensIsBluff ? ' (lens bluffed)' : ''}`;
      html += `<span class="${cls}" title="${escapeHtml(tip)}">
        <span class="esc-trail-num">${i + 1}</span>
        <span class="esc-trail-code">${escapeHtml(entry.baited ? '✦' : entry.predictedDoor)}</span>
      </span>`;
    } else {
      html += `<span class="esc-trail-cell${active ? ' is-active' : ''}${i === totalHalls - 1 ? ' is-return' : ''}">
        <span class="esc-trail-num">${i === totalHalls - 1 ? '↩6' : i + 1}</span>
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
  const isReturn = Boolean(hall.isReturnHall);
  const isEchoDoor = isReturn && hall.echoDoor === door;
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
    isReturn && !isBolted ? 'is-exit' : '',
    isEchoDoor ? 'is-echo-h1' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ariaParts = [`${dirLabel} door`];
  if (isBolted) ariaParts.push('bolted shut');
  else if (isSafe) ariaParts.push('open and safe');
  else if (isTell) ariaParts.push(hall.doubleImage ? 'double image, safe to step through' : 'single lens, possible bluff');
  if (isEchoDoor) ariaParts.push('same door you took in Hall 01');
  if (cache && !isBolted) ariaParts.push(`contains ${cache.type === 'fuse' ? 'fuse' : 'flash'} cache`);
  if (snap.feintArmed && !isBolted && !hall.stunned) ariaParts.push('throw decoy flash');

  const cacheBadge =
    cache && !isBolted
      ? `<span class="esc-cache-badge is-${cache.type}">+${cache.type === 'fuse' ? 'FUSE' : 'FLASH'}</span>`
      : '';

  const echoBadge = isEchoDoor && !isBolted
    ? `<span class="esc-door-h1" title="Your Hall 01 doorway">H1</span>`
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
       ${hall.doubleImage ? '<span class="esc-tell-reticle esc-double" aria-hidden="true"></span>' : ''}
       <span class="esc-tell-pip" aria-hidden="true">${hall.doubleImage ? 'DOUBLE' : 'LENS'}</span>`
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
        ${echoBadge}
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
  const h = 98;
  const colW = w / totalHalls;
  const laneY = { L: 24, C: 51, R: 78 };

  const pathPts = [];
  let cells = '';
  for (let i = 0; i < totalHalls; i += 1) {
    const cx = colW * i + colW / 2;
    const entry = trail.find((t) => t.index === i);

    cells += `<text x="${cx}" y="11" text-anchor="middle" class="esc-map-hdr">${i === totalHalls - 1 ? '06↩' : `0${i + 1}`}</text>`;
    for (const d of DOORS) {
      const cy = laneY[d];
      const isPred = entry && entry.predictedDoor === d;
      const isCleared = entry && entry.clearedDoor === d;
      const isBaited = entry && entry.baitedDoor === d;
      const isHit = entry && entry.hit && entry.predictedDoor === d;
      const isBluffLens = entry && entry.lensIsBluff && entry.lensDoor === d;

      if (isBluffLens) {
        cells += `<circle cx="${cx}" cy="${cy}" r="11" class="esc-map-bluff" />`;
      }
      cells += `<circle cx="${cx}" cy="${cy}" r="6.5" class="esc-map-node${isCleared ? ' is-cleared' : ''}${isPred && !isBaited ? ' is-bolt' : ''}${isBaited ? ' is-baited' : ''}" />`;
      if (isPred && !isBaited) {
        cells += `<path d="M${cx - 3.6},${cy - 3.6} L${cx + 3.6},${cy + 3.6} M${cx + 3.6},${cy - 3.6} L${cx - 3.6},${cy + 3.6}" class="esc-map-x${isHit ? ' is-hit' : ''}" />`;
      }
      if (isBaited) {
        cells += `<circle cx="${cx}" cy="${cy}" r="10.5" class="esc-map-ring" />`;
      }
      if (isCleared) {
        pathPts.push(`${cx},${cy}`);
      }
    }
  }

  const polyline =
    pathPts.length >= 2 ? `<polyline points="${pathPts.join(' ')}" class="esc-map-path" />` : '';

  return `
    <svg class="esc-replay-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Replay map of your route, real locked bolts, and lens bluffs">
      <text x="6" y="${laneY.L + 3}" class="esc-map-lane">L</text>
      <text x="6" y="${laneY.C + 3}" class="esc-map-lane">C</text>
      <text x="6" y="${laneY.R + 3}" class="esc-map-lane">R</text>
      ${polyline}
      ${cells}
    </svg>
  `;
}

function renderReadsList(reads) {
  if (!Array.isArray(reads) || reads.length === 0) return '';
  const items = reads
    .map((r) => {
      const tag = r.baited
        ? '<span class="esc-read-tag is-baited">BAITED</span>'
        : r.hit
          ? '<span class="esc-read-tag is-hit">CAUGHT</span>'
          : r.bluff
            ? '<span class="esc-read-tag is-bluff">BLUFF</span>'
            : '<span class="esc-read-tag">SLIPPED</span>';
      return `<li class="esc-read-row">
        <span class="esc-read-hall">0${r.hall}</span>
        <span class="esc-read-text">${escapeHtml(r.read)}</span>
        ${tag}
      </li>`;
    })
    .join('');

  return `
    <div class="esc-reads-wrap">
      <div class="esc-reads-hdr">IT READ YOU AS...</div>
      <ul class="esc-reads-list">${items}</ul>
    </div>
  `;
}

function sealLabel(rf) {
  if (rf.verified === true) return 'SHA-256 verified';
  if (rf.verified === false) return 'Seal mismatch';
  if (rf.sealStatus === 'unavailable') return 'Unsealed · check unavailable';
  return 'Checking seal…';
}

function waiting(snap) {
  return snap.isReturnHall && ['pending', 'checking'].includes(snap.returnForecast?.sealStatus);
}

function renderForecastCard(rf) {
  if (!rf || !rf.revealed) return '';
  const proofDetails = rf.hash
    ? `<details class="esc-rf-proof">
         <summary>Hall 01 digest and exact SHA-256 input</summary>
         <code>${escapeHtml(rf.hash)}</code>
         <code class="esc-rf-salt">${escapeHtml(canonicalStringify({ payload: rf.payload, salt: rf.salt }))}</code>
       </details>`
    : '';

  return `
    <div class="esc-rf-box${rf.matched ? ' is-held' : ' is-broken'}">
      <div class="esc-rf-top">
        <span class="esc-rf-verdict">${escapeHtml(rf.verdict || 'RETURN FORECAST')}</span>
        <span class="esc-rf-meta">${sealLabel(rf)}</span>
      </div>
      <p class="esc-rf-detail">${escapeHtml(rf.summary || '')} ${escapeHtml(rf.detail || '')}</p>
      ${proofDetails}
    </div>
  `;
}

function renderEndScreen(snap, hasArchive) {
  const won = snap.status === 'won';
  const cracked = snap.ending === 'booth_cracked';
  const summary = snap.summary || { title: won ? 'ESCAPED' : 'SEALED IN', subtitle: '', note: '' };
  const stampCls = cracked ? 'is-cracked' : won ? 'is-won' : 'is-lost';
  const unlockedCount = Array.isArray(snap.unlockedEndings) ? snap.unlockedEndings.length : 0;

  return `
    <div class="esc-end-card ${stampCls}">
      <div class="esc-end-top-row">
        <span class="esc-end-eyebrow">ACT I · REEL #${snap.seed} · ${escapeHtml(snap.modifier?.label || 'Standard Print')}</span>
        <span class="esc-grade-badge is-${escapeHtml((snap.grade || 'C').toLowerCase())}" title="Run grade">${escapeHtml(snap.grade || 'C')}</span>
      </div>
      <div class="esc-end-stamp ${stampCls}">${escapeHtml(summary.title)}</div>
      <p class="esc-end-sub">${escapeHtml(summary.subtitle)}</p>
      <p class="esc-end-note">${escapeHtml(summary.note)}</p>

      <div class="esc-end-stats">
        <div><span>Score</span><strong>${snap.score}</strong></div>
        <div><span>Best</span><strong>${snap.bestScore}</strong></div>
        <div><span>Hall</span><strong>${snap.hallNumber}/${snap.totalHalls}</strong></div>
        <div><span>Backfires</span><strong>${snap.backfires}/${snap.backfireTarget}</strong></div>
        <div><span>Endings</span><strong>${unlockedCount}/${ENDING_KEYS.length}</strong></div>
        <div><span>Frames</span><strong>${snap.frames}</strong></div>
      </div>

      ${renderForecastCard(snap.returnForecast)}

      <div class="esc-end-grid">
        <div class="esc-replay-wrap">
          <div class="esc-replay-legend">
            <span><i class="dot-clear"></i> Step</span>
            <span><i class="dot-bolt"></i> Bolt</span>
            <span><i class="dot-bluff"></i> Bluff</span>
            <span><i class="dot-bait"></i> Baited</span>
          </div>
          ${renderReplayMapSvg(snap.trail, snap.totalHalls)}
        </div>
        ${renderReadsList(snap.reads)}
      </div>

      <div class="esc-end-actions">
        <button type="button" class="btn-primary esc-btn-replay" data-esc-action="replay-fresh">Play Again</button>
        <button type="button" class="btn-ghost esc-btn-same" data-esc-action="replay-same">Same Seed</button>
      </div>
      <div class="esc-end-links">
        <button type="button" class="btn-quiet" data-esc-action="open-room-zero">Room Zero</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="btn-quiet" data-esc-action="open-duel">${hasArchive ? 'Resume Archive' : 'Open Duel'}</button>
      </div>
    </div>
  `;
}

/**
 * Mount the playable Act I 35mm Projector Escape UI.
 */
export function renderEscapeAct(
  container,
  initialSnapshot,
  {
    hasArchive = false,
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
    const focused = document.activeElement;
    const previous = container.contains(focused) ? focused.dataset : null;
    const notesFocused = focused.matches?.('.esc-rules summary');
    const rulesOpen = container.querySelector('.esc-rules')?.open;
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

    const statusLine = snap.feintArmed
      ? 'Aim at the bolt. Spend 1 flash + 1 frame. Hit and the other doors open. Miss or get ignored and one stays trapped.'
      : ev?.note || 'Tap a door to advance. A single lens may bluff. A double image gives the bluff away — step into it.';
    const statusTag = snap.feintArmed ? 'DECOY ARMED' : ev?.headline || 'SLIP THE BOLT';
    const rf = snap.returnForecast;
    const echoBanner = isPlaying && snap.isReturnHall
      ? '<div class="esc-echo-banner">H1 marks your first exit · Only the door you clear counts</div>'
      : '';
    const sealBadge = rf && isPlaying
      ? `<span class="esc-sealed-dot" role="status">H6 guess · ${sealLabel(rf)}</span>`
      : '';
    const hold = waiting(snap);

    const bodyHtml = isPlaying
      ? `
        <div class="esc-stage${snap.feintArmed ? ' is-feint-armed' : ''}${snap.isReturnHall ? ' is-return-hall' : ''}" data-esc-swipe="true">
          <div class="esc-corridor-lines" aria-hidden="true"></div>
          ${echoBanner}
          ${hold ? '<div class="esc-echo-banner">Checking the opening guess…</div>' : ''}
          <div class="esc-doors" ${hold ? 'inert' : ''}>
            ${DOORS.map((d) => renderDoorCard(d, snap)).join('')}
          </div>
          ${crackedOverlay}
          <div class="esc-swipe-badge${activeSwipeLabel ? ' is-visible' : ''}" aria-hidden="true">${escapeHtml(activeSwipeLabel)}</div>
        </div>

        <div class="esc-status-bar${ev ? ` is-${ev.type}` : ''}" role="status" aria-live="polite">
          ${snap.hall.doubleImage && !snap.feintArmed ? '<strong class="esc-tip">DOUBLE · The lens echoes the last bolt. Step into the light.</strong>' : ''}
          <span class="esc-status-tag">${escapeHtml(statusTag)}</span>
          <span class="esc-status-text">${escapeHtml(statusLine)}</span>
        </div>

        <div class="esc-controls">
          <button
            type="button"
            class="esc-feint-btn${snap.feintArmed ? ' is-armed' : ''}"
            data-esc-action="toggle-feint"
            aria-pressed="${String(snap.feintArmed)}"
            ${hold || snap.feints <= 0 || snap.hall.stunned || snap.hall.hadFeintMiss ? 'disabled' : ''}
          >
            <span class="esc-feint-btn-main">${snap.feintArmed ? 'DECOY ARMED — PICK DOOR' : 'DECOY · 1 FLASH + 1 FRAME'}</span>
            <span class="esc-feint-btn-sub">${
              snap.hall.stunned
                ? 'BOLT SPENT · PICK OPEN DOOR'
                : snap.feints <= 0
                  ? 'NO FLASHES LEFT'
                  : snap.hall.hadFeintMiss ? 'DECOY SPENT · CHOOSE A DOOR' : 'SWIPE ↓ · KEY F'
            }</span>
          </button>

          <div class="esc-trail" aria-label="Hall history and locked bolts">
            ${renderTrailStrip(snap.trail, snap.totalHalls, snap.hallIndex)}
          </div>
        </div>
      `
      : `
        ${crackedOverlay}
        ${renderEndScreen(snap, hasArchive)}
      `;

    const framesLow = snap.frames <= 3;
    const hudHtml = `
      <div class="esc-hud">
        <div class="esc-hud-left">
          <span class="esc-hud-reel">REEL #${snap.seed}</span>
          <span class="esc-mod-pill" title="${escapeHtml(snap.modifier?.shortDesc || '')}">${escapeHtml(snap.modifier?.label || 'Standard')}</span>
          <span class="esc-hud-hall">0${snap.hallNumber}/0${snap.totalHalls} · ${escapeHtml(snap.hallName)}</span>
          ${sealBadge}
        </div>
        <div class="esc-hud-meters">
          <div class="esc-meter" title="Fuses remaining (a bolt costs 1 Fuse and 2 Frames)">
            <span class="esc-meter-lbl">FUSES <span class="sr-only">${snap.fuses}</span></span>
            <span class="esc-pips">${renderFusePips(snap.fuses, snap.maxFuses)}</span>
          </div>
          <div class="esc-meter${framesLow ? ' is-urgent' : ''}" title="Film frames remaining">
            <span class="esc-meter-lbl">FRAMES</span>
            <strong class="esc-meter-num">${String(snap.frames).padStart(2, '0')}</strong>
          </div>
          <div class="esc-meter" title="Finite decoy flashes (no refund)">
            <span class="esc-meter-lbl">FLASH <span class="sr-only">${snap.feints}</span></span>
            <span class="esc-pips">${renderFeintPips(snap.feints, snap.maxFeints)}</span>
          </div>
          <div class="esc-meter" title="Bait 3 bolts to shatter the booth">
            <span class="esc-meter-lbl">BREAKER <span class="sr-only">${snap.backfires}</span></span>
            <span class="esc-pips">${renderBreakerPips(snap.backfires, snap.backfireTarget)}</span>
          </div>
        </div>
      </div>
    `;

    container.innerHTML = `
      <section class="projector-room esc-room${previous ? '' : ' view-enter'}" aria-label="Act I: Hold the Beam escape game">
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
          <span>${isPlaying ? '← ↑ → step · F / ↓ decoy · R restart' : 'R · Play again'}</span>
          ${isPlaying ? `<button type="button" class="btn-quiet" data-esc-action="replay-fresh">Restart Act I</button>
          <span class="esc-footer-links">
            <button type="button" class="btn-quiet" data-esc-action="open-room-zero">Room Zero</button>
            <span aria-hidden="true">·</span>
            <button type="button" class="btn-quiet" data-esc-action="open-duel">${hasArchive ? 'Resume Archive' : 'Open Duel'}</button>
          </span>` : ''}
        </div>
        ${isPlaying ? `<details class="esc-rules" ${rulesOpen ? 'open' : ''}>
          <summary>Projectionist’s notes · How to escape</summary>
          <p>Clear six halls. A clear costs one frame. A bolt costs two frames and a fuse, then the other doors open. Caches refill supplies. Watch for repeated moves — the projector learns them.</p>
          <p>One red lens may lie. A double image over the last bolt always betrays a bluff. Step there safely. After each hall the strip records the bolt.</p>
          <p>Arm a decoy once per hall, then flash the suspected bolt. Three successful baits crack the booth. Later flashes are easier to ignore. Miss and the decoy door shuts with a second bolt hidden elsewhere.</p>
          <p>At Hall 01 the projector makes a chance wager on whether your Hall 06 exit will match. Beating it earns a bonus. Both exits win.</p>
          <code class="esc-digest">${rf?.verified ? escapeHtml(rf.hash) : ''}</code>
        </details>` : ''}
      </section>
    `;

    let target;
    if (!isPlaying) target = container.querySelector('[data-esc-action="replay-fresh"]');
    else if (notesFocused) target = container.querySelector('.esc-rules summary');
    else if (previous?.door) target = container.querySelector(`[data-door="${previous.door}"]:enabled`);
    else if (previous?.escAction && previous.escAction !== 'replay-fresh') {
      target = container.querySelector(`[data-esc-action="${previous.escAction}"]:enabled`);
    }
    if (!isDrawerOpen() && (previous || focused === document.body || !isPlaying)) {
      (target || container.querySelector('[data-door]:enabled'))?.focus({ preventScroll: true });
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
      container.querySelector('.esc-swipe-badge')?.classList.remove('is-visible');
    }, 420);
  }

  function applySnapshot(nextSnap) {
    if (!nextSnap) return;
    snap = nextSnap;
    renderFrame();
  }

  function triggerDoor(door) {
    if (snap.status !== 'playing' || waiting(snap)) return;
    const next = onDoorAction?.(door);
    if (next) applySnapshot(next);
  }

  function triggerFeintToggle() {
    if (snap.status !== 'playing' || waiting(snap)) return;
    const next = onToggleFeint?.();
    if (next) applySnapshot(next);
  }

  function handleClick(event) {
    if (suppressNextClick && event.detail !== 0) {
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
    if (event.isPrimary === false) {
      swipeStart = null;
      suppressNextClick = true;
      return;
    }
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

  function handlePointerMove(event) {
    if (swipeStart?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - swipeStart.x, event.clientY - swipeStart.y) > 12) {
      suppressNextClick = true;
    }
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
    if (Math.hypot(dx, dy) > 12) suppressNextClick = true;
    const cmd = resolveSwipeDirection(dx, dy);
    if (!cmd || performance.now() - start.time > 650 || isDrawerOpen()) return;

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
    if (event.defaultPrevented || event.isComposing || isDrawerOpen()) return;
    if (event.target.isContentEditable || event.target.matches?.('input, textarea, select')) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key;
    if (event.repeat) {
      if (key === 'Enter' || key === ' ' || key.startsWith('Arrow')) event.preventDefault();
      return;
    }
    if (key === 'Enter' || key === ' ') return; // Native button and disclosure activation.
    if (event.target !== document.body && !container.contains(event.target)) return;

    if (snap.status !== 'playing') {
      if (key === 'r' || key === 'R') {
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
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerup', handlePointerUp, { passive: true });
  window.addEventListener('pointercancel', handlePointerCancel, { passive: true });
  window.addEventListener('keydown', handleKeyDown);

  renderFrame();

  return {
    updateSeal(next) {
      if (waiting(snap)) return applySnapshot(next);
      snap = next;
      const badge = container.querySelector('.esc-sealed-dot');
      const digest = container.querySelector('.esc-digest');
      if (digest && snap.returnForecast.verified) digest.textContent = snap.returnForecast.hash;
      if (badge) badge.textContent = `H6 guess · ${sealLabel(snap.returnForecast)}`;
    },
    destroy() {
      if (swipeHintTimer !== null) window.clearTimeout(swipeHintTimer);
      onCardBlur?.();
      container.removeEventListener('click', handleClick, true);
      container.removeEventListener('pointerover', handlePointerEnter);
      container.removeEventListener('pointerout', handlePointerLeave);
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
