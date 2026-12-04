// player.js (gamerLOL) — input, player actor, third-person camera, shared soldier posing helper.
import * as THREE from 'three';

const TAU = Math.PI * 2;
export function angleDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
export function approachAngle(a, b, maxStep) { const d = angleDiff(a, b); return Math.abs(d) <= maxStep ? b : a + Math.sign(d) * maxStep; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- input
export function createInput(canvas) {
  const inp = {
    keys: new Set(), pressed: new Set(), fire: false, firePulse: 0, dx: 0, dy: 0,
    locked: false, keyboardAim: false, wantLock: false, sens: 0.0023,
    isDown(code) { return this.keys.has(code); },
    consumePress(code) { if (this.pressed.has(code)) { this.pressed.delete(code); return true; } return false; },
    clearTransient() { this.pressed.clear(); this.dx = 0; this.dy = 0; this.firePulse = 0; },
    press(code) { this.keys.add(code); this.pressed.add(code); },
    release(code) { this.keys.delete(code); },
    requestLock() {
      this.wantLock = true;
      try {
        if (canvas && canvas.requestPointerLock) {
          const r = canvas.requestPointerLock();
          if (r && typeof r.catch === 'function') r.catch(() => { this.locked = false; this.keyboardAim = true; });
        }
      } catch (e) { this.locked = false; this.keyboardAim = true; }
    },
    releaseLock() { try { if (typeof document !== 'undefined' && document.exitPointerLock && document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* */ } },
    dispose() { for (const [t, n, f] of cleanup) t.removeEventListener(n, f); cleanup.length = 0; }
  };
  const cleanup = [];
  if (typeof window === 'undefined') return inp;
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); cleanup.push([t, n, f]); };
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyR']);
  on(window, 'keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) inp.pressed.add(e.code);
    inp.keys.add(e.code);
  });
  on(window, 'keyup', (e) => { inp.keys.delete(e.code); });
  on(window, 'blur', () => { inp.keys.clear(); inp.fire = false; });
  const isUi = (e) => e.target && e.target.closest && e.target.closest('button, .wz-screen');
  on(window, 'mousedown', (e) => { if (e.button !== 0 || isUi(e)) return; inp.fire = true; inp.firePulse++; });
  on(window, 'mouseup', (e) => { if (e.button === 0) inp.fire = false; });
  on(window, 'contextmenu', (e) => e.preventDefault());
  on(window, 'mousemove', (e) => {
    if (inp.locked) { inp.dx += e.movementX || 0; inp.dy += e.movementY || 0; }
  });
  if (typeof document !== 'undefined') {
    on(document, 'pointerlockchange', () => {
      inp.locked = !!(canvas && document.pointerLockElement === canvas);
      if (!inp.locked) inp.fire = false;
    });
    on(document, 'pointerlockerror', () => { inp.locked = false; inp.keyboardAim = true; });
  }
  return inp;
}

// ---------------------------------------------------------------- soldier pose helper (shared)
// opts: speed (m/s), phase (rad), aim 0..1, aimPitch (rad), crouch 0..1, flinch 0..1
export function poseSoldier(sol, o) {
  if (sol && typeof sol.pose === 'function') { sol.pose(o); return; } // realistic skinned human (assets/humans.js)
  const parts = sol && sol.parts; if (!parts) return;
  const stride = Math.min(1, (o.speed || 0) / 4.5);
  const swing = Math.sin(o.phase || 0) * 0.75 * stride;
  const crouch = o.crouch || 0; const aim = o.aim || 0; const ap = o.aimPitch || 0;
  if (sol.root) sol.root.position.y = -0.5 * crouch;
  if (parts.legL) parts.legL.rotation.x = (swing) * (1 - crouch) + 1.2 * crouch;
  if (parts.legR) parts.legR.rotation.x = (-swing) * (1 - crouch) - 1.3 * crouch;
  if (parts.torso) {
    parts.torso.position.y = 0.95 + Math.abs(Math.cos(o.phase || 0)) * 0.03 * stride;
    parts.torso.rotation.x = crouch * 0.18 + stride * 0.07 - (o.flinch || 0) * 0.35;
  }
  const armAimX = 1.4;
  if (parts.armL) { parts.armL.rotation.x = (-swing * 0.8) * (1 - aim) + (armAimX - 0.1 + ap) * aim; parts.armL.rotation.z = -0.3 * aim; }
  if (parts.armR) parts.armR.rotation.x = (swing * 0.7) * (1 - aim) + (armAimX + ap * 0.0) * aim;
  if (parts.weapon) parts.weapon.rotation.x = (-armAimX + ap) * aim;
  if (parts.head) parts.head.rotation.x = ap * 0.5 * aim;
}

