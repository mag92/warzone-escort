// textures.js — deterministic procedural fallback textures (sRGB, seamless RepeatWrapping). OWNER: artistLOL.
import * as THREE from 'three';

function mulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildNoiseGrid(period, rand) {
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return g;
}

function samplePeriodic(grid, period, x, y) {
  const xi = ((Math.floor(x) % period) + period) % period;
  const yi = ((Math.floor(y) % period) + period) % period;
  const x1 = (xi + 1) % period;
  const y1 = (yi + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = grid[yi * period + xi];
  const b = grid[yi * period + x1];
  const c = grid[y1 * period + xi];
  const d = grid[y1 * period + x1];
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

const CANVAS_CACHE = new Map();

function makeHeadlessTexture(kind, rand) {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  let base = [128, 124, 118];
  if (kind === 'metal') base = [92, 96, 102];
  else if (kind === 'ground' || kind === 'asphalt') base = [92, 91, 88];
  else if (kind === 'hazard') base = [208, 142, 34];
  else if (kind === 'rust') base = [116, 68, 44];
  else if (kind === 'brick') base = [132, 92, 72];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (rand() - 0.5) * 22;
      if (kind === 'hazard' && ((x + y) & 7) < 4) {
        data[i] = clampByte(36 + n);
        data[i + 1] = clampByte(34 + n);
        data[i + 2] = clampByte(36 + n);
      } else {
        data[i] = clampByte(base[0] + n);
        data[i + 1] = clampByte(base[1] + n);
        data[i + 2] = clampByte(base[2] + n);
      }
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintNoisePixels(ctx, size, rand, fn) {
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const g8 = buildNoiseGrid(8, rand);
  const g16 = buildNoiseGrid(16, rand);
  const g32 = buildNoiseGrid(32, rand);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = samplePeriodic(g8, 8, u * 8, v * 8);
      const n2 = samplePeriodic(g16, 16, u * 16, v * 16);
      const n3 = samplePeriodic(g32, 32, u * 32, v * 32);
      const fbm = n1 * 0.52 + n2 * 0.31 + n3 * 0.17;
      const grain = rand() - 0.5;
      const idx = (y * size + x) * 4;
      fn(d, idx, u, v, fbm, n2, grain, x, y);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawCracks(ctx, size, rand, count, alpha) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let ang = rand() * Math.PI * 2;
    const steps = 7 + ((rand() * 11) | 0);
    const pts = [[x, y]];
    for (let s = 0; s < steps; s++) {
      ang += (rand() - 0.5) * 1.05;
      x += Math.cos(ang) * (6 + rand() * 11);
      y += Math.sin(ang) * (6 + rand() * 11);
      pts.push([x, y]);
    }
    ctx.strokeStyle = `rgba(168, 166, 162, ${alpha * 0.42})`;
    ctx.lineWidth = 1.2 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + 1, pts[0][1] + 1);
    for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0] + 1, pts[s][1] + 1);
    ctx.stroke();

    ctx.strokeStyle = `rgba(28, 29, 33, ${alpha})`;
    ctx.lineWidth = 1.0 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0], pts[s][1]);
    ctx.stroke();
  }
  ctx.restore();
}

