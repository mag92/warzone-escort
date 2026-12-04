// props.js (setLOL) — real-asset props.  makeProp(kind) keeps the original kinds + footprints; visuals are now
//  * CC0 glTF props (assets/models/props/*.glb, prepared by preload() in props_core.js) where a model exists,
//  * procedural PBR (surfaces.js getPBR + bevelled boxes, rivets, seams, real tyres) for tram / convoy / loader / gate / door / beacon.
// Everything falls back gracefully: no model -> procedural, no PBR -> plain standard materials.  Nothing here throws.
import * as THREE from 'three';
import {
  TPL, STATE, loadModels, EXT, glowMat, bakeSpecs, procGroup, cachedProc, Batch, modelGroup, mulberry, warn, sandbagSpecs, rubbleSpecs
} from './props_core.js';

export { makeSetDressing } from './props_world.js';

export const PROP_KINDS = [
  'block', 'tram', 'door', 'gate', 'convoy', 'beacon', 'ammo', 'kit', 'loader', 'rubble', 'sandbags', 'barrels', 'lamppost', 'wall',
  'floodlight', 'debris', 'hedgehog', 'burning_barrel', 'sleeper', 'kiosk', 'tower', 'radio',
  // extra kinds (setLOL)
  'generator', 'jerrycans', 'tyres', 'car', 'trash', 'handtruck', 'crates', 'fence', 'pole', 'cement', 'propane'
];

export async function preload() {
  try { await loadModels(); } catch (e) { warn('preload failed', e && e.message); }
  return { ok: STATE.glbOk, failed: STATE.glbFail, facades: STATE.facadeOk };
}
export function propStats() { return { models: STATE.glbOk, failed: STATE.glbFail, facades: STATE.facadeOk, templates: [...TPL.keys()] }; }

const L = (r, g, b) => [r, g, b];
const hasTpl = (n) => TPL.has(n);

function addModel(root, name, x = 0, y = 0, z = 0, ry = 0, s = 1, opts = {}) {
  const g = modelGroup(name, opts); if (!g) return null;
  g.position.set(x, y, z); g.rotation.set(opts.rx || 0, ry, opts.rz || 0); g.scale.setScalar(s);
  root.add(g); return g;
}
function addProc(root, key, builder, opts) {
  const geos = cachedProc(key, builder);
  const g = procGroup(geos, opts); root.add(g); return g;
}
function addParts(root, key, builder, opts = {}) {
  const parts = cachedProc(key, builder);
  const g = new THREE.Group();
  for (const p of parts) {
    const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = opts.cast !== false && !p.mat.transparent; m.receiveShadow = true; g.add(m);
  }
  root.add(g); return g;
}

// ===================================================================================== spec builders
function rivetRow(s, x, y, z0, z1, step, axis = 'z', c = 0x55585c, size = 0.045) {
  for (let t = z0; t <= z1 + 1e-6; t += step) s.push(axis === 'z' ? { t: 'box', m: 'steel', x, y, z: t, sx: 0.05, sy: size, sz: size, c } : { t: 'box', m: 'steel', x: t, y, z: x, sx: size, sy: size, sz: 0.05, c });
}

