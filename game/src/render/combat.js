// combat.js (gamerLOL) — combat visuals: tracers (travelling streaks), pooled brass casings, pooled bullet-impact decals, muzzle-flash light hook.
// createCombat(ctx, player) -> { playerShot(muzzle, dir), enemyShot(pos, dir), tracer(from, to), decal(point, normal|null, solid|null), update(dt), reset(), stats() }
// ctx.look (optional, set by game.js) provides flash(pos, kind). Everything is pooled: zero allocations per shot after construction.
import * as THREE from 'three';

const MAX_CASINGS = 24; const MAX_DECALS = 24; const MAX_TRACERS = 10;
const UP = new THREE.Vector3(0, 1, 0); const ZAX = new THREE.Vector3(0, 0, 1);

function makeDecalTexture() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    // scorch halo
    let gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, 'rgba(10,8,7,0.85)'); gr.addColorStop(0.35, 'rgba(18,14,12,0.55)'); gr.addColorStop(0.7, 'rgba(25,20,18,0.18)'); gr.addColorStop(1, 'rgba(25,20,18,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.fill();
    // chipped streaks
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.strokeStyle = 'rgba(14,11,10,0.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) { const a = r() * 6.283; const l0 = 4 + r() * 4; const l1 = l0 + 6 + r() * 16; g.beginPath(); g.moveTo(32 + Math.cos(a) * l0, 32 + Math.sin(a) * l0); g.lineTo(32 + Math.cos(a) * l1, 32 + Math.sin(a) * l1); g.stroke(); }
    // hole
    gr = g.createRadialGradient(32, 32, 0, 32, 32, 5); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 5, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  } catch (e) { return null; }
}

function makeTracerTexture() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 64); // v=0 (canvas top, uv.y=1) is the HEAD
    gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.12, 'rgba(255,205,130,0.95)'); gr.addColorStop(0.5, 'rgba(255,150,60,0.35)'); gr.addColorStop(1, 'rgba(255,110,30,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  } catch (e) { return null; }
}

