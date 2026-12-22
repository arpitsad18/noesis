/**
 * Local-only persistence wrapper for NOESIS.
 * Never makes network calls.
 * - Active session state: `noesis.state.v1`
 * - Room Zero interrogation replay memory: `noesis.intake.v1`
 * Both fall back cleanly to in-memory storage when `localStorage` is unavailable or blocked.
 */

const STORAGE_KEY = 'noesis.state.v1';
const INTAKE_STORAGE_KEY = 'noesis.intake.v1';

let memoryValue = null;
let fallbackActive = false;

let memoryIntakeValue = null;
let intakeFallbackActive = false;

function getLocalStorageSafe() {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
      return null;
    }
    const store = globalThis.localStorage;
    const probeKey = '__noesis_probe__';
    store.setItem(probeKey, '1');
    store.removeItem(probeKey);
    return store;
  } catch {
    return null;
  }
}

function byteLength(str) {
  if (typeof str !== 'string') return 0;
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).byteLength;
    }
  } catch {
    // Fall through to UTF-16 length estimate.
  }
  return str.length;
}

function sanitizeFilename(filename) {
  const base = typeof filename === 'string' && filename.trim() ? filename.trim() : 'noesis-export.json';
  const cleaned = base
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/^\.+/, '');
  if (!cleaned) return 'noesis-export.json';
  return cleaned.toLowerCase().endsWith('.json') ? cleaned : `${cleaned}.json`;
}

function normalizeInterrogationMemory(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const seenSet = new Set();
  if (Array.isArray(src.seenIds)) {
    for (const id of src.seenIds) {
      if (typeof id === 'string' && id.trim()) {
        seenSet.add(id.trim());
      }
    }
  }
  const lastDeckId = typeof src.lastDeckId === 'string' && src.lastDeckId.trim() ? src.lastDeckId.trim() : null;
  const runsRaw = Number(src.runsCompleted);
  const runsCompleted = Number.isFinite(runsRaw) && runsRaw >= 0 ? Math.floor(runsRaw) : 0;

  return {
    seenIds: Array.from(seenSet),
    lastDeckId,
    runsCompleted,
  };
}

/**
 * Load the persisted NOESIS session state, or `null` if absent/unreadable.
 * @returns {object | null}
 */
export function loadState() {
  try {
    const store = !fallbackActive ? getLocalStorageSafe() : null;
    const raw = store ? store.getItem(STORAGE_KEY) : memoryValue;
    if (!raw || typeof raw !== 'string') {
      if (store && memoryValue) {
        return JSON.parse(memoryValue);
      }
      return null;
    }
    return JSON.parse(raw);
  } catch {
    try {
      return memoryValue ? JSON.parse(memoryValue) : null;
    } catch {
      return null;
    }
  }
}

/**
 * Persist the NOESIS session state locally under `noesis.state.v1`.
 * Falls back cleanly to memory if storage is disabled or quota is exceeded.
 * @param {object} state
 * @returns {{ ok: boolean, backend: 'localStorage' | 'memory', bytes: number, error?: string }}
 */
export function saveState(state) {
  let serialized;
  try {
    serialized = JSON.stringify(state);
  } catch (err) {
    return {
      ok: false,
      backend: fallbackActive ? 'memory' : 'localStorage',
      bytes: 0,
      error: err instanceof Error ? err.message : 'Unable to serialize state.',
    };
  }

  const bytes = byteLength(serialized);
  const store = getLocalStorageSafe();

  if (store) {
    try {
      store.setItem(STORAGE_KEY, serialized);
      memoryValue = serialized;
      fallbackActive = false;
      return { ok: true, backend: 'localStorage', bytes };
    } catch (err) {
      memoryValue = serialized;
      fallbackActive = true;
      return {
        ok: true,
        backend: 'memory',
        bytes,
        error: err instanceof Error ? err.message : 'localStorage write failed; using memory.',
      };
    }
  }

  memoryValue = serialized;
  fallbackActive = true;
  return { ok: true, backend: 'memory', bytes };
}

/**
 * Erase locally persisted NOESIS session state (`noesis.state.v1`).
 * @returns {{ ok: boolean, backend: 'localStorage' | 'memory' }}
 */
export function clearState() {
  memoryValue = null;
  const store = getLocalStorageSafe();
  if (store) {
    try {
      store.removeItem(STORAGE_KEY);
      fallbackActive = false;
      return { ok: true, backend: 'localStorage' };
    } catch {
      fallbackActive = true;
      return { ok: true, backend: 'memory' };
    }
  }
  fallbackActive = true;
  return { ok: true, backend: 'memory' };
}

