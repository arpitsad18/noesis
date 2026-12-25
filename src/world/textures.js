/** Procedural surfaces, painted once on 2D canvases and uploaded as a texture array. */

import { createRng } from '../engine/rng.js';

export const T = Object.freeze({ PLAIN: 0, DAMASK: 1, STRIPE: 2, SPRIG: 3, PLASTER: 4, BOARDS: 5, WOOD: 6, TILES: 7, RUNNER: 8, CLOTH: 9, STONE: 10, NURSERY: 11 });
export const TILE = Object.freeze([1, 0.62, 0.7, 0.5, 2.2, 1.7, 1.3, 0.9, 1.2, 0.5, 1.8, 0.8]);
const SIZE = 512;

function noiseField(rng, cells) {
  const g = Array.from({ length: cells * cells }, () => rng.next());
  return (x, y) => {
    const fx = (x * cells) % cells;
    const fy = (y * cells) % cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => g[(j % cells) * cells + (i % cells)];
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  };
}

/** Multiplies the canvas by tiling fractal noise so nothing reads as clean. */
function age(ctx, rng, amount, base = 1) {
  const img = ctx.getImageData(0, 0, SIZE, SIZE);
  const octaves = [4, 9, 23, 61, 128].map((c) => noiseField(rng, c));
  const gains = [0.34, 0.26, 0.18, 0.12, 0.1];
  const d = img.data;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      let n = 0;
      for (let k = 0; k < octaves.length; k += 1) n += octaves[k](x / SIZE, y / SIZE) * gains[k];
      const f = base + (n - 0.5) * 2 * amount;
      const i = (y * SIZE + x) * 4;
      d[i] *= f;
      d[i + 1] *= f;
      d[i + 2] *= f;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function motif(ctx, x, y, r, paint) {
  // Drawn with wraparound so the paper tiles.
  for (const dx of [-SIZE, 0, SIZE]) {
    for (const dy of [-SIZE, 0, SIZE]) {
      ctx.save();
      ctx.translate(x + dx, y + dy);
      ctx.scale(r, r);
      paint(ctx);
      ctx.restore();
    }
  }
}

function damask(ctx) {
  ctx.beginPath();
  for (const s of [1, -1]) {
    ctx.moveTo(0, -1);
    ctx.bezierCurveTo(s * 0.75, -0.72, s * 0.5, -0.2, s * 0.16, -0.12);
    ctx.bezierCurveTo(s * 0.9, -0.2, s * 0.92, 0.42, s * 0.3, 0.4);
    ctx.bezierCurveTo(s * 0.62, 0.66, s * 0.2, 0.9, 0, 1);
    ctx.lineTo(0, -1);
  }
  ctx.fill();
}

function sprig(ctx) {
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.quadraticCurveTo(0.25, 0.2, 0, -0.5);
  ctx.stroke();
  for (const [x, y, a] of [[0.36, 0.25, 0.6], [-0.3, 0.05, -0.7], [0.3, -0.25, 0.8]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.28, 0.12, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(Math.cos(i * 1.257) * 0.2, -0.66 + Math.sin(i * 1.257) * 0.2, 0.15, 0, 7);
    ctx.fill();
  }
}

const PAINT = {
  [T.PLAIN](ctx, rng) {
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, SIZE, SIZE);
    age(ctx, rng, 0.16);
  },
  [T.DAMASK](ctx, rng) {
    ctx.fillStyle = '#a7a7a7';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#7b7b7b';
    motif(ctx, 128, 160, 112, damask);
    motif(ctx, 384, 416, 112, damask);
    ctx.fillStyle = '#c4c4c4';
    motif(ctx, 128, 160, 44, damask);
    motif(ctx, 384, 416, 44, damask);
    motif(ctx, 384, 130, 30, damask);
    motif(ctx, 128, 386, 30, damask);
    age(ctx, rng, 0.3);
  },
  [T.STRIPE](ctx, rng) {
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = '#7d7d7d';
      ctx.fillRect(i * 128 + 20, 0, 54, SIZE);
      ctx.fillStyle = '#d0d0d0';
      ctx.fillRect(i * 128 + 88, 0, 5, SIZE);
      ctx.fillRect(i * 128 + 100, 0, 5, SIZE);
    }
    age(ctx, rng, 0.32);
  },
  [T.SPRIG](ctx, rng) {
    ctx.fillStyle = '#b9b9b9';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#747474';
    ctx.strokeStyle = '#747474';
    for (const [x, y] of [[80, 90], [336, 90], [208, 218], [464, 218], [80, 346], [336, 346], [208, 474], [464, 474]]) motif(ctx, x, y, 50, sprig);
    age(ctx, rng, 0.3);
  },
  [T.NURSERY](ctx, rng) {
    // Rows of paper dolls holding hands. One in every sheet has no face.
    ctx.fillStyle = '#bdbdbd';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let row = 0; row < 3; row += 1) {
      for (let i = 0; i < 6; i += 1) {
        const x = (i + 0.5 * (row % 2)) * (SIZE / 6) + 42;
        const y = row * (SIZE / 3) + 92;
        ctx.fillStyle = '#6f6f6f';
        ctx.strokeStyle = '#6f6f6f';
        motif(ctx, x, y, 38, (c) => {
          c.beginPath(); c.arc(0, -0.95, 0.34, 0, 7); c.fill();
          c.beginPath(); c.moveTo(-0.16, -0.62); c.lineTo(0.16, -0.62); c.lineTo(0.62, 0.7); c.lineTo(-0.62, 0.7); c.fill();
          c.lineWidth = 0.16;
          c.beginPath(); c.moveTo(-1.12, -0.12); c.lineTo(0, -0.42); c.lineTo(1.12, -0.12); c.stroke();
          c.beginPath(); c.moveTo(-0.25, 0.7); c.lineTo(-0.25, 1.2); c.moveTo(0.25, 0.7); c.lineTo(0.25, 1.2); c.stroke();
        });
        if (row !== 1 || i !== 3) {
          ctx.fillStyle = '#c9c9c9';
          motif(ctx, x, y, 38, (c) => {
            c.beginPath(); c.arc(-0.12, -1, 0.055, 0, 7); c.arc(0.12, -1, 0.055, 0, 7); c.fill();
          });
        }
      }
    }
    age(ctx, rng, 0.28);
  },
  [T.PLASTER](ctx, rng) {
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, SIZE, SIZE);
    age(ctx, rng, 0.34);
    ctx.strokeStyle = 'rgba(40,40,40,0.5)';
    for (let c = 0; c < 5; c += 1) {
      let x = rng.range(60, 450);
      let y = rng.range(60, 200);
      ctx.lineWidth = rng.range(0.6, 1.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 14; k += 1) {
        x += rng.range(-22, 22);
        y += rng.range(4, 20);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  },
  [T.BOARDS](ctx, rng) {
    const n = 8;
    const w = SIZE / n;
    for (let i = 0; i < n; i += 1) {
      const tone = 120 + rng.range(-22, 22);
      ctx.fillStyle = `rgb(${tone},${tone * 0.98},${tone * 0.95})`;
      ctx.fillRect(i * w, 0, w, SIZE);
      for (let k = 0; k < 26; k += 1) {
        ctx.strokeStyle = `rgba(${rng.chance(0.5) ? 30 : 190},${rng.chance(0.5) ? 30 : 180},90,${rng.range(0.04, 0.16)})`;
        ctx.lineWidth = rng.range(0.5, 2);
        const x = i * w + rng.range(3, w - 3);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + rng.range(-7, 7), 170, x + rng.range(-7, 7), 340, x, SIZE);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(i * w, 0, 3, SIZE);
      const cut = rng.range(40, 470);
      ctx.fillRect(i * w, cut, w, 2.5);
      ctx.beginPath();
      ctx.arc(i * w + 12, cut + 10, 1.8, 0, 7);
      ctx.arc(i * w + w - 10, cut + 10, 1.8, 0, 7);
      ctx.fill();
    }
    age(ctx, rng, 0.3);
  },
  [T.WOOD](ctx, rng) {
    ctx.fillStyle = '#8e8a86';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 170; k += 1) {
      const x = rng.range(0, SIZE);
      ctx.strokeStyle = `rgba(${rng.chance(0.6) ? 20 : 210},${rng.chance(0.6) ? 18 : 200},${rng.chance(0.6) ? 16 : 185},${rng.range(0.04, 0.2)})`;
      ctx.lineWidth = rng.range(0.6, 3);
      const b = Math.sin(x * 0.018) * 18;
      for (const dx of [-SIZE, 0, SIZE]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, 0);
        ctx.bezierCurveTo(x + dx + b, 170, x + dx - b, 340, x + dx, SIZE);
        ctx.stroke();
      }
    }
    age(ctx, rng, 0.2);
  },
  [T.TILES](ctx, rng) {
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const v = ((x + y) % 2 ? 186 : 78) + rng.range(-12, 12);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      }
    }
    age(ctx, rng, 0.24);
  },
  [T.RUNNER](ctx, rng) {
    ctx.fillStyle = '#8c8c8c';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#4c4c4c';
    for (const x of [18, 474]) ctx.fillRect(x, 0, 20, SIZE);
    ctx.fillStyle = '#c0c0c0';
    for (const x of [44, 462]) ctx.fillRect(x, 0, 6, SIZE);
    for (const y of [0, 256]) {
      ctx.fillStyle = '#555';
      motif(ctx, 256, y + 128, 104, (c) => { c.beginPath(); c.moveTo(0, -1); c.lineTo(1, 0); c.lineTo(0, 1); c.lineTo(-1, 0); c.fill(); });
      ctx.fillStyle = '#b5b5b5';
      motif(ctx, 256, y + 128, 66, (c) => { c.beginPath(); c.moveTo(0, -1); c.lineTo(1, 0); c.lineTo(0, 1); c.lineTo(-1, 0); c.fill(); });
      ctx.fillStyle = '#3e3e3e';
      motif(ctx, 256, y + 128, 26, (c) => { c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); });
    }
    for (let i = 0; i < 9000; i += 1) {
      ctx.fillStyle = `rgba(${rng.chance(0.5) ? 0 : 255},0,0,0.06)`;
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(rng.range(0, SIZE), rng.range(0, SIZE), 2, 3);
    }
    age(ctx, rng, 0.3);
  },
  [T.CLOTH](ctx, rng) {
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < SIZE; i += 4) {
      ctx.fillStyle = `rgba(0,0,0,${rng.range(0.03, 0.14)})`;
      ctx.fillRect(i, 0, 2, SIZE);
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0.02, 0.1)})`;
      ctx.fillRect(0, i, SIZE, 2);
    }
    age(ctx, rng, 0.2);
  },
  [T.STONE](ctx, rng) {
    ctx.fillStyle = '#1f1f1f';
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let y = 0; y < 8; y += 1) {
      for (let x = -1; x < 4; x += 1) {
        const v = 112 + rng.range(-24, 24);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x * 128 + (y % 2) * 64 + 3, y * 64 + 3, 122, 58);
      }
    }
    age(ctx, rng, 0.4);
  },
};

export function createTextureArray(gl) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  const layers = Object.keys(PAINT).length;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, SIZE, SIZE, layers);
  for (let i = 0; i < layers; i += 1) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    PAINT[i](ctx, createRng(911 + i * 37));
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  return tex;
}

/** A transparent picture for writing on walls, framed portraits, the file on a door. */
export function createDecal(gl, width, height, paint) {
  if (!gl) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  paint(ctx, width, height);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
