/**
 * NOESIS — Application Entry & Fourth-Wall Observer Orchestrator
 *
 * Connects the headless cognitive engine (`src/engine/session.js`), local-only
 * storage (`src/storage.js` incl. `noesis.intake.v1` replay memory), thriller
 * Web Audio synthesizer (`src/audio.js`), watching Canvas 2D apparatus
 * (`src/ui/canvas.js`), Room Zero Interrogation Desk (`src/ui/interrogation.js`),
 * all 7 instrument views (`src/ui/views.js`), the Glass Box (`src/ui/glassbox.js`),
 * and the Act IV Monograph dossier (`src/ui/monograph.js`).
 */

import { createAudioEngine } from './audio.js';
import { createCommitment, verifyCommitment } from './engine/crypto.js';
import {
  actOnDoor,
  attachReturnSeal,
  createEscapeRun,
  getEscapeSnapshot,
  toggleFeint,
} from './engine/escape.js';
import {
  advanceEncounter,
  completeInterrogation,
  createSession,
  ensureCurrentCommitment,
  evaluateEntropyRound,
  evaluateTrustRound,
  getCurrentEncounter,
  getGlassBoxSnapshot,
  getInterrogationState,
  getMonograph,
  getVisualSignals,
  noteGlassBoxOpen,
  notePrologueSignal,
  peekAmbiguityVault,
  resetSession,
  serializeSession,
  skipInterrogation,
  startCycle,
  startInterrogation,
  startNextCycle,
  submitInterrogationAnswer,
  submitResponse,
} from './engine/session.js';
import {
  clearActOneStats,
  clearInterrogationMemory,
  clearState,
  exportJson,
  getStorageInfo,
  loadActOneStats,
  loadInterrogationMemory,
  loadState,
  recordActOneResult,
  saveInterrogationMemory,
  saveState,
} from './storage.js';
import { createAmbientCanvas } from './ui/canvas.js';
import { renderEscapeAct } from './ui/escape.js';
import { createGlassBox } from './ui/glassbox.js';
import { renderColdRead, renderInterrogation } from './ui/interrogation.js';
import { renderMonograph } from './ui/monograph.js';
import { renderEncounter, renderPrologue, renderReveal } from './ui/views.js';

const DOM = {
  root: document.documentElement,
  canvas: document.getElementById('ambient-canvas'),
  brandHome: document.getElementById('brand-home'),
  cycleIndicator: document.getElementById('cycle-indicator'),
  audioToggle: document.getElementById('audio-toggle'),
  glassboxToggle: document.getElementById('glassbox-toggle'),
  tugBar: document.getElementById('tug-bar'),
  tugPlayerScore: document.getElementById('tug-player-score'),
  tugFillPlayer: document.getElementById('tug-fill-player'),
  tugFillSystem: document.getElementById('tug-fill-system'),
  tugSystemScore: document.getElementById('tug-system-score'),
  whisper: document.getElementById('observer-whisper'),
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
      savedInitial.turnIndex > 0 ||
      savedInitial.cycle > 1 ||
      savedInitial.act === 'monograph' ||
      (savedInitial.act === 'interrogation' && Boolean(savedInitial.interrogation)) ||
      (savedInitial.act !== 'prologue' && Boolean(savedInitial.currentEncounter)))
);

let session = createSession(hasMeaningfulSavedState ? { savedState: savedInitial } : {});

function hasSavedProgress() {
  return Boolean(
    session &&
      (session.history.length > 0 ||
        session.turnIndex > 0 ||
        session.cycle > 1 ||
        session.act === 'monograph' ||
        (session.act === 'interrogation' && Boolean(session.interrogation)) ||
        (session.act !== 'prologue' && Boolean(session.currentEncounter)))
  );
}

let showingPrologue = true;
let escapeActive = false;
let escapeGame = null;
let visitedGlassBoxThisTurn = false;
let freshRevealPending = false;
let freshColdReadPending = false;
let reelIntroShown = false;
let reelExposure = 0.08;
let reelExposurePeeked = false;
let currentViewDestroy = null;
let renderToken = 0;

