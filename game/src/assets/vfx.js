// vfx.js — current-gen soft billboard & ballistic ribbon VFX + continuous fire/smoke emitter. OWNER: artistLOL.
import * as THREE from 'three';

const DURATIONS = {
  flash: 0.105,
  tracer: 0.18,
  impact: 0.46,
  explosion: 0.96,
  smoke: 1.65,
  sparks: 0.50
};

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

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function buildNoiseGrid(period, rand) {
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return g;
}

function sampleGrid(grid, period, x, y) {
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

function sampleFBM(g4, g8, g16, x, y) {
  return (
    sampleGrid(g4, 4, x * 4, y * 4) * 0.52 +
    sampleGrid(g8, 8, x * 8, y * 8) * 0.31 +
    sampleGrid(g16, 16, x * 16, y * 16) * 0.17
  );
}

// Fire flipbook-like colour ramp: white-hot -> gold -> fiery orange -> deep crimson -> dark ember
function sampleFireRamp(u, outColor) {
  const t = clamp01(u);
  if (t < 0.16) {
    const k = t / 0.16;
    return outColor.setRGB(1.0, 0.99 - k * 0.12, 0.88 - k * 0.48);
  }
  if (t < 0.42) {
    const k = (t - 0.16) / 0.26;
    return outColor.setRGB(1.0, 0.87 - k * 0.42, 0.40 - k * 0.30);
  }
  if (t < 0.72) {
    const k = (t - 0.42) / 0.30;
    return outColor.setRGB(1.0 - k * 0.26, 0.45 - k * 0.31, 0.10 - k * 0.07);
  }
  const k = (t - 0.72) / 0.28;
  return outColor.setRGB(0.74 - k * 0.52, 0.14 - k * 0.11, 0.03 * (1 - k));
}

// ---------------------------------------------------------------- Procedural Soft VFX Textures
let TEX_LIB = null;

function createRGBAImageTexture(w, h, pixelFn) {
  const data = new Uint8Array(w * h * 4);
  const rgba = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      pixelFn(u, v, rgba);
      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(rgba[0] * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(rgba[1] * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(rgba[2] * 255)));
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(rgba[3] * 255)));
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(w, h);
        img.data.set(data);
        ctx.putImageData(img, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    } catch (e) { /* fall through to DataTexture */ }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function getVFXTextures() {
  if (TEX_LIB) return TEX_LIB;
  const isHeadless = typeof document === 'undefined';
  const sz = isHeadless ? 32 : 128;
  const rand = mulberry32(90210);
  const g4 = buildNoiseGrid(4, rand);
  const g8 = buildNoiseGrid(8, rand);
  const g16 = buildNoiseGrid(16, rand);

  // 1. Turbulent billowing smoke puff with organic edge breakup & internal self-shadowing
  const smokePuff = createRGBAImageTexture(sz, sz, (u, v, out) => {
    const dx = (u - 0.5) * 2;
    const dy = (v - 0.5) * 2;
    const r = Math.hypot(dx, dy);
    if (r >= 0.96) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const warpX = sampleFBM(g4, g8, g16, u * 1.4 + 0.3, v * 1.4 + 0.7) - 0.5;
    const warpY = sampleFBM(g4, g8, g16, u * 1.4 + 2.1, v * 1.4 + 1.3) - 0.5;
    const fbm = sampleFBM(g4, g8, g16, u * 1.8 + warpX * 0.32, v * 1.8 + warpY * 0.32);
    const edgeRadius = 0.62 + (fbm - 0.5) * 0.42;
    const radial = 1 - smoothstep(edgeRadius * 0.25, Math.min(0.95, edgeRadius + 0.24), r);
    const borderGuard = 1 - smoothstep(0.76, 0.96, r);
    const alpha = clamp01(radial * borderGuard * (0.68 + fbm * 0.52));
    // Subtle top-left dusk light gradient across the puff + turbulent creases
    const lightBias = clamp01(0.55 - dy * 0.24 - dx * 0.14 + (fbm - 0.5) * 0.44);
    const shade = 0.58 + lightBias * 0.42;
    out[0] = shade * 1.02;
    out[1] = shade * 0.99;
    out[2] = shade * 0.97;
    out[3] = alpha;
  });

  // 2. Granular concrete/earth dust puff
  const dustPuff = createRGBAImageTexture(sz, sz, (u, v, out) => {
    const dx = (u - 0.5) * 2;
    const dy = (v - 0.5) * 2;
    const r = Math.hypot(dx, dy);
    if (r >= 0.96) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const fbm = sampleFBM(g4, g8, g16, u * 2.6 + 1.1, v * 2.6 + 0.4);
    const fine = sampleGrid(g16, 16, u * 22, v * 22);
    const falloff = Math.pow(1 - smoothstep(0.08, 0.92, r), 1.45);
    const alpha = clamp01(falloff * (0.55 + fbm * 0.60 + fine * 0.18));
    const lum = 0.74 + fbm * 0.24;
    out[0] = lum * 1.03;
    out[1] = lum * 0.99;
    out[2] = lum * 0.94;
    out[3] = alpha;
  });

  // 3. Turbulent licking fire / fireball sprite (neutral-warm intensity so vertex/material color drives fire ramp cleanly)
  const firePlume = createRGBAImageTexture(sz, sz, (u, v, out) => {
    const dx = (u - 0.5) * 2;
    const dy = (v - 0.5) * 2;
    const r = Math.hypot(dx * 1.08, dy * 0.96);
    if (r >= 0.95) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const turb = sampleFBM(g4, g8, g16, u * 2.2 + 0.5, v * 2.8 + 1.9);
    const core = Math.pow(Math.max(0, 1 - r / 0.88), 1.65);
    const wisps = clamp01((core + (turb - 0.46) * 0.55) * (1 - smoothstep(0.68, 0.95, r)));
    const hot = clamp01(core * 1.35 + (turb - 0.5) * 0.28);
    out[0] = clamp01(0.75 + hot * 0.45) * wisps;
    out[1] = clamp01(0.45 + hot * 0.65) * wisps;
    out[2] = clamp01(0.12 + hot * 0.78) * wisps;
    out[3] = wisps;
  });

  // 4. Directional muzzle flame jet (u: 0 at muzzle -> 1 at flame tip; v: 0..1 across width)
  const muzzleFlame = createRGBAImageTexture(sz, Math.max(16, sz >> 1), (u, v, out) => {
    const across = Math.abs(v - 0.5) * 2;
    // Envelope widens quickly near u=0.18 then tapers to a sharp Mach spear at u=0.96
    const widthEnv = u < 0.22
      ? smoothstep(0.0, 0.22, u) * 0.88 + 0.12
      : Math.pow(Math.max(0, 1 - (u - 0.22) / 0.76), 1.35);
    if (across >= widthEnv || u >= 0.98 || u <= 0.01) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const turb = sampleFBM(g4, g8, g16, u * 3.0 + 0.2, v * 2.4 + 0.8);
    const radial = Math.pow(1 - across / Math.max(0.04, widthEnv), 1.5);
    const axial = (1 - smoothstep(0.62, 0.98, u)) * smoothstep(0.01, 0.09, u);
    const intensity = clamp01(radial * axial * (0.76 + turb * 0.42));
    const coreHot = clamp01((1 - u * 0.85) * radial * 1.25);
    out[0] = clamp01(0.95 + coreHot * 0.1) * intensity;
    out[1] = clamp01(0.55 + coreHot * 0.45) * intensity;
    out[2] = clamp01(0.16 + coreHot * 0.72) * intensity;
    out[3] = intensity;
  });

  // 5. Soft radial core glow (for muzzle flash halo, spark glints)
  const coreGlow = createRGBAImageTexture(Math.max(16, sz >> 1), Math.max(16, sz >> 1), (u, v, out) => {
    const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
    if (r >= 0.98) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const glow = Math.pow(1 - r / 0.98, 2.4);
    const core = Math.pow(Math.max(0, 1 - r / 0.42), 2.0);
    out[0] = clamp01(glow * 1.0 + core * 0.3);
    out[1] = clamp01(glow * 0.76 + core * 0.35);
    out[2] = clamp01(glow * 0.40 + core * 0.60);
    out[3] = glow;
  });

  // 6. Elongated spark / tracer streak (u: 0..1 across width, v: 0 tail -> 1 white-hot head)
  const sparkStreak = createRGBAImageTexture(Math.max(16, sz >> 2), sz, (u, v, out) => {
    const across = Math.abs(u - 0.5) * 2;
    const taper = 0.25 + 0.75 * Math.pow(v, 0.65);
    if (across >= taper || v <= 0.02 || v >= 0.99) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const radial = Math.pow(1 - across / taper, 1.8);
    const headTip = v > 0.88 ? Math.cos(((v - 0.88) / 0.11) * Math.PI * 0.5) : Math.pow(v / 0.88, 1.35);
    const alpha = clamp01(radial * headTip);
    const heat = Math.pow(v, 1.8) * radial;
    out[0] = clamp01(0.96 + heat * 0.1) * alpha;
    out[1] = clamp01(0.48 + heat * 0.52) * alpha;
    out[2] = clamp01(0.10 + heat * 0.86) * alpha;
    out[3] = alpha;
  });

  // 7. Soft blast shockwave ring
  const shockRing = createRGBAImageTexture(sz, sz, (u, v, out) => {
    const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
    if (r >= 0.97 || r <= 0.22) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    const rim = Math.exp(-Math.pow((r - 0.78) / 0.095, 2)) * (1 - smoothstep(0.89, 0.97, r));
    const innerFill = smoothstep(0.24, 0.74, r) * (1 - smoothstep(0.74, 0.84, r)) * 0.22;
    const a = clamp01(rim + innerFill);
    out[0] = a;
    out[1] = a * 0.82;
    out[2] = a * 0.52;
    out[3] = a;
  });

  TEX_LIB = { smokePuff, dustPuff, firePlume, muzzleFlame, coreGlow, sparkStreak, shockRing };
  return TEX_LIB;
}