function tramSpecs() {
  const s = [];
  const body = L(0.66, 0.27, 0.2); const cream = L(0.8, 0.74, 0.6); const roof = L(0.34, 0.36, 0.35);
  // undercarriage + bogies
  s.push({ t: 'rbox', m: 'rustD', x: 0, y: 0.34, z: 0, sx: 3.4, sy: 0.28, sz: 8.5, r: 0.04, c: L(0.55, 0.5, 0.48) });
  for (const z of [-2.6, 2.6]) {
    s.push({ t: 'rbox', m: 'steel', x: 0, y: 0.26, z, sx: 3.6, sy: 0.32, sz: 1.9, r: 0.05, c: 0x1c1c1e });
    for (const x of [-1.6, 1.6]) for (const dz of [-0.55, 0.55]) {
      s.push({ t: 'cyl', m: 'steel', x, y: 0.3, z: z + dz, rz: Math.PI / 2, sx: 0.6, sy: 0.16, sz: 0.6, c: 0x2a2a2d });
      s.push({ t: 'cyl', m: 'rustD', x: x * 1.04, y: 0.3, z: z + dz, rz: Math.PI / 2, sx: 0.3, sy: 0.18, sz: 0.3, c: L(0.6, 0.5, 0.45) });
    }
  }
  for (const z of [-4.42, 4.42]) s.push({ t: 'rbox', m: 'steel', x: 0, y: 0.42, z, sx: 3.7, sy: 0.24, sz: 0.2, r: 0.04, c: 0x5a5d62 });
  // hull (solid to y=1.48), livery belt
  s.push({ t: 'rbox', m: 'rustM', x: 0, y: 0.96, z: 0, sx: 3.94, sy: 1.04, sz: 8.88, r: 0.05, c: body });
  s.push({ t: 'rbox', m: 'crack', x: 0, y: 1.44, z: 0, sx: 3.98, sy: 0.14, sz: 8.92, r: 0.03, c: cream });
  s.push({ t: 'rbox', m: 'crack', x: 0, y: 0.5, z: 0, sx: 3.98, sy: 0.1, sz: 8.92, r: 0.03, c: cream });
  // panel seams + sliding door panels + rivets
  for (const sx of [-1, 1]) {
    for (const z of [-3.3, -1.1, 1.1, 3.3]) s.push({ t: 'box', m: 'steel', x: sx * 1.985, y: 0.96, z, sx: 0.035, sy: 0.92, sz: 0.04, c: 0x1c1b1b });
    for (const z of [-2.2, 2.2]) {
      s.push({ t: 'rbox', m: 'rustM', x: sx * 1.99, y: 0.96, z, sx: 0.05, sy: 0.9, sz: 1.5, r: 0.015, c: L(0.5, 0.22, 0.18) });
      s.push({ t: 'box', m: 'steel', x: sx * 2.03, y: 1.0, z: z - 0.62, sx: 0.04, sy: 0.4, sz: 0.04, c: 0x77797c });
    }
    rivetRow(s, sx * 1.98, 1.35, -4.2, 4.2, 0.4);
    rivetRow(s, sx * 1.98, 0.6, -4.2, 4.2, 0.4);
  }
  // interior floor + bench seats (visible through window bays)
  s.push({ t: 'box', m: 'concDk', x: 0, y: 0.56, z: 0, sx: 3.5, sy: 0.12, sz: 8.2, c: L(0.4, 0.38, 0.36) });
  for (const x of [-1.35, 1.35]) s.push({ t: 'rbox', m: 'cloth', x, y: 0.92, z: 0, sx: 0.55, sy: 0.32, sz: 6.8, r: 0.05, c: 0x3a2f27 });
  // corner pillars + window mullions
  for (const x of [-1.84, 1.84]) for (const z of [-4.2, 4.2]) s.push({ t: 'rbox', m: 'crack', x, y: 2.0, z, sx: 0.26, sy: 1.04, sz: 0.48, r: 0.03, c: cream });
  for (const z of [-4.34, 4.34]) s.push({ t: 'rbox', m: 'crack', x: 0, y: 2.0, z, sx: 0.34, sy: 1.04, sz: 0.22, r: 0.03, c: cream });
  for (const z of [-4.46, 4.46]) s.push({ t: 'cyl', m: 'steel', x: 0, y: 0.92, z, rx: Math.PI / 2, sx: 0.42, sy: 0.14, sz: 0.42, c: 0x222225 });
  for (const z of [-2.4, -0.8, 0.8, 2.4]) for (const x of [-1.86, 1.86]) s.push({ t: 'rbox', m: 'rustM', x, y: 2.0, z, sx: 0.2, sy: 1.04, sz: 0.22, r: 0.02, c: L(0.55, 0.28, 0.22) });
  // roof shell, clerestory, ribs, AC units, pantograph
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 2.62, z: 0, sx: 3.92, sy: 0.24, sz: 8.84, r: 0.05, c: roof });
  s.push({ t: 'rbox', m: 'rustD', x: 0, y: 2.80, z: 0, sx: 2.65, sy: 0.16, sz: 7.4, r: 0.04, c: L(0.55, 0.45, 0.4) });
  for (let z = -3.6; z <= 3.6; z += 1.2) s.push({ t: 'box', m: 'steel', x: 0, y: 2.9, z, sx: 2.7, sy: 0.05, sz: 0.1, c: 0x2a2a2c });
  s.push({ t: 'rbox', m: 'iron', x: -0.7, y: 2.93, z: 2.4, sx: 1.1, sy: 0.22, sz: 1.5, r: 0.04, c: L(0.5, 0.52, 0.5) });
  s.push({ t: 'rbox', m: 'iron', x: 0.55, y: 2.92, z: -2.9, ry: 0.12, sx: 1.0, sy: 0.2, sz: 1.3, r: 0.04, c: L(0.45, 0.46, 0.44) });
  s.push({ t: 'box', m: 'rustD', x: 0, y: 2.93, z: -1.0, rz: 0.08, sx: 1.7, sy: 0.07, sz: 1.5, c: L(0.5, 0.4, 0.35) });
  s.push({ t: 'box', m: 'steel', x: 0.1, y: 2.99, z: -0.2, rx: 0.22, rz: -0.14, sx: 1.5, sy: 0.05, sz: 0.1, c: 0x6b4a32 });
  s.push({ t: 'box', m: 'steel', x: 0.2, y: 2.97, z: -0.9, rx: -0.5, sx: 0.06, sy: 0.05, sz: 1.4, c: 0x3a3a3c });
  // glass shards + hanging cables
  for (const z of [-3.3, -1.6, 1.6, 3.3]) {
    s.push({ t: 'box', m: 'glass', x: -1.88, y: 1.62, z: z - 0.35, rx: 0.4, sx: 0.04, sy: 0.28, sz: 0.3, c: 0x7aa4ae });
    s.push({ t: 'box', m: 'glass', x: 1.88, y: 2.34, z: z + 0.3, rx: -0.35, sx: 0.04, sy: 0.25, sz: 0.28, c: 0x7aa4ae });
  }
  s.push({ t: 'cyl6', m: 'rubber', x: -0.6, y: 2.1, z: -1.5, rz: 0.25, sx: 0.04, sy: 0.9, sz: 0.04, c: 0x151517 });
  s.push({ t: 'cyl6', m: 'rubber', x: 0.7, y: 2.05, z: 1.9, rz: -0.3, sx: 0.04, sy: 1.0, sz: 0.04, c: 0x151517 });
  s.push({ t: 'cyl6', m: 'rubber', x: 0.1, y: 2.2, z: 3.4, rz: 0.1, sx: 0.035, sy: 0.7, sz: 0.035, c: 0x151517 });
  s.push({ t: 'rbox', m: 'burned', x: 1.2, y: 2.52, z: 0.8, ry: 0.1, sx: 1.2, sy: 0.12, sz: 2.4, r: 0.03, c: L(0.3, 0.28, 0.27) });
  return s;
}