// Fourth-wall observer state (strictly local browser signals)
let whisperTimer = null;
let whisperHideTimer = null;
let lastWhisperAt = 0;
let idleTimerA = null;
let idleTimerB = null;
let hiddenAt = null;
let resizeTimer = null;
let lastReversalWhisper = 0;
let openerWhispered = false;
let resizeWhispered = false;
let copyWhispered = false;
let lastPlayerScore = session.playerScore;
let lastSystemScore = session.systemScore;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function showToast(message, variant = 'info') {
  if (!DOM.toastRegion) return;
  const el = document.createElement('div');
  el.className = `toast${variant === 'error' ? ' is-error' : variant === 'success' ? ' is-success' : ''}`;
  el.textContent = String(message || '');
  DOM.toastRegion.appendChild(el);

  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), 260);
  }, 2900);
}

function clearIdleTimers() {
  if (idleTimerA !== null) {
    window.clearTimeout(idleTimerA);
    idleTimerA = null;
  }
  if (idleTimerB !== null) {
    window.clearTimeout(idleTimerB);
    idleTimerB = null;
  }
}

function clearWhisper() {
  if (whisperTimer !== null) {
    window.clearInterval(whisperTimer);
    whisperTimer = null;
  }
  if (whisperHideTimer !== null) {
    window.clearTimeout(whisperHideTimer);
    whisperHideTimer = null;
  }
  if (DOM.whisper) {
    DOM.whisper.classList.remove('is-visible');
    DOM.whisper.textContent = '';
  }
}

function whisper(message, { force = false, durationMs = 4600 } = {}) {
  if (!DOM.whisper || !message) return;
  const now = Date.now();
  if (!force && now - lastWhisperAt < 2600) return;
  lastWhisperAt = now;

  if (whisperTimer !== null) {
    window.clearInterval(whisperTimer);
    whisperTimer = null;
  }
  if (whisperHideTimer !== null) {
    window.clearTimeout(whisperHideTimer);
    whisperHideTimer = null;
  }

  const text = String(message);
  DOM.whisper.classList.add('is-visible');
  audio.playWhisperTick?.();

  if (prefersReducedMotion()) {
    DOM.whisper.textContent = text;
  } else {
    DOM.whisper.textContent = '';
    let i = 0;
    whisperTimer = window.setInterval(() => {
      i += 2;
      DOM.whisper.textContent = text.slice(0, i);
      if (i >= text.length) {
        window.clearInterval(whisperTimer);
        whisperTimer = null;
      }
    }, 24);
  }

  whisperHideTimer = window.setTimeout(() => {
    DOM.whisper.classList.remove('is-visible');
    window.setTimeout(() => {
      if (!DOM.whisper.classList.contains('is-visible')) {
        DOM.whisper.textContent = '';
      }
    }, 360);
  }, durationMs);
}

function armIdleWhispers() {
  clearIdleTimers();
  if (showingPrologue || session.act === 'interrogation' || session.act === 'monograph' || session.lastReveal) return;
  idleTimerA = window.setTimeout(() => {
    if (!showingPrologue && !session.lastReveal && !glassBox.isOpen() && !document.hidden) {
      whisper('Still weighing it? Most people already clicked.');
    }
  }, 6500);
  idleTimerB = window.setTimeout(() => {
    if (!showingPrologue && !session.lastReveal && !glassBox.isOpen() && !document.hidden) {
      whisper('The silence counts too.');
      ambientCanvas.triggerPulse(0.45);
    }
  }, 13500);
}

function updateTugBar(visible, flashSide = null) {
  if (!DOM.tugBar) return;
  DOM.tugBar.hidden = !visible;
  if (!visible) return;

  const p = Math.max(0, Number(session.playerScore) || 0);
  const s = Math.max(0, Number(session.systemScore) || 0);
  const total = p + s;
  const pPct = total === 0 ? 50 : Math.max(10, Math.min(90, (p / total) * 100));
  const sPct = 100 - pPct;

  if (DOM.tugPlayerScore) DOM.tugPlayerScore.textContent = String(p);
  if (DOM.tugSystemScore) DOM.tugSystemScore.textContent = String(s);
  if (DOM.tugFillPlayer) DOM.tugFillPlayer.style.width = `${pPct.toFixed(1)}%`;
  if (DOM.tugFillSystem) DOM.tugFillSystem.style.width = `${sPct.toFixed(1)}%`;

  const side =
    flashSide || (p > lastPlayerScore ? 'player' : s > lastSystemScore ? 'system' : null);
  lastPlayerScore = p;
  lastSystemScore = s;

  if (side) {
    const cls = side === 'player' ? 'is-flash-player' : 'is-flash-system';
    DOM.tugBar.classList.remove('is-flash-player', 'is-flash-system');
    void DOM.tugBar.offsetWidth;
    DOM.tugBar.classList.add(cls);
    window.setTimeout(() => DOM.tugBar?.classList.remove(cls), 560);
  }
}

