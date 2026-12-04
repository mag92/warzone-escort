// sky.js — lightweight atmospheric dusk haze + distant warzone smoke columns + matched key/IBL lighting. OWNER: artistLOL.
// Sits cleanly in front of look.js's sunset_jhbcentral_2k.hdr skyline without fighting it, and auto-enables
// a smooth procedural dusk sky dome fallback whenever scene.background is not yet an HDRI/env texture.
import * as THREE from 'three';

// Low warm WNW sunset key (~20 deg elevation) — warm rim/side-key down the -Z escort route, crisp diagonal ground shadows
export const SUN_POSITION = new THREE.Vector3(-68, 30, -48);
export const SUN_DIRECTION = SUN_POSITION.clone().normalize();
export const DUSK_FOG_COLOR = 0x947c6b;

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

let SKY_TEX = null;

function makeSoftTexture(w, h, wrapS, pixelFn) {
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
        tex.wrapS = wrapS;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    } catch (e) { /* fall back to DataTexture */ }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = wrapS;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getSkyTextures() {
  if (SKY_TEX) return SKY_TEX;
  const headless = typeof document === 'undefined';
  const rand = mulberry32(44117);
  const g8 = buildNoiseGrid(8, rand);
  const g16 = buildNoiseGrid(16, rand);

  // 1. Seamless horizontal haze veil (u wraps around horizon, v=0 bottom -> v=1 upper sky fade-out)
  const hw = headless ? 32 : 128;
  const hh = headless ? 16 : 64;
  const hazeBand = makeSoftTexture(hw, hh, THREE.RepeatWrapping, (u, v, out) => {
    const n1 = samplePeriodic(g8, 8, u * 8, v * 4);
    const n2 = samplePeriodic(g16, 16, u * 16, v * 8);
    const fbm = n1 * 0.65 + n2 * 0.35;
    // Soft fade in from ground skirt (v=0..0.16) and long feathered dissolve into sky (v=0.28..0.98)
    const rise = smoothstep(0.02, 0.20, v);
    const topFade = Math.pow(1 - smoothstep(0.20, 0.96, v), 1.65);
    const alpha = clamp01(rise * topFade * (0.72 + fbm * 0.42));
    const lum = 0.88 + (fbm - 0.5) * 0.18;
    out[0] = lum;
    out[1] = lum * 0.98;
    out[2] = lum * 0.96;
    out[3] = alpha;
  });

  // 2. Towering billowing distant smoke column texture (u=0..1 width, v=0 base -> v=1 dispersing crown)
  const sw = headless ? 32 : 96;
  const sh = headless ? 64 : 192;
  const smokePlume = makeSoftTexture(sw, sh, THREE.ClampToEdgeWrapping, (u, v, out) => {
    if (u <= 0.03 || u >= 0.97 || v <= 0.02 || v >= 0.98) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }
    // Gentle wind shear & billowing spread with altitude
    const windDrift = Math.pow(v, 1.35) * 0.16;
    const centerU = 0.44 + windDrift + (samplePeriodic(g8, 8, 1.7, v * 3.5) - 0.5) * 0.10;
    const halfWidth = 0.12 + Math.pow(v, 0.78) * 0.31;
    const dist = Math.abs(u - centerU) / halfWidth;
    if (dist >= 1.15) {
      out[0] = out[1] = out[2] = out[3] = 0;
      return;
    }

    const turb1 = samplePeriodic(g8, 8, u * 5.0 + 0.4, v * 9.0 + 0.2);
    const turb2 = samplePeriodic(g16, 16, u * 11.0 + 1.3, v * 18.0 + 0.9);
    const fbm = turb1 * 0.62 + turb2 * 0.38;

    const irregularEdge = 0.76 + (fbm - 0.5) * 0.52;
    const acrossMask = 1 - smoothstep(irregularEdge * 0.28, Math.min(1.12, irregularEdge + 0.26), dist);
    const edgeGuard = smoothstep(0.03, 0.14, u) * (1 - smoothstep(0.86, 0.97, u));
    const vertMask = smoothstep(0.02, 0.15, v) * Math.pow(1 - smoothstep(0.48, 0.98, v), 1.25);

    const density = clamp01(acrossMask * edgeGuard * vertMask * (0.58 + fbm * 0.62));
    // Sunward rim highlight on left/upper billowing lobes, darker soot core
    const rim = clamp01((0.5 - (u - centerU) / Math.max(0.08, halfWidth)) * 0.35 + v * 0.28 + (fbm - 0.5) * 0.35);
    const shade = 0.42 + rim * 0.52;
    out[0] = shade * 1.05;
    out[1] = shade * 0.96;
    out[2] = shade * 0.92;
    out[3] = density;
  });

  SKY_TEX = { hazeBand, smokePlume };
  return SKY_TEX;
}

export async function preload() {
  try {
    getSkyTextures();
  } catch (e) { /* ignore */ }
  return true;
}

