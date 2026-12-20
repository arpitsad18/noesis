/**
 * NOESIS — Application Entry & Orchestrator
 *
 * Connects the headless cognitive engine (`src/engine/session.js`), local-only
 * storage (`src/storage.js`), optional procedural audio (`src/audio.js`),
 * ambient Canvas 2D phase portrait (`src/ui/canvas.js`), all 7 instrument views
 * (`src/ui/views.js`), the transparent Glass Box (`src/ui/glassbox.js`), and
 * the Act IV Monograph dossier (`src/ui/monograph.js`).
 */

import { createAudioEngine } from './audio.js';
import {
  advanceEncounter,
  createSession,
  ensureCurrentCommitment,
  evaluateEntropyRound,
  evaluateTrustRound,
  getCurrentEncounter,
  getGlassBoxSnapshot,
  getMonograph,
  getVisualSignals,
  noteGlassBoxOpen,
  notePrologueSignal,
  peekAmbiguityVault,
  resetSession,
  serializeSession,
  startCycle,
  startNextCycle,
  submitResponse,
} from './engine/session.js';
import { clearState, exportJson, getStorageInfo, loadState, saveState } from './storage.js';
import { createAmbientCanvas } from './ui/canvas.js';
import { createGlassBox } from './ui/glassbox.js';
import { renderMonograph } from './ui/monograph.js';
import { renderEncounter, renderPrologue, renderReveal } from './ui/views.js';

const DOM = {
  root: document.documentElement,
  canvas: document.getElementById('ambient-canvas'),
  brandHome: document.getElementById('brand-home'),
  cycleIndicator: document.getElementById('cycle-indicator'),
  audioToggle: document.getElementById('audio-toggle'),
  glassboxToggle: document.getElementById('glassbox-toggle'),
  main: document.getElementById('app-main'),
  drawer: document.getElementById('glassbox-drawer'),
  toastRegion: document.getElementById('toast-region'),
};

const audio = createAudioEngine();
const ambientCanvas = createAmbientCanvas(DOM.canvas);

let savedInitial = loadState();
let hasMeaningfulSavedState = Boolean(
  savedInitial &&
    typeof savedInitial === 'object' &&
    (savedInitial.history?.length > 0 ||
      savedInitial.act === 'monograph' ||
      savedInitial.currentEncounter)
);

let session = createSession(hasMeaningfulSavedState ? { savedState: savedInitial } : {});
let showingPrologue = true;
let visitedGlassBoxThisTurn = false;
let currentViewDestroy = null;
let renderToken = 0;

function showToast(message, variant = 'info') {
  if (!DOM.toastRegion) return;
  const el = document.createElement('div');
  el.className = `toast${variant === 'error' ? ' is-error' : variant === 'success' ? ' is-success' : ''}`;
  el.textContent = String(message || '');
  DOM.toastRegion.appendChild(el);

  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => {
      el.remove();
    }, 260);
  }, 3000);
}

function persist() {
  const payload = {
    ...serializeSession(session),
    updatedAt: new Date().toISOString(),
  };
  const res = saveState(payload);
  hasMeaningfulSavedState =
    session.history.length > 0 || session.act === 'monograph' || Boolean(session.currentEncounter);
  if (!res.ok) {
    showToast('Local persistence failed; holding state in memory.', 'error');
  }
  return res;
}

function syncAtmosphere(overrideAct = null) {
  const signals = getVisualSignals(session);
  const act = overrideAct || signals.act;

  DOM.root.dataset.act = act;
  DOM.root.dataset.tone = signals.tone;
  DOM.root.style.setProperty('--tension', String(signals.tension));
  DOM.root.style.setProperty('--trust', String(signals.trust));
  DOM.root.style.setProperty('--entropy', String(signals.entropy));

  ambientCanvas.setAct(act);
  ambientCanvas.setSignals(signals);
  audio.setMood({
    tension: signals.tension,
    trust: signals.trust,
    entropy: signals.entropy,
  });

  if (DOM.cycleIndicator) {
    if (act === 'prologue') {
      DOM.cycleIndicator.textContent = 'Prologue';
    } else if (act === 'monograph') {
      DOM.cycleIndicator.textContent = `Cycle ${session.cycle} · Monograph`;
    } else {
      const actLabel = act.replace(/^./, (c) => c.toUpperCase());
      const turn = Math.min(session.totalTurns, session.turnIndex + 1);
      DOM.cycleIndicator.textContent = `Cycle ${session.cycle} · ${actLabel} (${turn}/${session.totalTurns})`;
    }
  }
}

