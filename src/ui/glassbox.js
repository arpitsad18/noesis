/**
 * NOESIS — Glass Box Slide-Over Inspector
 *
 * Exposes every belief the local Bayesian model holds, its uncertainty bands,
 * calibration curve, Sealed vs Announced reactance delta, contradictions,
 * evidence log, and local storage footprint — with export and two-step erase.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtPct(value, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

function fmtNum(value, digits = 3) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return Number(value).toFixed(digits);
}

function fmtBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

/**
 * Renders a restrained archival SVG uncertainty-band range plot (no bars/neon).
 */
export function renderTraitBandSvg(trait) {
  const mean = Math.max(0, Math.min(1, Number(trait?.mean ?? 0.5)));
  const ciLow = Math.max(0, Math.min(mean, Number(trait?.ciLow ?? mean - 0.15)));
  const ciHigh = Math.min(1, Math.max(mean, Number(trait?.ciHigh ?? mean + 0.15)));
  const count = Number(trait?.count ?? 0);

  const w = 360;
  const pad = 8;
  const span = w - pad * 2;
  const x = (v) => (pad + v * span).toFixed(1);
  const dotColor = count === 0 ? '#5E5950' : mean >= 0.58 ? '#C84B31' : mean <= 0.42 ? '#2A6F68' : '#171614';

  return `
    <svg class="trait-band" viewBox="0 0 ${w} 18" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(trait?.meta?.label || trait?.key)} posterior ${Math.round(mean * 100)}%, interval ${Math.round(ciLow * 100)}% to ${Math.round(ciHigh * 100)}%">
      <line x1="${pad}" y1="9" x2="${w - pad}" y2="9" stroke="#CFC9BC" stroke-width="1" />
      <line x1="${x(0.5)}" y1="3" x2="${x(0.5)}" y2="15" stroke="#B4ADA0" stroke-width="1" stroke-dasharray="2 2" />
      <line x1="${x(ciLow)}" y1="9" x2="${x(ciHigh)}" y2="9" stroke="${dotColor}" stroke-width="3.2" stroke-opacity="0.32" stroke-linecap="round" />
      <line x1="${x(ciLow)}" y1="5.5" x2="${x(ciLow)}" y2="12.5" stroke="${dotColor}" stroke-width="1" stroke-opacity="0.65" />
      <line x1="${x(ciHigh)}" y1="5.5" x2="${x(ciHigh)}" y2="12.5" stroke="${dotColor}" stroke-width="1" stroke-opacity="0.65" />
      <circle cx="${x(mean)}" cy="9" r="3.8" fill="${dotColor}" />
    </svg>
  `;
}

/**
 * Renders an archival reliability curve comparing forecast confidence vs actual hit rate.
 */
function renderCalibrationSvg(calibration) {
  const bins = Array.isArray(calibration?.bins) ? calibration.bins : [];
  const populated = bins.filter((b) => Number(b.count) > 0);
  const w = 340;
  const h = 152;
  const ml = 34;
  const mr = 14;
  const mt = 12;
  const mb = 26;
  const pw = w - ml - mr;
  const ph = h - mt - mb;

  const px = (v) => (ml + Math.max(0, Math.min(1, v)) * pw).toFixed(1);
  const py = (v) => (mt + (1 - Math.max(0, Math.min(1, v))) * ph).toFixed(1);

  let polyline = '';
  let dots = '';
  if (populated.length > 0) {
    const pts = populated
      .map((b) => ({
        x: Number(b.meanConfidence ?? b.confidence ?? 0.5),
        y: Number(b.empiricalAccuracy ?? b.accuracy ?? b.observed ?? 0.5),
        c: Number(b.count ?? 0),
      }))
      .sort((a, b) => a.x - b.x);

    if (pts.length >= 2) {
      polyline = `<polyline fill="none" stroke="#C84B31" stroke-width="1.6" points="${pts.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')}" />`;
    }
    dots = pts
      .map(
        (p) =>
          `<circle cx="${px(p.x)}" cy="${py(p.y)}" r="${Math.min(5.5, 2.8 + p.c * 0.45).toFixed(1)}" fill="#171614" stroke="#F4F1EA" stroke-width="1" />`
      )
      .join('');
  }

  return `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Calibration reliability curve">
      <line x1="${ml}" y1="${mt}" x2="${ml}" y2="${mt + ph}" stroke="#CFC9BC" stroke-width="1" />
      <line x1="${ml}" y1="${mt + ph}" x2="${ml + pw}" y2="${mt + ph}" stroke="#CFC9BC" stroke-width="1" />
      <line x1="${ml}" y1="${mt + ph / 2}" x2="${ml + pw}" y2="${mt + ph / 2}" stroke="#E3DDD0" stroke-width="0.75" stroke-dasharray="2 4" />
      <line x1="${ml}" y1="${mt + ph}" x2="${ml + pw}" y2="${mt}" stroke="#2A6F68" stroke-width="1" stroke-dasharray="4 4" opacity="0.8" />
      ${polyline}
      ${dots}
      <text x="${ml - 6}" y="${mt + 4}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">1.0</text>
      <text x="${ml - 6}" y="${mt + ph / 2 + 3}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">0.5</text>
      <text x="${ml - 6}" y="${mt + ph}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">0</text>
      <text x="${ml}" y="${h - 8}" text-anchor="start" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">0.0</text>
      <text x="${ml + pw / 2}" y="${h - 8}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">Forecast confidence</text>
      <text x="${ml + pw}" y="${h - 8}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5E5950">1.0</text>
      ${
        populated.length === 0
          ? `<text x="${ml + pw / 2}" y="${mt + ph / 2 - 4}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9.5" fill="#767066">Awaiting scored predictions</text>`
          : ''
      }
    </svg>
  `;
}