function buildFallbackDome() {
  const radius = 265;
  const geo = new THREE.SphereGeometry(radius, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const zenithCol = new THREE.Color(0x21354d);
  const upperSkyCol = new THREE.Color(0x3d556e);
  const midDuskCol = new THREE.Color(0x6d636d);
  const horizonCool = new THREE.Color(0x837574);
  const horizonWarm = new THREE.Color(0xd98f60);
  const sunHaloCol = new THREE.Color(0xffb472);
  const sunCoreCol = new THREE.Color(0xfff2cc);
  const groundSkirt = new THREE.Color(0x4a423e);

  const dir = new THREE.Vector3();
  const cTmp = new THREE.Color();
  const hTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    const ny = dir.y;
    const sunDot = Math.max(0, dir.dot(SUN_DIRECTION));
    const azimDot = Math.max(0, (dir.x * SUN_DIRECTION.x + dir.z * SUN_DIRECTION.z) / Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z));
    hTmp.copy(horizonCool).lerp(horizonWarm, 0.25 + 0.75 * Math.pow(azimDot, 1.5));

    if (ny < 0) {
      cTmp.copy(groundSkirt).lerp(hTmp, clamp01(1 + ny * 7));
    } else if (ny < 0.16) {
      cTmp.copy(hTmp).lerp(midDuskCol, ny / 0.16);
    } else if (ny < 0.46) {
      cTmp.copy(midDuskCol).lerp(upperSkyCol, (ny - 0.16) / 0.30);
    } else {
      cTmp.copy(upperSkyCol).lerp(zenithCol, clamp01((ny - 0.46) / 0.54));
    }

    if (sunDot > 0.76 && ny > -0.04) {
      const halo = Math.pow((sunDot - 0.76) / 0.24, 2.1) * 0.78;
      cTmp.lerp(sunHaloCol, halo);
    }
    if (sunDot > 0.986 && ny > 0) {
      const disc = clamp01((sunDot - 0.986) / 0.012);
      cTmp.lerp(sunCoreCol, disc);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyFallbackDome';
  mesh.frustumCulled = false;
  return mesh;
}

function buildHazeLayers(tex) {
  // Merge two subtle concentric horizon haze cylinders (r=136m and r=168m) into 1 draw call
  const rings = [
    { r: 136, yMin: -3.5, yMax: 24, segs: 32, uRepeat: 5, alphaBoost: 0.92 },
    { r: 168, yMin: -5.0, yMax: 34, segs: 32, uRepeat: 4, alphaBoost: 0.75 }
  ];

  let totalVerts = 0;
  let totalIdx = 0;
  for (let i = 0; i < rings.length; i++) {
    totalVerts += (rings[i].segs + 1) * 2;
    totalIdx += rings[i].segs * 6;
  }

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIdx);

  const warmHaze = new THREE.Color(0xe29f73);
  const coolHaze = new THREE.Color(0x7c747b);
  const cTmp = new THREE.Color();
  const sunAzLen = Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z) || 1;

  let vOff = 0;
  let iOff = 0;

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const { r, yMin, yMax, segs, uRepeat, alphaBoost } = rings[rIdx];
    for (let s = 0; s <= segs; s++) {
      const frac = s / segs;
      const ang = frac * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const sunAlign = Math.max(0, (dx * SUN_DIRECTION.x + dz * SUN_DIRECTION.z) / sunAzLen);
      cTmp.copy(coolHaze).lerp(warmHaze, 0.22 + 0.78 * Math.pow(sunAlign, 1.4));
      cTmp.multiplyScalar(alphaBoost);

      const x = dx * r;
      const z = dz * r;
      const b0 = (vOff + s * 2) * 3;
      const u0 = (vOff + s * 2) * 2;

      // Bottom vertex (v=0) and Top vertex (v=1)
      positions[b0] = x; positions[b0 + 1] = yMin; positions[b0 + 2] = z;
      positions[b0 + 3] = x; positions[b0 + 4] = yMax; positions[b0 + 5] = z;

      uvs[u0] = frac * uRepeat + rIdx * 0.37; uvs[u0 + 1] = 0;
      uvs[u0 + 2] = frac * uRepeat + rIdx * 0.37; uvs[u0 + 3] = 1;

      colors[b0] = cTmp.r; colors[b0 + 1] = cTmp.g; colors[b0 + 2] = cTmp.b;
      colors[b0 + 3] = cTmp.r; colors[b0 + 4] = cTmp.g; colors[b0 + 5] = cTmp.b;

      if (s < segs) {
        const a = vOff + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // DoubleSide-safe inward winding
        indices[iOff++] = a; indices[iOff++] = c; indices[iOff++] = b;
        indices[iOff++] = b; indices[iOff++] = c; indices[iOff++] = d;
      }
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: true,
    fog: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyHazeLayers';
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  return mesh;
}