function persist() {
  const payload = {
    ...serializeSession(session),
    updatedAt: new Date().toISOString(),
  };
  const res = saveState(payload);
  hasMeaningfulSavedState = hasSavedProgress();
  if (!res.ok) {
    showToast('Local persistence failed; holding state in memory.', 'error');
  }
  return res;
}

function recordIntakeMemory({ questionId = null, deckId = null, finished = false } = {}) {
  const mem = loadInterrogationMemory();
  const seen = new Set(Array.isArray(mem.seenIds) ? mem.seenIds : []);
  if (questionId) seen.add(questionId);
  saveInterrogationMemory({
    seenIds: [...seen],
    lastDeckId: deckId || mem.lastDeckId || null,
    runsCompleted: Math.max(0, Number(mem.runsCompleted) || 0) + (finished ? 1 : 0),
  });
}

function formatActLabel(act) {
  switch (act) {
    case 'interrogation':
      return 'ROOM ZERO';
    case 'observation':
      return 'ACT I · READ';
    case 'hypothesis':
      return 'ACT II · TEST';
    case 'confrontation':
      return 'ACT III · DUEL';
    case 'monograph':
      return 'ACT IV · DOSSIER';
    default:
      return 'PROLOGUE';
  }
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
    } else if (act === 'escape') {
      if (escapeGame && escapeGame.status !== 'playing') {
        DOM.cycleIndicator.textContent =
          escapeGame.ending === 'booth_cracked'
            ? 'ACT I · BOOTH CRACKED'
            : escapeGame.ending === 'escaped_unread'
              ? 'ACT I · ESCAPED · UNREAD'
              : escapeGame.ending === 'escaped_echoed'
                ? 'ACT I · ESCAPED · ECHOED'
                : escapeGame.ending === 'reel_burned'
                  ? 'ACT I · REEL BURNED'
                  : 'ACT I · SEALED IN';
      } else if (escapeGame) {
        DOM.cycleIndicator.textContent = `ACT I · HALL 0${Math.min(escapeGame.totalHalls, escapeGame.hallIndex + 1)}/0${escapeGame.totalHalls}`;
      } else {
        DOM.cycleIndicator.textContent = 'ACT I · HOLD THE BEAM';
      }
    } else if (act === 'interrogation') {
      const ist = getInterrogationState(session);
      if (ist?.coldRead) {
        DOM.cycleIndicator.textContent = 'ROOM ZERO · COLD READ';
      } else if (ist) {
        DOM.cycleIndicator.textContent = `ROOM ZERO · Q ${Math.min(ist.total, ist.index + 1)}/${ist.total}`;
      } else {
        DOM.cycleIndicator.textContent = 'ROOM ZERO';
      }
    } else if (act === 'monograph') {
      DOM.cycleIndicator.textContent = `Cycle ${session.cycle} · ${formatActLabel(act)}`;
    } else {
      const turn = Math.min(session.totalTurns, session.turnIndex + 1);
      const prefix = session.cycle > 1 ? `C${session.cycle} · ` : '';
      DOM.cycleIndicator.textContent = `${prefix}${formatActLabel(act)} (${turn}/${session.totalTurns})`;
    }
  }

  updateTugBar(act !== 'prologue' && act !== 'interrogation' && act !== 'escape');
}

function destroyActiveView() {
  clearIdleTimers();
  ambientCanvas.clearFocusTarget();
  if (typeof currentViewDestroy === 'function') {
    try {
      currentViewDestroy();
    } catch {
      // Ignore teardown errors across rapid transitions.
    }
    currentViewDestroy = null;
  }
}

function getSavedSummary() {
  if (!hasSavedProgress()) return null;
  if (session.act === 'interrogation') {
    const ist = getInterrogationState(session);
    if (ist?.coldRead) return 'Room Zero Cold Read Ready';
    return ist ? `Room Zero · Q ${Math.min(ist.total, ist.index + 1)} of ${ist.total}` : 'Room Zero in progress';
  }
  if (session.act === 'monograph') {
    return `Cycle ${session.cycle} Dossier Ready`;
  }
  const done = session.history.length;
  const turn = Math.min(session.totalTurns, session.turnIndex + 1);
  return `Cycle ${session.cycle} · Round ${turn} of ${session.totalTurns} (${done} played)`;
}