/**
 * Load Room Zero interrogation replay memory (`noesis.intake.v1`).
 * @returns {{ seenIds: string[], lastDeckId: string | null, runsCompleted: number }}
 */
export function loadInterrogationMemory() {
  try {
    const store = !intakeFallbackActive ? getLocalStorageSafe() : null;
    const raw = store ? store.getItem(INTAKE_STORAGE_KEY) : memoryIntakeValue;
    if (!raw || typeof raw !== 'string') {
      if (store && memoryIntakeValue) {
        return normalizeInterrogationMemory(JSON.parse(memoryIntakeValue));
      }
      return normalizeInterrogationMemory(null);
    }
    return normalizeInterrogationMemory(JSON.parse(raw));
  } catch {
    try {
      return normalizeInterrogationMemory(memoryIntakeValue ? JSON.parse(memoryIntakeValue) : null);
    } catch {
      return normalizeInterrogationMemory(null);
    }
  }
}

/**
 * Persist Room Zero interrogation replay memory under `noesis.intake.v1`.
 * @param {{ seenIds?: string[], lastDeckId?: string | null, runsCompleted?: number }} mem
 * @returns {{ ok: boolean, backend: 'localStorage' | 'memory', bytes: number, error?: string }}
 */
export function saveInterrogationMemory(mem) {
  const normalized = normalizeInterrogationMemory(mem);
  let serialized;
  try {
    serialized = JSON.stringify(normalized);
  } catch (err) {
    return {
      ok: false,
      backend: intakeFallbackActive ? 'memory' : 'localStorage',
      bytes: 0,
      error: err instanceof Error ? err.message : 'Unable to serialize interrogation memory.',
    };
  }

  const bytes = byteLength(serialized);
  const store = getLocalStorageSafe();

  if (store) {
    try {
      store.setItem(INTAKE_STORAGE_KEY, serialized);
      memoryIntakeValue = serialized;
      intakeFallbackActive = false;
      return { ok: true, backend: 'localStorage', bytes };
    } catch (err) {
      memoryIntakeValue = serialized;
      intakeFallbackActive = true;
      return {
        ok: true,
        backend: 'memory',
        bytes,
        error: err instanceof Error ? err.message : 'localStorage write failed; using memory.',
      };
    }
  }

  memoryIntakeValue = serialized;
  intakeFallbackActive = true;
  return { ok: true, backend: 'memory', bytes };
}

/**
 * Erase Room Zero interrogation replay memory (`noesis.intake.v1`).
 * @returns {{ ok: boolean, backend: 'localStorage' | 'memory' }}
 */
export function clearInterrogationMemory() {
  memoryIntakeValue = null;
  const store = getLocalStorageSafe();
  if (store) {
    try {
      store.removeItem(INTAKE_STORAGE_KEY);
      intakeFallbackActive = false;
      return { ok: true, backend: 'localStorage' };
    } catch {
      intakeFallbackActive = true;
      return { ok: true, backend: 'memory' };
    }
  }
  intakeFallbackActive = true;
  return { ok: true, backend: 'memory' };
}

const ACT1_STORAGE_KEY = 'noesis.act1.v1';
let memoryActOneBest = 0;
let memoryActOneEndings = [];

/**
 * Load persisted Act I high score / record stats (`noesis.act1.v1`).
 * @returns {{ bestScore: number, wins: number, losses: number, cracks: number, unlockedEndings: string[] }}
 */
