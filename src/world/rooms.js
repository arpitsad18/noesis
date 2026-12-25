/**
 * The house. Rooms run from z = 0 (behind you) to z = -depth (ahead), are centred
 * on x = 0, and are assembled fresh every time from a seed.
 */

import { createRng } from '../engine/rng.js';
import { aim, chain, rotX, rotY, transformPoint, translate } from './math.js';
import { Builder } from './mesh.js';
import { T, createDecal } from './textures.js';

const WALLS = [
  { t: T.DAMASK, c: [0.34, 0.42, 0.37] },
  { t: T.DAMASK, c: [0.46, 0.25, 0.22] },
  { t: T.STRIPE, c: [0.36, 0.4, 0.46] },
  { t: T.STRIPE, c: [0.5, 0.43, 0.3] },
  { t: T.SPRIG, c: [0.44, 0.42, 0.33] },
  { t: T.SPRIG, c: [0.4, 0.34, 0.4] },
];
const NURSERY = { t: T.NURSERY, c: [0.5, 0.46, 0.38] };
const WOODS = [[0.26, 0.17, 0.11], [0.2, 0.14, 0.1], [0.33, 0.24, 0.16], [0.3, 0.3, 0.27]];
const DOOR_W = 0.92;
const DOOR_H = 2.06;

const mat = (t, c, extra = {}) => ({ t, c, ...extra });
const shade = (c, k) => c.map((v) => v * k);

