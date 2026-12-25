/**
 * The likeness: a body described as a signed distance field and skinned with
 * surface nets. Pure arithmetic, so that it can run in a worker while you read.
 * It has no face until it has earned yours.
 */

const PALE = [0.46, 0.435, 0.395];
const PLASTER = 4;

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

function capsule(p, a, b, ra, rb) {
  const px = p[0] - a[0];
  const py = p[1] - a[1];
  const pz = p[2] - a[2];
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}
function ellipsoid(p, c, r) {
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  const z = p[2] - c[2];
  const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  const k1 = Math.hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
  return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
}

/** Joint positions in metres. It faces +z. */
export const POSES = {
  stand: {
    chest: [0, 1.36, 0], belly: [0, 1.13, 0.005], pelvis: [0, 0.96, -0.005], neck: [0, 1.56, 0.01],
    arms: [[[-0.168, 1.445, 0], [-0.245, 1.15, -0.03], [-0.235, 0.84, 0.03]], [[0.168, 1.445, 0], [0.245, 1.15, -0.03], [0.235, 0.84, 0.03]]],
    hands: [[-0.225, 0.6, 0.07], [0.225, 0.6, 0.07]],
    legs: [[[-0.09, 0.93, 0], [-0.1, 0.5, 0.015], [-0.105, 0.08, -0.03], [-0.125, 0.035, 0.13]], [[0.09, 0.93, 0], [0.1, 0.5, 0.015], [0.105, 0.08, -0.03], [0.125, 0.035, 0.13]]],
  },
  stepL: {
    chest: [0, 1.35, 0.03], belly: [0, 1.12, 0.01], pelvis: [0, 0.95, -0.01], neck: [0, 1.55, 0.06],
    arms: [[[-0.168, 1.435, 0.02], [-0.24, 1.15, -0.12], [-0.22, 0.86, -0.1]], [[0.168, 1.435, 0.02], [0.24, 1.15, 0.05], [0.22, 0.86, 0.18]]],
    hands: [[-0.21, 0.63, -0.04], [0.2, 0.64, 0.3]],
    legs: [[[-0.09, 0.92, 0], [-0.1, 0.53, 0.2], [-0.1, 0.1, 0.24], [-0.115, 0.045, 0.39]], [[0.09, 0.92, 0], [0.1, 0.5, -0.12], [0.1, 0.13, -0.4], [0.11, 0.035, -0.27]]],
  },
  stepR: {
    chest: [0, 1.35, 0.03], belly: [0, 1.12, 0.01], pelvis: [0, 0.95, -0.01], neck: [0, 1.55, 0.06],
    arms: [[[-0.168, 1.435, 0.02], [-0.24, 1.15, 0.05], [-0.22, 0.86, 0.18]], [[0.168, 1.435, 0.02], [0.24, 1.15, -0.12], [0.22, 0.86, -0.1]]],
    hands: [[-0.2, 0.64, 0.3], [0.21, 0.63, -0.04]],
    legs: [[[-0.09, 0.92, 0], [-0.1, 0.5, -0.12], [-0.1, 0.13, -0.4], [-0.11, 0.035, -0.27]], [[0.09, 0.92, 0], [0.1, 0.53, 0.2], [0.1, 0.1, 0.24], [0.115, 0.045, 0.39]]],
  },
  reach: {
    chest: [0, 1.34, 0.05], belly: [0, 1.12, 0.01], pelvis: [0, 0.95, -0.02], neck: [0, 1.53, 0.1],
    arms: [[[-0.168, 1.425, 0.04], [-0.24, 1.14, 0], [-0.23, 0.84, 0.05]], [[0.168, 1.425, 0.04], [0.25, 1.3, 0.3], [0.2, 1.38, 0.58]]],
    hands: [[-0.22, 0.6, 0.09], [0.16, 1.46, 0.8]],
    legs: [[[-0.09, 0.92, 0], [-0.1, 0.5, 0.05], [-0.105, 0.08, 0.05], [-0.12, 0.035, 0.21]], [[0.09, 0.92, 0], [0.1, 0.5, -0.05], [0.105, 0.09, -0.16], [0.12, 0.035, -0.02]]],
  },
  peer: {
    prone: true,
    // On hands and knees, with the head let down to look under things.
    chest: [0.02, 0.44, 0.08], belly: [0, 0.5, -0.16], pelvis: [0, 0.52, -0.38], neck: [0, 0.43, 0.27],
    arms: [[[-0.17, 0.43, 0.14], [-0.36, 0.26, 0.2], [-0.3, 0.05, 0.4]], [[0.2, 0.43, 0.14], [0.4, 0.27, 0.16], [0.38, 0.05, 0.38]]],
    hands: [[-0.24, 0.02, 0.61], [0.36, 0.02, 0.6]],
    legs: [[[-0.09, 0.49, -0.4], [-0.15, 0.07, -0.44], [-0.16, 0.06, -0.86], [-0.17, 0.04, -1.0]], [[0.09, 0.49, -0.4], [0.15, 0.07, -0.44], [0.16, 0.06, -0.86], [0.17, 0.04, -1.0]]],
  },
  wave: {
    chest: [0, 1.36, 0], belly: [0, 1.13, 0.005], pelvis: [0, 0.96, -0.005], neck: [0, 1.56, 0.01],
    arms: [[[-0.168, 1.445, 0], [-0.245, 1.15, -0.03], [-0.235, 0.84, 0.03]], [[0.168, 1.445, 0], [0.42, 1.3, 0.05], [0.44, 1.6, 0.1]]],
    hands: [[-0.225, 0.6, 0.07], [0.45, 1.84, 0.12]],
    legs: [[[-0.09, 0.93, 0], [-0.1, 0.5, 0.015], [-0.105, 0.08, -0.03], [-0.125, 0.035, 0.13]], [[0.09, 0.93, 0], [0.1, 0.5, 0.015], [0.105, 0.08, -0.03], [0.125, 0.035, 0.13]]],
  },
};