function buildDistantSmokeColumns(tex, rand) {
  // 6 distant warzone smoke plumes sitting outside playable arena & backdrop ring (r = 104..144m),
  // merged into a single BufferGeometry (1 draw call total, soft feathered alpha cards).
  const baseAngles = [-2.05, -1.38, -0.68, 0.42, 1.48, 2.48];
  const cardCount = baseAngles.length * 2; // 2 crossed vertical cards per plume for all-angle volume
  const positions = new Float32Array(cardCount * 4 * 3);
  const uvs = new Float32Array(cardCount * 4 * 2);
  const colors = new Float32Array(cardCount * 4 * 3);
  const indices = new Uint16Array(cardCount * 6);

  const baseDark = new THREE.Color(0x2a2629);
  const crownCool = new THREE.Color(0x4b474d);
  const crownSun = new THREE.Color(0x9a735c);
  const cBot = new THREE.Color();
  const cTop = new THREE.Color();
  const sunAzLen = Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z) || 1;

  let cardIdx = 0;
  for (let i = 0; i < baseAngles.length; i++) {
    const ang = baseAngles[i] + (rand() - 0.5) * 0.16;
    const dist = 106 + rand() * 34;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;

    const height = 44 + rand() * 28;
    const width = 20 + rand() * 12;
    const yBase = -1.5 + rand() * 3.0;
    const leanX = 5.5 + rand() * 5.0;
    const leanZ = 2.0 + (rand() - 0.5) * 4.0;

    const sunAlign = Math.max(0, ((cx * SUN_DIRECTION.x + cz * SUN_DIRECTION.z) / (dist * sunAzLen)));
    cBot.copy(baseDark).lerp(crownSun, sunAlign * 0.18);
    cTop.copy(crownCool).lerp(crownSun, 0.22 + sunAlign * 0.68);

    // Face arena origin + crossed second plane at +62 deg so never edge-on
    const faceYaw = Math.atan2(-cx, -cz);
    const yaws = [faceYaw, faceYaw + 1.08];

    for (let p = 0; p < 2; p++) {
      const yaw = yaws[p];
      const rx = Math.cos(yaw) * width * 0.5;
      const rz = -Math.sin(yaw) * width * 0.5;
      const topScale = 1.28;

      const vBase = cardIdx * 4;
      const iBase = cardIdx * 6;
      const pOff = vBase * 3;
      const uOff = vBase * 2;

      // Bottom-left, bottom-right, top-right (wind-leaned & wider), top-left
      positions.set([
        cx - rx, yBase, cz - rz,
        cx + rx, yBase, cz + rz,
        cx + rx * topScale + leanX, yBase + height, cz + rz * topScale + leanZ,
        cx - rx * topScale + leanX, yBase + height, cz - rz * topScale + leanZ
      ], pOff);

      const flipU = p === 1;
      uvs.set(flipU ? [1, 0, 0, 0, 0, 1, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 1], uOff);

      const shade = p === 0 ? 1.0 : 0.88;
      colors.set([
        cBot.r * shade, cBot.g * shade, cBot.b * shade,
        cBot.r * shade, cBot.g * shade, cBot.b * shade,
        cTop.r * shade, cTop.g * shade, cTop.b * shade,
        cTop.r * shade, cTop.g * shade, cTop.b * shade
      ], pOff);

      indices.set([vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3], iBase);
      cardIdx++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: true,
    fog: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skySmokeColumns';
  mesh.renderOrder = -1;
  return mesh;
}

export function makeSky(seed = 1) {
  const rand = mulberry32((Number(seed) || 1) * 7919 + 17);
  const root = new THREE.Group();
  root.name = 'sky';

  try {
    const T = getSkyTextures();
    const fallbackDome = buildFallbackDome();
    const hazeLayers = buildHazeLayers(T.hazeBand);
    const smokeColumns = buildDistantSmokeColumns(T.smokePlume, rand);

    root.add(fallbackDome, hazeLayers, smokeColumns);

    // Auto-hide procedural sky dome whenever look.js has mounted the HDRI texture on scene.background,
    // while keeping it active as a seamless dusk sky if the HDRI hasn't loaded yet or failed.
    const origUpdateMatrixWorld = root.updateMatrixWorld.bind(root);
    root.updateMatrixWorld = function (force) {
      let p = root.parent;
      while (p && !p.isScene) p = p.parent;
      const bg = p && p.background;
      const hasEnvTexture = !!(bg && (bg.isTexture || bg.isCubeTexture));
      fallbackDome.visible = !hasEnvTexture;
      origUpdateMatrixWorld(force);
    };

    root.userData = {
      sunDirection: SUN_DIRECTION.clone(),
      fogColor: DUSK_FOG_COLOR,
      fallbackDome,
      hazeLayers,
      smokeColumns
    };
  } catch (e) {
    /* defensive: never break level boot */
  }

  return root;
}

export function makeLights() {
  // Low warm dusk sun (~#ffb070, ACES intensity 3.0) + cool twilight sky / warm earth hemisphere fill
  const sun = new THREE.DirectionalLight(0xffb070, 3.0);
  sun.position.copy(SUN_POSITION);

  const hemi = new THREE.HemisphereLight(0x7fa6cc, 0x4c3c33, 0.85);

  return {
    sun,
    hemi,
    sunDirection: SUN_DIRECTION.clone(),
    fogColor: DUSK_FOG_COLOR,
    fog: {
      color: DUSK_FOG_COLOR,
      near: 52,
      far: 245,
      density: 0.0040
    }
  };
}
