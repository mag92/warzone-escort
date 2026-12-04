// ally.js (gamerLOL) — Rookie: follows the fixed waypoint route, kneels when threatened, hold toggle.
import * as THREE from 'three';
import { poseSoldier, makeBlobShadow, approachAngle } from './player.js';

export const ROOKIE_SPEED = 1.1;
export const THREAT_CLEAR_TIME = 2.0;

export function createAlly(ctx) {
  const { scene, level, state, assets } = ctx;
  const A = assets; const route = level.route; const MAX_HP = 100;
  const group = new THREE.Group(); group.name = 'rookie'; scene.add(group);
  const sol = A.makeSoldier({ team: 'rookie' }); group.add(sol.root);
  group.add(makeBlobShadow(0.55));
  const tmp = new THREE.Vector3(); const dir = new THREE.Vector3();

  const a = {
    root: group, hp: MAX_HP, maxHp: MAX_HP, pos: group.position, waypointIndex: -1, status: 'MOVING', s: 0, v: 0,
    hold: false, kneeling: false, kneelAmt: 0, dead: false, radius: 0.45, height: 1.8, yaw: 0, phase: 0, threatClear: 99,
    soldier: sol, gateLocked: false, flinch: 0, lastDamageAt: -99
  };
  const wpS = level.waypoints.map((_, i) => route.cum[i + 1]);
  a.wpS = wpS;

  function place() {
    route.pointAt(a.s, a.pos);
  }
  a.reset = function () {
    a.hp = MAX_HP; a.s = 0; a.v = 0; a.hold = false; a.kneeling = false; a.kneelAmt = 0; a.dead = false; a.waypointIndex = -1; a.status = 'MOVING';
    a.threatClear = 99; a.gateLocked = false; a.flinch = 0; a.lastDamageAt = -99;
    state.lastWaypoint = -1; state.hold = false;
    sol.root.rotation.x = 0; place(); route.dirAt(0, dir); a.yaw = Math.atan2(-dir.x, -dir.z); group.rotation.y = a.yaw;
  };
  a.setRouteDistance = function (s) { a.s = Math.max(0, Math.min(route.total, s)); a.v = 0; place(); };
  a.setWaypoint = function (i) {
    i = Math.max(0, Math.min(wpS.length - 1, i | 0));
    a.s = wpS[i]; a.v = 0; place();
    if (i > a.waypointIndex) { a.waypointIndex = i; }
    state.lastWaypoint = Math.max(state.lastWaypoint, i);
    route.dirAt(Math.max(0, a.s - 0.5), dir); a.yaw = Math.atan2(-dir.x, -dir.z);
  };
  a.toggleHold = function () {
    a.hold = !a.hold; state.hold = a.hold;
    ctx.sfx.play(a.hold ? 'hold' : 'advance', { pos: a.pos });
    return a.hold;
  };
  a.takeDamage = function (n) {
    if (state.god || a.dead || state.phase !== 'playing') return false;
    a.hp = Math.max(0, a.hp - n); a.flinch = 1; a.lastDamageAt = state.time; state.allyHitAt = state.time;
    ctx.sfx.play('hit', { pos: a.pos });
    return true;
  };
  a.heal = function (n) { a.hp = Math.min(MAX_HP, a.hp + n); };

  a.update = function (dt) {
    const playing = state.phase === 'playing';
    a.dead = a.hp <= 0;
    const threat = !!state.threatNear;
    if (threat) a.threatClear = 0; else a.threatClear += dt;
    const threatActive = threat || a.threatClear < THREAT_CLEAR_TIME;
    const loaderAlive = state.loaderAlive !== false;
    a.gateLocked = loaderAlive && a.s >= wpS[5] - 0.01;
    let status;
    if (threatActive) status = 'THREAT';
    else if (a.gateLocked) status = 'GATE LOCKED';
    else if (a.hold) status = 'YOUR HOLD';
    else status = 'MOVING';
    a.status = status;
    a.kneeling = status === 'THREAT';
    const wantMove = playing && !a.dead && status === 'MOVING' && a.s < route.total;
    const target = wantMove ? ROOKIE_SPEED : 0;
    a.v += (target - a.v) * Math.min(1, dt * (wantMove ? 3.5 : 9));
    if (a.v < 0.01 && !wantMove) a.v = 0;
    if (playing && !a.dead) {
      a.s += a.v * dt;
      if (a.gateLocked || (loaderAlive && a.s > wpS[5])) { if (loaderAlive && a.s > wpS[5]) a.s = wpS[5]; }
      if (a.s > route.total) a.s = route.total;
      for (let i = a.waypointIndex + 1; i < wpS.length; i++) {
        if (a.s >= wpS[i] - 0.02) { a.waypointIndex = i; state.lastWaypoint = Math.max(state.lastWaypoint, i); } else break;
      }
    }
    place();
    // facing
    let want = a.yaw;
    if (a.kneeling && state.threatYaw !== undefined) want = state.threatYaw;
    else { route.dirAt(Math.min(route.total, a.s + 0.3), dir); if (dir.lengthSq() > 0) want = Math.atan2(-dir.x, -dir.z); }
    a.yaw = approachAngle(a.yaw, want, 4.5 * dt); group.rotation.y = a.yaw;
    a.kneelAmt += ((a.kneeling ? 1 : 0) - a.kneelAmt) * Math.min(1, dt * 8);
    a.flinch = Math.max(0, a.flinch - dt * 4);
    a.phase += a.v * dt * 3.2;
    a.height = a.kneeling ? 1.1 : 1.8;
    if (!a.dead) poseSoldier(sol, { speed: a.v * 3.2, phase: a.phase, aim: 0, crouch: a.kneelAmt, flinch: a.flinch });
    else sol.root.rotation.x = Math.min(1.5, sol.root.rotation.x + dt * 3);
  };
  a.reset();
  return a;
}