function refreshGlassBoxIfOpen() {
  if (glassBox.isOpen()) {
    glassBox.update(getGlassBoxSnapshot(session), getStorageInfo());
  }
}

function syncAudioButtonUi(on) {
  DOM.audioToggle?.setAttribute('aria-pressed', String(on));
  DOM.audioToggle?.classList.toggle('is-active', on);
}

function toggleAudioFromAnywhere() {
  const on = audio.toggle();
  syncAudioButtonUi(on);
  showToast(on ? 'Audio enabled — listen closely.' : 'Audio muted.');
  return on;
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
    if (res.ok) showToast(`Exported ${res.filename}`, 'success');
    else showToast('Download unavailable in this browser environment.', 'error');
  },
  onErase() {
    handleEraseAll();
  },
});

function beginFreshInterrogation(prologueSignal = null) {
  const mem = loadInterrogationMemory();
  resetSession(session);
  clearState();
  lastPlayerScore = 0;
  lastSystemScore = 0;
  openerWhispered = false;
  resizeWhispered = false;
  copyWhispered = false;
  visitedGlassBoxThisTurn = false;
  freshRevealPending = false;
  freshColdReadPending = false;
  reelIntroShown = false;
  reelExposure = 0.08;
  reelExposurePeeked = false;
  escapeActive = false;
  escapeGame = null;
  showingPrologue = false;

  if (prologueSignal) {
    notePrologueSignal(session, prologueSignal);
  }
  const intState = startInterrogation(session, {
    seenIds: mem.seenIds,
    lastDeckId: mem.lastDeckId,
    count: 6,
  });
  recordIntakeMemory({ deckId: intState?.deck?.id || null });
  (audio.playBulbHumStart || audio.playDeskLampOn)?.();
  ambientCanvas.setInterrogationState({ readPct: intState?.readPct ?? 12, urgency: 0, pressActive: false, exposure: 0.08, screenLifted: false });
  persist();
  showCurrentStage();
}

