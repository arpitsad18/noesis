/**
 * NOESIS — Act IV Monograph Dossier
 *
 * Editorial synthesis of the completed cycle: archetype title, verdict,
 * calibration metrics, receipts ledger, SVG posterior distribution plot,
 * trait drift curve, counterfactual note, and next-cycle actions.
 */

import { escapeHtml, renderTraitBandSvg } from './glassbox.js';

function fmtPct(value, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

function fmtNum(value, digits = 3) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return Number(value).toFixed(digits);
}

/**
 * Draws the cycle trajectory for the 3 most expressive traits across turns.
 */
function renderTraitCurveSvg(traitCurve, traits, orderedKeys) {
  const curve = Array.isArray(traitCurve) ? traitCurve : [];
  if (curve.length < 2) {
    return `<p class="chart-caption">Insufficient steps to plot posterior trajectory.</p>`;
  }

  const ranked = [...(orderedKeys || Object.keys(traits || {}))]
    .sort(
      (a, b) =>
        Math.abs((traits?.[b]?.mean ?? 0.5) - 0.5) - Math.abs((traits?.[a]?.mean ?? 0.5) - 0.5)
    )
    .slice(0, 3);

  const palette = ['#C84B31', '#2A6F68', '#171614'];
  const w = 680;
  const h = 210;
  const ml = 40;
  const mr = 18;
  const mt = 18;
  const mb = 32;
  const pw = w - ml - mr;
  const ph = h - mt - mb;

  const x = (i) => (ml + (i / Math.max(1, curve.length - 1)) * pw).toFixed(1);
  const y = (v) => (mt + (1 - Math.max(0, Math.min(1, v))) * ph).toFixed(1);

  const paths = ranked
    .map((key, idx) => {
      const pts = curve
        .map((pt, i) => `${x(i)},${y(pt.traits?.[key] ?? 0.5)}`)
        .join(' ');
      const lastPt = curve[curve.length - 1];
      const lastY = y(lastPt?.traits?.[key] ?? 0.5);
      return `
        <polyline fill="none" stroke="${palette[idx]}" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />
        <circle cx="${x(curve.length - 1)}" cy="${lastY}" r="3.4" fill="${palette[idx]}" />
      `;
    })
    .join('');

  const legend = ranked
    .map((key, idx) => {
      const label = traits?.[key]?.meta?.label || key;
      const pct = Math.round((traits?.[key]?.mean ?? 0.5) * 100);
      return `
        <span style="display:inline-flex;align-items:center;gap:0.4rem;margin-right:1.1rem;">
          <span style="display:inline-block;width:12px;height:2px;background:${palette[idx]};"></span>
          <span>${escapeHtml(label)} (${pct}%)</span>
        </span>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Trajectory of the three strongest latent trait estimates across the cycle">
      <line x1="${ml}" y1="${mt}" x2="${ml}" y2="${mt + ph}" stroke="#CFC9BC" stroke-width="1" />
      <line x1="${ml}" y1="${mt + ph}" x2="${ml + pw}" y2="${mt + ph}" stroke="#CFC9BC" stroke-width="1" />
      <line x1="${ml}" y1="${mt + ph / 2}" x2="${ml + pw}" y2="${mt + ph / 2}" stroke="#B4ADA0" stroke-width="0.9" stroke-dasharray="3 4" />
      <text x="${ml - 8}" y="${mt + 4}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">100%</text>
      <text x="${ml - 8}" y="${mt + ph / 2 + 4}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">50%</text>
      <text x="${ml - 8}" y="${mt + ph + 2}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">0%</text>
      <text x="${ml}" y="${h - 8}" text-anchor="start" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">Prior</text>
      <text x="${ml + pw / 2}" y="${h - 8}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">Instrument progression (${curve.length - 1} steps)</text>
      <text x="${ml + pw}" y="${h - 8}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5E5950">Dossier</text>
      ${paths}
    </svg>
    <div class="chart-caption">${legend}</div>
  `;
}

export function renderMonograph(container, monograph, handlers = {}) {
  if (!container || !monograph) return () => {};
  let confirmErase = false;

  const {
    onNextCycle,
    onCounterfactual,
    onExport,
    onPrint,
    onErase,
  } = handlers;

  const m = monograph.metrics || {};
  const v = monograph.verdict || {};
  const traits = monograph.traits || {};
  const orderedKeys = Array.isArray(monograph.orderedKeys) ? monograph.orderedKeys : Object.keys(traits);
  const receipts = Array.isArray(monograph.receipts) ? monograph.receipts : [];

  const reactanceText =
    m.reactanceDelta != null
      ? `${m.reactanceDelta >= 0 ? '+' : ''}${Math.round((m.reactanceDelta ?? 0) * 100)} pt`
      : '—';

  const framingText =
    m.framingConsistency !== null && m.framingConsistency !== undefined
      ? fmtPct(m.framingConsistency)
      : '—';

  const entropyText =
    m.entropyBits !== null && m.entropyBits !== undefined
      ? `${Number(m.entropyBits).toFixed(2)} b`
      : '—';

  function paint() {
    const receiptsHtml = receipts
      .map((r) => {
        const cls = r.verified
          ? 'is-verified'
          : /reversal|contradiction|bluff|caught/i.test(r.badge || '')
            ? 'is-contradiction'
            : /matched|aligned/i.test(r.badge || '')
              ? 'is-matched'
              : '';
        return `
          <div class="receipt-item ${cls}">
            <span class="receipt-tag">Turn ${Number(r.turnIndex ?? 0) + 1} · ${escapeHtml(r.badge || r.type)}</span>
            <span class="receipt-title">${escapeHtml(r.title || r.outcome || 'Observation')}</span>
            <span class="receipt-detail">${escapeHtml(r.quote || r.outcome || '')}</span>
            ${
              r.proofHash
                ? `<span class="receipt-hash">${r.verified ? '✓ SHA-256 Verified' : 'SHA-256'} · ${escapeHtml(r.proofHash.slice(0, 28))}…</span>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    const traitRowsHtml = orderedKeys
      .map((key) => {
        const t = traits[key];
        if (!t) return '';
        const meta = t.meta || {};
        return `
          <div class="trait-row">
            <span class="trait-label">${escapeHtml(meta.label || key)}</span>
            <span class="trait-value">${Math.round((t.mean ?? 0.5) * 100)}% <span style="color:#767066">CI [${Math.round((t.ciLow ?? 0) * 100)}–${Math.round((t.ciHigh ?? 1) * 100)}%]</span></span>
            ${renderTraitBandSvg(t)}
            <div class="trait-ends">
              <span>${escapeHtml(meta.lowLabel || 'Low')}</span>
              <span>${escapeHtml(meta.highLabel || 'High')}</span>
            </div>
          </div>
        `;
      })
      .join('');

    const dateStr = new Date(monograph.generatedAt || Date.now()).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    container.innerHTML = `
      <article class="monograph view-enter">
        <header class="monograph-cover">
          <p class="monograph-eyebrow">Act IV · Archival Monograph · Cycle ${escapeHtml(monograph.cycle ?? 1)} (${escapeHtml(monograph.cycleMode ?? 'standard')})</p>
          <h1 class="monograph-archetype">${escapeHtml(monograph.archetype || 'The Unfinished Pattern')}</h1>
          <p class="monograph-subtitle">${escapeHtml(monograph.subtitle || '')}</p>

          <div class="monograph-verdict">
            <div class="monograph-verdict-col">
              <span class="monograph-stat-label">NOESIS points</span>
              <div class="monograph-stat-value">${escapeHtml(v.systemScore ?? 0)}</div>
            </div>
            <div class="monograph-verdict-col">
              <span class="monograph-stat-label">Your points</span>
              <div class="monograph-stat-value">${escapeHtml(v.playerScore ?? 0)}</div>
            </div>
          </div>
          <p class="chart-caption" style="margin-top:1rem;"><strong>${escapeHtml(v.label || '')}</strong> — ${escapeHtml(v.statement || '')}</p>
        </header>

        <section class="monograph-stats" aria-label="Core monograph metrics">
          <div class="monograph-stat">
            <span class="monograph-stat-label">Brier Score</span>
            <span class="monograph-stat-value">${fmtNum(m.brierScore, 3)}</span>
          </div>
          <div class="monograph-stat">
            <span class="monograph-stat-label">L/R Balance</span>
            <span class="monograph-stat-value">${escapeHtml(entropyText)}</span>
          </div>
          <div class="monograph-stat">
            <span class="monograph-stat-label">Silent − spoken</span>
            <span class="monograph-stat-value">${escapeHtml(reactanceText)}</span>
          </div>
          <div class="monograph-stat">
            <span class="monograph-stat-label">Frame Consistency</span>
            <span class="monograph-stat-value">${escapeHtml(framingText)}</span>
          </div>
        </section>

        <p class="chart-caption">Latest tap hit rate ${fmtPct(m.entropySystemAccuracy)} · L/R balance measures counts only.
          Archive hit rate ${fmtPct(m.accuracy)} across ${m.forecastCount} forecasts. Lower Brier means less error. Always assigning 50% to a hit scores 0.250.
          The gap compares ${m.sealedCount} silent calls with ${m.announcedCount} spoken bets. Small, unmatched samples with different targets and difficulty cannot establish an effect of being watched.</p>
        <section class="monograph-section">
          <h2>Executive Finding</h2>
          <p>${escapeHtml(monograph.summary || '')}</p>
          <p style="color:var(--muted);font-style:italic;font-family:var(--font-display);font-size:1.12rem;">${escapeHtml(monograph.counterfactualNote || '')}</p>
        </section>

        <section class="monograph-section">
          <h2>12-Trait Posterior Distribution</h2>
          <div class="chart-frame">
            ${traitRowsHtml}
            <p class="chart-caption">Horizontal intervals mark 1σ Bayesian belief uncertainty around each posterior mean; vertical dashed lines mark the neutral prior (50%).</p>
          </div>
        </section>

        <section class="monograph-section">
          <h2>Posterior Drift Across the Cycle</h2>
          <div class="chart-frame">
            ${renderTraitCurveSvg(monograph.traitCurve, traits, orderedKeys)}
          </div>
        </section>

        <section class="monograph-section">
          <h2>Receipts Ledger</h2>
          ${receiptsHtml || '<p>No receipts captured in this cycle.</p>'}
        </section>

        <section class="monograph-section">
          <h2>What Changes in Cycle II</h2>
          <p>${escapeHtml(monograph.cycleAdvice || '')}</p>
        </section>

        <div class="monograph-actions">
          <button type="button" class="btn-primary" data-action="next-cycle">Enter Cycle ${Number(monograph.cycle ?? 1) + 1} (Adversarial)</button>
          <button type="button" class="btn-ghost" data-action="counterfactual">Counterfactual Mode</button>
          <button type="button" class="btn-ghost" data-action="export-monograph">Export Monograph JSON</button>
          <button type="button" class="btn-ghost" data-action="print-dossier">Print Dossier</button>
          <button type="button" class="btn-quiet" data-action="request-erase">Erase &amp; Start Fresh</button>
          ${
            confirmErase
              ? `
                <div class="inline-confirm" role="alert">
                  <span>Erase the archive, Room Zero memory, Act I reel and records?</span>
                  <span style="display:inline-flex;gap:0.5rem;">
                    <button type="button" class="btn-danger btn-sm" data-action="confirm-erase">Confirm Erase</button>
                    <button type="button" class="btn-ghost btn-sm" data-action="cancel-erase">Cancel</button>
                  </span>
                </div>
              `
              : ''
          }
        </div>

        <footer class="monograph-colophon">
          <span>NOESIS · Local-Only Archival Instrument</span>
          <span>Prepared ${escapeHtml(dateStr)} · ${escapeHtml(m.contradictionsCount ?? 0)} contradictions · ${escapeHtml(m.glassBoxVisits ?? 0)} Glass Box inspections</span>
        </footer>
      </article>
    `;
  }

  function handleClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'next-cycle') onNextCycle?.();
    else if (action === 'counterfactual') onCounterfactual?.();
    else if (action === 'export-monograph') onExport?.();
    else if (action === 'print-dossier') onPrint?.();
    else if (action === 'request-erase') {
      confirmErase = true;
      paint();
      container.querySelector('[data-action="cancel-erase"]')?.focus();
    } else if (action === 'cancel-erase') {
      confirmErase = false;
      paint();
    } else if (action === 'confirm-erase') {
      confirmErase = false;
      onErase?.();
    }
  }

  paint();
  container.addEventListener('click', handleClick);

  return () => {
    container.removeEventListener('click', handleClick);
  };
}
