// humans.js — realistic skinned human characters (real glTF assets) + runtime rig posing.
// Assets (all CC0, see assets/models/CREDITS.md): Grab3D soldier / construction worker / cyborg (decimated to ~17k tris, 1K textures),
// Quaternius P90 rifle. Stand-alone: if loading fails, makeHuman() returns null and callers use the procedural soldier.
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from '../../vendor/jsm/utils/SkeletonUtils.js';

const URL_OF = (f) => new URL('../../assets/models/' + f, import.meta.url).href;
const FILES = { soldier: 'soldier_lo.glb', worker: 'construction-worker.glb', cyborg: 'cyborg.glb', rifle: 'p90.glb' };
const M = {}; // loaded: { key: { scene, animations } }
let ready = false; let counter = 0;

export function humansReady() { return ready; }

export async function preloadHumans() {
  const loader = new GLTFLoader();
  const keys = Object.keys(FILES);
  const res = await Promise.allSettled(keys.map((k) => loader.loadAsync(URL_OF(FILES[k]))));
  res.forEach((r, i) => { if (r.status === 'fulfilled') M[keys[i]] = r.value; else console.warn('[humans] failed', keys[i], r.reason && r.reason.message); });
  ready = !!(M.soldier && M.worker && M.cyborg);
  if (ready) for (const k of ['soldier', 'worker', 'cyborg']) analyse(k);
  return ready;
}

// per-model analysis: find the walk-cycle time with feet together (idle pose) + cached clips
function analyse(key) {
  const g = M[key]; const walk = g.animations.find((a) => /walk/i.test(a.name)); const run = g.animations.find((a) => /run/i.test(a.name));
  const probe = SkeletonUtils.clone(g.scene); const mixer = new THREE.AnimationMixer(probe); const act = mixer.clipAction(walk); act.play();
  let lf = null; let rf = null; probe.traverse((o) => { if (o.name === 'LeftFoot') lf = o; if (o.name === 'RightFoot') rf = o; });
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); let best = 0; let bestScore = 1e9;
  for (let i = 0; i < 40; i++) {
    act.time = (i / 40) * walk.duration; mixer.update(0); probe.updateMatrixWorld(true);
    lf.getWorldPosition(a); rf.getWorldPosition(b);
    const score = Math.abs(a.z - b.z) * 2 + Math.abs(a.y - b.y);
    if (score < bestScore) { bestScore = score; best = i / 40; }
  }
  g.info = { walk, run, idleT: best * walk.duration };
}

// ---------------------------------------------------------------- math helpers (all scratch)
const _v1 = new THREE.Vector3(); const _v2 = new THREE.Vector3(); const _v3 = new THREE.Vector3(); const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(); const _q2 = new THREE.Quaternion(); const _m1 = new THREE.Matrix4();

// rotate `bone` (about its own world position) so the world direction (bone -> childPos) matches `toDir` (world).
function swingBone(bone, fromDir, toDir) {
  _q1.setFromUnitVectors(fromDir, toDir);
  bone.getWorldQuaternion(_q2); _q2.premultiply(_q1);
  if (bone.parent) { bone.parent.getWorldQuaternion(_q1); _q1.invert(); _q2.premultiply(_q1); }
  bone.quaternion.copy(_q2);
  bone.updateMatrixWorld(true);
}