function bodyField(pose) {
  const fingers = [];
  pose.hands.forEach((tip, i) => {
    const wrist = pose.arms[i][2];
    const d = [tip[0] - wrist[0], tip[1] - wrist[1], tip[2] - wrist[2]];
    const palm = wrist.map((v, k) => v + d[k] * 0.36);
    // Spread the fingers across the axis most square to the hand.
    const side = Math.abs(d[2]) > Math.abs(d[1]) || Math.abs(d[1]) < 0.12 ? [1, 0, 0] : [0, 0, 1];
    for (let f = 0; f < 4; f += 1) {
      const s = (f - 1.5) * 0.02;
      const reach = 1 - Math.abs(f - 1.4) * 0.09;
      fingers.push([palm.map((v, k) => v + side[k] * s), wrist.map((v, k) => v + d[k] * reach + side[k] * s * 1.7)]);
    }
    fingers.push([palm.map((v, k) => v + side[k] * 0.02), palm.map((v, k) => v + d[k] * 0.26 + side[k] * 0.065)]);
  });
  const palms = pose.arms.map((arm, i) => arm[2].map((v, k) => v + (pose.hands[i][k] - v) * 0.36));
  const [rc, rb, rp] = pose.prone
    ? [[0.15, 0.1, 0.18], [0.112, 0.088, 0.17], [0.125, 0.1, 0.12]]
    : [[0.15, 0.17, 0.098], [0.112, 0.17, 0.082], [0.13, 0.12, 0.095]];
  return (p) => {
    let d = ellipsoid(p, pose.chest, rc);
    d = smin(d, ellipsoid(p, pose.belly, rb), 0.13);
    d = smin(d, ellipsoid(p, pose.pelvis, rp), 0.12);
    d = smin(d, capsule(p, pose.chest, pose.neck, 0.06, 0.047), 0.09);
    for (let i = 0; i < 2; i += 1) {
      const [s, e, w] = pose.arms[i];
      let arm = capsule(p, s, e, 0.047, 0.034);
      arm = smin(arm, capsule(p, e, w, 0.036, 0.025), 0.03);
      if (Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]) < 0.4) {
        arm = smin(arm, capsule(p, w, palms[i], 0.022, 0.03), 0.03);
        for (let f = 0; f < 5; f += 1) arm = smin(arm, capsule(p, fingers[i * 5 + f][0], fingers[i * 5 + f][1], 0.0115, 0.0085), 0.014);
      }
      d = smin(d, arm, 0.1);
      const [h, k, a, t] = pose.legs[i];
      let leg = capsule(p, h, k, 0.082, 0.053);
      leg = smin(leg, capsule(p, k, a, 0.052, 0.034), 0.04);
      leg = smin(leg, capsule(p, a, t, 0.036, 0.026), 0.03);
      d = smin(d, leg, 0.05);
    }
    return d;
  };
}