function convoyBatch() {
  const b = new Batch(0, 0);
  const olive = L(0.42, 0.46, 0.43); const olive2 = L(0.34, 0.38, 0.36); const dk = L(0.22, 0.24, 0.24);
  const s = [];
  // chassis & bumpers
  s.push({ t: 'rbox', m: 'rustD', x: 0, y: 0.68, z: 0, sx: 3.1, sy: 0.46, sz: 6.6, r: 0.05, c: L(0.5, 0.48, 0.47) });
  s.push({ t: 'rbox', m: 'steel', x: 0, y: 0.58, z: 3.36, sx: 3.35, sy: 0.36, sz: 0.26, r: 0.05, c: 0x5c6167 });
  s.push({ t: 'rbox', m: 'steel', x: 0, y: 0.6, z: -3.36, sx: 3.2, sy: 0.3, sz: 0.2, r: 0.04, c: 0x4a4e53 });
  // cargo box (rear, -Z) + roof + armour ribs
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.86, z: -1.0, sx: 3.38, sy: 1.76, sz: 4.5, r: 0.06, c: olive });
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 2.76, z: -1.0, sx: 3.1, sy: 0.16, sz: 4.2, r: 0.05, c: olive2 });
  for (const sx of [-1, 1]) {
    for (const z of [-2.7, -1.6, -0.5, 0.6]) s.push({ t: 'rbox', m: 'rustD', x: sx * 1.7, y: 1.86, z, sx: 0.07, sy: 1.5, sz: 0.1, r: 0.015, c: L(0.42, 0.4, 0.38) });
    rivetRow(s, sx * 1.72, 1.16, -3.0, 1.0, 0.3, 'z', 0x303337, 0.05);
    rivetRow(s, sx * 1.72, 2.55, -3.0, 1.0, 0.3, 'z', 0x303337, 0.05);
    s.push({ t: 'box', m: 'glow:cyan', x: sx * 1.72, y: 2.12, z: -1.0, sx: 0.05, sy: 0.14, sz: 3.2, c: 0xffffff });
    s.push({ t: 'rbox', m: 'iron', x: sx * 1.74, y: 1.75, z: -0.9, sx: 0.06, sy: 0.9, sz: 1.2, r: 0.015, c: dk }); // hatch panel
    s.push({ t: 'box', m: 'steel', x: sx * 1.79, y: 1.8, z: -0.45, sx: 0.04, sy: 0.4, sz: 0.04, c: 0x777a7e });
  }
  // rear doors + roof hatch + comms crate + antenna
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.8, z: -3.27, sx: 2.8, sy: 1.4, sz: 0.06, r: 0.015, c: dk });
  s.push({ t: 'box', m: 'steel', x: 0, y: 1.8, z: -3.31, sx: 0.04, sy: 1.4, sz: 0.04, c: 0x2c2f32 });
  s.push({ t: 'rbox', m: 'iron', x: 0.7, y: 2.9, z: -2.0, sx: 0.9, sy: 0.12, sz: 0.9, r: 0.03, c: dk });
  s.push({ t: 'rbox', m: 'iron', x: -0.7, y: 2.9, z: -0.4, sx: 1.1, sy: 0.28, sz: 1.4, r: 0.04, c: L(0.3, 0.33, 0.28) });
  s.push({ t: 'cyl6', m: 'steel', x: -1.2, y: 3.15, z: -0.1, sx: 0.04, sy: 0.5, sz: 0.04, c: 0x23262a });
  // cab (+Z): body, sloped hood, windshield, mirrors
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.64, z: 2.05, sx: 3.22, sy: 1.5, sz: 1.85, r: 0.07, c: olive });
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.2, z: 3.0, rx: 0.2, sx: 3.08, sy: 0.74, sz: 0.95, r: 0.06, c: olive2 });
  s.push({ t: 'rbox', m: 'glass', x: 0, y: 2.0, z: 2.98, rx: -0.3, sx: 2.5, sy: 0.5, sz: 0.1, r: 0.02, c: 0x0b1316 });
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 2.34, z: 2.95, rx: -0.3, sx: 2.8, sy: 0.1, sz: 0.3, r: 0.02, c: dk });
  for (const sx of [-1, 1]) {
    s.push({ t: 'rbox', m: 'glass', x: sx * 1.62, y: 1.95, z: 2.2, sx: 0.06, sy: 0.55, sz: 0.95, r: 0.02, c: 0x0b1316 });
    s.push({ t: 'rbox', m: 'steel', x: sx * 1.85, y: 1.75, z: 3.05, sx: 0.12, sy: 0.4, sz: 0.2, r: 0.02, c: 0x232629 });
    s.push({ t: 'rbox', m: 'steel', x: sx * 1.2, y: 1.12, z: 3.5, sx: 0.5, sy: 0.18, sz: 0.1, r: 0.02, c: 0x1b1d20 });
    s.push({ t: 'box', m: 'glow:cyan', x: sx * 1.2, y: 1.12, z: 3.56, sx: 0.4, sy: 0.12, sz: 0.04, c: 0xffffff });
    s.push({ t: 'rbox', m: 'rustD', x: sx * 1.0, y: 0.62, z: 3.42, sx: 0.5, sy: 0.12, sz: 0.1, r: 0.02, c: L(0.5, 0.5, 0.5) });
  }
  s.push({ t: 'box', m: 'steel', x: 0, y: 1.1, z: 3.52, sx: 1.4, sy: 0.4, sz: 0.04, c: 0x16181a }); // grille
  for (let x = -0.6; x <= 0.61; x += 0.2) s.push({ t: 'box', m: 'steel', x, y: 1.1, z: 3.55, sx: 0.04, sy: 0.4, sz: 0.04, c: 0x5a5e63 });
  // cyan roof lightbar
  s.push({ t: 'rbox', m: 'steel', x: 0, y: 2.55, z: 2.15, sx: 2.2, sy: 0.12, sz: 0.46, r: 0.03, c: 0x1a1c1f });
  s.push({ t: 'box', m: 'glow:cyan', x: 0, y: 2.64, z: 2.15, sx: 2.1, sy: 0.12, sz: 0.38, c: 0xffffff });
  // fender arches over the 3 axles
  for (const sx of [-1, 1]) for (const z of [-2.25, -0.25, 2.05]) s.push({ t: 'rbox', m: 'rustD', x: sx * 1.58, y: 1.13, z, sx: 0.36, sy: 0.12, sz: 1.25, r: 0.04, c: L(0.4, 0.4, 0.4) });
  b.specs(s, { aoH: 1.4, ao0: 0.66 });
  // real tyres (old_tyre x2.0) + hubs
  const hubs = [];
  for (const z of [-2.25, -0.25, 2.05]) for (const sx of [-1, 1]) {
    b.model('wheel', sx * 1.5, 0.6, z, 0, 1);
    hubs.push({ t: 'cyl', m: 'steel', x: sx * 1.63, y: 0.6, z, rz: Math.PI / 2, sx: 0.58, sy: 0.07, sz: 0.58, c: 0x3d4045 });
    hubs.push({ t: 'cyl', m: 'steel', x: sx * 1.68, y: 0.6, z, rz: Math.PI / 2, sx: 0.2, sy: 0.07, sz: 0.2, c: 0x8d9094 });
  }
  b.specs(hubs, { ao0: 1 });
  return b;
}

function beaconSpecs() {
  const s = [];
  s.push({ t: 'cyl', m: 'concDk', x: 0, y: 0.25, z: 0, sx: 1.75, sy: 0.5, sz: 1.75, c: L(0.5, 0.48, 0.46) });
  s.push({ t: 'cyl', m: 'iron', x: 0, y: 0.68, z: 0, sx: 1.1, sy: 0.42, sz: 1.1, c: L(0.4, 0.42, 0.42) });
  for (const [x, z, rx, rz] of [[-0.85, 0, 0, 0.35], [0.85, 0, 0, -0.35], [0, -0.85, -0.35, 0], [0, 0.85, 0.35, 0]]) {
    s.push({ t: 'rbox', m: 'paint', x, y: 0.28, z, rx, rz, sx: x ? 0.75 : 0.32, sy: 0.22, sz: z ? 0.75 : 0.32, r: 0.04, c: 0xd99122 });
  }
  for (const y of [1.9, 3.3, 4.6]) s.push({ t: 'cyl', m: 'steel', x: 0, y, z: 0, sx: 0.82 - (y - 1.9) * 0.06, sy: 0.18, sz: 0.82 - (y - 1.9) * 0.06, c: 0x2c2f33 });
  for (let a = 0; a < 6; a++) s.push({ t: 'box', m: 'steel', x: Math.cos(a * 1.047) * 0.34, y: 0.8, z: Math.sin(a * 1.047) * 0.34, sx: 0.05, sy: 0.12, sz: 0.05, c: 0x7a7d80 });
  s.push({ t: 'cyl6', m: 'glow:cyan', x: 0, y: 2.95, z: 0, sx: 0.48, sy: 4.3, sz: 0.48, c: 0xffffff });
  s.push({ t: 'octa', m: 'glow:cyan', x: 0, y: 5.45, z: 0, sx: 0.85, sy: 1.1, sz: 0.85, c: 0xffffff });
  return s;
}