export async function preload() {
  try {
    getVFXTextures();
  } catch (e) { /* never block boot */ }
  return true;
}

// ---------------------------------------------------------------- Shared Unit Geometries
let SHARED_GEO = null;

function getSharedGeo() {
  if (SHARED_GEO) return SHARED_GEO;

  // 3-plane star along +Z (planes at 0, 60, 120 deg around Z, u=0 at z=0 muzzle -> u=1 at z=1 tip)
  const buildMuzzleStar = () => {
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
    const pos = new Float32Array(angles.length * 4 * 3);
    const uvs = new Float32Array(angles.length * 4 * 2);
    const idx = [];
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const cx = Math.cos(a) * 0.5;
      const cy = Math.sin(a) * 0.5;
      const base = i * 4;
      // v0: z=0,-r  v1: z=1,-r  v2: z=1,+r  v3: z=0,+r
      pos.set([-cx, -cy, 0, -cx, -cy, 1, cx, cy, 1, cx, cy, 0], base * 3);
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], base * 2);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };

  // 2-plane crossed ribbon along Z (-0.5 tail -> +0.5 head; sparkStreak v=0 tail -> v=1 head)
  const buildCrossedTracer = () => {
    const angles = [0, Math.PI * 0.5];
    const pos = new Float32Array(8 * 3);
    const uvs = new Float32Array(8 * 2);
    const idx = [];
    for (let i = 0; i < 2; i++) {
      const a = angles[i];
      const cx = Math.cos(a) * 0.5;
      const cy = Math.sin(a) * 0.5;
      const b = i * 4;
      pos.set([-cx, -cy, -0.5, cx, cy, -0.5, cx, cy, 0.5, -cx, -cy, 0.5], b * 3);
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], b * 2);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };

  const shockPlane = new THREE.PlaneGeometry(2, 2);
  shockPlane.rotateX(-Math.PI * 0.5);

  SHARED_GEO = {
    muzzleStar: buildMuzzleStar(),
    crossedTracer: buildCrossedTracer(),
    shockPlane
  };
  return SHARED_GEO;
}