function collectRecentEvidence(profile) {
  if (Array.isArray(profile?.evidenceLog) && profile.evidenceLog.length > 0) {
    return profile.evidenceLog
      .slice(-8)
      .reverse()
      .map((entry) => ({
        label: entry.label || profile?.traits?.[entry.traitKey]?.meta?.label || entry.traitKey,
        note: entry.note,
        mean: entry.postMean ?? entry.mean ?? 0.5,
        timestamp: Number(entry.timestamp || 0),
        conflict: Boolean(entry.conflict),
      }))
      .filter((e) => Boolean(e.note));
  }
  const items = [];
  const traits = profile?.traits || {};
  for (const key of Object.keys(traits)) {
    const t = traits[key];
    const label = t?.meta?.label || key;
    const history = Array.isArray(t?.history) ? t.history : [];
    for (const entry of history.slice(-3)) {
      if (!entry?.note) continue;
      items.push({
        label,
        note: entry.note,
        mean: entry.postMean ?? entry.mean ?? 0.5,
        timestamp: Number(entry.timestamp || 0),
        conflict: Boolean(entry.conflict),
      });
    }
  }
  items.sort((a, b) => b.timestamp - a.timestamp);
  return items.slice(0, 8);
}

export function createGlassBox(drawerEl, callbacks = {}) {
  const { onClose, onExport, onErase } = callbacks;
  let openState = false;
  let confirmErase = false;
  let lastSnapshot = null;
  let lastStorage = null;
  let openerEl = null;

  function render() {
    if (!drawerEl) return;
    const snap = lastSnapshot;
    const storage = lastStorage;
    const profile = snap?.profile || {};
    const traits = profile.traits || {};
    const orderedKeys = Array.isArray(profile.orderedKeys) ? profile.orderedKeys : Object.keys(traits);
    const cal = snap?.calibration || {};
    const contradictions = Array.isArray(profile.contradictions) ? profile.contradictions : [];
    const proofs = Array.isArray(snap?.proofs) ? snap.proofs : [];
    const verifiedCount = proofs.filter((p) => p.verified).length;
    const evidence = collectRecentEvidence(profile);

    const deltaVal = Number(cal.reactanceDelta ?? 0);
    const deltaPct = `${deltaVal >= 0 ? '+' : ''}${Math.round(deltaVal * 100)} pt`;

    const traitsMarkup = orderedKeys
      .map((key) => {
        const t = traits[key];
        if (!t) return '';
        const meta = t.meta || {};
        const count = Number(t.count ?? 0);
        return `
          <div class="trait-row">
            <span class="trait-label">${escapeHtml(meta.label || key)}</span>
            <span class="trait-value">${Math.round((t.mean ?? 0.5) * 100)}% <span style="color:#767066">±${Math.round((t.std ?? 0.25) * 100)} · n=${count}</span></span>
            ${renderTraitBandSvg(t)}
            <div class="trait-ends">
              <span>${escapeHtml(meta.lowLabel || 'Low')}</span>
              <span>${escapeHtml(meta.highLabel || 'High')}</span>
            </div>
          </div>
        `;
      })
      .join('');

    const contradictionsMarkup = contradictions.length
      ? contradictions
          .slice(-5)
          .reverse()
          .map(
            (c) => `
              <div class="evidence-item is-contradiction">
                <div class="evidence-trait">${escapeHtml(c.title || c.type || 'Contradiction')}</div>
                <div>${escapeHtml(c.detail || '')}</div>
              </div>
            `
          )
          .join('')
      : `<div class="evidence-item" style="color:var(--muted)">No high-weight contradictions flagged yet.</div>`;

    const evidenceMarkup = evidence.length
      ? evidence
          .map(
            (e) => `
              <div class="evidence-item${e.conflict ? ' is-contradiction' : ''}">
                <div class="evidence-trait">${escapeHtml(e.label)} → ${Math.round((e.mean ?? 0.5) * 100)}%</div>
                <div>${escapeHtml(e.note)}</div>
              </div>
            `
          )
          .join('')
      : `<div class="evidence-item" style="color:var(--muted)">Enter an instrument to begin recording local evidence.</div>`;

    const pendingCount = Array.isArray(snap?.pendingCommitments) ? snap.pendingCommitments.length : 0;

    drawerEl.innerHTML = `
      <div class="glassbox-backdrop" data-action="close-glassbox"></div>
      <div class="glassbox-panel" tabindex="-1">
        <div class="glassbox-header">
          <div>
            <h2 class="glassbox-title">Glass Box</h2>
            <p class="glassbox-subtitle">Cycle ${escapeHtml(snap?.cycle ?? 1)} · Rev ${escapeHtml(snap?.modelRevision ?? 0)} · ${escapeHtml(snap?.historyCount ?? 0)} observations · Local-only</p>
          </div>
          <button type="button" class="glassbox-close" data-action="close-glassbox" aria-label="Close Glass Box">×</button>
        </div>

        <div class="glassbox-body">
          ${
            snap?.intakeRead
              ? `
                <section class="glassbox-section">
                  <h3>Intake Case File</h3>
                  <div class="evidence-item" style="border-bottom:none;">
                    <div class="evidence-trait">${escapeHtml(snap.intakeRead.caseCode || 'CASE 00')} · ${escapeHtml(snap.intakeRead.deckTitle || 'Room Zero')} · READ ${Math.round(Number(snap.intakeRead.readPct ?? 0))}%</div>
                    <div style="font-family:var(--font-display);font-size:1.18rem;font-weight:600;color:var(--ink);margin-top:0.2rem;">${escapeHtml(snap.intakeRead.headline || '')}</div>
                    ${snap.intakeRead.openingBet ? `<div style="margin-top:0.25rem;color:var(--muted);">Opening bet: ${escapeHtml(snap.intakeRead.openingBet)}</div>` : ''}
                    ${
                      Array.isArray(snap.intakeRead.stamps) && snap.intakeRead.stamps.length
                        ? `<div class="cold-read-stamps" style="margin-top:0.55rem;">${snap.intakeRead.stamps.map((s) => `<span class="dossier-stamp">${escapeHtml(s)}</span>`).join('')}</div>`
                        : ''
                    }
                  </div>
                </section>
              `
              : ''
          }
          <section class="glassbox-section">
            <h3>Archive forecast record</h3>
            <p class="chart-caption" style="margin-top:-0.35rem;margin-bottom:0.85rem;">Hit rate ${cal.count ? fmtPct(cal.accuracy) : '—'} · ${cal.count} forecasts. Live tap duels score separately. Spoken bets predict your response to a label. Different targets, difficulty and small unmatched groups mean the gap cannot tell us what caused it.</p>
            <div class="reveal-metrics" style="margin-top:0; border-top:none; padding-top:0.2rem;">
              <div class="reveal-metric">
                <span class="reveal-metric-label">Brier Score</span>
                <span class="reveal-metric-value">${cal.count > 0 ? fmtNum(cal.brierScore, 3) : '—'}</span>
              </div>
              <div class="reveal-metric">
                <span class="reveal-metric-label">Silent · ${cal.sealedCount}</span>
                <span class="reveal-metric-value">${cal.sealedCount > 0 ? fmtPct(cal.sealedAccuracy) : '—'}</span>
              </div>
              <div class="reveal-metric">
                <span class="reveal-metric-label">Spoken · ${cal.announcedCount}</span>
                <span class="reveal-metric-value">${cal.announcedCount > 0 ? fmtPct(cal.announcedAccuracy) : '—'}</span>
              </div>
              <div class="reveal-metric">
                <span class="reveal-metric-label">Silent − spoken</span>
                <span class="reveal-metric-value">${cal.sealedCount > 0 && cal.announcedCount > 0 ? escapeHtml(deltaPct) : '—'}</span>
              </div>
            </div>
            <div class="calibration-chart" style="margin-top:0.85rem;">
              ${renderCalibrationSvg(cal)}
            </div>
            <p class="chart-caption">The dashed line marks confidence equal to hit rate. Brier measures squared error. Lower is better. Always predicting a 50% chance of a hit scores 0.250. ${verifiedCount}/${proofs.length} SHA-256 proofs verified · ${pendingCount} active seal${pendingCount === 1 ? '' : 's'}.</p>
          </section>

          <section class="glassbox-section">
            <h3>12-Trait Bayesian Posteriors</h3>
            ${traitsMarkup}
          </section>

          <section class="glassbox-section">
            <h3>Flagged Contradictions</h3>
            ${contradictionsMarkup}
          </section>

          <section class="glassbox-section">
            <h3>Recent Evidence Log</h3>
            ${evidenceMarkup}
          </section>

          <section class="glassbox-section">
            <h3>Local Storage &amp; Privacy</h3>
            <div class="evidence-item" style="border-bottom:none;">
              <div><strong>Key:</strong> <span class="mono">${escapeHtml(storage?.key || 'noesis.state.v1')}</span></div>
              <div><strong>Backend:</strong> <span class="mono">${escapeHtml(storage?.backend || 'localStorage')}</span> · <span class="mono">${fmtBytes(storage?.bytes)}</span></div>
              <div><strong>Network Sync:</strong> <span class="mono">Disabled (0 outbound telemetry)</span></div>
              <div><strong>Markov Observations:</strong> <span class="mono">${escapeHtml(snap?.markovObserved ?? 0)} symbols</span></div>
            </div>
          </section>
        </div>

        <div class="glassbox-actions">
          <button type="button" class="btn-ghost btn-sm" data-action="export-profile">Export Profile JSON</button>
          <button type="button" class="btn-quiet" data-action="request-erase">Erase Local Mind</button>
          ${
            confirmErase
              ? `
                <div class="inline-confirm" role="alert">
                  <span>Erase the archive, Room Zero memory, Act I reel and records?</span>
                  <span style="display:inline-flex; gap:0.5rem;">
                    <button type="button" class="btn-danger btn-sm" data-action="confirm-erase">Confirm Erase</button>
                    <button type="button" class="btn-ghost btn-sm" data-action="cancel-erase">Cancel</button>
                  </span>
                </div>
              `
              : ''
          }
        </div>
      </div>
    `;
  }

  function handleClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'close-glassbox') {
      close();
    } else if (action === 'export-profile') {
      onExport?.();
    } else if (action === 'request-erase') {
      confirmErase = true;
      render();
      drawerEl.querySelector('[data-action="cancel-erase"]')?.focus();
    } else if (action === 'cancel-erase') {
      confirmErase = false;
      render();
      drawerEl.querySelector('[data-action="request-erase"]')?.focus();
    } else if (action === 'confirm-erase') {
      confirmErase = false;
      close();
      onErase?.();
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape' && openState) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  function open(snapshot, storageInfo) {
    lastSnapshot = snapshot;
    lastStorage = storageInfo;
    confirmErase = false;
    openerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openState = true;
    render();
    drawerEl.setAttribute('aria-hidden', 'false');
    drawerEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    drawerEl.querySelector('.glassbox-close')?.focus();
  }

  function close() {
    if (!openState) return;
    openState = false;
    confirmErase = false;
    drawerEl.setAttribute('aria-hidden', 'true');
    drawerEl.classList.remove('is-open');
    document.body.style.overflow = '';
    onClose?.();
    if (openerEl && document.contains(openerEl)) {
      openerEl.focus();
    }
  }

  function update(snapshot, storageInfo) {
    lastSnapshot = snapshot;
    lastStorage = storageInfo;
    if (openState) {
      render();
    }
  }

  drawerEl?.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeyDown);

  return {
    open,
    close,
    update,
    isOpen: () => openState,
    destroy() {
      drawerEl?.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    },
  };
}