function destroyActiveView() {
  if (typeof currentViewDestroy === 'function') {
    try {
      currentViewDestroy();
    } catch {
      // Ignore teardown errors across rapid view transitions.
    }
    currentViewDestroy = null;
  }
}

function getSavedSummary() {
  if (!hasMeaningfulSavedState) return null;
  if (session.act === 'monograph') {
    return `Cycle ${session.cycle} Monograph Ready`;
  }
  const done = session.history.length;
  const turn = Math.min(session.totalTurns, session.turnIndex + 1);
  return `Cycle ${session.cycle} · Turn ${turn} of ${session.totalTurns} (${done} recorded)`;
}

function refreshGlassBoxIfOpen() {
  if (glassBox.isOpen()) {
    glassBox.update(getGlassBoxSnapshot(session), getStorageInfo());
  }
}

const glassBox = createGlassBox(DOM.drawer, {
  onClose() {
    DOM.glassboxToggle?.setAttribute('aria-expanded', 'false');
    DOM.glassboxToggle?.classList.remove('is-active');
  },
  onExport() {
    const snap = getGlassBoxSnapshot(session);
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      product: 'NOESIS',
      version: session.version,
      scope: 'local-only',
      snapshot: snap,
      session: serializeSession(session),
    };
    const res = exportJson(exportPayload, `noesis-profile-cycle-${session.cycle}.json`);
    if (res.ok) {
      showToast(`Exported ${res.filename}`, 'success');
    } else {
      showToast('Download unavailable in this browser environment.', 'error');
    }
  },
  onErase() {
    handleEraseAll();
  },
});

function showPrologueView() {
  renderToken += 1;
  showingPrologue = true;
  destroyActiveView();
  syncAtmosphere('prologue');
  currentViewDestroy = renderPrologue(DOM.main, {
    hasSaved: hasMeaningfulSavedState,
    savedSummary: getSavedSummary(),
    async onStart(prologueSignal) {
      try {
        // Fresh Cycle I start
        resetSession(session);
        clearState();
        notePrologueSignal(session, prologueSignal);
        startCycle(session);
        visitedGlassBoxThisTurn = false;
        showingPrologue = false;
        persist();
        await showCurrentStage();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to start cycle.', 'error');
      }
    },
    async onResume() {
      try {
        showingPrologue = false;
        if (session.act === 'prologue') {
          startCycle(session);
          persist();
        }
        await showCurrentStage();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to resume saved session.', 'error');
      }
    },
  });
  window.scrollTo({ top: 0, behavior: 'auto' });
}