/** Head space: origin at the base of the neck, facing +z. `f` 0 is smooth, 1 is somebody. */
function headField(f) {
  return (p) => {
    let d = ellipsoid(p, [0, 0.215, 0.012], [0.081, 0.118, 0.1]);
    d = smin(d, ellipsoid(p, [0, 0.142, 0.036], [0.054, 0.058, 0.062]), 0.06);
    d = smin(d, capsule(p, [0, -0.01, -0.012], [0, 0.12, -0.006], 0.049, 0.044), 0.035);
    // Even the blank one has the beginnings of eyes.
    const eye = 0.35 + 0.65 * f;
    for (const s of [-1, 1]) {
      d = smax(d, -(ellipsoid(p, [s * 0.034, 0.218, 0.113], [0.021, 0.014, 0.024 * eye])), 0.026);
      if (f > 0.4) d = smin(d, ellipsoid(p, [s * 0.034, 0.217, 0.09], [0.0135, 0.0105, 0.0115]), 0.004);
      if (f > 0) d = smin(d, capsule(p, [s * 0.082, 0.225, -0.002], [s * 0.084, 0.188, 0.006], 0.012 * f, 0.008 * f), 0.012);
    }
    if (f > 0) {
      d = smin(d, capsule(p, [0, 0.222, 0.106], [0, 0.178, 0.12], 0.007 * f, 0.0125 * f), 0.02);
      d = smin(d, capsule(p, [-0.03, 0.241, 0.1], [0.03, 0.241, 0.1], 0.008 * f, 0.008 * f), 0.025);
      d = smin(d, ellipsoid(p, [0, 0.146, 0.092], [0.024, 0.011 * f + 0.001, 0.012]), 0.016);
      d = smax(d, -capsule(p, [-0.024, 0.1465, 0.107], [0.024, 0.1465, 0.107], 0.0026 * f, 0.0026 * f), 0.006);
    }
    return d;
  };
}