// analytic two-bone IK in world space. A (root joint), B (mid joint), C (end). target/pole world vectors.
function twoBoneIK(A, B, C, target, pole, weight = 1) {
  A.updateWorldMatrix(true, true);
  const pA = A.getWorldPosition(_v1).clone(); const pB = B.getWorldPosition(_v2).clone(); const pC = C.getWorldPosition(_v3).clone();
  const l1 = pA.distanceTo(pB); const l2 = pB.distanceTo(pC);
  const T = _v4.copy(pC).lerp(target, weight).clone();
  let d = pA.distanceTo(T); const dMax = l1 + l2 - 1e-3; const dMin = Math.abs(l1 - l2) + 1e-3;
  d = Math.min(dMax, Math.max(dMin, d));
  const dir = T.clone().sub(pA).normalize();
  const aLen = (l1 * l1 - l2 * l2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - aLen * aLen));
  const pv = pole.clone().sub(pA); const perp = pv.sub(dir.clone().multiplyScalar(pv.dot(dir)));
  if (perp.lengthSq() < 1e-8) perp.set(0, 0, 1); perp.normalize();
  const elbow = pA.clone().addScaledVector(dir, aLen).addScaledVector(perp, h);
  swingBone(A, pB.clone().sub(pA).normalize(), elbow.clone().sub(pA).normalize());
  const pB2 = B.getWorldPosition(new THREE.Vector3()); const pC2 = C.getWorldPosition(new THREE.Vector3());
  swingBone(B, pC2.sub(pB2).normalize(), T.clone().sub(pB2).normalize());
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------- shared gear materials
let rifleMat = null; let cellMat = null; let cellGlow = null;
function getRifleMat() { return rifleMat || (rifleMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.45, metalness: 0.7 })); }
function getCellMats() {
  if (!cellMat) cellMat = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 0.5, metalness: 0.6 });
  if (!cellGlow) cellGlow = new THREE.MeshStandardMaterial({ color: 0x35e8ff, emissive: 0x35e8ff, emissiveIntensity: 2.2, roughness: 0.3 });
  return [cellMat, cellGlow];
}

let rifleGeo = null; let rifleDims = null;
// bake the (skinned) Quaternius gun into ONE static geometry in its bind pose: muzzle -> +Z, centred, ~0.78 m long
function bakeRifle() {
  const g = M.rifle; if (!g) return false;
  const sc = SkeletonUtils.clone(g.scene); sc.updateMatrixWorld(true);
  const pos = []; const idx = []; const v = new THREE.Vector3();
  sc.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.skeleton.update(); const pa = o.geometry.attributes.position; const base = pos.length / 3;
    if (o.geometry.index) { const ia = o.geometry.index; for (let i = 0; i < ia.count; i++) idx.push(base + ia.getX(i)); } else { for (let i = 0; i < pa.count; i++) idx.push(base + i); }
    for (let i = 0; i < pa.count; i++) { o.applyBoneTransform(i, v.fromBufferAttribute(pa, i)); v.applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z); }
  });
  if (!pos.length) return false;
  let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  geo.computeBoundingBox(); const bb = geo.boundingBox; const sz = bb.getSize(new THREE.Vector3()); const c = bb.getCenter(new THREE.Vector3());
  // long axis -> Z
  const axis = sz.x >= sz.z ? 'x' : 'z';
  const k = 0.78 / Math.max(sz.x, sz.z);
  const arr = geo.attributes.position.array;
  for (let i = 0; i < arr.length; i += 3) {
    const x = (arr[i] - c.x) * k; const y = (arr[i + 1] - c.y) * k; const z = (arr[i + 2] - c.z) * k;
    if (axis === 'x') { arr[i] = z; arr[i + 1] = y; arr[i + 2] = x; } else { arr[i] = x; arr[i + 1] = y; arr[i + 2] = z; }
  }
  geo.attributes.position.needsUpdate = true;
  // non-indexed triangles -> flat normals
  geo.computeVertexNormals();
  rifleGeo = geo; return true;
}

function makeRifle() {
  const grp = new THREE.Group(); grp.name = 'rifle';
  if (rifleGeo === null && !bakeRifle()) rifleGeo = false;
  if (!rifleGeo) { grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.7), getRifleMat())); return { root: grp, len: 0.7 }; }
  const m = new THREE.Mesh(rifleGeo, getRifleMat()); m.frustumCulled = false; grp.add(m);
  return { root: grp, len: 0.78 };
}