function startEscapeAct({ seed } = {}) {
  renderToken += 1;
  showingPrologue = false;
  escapeActive = true;
  clearIdleTimers();
  clearWhisper();
  destroyActiveView();

  const stats = loadActOneStats();
  escapeGame = createEscapeRun({
    seed,
    bestScore: stats.bestScore,
    unlockedEndings: stats.unlockedEndings,
  });
  let escapeViewHandle = null;
  syncAtmosphere('escape');
  ambientCanvas.setInterrogationState({
    readPct: 20,
    urgency: 0,
    pressActive: false,
    exposure: 0.28,
    screenLifted: false,
  });
  (audio.playBulbHumStart || audio.playDeskLampOn)?.();

  const sealForecastAsync = (gameRef) => {
    const rf = gameRef?.returnForecast;
    if (!rf || rf.hash || !rf.payload) return;
    createCommitment(rf.payload)
      .then((commitment) => {
        if (escapeGame !== gameRef || !gameRef.returnForecast) return;
        attachReturnSeal(gameRef, commitment);
        if (gameRef.status === 'playing' && escapeViewHandle) {
          escapeViewHandle.update(getEscapeSnapshot(gameRef));
        }
      })
      .catch(() => {
        // Silent fallback if Web Crypto is unavailable.
      });
  };

  const verifyForecastAsync = (gameRef) => {
    const rf = gameRef?.returnForecast;
    if (!rf || !rf.revealed || !rf.hash || !rf.salt || !rf.payload) return;
    verifyCommitment(rf.hash, rf.payload, rf.salt)
      .then((ok) => {
        if (escapeGame !== gameRef || !gameRef.returnForecast) return;
        gameRef.returnForecast.verified = Boolean(ok);
        escapeViewHandle?.update(getEscapeSnapshot(gameRef));
      })
      .catch(() => {
        // Leave verified null on unexpected error.
      });
  };

  const handleOutcomeFeedback = (ev, nextSnap) => {
    const loadPct = Math.min(100, 18 + nextSnap.backfires * 28 + nextSnap.hitsTaken * 10);
    ambientCanvas.setInterrogationState({
      readPct: loadPct,
      urgency: nextSnap.frames <= 3 ? 0.88 : nextSnap.fuses === 1 ? 0.72 : 0,
      pressActive: nextSnap.feintArmed || ev?.type === 'blocked',
      exposure: ev?.type === 'baited' ? 0.72 : 0.28,
      screenLifted: nextSnap.ending === 'booth_cracked',
    });

    if (ev?.sealedForecastNow && escapeGame) {
      sealForecastAsync(escapeGame);
    }

    if (ev?.type === 'blocked') {
      audio.playBoltSlam?.();
      ambientCanvas.triggerCaught();
    } else if (ev?.type === 'baited') {
      audio.playBaited?.();
      ambientCanvas.triggerOutsmart();
    } else if (ev?.type === 'feint_missed') {
      audio.playBoltSlam?.();
      ambientCanvas.triggerShutterBlink?.();
    } else if (ev?.type === 'clear') {
      audio.playDoorClear?.();
      ambientCanvas.triggerShutterBlink?.();
    }

    if (nextSnap.status !== 'playing') {
      const updatedStats = recordActOneResult({
        score: nextSnap.score,
        won: nextSnap.status === 'won',
        cracked: nextSnap.ending === 'booth_cracked',
        ending: nextSnap.ending,
      });
      if (escapeGame) {
        escapeGame.unlockedEndings = [...updatedStats.unlockedEndings];
        escapeGame.bestScore = updatedStats.bestScore;
        nextSnap.unlockedEndings = [...updatedStats.unlockedEndings];
        nextSnap.bestScore = updatedStats.bestScore;
        verifyForecastAsync(escapeGame);
      }
      if (nextSnap.ending === 'booth_cracked') {
        audio.playBreakerCrack?.();
        ambientCanvas.triggerScreenLift?.();
      } else if (nextSnap.status === 'won') {
        audio.playEscapeWin?.();
      }
    }
    syncAtmosphere('escape');
  };

  escapeViewHandle = renderEscapeAct(DOM.main, getEscapeSnapshot(escapeGame), {
    onDoorAction(door) {
      if (!escapeGame) return null;
      const res = actOnDoor(escapeGame, door);
      if (!res.ok) return null;
      handleOutcomeFeedback(res.event, res.state);
      return res.state;
    },
    onToggleFeint() {
      if (!escapeGame) return null;
      const t = toggleFeint(escapeGame);
      const nextSnap = getEscapeSnapshot(escapeGame);
      if (t.ok && t.armed) {
        audio.playFeintArm?.();
      }
      ambientCanvas.setInterrogationState({
        pressActive: Boolean(nextSnap.feintArmed),
        exposure: nextSnap.feintArmed ? 0.56 : 0.28,
      });
      return nextSnap;
    },
    onReplayFresh() {
      const latest = loadActOneStats();
      escapeGame = createEscapeRun({
        bestScore: latest.bestScore,
        unlockedEndings: latest.unlockedEndings,
      });
      audio.playSlideClack?.();
      ambientCanvas.setInterrogationState({
        readPct: 20,
        urgency: 0,
        pressActive: false,
        exposure: 0.28,
        screenLifted: false,
      });
      ambientCanvas.triggerShutterBlink?.();
      syncAtmosphere('escape');
      return getEscapeSnapshot(escapeGame);
    },
    onReplaySame() {
      const prevSeed = escapeGame?.seed;
      const latest = loadActOneStats();
      escapeGame = createEscapeRun({
        seed: prevSeed,
        bestScore: latest.bestScore,
        unlockedEndings: latest.unlockedEndings,
      });
      audio.playSlideClack?.();
      ambientCanvas.setInterrogationState({
        readPct: 20,
        urgency: 0,
        pressActive: false,
        exposure: 0.28,
        screenLifted: false,
      });
      ambientCanvas.triggerShutterBlink?.();
      syncAtmosphere('escape');
      return getEscapeSnapshot(escapeGame);
    },
    onOpenRoomZero() {
      beginFreshInterrogation();
    },
    async onOpenDuel() {
      escapeActive = false;
      escapeGame = null;
      resetSession(session);
      clearState();
      skipInterrogation(session);
      persist();
      await showCurrentStage();
    },
    onCardFocus(xNorm, yNorm) {
      ambientCanvas.setFocusTarget(xNorm, yNorm);
    },
    onCardBlur() {
      ambientCanvas.clearFocusTarget();
    },
  });

  currentViewDestroy = () => {
    escapeViewHandle?.destroy?.();
    escapeViewHandle = null;
  };

  window.scrollTo({ top: 0, behavior: 'auto' });
}