export function createCombat(ctx, player) {
  const { scene, level, state } = ctx;
  const root = new THREE.Group(); root.name = 'combat'; scene.add(root);
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const q2 = new THREE.Quaternion(); const e = new THREE.Euler(); const sc = new THREE.Vector3(1, 1, 1);
  const p3 = new THREE.Vector3(); const n3 = new THREE.Vector3(); const d3 = new THREE.Vector3(); const r3 = new THREE.Vector3();
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // private stream: never touches gameplay rng

  // ------------------------------------------------------------ casings (instanced brass)
  const casGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.052, 8, 1);
  const casMat = new THREE.MeshStandardMaterial({ color: 0xd1a443, roughness: 0.32, metalness: 0.92 });
  const casMesh = new THREE.InstancedMesh(casGeo, casMat, MAX_CASINGS); casMesh.frustumCulled = false; casMesh.castShadow = false; casMesh.receiveShadow = false;
  casMesh.userData.noCast = true; casMesh.userData.__lk = 1;
  for (let i = 0; i < MAX_CASINGS; i++) casMesh.setMatrixAt(i, zeroM);
  casMesh.instanceMatrix.needsUpdate = true; root.add(casMesh);
  const cas = []; for (let i = 0; i < MAX_CASINGS; i++) cas.push({ on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), age: 0, bounces: 0, rest: 0 });
  let casNext = 0;
  function ejectCasing(muzzle, dir) {
    const c = cas[casNext]; casNext = (casNext + 1) % MAX_CASINGS;
    const yaw = player ? player.yaw : 0;
    r3.set(Math.cos(yaw), 0, -Math.sin(yaw));
    c.on = true; c.age = 0; c.bounces = 0; c.rest = 0;
    c.pos.copy(muzzle).addScaledVector(dir, -0.42).addScaledVector(r3, 0.07); c.pos.y -= 0.03;
    c.vel.set(0, 0, 0).addScaledVector(r3, 1.7 + rnd() * 1.1).addScaledVector(UP, 1.5 + rnd() * 1.0).addScaledVector(dir, -0.2 + rnd() * 0.5);
    if (player && player.vel) c.vel.addScaledVector(player.vel, 0.6);
    c.rot.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28); c.spin.set((rnd() - 0.5) * 38, (rnd() - 0.5) * 38, (rnd() - 0.5) * 38);
  }
  function updateCasings(dt) {
    let any = false;
    for (let i = 0; i < MAX_CASINGS; i++) {
      const c = cas[i]; if (!c.on) continue; any = true;
      c.age += dt;
      if (c.rest <= 0) {
        c.vel.y -= 9.8 * dt; c.pos.addScaledVector(c.vel, dt);
        c.rot.x += c.spin.x * dt; c.rot.y += c.spin.y * dt; c.rot.z += c.spin.z * dt;
        if (c.pos.y <= 0.012) {
          c.pos.y = 0.012;
          if (c.bounces === 0 && c.vel.y < -0.8) { c.vel.y = -c.vel.y * 0.34; c.vel.x *= 0.55; c.vel.z *= 0.55; c.spin.multiplyScalar(0.5); c.bounces = 1; } // bounce once
          else { c.rest = 1; c.vel.set(0, 0, 0); c.rot.x = Math.PI / 2; c.rot.z = rnd() * 6.28; }
        }
      }
      let s = 1; if (c.age > 2.0) s = Math.max(0, 1 - (c.age - 2.0) / 0.5); // fade (shrink) after 2 s
      if (s <= 0) { c.on = false; casMesh.setMatrixAt(i, zeroM); continue; }
      q.setFromEuler(e.copy(c.rot)); sc.setScalar(s); m4.compose(c.pos, q, sc); casMesh.setMatrixAt(i, m4);
    }
    if (any) casMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ decals (instanced dark quads)
  const decTex = makeDecalTexture();
  const decMat = new THREE.MeshBasicMaterial({ map: decTex || null, color: decTex ? 0xffffff : 0x151210, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const decMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), decMat, MAX_DECALS); decMesh.frustumCulled = false; decMesh.renderOrder = 2; decMesh.userData.__lk = 1;
  for (let i = 0; i < MAX_DECALS; i++) decMesh.setMatrixAt(i, zeroM);
  decMesh.instanceMatrix.needsUpdate = true; root.add(decMesh);
  let decNext = 0; let decUsed = 0;
  function faceNormal(pt, b, out) {
    // nearest face of an AABB
    const d = [Math.abs(pt.x - b.min.x), Math.abs(pt.x - b.max.x), Math.abs(pt.y - b.max.y), Math.abs(pt.z - b.min.z), Math.abs(pt.z - b.max.z)];
    let k = 0; for (let i = 1; i < 5; i++) if (d[i] < d[k]) k = i;
    if (k === 0) return out.set(-1, 0, 0); if (k === 1) return out.set(1, 0, 0); if (k === 2) return out.set(0, 1, 0); if (k === 3) return out.set(0, 0, -1); return out.set(0, 0, 1);
  }
  function decal(point, normal, solid) {
    try {
      if (!point) return;
      if (normal) n3.copy(normal); else if (solid && solid.min) faceNormal(point, solid, n3); else if (point.y < 0.06) n3.set(0, 1, 0); else return;
      if (solid && solid.tag === 'loader') return;
      p3.copy(point).addScaledVector(n3, 0.014);
      q.setFromUnitVectors(ZAX, n3);
      q2.setFromAxisAngle(n3, rnd() * 6.283); q.premultiply(q2);
      const s = 0.14 + rnd() * 0.12; sc.set(s, s, 1);
      m4.compose(p3, q, sc); decMesh.setMatrixAt(decNext, m4); decMesh.instanceMatrix.needsUpdate = true;
      decNext = (decNext + 1) % MAX_DECALS; decUsed = Math.min(MAX_DECALS, decUsed + 1);
    } catch (err) { /* decals are cosmetic */ }
  }

  // ------------------------------------------------------------ tracers (short bright streaks that travel the path)
  const trTex = makeTracerTexture();
  const trGeo = (() => {
    // two crossed quads, head at z=0, tail at z=-1 (scaled by streak length); width 0.05 m
    const w = 0.025; const pos = new Float32Array([-w, 0, -1, w, 0, -1, w, 0, 0, -w, 0, 0, 0, -w, -1, 0, w, -1, 0, w, 0, 0, -w, 0]);
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.5), 1.2); return g;
  })();
  const trMat = new THREE.MeshBasicMaterial({ map: trTex || null, color: trTex ? 0xffffff : 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const trs = []; for (let i = 0; i < MAX_TRACERS; i++) { const m = new THREE.Mesh(trGeo, trMat); m.visible = false; m.frustumCulled = false; m.userData.__lk = 1; root.add(m); trs.push({ m, on: false, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, s: 0, len: 5 }); }
  let trNext = 0; const TR_SPEED = 260;
  function tracer(from, to) {
    d3.copy(to).sub(from); const dist = d3.length(); if (dist < 2.5) return;
    d3.multiplyScalar(1 / dist);
    const t = trs[trNext]; trNext = (trNext + 1) % MAX_TRACERS;
    t.on = true; t.from.copy(from); t.dir.copy(d3); t.dist = dist; t.s = 0.5; t.len = Math.min(9, Math.max(2.5, dist * 0.35)); t.m.visible = true;
    t.m.quaternion.setFromUnitVectors(ZAX, d3);
  }
  function updateTracers(dt) {
    for (const t of trs) {
      if (!t.on) continue;
      t.s += TR_SPEED * dt;
      const head = Math.min(t.s, t.dist); const tail = Math.max(0, t.s - t.len);
      if (tail >= t.dist) { t.on = false; t.m.visible = false; continue; }
      t.m.position.copy(t.from).addScaledVector(t.dir, head); t.m.scale.set(1, 1, Math.max(0.05, head - tail));
    }
  }

  // ------------------------------------------------------------ API
  function playerShot(muzzle, dir) {
    try { if (ctx.look && ctx.look.flash) { p3.copy(muzzle).addScaledVector(dir, 0.35); ctx.look.flash(p3, 'player'); } } catch (err) { /* */ }
    try { ejectCasing(muzzle, dir); } catch (err) { /* */ }
  }
  function enemyShot(pos, dir) {
    try { if (ctx.look && ctx.look.flash) { p3.copy(pos).addScaledVector(dir, 0.3); ctx.look.flash(p3, 'enemy'); } } catch (err) { /* */ }
  }
  function update(dt) { updateCasings(dt); updateTracers(dt); }
  function reset() {
    for (let i = 0; i < MAX_CASINGS; i++) { cas[i].on = false; casMesh.setMatrixAt(i, zeroM); } casMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_DECALS; i++) decMesh.setMatrixAt(i, zeroM); decMesh.instanceMatrix.needsUpdate = true; decNext = 0; decUsed = 0;
    for (const t of trs) { t.on = false; t.m.visible = false; }
  }
  return { root, playerShot, enemyShot, tracer, decal, update, reset, stats: () => ({ casings: cas.filter((c) => c.on).length, decals: decUsed, tracers: trs.filter((t) => t.on).length }) };
}