function loaderSpecs() {
  const s = [];
  const hull = L(0.4, 0.42, 0.41); const pod = L(0.62, 0.42, 0.26); const rustc = L(0.5, 0.36, 0.3);
  s.push({ t: 'cyl', m: 'steel', x: 0, y: 1.05, z: 0, sx: 2.5, sy: 0.62, sz: 2.5, c: 0x2a2c30 });
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.95, z: -0.22, sx: 2.55, sy: 1.45, sz: 2.45, r: 0.08, c: hull });
  s.push({ t: 'rbox', m: 'rustD', x: 0, y: 2.02, z: -1.45, rx: -0.24, sx: 2.1, sy: 1.25, sz: 0.85, r: 0.06, c: rustc });
  for (const sx of [-1, 1]) {
    s.push({ t: 'rbox', m: 'rustM', x: sx * 1.42, y: 2.12, z: 0.35, sx: 0.92, sy: 1.38, sz: 2.35, r: 0.08, c: pod });
    s.push({ t: 'rbox', m: 'paint', x: sx * 1.42, y: 2.10, z: 1.54, sx: 0.78, sy: 0.42, sz: 0.08, r: 0.02, c: 0xd9a21e });
    for (let i = 0; i < 3; i++) s.push({ t: 'box', m: 'paint', x: sx * (1.42 - 0.28 + i * 0.28), y: 2.10, z: 1.585, rz: 0.6, sx: 0.1, sy: 0.46, sz: 0.02, c: 0x16161a });
    s.push({ t: 'cyl', m: 'steel', x: sx * 1.42, y: 2.5, z: 1.5, rx: Math.PI / 2, sx: 0.5, sy: 0.4, sz: 0.5, c: 0x1c1e22 });
    for (let k = 0; k < 4; k++) s.push({ t: 'box', m: 'steel', x: sx * 1.9, y: 1.7 + k * 0.17, z: 0.35, sx: 0.04, sy: 0.06, sz: 1.3, c: 0x1a1b1d });
    rivetRow(s, sx * 1.89, 2.75, -0.6, 1.2, 0.3, 'z', 0x2a2b2e, 0.06);
    s.push({ t: 'cyl', m: 'steel', x: sx * 1.2, y: 3.0, z: -1.0, sx: 0.28, sy: 0.5, sz: 0.28, c: 0x25272b });
    s.push({ t: 'cyl', m: 'burned', x: sx * 1.2, y: 3.26, z: -1.0, sx: 0.34, sy: 0.08, sz: 0.34, c: L(0.3, 0.28, 0.27) });
  }
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 2.92, z: 0.45, rx: 0.12, sx: 2.45, sy: 0.36, sz: 2.15, r: 0.07, c: L(0.3, 0.32, 0.32) });
  s.push({ t: 'rbox', m: 'steel', x: 0, y: 1.20, z: 1.15, sx: 1.95, sy: 0.28, sz: 1.15, r: 0.05, c: 0x2e3135 });
  s.push({ t: 'cyl', m: 'steel', x: -0.55, y: 3.24, z: -0.25, rx: 0.35, sx: 0.75, sy: 0.14, sz: 0.75, c: 0x65696f });
  // battery cage: collars + uprights (the battery mesh itself is a separate named child)
  for (const y of [1.36, 2.48]) s.push({ t: 'cyl', m: 'steel', x: 0, y, z: 1.52, sx: 1.32, sy: 0.1, sz: 1.32, c: 0x24262a });
  for (const [x, z] of [[-0.62, 1.1], [0.62, 1.1], [-0.7, 1.52], [0.7, 1.52]]) s.push({ t: 'rbox', m: 'steel', x, y: 1.92, z, sx: 0.09, sy: 1.2, sz: 0.09, r: 0.015, c: 0x2a2c30 });
  for (const sx of [-1, 1]) s.push({ t: 'cyl', m: 'glow:amber', x: sx * 0.95, y: 3.22, z: 1.15, sx: 0.16, sy: 0.14, sz: 0.16, c: 0xffffff });
  s.push({ t: 'cyl6', m: 'rubber', x: 0.9, y: 1.85, z: 1.55, rz: 0.3, sx: 0.07, sy: 1.0, sz: 0.07, c: 0x141416 });
  s.push({ t: 'cyl6', m: 'rubber', x: -0.95, y: 1.7, z: 1.6, rz: -0.25, sx: 0.06, sy: 0.9, sz: 0.06, c: 0x141416 });
  // 4 splayed legs
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    s.push({ t: 'rbox', m: 'rustD', x: sx * 1.15, y: 0.88, z: sz * 1.05, rz: sx * 0.42, rx: -sz * 0.25, sx: 0.55, sy: 0.95, sz: 0.55, r: 0.06, c: L(0.52, 0.4, 0.34) });
    s.push({ t: 'rbox', m: 'iron', x: sx * 1.52, y: 0.44, z: sz * 1.36, sx: 0.58, sy: 0.72, sz: 0.62, r: 0.06, c: L(0.36, 0.38, 0.38) });
    s.push({ t: 'rbox', m: 'steel', x: sx * 1.55, y: 0.10, z: sz * 1.40, sx: 0.76, sy: 0.2, sz: 0.8, r: 0.04, c: 0x2a2c30 });
    s.push({ t: 'cyl', m: 'steel', x: sx * 1.34, y: 0.8, z: sz * 1.22, rz: Math.PI / 2, sx: 0.2, sy: 0.4, sz: 0.2, c: 0x4a4e53 });
  }
  return s;
}
const LOADER_BATTERY_GEO = new THREE.CylinderGeometry(0.56, 0.56, 1.18, 14);

function doorSpecs() {
  const s = [];
  const stl = L(0.36, 0.38, 0.38);
  s.push({ t: 'box', m: 'steel', x: 0, y: 1.55, z: 0, sx: 0.72, sy: 3.1, sz: 2.5, c: 0x09090b });
  for (const z of [-1.48, 1.48]) {
    s.push({ t: 'rbox', m: 'iron', x: 0, y: 1.75, z, sx: 1.08, sy: 3.5, sz: 0.48, r: 0.06, c: stl });
    for (const y of [0.5, 1.1, 1.7, 2.3, 2.9]) {
      s.push({ t: 'box', m: 'steel', x: 0.56, y, z: z - 0.18, sx: 0.04, sy: 0.05, sz: 0.05, c: 0x6a6d70 });
      s.push({ t: 'box', m: 'steel', x: -0.56, y, z: z - 0.18, sx: 0.04, sy: 0.05, sz: 0.05, c: 0x6a6d70 });
    }
  }
  s.push({ t: 'rbox', m: 'concDk', x: 0, y: 3.42, z: 0, sx: 1.18, sy: 0.56, sz: 3.56, r: 0.06, c: L(0.5, 0.48, 0.46) });
  for (const sx of [-1, 1]) {
    s.push({ t: 'rbox', m: 'paint', x: sx * 0.6, y: 3.18, z: 0, sx: 0.05, sy: 0.16, sz: 2.9, r: 0.01, c: 0xd99122 });
    for (let i = -4; i <= 4; i++) s.push({ t: 'box', m: 'paint', x: sx * 0.63, y: 3.18, z: i * 0.32, sx: 0.03, sy: 0.17, sz: 0.14, c: 0x18181b });
  }
  s.push({ t: 'rbox', m: 'steel', x: 0, y: 3.74, z: 0, sx: 0.65, sy: 0.12, sz: 0.75, r: 0.02, c: 0x2a2c30 });
  for (const z of [-0.3, 0.3]) s.push({ t: 'box', m: 'steel', x: 0, y: 3.96, z, sx: 0.5, sy: 0.4, sz: 0.04, c: 0x35383c });
  s.push({ t: 'rbox', m: 'concDk', x: 0, y: 0.05, z: 0, sx: 1.5, sy: 0.1, sz: 3.9, r: 0.02, c: L(0.45, 0.43, 0.41) });
  return s;
}