/** Naive surface nets over a sparse grid. */
function skin(field, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const values = new Float32Array(nx * ny * nz).fill(1);
  const at = (x, y, z) => x + nx * (y + ny * z);
  const B = 4;
  const reach = cell * B * 0.9 + 0.02;
  const p = [0, 0, 0];
  for (let bz = 0; bz < nz; bz += B) {
    for (let by = 0; by < ny; by += B) {
      for (let bx = 0; bx < nx; bx += B) {
        p[0] = min[0] + (bx + B / 2) * cell;
        p[1] = min[1] + (by + B / 2) * cell;
        p[2] = min[2] + (bz + B / 2) * cell;
        const mid = field(p);
        const near = Math.abs(mid) < reach + cell;
        for (let z = bz; z < Math.min(bz + B, nz); z += 1) {
          for (let y = by; y < Math.min(by + B, ny); y += 1) {
            for (let x = bx; x < Math.min(bx + B, nx); x += 1) {
              if (near) {
                p[0] = min[0] + x * cell;
                p[1] = min[1] + y * cell;
                p[2] = min[2] + z * cell;
                values[at(x, y, z)] = field(p);
              } else values[at(x, y, z)] = mid;
            }
          }
        }
      }
    }
  }

  const ids = new Int32Array(nx * ny * nz).fill(-1);
  const data = [];
  const index = [];
  let count = 0;
  const e = cell * 0.6;
  for (let z = 0; z < nz - 1; z += 1) {
    for (let y = 0; y < ny - 1; y += 1) {
      for (let x = 0; x < nx - 1; x += 1) {
        let mask = 0;
        const c = [];
        for (let k = 0; k < 8; k += 1) {
          const v = values[at(x + (k & 1), y + ((k >> 1) & 1), z + ((k >> 2) & 1))];
          c.push(v);
          if (v < 0) mask |= 1 << k;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (let a = 0; a < 8; a += 1) {
          for (const bit of [1, 2, 4]) {
            const b = a | bit;
            if (b === a || c[a] < 0 === c[b] < 0) continue;
            const t = c[a] / (c[a] - c[b]);
            sx += (a & 1) + (bit === 1 ? t : 0);
            sy += ((a >> 1) & 1) + (bit === 2 ? t : 0);
            sz += ((a >> 2) & 1) + (bit === 4 ? t : 0);
            n += 1;
          }
        }
        const q = [min[0] + (x + sx / n) * cell, min[1] + (y + sy / n) * cell, min[2] + (z + sz / n) * cell];
        const a0 = field([q[0] + e, q[1] - e, q[2] - e]);
        const a1 = field([q[0] - e, q[1] - e, q[2] + e]);
        const a2 = field([q[0] - e, q[1] + e, q[2] - e]);
        const a3 = field([q[0] + e, q[1] + e, q[2] + e]);
        const g = [a0 - a1 - a2 + a3, -a0 - a1 + a2 + a3, -a0 + a1 - a2 + a3];
        const l = Math.hypot(...g) || 1;
        data.push(q[0], q[1], q[2], g[0] / l, g[1] / l, g[2] / l, q[0] * 1.4 + q[2] * 0.7, q[1] * 1.4, PALE[0], PALE[1], PALE[2], 0, PLASTER);
        ids[at(x, y, z)] = count;
        count += 1;
      }
    }
  }
  for (let z = 1; z < nz - 1; z += 1) {
    for (let y = 1; y < ny - 1; y += 1) {
      for (let x = 1; x < nx - 1; x += 1) {
        const v = values[at(x, y, z)];
        const quads = [
          [values[at(x + 1, y, z)], [x, y - 1, z - 1], [x, y, z - 1], [x, y, z], [x, y - 1, z]],
          [values[at(x, y + 1, z)], [x - 1, y, z - 1], [x - 1, y, z], [x, y, z], [x, y, z - 1]],
          [values[at(x, y, z + 1)], [x - 1, y - 1, z], [x, y - 1, z], [x, y, z], [x - 1, y, z]],
        ];
        for (const [w, ...cells] of quads) {
          if (v < 0 === w < 0) continue;
          const i = cells.map((k) => ids[at(...k)]);
          if (i.some((k) => k < 0)) continue;
          if (v < 0) index.push(i[0], i[1], i[2], i[0], i[2], i[3]);
          else index.push(i[0], i[2], i[1], i[0], i[3], i[2]);
        }
      }
    }
  }
  return { data: new Float32Array(data), index: new Uint32Array(index) };
}

export const PART_KEYS = Object.freeze([...Object.keys(POSES).map((k) => `body:${k}`), 'head:0', 'head:0.5', 'head:1']);

export function sculpt(key) {
  const [part, which] = key.split(':');
  if (part === 'head') return skin(headField(Number(which)), [-0.12, -0.12, -0.12], [0.12, 0.36, 0.16], 0.0062);
  const low = which === 'peer';
  const min = low ? [-0.55, -0.02, -1.12] : [-0.36, -0.02, -0.52];
  const max = low ? [0.55, 0.72, 0.74] : which === 'wave' ? [0.56, 1.95, 0.3] : [0.36, 1.66, which === 'reach' ? 0.92 : 0.5];
  return skin(bodyField(POSES[which]), min, max, 0.0145);
}