export function loadActOneStats() {
  const empty = {
    bestScore: memoryActOneBest,
    wins: 0,
    losses: 0,
    cracks: 0,
    unlockedEndings: [...memoryActOneEndings],
  };
  const store = getLocalStorageSafe();
  if (!store) return empty;
  try {
    const raw = store.getItem(ACT1_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    const bestScore = Math.max(0, Math.floor(Number(parsed?.bestScore) || 0));
    const unlockedEndings = Array.isArray(parsed?.unlockedEndings)
      ? Array.from(new Set(parsed.unlockedEndings.filter((e) => typeof e === 'string' && e.trim())))
      : [];
    memoryActOneBest = bestScore;
    memoryActOneEndings = unlockedEndings;
    return {
      bestScore,
      wins: Math.max(0, Math.floor(Number(parsed?.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(parsed?.losses) || 0)),
      cracks: Math.max(0, Math.floor(Number(parsed?.cracks) || 0)),
      unlockedEndings,
    };
  } catch {
    return empty;
  }
}

/**
 * Record a completed Act I run locally under `noesis.act1.v1`.
 * @param {{ score: number, won: boolean, cracked: boolean, ending?: string | null }} result
 */
export function recordActOneResult({ score = 0, won = false, cracked = false, ending = null } = {}) {
  const prev = loadActOneStats();
  const endingsSet = new Set(prev.unlockedEndings);
  if (typeof ending === 'string' && ending.trim()) {
    endingsSet.add(ending.trim());
  }
  const next = {
    bestScore: Math.max(prev.bestScore, Math.max(0, Math.floor(Number(score) || 0))),
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (!won ? 1 : 0),
    cracks: prev.cracks + (cracked ? 1 : 0),
    unlockedEndings: Array.from(endingsSet),
  };
  memoryActOneBest = next.bestScore;
  memoryActOneEndings = next.unlockedEndings;
  const store = getLocalStorageSafe();
  if (store) {
    try {
      store.setItem(ACT1_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota failures cleanly.
    }
  }
  return next;
}

/**
 * Clear persisted Act I escape records (`noesis.act1.v1`).
 */
export function clearActOneStats() {
  memoryActOneBest = 0;
  memoryActOneEndings = [];
  const store = getLocalStorageSafe();
  if (store) {
    try {
      store.removeItem(ACT1_STORAGE_KEY);
    } catch {
      // Ignore storage failures cleanly.
    }
  }
}

/**
 * Trigger a client-side JSON file download with no server involvement.
 * @param {unknown} data
 * @param {string} [filename='noesis-export.json']
 * @returns {{ ok: boolean, filename: string, bytes: number, json: string, reason?: string }}
 */
export function exportJson(data, filename = 'noesis-export.json') {
  const safeName = sanitizeFilename(filename);
  const json = JSON.stringify(data, null, 2);
  const bytes = byteLength(json);

  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return { ok: false, filename: safeName, bytes, json, reason: 'download-unavailable' };
  }

  try {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors during teardown.
      }
    }, 1000);
    return { ok: true, filename: safeName, bytes, json };
  } catch (err) {
    return {
      ok: false,
      filename: safeName,
      bytes,
      json,
      reason: err instanceof Error ? err.message : 'export-failed',
    };
  }
}

/**
 * Inspect local storage backend status and current footprint.
 * @returns {{
 *   key: string,
 *   intakeKey: string,
 *   backend: 'localStorage' | 'memory',
 *   available: boolean,
 *   hasData: boolean,
 *   bytes: number,
 *   updatedAt: string | null,
 *   scope: 'local-only',
 *   networkSync: false
 * }}
 */
export function getStorageInfo() {
  const store = getLocalStorageSafe();
  const usingMemory = !store || fallbackActive;
  let raw = null;

  if (!usingMemory && store) {
    try {
      raw = store.getItem(STORAGE_KEY);
    } catch {
      raw = memoryValue;
    }
  } else {
    raw = memoryValue;
  }

  let updatedAt = null;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.updatedAt === 'string') {
          updatedAt = parsed.updatedAt;
        } else if (typeof parsed.savedAt === 'string') {
          updatedAt = parsed.savedAt;
        }
      }
    } catch {
      updatedAt = null;
    }
  }

  return {
    key: STORAGE_KEY,
    intakeKey: INTAKE_STORAGE_KEY,
    backend: usingMemory ? 'memory' : 'localStorage',
    available: Boolean(store),
    hasData: Boolean(raw),
    bytes: byteLength(raw || ''),
    updatedAt,
    scope: 'local-only',
    networkSync: false,
  };
}

// The live reel is independent of both lifetime scores and the duel archive.
const REEL_KEY = 'noesis.reel.v1';
let memoryReel;

export function loadReel() {
  if (memoryReel !== undefined) return memoryReel;
  try {
    return JSON.parse(getLocalStorageSafe()?.getItem(REEL_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function storeReel(reel) {
  memoryReel = reel;
  const store = getLocalStorageSafe();
  if (!store) return false;
  try {
    if (reel) store.setItem(REEL_KEY, JSON.stringify(reel));
    else store.removeItem(REEL_KEY);
    return true;
  } catch {
    return false;
  }
}
