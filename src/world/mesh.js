import { chain, identity, rotX, rotY, rotZ, transformPoint, translate } from './math.js';
import { TILE } from './textures.js';

/** Floats per vertex: position 3, normal 3, uv 2, colour 3, emission 1, layer 1. */
export const STRIDE = 13;

/** Accumulates textured boxes and surfaces into one interleaved mesh. */
export class Builder {
  constructor() {
    this.data = [];
    this.index = [];
    this.count = 0;
    this.m = identity();
  }

  /** Runs fn with a local transform applied to everything it adds. */
  at(x, y, z, yaw, fn, pitch = 0, roll = 0) {
    const saved = this.m;
    this.m = chain(saved, translate(x, y, z), rotY(yaw), rotX(pitch), rotZ(roll));
    fn(this);
    this.m = saved;
    return this;
  }

  vertex(p, n, u, v, mat) {
    const q = transformPoint(this.m, p);
    const m = this.m;
    this.data.push(
      q[0], q[1], q[2],
      m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
      m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
      m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
      u, v, mat.c[0], mat.c[1], mat.c[2], mat.e ?? 0, mat.t,
    );
    this.count += 1;
    return this.count - 1;
  }

  /** Corners counter-clockwise when seen from the side the normal points to. */
  quad(a, b, c, d, n, uvs, mat) {
    const i = [a, b, c, d].map((p, k) => this.vertex(p, n, uvs[k][0], uvs[k][1], mat));
    this.index.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    return this;
  }

  /** Axis-aligned box; `skip` omits faces, e.g. '-y' for the underside. */
  box(x0, y0, z0, x1, y1, z1, mat, skip = '') {
    const s = mat.s ?? TILE[mat.t] ?? 1;
    const o = mat.o ?? 0;
    const uv = (list) => list.map(([u, v]) => (mat.turn ? [v / s + o, u / s + o] : [u / s + o, v / s + o]));
    if (!skip.includes('+z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uv([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), mat);
    if (!skip.includes('-z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], uv([[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]]), mat);
    if (!skip.includes('+x')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], uv([[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]]), mat);
    if (!skip.includes('-x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], uv([[z0, y0], [z1, y0], [z1, y1], [z0, y1]]), mat);
    if (!skip.includes('+y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], uv([[x0, z1], [x1, z1], [x1, z0], [x0, z0]]), mat);
    if (!skip.includes('-y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], uv([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]), mat);
    return this;
  }

  /** Vertical turned shape from [radius, height] pairs. */
  lathe(profile, mat, sides = 14) {
    const s = TILE[mat.t] ?? 1;
    for (let k = 0; k < profile.length - 1; k += 1) {
      const [r0, y0] = profile[k];
      const [r1, y1] = profile[k + 1];
      const len = Math.hypot(r1 - r0, y1 - y0) || 1;
      const ny = (r0 - r1) / len;
      const nr = (y1 - y0) / len;
      for (let i = 0; i < sides; i += 1) {
        const a = (i / sides) * Math.PI * 2;
        const b = ((i + 1) / sides) * Math.PI * 2;
        const v = [[a, r0, y0], [b, r0, y0], [b, r1, y1], [a, r1, y1]].map(([t, r, y]) => {
          const cx = Math.cos(t);
          const sz = -Math.sin(t);
          return this.vertex([cx * r, y, sz * r], [cx * nr, ny, sz * nr], (t * 0.3) / s, y / s, mat);
        });
        this.index.push(v[0], v[1], v[2], v[0], v[2], v[3]);
      }
    }
    return this;
  }

  /** A hanging cloth, wavy in plan. */
  cloth(x0, x1, y0, y1, z, mat, { waves = 6, depth = 0.05, gather = 0 } = {}) {
    const s = TILE[mat.t] ?? 1;
    const cols = waves * 8;
    const rows = 6;
    const point = (i, j) => {
      const u = i / cols;
      const v = j / rows;
      const phase = u * waves * Math.PI * 2;
      return { p: [x0 + (x1 - x0) * u + Math.sin(phase * 0.5) * gather * (1 - v), y0 + (y1 - y0) * v, z + Math.sin(phase + Math.sin(v * 3) * 0.6) * depth], slope: Math.cos(phase) * depth * waves * 6.28 / Math.abs(x1 - x0) };
    };
    const base = this.count;
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= cols; i += 1) {
        const { p, slope } = point(i, j);
        const l = Math.hypot(slope, 1);
        this.vertex(p, [-slope / l, 0, 1 / l], (p[0] * 1.5) / s, p[1] / s, mat);
      }
    }
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const a = base + j * (cols + 1) + i;
        this.index.push(a, a + 1, a + cols + 2, a, a + cols + 2, a + cols + 1);
      }
    }
    return this;
  }

  build() {
    return { data: new Float32Array(this.data), index: new Uint32Array(this.index) };
  }
}