function gateSpecs() {
  const s = [];
  const stl = L(0.36, 0.38, 0.38);
  for (const x of [-4.2, 4.2]) {
    s.push({ t: 'rbox', m: 'concDk', x, y: 0.45, z: 0, sx: 1.45, sy: 0.9, sz: 1.5, r: 0.06, c: L(0.55, 0.53, 0.5) });
    s.push({ t: 'rbox', m: 'iron', x, y: 2.65, z: 0, sx: 1.18, sy: 4.3, sz: 1.18, r: 0.07, c: stl });
    s.push({ t: 'rbox', m: 'paint', x, y: 1.05, z: 0, sx: 1.26, sy: 0.28, sz: 1.26, r: 0.02, c: 0xd99122 });
    for (let i = -2; i <= 2; i++) { s.push({ t: 'box', m: 'paint', x: x + i * 0.22, y: 1.05, z: 0.64, sx: 0.12, sy: 0.3, sz: 0.04, c: 0x18181b }); s.push({ t: 'box', m: 'paint', x: x + i * 0.22, y: 1.05, z: -0.64, sx: 0.12, sy: 0.3, sz: 0.04, c: 0x18181b }); }
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) for (const y of [2.2, 3.0, 3.8]) s.push({ t: 'box', m: 'steel', x: x + dx, y, z: dz, sx: dx ? 0.05 : 0.06, sy: 0.06, sz: dz ? 0.05 : 0.06, c: 0x707378 });
    s.push({ t: 'rbox', m: 'steel', x, y: 4.9, z: 0, sx: 1.4, sy: 0.12, sz: 1.4, r: 0.02, c: 0x2a2c30 });
  }
  for (const sx of [-1, 1]) s.push({ t: 'rbox', m: 'iron', x: sx * 3.25, y: 4.05, z: 0, rz: sx * -0.65, sx: 1.35, sy: 0.28, sz: 0.7, r: 0.04, c: L(0.28, 0.3, 0.3) });
  s.push({ t: 'rbox', m: 'iron', x: 0, y: 4.65, z: 0, sx: 10.2, sy: 0.82, sz: 1.42, r: 0.06, c: L(0.3, 0.32, 0.32) });
  s.push({ t: 'rbox', m: 'rustM', x: 0, y: 5.18, z: 0, sx: 9.8, sy: 0.24, sz: 1.1, r: 0.04, c: L(0.55, 0.36, 0.26) });
  rivetRow(s, 0.0, 4.9, -4.8, 4.8, 0.45, 'x', 0x3a3c40, 0.06);
  s.push({ t: 'box', m: 'steel', x: 0, y: 4.65, z: 0.72, sx: 10.0, sy: 0.05, sz: 0.04, c: 0x151618 });
  for (const x of [-1.8, 1.8]) s.push({ t: 'rbox', m: 'steel', x, y: 4.55, z: 0, sx: 0.9, sy: 0.42, sz: 1.55, r: 0.04, c: 0x16171a });
  for (const [x, ry] of [[-2.6, 0.2], [0.8, -0.2], [3.1, 0.1]]) s.push({ t: 'cyl6', m: 'rubber', x, y: 3.9, z: 0.5, rx: 0.25, ry, sx: 0.05, sy: 1.4, sz: 0.05, c: 0x131315 });
  return s;
}
function gateLightSpecs() {
  return [
    { t: 'box', m: 'glow:amber', x: -1.8, y: 4.55, z: 0, sx: 0.68, sy: 0.22, sz: 1.62, c: 0xffffff },
    { t: 'box', m: 'glow:amber', x: 1.8, y: 4.55, z: 0, sx: 0.68, sy: 0.22, sz: 1.62, c: 0xffffff }
  ];
}

// ===================================================================================== makeProp
export function makeProp(kind = 'rubble') {
  const norm = String(kind || 'rubble').toLowerCase().replace(/[\s-]+/g, '_');
  const root = new THREE.Group();
  root.name = `prop_${norm}`;
  root.userData.kind = norm;
  try { build(norm, root); } catch (e) {
    warn('makeProp failed', norm, e && e.message);
    if (!root.children.length) { try { build('rubble', root); } catch (e2) { /* empty group is acceptable */ } }
  }
  return root;
}