function makeCellPack() {
  const [dark, glow] = getCellMats(); const g = new THREE.Group(); g.name = 'cellpack';
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.30, 0.12), dark); g.add(body);
  const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 12), glow); cell.rotation.z = Math.PI / 2; cell.position.set(0, 0.0, -0.085); g.add(cell);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.025, 0.145), glow); strip.position.y = 0.19; g.add(strip);
  return g;
}

// ---------------------------------------------------------------- the character factory
// team: 'guardian' (player soldier, camo), 'rookie' (technician w/ glowing ignition cell), 'raider' (hostile: cyborg or dark-camo soldier)
export function makeHuman({ team = 'raider' } = {}) {
  if (!ready) return null;
  const idx = counter++;
  let key = 'soldier'; let tint = null;
  if (team === 'rookie') key = 'worker';
  else if (team === 'raider') { if (idx % 2 === 0) key = 'cyborg'; else { key = 'soldier'; tint = new THREE.Color(1.5, 0.6, 0.4); } }
  const src = M[key]; const info = src.info;
  const model = SkeletonUtils.clone(src.scene);
  const bones = {}; model.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; } });
  if (tint) model.traverse((o) => { if (o.isSkinnedMesh) { o.material = o.material.clone(); o.material.color.copy(tint); o.material.roughness = 0.95; } });
  model.traverse((o) => { if (o.isSkinnedMesh) { const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach((m) => { m.envMapIntensity = 0.6; if (m.normalScale) m.normalScale.set(0.8, 0.8); }); } });

  const root = new THREE.Group(); root.name = 'human-' + team;
  const face = new THREE.Group(); face.rotation.y = Math.PI; root.add(face); // models face +Z, game forward is -Z
  face.add(model);
  const armed = team !== 'rookie';
  const gear = new THREE.Group(); model.add(gear); // NOTE: model has unit scale; Armature child holds the 0.01 scale
  let rifle = null;
  if (armed) { rifle = makeRifle(); gear.add(rifle.root); }
  let pack = null;
  if (team === 'rookie') { pack = makeCellPack(); pack.position.set(0, 1.26, -0.165); gear.add(pack); }

  // hostile marking: glowing red armbands on both upper arms (readable at 25 m, distinct from Rookie's orange vest and cyan HUD)
  if (team === 'raider') {
    const band = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff1a10, emissiveIntensity: 1.8, roughness: 0.5 });
    for (const [bn, cn] of [['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm']]) {
      const b = bones[bn]; const c = bones[cn]; if (!b || !c) continue;
      const dir = c.position.clone(); const len = dir.length(); if (len < 1e-3) continue; dir.normalize();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.062 * 100, 0.058 * 100, 0.07 * 100, 12, 1, true), band);
      ring.position.copy(dir).multiplyScalar(len * 0.42); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); ring.frustumCulled = false; ring.name = 'armband';
      b.add(ring);
    }
  }
  const mixer = new THREE.AnimationMixer(model);
  const walkA = mixer.clipAction(info.walk); const runA = mixer.clipAction(info.run);
  const idleClip = info.walk.clone(); idleClip.name = 'idle'; const idleA = mixer.clipAction(idleClip);
  [walkA, runA, idleA].forEach((a) => { a.play(); a.enabled = true; });

  const st = { cyc: 0, lastPhase: 0, runCyc: 0, hipsRest: bones.Hips ? bones.Hips.position.clone() : null };
  const phaseScale = team === 'guardian' ? 1 / 1.9 : team === 'rookie' ? 1 / 3.2 : 1 / 2.1;
  const speedScale = team === 'rookie' ? 1 / 3.2 : 1;
  const WALK_STRIDE = 1.45; const RUN_STRIDE = 2.9;

  const human = { root, model, bones, mixer, team, parts: {}, isHuman: true, muzzleLocal: new THREE.Vector3(0, 1.33, 0.9) };
  const fwd = new THREE.Vector3(); const pole = new THREE.Vector3(); const tgt = new THREE.Vector3(); const wq = new THREE.Quaternion();

  // rifle aim frame (model-local, +Z forward, +X = character's left)
  const AIM = { pos: new THREE.Vector3(-0.07, 1.36, 0.30), pitch: 0 };
  const LOW = { pos: new THREE.Vector3(-0.10, 1.12, 0.32), pitch: 0.55 };

  human.pose = function pose(o) {
    const speed = (o.speed || 0) * speedScale; const aim = Math.min(1, Math.max(0, o.aim === undefined ? 0 : o.aim));
    const crouch = Math.min(1, Math.max(0, o.crouch || 0)); const flinch = o.flinch || 0;
    // distance travelled -> animation cycle
    let dp = (o.phase || 0) - st.lastPhase; st.lastPhase = o.phase || 0; if (dp < 0 || dp > 5) dp = 0;
    const dist = dp * phaseScale;
    const wRun = smooth(2.4, 4.0, speed);
    const stride = WALK_STRIDE + (RUN_STRIDE - WALK_STRIDE) * wRun;
    st.cyc = (st.cyc + dist / stride) % 1000;
    const moving = smooth(0.08, 0.5, speed);
    const cyc = st.cyc % 1;
    walkA.time = cyc * info.walk.duration; runA.time = cyc * info.run.duration; idleA.time = info.idleT;
    walkA.weight = moving * (1 - wRun); runA.weight = moving * wRun; idleA.weight = 1 - moving;
    mixer.update(0);
    model.updateMatrixWorld(true);
    const H = bones;
    // --- standing idle: pull feet together under the hips (the walk clip has no neutral pose)
    const idleW = 1 - moving;
    if (idleW > 0.02 && crouch < 0.5 && H.Hips && H.LeftUpLeg && H.RightUpLeg && st.hipsRest) {
      H.Hips.position.y += (st.hipsRest.y - H.Hips.position.y) * idleW;
      model.updateMatrixWorld(true);
      const fw = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld); const up = new THREE.Vector3(0, 1, 0).transformDirection(model.matrixWorld);
      const tL = model.localToWorld(new THREE.Vector3(0.12, 0.075, 0.04)); const tR = model.localToWorld(new THREE.Vector3(-0.12, 0.075, -0.03));
      twoBoneIK(H.LeftUpLeg, H.LeftLeg, H.LeftFoot, tL, tL.clone().addScaledVector(fw, 1).addScaledVector(up, 0.6), idleW);
      twoBoneIK(H.RightUpLeg, H.RightLeg, H.RightFoot, tR, tR.clone().addScaledVector(fw, 1).addScaledVector(up, 0.6), idleW);
    }
    // --- crouch / kneel: lower hips and plant feet with leg IK
    if (crouch > 0.02 && H.Hips && H.LeftUpLeg && H.RightUpLeg) {
      const lf = H.LeftFoot.getWorldPosition(new THREE.Vector3()); const rf = H.RightFoot.getWorldPosition(new THREE.Vector3());
      lf.y = Math.max(0.1, lf.y); rf.y = Math.max(0.1, rf.y);
      // kneel: left foot forward, right knee near ground (back foot pulled back)
      const down = 0.40 * crouch;
      const fwdW = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld);
      lf.addScaledVector(fwdW, 0.12 * crouch); rf.addScaledVector(fwdW, -0.15 * crouch);
      const upW = new THREE.Vector3(0, 1, 0).transformDirection(model.matrixWorld);
      H.Hips.position.y -= down * 100; // Hips local space is in cm (armature scale .01)
      model.updateMatrixWorld(true);
      const kneeFwd = lf.clone().addScaledVector(fwdW, 1.0).add(upW.clone().multiplyScalar(0.7));
      twoBoneIK(H.LeftUpLeg, H.LeftLeg, H.LeftFoot, lf, kneeFwd, 1);
      const kneeFwd2 = rf.clone().addScaledVector(fwdW, 0.2).add(upW.clone().multiplyScalar(-0.2));
      twoBoneIK(H.RightUpLeg, H.RightLeg, H.RightFoot, rf, kneeFwd2, 1);
    }
    // --- flinch: lean the upper body back
    if (flinch > 0.01 && H.Spine02) {
      const ax = new THREE.Vector3(1, 0, 0).transformDirection(model.matrixWorld);
      _q1.setFromAxisAngle(ax, -flinch * 0.3); H.Spine02.getWorldQuaternion(_q2); _q2.premultiply(_q1);
      if (H.Spine02.parent) { H.Spine02.parent.getWorldQuaternion(wq).invert(); _q2.premultiply(wq); }
      H.Spine02.quaternion.copy(_q2); model.updateMatrixWorld(true);
    }
    // --- weapon + arms
    if (armed && rifle) {
      const t = aim; const pitch = Math.max(-0.9, Math.min(1.0, o.aimPitch || 0));
      const bob = H.Hips && st.hipsRest ? 0 : 0;
      const hipsY = H.Hips ? H.Hips.getWorldPosition(_v1).y : 0.97; const dy = hipsY - 0.97;
      const px = LOW.pos.x + (AIM.pos.x - LOW.pos.x) * t; const py = LOW.pos.y + (AIM.pos.y - LOW.pos.y) * t + dy * 0.8 + bob;
      const pz = LOW.pos.z + (AIM.pos.z - LOW.pos.z) * t;
      const pr = LOW.pitch + (-pitch * 0.9 - LOW.pitch) * t; // +x rotation points muzzle downward
      rifle.root.position.set(px, py, pz); rifle.root.rotation.set(pr, 0, 0);
      model.updateMatrixWorld(true);
      // hand targets: pistol grip (right) and handguard (left), in rifle-local space
      const gripR = new THREE.Vector3(0.0, -0.06, -0.08); const gripL = new THREE.Vector3(0.0, -0.035, 0.18);
      rifle.root.localToWorld(tgt.copy(gripR)); const tR = tgt.clone();
      rifle.root.localToWorld(tgt.copy(gripL)); const tL = tgt.clone();
      const downW = new THREE.Vector3(0, -1, 0).transformDirection(model.matrixWorld); const outR = new THREE.Vector3(-1, 0, 0).transformDirection(model.matrixWorld); const outL = outR.clone().negate();
      if (H.RightArm && H.RightForeArm && H.RightHand) {
        pole.copy(H.RightArm.getWorldPosition(_v1)).addScaledVector(downW, 0.5).addScaledVector(outR, 0.4); twoBoneIK(H.RightArm, H.RightForeArm, H.RightHand, tR, pole.clone(), 1);
      }
      if (H.LeftArm && H.LeftForeArm && H.LeftHand) {
        pole.copy(H.LeftArm.getWorldPosition(_v1)).addScaledVector(downW, 0.5).addScaledVector(outL, 0.3); twoBoneIK(H.LeftArm, H.LeftForeArm, H.LeftHand, tL, pole.clone(), 1);
      }
      // head follows the aim a bit
      if (H.Head && pitch) { /* keep simple: animation head */ }
    }
    if (pack) { const hy = H.Hips ? H.Hips.getWorldPosition(_v1).y : 0.97; pack.position.y = 1.26 + (hy - 0.97); }
    root.userData.crouch = crouch;
  };

  // world-space muzzle position (for flashes/tracers)
  human.getMuzzle = function (out) {
    if (!rifle) return out.set(0, 1.4, 0).applyMatrix4(root.matrixWorld);
    root.updateMatrixWorld(true);
    return rifle.root.localToWorld(out.set(0, 0.02, rifle.len * 0.5 + 0.03));
  };
  human.pose({ speed: 0, phase: 0, aim: armed ? 0.6 : 0 });
  return human;
}
