// Resume by replaying the short input history. This reconstructs the RNG cursor,
// predictor and hidden doors without trusting a serialized engine or verdict.
import { actOnDoor, attachReturnSeal, createEscapeRun, toggleFeint } from './escape.js';
import { createCommitment, verifyCommitment } from './crypto.js';

export function saveReel(game) {
  if (game.status !== 'playing') return null;
  const rf = game.returnForecast;
  return {
    seed: game.seed,
    modifierId: game.modifierId,
    armed: game.feintArmed,
    actions: [...game.hallHistory, game.currentHall].flatMap(hall =>
      hall.actions.map(({ type, door }) => ({
        mode: ['baited', 'feint_missed'].includes(type) ? 'feint' : 'step',
        door,
      }))
    ),
    seal: rf && { hash: rf.hash, salt: rf.salt, status: rf.sealStatus },
  };
}

export function restoreReel(saved, stats = {}) {
  if (!Number.isSafeInteger(saved?.seed) || !Array.isArray(saved.actions) || saved.actions.length > 20) return null;
  const game = createEscapeRun({ ...stats, seed: saved.seed, modifierId: saved.modifierId });
  for (const action of saved.actions) {
    if (!['feint', 'step'].includes(action?.mode) ||
        !actOnDoor(game, action.door, { mode: action.mode }).ok || game.status !== 'playing') return null;
  }
  if (saved.armed && !toggleFeint(game, true).ok) return null;
  const rf = game.returnForecast;
  if (rf) {
    const seal = saved.seal;
    if (typeof seal?.hash === 'string' && seal.hash && typeof seal.salt === 'string' && seal.salt) {
      attachReturnSeal(game, seal);
    } else if (seal?.status !== 'pending') {
      rf.sealStatus = 'unavailable';
    }
  }
  return game;
}

// Always verify against the engine's original wager, including after a reload.
// A stalled or unsupported digest must never strand a player in The Return.
export async function checkReelSeal(rf) {
  let timeout;
  try {
    const check = async () => {
      const { hash, salt } = rf.hash ? rf : await createCommitment(rf.payload);
      const verified = await verifyCommitment(hash, rf.payload, salt);
      return { hash, salt, verified, sealStatus: verified ? 'verified' : 'mismatch' };
    };
    const result = await Promise.race([
      check(),
      new Promise((_, reject) => { timeout = setTimeout(reject, 4000); }),
    ]);
    Object.assign(rf, result);
  } catch {
    rf.verified = null;
    rf.sealStatus = 'unavailable';
  } finally {
    clearTimeout(timeout);
  }
}