function renderCanvas(kind, seed) {
  const isGround = kind === 'ground' || kind === 'asphalt';
  const size = isGround ? 512 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32((hashString(kind) ^ Math.imul((Number(seed) || 1) | 0, 2654435761)) >>> 0);

  if (isGround) {
    // Weathered urban asphalt with mineral aggregate + irregular dark repair patches + tar-sealed cracks
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const g8 = buildNoiseGrid(8, rand);
    const g16 = buildNoiseGrid(16, rand);
    const g64 = buildNoiseGrid(64, rand);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const patchNoise = samplePeriodic(g8, 8, u * 8, v * 8);
        const macro = samplePeriodic(g16, 16, u * 16, v * 16);
        const meso = samplePeriodic(g64, 64, u * 64, v * 64);
        const chip = rand();

        let stone = 0;
        if (chip > 0.88) stone = 21;
        else if (chip > 0.74) stone = 9;
        else if (chip < 0.13) stone = -16;
        else if (chip < 0.28) stone = -7;

        // Irregular cold-patch asphalt repair zones
        const repairPatch = patchNoise > 0.68 ? -16 : 0;
        const base = 94 + (macro - 0.5) * 18 + (meso - 0.5) * 20 + stone + repairPatch;
        const idx = (y * size + x) * 4;
        d[idx] = clampByte(base * 0.99);
        d[idx + 1] = clampByte(base * 0.99);
        d[idx + 2] = clampByte(base * 1.02);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle depot slab expansion joint & embedded steel rail groove
    ctx.fillStyle = 'rgba(34, 36, 40, 0.30)';
    ctx.fillRect(0, Math.round(size * 0.5), size, 2);
    ctx.fillStyle = 'rgba(156, 158, 162, 0.15)';
    ctx.fillRect(0, Math.round(size * 0.5) + 2, size, 1);

    const railX = Math.round(size * 0.68);
    ctx.fillStyle = 'rgba(30, 33, 38, 0.44)';
    ctx.fillRect(railX - 2, 0, 4, size);
    ctx.fillStyle = 'rgba(176, 184, 194, 0.26)';
    ctx.fillRect(railX + 2, 0, 2, size);

    drawCracks(ctx, size, rand, 15, 0.44);
  } else if (kind === 'brick' || kind === 'factory_brick' || kind === 'broken_brick') {
    // Staggered industrial running-bond masonry courses
    paintNoisePixels(ctx, size, rand, (d, i, u, v, fbm, detail, grain) => {
      const rows = 12;
      const cols = 6;
      const ry = v * rows;
      const row = Math.floor(ry);
      const fy = ry - row;
      const rx = u * cols + (row & 1 ? 0.5 : 0);
      const col = Math.floor(rx);
      const fx = rx - col;

      const mortar = fy < 0.11 || fx < 0.06;
      if (mortar) {
        const m = 104 + fbm * 24 + grain * 10;
        d[i] = clampByte(m);
        d[i + 1] = clampByte(m * 0.97);
        d[i + 2] = clampByte(m * 0.92);
      } else {
        const brickHash = ((row * 37 + col * 101) & 15) / 15;
        const soot = Math.max(0, detail - 0.58) * 38;
        const r = 132 + (brickHash - 0.5) * 28 + fbm * 22 + grain * 9 - soot;
        const g = 88 + (brickHash - 0.5) * 18 + fbm * 16 + grain * 7 - soot * 0.85;
        const b = 68 + (brickHash - 0.5) * 14 + fbm * 14 + grain * 6 - soot * 0.75;
        d[i] = clampByte(r);
        d[i + 1] = clampByte(g);
        d[i + 2] = clampByte(b);
      }
    });
    drawCracks(ctx, size, rand, 6, 0.34);
  } else if (kind === 'metal' || kind === 'rust') {
    const rustHeavy = kind === 'rust';
    paintNoisePixels(ctx, size, rand, (d, i, u, v, fbm, detail, grain) => {
      const brush = Math.sin((u * 64 + detail * 2.5) * Math.PI * 2) * 3.5;
      const rustMask = rustHeavy
        ? Math.min(1, 0.48 + fbm * 0.72)
        : Math.max(0, (fbm - 0.56) * 2.8);
      const steel = 86 + fbm * 32 + brush + grain * 7;
      const rR = 132 + detail * 34 + grain * 10;
      const rG = 72 + detail * 20 + grain * 6;
      const rB = 44 + detail * 14 + grain * 5;
      d[i] = clampByte(steel * (1 - rustMask) + rR * rustMask);
      d[i + 1] = clampByte((steel + 3) * (1 - rustMask) + rG * rustMask);
      d[i + 2] = clampByte((steel + 8) * (1 - rustMask) + rB * rustMask);
    });
    ctx.strokeStyle = 'rgba(24, 26, 30, 0.52)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size * 0.5);
    ctx.stroke();

    for (let x = 14; x < size; x += 28) {
      for (const y of [8, size * 0.5 - 7, size * 0.5 + 8, size - 8]) {
        ctx.fillStyle = 'rgba(28,30,34,0.62)';
        ctx.fillRect(x, y, 3, 3);
        ctx.fillStyle = 'rgba(178,186,196,0.32)';
        ctx.fillRect(x, y - 1, 2, 1);
      }
    }
  } else if (kind === 'hazard') {
    ctx.fillStyle = '#e59a24';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#222023';
    const stripe = 32;
    for (let i = -size; i < size * 2; i += stripe * 2) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + stripe, 0);
      ctx.lineTo(i - size + stripe, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 360; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 2 + rand() * 12;
      const h = 1 + rand() * 5;
      ctx.fillStyle = rand() > 0.35 ? 'rgba(42,36,32,0.20)' : 'rgba(245,215,160,0.14)';
      ctx.fillRect(x, y, w, h);
    }
  } else {
    // 'concrete' and 'wall' — poured architectural concrete with spalled pockets & damp base grime
    const isWall = kind === 'wall';
    paintNoisePixels(ctx, size, rand, (d, i, u, v, fbm, detail, grain) => {
      const dampBottom = isWall ? Math.max(0, (v - 0.72) / 0.28) * 32 : Math.max(0, (v - 0.82) / 0.18) * 22;
      const stain = Math.max(0, detail - 0.60) * 32;
      const base = 132 + fbm * 34 + grain * 10 - dampBottom - stain * 0.55;
      d[i] = clampByte(base * 1.01);
      d[i + 1] = clampByte(base * 0.99);
      d[i + 2] = clampByte(base * 0.95 - stain * 0.10);
    });
    for (const yFrac of [0.25, 0.5, 0.75]) {
      const y = Math.round(size * yFrac);
      ctx.fillStyle = 'rgba(44, 43, 42, 0.36)';
      ctx.fillRect(0, y, size, 2);
      ctx.fillStyle = 'rgba(198, 196, 192, 0.22)';
      ctx.fillRect(0, y + 2, size, 1);
      for (let tx = 24; tx < size; tx += 64) {
        ctx.fillStyle = 'rgba(38, 37, 36, 0.48)';
        ctx.fillRect(tx, y + 8, 4, 4);
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = rand() * size;
      const h = 40 + rand() * 140;
      const y = rand() * (size - 20);
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, 'rgba(38,37,36,0.20)');
      grad.addColorStop(1, 'rgba(38,37,36,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, 2 + rand() * 5, h);
    }
    drawCracks(ctx, size, rand, 9, 0.32);
  }

  return canvas;
}

export async function preload() {
  return true;
}

export function makeTexture(kind = 'concrete', seed = 1) {
  const normKind = String(kind || 'concrete').toLowerCase();
  if (typeof document === 'undefined') {
    const rand = mulberry32((hashString(normKind) ^ ((Number(seed) || 1) | 0)) >>> 0);
    return makeHeadlessTexture(normKind, rand);
  }

  const key = `${normKind}:${Number(seed) || 1}`;
  let canvas = CANVAS_CACHE.get(key);
  if (!canvas) {
    if (CANVAS_CACHE.size >= 32) {
      const oldest = CANVAS_CACHE.keys().next().value;
      CANVAS_CACHE.delete(oldest);
    }
    canvas = renderCanvas(normKind, seed);
    CANVAS_CACHE.set(key, canvas);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapNearestFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
