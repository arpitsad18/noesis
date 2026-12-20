/**
 * Local-only persistence wrapper for NOESIS.
 * Never makes network calls. Stores state strictly under `noesis.state.v1`
 * with a safe in-memory fallback when `localStorage` is unavailable or blocked.
 */

const STORAGE_KEY = 'noesis.state.v1';

let memoryValue = null;
let fallbackActive = false;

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

/**
 * Load the persisted NOESIS session state, or `null` if absent/unreadable.
 * @returns {object | null}
 */
export function loadState() {
  try {
    const store = !fallbackActive ? getLocalStorageSafe() : null;
    const raw = store ? store.getItem(STORAGE_KEY) : memoryValue;
    if (!raw || typeof raw !== 'string') {
      // Check memory fallback in case a previous write fell back silently.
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
 * Erase all locally persisted NOESIS state.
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
    backend: usingMemory ? 'memory' : 'localStorage',
    available: Boolean(store),
    hasData: Boolean(raw),
    bytes: byteLength(raw || ''),
    updatedAt,
    scope: 'local-only',
    networkSync: false,
  };
}