// blob shadow helper
let _shadowGeo = null; let _shadowMat = null;
export function makeBlobShadow(r = 0.55) {
  if (!_shadowGeo) {
    _shadowGeo = new THREE.PlaneGeometry(2, 2); _shadowGeo.rotateX(-Math.PI / 2);
    let tex = null;
    try {
      if (typeof document !== 'undefined') {
        const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.38)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      }
    } catch (e) { tex = null; }
    _shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: tex, transparent: true, opacity: tex ? 1 : 0.35, depthWrite: false, fog: false });
  }
  const m = new THREE.Mesh(_shadowGeo, _shadowMat); m.scale.setScalar(r); m.position.y = 0.025; m.renderOrder = 1; m.userData.blob = true; return m;
}

// ---------------------------------------------------------------- player
export const PLAYER_START = [-4, 65];

export function createPlayer(ctx) {
  const { scene, camera, input, level, state, assets } = ctx;
  const A = assets;
  const R = 0.45; const MAX_HP = 100;
  const WALK = 4.3; const SPRINT = 7.2;
  const group = new THREE.Group(); group.name = 'player'; scene.add(group);
  const sol = A.makeSoldier({ team: 'guardian' });
  group.add(sol.root);
  const shadow = makeBlobShadow(0.6); group.add(shadow);

  const p = {
    root: group, hp: MAX_HP, maxHp: MAX_HP, pos: group.position, yaw: 0, pitch: 0.05, kick: 0, kickYaw: 0,
    vel: new THREE.Vector3(), sprinting: false, moving: false, firing: false, aiming: 1, dead: false,
    bodyYaw: 0, phase: 0, soldier: sol, radius: R, height: 1.8, crouch: 0, lastDamageAt: -99, speedNow: 0
  };
  const fwd = new THREE.Vector3(); const right = new THREE.Vector3(); const want = new THREE.Vector3();
  const camPos = new THREE.Vector3(); const camDir = new THREE.Vector3(); const pivot = new THREE.Vector3();
  const ray = { origin: camPos, dir: camDir };
  const muz = new THREE.Vector3(); const _tmp = new THREE.Vector3();
  p.camDist = 3.6; let camDistNow = 3.6;
  // camera feel (AAA push): FOV kick on fire (+1.5 deg, ~150 ms recovery) and sprint (+1.5 deg), handheld sway while moving, breathing at idle
  const FOV_BASE = camera.fov || 62; p.fovKick = 0; p.sprintBlend = 0; p.swayAmt = 0;
  p.reducedMotion = false; try { p.reducedMotion = typeof matchMedia === 'function' && !!matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* */ }
  p.shoulder = 1.05; // lateral camera offset (m): keeps the reticle >= 40 px clear of the silhouette at 1280x720 (tests/camera_clearance.mjs)

  function dirFrom(yaw, pitch, out) {
    const cp = Math.cos(pitch);
    return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  }

  p.reset = function () {
    p.hp = MAX_HP; p.dead = false; p.yaw = 0; p.pitch = 0.05; p.kick = 0; p.kickYaw = 0; p.fovKick = 0; p.sprintBlend = 0; p.vel.set(0, 0, 0);
    p.pos.set(PLAYER_START[0], 0, PLAYER_START[1]); p.bodyYaw = 0; p.sprinting = false; p.phase = 0; p.lastDamageAt = -99;
    sol.root.rotation.x = 0; sol.root.position.y = 0; group.visible = true; p.lastDamageAt = -99;
    p.updateCamera(0, true);
  };
  p.teleport = function (x, z, yaw) {
    p.pos.set(x, 0, z); level.moveCircle(p.pos, R); p.vel.set(0, 0, 0);
    if (typeof yaw === 'number') { p.yaw = yaw; p.bodyYaw = yaw; }
    p.updateCamera(0, true);
  };
  p.aimRay = function () { camera.getWorldDirection(camDir); camPos.copy(camera.position); return ray; };
  p.muzzle = function () {
    if (sol.getMuzzle && !p.dead) { sol.getMuzzle(muz); if (muz.y > 0.5) return muz; }
    // approximate rifle muzzle: in front of the right shoulder along the aim direction
    dirFrom(p.yaw + p.kickYaw, clamp(p.pitch + p.kick, -1.0, 1.2), _tmp);
    right.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    return muz.set(p.pos.x, 1.42, p.pos.z).addScaledVector(right, 0.22).addScaledVector(_tmp, 0.95);
  };
  p.takeDamage = function (n) {
    if (state.god || p.dead || state.phase !== 'playing') return false;
    p.hp = Math.max(0, p.hp - n); p.lastDamageAt = state.time;
    state.damage = Math.min(1, (state.damage || 0) + 0.35 + n / 40); state.shake = Math.min(1, (state.shake || 0) + 0.35);
    ctx.sfx.play('hit', { pos: p.pos });
    return true;
  };
  p.heal = function (n) { p.hp = Math.min(MAX_HP, p.hp + n); };
  p.addKick = function (pitchKick, yawKick) { p.kick += pitchKick; p.kickYaw += yawKick; p.fovKick = Math.min(1.5, p.fovKick + 1.5); };

  p.updateCamera = function (dt, snap) {
    const pitch = clamp(p.pitch + p.kick, -1.0, 1.2);
    const yaw = p.yaw + p.kickYaw;
    dirFrom(yaw, pitch, camDir);
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    // lateral shoulder offset, shortened if a solid sits between the head and the camera pivot
    let lat = p.shoulder;
    const tl = level.raycast(p.pos.x, 1.55, p.pos.z, right.x, 0, right.z, lat + 0.3, false);
    if (tl < Infinity) lat = Math.max(0, Math.min(lat, tl - 0.3));
    pivot.set(p.pos.x, 1.6, p.pos.z).addScaledVector(right, lat);
    // arm length clip against solids
    let dist = p.camDist;
    const t = level.raycast(pivot.x, pivot.y, pivot.z, -camDir.x, -camDir.y, -camDir.z, dist + 0.3, false);
    if (t < Infinity) dist = Math.max(0.5, Math.min(dist, t - 0.3));
    camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * Math.min(1, dt * 6);
    camPos.copy(pivot).addScaledVector(camDir, -camDistNow);
    if (camPos.y < 0.3) camPos.y = 0.3;
    const sh = state.shake || 0; const ts = (state.time || 0) * 47;
    camera.position.copy(camPos);
    if (sh > 0.001 && !p.reducedMotion) { camera.position.x += Math.sin(ts * 1.3) * 0.12 * sh; camera.position.y += Math.sin(ts * 1.9 + 1) * 0.1 * sh; camera.position.z += Math.sin(ts * 1.1 + 2) * 0.12 * sh; }
    camera.rotation.order = 'YXZ';
    let sPitch = 0; let sRoll = 0;
    if (!p.reducedMotion) {
      // handheld sway: step-synchronised bob/roll scaled by speed, plus a faint breathing drift
      const mv = Math.min(1.4, (p.speedNow || 0) / 4.3); const ph = p.phase * 1.55; const tc = state.clock || 0;
      camera.position.y += Math.abs(Math.sin(ph)) * 0.022 * mv + Math.sin(tc * 1.3) * 0.004;
      camera.position.x += right.x * Math.sin(ph) * 0.014 * mv; camera.position.z += right.z * Math.sin(ph) * 0.014 * mv;
      sPitch = Math.sin(ph * 2) * 0.0028 * mv + Math.sin(tc * 1.1) * 0.0012; sRoll = Math.sin(ph) * 0.004 * mv;
    }
    const shk = p.reducedMotion ? 0 : sh;
    camera.rotation.set(pitch + sPitch + (shk > 0.001 ? Math.sin(ts * 1.7) * 0.012 * shk : 0), yaw, sRoll + (shk > 0.001 ? Math.sin(ts * 1.5) * 0.01 * shk : 0));
    const fov = FOV_BASE + p.fovKick + p.sprintBlend * 1.5;
    if (Math.abs(camera.fov - fov) > 0.004) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
    camPos.copy(camera.position); // aim ray origin = actual camera position
    p.camPitch = pitch;
  };

  p.update = function (dt) {
    const playing = state.phase === 'playing';
    p.dead = p.hp <= 0;
    let mvx = 0; let mvz = 0;
    if (playing && !p.dead) {
      // look
      p.yaw -= input.dx * input.sens; p.pitch -= input.dy * input.sens;
      input.dx = 0; input.dy = 0;
      const ar = 2.2 * dt;
      if (input.keys.has('ArrowLeft')) p.yaw += ar; if (input.keys.has('ArrowRight')) p.yaw -= ar;
      if (input.keys.has('ArrowUp')) p.pitch += ar * 0.65; if (input.keys.has('ArrowDown')) p.pitch -= ar * 0.65;
      p.pitch = clamp(p.pitch, -0.75, 0.95);
      if (input.keys.has('KeyW')) mvz += 1; if (input.keys.has('KeyS')) mvz -= 1;
      if (input.keys.has('KeyD')) mvx += 1; if (input.keys.has('KeyA')) mvx -= 1;
    } else { input.dx = 0; input.dy = 0; }
    const len = Math.hypot(mvx, mvz); if (len > 0) { mvx /= len; mvz /= len; }
    p.moving = len > 0;
    p.sprinting = playing && !p.dead && p.moving && (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight')) && mvz >= 0;
    fwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)); right.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const speed = p.sprinting ? SPRINT : (p.firing ? WALK * 0.82 : WALK);
    want.set(0, 0, 0).addScaledVector(fwd, mvz * speed).addScaledVector(right, mvx * speed);
    const k = 1 - Math.exp(-(p.moving ? 14 : 18) * dt);
    p.vel.lerp(want, k);
    if (playing && !p.dead) {
      p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
      level.moveCircle(p.pos, R);
    }
    const sp = Math.hypot(p.vel.x, p.vel.z); p.speedNow = sp;
    // recoil recovery
    p.kick *= Math.exp(-6.5 * dt); p.kickYaw *= Math.exp(-6.5 * dt);
    p.fovKick *= Math.exp(-15 * dt); if (p.fovKick < 0.003) p.fovKick = 0;
    p.sprintBlend += ((p.sprinting ? 1 : 0) - p.sprintBlend) * Math.min(1, dt * 7);
    if (Math.abs(p.kick) < 1e-4) p.kick = 0; if (Math.abs(p.kickYaw) < 1e-4) p.kickYaw = 0;
    // body facing
    let target = p.yaw;
    if (p.sprinting && sp > 1) target = Math.atan2(-p.vel.x, -p.vel.z);
    p.bodyYaw = approachAngle(p.bodyYaw, target, 9 * dt);
    group.rotation.y = p.bodyYaw;
    const aimTarget = p.sprinting ? 0 : 1; p.aiming += (aimTarget - p.aiming) * Math.min(1, dt * 10);
    p.phase += sp * dt * 1.9;
    if (!p.dead) poseSoldier(sol, { speed: sp, phase: p.phase, aim: p.aiming, aimPitch: p.pitch + p.kick });
    else { sol.root.rotation.x = Math.min(1.5, sol.root.rotation.x + dt * 3); }
    p.updateCamera(dt, false);
  };
  p.reset();
  return p;
}