function build(norm, root) {
  switch (norm) {
    case 'block': {
      addParts(root, 'block', () => {
        const b = new Batch(0, 0);
        if (hasTpl('barrier_a')) {
          for (const [x, z, ry] of [[-1.0, 0.58, 0.02], [1.0, 0.58, -0.02], [-1.0, -0.58, Math.PI - 0.02], [1.0, -0.58, Math.PI + 0.025]]) b.model('barrier_a', x, 0, z, ry, 1.3);
        } else {
          b.specs([{ t: 'rbox', m: 'conc', x: 0, y: 0.5, z: 0.55, sx: 3.9, sy: 1.0, sz: 0.7, r: 0.1, c: L(0.9, 0.88, 0.84) }, { t: 'rbox', m: 'conc', x: 0, y: 0.5, z: -0.55, sx: 3.9, sy: 1.0, sz: 0.7, r: 0.1, c: L(0.9, 0.88, 0.84) }]);
        }
        const rs = mulberry(21); const s = [];
        s.push({ t: 'rbox', m: 'concDk', x: 0, y: 0.34, z: 0, sx: 3.9, sy: 0.68, sz: 0.8, r: 0.06, c: L(0.75, 0.72, 0.68) });
        for (let i = 0; i < 8; i++) s.push({ t: rs() > 0.4 ? 'dodeca' : 'octa', m: rs() > 0.5 ? 'rubble' : 'conc', x: (rs() - 0.5) * 3.3, y: 0.68 + rs() * 0.1, z: (rs() - 0.5) * 0.55, rx: rs() * 3, ry: rs() * 3, rz: rs() * 3, sx: 0.34 + rs() * 0.3, sy: 0.2 + rs() * 0.14, sz: 0.34 + rs() * 0.2, c: L(0.7 + rs() * 0.3, 0.68 + rs() * 0.28, 0.62 + rs() * 0.25) });
        for (let i = 0; i < 4; i++) s.push({ t: 'cyl6', m: 'rustD', x: 1.4 + rs() * 0.4, y: 0.82 + rs() * 0.05, z: (rs() - 0.5) * 0.7, rx: (rs() - 0.5) * 0.7, rz: -0.2 - rs() * 0.5, sx: 0.035, sy: 0.3 + rs() * 0.2, sz: 0.035, c: L(0.7, 0.55, 0.45) });
        b.specs(s, { aoH: 0.9, ao0: 0.75 });
        return b.parts();
      });
      break;
    }
    case 'tram': {
      addProc(root, 'tram', () => bakeSpecs(tramSpecs(), { aoH: 1.6, ao0: 0.62 }));
      break;
    }
    case 'door': {
      addProc(root, 'door', () => bakeSpecs(doorSpecs(), { aoH: 1.4, ao0: 0.7 }));
      const lampMat = glowMat('amber').clone();
      const lamp = new THREE.Mesh(cachedProc('door_lamp', () => new THREE.CylinderGeometry(0.22, 0.26, 0.42, 10)), lampMat);
      lamp.name = 'lamp'; lamp.position.set(0, 3.88, 0); root.add(lamp);
      break;
    }
    case 'gate': {
      addProc(root, 'gate', () => bakeSpecs(gateSpecs(), { aoH: 1.6, ao0: 0.65 }));
      const mat = glowMat('amber').clone();
      const m = new THREE.Mesh(cachedProc('gate_light', () => bakeSpecs(gateLightSpecs())['glow:amber']), mat);
      m.name = 'gateLight'; root.add(m);
      break;
    }
    case 'convoy': {
      addParts(root, 'convoy', () => convoyBatch().parts(), {});
      break;
    }
    case 'beacon': {
      addProc(root, 'beacon', () => bakeSpecs(beaconSpecs(), { aoH: 0.8, ao0: 0.7 }));
      break;
    }
    case 'loader': {
      const armor = addProc(root, 'loader', () => bakeSpecs(loaderSpecs(), { aoH: 1.6, ao0: 0.62 }));
      armor.name = 'armor'; armor.traverse((o) => { if (o.isMesh) o.name = 'armor'; });
      const batteryMat = new THREE.MeshStandardMaterial({ color: 0xffbc38, emissive: 0xff7700, emissiveIntensity: 1.4, roughness: 0.22, metalness: 0.1 });
      const battery = new THREE.Mesh(LOADER_BATTERY_GEO, batteryMat);
      battery.name = 'battery'; battery.position.set(0, 1.92, 1.52); root.add(battery);
      break;
    }
    case 'ammo': {
      // ammo cell: small crate + two ammo cans (pickup spins on Y; level.js floats it)
      const g = new THREE.Group(); root.add(g);
      if (hasTpl('crate_wood')) {
        addModel(g, 'crate_wood', 0, 0, 0, 0.1, 0.62);
        if (hasTpl('ammo_can')) addModel(g, 'ammo_can', 0.0, 0.29, 0.02, Math.PI / 2 + 0.2, 1.8);
      } else if (hasTpl('ammo_can')) { addModel(g, 'ammo_can', -0.18, 0, 0, Math.PI / 2, 2.4); addModel(g, 'ammo_can', 0.18, 0, 0, Math.PI / 2, 2.4); }
      else addProc(g, 'ammo_fb', () => bakeSpecs([{ t: 'rbox', m: 'paint', x: 0, y: 0.23, z: 0, sx: 0.76, sy: 0.44, sz: 0.54, r: 0.03, c: 0x4b543b }, { t: 'box', m: 'glow:amber', x: 0, y: 0.3, z: 0, sx: 0.8, sy: 0.1, sz: 0.58, c: 0xffffff }]));
      break;
    }
    case 'kit': {
      const g = new THREE.Group(); root.add(g);
      if (hasTpl('medbox')) { addModel(g, 'medbox', 0, 0.0, 0, 0.0, 1.7); g.rotation.x = 0.45; }
      else addProc(g, 'kit_fb', () => bakeSpecs([{ t: 'rbox', m: 'paint', x: 0, y: 0.22, z: 0, sx: 0.72, sy: 0.42, sz: 0.54, r: 0.04, c: 0xcfd6dc }, { t: 'box', m: 'glow:green', x: 0, y: 0.44, z: 0, sx: 0.32, sy: 0.04, sz: 0.11, c: 0xffffff }, { t: 'box', m: 'glow:green', x: 0, y: 0.44, z: 0, sx: 0.11, sy: 0.04, sz: 0.32, c: 0xffffff }]));
      break;
    }
    case 'floodlight': {
      // aims along +Z (level.js uses lookAt)
      if (hasTpl('floodlight')) {
        addModel(root, 'floodlight', 0, 0, 0, floodFront() > 0 ? 0 : Math.PI, 1.9);
      } else addProc(root, 'flood_fb', () => bakeSpecs([{ t: 'cyl6', m: 'steel', x: 0, y: 1.85, z: 0, sx: 0.11, sy: 3.1, sz: 0.11, c: 0x464b52 }, { t: 'rbox', m: 'paint', x: 0, y: 0.32, z: -0.1, sx: 0.78, sy: 0.52, sz: 0.88, r: 0.04, c: 0xd99122 }, { t: 'box', m: 'glow:cool', x: 0, y: 3.44, z: 0.2, sx: 0.8, sy: 0.22, sz: 0.05, c: 0xffffff }]));
      break;
    }
    case 'sandbags': {
      addProc(root, 'sandbags', () => bakeSpecs(sandbagSpecs(4, 4, 5), { aoH: 0.8, ao0: 0.72 }));
      break;
    }
    case 'barrels': {
      if (hasTpl('barrel_red') && hasTpl('barrel_blue')) {
        addModel(root, 'barrel_red', -0.36, 0, -0.15, 0.4, 1.0);
        addModel(root, 'barrel_blue', 0.32, 0, -0.22, 1.9, 1.0);
        addModel(root, 'barrel_red', 0.05, 0.29, 0.45, 0.4, 1.0, { rz: Math.PI / 2 });
      } else addProc(root, 'barrels_fb', () => bakeSpecs([{ t: 'cyl', m: 'rustD', x: -0.36, y: 0.46, z: -0.15, sx: 0.58, sy: 0.92, sz: 0.58, c: L(0.8, 0.6, 0.5) }, { t: 'cyl', m: 'iron', x: 0.32, y: 0.46, z: -0.22, sx: 0.58, sy: 0.92, sz: 0.58, c: L(0.4, 0.5, 0.55) }]));
      break;
    }
    case 'burning_barrel': {
      if (hasTpl('barrel_stove')) addModel(root, 'barrel_stove', 0, 0, 0, 0, 1.0);
      else addProc(root, 'bb_fb', () => bakeSpecs([{ t: 'cyl', m: 'rustD', x: 0, y: 0.46, z: 0, sx: 0.6, sy: 0.92, sz: 0.6, c: L(0.6, 0.45, 0.4) }]));
      addFire(root, 0, 0.86, 0);
      break;
    }
    case 'lamppost': {
      if (hasTpl('lamp')) addModel(root, 'lamp', 0, 0, 0, -Math.PI / 2, 1.0);
      else addProc(root, 'lamp_fb', () => bakeSpecs([{ t: 'cyl6', m: 'steel', x: 0, y: 2.8, z: 0, sx: 0.16, sy: 4.8, sz: 0.16, c: 0x464b52 }, { t: 'box', m: 'steel', x: 0, y: 5.15, z: 0.55, sx: 0.14, sy: 0.14, sz: 1.25, c: 0x464b52 }, { t: 'box', m: 'glow:warm', x: 0, y: 5.08, z: 1.15, sx: 0.3, sy: 0.09, sz: 0.42, c: 0xffffff }]));
      break;
    }
    case 'wall': {
      addProc(root, 'wall', () => {
        const rs = mulberry(8); const s = [];
        const tn = () => L(0.8 + rs() * 0.2, 0.7 + rs() * 0.2, 0.62 + rs() * 0.2);
        s.push({ t: 'rbox', m: 'brickB', x: 0, y: 0.9, z: 0, sx: 6.0, sy: 1.8, sz: 0.6, r: 0.04, c: tn() });
        s.push({ t: 'rbox', m: 'brickB', x: -1.6, y: 2.3, z: 0, sx: 2.6, sy: 1.0, sz: 0.58, r: 0.04, c: tn() });
        s.push({ t: 'rbox', m: 'brickB', x: 1.7, y: 2.0, z: 0, sx: 1.7, sy: 0.7, sz: 0.58, r: 0.04, c: tn() });
        s.push({ t: 'rbox', m: 'crack', x: -2.85, y: 2.0, z: 0, sx: 0.5, sy: 4.0, sz: 0.88, r: 0.04, c: L(0.8, 0.76, 0.7) });
        s.push({ t: 'rbox', m: 'crack', x: 2.85, y: 1.6, z: 0, sx: 0.5, sy: 3.2, sz: 0.88, r: 0.04, c: L(0.75, 0.72, 0.66) });
        for (let i = 0; i < 5; i++) s.push({ t: 'cyl6', m: 'rustD', x: -2.4 + rs() * 3, y: 3.0 + rs() * 0.4, z: (rs() - 0.5) * 0.3, rx: (rs() - 0.5) * 0.6, rz: (rs() - 0.5) * 0.7, sx: 0.035, sy: 0.6 + rs(), sz: 0.035, c: L(0.7, 0.55, 0.45) });
        for (let i = 0; i < 6; i++) s.push({ t: 'dodeca', m: 'rubble', x: (rs() - 0.5) * 6, y: 0.18, z: 0.5 + rs() * 0.6, sx: 0.4 + rs() * 0.4, sy: 0.28, sz: 0.4, rx: rs() * 3, ry: rs() * 3, c: tn() });
        return bakeSpecs(s, { aoH: 1.6, ao0: 0.7 });
      });
      break;
    }
    case 'hedgehog': {
      addProc(root, 'hedgehog', () => bakeSpecs([
        { t: 'rbox', m: 'rustD', x: 0, y: 0.72, z: 0, rx: 0.78, rz: 0.52, sx: 0.18, sy: 1.85, sz: 0.18, r: 0.02, c: L(0.6, 0.5, 0.45) },
        { t: 'rbox', m: 'rustD', x: 0, y: 0.72, z: 0, rx: -0.78, rz: 0.52, sx: 0.18, sy: 1.85, sz: 0.18, r: 0.02, c: L(0.5, 0.45, 0.42) },
        { t: 'rbox', m: 'rustM', x: 0, y: 0.72, z: 0, rx: 0.15, rz: -0.88, sx: 0.18, sy: 1.85, sz: 0.18, r: 0.02, c: L(0.6, 0.4, 0.3) },
        { t: 'box', m: 'steel', x: 0, y: 0.72, z: 0, sx: 0.28, sy: 0.28, sz: 0.28, c: 0x2c2e31 }
      ], { aoH: 0.8, ao0: 0.7 }));
      break;
    }
    case 'sleeper': {
      addProc(root, 'sleeper', () => bakeSpecs([
        { t: 'rbox', m: 'wood', x: 0, y: 0.06, z: 0, sx: 2.3, sy: 0.12, sz: 0.36, r: 0.03, c: 0x4f3b2a },
        { t: 'box', m: 'glow:cyan', x: -0.95, y: 0.13, z: 0, sx: 0.28, sy: 0.06, sz: 0.24, c: 0xffffff },
        { t: 'box', m: 'glow:cyan', x: 0.95, y: 0.13, z: 0, sx: 0.28, sy: 0.06, sz: 0.24, c: 0xffffff }
      ], { aoH: 0.2, ao0: 0.85 }));
      break;
    }
    case 'kiosk': {
      addProc(root, 'kiosk', () => bakeSpecs([
        { t: 'rbox', m: 'iron', x: 0, y: 0.85, z: 0, rz: 1.25, ry: 0.2, sx: 1.85, sy: 2.35, sz: 1.75, r: 0.07, c: L(0.4, 0.44, 0.44) },
        { t: 'rbox', m: 'rustM', x: 0.65, y: 1.35, z: 0.1, rz: 1.1, ry: 0.2, sx: 0.18, sy: 2.55, sz: 2.05, r: 0.03, c: L(0.62, 0.27, 0.2) },
        { t: 'rbox', m: 'glass', x: -0.35, y: 0.45, z: 0.88, rz: 1.25, ry: 0.2, sx: 0.06, sy: 1.0, sz: 0.8, r: 0.01, c: 0x6f969f },
        { t: 'rbox', m: 'paint', x: -0.2, y: 0.4, z: -0.9, rz: 1.25, ry: 0.2, sx: 0.5, sy: 1.2, sz: 0.1, r: 0.02, c: 0xd99122 }
      ], { aoH: 1.0, ao0: 0.7 }));
      break;
    }
    case 'tower': {
      addProc(root, 'tower', () => {
        const rs = mulberry(15); const s = [];
        s.push({ t: 'rbox', m: 'brickB', x: 0, y: 2.1, z: 0, sx: 3.4, sy: 4.2, sz: 3.4, r: 0.06, c: L(0.9, 0.8, 0.72) });
        s.push({ t: 'rbox', m: 'brickB', x: -0.8, y: 4.55, z: -0.7, sx: 1.6, sy: 1.1, sz: 1.8, r: 0.05, c: L(0.8, 0.7, 0.62) });
        s.push({ t: 'cone', m: 'rustD', x: 0.5, y: 4.4, z: 0.4, rz: 0.35, sx: 0.9, sy: 0.95, sz: 0.9, c: L(0.6, 0.5, 0.45) });
        for (let i = 0; i < 4; i++) s.push({ t: 'box', m: 'steel', x: (i - 1.5) * 0.8, y: 3.3, z: 1.72, sx: 0.5, sy: 0.8, sz: 0.04, c: 0x0d0d0f });
        for (let i = 0; i < 4; i++) s.push({ t: 'cyl6', m: 'rustD', x: (rs() - 0.5) * 3, y: 4.4 + rs() * 0.3, z: (rs() - 0.5) * 3, rx: (rs() - 0.5) * 0.5, rz: (rs() - 0.5) * 0.5, sx: 0.04, sy: 1 + rs(), sz: 0.04, c: L(0.7, 0.55, 0.45) });
        return bakeSpecs(s, { aoH: 2.0, ao0: 0.6 });
      });
      break;
    }
    case 'radio': {
      if (hasTpl('crate_wood')) { addModel(root, 'crate_wood', 0, 0, 0, 0.05, 0.9); addModel(root, 'crate_wood', 0.05, 0.42, 0, 0.2, 0.75); }
      if (hasTpl('radio')) addModel(root, 'radio', -0.05, 0.78, 0.0, 0.25, 1.35); else addProc(root, 'radio_fb', () => bakeSpecs([{ t: 'rbox', m: 'paint', x: 0, y: 1.0, z: 0, sx: 0.7, sy: 0.45, sz: 0.45, r: 0.03, c: 0x4b543b }]));
      addProc(root, 'radio_ant', () => bakeSpecs([{ t: 'cyl6', m: 'steel', x: 0.28, y: 1.85, z: -0.1, sx: 0.025, sy: 1.5, sz: 0.025, c: 0x888e94 }, { t: 'box', m: 'glow:cyan', x: -0.1, y: 1.05, z: 0.3, sx: 0.12, sy: 0.06, sz: 0.02, c: 0xffffff }]));
      break;
    }
    case 'debris': {
      addProc(root, 'debris', () => bakeSpecs([
        { t: 'rbox', m: 'rustD', x: 0, y: 0.14, z: 0, ry: 0.45, rz: 0.08, sx: 1.95, sy: 0.16, sz: 0.22, r: 0.02, c: L(0.65, 0.5, 0.42) },
        ...rubbleSpecs(31, 4, 0.6, 0.7)
      ], { aoH: 0.4, ao0: 0.75 }));
      break;
    }
    case 'generator': { if (!addModel(root, 'generator', 0, 0, 0, 0, 1.4)) build('debris', root); break; }
    case 'jerrycans': {
      addModel(root, 'jerry_red', -0.2, 0, 0, 0.3, 1.2); addModel(root, 'jerry_green', 0.2, 0, 0.05, -0.4, 1.2); addModel(root, 'jerry_red', 0.0, 0, -0.28, 2.4, 1.2);
      if (!root.children.length) build('debris', root);
      break;
    }
    case 'tyres': {
      addModel(root, 'tyre_flat', 0, 0, 0, 0.2, 1.4); addModel(root, 'tyre_flat', 0.04, 0.22, 0, 1.0, 1.4); addModel(root, 'tyre_flat', 0.7, 0, 0.3, 2.0, 1.4);
      if (!root.children.length) build('debris', root);
      break;
    }
    case 'car': { if (!addModel(root, 'car', 0, 0, 0, 0, 1.0)) build('debris', root); break; }
    case 'trash': { addModel(root, 'trash_can', 0, 0, 0, 0, 1.0); addModel(root, 'trash_can_r', 0.7, 0, 0.1, 1, 1.0); if (!root.children.length) build('debris', root); break; }
    case 'handtruck': { if (!addModel(root, 'hand_truck', 0, 0, 0, 0, 1.0)) build('debris', root); break; }
    case 'crates': {
      addModel(root, 'crate_wood', 0, 0, 0, 0.1, 1.2); addModel(root, 'crate_old', 0.1, 0.55, 0, 0.5, 1.4); addModel(root, 'crate_wood', 1.4, 0, 0.2, -0.2, 1.2);
      if (!root.children.length) build('debris', root);
      break;
    }
    case 'fence': { addModel(root, 'fence2', 0, 0, 0, 0, 1.0); addModel(root, 'fence_post', -1.0, 0, 0, 0, 1.0); addModel(root, 'fence_post', 1.0, 0, 0, 0, 1.0); if (!root.children.length) build('debris', root); break; }
    case 'pole': { if (!addModel(root, 'pole', 0, 0, 0, 0, 1.0)) build('debris', root); break; }
    case 'cement': { for (let i = 0; i < 5; i++) addModel(root, 'cement_bag', (i % 3) * 0.5 - 0.5, Math.floor(i / 3) * 0.17, 0.05 * i, 0.3 * i, 1.0); if (!root.children.length) build('debris', root); break; }
    case 'propane': { if (!addModel(root, 'propane', 0, 0, 0, 0, 1.3)) build('debris', root); break; }

    case 'rubble':
    default: {
      addProc(root, 'rubble', () => bakeSpecs(rubbleSpecs(3, 6, 0.7, 0.8), { aoH: 0.5, ao0: 0.72 }));
      break;
    }
  }
}