function showPrologueView() {
  renderToken += 1;
  showingPrologue = true;
  escapeActive = false;
  clearWhisper();
  destroyActiveView();
  syncAtmosphere('prologue');
  const hasSaved = hasSavedProgress();
  const actStats = loadActOneStats();
  hasMeaningfulSavedState = hasSaved;
  currentViewDestroy = renderPrologue(DOM.main, {
    hasSaved,
    savedSummary: hasSaved ? getSavedSummary() : null,
    audioEnabled: audio.isEnabled(),
    bestScore: actStats.bestScore,
    onToggleAudio: toggleAudioFromAnywhere,
    onPlayActOne() {
      startEscapeAct();
    },
    onStart(prologueSignal) {
      try {
        beginFreshInterrogation(prologueSignal);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to open Room Zero.', 'error');
      }
    },
    async onSkipToDuel(prologueSignal) {
      try {
        escapeActive = false;
        escapeGame = null;
        resetSession(session);
        clearState();
        lastPlayerScore = 0;
        lastSystemScore = 0;
        openerWhispered = false;
        resizeWhispered = false;
        copyWhispered = false;
        notePrologueSignal(session, prologueSignal);
        skipInterrogation(session);
        visitedGlassBoxThisTurn = false;
        freshRevealPending = false;
        freshColdReadPending = false;
        showingPrologue = false;
        persist();
        await showCurrentStage();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to start duel.', 'error');
      }
    },
    async onResume() {
      try {
        escapeActive = false;
        escapeGame = null;
        showingPrologue = false;
        freshRevealPending = false;
        freshColdReadPending = false;
        lastPlayerScore = session.playerScore;
        lastSystemScore = session.systemScore;
        if (session.act === 'prologue') {
          beginFreshInterrogation();
          return;
        }
        await showCurrentStage();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to resume saved game.', 'error');
      }
    },
  });
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function showInterrogationStage() {
  const ist = getInterrogationState(session);
  if (!ist) {
    beginFreshInterrogation();
    return;
  }

  syncAtmosphere('interrogation');

  if (ist.coldRead || ist.done) {
    const showPull = freshColdReadPending;
    freshColdReadPending = false;
    ambientCanvas.setInterrogationState({
      readPct: ist.coldRead?.readPct ?? ist.readPct,
      urgency: 0,
      pressActive: false,
      exposure: reelExposure,
      screenLifted: !showPull,
    });
    if (!showPull) {
      audio.playDossierStamp?.();
      ambientCanvas.triggerStamp?.();
    }
    currentViewDestroy = renderColdRead(DOM.main, ist.coldRead, {
      skipPullGate: !showPull,
      onSlideClack() {
        (audio.playSlideClack || audio.playTapeClick)?.();
      },
      onScreenRetract() {
        audio.playScreenRetract?.();
        audio.playDossierStamp?.();
        ambientCanvas.triggerScreenLift?.();
      },
      async onStartDuel() {
        try {
          completeInterrogation(session);
          visitedGlassBoxThisTurn = false;
          freshRevealPending = false;
          openerWhispered = true;
          persist();
          await showCurrentStage();
          window.setTimeout(() => {
            if (!showingPrologue && session.act !== 'interrogation' && !document.hidden) {
              whisper("My intake slip is still on the table. Let's see if Round 1 proves me right.", { force: true });
            }
          }, 650);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to begin the duel.', 'error');
        }
      },
      onNewCase() {
        beginFreshInterrogation();
      },
      onOpenGlassBox() {
        openGlassBoxPanel();
      },
    });
    refreshGlassBoxIfOpen();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  const showGate = !reelIntroShown && ist.index === 0 && ist.answers.length === 0 && !ist.activePress;
  if (showGate) {
    reelIntroShown = true;
  }

  currentViewDestroy = renderInterrogation(DOM.main, ist, {
    showIntroGate: showGate,
    initialExposure: reelExposure,
    onExposureChange(value) {
      reelExposure = value;
    },
    onExposurePeek() {
      if (!reelExposurePeeked) {
        reelExposurePeeked = true;
        audio.playWhisperTick?.();
        whisper('Lamp turned up. Curious what hides in the margin?', { force: true });
      }
    },
    onSlideClack() {
      (audio.playSlideClack || audio.playTapeClick)?.();
    },
    onShutterBlink() {
      audio.playShutterBlink?.();
      ambientCanvas.triggerShutterBlink?.();
    },
    onPressAlert() {
      audio.playPressAlert?.();
      ambientCanvas.triggerPressAlert?.();
    },
    onStamp() {
      audio.playDossierStamp?.();
      ambientCanvas.triggerStamp?.();
    },
    onUrgencyTick(urgency) {
      audio.playTimerTick?.(urgency);
    },
    onCardFocus(xNorm, yNorm) {
      ambientCanvas.setFocusTarget(xNorm, yNorm);
    },
    onCardBlur() {
      ambientCanvas.clearFocusTarget();
    },
    onHoverReversal() {
      whisper("Don't overthink that one.", { force: true });
    },
    onInterrogationUpdate(meta) {
      ambientCanvas.setInterrogationState(meta);
    },
    onAnswer(optionId, meta) {
      const activeQ = ist.currentQuestion;
      const out = submitInterrogationAnswer(session, optionId, meta);
      if (out.needsPress) {
        persist();
        return out;
      }
      if (out.done) {
        freshColdReadPending = true;
      }
      recordIntakeMemory({
        questionId: activeQ?.id || null,
        deckId: ist.deck?.id || null,
        finished: Boolean(out.done),
      });
      persist();
      refreshGlassBoxIfOpen();
      return {
        ...out,
        advance() {
          showCurrentStage();
        },
      };
    },
    async onSkip() {
      try {
        skipInterrogation(session);
        visitedGlassBoxThisTurn = false;
        freshRevealPending = false;
        freshColdReadPending = false;
        persist();
        await showCurrentStage();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to skip Room Zero.', 'error');
      }
    },
  });

  refreshGlassBoxIfOpen();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

async function showCurrentStage() {
  const token = ++renderToken;
  destroyActiveView();
  lastReversalWhisper = 0;

  if (session.act === 'interrogation') {
    showInterrogationStage();
    return;
  }

  if (session.act === 'monograph') {
    syncAtmosphere('monograph');
    const monograph = getMonograph(session);
    audio.playChime();
    currentViewDestroy = renderMonograph(DOM.main, monograph, {
      async onNextCycle() {
        try {
          startNextCycle(session, 'adversarial');
          visitedGlassBoxThisTurn = false;
          freshRevealPending = false;
          persist();
          whisper(`Cycle ${session.cycle} — I remember every move from before.`, { force: true });
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to start Cycle II.', 'error');
        }
      },
      async onCounterfactual() {
        try {
          startNextCycle(session, 'counterfactual');
          visitedGlassBoxThisTurn = false;
          freshRevealPending = false;
          persist();
          whisper('Frames inverted. Same mind, different mirrors.', { force: true });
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
        if (typeof window.print === 'function') window.print();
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
    const animateReveal = freshRevealPending;
    freshRevealPending = false;
    syncAtmosphere(session.act);
    currentViewDestroy = renderReveal(DOM.main, session.lastReveal, {
      skipSuspense: !animateReveal,
      onEnvelopeOpen() {
        audio.playEnvelopeOpen?.();
      },
      onStampSlam(kind) {
        if (kind === 'bluff') {
          ambientCanvas.triggerBluff();
          audio.playBluff?.();
          updateTugBar(true, 'system');
        } else if (kind === 'caught') {
          ambientCanvas.triggerCaught();
          audio.playCaught?.();
          updateTugBar(true, 'system');
        } else if (kind === 'outsmarted') {
          ambientCanvas.triggerOutsmart();
          audio.playOutsmart?.();
          updateTugBar(true, 'player');
        } else {
          ambientCanvas.triggerPulse(0.65);
          audio.playReveal(true, false);
        }
      },
      async onContinue() {
        try {
          advanceEncounter(session);
          visitedGlassBoxThisTurn = false;
          persist();
          await showCurrentStage();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not advance round.', 'error');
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

  if (!session.currentEncounter) {
    startCycle(session);
  }

  const commitment = await ensureCurrentCommitment(session);
  if (token !== renderToken) return;

  if (commitment) {
    (audio.playSealStamp || audio.playSeal)();
    persist();
  }

  const encounter = getCurrentEncounter(session);
  if (!encounter) {
    showPrologueView();
    return;
  }

  encounter.totalTurns = session.totalTurns;
  syncAtmosphere(session.act);

  if (!openerWhispered && session.cycle === 1 && session.turnIndex === 0) {
    openerWhispered = true;
    const hour = new Date().getHours();
    const opener =
      hour >= 0 && hour < 5
        ? 'After midnight — guards slip faster now.'
        : "Let's see how long you stay unpredictable.";
    window.setTimeout(() => {
      if (!showingPrologue && !session.lastReveal && !document.hidden) {
        whisper(opener, { durationMs: 4200 });
      }
    }, 850);
  }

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
      onHeartbeat(ratio) {
        ambientCanvas.triggerPulse(Math.min(1, ratio));
        audio.playHeartbeat?.(ratio);
      },
      onSurprise(intensity) {
        ambientCanvas.triggerSurprise(intensity);
      },
      onOutsmart() {
        ambientCanvas.triggerOutsmart();
        audio.playOutsmart?.();
      },
      onHoverReversal(count) {
        if (count >= 3 && count !== lastReversalWhisper && (count === 3 || count === 6)) {
          lastReversalWhisper = count;
          whisper(`Changed your mind ${count} times already.`, { force: true });
        }
      },
      onCardFocus(xNorm, yNorm) {
        ambientCanvas.setFocusTarget(xNorm, yNorm);
      },
      onCardBlur() {
        ambientCanvas.clearFocusTarget();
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
        whisper(`You paid ${peek.peekCost} to look behind the curtain. Noted.`, { force: true });
        return peek;
      },
      async onSubmit(responsePayload, telemetrySample) {
        try {
          const submitToken = renderToken;
          clearIdleTimers();
          await submitResponse(session, responsePayload, telemetrySample);
          if (submitToken !== renderToken) return;
          freshRevealPending = true;
          persist();
          syncAtmosphere(session.act);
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

  armIdleWhispers();
  refreshGlassBoxIfOpen();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function openGlassBoxPanel() {
  visitedGlassBoxThisTurn = true;
  const snapshot = noteGlassBoxOpen(session);
  if (hasSavedProgress()) {
    persist();
  }
  glassBox.open(snapshot, getStorageInfo());
  DOM.glassboxToggle?.setAttribute('aria-expanded', 'true');
  DOM.glassboxToggle?.classList.add('is-active');
  if (!showingPrologue && !escapeActive && session.act !== 'monograph') {
    whisper('Peeking inside my notebook. Fair move — I noted that.', { force: true });
  }
}

function handleEraseAll() {
  renderToken += 1;
  clearIdleTimers();
  clearWhisper();
  if (resizeTimer !== null) {
    window.clearTimeout(resizeTimer);
    resizeTimer = null;
  }
  hiddenAt = null;
  savedInitial = null;
  escapeActive = false;
  escapeGame = null;
  resetSession(session);
  clearState();
  clearInterrogationMemory();
  clearActOneStats();
  hasMeaningfulSavedState = false;
  visitedGlassBoxThisTurn = false;
  freshRevealPending = false;
  freshColdReadPending = false;
  reelIntroShown = false;
  reelExposure = 0.08;
  reelExposurePeeked = false;
  lastPlayerScore = 0;
  lastSystemScore = 0;
  openerWhispered = false;
  resizeWhispered = false;
  copyWhispered = false;
  glassBox.close();
  showPrologueView();
  showToast('Local mind, replay memory, Act I record, and history wiped clean.', 'success');
}

// Header controls
DOM.brandHome?.addEventListener('click', () => {
  if (!showingPrologue) showPrologueView();
});

DOM.audioToggle?.addEventListener('click', () => {
  toggleAudioFromAnywhere();
});

DOM.glassboxToggle?.addEventListener('click', () => {
  if (glassBox.isOpen()) glassBox.close();
  else openGlassBoxPanel();
});

// Honest real-time fourth-wall listeners (strictly local browser events)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
  } else if (hiddenAt !== null) {
    const awaySec = Math.round((Date.now() - hiddenAt) / 1000);
    hiddenAt = null;
    if (awaySec >= 2 && !showingPrologue && !escapeActive && session.act !== 'monograph') {
      whisper(
        session.act === 'interrogation'
          ? `Stepped away for ${awaySec}s. The tape kept rolling.`
          : `Gone for ${awaySec}s. I didn't touch the envelope.`,
        { force: true }
      );
    }
  }
});

window.addEventListener('resize', () => {
  if (showingPrologue || escapeActive || session.act === 'monograph' || resizeWhispered) return;
  if (resizeTimer !== null) window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    resizeWhispered = true;
    whisper(
      session.act === 'interrogation'
        ? 'Adjusting the chair won’t change the questions.'
        : "Resizing the room won't change what's inside the envelope."
    );
  }, 500);
}, { passive: true });

document.addEventListener('copy', () => {
  if (showingPrologue || escapeActive || copyWhispered) return;
  copyWhispered = true;
  whisper('Inspecting the phrasing? Smart.');
});

// Boot cleanly on the Prologue
showPrologueView();
