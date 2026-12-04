// surfaces.js — CC0 Poly Haven 1K PBR surface library (game/assets/textures/ph). OWNER: artistLOL.
import * as THREE from 'three';

export const PBR_NAMES = [
  'asphalt_02',
  'damaged_concrete_floor',
  'concrete_debris',
  'dirty_concrete',
  'broken_brick_wall',
  'factory_brick',
  'corrugated_iron',
  'burned_ground_01',
  'cracked_concrete_wall',
  'concrete_floor_damaged_01',
  'rust_coarse_01',
  'rusty_metal_02'
];

export const PBR_ALIASES = {
  // Required aliases
  asphalt: 'asphalt_02',
  damagedConcrete: 'damaged_concrete_floor',
  debris: 'concrete_debris',
  dirtyConcrete: 'dirty_concrete',
  brokenBrick: 'broken_brick_wall',
  factoryBrick: 'factory_brick',
  corrugated: 'corrugated_iron',
  burned: 'burned_ground_01',
  crackedConcrete: 'cracked_concrete_wall',
  concreteFloor: 'concrete_floor_damaged_01',
  rust: 'rust_coarse_01',
  rustyMetal: 'rusty_metal_02',
  // Extra convenience aliases for cross-module resilience
  ground: 'asphalt_02',
  concrete: 'dirty_concrete',
  wall: 'cracked_concrete_wall',
  spalledConcrete: 'cracked_concrete_wall',
  brick: 'factory_brick',
  iron: 'corrugated_iron',
  metal: 'rusty_metal_02',
  rubble: 'concrete_debris'
};

const LOWER_LOOKUP = (() => {
  const map = new Map();
  for (let i = 0; i < PBR_NAMES.length; i++) {
    const n = PBR_NAMES[i];
    map.set(n, n);
    map.set(n.toLowerCase(), n);
    map.set(n.replace(/_/g, '').toLowerCase(), n);
  }
  for (const [alias, target] of Object.entries(PBR_ALIASES)) {
    map.set(alias, target);
    map.set(alias.toLowerCase(), target);
  }
  return map;
})();

export function resolvePBRName(name) {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim();
  return (
    LOWER_LOOKUP.get(trimmed) ||
    LOWER_LOOKUP.get(trimmed.toLowerCase()) ||
    LOWER_LOOKUP.get(trimmed.replace(/[\s_-]+/g, '').toLowerCase()) ||
    null
  );
}

const URL_OF = (file) => new URL('../../assets/textures/ph/' + file, import.meta.url).href;

const BASE_TEX = new Map();        // canonName -> { diff, nor, arm }
const TEMPLATE_CACHE = new Map();  // canonName -> THREE.MeshStandardMaterial
const REPEAT_TEX_CACHE = new Map();// `${canon}:${ru}:${rv}` -> { diff, nor, arm }

let preloadPromise = null;
let preloaded = false;
let configuredAniso = 0;

function getTargetAnisotropy(renderer) {
  if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function') {
    const m = renderer.capabilities.getMaxAnisotropy();
    if (Number.isFinite(m) && m > 0) configuredAniso = m;
  }
  if (configuredAniso > 0) return configuredAniso;
  try {
    const g = typeof globalThis !== 'undefined' ? globalThis.__game : null;
    const cap = g && g.renderer && g.renderer.capabilities;
    if (cap && typeof cap.getMaxAnisotropy === 'function') {
      const m = cap.getMaxAnisotropy();
      if (Number.isFinite(m) && m > 0) {
        configuredAniso = m;
        return configuredAniso;
      }
    }
  } catch (e) { /* ignore */ }
  return 8;
}

export function setAnisotropy(maxAniso) {
  const n = Number(maxAniso);
  if (Number.isFinite(n) && n >= 1) {
    configuredAniso = n;
    for (const set of REPEAT_TEX_CACHE.values()) {
      if (set.diff) set.diff.anisotropy = n;
      if (set.nor) set.nor.anisotropy = n;
      if (set.arm) set.arm.anisotropy = n;
    }
  }
}

function setupTexture(tex, isColor, aniso) {
  if (!tex) return null;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = aniso;
  tex.channel = 0;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function loadSingleTexture(loader, url, isColor, aniso, timeoutMs = 9000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      loader.load(
        url,
        (tex) => finish(setupTexture(tex, isColor, aniso)),
        undefined,
        () => finish(null)
      );
    } catch (e) {
      finish(null);
    }
  });
}