// +1 when the emissive lenses of the floodlight template face +Z (the game aims props with lookAt => +Z)
let _floodFront = 0;
export function floodFront() {
  if (_floodFront) return _floodFront;
  let front = 1;
  const t = TPL.get('floodlight');
  if (t) for (const p of t.parts) if (p.mat.emissiveIntensity > 2) { p.geo.computeBoundingBox(); const c = (p.geo.boundingBox.min.z + p.geo.boundingBox.max.z) / 2; front = c >= 0 ? 1 : -1; }
  _floodFront = front; return front;
}

// ------------------------------------------------------------------------------------ fire (burning_barrel)
// Uses artistLOL's makeFireSmokeEmitter (vfx.js) when present, else a cheap emissive flame cluster that flickers via userData.update.
function addFire(root, x, y, z) {
  let used = false;
  try {
    const V = EXT.vfx;
    if (V && typeof V.makeFireSmokeEmitter === 'function') {
      const em = V.makeFireSmokeEmitter({ scale: 0.8, smokeCount: 4, flameCount: 2, emberCount: 1 });
      if (em && em.root) {
        em.root.position.set(x, y, z); root.add(em.root);
        root.userData.update = (dt, t) => { try { em.update(dt, t); } catch (e) { /* ignore */ } };
        used = true;
      }
    }
  } catch (e) { warn('fire emitter failed', e && e.message); }
  if (!used) {
    const geo = cachedProc('bb_flame', () => bakeSpecs([
      { t: 'cone', m: 'glow:ember', x: 0, y: 0.32, z: 0, sx: 0.42, sy: 0.7, sz: 0.42, c: 0xffffff },
      { t: 'octa', m: 'glow:amber', x: 0.08, y: 0.18, z: -0.05, sx: 0.36, sy: 0.44, sz: 0.36, c: 0xffffff }
    ]));
    const g = new THREE.Group(); g.position.set(x, y, z);
    for (const k of Object.keys(geo)) { g.add(new THREE.Mesh(geo[k], glowMat(k.slice(5)))); }
    root.add(g);
    root.userData.update = (dt, t) => { const f = 0.9 + 0.12 * Math.sin(t * 17 + x) + 0.08 * Math.sin(t * 29); g.scale.set(f, 0.9 + 0.2 * Math.sin(t * 13), f); };
  }
}