// ---------------------------------------------------------------- Single-Draw Ballistic Spark Streaks
function createSparkSystem(count, tex, tintHex = 0xffc66d) {
  // Each spark = 2 crossed velocity-aligned quads (8 verts, 4 tris) -> 1 draw call for all sparks!
  const vertCount = count * 8;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(count * 12);

  for (let i = 0; i < count; i++) {
    const vBase = i * 8;
    const iBase = i * 12;
    for (let p = 0; p < 2; p++) {
      const vb = vBase + p * 4;
      const ib = iBase + p * 6;
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], vb * 2);
      indices.set([vb, vb + 1, vb + 2, vb, vb + 2, vb + 3], ib);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 8);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: tintHex,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const vz = new Float32Array(count);
  const lenArr = new Float32Array(count);
  const widArr = new Float32Array(count);

  function seedSparks(seedVal, opts = {}) {
    const rand = mulberry32(seedVal);
    const speedMin = opts.speedMin || 2.4;
    const speedMax = opts.speedMax || 6.2;
    const upMin = opts.upMin || 1.6;
    const upMax = opts.upMax || 4.8;
    const biasX = opts.biasX || 0;
    const biasY = opts.biasY || 0;
    const biasZ = opts.biasZ || 0;
    const baseLen = opts.length || 0.34;
    const baseWid = opts.width || 0.042;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.55;
      const spd = speedMin + rand() * (speedMax - speedMin);
      vx[i] = Math.cos(ang) * spd + biasX * (1.2 + rand() * 1.6);
      vy[i] = upMin + rand() * (upMax - upMin) + biasY * (1.0 + rand());
      vz[i] = Math.sin(ang) * spd + biasZ * (1.2 + rand() * 1.6);
      lenArr[i] = baseLen * (0.72 + rand() * 0.65);
      widArr[i] = baseWid * (0.8 + rand() * 0.45);
    }
  }

  function updateSparks(age, u, gravity = 9.8, drag = 2.6) {
    const expDrag = Math.exp(-drag * age);
    const distFactor = (1 - expDrag) / drag;
    const lifeScale = Math.max(0.15, 1 - u * 0.55);

    for (let i = 0; i < count; i++) {
      const hx = vx[i] * distFactor;
      const hy = vy[i] * distFactor - 0.5 * gravity * age * age;
      const hz = vz[i] * distFactor;

      // Instantaneous velocity vector for tangent streak alignment
      let dx = vx[i] * expDrag;
      let dy = vy[i] * expDrag - gravity * age;
      let dz = vz[i] * expDrag;
      const vLen = Math.hypot(dx, dy, dz) || 1;
      dx /= vLen;
      dy /= vLen;
      dz /= vLen;

      const sLen = lenArr[i] * lifeScale * Math.min(1.35, 0.45 + vLen * 0.14);
      const tx = hx - dx * sLen;
      const ty = hy - dy * sLen;
      const tz = hz - dz * sLen;

      // Two perpendicular side vectors s1, s2 around tangent d
      let ux = 0;
      let uy = 1;
      let uz = 0;
      if (Math.abs(dy) > 0.9) { ux = 1; uy = 0; }
      let s1x = dy * uz - dz * uy;
      let s1y = dz * ux - dx * uz;
      let s1z = dx * uy - dy * ux;
      const s1L = Math.hypot(s1x, s1y, s1z) || 1;
      const hw = widArr[i] * (1 - u * 0.35);
      s1x = (s1x / s1L) * hw;
      s1y = (s1y / s1L) * hw;
      s1z = (s1z / s1L) * hw;

      const s2x = (dy * s1z - dz * s1y);
      const s2y = (dz * s1x - dx * s1z);
      const s2z = (dx * s1y - dy * s1x);

      const b0 = i * 24;
      // Plane 1 (tail -> head)
      positions[b0] = tx - s1x; positions[b0 + 1] = ty - s1y; positions[b0 + 2] = tz - s1z;
      positions[b0 + 3] = tx + s1x; positions[b0 + 4] = ty + s1y; positions[b0 + 5] = tz + s1z;
      positions[b0 + 6] = hx + s1x; positions[b0 + 7] = hy + s1y; positions[b0 + 8] = hz + s1z;
      positions[b0 + 9] = hx - s1x; positions[b0 + 10] = hy - s1y; positions[b0 + 11] = hz - s1z;
      // Plane 2 (crossed 90 deg)
      positions[b0 + 12] = tx - s2x; positions[b0 + 13] = ty - s2y; positions[b0 + 14] = tz - s2z;
      positions[b0 + 15] = tx + s2x; positions[b0 + 16] = ty + s2y; positions[b0 + 17] = tz + s2z;
      positions[b0 + 18] = hx + s2x; positions[b0 + 19] = hy + s2y; positions[b0 + 20] = hz + s2z;
      positions[b0 + 21] = hx - s2x; positions[b0 + 22] = hy - s2y; positions[b0 + 23] = hz - s2z;
    }
    posAttr.needsUpdate = true;
  }

  return { mesh, mat, seedSparks, updateSparks };
}

