/** Places the sculpted parts in a scene, and lets the head turn on its own. */

import { chain, rotX, rotY, rotZ, translate } from './math.js';
import { POSES, sculpt } from './sculpt.js';

export function createFigureFactory(renderer) {
  const cache = new Map();
  const get = (key) => {
    // If it is needed before the worker has finished, it is made on the spot.
    if (!cache.has(key)) cache.set(key, renderer.gl ? renderer.upload(sculpt(key)) : { count: 0 });
    return cache.get(key);
  };
  if (renderer.gl) try {
    const worker = new Worker(new URL('./sculpt.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.done) worker.terminate();
      else if (!cache.has(data.key)) cache.set(data.key, renderer.upload(data.mesh));
    };
    worker.onerror = () => worker.terminate();
  } catch {
    // No worker: parts are made when first seen.
  }

  /** One figure in a scene. Its head is separate, so that it can turn to look. */
  function create() {
    const f = {
      pos: [0, 0, 0], yaw: 0, pose: 'stand', face: 0, visible: false,
      headYaw: 0, headPitch: 0, headRoll: 0, sway: 0, duck: 0.5,
      nodes: [{ mesh: null, matrix: translate(0, 0, 0) }, { mesh: null, matrix: translate(0, 0, 0) }],
      update() {
        const [b, h] = f.nodes;
        b.hidden = !f.visible;
        h.hidden = !f.visible;
        if (!f.visible) return;
        b.mesh = get(`body:${f.pose}`);
        h.mesh = get(`head:${f.face}`);
        const base = chain(translate(...f.pos), rotY(f.yaw), rotZ(f.sway));
        const [nx, ny, nz] = POSES[f.pose].neck;
        b.matrix = base;
        h.matrix = chain(base, translate(nx, ny, nz), ...(f.pose === 'peer' ? [rotX(f.duck), rotZ(1.05)] : []), rotY(f.headYaw), rotX(-f.headPitch), rotZ(f.headRoll));
      },
      /** Where the eyes would be. */
      eyes() {
        const [nx, ny, nz] = POSES[f.pose].neck;
        const c = Math.cos(f.yaw);
        const s = Math.sin(f.yaw);
        if (f.pose === 'peer') return [f.pos[0] - 0.17 * c + 0.36 * s, f.pos[1] + 0.5, f.pos[2] + 0.17 * s + 0.36 * c];
        return [f.pos[0] + nx * c + (nz + 0.05) * s, f.pos[1] + ny + 0.2, f.pos[2] - nx * s + (nz + 0.05) * c];
      },
      /** Where it holds the torch. */
      hand() {
        const h = POSES[f.pose].hands[1];
        const c = Math.cos(f.yaw);
        const s = Math.sin(f.yaw);
        return [f.pos[0] + h[0] * c + h[2] * s, f.pos[1] + h[1], f.pos[2] - h[0] * s + h[2] * c];
      },
    };
    return f;
  }

  return { create, ready: () => cache.size };
}

export const faceFor = (likeness) => (likeness >= 70 ? 1 : likeness >= 38 ? 0.5 : 0);