export async function preload(renderer) {
  if (preloadPromise) return preloadPromise;

  preloadPromise = (async () => {
    // Headless Node environment without DOM/Image: resolve cleanly so smoke tests never hang or throw
    if (typeof document === 'undefined' && typeof Image === 'undefined') {
      preloaded = false;
      return false;
    }

    const aniso = getTargetAnisotropy(renderer);
    let loader;
    try {
      loader = new THREE.TextureLoader();
    } catch (e) {
      preloaded = false;
      return false;
    }

    await Promise.all(
      PBR_NAMES.map(async (canon) => {
        try {
          const [diff, nor, arm] = await Promise.all([
            loadSingleTexture(loader, URL_OF(`${canon}_diff.jpg`), true, aniso),
            loadSingleTexture(loader, URL_OF(`${canon}_nor.jpg`), false, aniso),
            loadSingleTexture(loader, URL_OF(`${canon}_arm.jpg`), false, aniso)
          ]);
          if (!diff) return;

          const baseSet = { diff, nor: nor || null, arm: arm || null };
          BASE_TEX.set(canon, baseSet);
          REPEAT_TEX_CACHE.set(`${canon}:1:1`, baseSet);

          const mat = new THREE.MeshStandardMaterial({
            name: `pbr_${canon}`,
            color: 0xffffff,
            map: diff,
            normalMap: nor || null,
            normalScale: new THREE.Vector2(0.9, 0.9),
            aoMap: arm || null,
            aoMapIntensity: 0.9,
            roughnessMap: arm || null,
            roughness: 1.0,
            metalnessMap: arm || null,
            metalness: arm ? 1.0 : 0.04,
            envMapIntensity: 1.0
          });
          TEMPLATE_CACHE.set(canon, mat);
        } catch (e) {
          /* defensive: individual surface failure never aborts others */
        }
      })
    );

    preloaded = TEMPLATE_CACHE.size > 0;
    return preloaded;
  })();

  return preloadPromise;
}

function getRepeatTextures(canon, ru, rv) {
  const ku = Math.round(ru * 10000) / 10000;
  const kv = Math.round(rv * 10000) / 10000;
  const key = `${canon}:${ku}:${kv}`;
  let cached = REPEAT_TEX_CACHE.get(key);
  if (cached) return cached;

  const base = BASE_TEX.get(canon);
  if (!base || !base.diff) return null;

  const aniso = getTargetAnisotropy();
  const cloneWithRepeat = (src, isColor) => {
    if (!src) return null;
    const c = src.clone();
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(ku, kv);
    c.anisotropy = aniso;
    c.channel = 0;
    c.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    c.needsUpdate = true;
    return c;
  };

  cached = {
    diff: cloneWithRepeat(base.diff, true),
    nor: cloneWithRepeat(base.nor, false),
    arm: cloneWithRepeat(base.arm, false)
  };
  REPEAT_TEX_CACHE.set(key, cached);
  return cached;
}

export function getPBR(name, repeatU = 1, repeatV = repeatU) {
  if (!preloaded) return null;
  const canon = resolvePBRName(name);
  if (!canon) return null;

  const template = TEMPLATE_CACHE.get(canon);
  if (!template) return null;

  const uNum = Number(repeatU);
  const ru = Number.isFinite(uNum) && uNum > 0 ? uNum : 1;
  const vNum = repeatV === undefined || repeatV === null ? ru : Number(repeatV);
  const rv = Number.isFinite(vNum) && vNum > 0 ? vNum : ru;

  try {
    const texSet = getRepeatTextures(canon, ru, rv);
    if (!texSet || !texSet.diff) return null;

    const mat = template.clone();
    mat.map = texSet.diff;
    mat.normalMap = texSet.nor;
    mat.normalScale.set(0.9, 0.9);
    mat.aoMap = texSet.arm;
    mat.roughnessMap = texSet.arm;
    mat.metalnessMap = texSet.arm;
    mat.envMapIntensity = 1.0;
    return mat;
  } catch (e) {
    return null;
  }
}

export function getPBRList() {
  return TEMPLATE_CACHE.size > 0 ? Array.from(TEMPLATE_CACHE.keys()) : PBR_NAMES.slice();
}

/**
 * Rescales UVs on BoxGeometry, PlaneGeometry, CylinderGeometry, ConeGeometry, or
 * arbitrary procedural BufferGeometry to match real-world dimensions at `metersPerTile`
 * (default 2m per 0..1 texture tile). Preserves continuous horizontal courses around
 * 90-degree corners on boxes/walls. Returns `geometry` for convenient chaining.
 */