function makeSprite(tex, colorHex, blending, opacity = 1) {
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
    depthTest: true,
    blending,
    fog: blending === THREE.NormalBlending
  });
  return new THREE.Sprite(mat);
}

let globalSeedCounter = 1;

export function makeEffect(kind = 'impact') {
  const normKind = DURATIONS[kind] ? kind : 'impact';
  const duration = DURATIONS[normKind];
  const root = new THREE.Group();
  root.name = `vfx_${normKind}`;
  root.visible = false;

  const T = getVFXTextures();
  const G = getSharedGeo();
  const fromPos = new THREE.Vector3();
  const toPos = new THREE.Vector3();
  const dirVec = new THREE.Vector3();
  let effectSeed = (globalSeedCounter++ * 2654435761) >>> 0;

  // ---------------------------------------------------------------- 1. MUZZLE FLASH (3-plane star + warm core glow)
  if (normKind === 'flash') {
    const starMat = new THREE.MeshBasicMaterial({
      map: T.muzzleFlame,
      color: 0xffd896,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
    const star = new THREE.Mesh(G.muzzleStar, starMat);
    const core = makeSprite(T.coreGlow, 0xffca7a, THREE.AdditiveBlending, 0.95);
    core.position.set(0, 0, 0.06);
    root.add(star, core);

    let roll = 0;
    return {
      root,
      reset(from, to) {
        if (from) fromPos.copy(from);
        else fromPos.set(0, 0, 0);
        root.position.copy(fromPos);
        root.rotation.set(0, 0, 0);
        if (to) {
          toPos.copy(to);
          root.lookAt(toPos);
        }
        roll = (roll + 1.13) % (Math.PI * 2);
        star.rotation.set(0, 0, roll);
        star.scale.set(0.36, 0.36, 0.62);
        core.scale.set(0.46, 0.46, 1);
        core.material.rotation = roll;
        starMat.opacity = 1;
        core.material.opacity = 0.95;
        root.visible = true;
      },
      update(ageSeconds = 0) {
        if (ageSeconds < 0 || ageSeconds >= duration) {
          root.visible = false;
          return false;
        }
        const u = ageSeconds / duration;
        const grow = u < 0.35 ? (0.85 + u * 1.45) : (1.36 - (u - 0.35) * 0.95);
        star.scale.set(0.38 * grow, 0.38 * grow, 0.68 * grow);
        core.scale.setScalar(0.50 * (1.15 - u * 0.55));
        const fade = u < 0.32 ? 1.0 : Math.pow(1 - (u - 0.32) / 0.68, 1.5);
        starMat.opacity = fade;
        core.material.opacity = fade * 0.92;
        return true;
      }
    };
  }

  // ---------------------------------------------------------------- 2. TRACER (soft plasma streak)
  if (normKind === 'tracer') {
    const mat = new THREE.MeshBasicMaterial({
      map: T.sparkStreak,
      color: 0xffd280,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
    const beam = new THREE.Mesh(G.crossedTracer, mat);
    root.add(beam);
    let fullDist = 1;

    return {
      root,
      reset(from, to) {
        if (from) fromPos.copy(from);
        else fromPos.set(0, 0, 0);
        if (to) toPos.copy(to);
        else toPos.copy(fromPos).add(new THREE.Vector3(0, 0, -8));

        fullDist = Math.max(0.3, fromPos.distanceTo(toPos));
        const segLen = Math.min(fullDist * 0.85, Math.max(3.2, fullDist * 0.52));
        root.position.copy(fromPos).lerp(toPos, 0.34);
        root.lookAt(toPos);
        beam.scale.set(0.15, 0.15, segLen);
        mat.opacity = 0.95;
        root.visible = true;
      },
      update(ageSeconds = 0) {
        if (ageSeconds < 0 || ageSeconds >= duration) {
          root.visible = false;
          return false;
        }
        const u = ageSeconds / duration;
        const travel = Math.min(0.88, 0.30 + u * 0.66);
        root.position.copy(fromPos).lerp(toPos, travel);
        const segLen = Math.min(fullDist * 0.88, Math.max(2.0, fullDist * (0.52 - u * 0.24)));
        const width = Math.max(0.06, 0.16 * (1 - u * 0.52));
        beam.scale.set(width, width, segLen);
        mat.opacity = (1 - smoothstep(0.42, 1.0, u)) * 0.95;
        return true;
      }
    };
  }

  // ---------------------------------------------------------------- 3. SMOKE (soft rising turbulent puffs + wind drift)
  if (normKind === 'smoke') {
    const puffs = [
      makeSprite(T.smokePuff, 0x766e6b, THREE.NormalBlending, 0),
      makeSprite(T.smokePuff, 0x625c5b, THREE.NormalBlending, 0),
      makeSprite(T.smokePuff, 0x8a7e78, THREE.NormalBlending, 0)
    ];
    for (let i = 0; i < puffs.length; i++) root.add(puffs[i]);
    let rotBase = 0;

    return {
      root,
      reset(from) {
        if (from) fromPos.copy(from);
        else fromPos.set(0, 0, 0);
        root.position.copy(fromPos);
        rotBase = (rotBase + 1.37) % (Math.PI * 2);
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i];
          const ang = rotBase + i * 2.1;
          p.position.set(Math.cos(ang) * 0.14, 0.08 + i * 0.14, Math.sin(ang) * 0.14);
          p.scale.setScalar(0.52 + i * 0.1);
          p.material.rotation = rotBase + i * 1.7;
          p.material.opacity = 0;
        }
        root.visible = true;
      },
      update(ageSeconds = 0) {
        if (ageSeconds < 0 || ageSeconds >= duration) {
          root.visible = false;
          return false;
        }
        const u = ageSeconds / duration;
        const fadeIn = smoothstep(0, 0.14, u);
        const fadeOut = Math.pow(1 - u, 1.45);
        const alpha = fadeIn * fadeOut * 0.54;

        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i];
          const ang = rotBase + i * 2.1;
          const drift = ageSeconds * (0.38 + i * 0.08);
          p.position.set(
            Math.cos(ang) * (0.14 + u * 0.30) + drift,
            0.10 + i * 0.16 + ageSeconds * (1.05 + i * 0.22),
            Math.sin(ang) * (0.14 + u * 0.30) + drift * 0.42
          );
          p.scale.setScalar(0.55 + i * 0.14 + Math.pow(u, 0.78) * (1.65 + i * 0.25));
          p.material.rotation = rotBase + i * 1.7 + (i % 2 === 0 ? 1 : -1) * u * 0.85;
          p.material.opacity = alpha * (i === 1 ? 1.0 : 0.82);
        }
        return true;
      }
    };
  }

  // ---------------------------------------------------------------- 4. SPARKS (ricochet / deflect: 10 gravity streaks + glint)
  if (normKind === 'sparks') {
    const sparks = createSparkSystem(10, T.sparkStreak, 0xffd88a);
    const glint = makeSprite(T.coreGlow, 0xfff0cc, THREE.AdditiveBlending, 1);
    root.add(sparks.mesh, glint);

    return {
      root,
      reset(from, to) {
        if (from) fromPos.copy(from);
        else fromPos.set(0, 0, 0);
        root.position.copy(fromPos);
        effectSeed = (effectSeed + 0x9E3779B9) >>> 0;
        let bx = 0; let by = 0.25; let bz = 0;
        if (to) {
          dirVec.copy(to).sub(fromPos);
          if (dirVec.lengthSq() > 1e-4) {
            dirVec.normalize();
            bx = dirVec.x; by = Math.max(0.15, dirVec.y); bz = dirVec.z;
          }
        }
        sparks.seedSparks(effectSeed, {
          speedMin: 3.2, speedMax: 7.4, upMin: 1.8, upMax: 5.2,
          biasX: bx, biasY: by, biasZ: bz, length: 0.38, width: 0.040
        });
        sparks.updateSparks(0.004, 0, 9.8);
        sparks.mat.opacity = 1;
        glint.scale.setScalar(0.48);
        glint.material.opacity = 0.95;
        root.visible = true;
      },
      update(ageSeconds = 0) {
        if (ageSeconds < 0 || ageSeconds >= duration) {
          root.visible = false;
          return false;
        }
        const u = ageSeconds / duration;
        sparks.updateSparks(ageSeconds + 0.004, u, 10.5, 2.5);
        sparks.mat.opacity = 1 - smoothstep(0.32, 1.0, u);
        glint.scale.setScalar(0.52 * Math.max(0.05, 1 - u * 3.2));
        glint.material.opacity = Math.max(0, 1 - u * 4.2) * 0.95;
        return true;
      }
    };
  }

  // ---------------------------------------------------------------- 5. EXPLOSION (fireball + smoke column + sparks + shock ring)
  if (normKind === 'explosion') {
    const fireSprites = [
      makeSprite(T.firePlume, 0xfff6d6, THREE.AdditiveBlending, 1),
      makeSprite(T.firePlume, 0xffa838, THREE.AdditiveBlending, 1),
      makeSprite(T.firePlume, 0xff7020, THREE.AdditiveBlending, 1)
    ];
    const smokeCol = [
      makeSprite(T.smokePuff, 0x4d4340, THREE.NormalBlending, 0),
      makeSprite(T.smokePuff, 0x3b383a, THREE.NormalBlending, 0),
      makeSprite(T.smokePuff, 0x594d47, THREE.NormalBlending, 0)
    ];
    const sparks = createSparkSystem(12, T.sparkStreak, 0xffc062);
    const ringMat = new THREE.MeshBasicMaterial({
      map: T.shockRing,
      color: 0xffc86b,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
    const ring = new THREE.Mesh(G.shockPlane, ringMat);
    ring.position.y = 0.08;

    root.add(ring);
    for (let i = 0; i < smokeCol.length; i++) root.add(smokeCol[i]);
    for (let i = 0; i < fireSprites.length; i++) root.add(fireSprites[i]);
    root.add(sparks.mesh);

    const tmpCol = new THREE.Color();
    let baseRot = 0;

    return {
      root,
      reset(from) {
        if (from) fromPos.copy(from);
        else fromPos.set(0, 0, 0);
        root.position.copy(fromPos);
        effectSeed = (effectSeed + 0x85EBCA6B) >>> 0;
        baseRot = (baseRot + 1.09) % (Math.PI * 2);

        sparks.seedSparks(effectSeed, {
          speedMin: 4.5, speedMax: 10.5, upMin: 3.0, upMax: 7.6,
          length: 0.52, width: 0.055
        });
        sparks.updateSparks(0.005, 0, 9.8, 2.0);
        sparks.mat.opacity = 1;

        for (let i = 0; i < fireSprites.length; i++) {
          const f = fireSprites[i];
          const a = baseRot + i * 2.09;
          f.position.set(Math.cos(a) * 0.18, 0.28 + i * 0.18, Math.sin(a) * 0.18);
          f.scale.setScalar(0.85);
          f.material.rotation = baseRot + i * 1.4;
          f.material.opacity = 1;
        }
        for (let i = 0; i < smokeCol.length; i++) {
          const s = smokeCol[i];
          const a = baseRot + 0.8 + i * 2.09;
          s.position.set(Math.cos(a) * 0.25, 0.22 + i * 0.26, Math.sin(a) * 0.25);
          s.scale.setScalar(0.75);
          s.material.rotation = baseRot - i * 1.3;
          s.material.opacity = 0;
        }
        ring.scale.setScalar(0.45);
        ringMat.opacity = 0.92;
        root.visible = true;
      },
      update(ageSeconds = 0) {
        if (ageSeconds < 0 || ageSeconds >= duration) {
          root.visible = false;
          return false;
        }
        const u = ageSeconds / duration;
        const burstEase = 1 - Math.pow(1 - Math.min(1, u * 1.45), 2.4);

        // Fireball with flipbook-like colour ramp
        const fireLife = clamp01(u / 0.68);
        for (let i = 0; i < fireSprites.length; i++) {
          const f = fireSprites[i];
          const localU = clamp01(fireLife + i * 0.08);
          sampleFireRamp(localU, tmpCol);
          f.material.color.copy(tmpCol);
          const a = baseRot + i * 2.09;
          f.position.set(
            Math.cos(a) * (0.18 + burstEase * 0.45),
            0.30 + i * 0.22 + burstEase * (0.85 + i * 0.42),
            Math.sin(a) * (0.18 + burstEase * 0.45)
          );
          f.scale.setScalar(0.85 + burstEase * (2.6 - i * 0.25));
          f.material.rotation = baseRot + i * 1.4 + (i % 2 ? -1 : 1) * u * 1.2;
          f.material.opacity = fireLife >= 1 ? 0 : Math.pow(1 - fireLife, 1.35) * 0.96;
        }

        // Rising billowing smoke column + wind drift
        const smokeIn = smoothstep(0.05, 0.26, u);
        const smokeOut = Math.pow(1 - u, 1.25);
        for (let i = 0; i < smokeCol.length; i++) {
          const s = smokeCol[i];
          const a = baseRot + 0.8 + i * 2.09;
          const wind = ageSeconds * (0.45 + i * 0.12);
          s.position.set(
            Math.cos(a) * (0.28 + u * 0.55) + wind,
            0.25 + i * 0.35 + Math.pow(u, 0.82) * (1.85 + i * 0.85),
            Math.sin(a) * (0.28 + u * 0.55) + wind * 0.4
          );
          s.scale.setScalar(0.85 + Math.pow(u, 0.72) * (2.55 + i * 0.35));
          s.material.rotation = baseRot - i * 1.3 + (i % 2 ? 0.7 : -0.7) * u;
          s.material.opacity = smokeIn * smokeOut * 0.72;
        }

        // Ballistic sparks
        sparks.updateSparks(ageSeconds + 0.005, u, 10.2, 2.0);
        sparks.mat.opacity = 1 - smoothstep(0.28, 0.92, u);

        // Ground shockwave ring
        const ringU = clamp01(u / 0.52);
        ring.scale.setScalar(0.5 + (1 - Math.pow(1 - ringU, 2.2)) * 3.1);
        ringMat.opacity = ringU >= 1 ? 0 : Math.pow(1 - ringU, 1.6) * 0.88;

        return true;
      }
    };
  }

  // ---------------------------------------------------------------- 6. IMPACT (default: soft dust puff + 8 gravity sparks + flash core)
  const dustMain = makeSprite(T.dustPuff, 0xd4cbc2, THREE.NormalBlending, 0);
  const dustWisp = makeSprite(T.smokePuff, 0x9c938b, THREE.NormalBlending, 0);
  const sparks = createSparkSystem(8, T.sparkStreak, 0xffcf78);
  const flashDot = makeSprite(T.coreGlow, 0xffe8b0, THREE.AdditiveBlending, 0.9);
  root.add(dustWisp, dustMain, sparks.mesh, flashDot);

  let impactRot = 0;

  return {
    root,
    reset(from, to) {
      if (from) fromPos.copy(from);
      else fromPos.set(0, 0, 0);
      root.position.copy(fromPos);
      effectSeed = (effectSeed + 0xC2B2AE35) >>> 0;
      impactRot = (impactRot + 1.53) % (Math.PI * 2);

      let bx = 0; let by = 0.22; let bz = 0;
      if (to) {
        dirVec.copy(to).sub(fromPos);
        if (dirVec.lengthSq() > 1e-4) {
          dirVec.normalize();
          bx = dirVec.x; by = Math.max(0.1, dirVec.y); bz = dirVec.z;
        }
      }

      sparks.seedSparks(effectSeed, {
        speedMin: 2.6, speedMax: 6.4, upMin: 1.7, upMax: 4.4,
        biasX: bx, biasY: by, biasZ: bz, length: 0.34, width: 0.038
      });
      sparks.updateSparks(0.004, 0, 9.8);
      sparks.mat.opacity = 1;

      dustMain.position.set(0, 0.06, 0);
      dustMain.scale.setScalar(0.38);
      dustMain.material.rotation = impactRot;
      dustMain.material.opacity = 0.65;

      dustWisp.position.set(0.04, 0.10, -0.03);
      dustWisp.scale.setScalar(0.44);
      dustWisp.material.rotation = -impactRot;
      dustWisp.material.opacity = 0;

      flashDot.position.set(0, 0.04, 0);
      flashDot.scale.setScalar(0.42);
      flashDot.material.opacity = 0.92;
      root.visible = true;
    },
    update(ageSeconds = 0) {
      if (ageSeconds < 0 || ageSeconds >= duration) {
        root.visible = false;
        return false;
      }
      const u = ageSeconds / duration;
      const ease = 1 - Math.pow(1 - u, 2.2);

      // Primary dust puff + slight wind drift
      const fadeIn = smoothstep(0, 0.08, u);
      dustMain.position.set(ageSeconds * 0.34, 0.06 + ease * 0.38, ageSeconds * 0.14);
      dustMain.scale.setScalar(0.38 + ease * 1.05);
      dustMain.material.rotation = impactRot + u * 0.55;
      dustMain.material.opacity = fadeIn * Math.pow(1 - u, 1.45) * 0.62;

      dustWisp.position.set(0.04 + ageSeconds * 0.44, 0.12 + ease * 0.56, -0.03 + ageSeconds * 0.18);
      dustWisp.scale.setScalar(0.46 + ease * 1.32);
      dustWisp.material.rotation = -impactRot - u * 0.65;
      dustWisp.material.opacity = smoothstep(0.04, 0.18, u) * Math.pow(1 - u, 1.3) * 0.44;

      // 8 gravity-arcing spark streaks
      sparks.updateSparks(ageSeconds + 0.004, u, 10.2, 2.7);
      sparks.mat.opacity = 1 - smoothstep(0.30, 0.92, u);

      // Brief hot contact flash
      flashDot.scale.setScalar(0.44 * Math.max(0.05, 1 - u * 4.5));
      flashDot.material.opacity = Math.max(0, 1 - u * 5.0) * 0.9;

      return true;
    }
  };
}

/**
 * Continuous rising smoke + flame sprite emitter (+ optional flickering PointLight)
 * for burning barrels, vehicle wrecks, and ruined depot fires (used by setLOL).
 *
 * @param {object} [opts]
 * @returns {{ root: THREE.Group, light: THREE.PointLight|null, update: (dt?: number, t?: number) => void }}
 */
let emitterCounter = 0;

export function makeFireSmokeEmitter(opts = {}) {
  const root = new THREE.Group();
  root.name = 'fireSmokeEmitter';

  const T = getVFXTextures();
  const scale = Number(opts.scale || opts.size) > 0 ? Number(opts.scale || opts.size) : 1.0;
  const seed = opts.seed !== undefined ? Number(opts.seed) : (++emitterCounter * 7919);
  const rand = mulberry32(seed);

  const enableSmoke = opts.smoke !== false;
  const enableFire = opts.fire !== false && opts.flames !== false;
  const smokeCount = enableSmoke ? Math.max(2, Math.min(16, (opts.smokeCount | 0) || 7)) : 0;
  const flameCount = enableFire ? Math.max(1, Math.min(8, (opts.flameCount | 0) || 4)) : 0;
  const emberCount = enableFire ? Math.max(0, Math.min(8, opts.emberCount !== undefined ? (opts.emberCount | 0) : 3)) : 0;
  const riseHeight = (Number(opts.height || opts.smokeHeight) || 4.8) * scale;

  let windX = 0.44;
  let windZ = 0.18;
  if (Array.isArray(opts.wind)) {
    windX = Number(opts.wind[0]) || 0;
    windZ = Number(opts.wind[1]) || 0;
  } else if (opts.wind && typeof opts.wind === 'object') {
    windX = Number(opts.wind.x) || 0;
    windZ = Number(opts.wind.z) || 0;
  } else {
    if (opts.windX !== undefined) windX = Number(opts.windX) || 0;
    if (opts.windZ !== undefined) windZ = Number(opts.windZ) || 0;
  }

  const smokeItems = [];
  const warmBaseCol = new THREE.Color(0x7c5440);
  const darkPlumeCol = new THREE.Color(0x3a373b);

  for (let i = 0; i < smokeCount; i++) {
    const sp = makeSprite(T.smokePuff, 0x4a4548, THREE.NormalBlending, 0);
    root.add(sp);
    smokeItems.push({
      sp,
      phaseOffset: i / smokeCount,
      rate: (0.20 + rand() * 0.05) / Math.max(0.65, Math.sqrt(scale)),
      swirlAng: rand() * Math.PI * 2,
      swirlRad: (0.10 + rand() * 0.16) * scale,
      spinDir: rand() > 0.5 ? 1 : -1,
      baseRot: rand() * Math.PI * 2
    });
  }

  const flameItems = [];
  if (enableFire) {
    const baseGlow = makeSprite(T.coreGlow, 0xff9436, THREE.AdditiveBlending, 0.72);
    baseGlow.position.set(0, 0.18 * scale, 0);
    baseGlow.scale.setScalar(0.85 * scale);
    root.add(baseGlow);
    flameItems.push({ sp: baseGlow, isGlow: true, phaseOffset: rand(), rate: 3.1 });

    for (let i = 0; i < flameCount; i++) {
      const sp = makeSprite(T.firePlume, 0xffaa38, THREE.AdditiveBlending, 0);
      root.add(sp);
      flameItems.push({
        sp,
        isGlow: false,
        phaseOffset: i / flameCount + rand() * 0.12,
        rate: 1.65 + rand() * 0.55,
        ox: (rand() - 0.5) * 0.22 * scale,
        oz: (rand() - 0.5) * 0.22 * scale,
        baseRot: rand() * Math.PI * 2,
        spinDir: i % 2 === 0 ? 1 : -1
      });
    }
  }

  const emberItems = [];
  for (let i = 0; i < emberCount; i++) {
    const sp = makeSprite(T.coreGlow, 0xffbe55, THREE.AdditiveBlending, 0);
    root.add(sp);
    emberItems.push({
      sp,
      phaseOffset: i / Math.max(1, emberCount) + rand() * 0.2,
      rate: 0.55 + rand() * 0.25,
      ang: rand() * Math.PI * 2,
      rad: (0.14 + rand() * 0.22) * scale
    });
  }

  // Optional flickering PointLight flag
  let light = null;
  const wantLight = Boolean(opts.light || opts.pointLight || opts.hasLight);
  const lightCfg = (opts.light && typeof opts.light === 'object') ? opts.light : {};
  const baseLightIntensity = Number(lightCfg.intensity || opts.lightIntensity) || (2.2 * scale);
  if (wantLight) {
    const lightColor = lightCfg.color !== undefined ? lightCfg.color : 0xff8428;
    const lightDist = Number(lightCfg.distance || opts.lightDistance) || (9.5 * scale);
    light = new THREE.PointLight(lightColor, baseLightIntensity, lightDist, 2);
    light.castShadow = false;
    light.position.set(0, 0.65 * scale, 0);
    root.add(light);
  }

  let internalClock = rand() * 17.3;
  const phaseSeed = rand() * 31.7;
  const cTmp = new THREE.Color();

  function update(dt = 1 / 60, t) {
    const step = Number.isFinite(dt) && dt >= 0 ? Math.min(dt, 0.25) : 1 / 60;
    internalClock += step;
    const time = (typeof t === 'number' && Number.isFinite(t)) ? t + phaseSeed : internalClock;

    // Update continuous rising smoke column
    for (let i = 0; i < smokeItems.length; i++) {
      const it = smokeItems[i];
      const u = (time * it.rate + it.phaseOffset) % 1;
      const y = (0.36 * scale) + Math.pow(u, 0.88) * riseHeight;
      const driftT = u * (riseHeight / 1.4);
      const turbX = Math.sin(time * 0.9 + it.swirlAng + u * 4.2) * it.swirlRad * (1 + u * 1.8);
      const turbZ = Math.cos(time * 0.75 + it.swirlAng + u * 3.6) * it.swirlRad * (1 + u * 1.8);

      it.sp.position.set(
        windX * driftT + turbX,
        y,
        windZ * driftT + turbZ
      );
      const sz = (0.52 + Math.pow(u, 0.74) * 1.95) * scale;
      it.sp.scale.setScalar(sz);
      it.sp.material.rotation = it.baseRot + it.spinDir * u * 1.15;

      // Warm fire bounce at base cooling into dark dusk ash plume
      cTmp.copy(warmBaseCol).lerp(darkPlumeCol, smoothstep(0.0, 0.34, u));
      it.sp.material.color.copy(cTmp);

      const fadeIn = smoothstep(0.0, 0.16, u);
      const fadeOut = Math.pow(1 - u, 1.35);
      it.sp.material.opacity = fadeIn * fadeOut * 0.56;
    }

    // Update licking flames with fire colour ramp
    for (let i = 0; i < flameItems.length; i++) {
      const it = flameItems[i];
      if (it.isGlow) {
        const flick = 0.78 + 0.22 * Math.sin(time * 13.7) * Math.cos(time * 7.3);
        it.sp.scale.setScalar(0.85 * scale * (0.92 + 0.14 * flick));
        it.sp.material.opacity = 0.62 * flick;
        continue;
      }
      const u = (time * it.rate + it.phaseOffset) % 1;
      sampleFireRamp(u * 0.86, cTmp);
      it.sp.material.color.copy(cTmp);
      const sway = Math.sin(time * 5.2 + i * 1.9) * 0.08 * scale * u;
      it.sp.position.set(
        it.ox + sway + windX * u * 0.22 * scale,
        (0.16 + u * 0.92) * scale,
        it.oz + windZ * u * 0.22 * scale
      );
      const w = (0.58 + Math.sin(u * Math.PI) * 0.38) * scale;
      it.sp.scale.set(w, w * 1.28, 1);
      it.sp.material.rotation = it.baseRot + it.spinDir * (u - 0.5) * 0.55;
      const fIn = smoothstep(0.0, 0.18, u);
      const fOut = Math.pow(1 - u, 1.25);
      it.sp.material.opacity = fIn * fOut * 0.92;
    }

    // Update rising hot ember sparks
    for (let i = 0; i < emberItems.length; i++) {
      const it = emberItems[i];
      const u = (time * it.rate + it.phaseOffset) % 1;
      const spiral = it.ang + u * 5.5 + time * 0.8;
      const r = it.rad * (0.6 + u * 1.4);
      it.sp.position.set(
        Math.cos(spiral) * r + windX * u * 0.9 * scale,
        (0.22 + u * 2.4) * scale,
        Math.sin(spiral) * r + windZ * u * 0.9 * scale
      );
      const twinkle = 0.65 + 0.35 * Math.sin(time * 22 + i * 4.1);
      it.sp.scale.setScalar((0.095 - u * 0.045) * scale);
      it.sp.material.opacity = smoothstep(0, 0.12, u) * (1 - smoothstep(0.65, 1.0, u)) * twinkle;
    }

    // Flicker optional PointLight
    if (light) {
      const n =
        0.52 * Math.sin(time * 9.3) +
        0.31 * Math.sin(time * 17.1 + 1.4) +
        0.17 * Math.cos(time * 29.7 + 0.6);
      light.intensity = Math.max(0.2, baseLightIntensity * (1.0 + n * 0.24));
      light.position.x = Math.sin(time * 8.1) * 0.05 * scale;
      light.position.z = Math.cos(time * 6.7) * 0.05 * scale;
    }
  }

  // Seed initial positions so frame 0 looks active immediately even before first update()
  update(0, 0);
  root.userData.update = update;
  root.userData.light = light;

  return { root, light, update };
}