export function createKit(renderer) {
  const { gl } = renderer;
  const decals = new Map();
  const decal = (key, w, h, paint) => {
    if (!decals.has(key)) decals.set(key, createDecal(gl, w, h, paint));
    return decals.get(key);
  };

  /** An oil portrait of nobody in particular. */
  const portrait = (i) => decal(`portrait:${i}`, 192, 256, (ctx, w, h) => {
    const rng = createRng(400 + i * 13);
    const g = ctx.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h / 2, h * 0.72);
    g.addColorStop(0, '#5a4a38');
    g.addColorStop(1, '#120d09');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = '#17110d';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 1.02, w * 0.44, h * 0.42, 0, 0, 7);
    ctx.fill();
    const lean = rng.range(-8, 8);
    ctx.fillStyle = '#b59c7d';
    ctx.beginPath();
    ctx.ellipse(w / 2 + lean, h * 0.4, w * 0.155, h * 0.165, lean * 0.01, 0, 7);
    ctx.fill();
    ctx.fillRect(w / 2 + lean * 0.5 - 13, h * 0.5, 26, 34);
    ctx.fillStyle = '#201712';
    ctx.beginPath();
    ctx.ellipse(w / 2 + lean, h * 0.3, w * 0.175, h * rng.range(0.09, 0.14), 0, 0, 7);
    ctx.fill();
    ctx.filter = 'blur(5px)';
    // The features have been rubbed out.
    ctx.strokeStyle = 'rgba(70,52,38,0.75)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(w / 2 + lean - 20, h * 0.385);
    ctx.quadraticCurveTo(w / 2 + lean, h * rng.range(0.36, 0.42), w / 2 + lean + 20, h * 0.39);
    ctx.stroke();
    ctx.filter = 'none';
  });

  const clockFace = () => decal('clock', 256, 256, (ctx, w) => {
    ctx.fillStyle = '#c9bea2';
    ctx.beginPath(); ctx.arc(w / 2, w / 2, w / 2 - 4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1b1712';
    ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = '#1b1712';
    for (let i = 0; i < 12; i += 1) {
      ctx.save(); ctx.translate(w / 2, w / 2); ctx.rotate((i * Math.PI) / 6); ctx.fillRect(-3, -w / 2 + 14, 6, i % 3 ? 14 : 24); ctx.restore();
    }
    ctx.lineCap = 'round';
    for (const [a, l, t] of [[-0.02, 62, 9], [5.98, 92, 6]]) {
      ctx.lineWidth = t; ctx.beginPath(); ctx.moveTo(w / 2, w / 2); ctx.lineTo(w / 2 + Math.sin(a) * l, w / 2 - Math.cos(a) * l); ctx.stroke();
    }
  });

  /** Words scratched or painted on a wall. */
  const writing = (text, { size = 92, width = 1024, height = 256, ink = 'rgba(24,14,10,0.92)', font = "'Homemade Apple', cursive" } = {}) =>
    decal(`text:${text}:${size}:${width}`, width, height, (ctx, w, h) => {
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${size}px ${font}`;
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        const y = h / 2 + (i - (lines.length - 1) / 2) * size * 1.25;
        ctx.save();
        ctx.translate(w / 2, y);
        ctx.rotate(-0.02 + i * 0.012);
        ctx.fillText(line, 0, 0, w * 0.95);
        ctx.globalAlpha = 0.35;
        ctx.fillText(line, 2, 3, w * 0.95);
        ctx.restore();
      });
      // Where it ran.
      ctx.globalAlpha = 0.4;
      const rng = createRng(text.length * 97);
      for (let i = 0; i < 9; i += 1) ctx.fillRect(rng.range(w * 0.15, w * 0.85), h * 0.55, rng.range(1, 3), rng.range(10, h * 0.32));
    });

  function space({ w, d, h, seed, wall, floor, wood }) {
    const rng = createRng(seed);
    const b = new Builder();
    const nodes = [];
    const owned = [];
    const frames = {
      N: { o: [0, 0, -d], yaw: 0, len: w },
      S: { o: [0, 0, 0], yaw: Math.PI, len: w },
      W: { o: [-w / 2, 0, -d / 2], yaw: Math.PI / 2, len: d },
      E: { o: [w / 2, 0, -d / 2], yaw: -Math.PI / 2, len: d },
    };
    const frameMatrix = (id, u = 0, y = 0, z = 0) => chain(translate(...frames[id].o), rotY(frames[id].yaw), translate(u, y, z));
    const room = {
      rng, b, nodes, w, d, h, frames, frameMatrix,
      wall: wall ?? rng.pick(WALLS),
      floor: floor ?? mat(T.BOARDS, rng.pick([[0.42, 0.3, 0.2], [0.34, 0.27, 0.21], [0.46, 0.38, 0.3]])),
      wood: wood ?? rng.pick(WOODS),
      lights: [], doors: {}, spots: {}, marks: {},
      bounds: { min: [-w / 2, 0, -d], max: [w / 2, h, 0] },
      ambient: [0.016, 0.02, 0.026],
      fog: 0.045,
      onWall: (id, u, fn) => b.at(frames[id].o[0], frames[id].o[1], frames[id].o[2], frames[id].yaw, (q) => q.at(u, 0, 0, 0, fn)),
      world: (id, u, y, z) => transformPoint(frameMatrix(id, u, y, z), [0, 0, 0]).slice(0, 3),
      mesh(make) {
        const m = new Builder();
        make(m);
        const up = renderer.upload(m.build());
        owned.push(up);
        return up;
      },
      node(make, matrix = translate(0, 0, 0), extra = {}) {
        const n = { mesh: room.mesh(make), matrix, ...extra };
        nodes.push(n);
        return n;
      },
      decal(tex, matrix, dw, dh, extra = {}) {
        return room.node((m) => m.quad([-dw / 2, -dh / 2, 0], [dw / 2, -dh / 2, 0], [dw / 2, dh / 2, 0], [-dw / 2, dh / 2, 0], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]], mat(T.PLAIN, [1, 1, 1])), matrix, { decal: tex, ...extra });
      },
      finish() {
        nodes.unshift({ mesh: room.mesh((m) => { m.data = b.data; m.index = b.index; }), matrix: translate(0, 0, 0) });
        return room;
      },
      dispose() { owned.forEach((m) => renderer.free(m)); },
    };
    return room;
  }

  // ── Shell ────────────────────────────────────────────────────────────────

  function shell(r, { openings = {}, panel = 0.94, ceiling = [0.42, 0.4, 0.36], skip = '' } = {}) {
    const { b, w, d, h } = r;
    b.box(-w / 2 - 0.1, -0.1, -d - 0.1, w / 2 + 0.1, 0, 0.1, r.floor, '-x+x-z+z-y');
    b.box(-w / 2 - 0.1, h, -d - 0.1, w / 2 + 0.1, h + 0.1, 0.1, mat(T.PLASTER, ceiling), '-x+x-z+z+y');
    const wood = mat(T.WOOD, r.wood);
    const dark = mat(T.WOOD, shade(r.wood, 0.75));
    for (const id of ['N', 'S', 'W', 'E']) {
      if (skip.includes(id)) continue;
      const L = r.frames[id].len / 2;
      const gaps = [...(openings[id] ?? [])].sort((p, q) => p.at - q.at);
      const solid = [];
      let from = -L;
      for (const g of gaps) {
        solid.push([from, g.at - g.w / 2]);
        from = g.at + g.w / 2;
        r.onWall(id, 0, (q) => {
          q.box(g.at - g.w / 2, g.h, -0.14, g.at + g.w / 2, h, 0, r.wall);
          q.box(g.at - g.w / 2, h - 0.11, 0, g.at + g.w / 2, h, 0.06, mat(T.PLASTER, [0.36, 0.33, 0.28]));
        });
      }
      solid.push([from, L]);
      for (const [u0, u1] of solid) {
        if (u1 - u0 < 0.01) continue;
        r.onWall(id, 0, (q) => {
          q.box(u0, panel, -0.14, u1, h, 0, r.wall);
          if (panel > 0) {
            q.box(u0, 0, -0.14, u1, panel, 0.012, wood);
            q.box(u0, panel - 0.05, 0, u1, panel + 0.015, 0.045, dark);
            q.box(u0, 0, 0, u1, 0.15, 0.032, dark);
            const n = Math.max(1, Math.round((u1 - u0) / 0.62));
            const step = (u1 - u0) / n;
            for (let i = 0; i < n; i += 1) {
              const a = u0 + i * step + 0.07;
              const z = u0 + (i + 1) * step - 0.07;
              if (z - a < 0.1) continue;
              q.box(a, 0.24, 0, z, 0.27, 0.026, dark);
              q.box(a, 0.79, 0, z, 0.82, 0.026, dark);
              q.box(a, 0.27, 0, a + 0.03, 0.79, 0.026, dark);
              q.box(z - 0.03, 0.27, 0, z, 0.79, 0.026, dark);
            }
          } else q.box(u0, 0, 0, u1, 0.1, 0.02, dark);
          q.box(u0, h - 0.11, 0, u1, h, 0.06, mat(T.PLASTER, [0.36, 0.33, 0.28]));
        });
      }
    }
  }

  function leaf(m, w, h, color) {
    const wood = mat(T.WOOD, color);
    const dark = mat(T.WOOD, shade(color, 0.7));
    m.box(0, 0.012, -0.022, w, h, 0.022, wood);
    for (const s of [1, -1]) {
      for (const [y0, y1] of [[0.18, 0.86], [1.0, h - 0.16]]) {
        for (const [x0, x1] of [[0.11, w / 2 - 0.05], [w / 2 + 0.05, w - 0.11]]) {
          const z0 = s > 0 ? 0.022 : -0.034;
          const z1 = s > 0 ? 0.034 : -0.022;
          m.box(x0, y0, z0, x1, y0 + 0.025, z1, dark);
          m.box(x0, y1 - 0.025, z0, x1, y1, z1, dark);
          m.box(x0, y0, z0, x0 + 0.025, y1, z1, dark);
          m.box(x1 - 0.025, y0, z0, x1, y1, z1, dark);
        }
      }
      m.at(w - 0.075, 0.98, 0, 0, (q) => q.lathe([[0.012, 0.02], [0.012, 0.045], [0.03, 0.055], [0.034, 0.075], [0.022, 0.092], [0, 0.095]], mat(T.PLAIN, [0.5, 0.38, 0.18]), 10), s > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
  }

  /** A working door with somewhere dark behind it. */
  function door(r, id, wallId, u, { lit = false, ajar = 0, nailed = false, deep = 2.4, backdrop = true, color = null } = {}) {
    const c = color ?? shade(r.wood, 1.25);
    const trim = mat(T.WOOD, shade(r.wood, 0.85));
    r.onWall(wallId, u, (q) => {
      const hw = DOOR_W / 2;
      for (const s of [-1, 1]) q.box(Math.min(s * hw, s * (hw + 0.1)), 0, -0.14, Math.max(s * hw, s * (hw + 0.1)), DOOR_H + 0.1, 0.035, trim);
      q.box(-hw - 0.14, DOOR_H, -0.14, hw + 0.14, DOOR_H + 0.12, 0.05, trim);
      if (backdrop) {
        const v = mat(T.PLASTER, [0.09, 0.09, 0.1]);
        q.box(-0.85, 0, -deep - 0.1, 0.85, 2.5, -deep, v);
        q.box(-0.95, 0, -deep, -0.85, 2.5, -0.14, v);
        q.box(0.85, 0, -deep, 0.95, 2.5, -0.14, v);
        q.box(-0.9, 2.4, -deep, 0.9, 2.5, -0.14, v);
        q.box(-0.9, -0.05, -deep, 0.9, 0, 0, mat(T.BOARDS, [0.2, 0.15, 0.11]));
      }
      if (lit) q.box(-hw, 0.002, -0.1, hw, 0.02, -0.06, mat(T.PLAIN, [1, 0.72, 0.36], { e: 3.4 }));
      if (nailed) {
        const plank = mat(T.WOOD, [0.5, 0.4, 0.28]);
        for (const [y, a] of [[0.62, 0.09], [1.18, -0.12], [1.66, 0.06]]) q.at(0, y, 0.05, 0, (z) => z.box(-0.68, -0.075, 0, 0.68, 0.075, 0.028, plank), 0, a);
      }
    });
    if (lit) r.lights.push({ pos: r.world(wallId, u, 0.12, 0.25), radius: 2, color: [1, 0.62, 0.28], power: 0.55, flicker: 0.2 });
    const n = r.node((m) => leaf(m, DOOR_W, DOOR_H, c));
    const item = {
      id, node: n, open: ajar, wall: wallId, u,
      anchor: r.world(wallId, u, 1.25, 0.05),
      stand: r.world(wallId, u, 1.58, 0.95),
      through: r.world(wallId, u, 1.58, -0.9),
      inside: r.world(wallId, u, 0, -1.25),
      facing: r.frames[wallId].yaw,
      set(v) {
        item.open = v;
        n.matrix = chain(r.frameMatrix(wallId, u - DOOR_W / 2, 0, -0.07), rotY(v * 1.75));
      },
    };
    item.set(ajar);
    r.doors[id] = item;
    return item;
  }

  const gap = (u, w = DOOR_W, h = DOOR_H) => ({ at: u, w, h });
  /** A world z on a side wall, as a distance along that wall. */
  const along = (r, id, z) => (id === 'W' ? -z - r.d / 2 : z + r.d / 2);

  // ── Things ───────────────────────────────────────────────────────────────

  function picture(r, wallId, u, y = 1.66, size = 1) {
    const w = 0.42 * size;
    const h = 0.56 * size;
    r.onWall(wallId, u, (q) => q.box(-w / 2 - 0.05, y - h / 2 - 0.05, 0.002, w / 2 + 0.05, y + h / 2 + 0.05, 0.034, mat(T.WOOD, [0.36, 0.26, 0.12])));
    const n = r.decal(portrait(r.rng.int(0, 5)), chain(r.frameMatrix(wallId, u, y, 0.036)), w, h);
    r.marks.picture ??= r.world(wallId, u, y, 0.1);
    return n;
  }

  function clock(r, wallId, u) {
    const c = shade(r.wood, 0.9);
    r.onWall(wallId, u, (q) => {
      const m = mat(T.WOOD, c);
      q.box(-0.24, 0, 0.02, 0.24, 0.42, 0.3, m);
      q.box(-0.17, 0.42, 0.04, 0.17, 1.5, 0.26, m);
      q.box(-0.23, 1.5, 0.02, 0.23, 2.02, 0.3, m);
      q.box(-0.27, 2.02, 0, 0.27, 2.08, 0.33, m);
      q.box(-0.1, 0.62, 0.262, 0.1, 1.35, 0.266, mat(T.PLAIN, [0.03, 0.03, 0.035]));
      q.at(0.01, 0.8, 0.27, 0, (z) => z.lathe([[0.05, -0.01], [0.05, 0.01], [0, 0.012]], mat(T.PLAIN, [0.62, 0.46, 0.2]), 12), Math.PI / 2);
    });
    r.decal(clockFace(), r.frameMatrix(wallId, u, 1.77, 0.304), 0.36, 0.36);
    r.marks.clock = r.world(wallId, u, 1.77, 0.35);
  }

  function table(b, x, z, w, d, h, c) {
    const m = mat(T.WOOD, c);
    b.at(x, 0, z, 0, (q) => {
      q.box(-w / 2, h - 0.04, -d / 2, w / 2, h, d / 2, m);
      q.box(-w / 2 + 0.05, h - 0.13, -d / 2 + 0.04, w / 2 - 0.05, h - 0.04, d / 2 - 0.04, m);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) q.at(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0, (l) => l.lathe([[0.018, 0], [0.026, 0.06], [0.018, 0.12], [0.03, h * 0.55], [0.022, h * 0.6], [0.035, h - 0.13]], m, 8));
    });
  }

  function chair(r, x, z, yaw) {
    const m = mat(T.WOOD, shade(r.wood, 1.15));
    r.b.at(x, 0, z, yaw, (q) => {
      q.box(-0.21, 0.43, -0.2, 0.21, 0.47, 0.21, m);
      for (const sx of [-0.19, 0.16]) { q.box(sx, 0, 0.16, sx + 0.035, 0.43, 0.195, m); q.box(sx, 0, -0.2, sx + 0.035, 0.98, -0.165, m); }
      for (const y of [0.6, 0.75, 0.9]) q.box(-0.17, y, -0.19, 0.17, y + 0.055, -0.172, m);
    });
  }

  function shelves(r, wallId, u, w = 0.95) {
    const m = mat(T.WOOD, shade(r.wood, 0.95));
    r.onWall(wallId, u, (q) => {
      q.box(-w / 2, 0, 0, -w / 2 + 0.03, 2, 0.28, m);
      q.box(w / 2 - 0.03, 0, 0, w / 2, 2, 0.28, m);
      q.box(-w / 2, 0, 0, w / 2, 2, 0.02, m);
      for (let y = 0.06; y < 2.01; y += 0.385) {
        q.box(-w / 2, y - 0.03, 0, w / 2, y, 0.28, m);
        let x = -w / 2 + 0.05;
        while (x < w / 2 - 0.1 && y < 1.8) {
          const t = r.rng.range(0.02, 0.05);
          const h = r.rng.range(0.18, 0.3);
          if (r.rng.chance(0.86)) q.box(x, y, 0.03, x + t, y + h, r.rng.range(0.17, 0.23), mat(T.CLOTH, r.rng.pick([[0.3, 0.12, 0.1], [0.14, 0.2, 0.17], [0.32, 0.26, 0.16], [0.13, 0.14, 0.2], [0.2, 0.17, 0.14]]), { s: 0.7 }));
          x += t + 0.004;
        }
      }
    });
  }

  function lamp(r, x, y, z, power = 0.9) {
    r.b.at(x, y, z, 0, (q) => {
      q.lathe([[0.07, 0], [0.075, 0.015], [0.02, 0.05], [0.014, 0.26]], mat(T.PLAIN, [0.34, 0.26, 0.14]), 12);
      q.lathe([[0.16, 0.25], [0.09, 0.44]], mat(T.CLOTH, [0.72, 0.5, 0.26], { e: power > 0 ? 0.5 : 0 }), 16);
    });
    if (power > 0) r.lights.push({ pos: [x, y + 0.42, z], radius: 4.6, color: [1, 0.6, 0.28], power, flicker: 0.12 });
  }

  function rug(r, x0, z0, x1, z1, c = [0.42, 0.16, 0.13]) {
    const s = Math.abs(x1 - x0);
    r.b.box(x0, 0, z0, x1, 0.012, z1, mat(T.RUNNER, c, { s, o: -x0 / s }), '-y');
  }

  function crib(r, x, z, yaw) {
    const m = mat(T.WOOD, [0.5, 0.46, 0.4]);
    r.b.at(x, 0, z, yaw, (q) => {
      q.box(-0.6, 0.3, -0.32, 0.6, 0.36, 0.32, mat(T.CLOTH, [0.55, 0.53, 0.48]));
      for (const s of [-0.32, 0.3]) {
        q.box(-0.6, 0.86, s, 0.6, 0.9, s + 0.025, m);
        for (let i = 0; i <= 12; i += 1) q.box(-0.6 + i * 0.099, 0.22, s, -0.588 + i * 0.099, 0.87, s + 0.02, m);
      }
      for (const s of [-0.62, 0.59]) q.box(s, 0, -0.34, s + 0.035, 1, 0.34, m);
    });
  }

  // ── Hiding places ────────────────────────────────────────────────────────

  const HIDEABLE = {
    wardrobe(r, id, u) {
      const c = shade(r.wood, 1.2);
      const m = mat(T.WOOD, c);
      const w = 1.16;
      const D = 0.66;
      const H = 2.12;
      r.onWall(id, u, (q) => {
        q.box(-w / 2, 0, 0.005, w / 2, H, 0.03, m);
        q.box(-w / 2, 0, 0.03, -w / 2 + 0.04, H, D, m);
        q.box(w / 2 - 0.04, 0, 0.03, w / 2, H, D, m);
        q.box(-w / 2, 0, 0.03, w / 2, 0.09, D, m);
        q.box(-w / 2 - 0.03, H - 0.04, 0, w / 2 + 0.03, H + 0.05, D + 0.05, m);
        // Coats.
        for (const [x, k] of [[-0.42, 0.8], [-0.3, 1], [0.33, 0.9], [0.43, 0.7]]) q.at(x, 0, 0.3, Math.PI / 2, (z) => z.cloth(-0.2, 0.2, 0.55, 1.75, 0, mat(T.CLOTH, shade([0.24, 0.22, 0.2], k)), { waves: 2, depth: 0.03 }));
      });
      const half = w / 2 - 0.045;
      const make = (flip) => r.node((n) => {
        const dir = flip ? -1 : 1;
        const X = (a) => a * dir;
        const bx = (x0, y0, z0, x1, y1, z1) => n.box(Math.min(X(x0), X(x1)), y0, z0, Math.max(X(x0), X(x1)), y1, z1, m);
        bx(0, 0.1, 0, 0.055, H - 0.05, 0.028);
        bx(half - 0.055, 0.1, 0, half, H - 0.05, 0.028);
        for (const y of [0.1, 0.94, H - 0.14]) bx(0.05, y, 0, half - 0.05, y + 0.09, 0.028);
        for (const [y0, y1] of [[0.2, 0.93], [1.04, H - 0.15]]) {
          for (let y = y0; y < y1; y += 0.07) n.at(X(half / 2), y, 0.014, 0, (z) => z.box(-half / 2 + 0.05, -0.015, -0.003, half / 2 - 0.05, 0.015, 0.003, m), -0.95);
        }
      });
      const left = make(false);
      const right = make(true);
      const set = (v) => {
        left.matrix = chain(r.frameMatrix(id, u - half - 0.003, 0, D), rotY(-v * 1.9));
        right.matrix = chain(r.frameMatrix(id, u + half + 0.003, 0, D), rotY(v * 1.9));
      };
      set(0);
      return { set, cam: r.world(id, u + 0.02, 1.5, 0.3), front: r.world(id, u, 0, D + 0.52), step: r.world(id, u, 1.58, D + 0.7), anchor: r.world(id, u, 1.45, D), reach: 'reach' };
    },
    bed(r, id, u) {
      const m = mat(T.WOOD, shade(r.wood, 1.1));
      const w = 1.12;
      const L = 2.02;
      r.onWall(id, u, (q) => {
        q.box(-w / 2, 0, 0.02, w / 2, 1.16, 0.08, m);
        q.box(-w / 2, 0.33, L - 0.05, w / 2, 0.68, L, m);
        for (const x of [-w / 2, w / 2 - 0.06]) q.box(x, 0, L - 0.055, x + 0.06, 0.35, L + 0.005, m);
        q.box(-w / 2, 0.3, 0.05, -w / 2 + 0.035, 0.42, L, m);
        q.box(w / 2 - 0.035, 0.3, 0.05, w / 2, 0.42, L, m);
        q.box(-w / 2 + 0.03, 0.34, 0.08, w / 2 - 0.03, 0.56, L - 0.05, mat(T.PLAIN, [0.42, 0.4, 0.35]));
        for (let z = 0.2; z < L - 0.15; z += 0.24) q.box(-w / 2 + 0.03, 0.315, z, w / 2 - 0.03, 0.341, z + 0.075, m);
        q.box(-w / 2 - 0.015, 0.46, 0.62, w / 2 + 0.015, 0.6, L - 0.06, mat(T.CLOTH, r.rng.pick([[0.3, 0.17, 0.15], [0.2, 0.25, 0.25], [0.36, 0.32, 0.24]])));
        q.at(0, 0.6, 0.34, 0, (z) => z.box(-0.32, -0.05, -0.19, 0.32, 0.06, 0.19, mat(T.CLOTH, [0.68, 0.65, 0.58])), -0.12);
        // The blanket hangs down on one side only.
        q.at(-w / 2 - 0.02, 0, (L + 0.6) / 2, -Math.PI / 2, (z) => z.cloth(-0.7, 0.7, 0.25, 0.58, 0, mat(T.CLOTH, [0.28, 0.2, 0.18]), { waves: 5, depth: 0.012 }));
      });
      return { cam: null, camLocal: [u, 0.17, 1.15], front: r.world(id, u, 0, L + 0.5), step: r.world(id, u, 1.4, L + 0.45), anchor: r.world(id, u, 0.5, L - 0.2), reach: 'peer', low: true, u, L, w };
    },
    curtain(r, id, u) {
      const c = r.rng.pick([[0.34, 0.12, 0.11], [0.16, 0.22, 0.2], [0.3, 0.26, 0.18]]);
      r.onWall(id, u, (q) => {
        q.box(-0.52, 0.7, 0.004, 0.52, 2.2, 0.012, mat(T.PLAIN, [0.2, 0.3, 0.42], { e: 0.32 }));
        const m = mat(T.WOOD, [0.4, 0.37, 0.32]);
        for (const x of [-0.56, -0.02, 0.52]) q.box(x, 0.66, 0.01, x + 0.045, 2.24, 0.04, m);
        for (const y of [0.64, 1.42, 2.2]) q.box(-0.56, y, 0.01, 0.56, y + 0.045, 0.04, m);
        q.box(-1, 2.38, 0.3, 1, 2.41, 0.33, mat(T.PLAIN, [0.45, 0.34, 0.16]));
        q.cloth(-0.92, -0.075, 0.02, 2.38, 0.32, mat(T.CLOTH, c), { waves: 6, depth: 0.045, gather: 0.02 });
        q.cloth(0.085, 0.92, 0.02, 2.38, 0.32, mat(T.CLOTH, c), { waves: 6, depth: 0.045, gather: 0.02 });
      });
      r.lights.push({ pos: r.world(id, u, 1.7, 0.6), radius: 4.4, color: [0.24, 0.36, 0.52], power: 0.62 });
      return { cam: r.world(id, u + 0.005, 1.52, 0.21), front: r.world(id, u, 0, 0.92), step: r.world(id, u, 1.58, 0.95), anchor: r.world(id, u, 1.5, 0.35), reach: 'reach' };
    },
    desk(r, id, u) {
      const m = mat(T.WOOD, shade(r.wood, 1.15));
      r.onWall(id, u, (q) => {
        const w = 1.44;
        const D = 0.74;
        q.box(-w / 2, 0.73, 0.02, w / 2, 0.77, D, m);
        for (const x of [-w / 2 + 0.02, w / 2 - 0.07]) {
          q.box(x, 0, 0.04, x + 0.05, 0.73, 0.2, m);
          q.box(x, 0, D - 0.09, x + 0.05, 0.73, D - 0.04, m);
          q.box(x, 0.62, 0.2, x + 0.05, 0.73, D - 0.09, m);
        }
        q.box(-w / 2 + 0.06, 0.63, D - 0.06, w / 2 - 0.06, 0.73, D - 0.04, m);
        q.box(-0.6, 0.77, 0.12, -0.28, 0.8, 0.34, mat(T.PLAIN, [0.6, 0.57, 0.48]));
        q.box(0.1, 0.77, 0.2, 0.32, 0.86, 0.36, mat(T.CLOTH, [0.22, 0.13, 0.1]));
      });
      const [lx, , lz] = r.world(id, u + 0.52, 0, 0.3);
      if (r.rng.chance(0.6)) lamp(r, lx, 0.77, lz, 0.5);
      const [cx, , cz] = r.world(id, u + 1.05, 0, 0.75);
      chair(r, cx, cz, r.rng.range(0, 6));
      return { cam: r.world(id, u, 0.46, 0.36), front: r.world(id, u, 0, 1.45), step: r.world(id, u, 1.3, 1.25), anchor: r.world(id, u, 0.5, 0.6), reach: 'peer', low: true };
    },
    corner(r, id, u, side) {
      const x = side * (r.w / 2 - 0.42);
      const z = -r.d + 0.42;
      return { cam: [x, 1.56, z], front: [x - side * 0.5, 0, z + 0.5], step: [x - side * 0.45, 1.58, z + 0.45], anchor: [x, 1.35, z], reach: 'stand', exposed: true };
    },
  };

  // ── Whole rooms ──────────────────────────────────────────────────────────

  /** Two or three doors, and nothing to tell you which. */
  function hall({ doors, seed }) {
    const r = space({ w: 4.5, d: 5.4, h: 2.9, seed });
    const place = { left: ['W', along(r, 'W', -3.75)], ahead: ['N', 0], right: ['E', along(r, 'E', -3.75)] };
    const openings = { S: [gap(0)] };
    for (const d of doors) (openings[place[d.side][0]] ??= []).push(gap(place[d.side][1]));
    shell(r, { openings });
    for (const d of doors) door(r, d.side, ...place[d.side], { lit: d.lit, ajar: d.ajar ? 0.1 : 0, nailed: d.nailed });
    door(r, 'back', 'S', 0);
    const free = r.rng.shuffle([['W', along(r, 'W', -1.6)], ['E', along(r, 'E', -1.6)], ['N', -1.55], ['N', 1.55]]);
    for (const [k, [id, u]] of free.entries()) {
      const pick = r.rng.int(0, 4);
      if (k === 0) clock(r, id, u);
      else if (pick === 0 && id !== 'N') shelves(r, id, u, 0.9);
      else if (pick === 1) { const [x, , z] = r.world(id, u, 0, 0.28); table(r.b, x, z, 0.62, 0.4, 0.74, shade(r.wood, 1.1)); if (r.rng.chance(0.7)) lamp(r, x, 0.74, z, r.lights.length < 3 ? 0.55 : 0); picture(r, id, u, 1.72, 0.9); }
      else picture(r, id, u, 1.66, r.rng.range(0.9, 1.5));
    }
    if (!doors.some((d) => d.side === 'ahead')) picture(r, 'N', 0, 1.6, 1.9);
    rug(r, -1.15, -4.2, 1.15, -1.1, r.rng.pick([[0.42, 0.16, 0.13], [0.2, 0.26, 0.28], [0.36, 0.28, 0.15]]));
    r.start = { pos: [0, 1.58, -0.62], yaw: 0, pitch: -0.03 };
    return r.finish();
  }

  /** A room with four places in it that a person might fit. */
  function hideRoom({ room, options, seed }) {
    const r = space({ w: 5.3, d: 5.3, h: 2.75, seed, wall: room === 'nursery' ? NURSERY : undefined });
    shell(r, { openings: { S: [gap(0)] } });
    const entry = door(r, 'entry', 'S', 0);
    const slots = [['W', along(r, 'W', -2.75), -1], ['N', -1.18, -1], ['N', 1.2, 1], ['E', along(r, 'E', -2.45), 1]];
    options.forEach((o, i) => {
      const [id, u, side] = slots[o.slot ?? i];
      const s = HIDEABLE[o.id](r, id, u, side);
      if (s.camLocal) {
        // Under a bed: lie across it, near the edge that faces the way in.
        const lean = id === 'W' ? -0.16 : id === 'E' ? 0.16 : 0;
        s.cam = r.world(id, s.camLocal[0] + (id === 'N' ? 0 : lean), 0.17, id === 'N' ? 1.62 : 1.15);
      }
      const eye = [entry.anchor[0], s.low ? 0.5 : 1.3, entry.anchor[2]];
      s.look = aim(s.cam, eye);
      const out = Math.PI - r.frames[id].yaw;
      const off = ((s.look.yaw - out + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
      const most = { wardrobe: 0.42, curtain: 0.12, desk: 0.6 }[o.id] ?? 9;
      s.look.yaw = out + Math.max(-most, Math.min(most, off));
      s.out = out;
      if (s.low) {
        const a = s.look.yaw;
        const reach = o.id === 'desk' ? 1.15 : 1.2;
        s.search = [s.cam[0] + Math.sin(a) * reach, 0, s.cam[2] - Math.cos(a) * reach];
        s.close = [s.cam[0] + Math.sin(a) * 0.98, 0, s.cam[2] - Math.cos(a) * 0.98];
      } else {
        s.search = s.front;
        const a = Math.atan2(s.front[0] - s.cam[0], -(s.front[2] - s.cam[2]));
        s.close = [s.cam[0] + Math.sin(a) * 0.66, 0, s.cam[2] - Math.cos(a) * 0.66];
      }
      s.kind = o.id;
      if (o.nailed) {
        const [x, , z] = s.front;
        const plank = mat(T.WOOD, [0.5, 0.4, 0.28]);
        const yaw = r.frames[id].yaw;
        r.b.at(s.anchor[0], s.low ? 0.32 : 1.3, s.anchor[2], yaw, (q) => { for (const [y, a] of [[-0.12, 0.1], [0.2, -0.08]]) q.at(0, y, s.low ? 0.32 : 0.12, 0, (k) => k.box(-0.75, -0.07, 0, 0.75, 0.07, 0.03, plank), 0, a); });
        s.nailed = [x, z];
      }
      r.spots[o.id] = s;
    });
    picture(r, 'S', -1.6, 1.66, 1.2);
    if (r.rng.chance(0.6)) clock(r, 'S', 1.7);
    else shelves(r, 'S', 1.75, 0.8);
    if (room === 'nursery') crib(r, 0.35, -3.1, 0.5);
    else rug(r, -0.95, -3.9, 0.95, -1.5, r.rng.pick([[0.34, 0.14, 0.12], [0.18, 0.24, 0.26], [0.32, 0.25, 0.14]]));
    if (r.lights.length < 2) r.lights.push({ pos: [0, 2.5, -2.6], radius: 5, color: [0.2, 0.28, 0.38], power: 0.5 });
    r.start = { pos: [0, 1.58, -0.75], yaw: 0, pitch: -0.08 };
    r.ambient = [0.02, 0.026, 0.034];
    return r.finish();
  }

  /** The long corridor. */
  function corridor({ seed, length = 12, phone = false, marks = false, far = {} }) {
    const r = space({ w: 2.15, d: length, h: 2.62, seed });
    const sideDoors = marks ? [] : [['W', -3], ['E', -4.7], ['W', -6.7], ['E', -8.6]].filter(([, z]) => -z < length - 1);
    const openings = { N: [gap(0)], S: [gap(0)] };
    for (const [id, z] of sideDoors) (openings[id] ??= []).push(gap(along(r, id, z)));
    shell(r, { openings });
    door(r, 'far', 'N', 0, far);
    door(r, 'back', 'S', 0);
    sideDoors.forEach(([id, z], i) => door(r, `side${i}`, id, along(r, id, z), { deep: 1, lit: false }));
    rug(r, -0.55, -length + 0.4, 0.55, -0.4, [0.44, 0.15, 0.12]);
    if (marks) {
      picture(r, 'W', along(r, 'W', -5.2), 1.62, 1.5);
      clock(r, 'E', along(r, 'E', -5.2));
      r.marks.ceiling = [0, r.h - 0.05, -4.6];
      r.marks.floor = [0, 0.05, -4];
    } else {
      for (const [id, z] of [['E', -2], ['W', -5], ['E', -6.7], ['W', -9.6]]) if (-z < length - 0.6) picture(r, id, along(r, id, z), 1.62, r.rng.range(0.8, 1.2));
    }
    if (phone) {
      table(r.b, -0.78, -4.6, 0.42, 0.56, 0.78, shade(r.wood, 1.15));
      r.b.at(-0.78, 0.78, -4.6, Math.PI / 2 - 0.3, (q) => {
        const k = mat(T.PLAIN, [0.045, 0.045, 0.05]);
        q.lathe([[0.1, 0], [0.105, 0.02], [0.065, 0.075], [0.05, 0.085]], k, 18);
        q.lathe([[0.042, 0.086], [0.042, 0.092], [0, 0.093]], mat(T.PLAIN, [0.6, 0.57, 0.5]), 14);
        q.box(-0.11, 0.1, -0.02, 0.11, 0.125, 0.02, k);
        for (const s of [-0.11, 0.11]) q.at(s, 0.085, 0, 0, (z) => z.lathe([[0.03, -0.012], [0.032, 0.015], [0.018, 0.04]], k, 12));
      });
      r.marks.phone = [-0.78, 0.86, -4.6];
      r.lights.push({ pos: [-0.5, 1.9, -4.5], radius: 3.4, color: [1, 0.62, 0.3], power: 0.45, flicker: 0.4 });
    }
    r.start = { pos: [0, 1.58, -0.7], yaw: 0, pitch: -0.02 };
    r.fog = 0.075;
    return r.finish();
  }

  /** A bare room with one instruction in it. */
  function cell({ seed, text = null, bed = false }) {
    const r = space({ w: 3.7, d: 3.5, h: 2.7, seed, wall: text ? mat(T.PLASTER, [0.46, 0.44, 0.38]) : undefined });
    shell(r, { openings: { S: [gap(0)] }, panel: text ? 0 : 0.94 });
    door(r, 'back', 'S', 0, { ajar: 0.35 });
    if (text) r.decal(writing(text, { size: 118, height: 420 }), r.frameMatrix('N', 0, 1.56, 0.012), 2.7, 1.1);
    if (bed) {
      HIDEABLE.bed(r, 'W', along(r, 'W', -2.6));
      picture(r, 'E', 0, 1.6, 1.1);
    } else {
      const c = r.node((m) => {
        const k = mat(T.WOOD, shade(r.wood, 1.3));
        m.box(-0.21, 0.43, -0.2, 0.21, 0.47, 0.21, k);
        for (const sx of [-0.19, 0.16]) { m.box(sx, 0, 0.16, sx + 0.035, 0.43, 0.195, k); m.box(sx, 0, -0.2, sx + 0.035, 0.98, -0.165, k); }
        for (const y of [0.6, 0.75, 0.9]) m.box(-0.17, y, -0.19, 0.17, y + 0.055, -0.172, k);
      }, translate(0, 0, -0.62));
      r.chair = (tilt) => { c.matrix = chain(translate(0, 0, -0.62), rotX(tilt)); };
    }
    r.start = { pos: [0, 1.58, -1.75], yaw: 0, pitch: 0 };
    r.lights.push({ pos: [0, 2.6, -1.8], radius: 4, color: [0.5, 0.56, 0.5], power: 0.28, flicker: 0.5 });
    return r.finish();
  }

  /** Down to the cellar, five landings of three stairs each. */
  function stairs({ seed, words }) {
    const r = space({ w: 1.5, d: 8.4, h: 2.7, seed, wall: mat(T.STONE, [0.34, 0.33, 0.31]), floor: mat(T.STONE, [0.3, 0.29, 0.27]) });
    const { b } = r;
    const rise = 0.19;
    const tread = 0.34;
    const n = words.length * 3;
    const y = (k) => -k * rise;
    const z = (k) => -1.2 - k * tread;
    const bottom = y(n);
    const stone = r.floor;
    b.box(-0.75, -0.3, -1.2, 0.75, 0, 0.1, stone);
    for (let k = 1; k <= n; k += 1) b.box(-0.75, y(k) - 0.4, z(k), 0.75, y(k), z(k - 1), stone);
    b.box(-2, bottom - 0.2, z(n) - 3, 2, bottom, z(n), stone);
    for (const s of [-1, 1]) b.box(s > 0 ? 0.75 : -0.9, bottom - 0.2, z(n), s > 0 ? 0.9 : -0.75, 2.6, 0.1, r.wall);
    b.box(-2.1, bottom, z(n) - 3.1, 2.1, bottom + 2.3, z(n) - 3, r.wall);
    b.box(-2.1, bottom, z(n) - 3, -2, bottom + 2.3, z(n), r.wall);
    b.box(2, bottom, z(n) - 3, 2.1, bottom + 2.3, z(n), r.wall);
    b.box(-2.1, bottom, z(n) - 0.05, -0.75, bottom + 2.3, z(n) + 0.05, r.wall);
    b.box(0.75, bottom, z(n) - 0.05, 2.1, bottom + 2.3, z(n) + 0.05, r.wall);
    b.box(-2.1, bottom + 2.3, z(n) - 3.1, 2.1, bottom + 2.4, z(n), r.wall);
    const slope = Math.atan2(rise, tread);
    b.at(0, 2.35, -1.2, 0, (q) => q.box(-0.8, 0, -7, 0.8, 0.12, 1.4, mat(T.STONE, [0.13, 0.125, 0.115])), -slope);
    // A mirror, turned to face the wall.
    b.at(0, bottom, z(n) - 2.72, 0, (q) => { q.box(-0.45, 0.1, -0.03, 0.45, 1.75, 0.01, mat(T.WOOD, [0.3, 0.23, 0.15])); q.box(-0.03, 0.1, 0.01, 0.03, 1.75, 0.03, mat(T.WOOD, [0.22, 0.16, 0.1])); }, -0.1);
    r.landings = words.map((word, i) => {
      const k = i * 3 + 1.5;
      const wy = y(k) + 1.42;
      const wz = z(k) - 0.62;
      r.decal(writing(word, { size: 130, width: 768, height: 220, ink: 'rgba(226,218,200,0.9)' }), chain(translate(0.742, wy, wz), rotY(-Math.PI / 2)), 1.35, 0.39);
      const pos = [-0.34, y(i * 3) + 1.58, z(i * 3) + 0.25];
      return { pos, look: aim(pos, [0.6, wy - 0.12, wz - 0.1]) };
    });
    r.bottom = { pos: [0, bottom + 1.58, z(n) - 0.7], look: { yaw: 0, pitch: -0.12 } };
    r.above = (i) => ({ pos: [0, y(Math.max(0, i * 3 - 3)), z(Math.max(0, i * 3 - 3)) + 0.35] });
    door(r, 'back', 'S', 0, { ajar: 0.3 });
    r.onWall('S', 0, (q) => { q.box(-0.8, 0, -0.14, -0.46, 2.6, 0, r.wall); q.box(0.46, 0, -0.14, 0.8, 2.6, 0, r.wall); q.box(-0.8, DOOR_H, -0.14, 0.8, 2.6, 0, r.wall); });
    r.bounds = { min: [-2, bottom - 0.5, z(n) - 3], max: [2, 2.6, 0.1] };
    r.start = { pos: [0, 1.58, -0.6], yaw: 0, pitch: -0.32 };
    r.ambient = [0.011, 0.013, 0.015];
    r.fog = 0.11;
    return r.finish();
  }

  /** One corner of an endless corridor. You always come out at the start of it. */
  function fork({ seed }) {
    const r = space({ w: 2, d: 9, h: 2.55, seed });
    const { b } = r;
    const wood = mat(T.WOOD, r.wood);
    const dark = mat(T.WOOD, shade(r.wood, 0.75));
    const run = (x0, x1, zf, yaw) => b.at(x0, 0, zf, yaw, (q) => {
      const L = x1;
      q.box(0, 0.94, -0.1, L, 2.55, 0, r.wall);
      q.box(0, 0, -0.1, L, 0.94, 0.012, wood);
      q.box(0, 0.89, 0, L, 0.955, 0.045, dark);
      q.box(0, 0, 0, L, 0.15, 0.03, dark);
      q.box(0, 2.44, 0, L, 2.55, 0.06, mat(T.PLASTER, [0.36, 0.33, 0.28]));
      for (let u = 0.1; u + 0.5 < L; u += 0.62) { q.box(u, 0.27, 0, u + 0.03, 0.79, 0.026, dark); q.box(u + 0.45, 0.27, 0, u + 0.48, 0.79, 0.026, dark); q.box(u, 0.24, 0, u + 0.48, 0.27, 0.026, dark); q.box(u, 0.79, 0, u + 0.48, 0.82, 0.026, dark); }
    });
    // Stem, from behind you to the junction; then the bar of the T.
    run(-1, 13, 6, Math.PI / 2);
    b.at(1, 0, -7, -Math.PI / 2, (q) => { const m = r.wall; q.box(0, 0.94, -0.1, 13, 2.55, 0, m); q.box(0, 0, -0.1, 13, 0.94, 0.012, wood); q.box(0, 0.89, 0, 13, 0.955, 0.045, dark); q.box(0, 0, 0, 13, 0.15, 0.03, dark); q.box(0, 2.44, 0, 13, 2.55, 0.06, mat(T.PLASTER, [0.36, 0.33, 0.28])); });
    run(-14, 28, -9, 0);
    b.at(14, 0, -7, Math.PI, (q) => { q.box(0, 0.94, -0.1, 13, 2.55, 0, r.wall); q.box(0, 0, -0.1, 13, 0.94, 0.012, wood); q.box(0, 0.89, 0, 13, 0.955, 0.045, dark); });
    b.at(-1, 0, -7, Math.PI, (q) => { q.box(0, 0.94, -0.1, 13, 2.55, 0, r.wall); q.box(0, 0, -0.1, 13, 0.94, 0.012, wood); q.box(0, 0.89, 0, 13, 0.955, 0.045, dark); });
    const roof = mat(T.PLASTER, [0.4, 0.38, 0.34]);
    b.box(-1, -0.1, -7, 1, 0, 6, r.floor);
    b.box(-14, -0.1, -9, 14, 0, -7, r.floor);
    b.box(-1, 2.55, -7, 1, 2.65, 6, roof);
    b.box(-14, 2.55, -9, 14, 2.65, -7, roof);
    b.box(-0.55, 0, -7.45, 0.55, 0.012, 6, mat(T.RUNNER, [0.44, 0.15, 0.12], { s: 1.1, o: 0.5 }), '-y');
    b.box(-14, 0, -8.55, 14, 0.012, -7.45, mat(T.RUNNER, [0.44, 0.15, 0.12], { s: 1.1, turn: true, o: 0.227 }), '-y');
    picture(r, 'N', 0, 1.62, 1.4);
    r.bounds = { min: [-14, 0, -9], max: [14, 2.55, 6] };
    r.start = { pos: [0, 1.52, 0], yaw: 0, pitch: -0.03 };
    r.fog = 0.16;
    r.ambient = [0.013, 0.015, 0.018];
    return r.finish();
  }

  /** The front door. */
  function foyer({ seed }) {
    const r = space({ w: 5, d: 6.4, h: 3.3, seed });
    shell(r, { openings: { N: [gap(-0.5)], S: [gap(-1.2)] } });
    const front = door(r, 'front', 'N', -0.5, { backdrop: false, color: [0.16, 0.2, 0.17] });
    door(r, 'back', 'S', -1.2);
    // Dawn, waiting around the edges.
    r.onWall('N', -0.5, (q) => {
      const glow = mat(T.PLAIN, [0.85, 0.74, 0.62], { e: 1.5 });
      q.box(-0.46, 2.24, 0.003, 0.46, 2.56, 0.01, glow);
      for (const x of [-0.5, -0.26, -0.02, 0.22, 0.46]) q.box(x, 2.2, 0.01, x + 0.03, 2.6, 0.03, mat(T.WOOD, r.wood));
      q.box(-0.5, 2.19, 0.01, 0.5, 2.24, 0.04, mat(T.WOOD, r.wood));
      q.box(-0.46, 0.002, -0.1, 0.46, 0.022, -0.05, glow);
    });
    r.dawnLight = { pos: r.world('N', -0.5, 2.2, 0.5), radius: 5.5, color: [0.85, 0.7, 0.55], power: 0.55 };
    r.lights.push(r.dawnLight);
    r.dawn = r.node((m) => {
      m.box(-1.6, -0.2, -3.1, 1.6, 3.2, -3, mat(T.PLAIN, [1, 0.93, 0.84], { e: 2.6 }));
      m.box(-1.6, -0.1, -3, 1.6, 0, -0.14, mat(T.STONE, [0.7, 0.66, 0.6], { e: 0.4 }));
    }, r.frameMatrix('N', -0.5), { hidden: true, noShadow: true });
    r.beyond = r.node((m) => {
      const v = mat(r.wall.t, shade(r.wall.c, 0.9));
      const k = mat(T.WOOD, r.wood);
      for (const s of [-1, 1]) { m.box(s > 0 ? 1 : -1.1, 0.94, -8, s > 0 ? 1.1 : -1, 2.6, -0.14, v); m.box(s > 0 ? 0.98 : -1.1, 0, -8, s > 0 ? 1.1 : -0.98, 0.94, -0.14, k); }
      m.box(-1.1, 2.6, -8, 1.1, 2.7, -0.14, mat(T.PLASTER, [0.4, 0.38, 0.34]));
      m.box(-1.1, -0.1, -8, 1.1, 0, -0.1, r.floor);
      m.box(-1.1, 0, -8.1, 1.1, 2.7, -8, v);
      m.box(-0.55, 0, -7.6, 0.55, 0.012, -0.2, mat(T.RUNNER, [0.44, 0.15, 0.12], { s: 1.1, o: 0.5 }), '-y');
    }, r.frameMatrix('N', -0.5), { hidden: true });
    // Stairs up the right-hand wall, and the cupboard beneath them.
    const wood = mat(T.WOOD, shade(r.wood, 1.1));
    for (let k = 0; k < 13; k += 1) {
      const z = -5.2 + k * 0.3;
      r.b.box(1.5, 0, z, 2.5, (k + 1) * 0.2, z + 0.3, wood);
      r.b.box(1.46, (k + 1) * 0.2, z + 0.02, 1.5, (k + 1) * 0.2 + 0.82, z + 0.05, wood);
    }
    r.b.at(1.48, 1.02, -5.18, 0, (q) => q.box(-0.03, 0, 0, 0.03, 0.06, 4.7, wood), -Math.atan2(0.2, 0.3));
    picture(r, 'W', along(r, 'W', -2.4), 1.7, 1.6);
    clock(r, 'W', along(r, 'W', -4.3));
    rug(r, -1.6, -5.6, 0.6, -1.2, [0.34, 0.14, 0.12]);
    r.slats = r.node((m) => {
      const k = mat(T.WOOD, shade(r.wood, 0.8));
      m.box(-0.75, -0.7, 0, -0.42, 0.7, 0.02, k);
      m.box(0.42, -0.7, 0, 0.75, 0.7, 0.02, k);
      for (let y = -0.62; y < 0.64; y += 0.078) m.at(0, y, 0, 0, (q) => q.box(-0.45, -0.016, -0.003, 0.45, 0.016, 0.003, k), 0.95);
    }, translate(0, -20, 0));
    r.start = { pos: [-0.5, 1.58, -1], yaw: 0, pitch: -0.02 };
    r.front = front;
    r.landing = { pos: [1.98, 0.8, -4.15], yaw: -0.67 };
    return r.finish();
  }

  return { hall, hideRoom, corridor, cell, stairs, fork, foyer, writing };
}