export function applyWorldUV(geometry, metersPerTile = 2) {
  try {
    if (!geometry || !geometry.attributes || !geometry.attributes.position) return geometry;
    const tile = Number(metersPerTile) > 0 ? Number(metersPerTile) : 2;
    const pos = geometry.attributes.position;
    const count = pos.count;
    if (!count) return geometry;

    if (!geometry.attributes.normal) {
      geometry.computeVertexNormals();
    }
    const nor = geometry.attributes.normal;
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    const minX = bb ? bb.min.x : 0;
    const maxX = bb ? bb.max.x : 1;
    const minY = bb ? bb.min.y : 0;
    const maxY = bb ? bb.max.y : 1;
    const minZ = bb ? bb.min.z : 0;
    const maxZ = bb ? bb.max.z : 1;
    const spanX = Math.max(1e-4, maxX - minX);
    const spanY = Math.max(1e-4, maxY - minY);
    const spanZ = Math.max(1e-4, maxZ - minZ);

    let uv = geometry.attributes.uv;
    const hadUV = !!uv;
    if (!uv || uv.count !== count) {
      uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
      geometry.setAttribute('uv', uv);
    }

    const params = geometry.parameters || {};
    const type = geometry.type || '';
    const isCylinder =
      type === 'CylinderGeometry' ||
      type === 'ConeGeometry' ||
      params.radiusBottom !== undefined ||
      (params.radius !== undefined && params.height !== undefined);

    if (isCylinder && hadUV) {
      const rTop = params.radiusTop !== undefined ? params.radiusTop : (params.radius !== undefined ? params.radius : spanX * 0.5);
      const rBot = params.radiusBottom !== undefined ? params.radiusBottom : rTop;
      const rAvg = Math.max(0.05, (rTop + rBot) * 0.5);
      const circum = 2 * Math.PI * rAvg;
      const hWorld = params.height !== undefined ? params.height : spanY;
      const uScale = circum / tile;
      const vScale = hWorld / tile;

      for (let i = 0; i < count; i++) {
        const ny = nor ? Math.abs(nor.getY(i)) : 0;
        if (ny > 0.78) {
          // End caps: planar world-space UVs
          const px = pos.getX(i);
          const pz = pos.getZ(i);
          uv.setXY(i, (px - minX) / tile, (pz - minZ) / tile);
        } else {
          // Curved side wall: rescale seamless cylindrical wrap by world circumference & height
          uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
        }
      }
      uv.needsUpdate = true;
      return geometry;
    }

    const isBoxOrPlane =
      type === 'BoxGeometry' ||
      type === 'PlaneGeometry' ||
      !geometry.index;

    if (isBoxOrPlane && nor) {
      // Corner-continuous triplanar world-meter UVs: horizontal courses stay level across all 4 walls
      for (let i = 0; i < count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const nx = nor.getX(i);
        const ny = nor.getY(i);
        const nz = nor.getZ(i);
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const az = Math.abs(nz);

        let u = 0;
        let v = 0;
        if (ay >= ax && ay >= az) {
          // Horizontal top / bottom plane
          u = (px - minX) / tile;
          v = (ny >= 0 ? (maxZ - pz) : (pz - minZ)) / tile;
        } else if (az >= ax) {
          // Front (+Z) or Back (-Z) vertical face
          u = (nz >= 0 ? (px - minX) : (spanX + spanZ + (maxX - px))) / tile;
          v = (py - minY) / tile;
        } else {
          // Right (+X) or Left (-X) vertical face
          u = (nx >= 0 ? (spanX + (maxZ - pz)) : (2 * spanX + spanZ + (pz - minZ))) / tile;
          v = (py - minY) / tile;
        }
        uv.setXY(i, u, v);
      }
      uv.needsUpdate = true;
      return geometry;
    }

    // Fallback for indexed smooth curved meshes: scale existing UVs by world bounding extents
    if (hadUV) {
      const horizSpan = Math.max(spanX, spanZ);
      const vertSpan = spanY > 1e-3 ? spanY : Math.min(spanX, spanZ);
      const su = Math.max(0.1, horizSpan / tile);
      const sv = Math.max(0.1, vertSpan / tile);
      for (let i = 0; i < count; i++) {
        uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      }
    } else {
      for (let i = 0; i < count; i++) {
        uv.setXY(i, (pos.getX(i) - minX) / tile, (pos.getZ(i) - minZ) / tile);
      }
    }
    uv.needsUpdate = true;
  } catch (e) {
    /* never throw on exotic geometry */
  }
  return geometry;
}