async function showCurrentStage() {
  const token = ++renderToken;
  destroyActiveView();

  if (session.act === 'monograph') {
    syncAtmosphere('monograph');
    const monograph = getMonograph(session);
    audio.playChime();
    currentViewDestroy = renderMonograph(DOM.main, monograph, {
      async onNextCycle() {
        try {
          startNextCycle(session, 'adversarial');
          visitedGlassBoxThisTurn = false;
          persist();
          showToast(`Cycle ${session.cycle} (Adversarial) initiated.`, 'success');
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to start Cycle II.', 'error');
        }
      },
      async onCounterfactual() {
        try {
          startNextCycle(session, 'counterfactual');
          visitedGlassBoxThisTurn = false;
          persist();
          showToast(`Cycle ${session.cycle} (Counterfactual) initiated.`, 'success');
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to start Counterfactual Mode.', 'error');
        }
      },
      onExport() {
        const res = exportJson(monograph, `noesis-monograph-cycle-${monograph.cycle}.json`);
        if (res.ok) showToast(`Exported ${res.filename}`, 'success');
        else showToast('Export download unavailable.', 'error');
      },
      onPrint() {
        if (typeof window.print === 'function') {
          window.print();
        }
      },
      onErase() {
        handleEraseAll();
      },
    });
    refreshGlassBoxIfOpen();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  if (session.lastReveal) {
    syncAtmosphere(session.act);
    currentViewDestroy = renderReveal(DOM.main, session.lastReveal, {
      async onContinue() {
        try {
          advanceEncounter(session);
          visitedGlassBoxThisTurn = false;
          persist();
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not advance instrument.', 'error');
        }
      },
      onOpenGlassBox() {
        openGlassBoxPanel();
      },
    });
    refreshGlassBoxIfOpen();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  // Active encounter: ensure real SHA-256 pre-commitment exists BEFORE rendering
  if (!session.currentEncounter) {
    startCycle(session);
  }

  const commitment = await ensureCurrentCommitment(session);
  if (token !== renderToken) return; // Superseded by another navigation

  if (commitment) {
    audio.playSeal();
    persist();
  }

  const encounter = getCurrentEncounter(session);
  if (!encounter) {
    showPrologueView();
    return;
  }

  encounter.totalTurns = session.totalTurns;
  syncAtmosphere(session.act);

  currentViewDestroy = renderEncounter(
    DOM.main,
    encounter,
    {
      onTick() {
        audio.playTick();
      },
      onPulse(ratio) {
        audio.playPulse(ratio);
      },
      onBurst() {
        audio.playBurst();
      },
      onSurprise(intensity) {
        ambientCanvas.triggerSurprise(intensity);
      },
      onEntropyRound(symbol) {
        const round = evaluateEntropyRound(session, symbol);
        persist();
        syncAtmosphere(session.act);
        refreshGlassBoxIfOpen();
        return round;
      },
      onTrustRound(action) {
        const round = evaluateTrustRound(session, action);
        persist();
        syncAtmosphere(session.act);
        refreshGlassBoxIfOpen();
        return round;
      },
      onPeekVault() {
        const peek = peekAmbiguityVault(session);
        persist();
        refreshGlassBoxIfOpen();
        showToast(`12-marble glimpse revealed (−${peek.peekCost} credits).`);
        return peek;
      },
      async onSubmit(responsePayload, telemetrySample) {
        try {
          const result = await submitResponse(session, responsePayload, telemetrySample);
          persist();
          syncAtmosphere(session.act);
          if (result.reveal.outsmarted || result.reveal.contradiction || result.reveal.bluffed) {
            ambientCanvas.triggerSurprise(result.reveal.contradiction ? 1.05 : 0.82);
          }
          audio.playReveal(result.reveal.matched, result.reveal.outsmarted);
          refreshGlassBoxIfOpen();
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to evaluate response.', 'error');
        }
      },
    },
    {
      didVisitGlassBox: () => visitedGlassBoxThisTurn,
    }
  );

  refreshGlassBoxIfOpen();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function openGlassBoxPanel() {
  visitedGlassBoxThisTurn = true;
  const snapshot = noteGlassBoxOpen(session);
  persist();
  glassBox.open(snapshot, getStorageInfo());
  DOM.glassboxToggle?.setAttribute('aria-expanded', 'true');
  DOM.glassboxToggle?.classList.add('is-active');
}

function handleEraseAll() {
  resetSession(session);
  clearState();
  hasMeaningfulSavedState = false;
  visitedGlassBoxThisTurn = false;
  glassBox.close();
  showPrologueView();
  showToast('Local model and history permanently erased.', 'success');
}

// Header controls
DOM.brandHome?.addEventListener('click', () => {
  if (!showingPrologue) {
    showPrologueView();
  }
});

DOM.audioToggle?.addEventListener('click', () => {
  const on = audio.toggle();
  DOM.audioToggle.setAttribute('aria-pressed', String(on));
  DOM.audioToggle.classList.toggle('is-active', on);
  showToast(on ? 'Harmonic audio enabled.' : 'Harmonic audio muted.');
});

DOM.glassboxToggle?.addEventListener('click', () => {
  if (glassBox.isOpen()) {
    glassBox.close();
  } else {
    openGlassBoxPanel();
  }
});

// Boot cleanly on the Prologue (offering Resume if saved progress exists)
showPrologueView();
