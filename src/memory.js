/** The only place anything is kept: this browser. */

export const KEY = 'noesis.house.v1';
/** Left behind by the earlier version of NOESIS; cleared along with everything else. */
const OLD_KEYS = ['noesis.state.v1', 'noesis.intake.v1'];

const store = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

export function loadHouse() {
  try { return JSON.parse(store()?.getItem(KEY) ?? 'null'); } catch { return null; }
}

export function saveHouse(data) {
  try {
    store()?.setItem(KEY, JSON.stringify(data));
    return Boolean(store());
  } catch {
    return false;
  }
}

/** Really does erase everything. The game never pretends otherwise. */
export function burnHouse() {
  try { for (const key of [KEY, ...OLD_KEYS]) store()?.removeItem(key); } catch { /* Nothing was kept. */ }
}
