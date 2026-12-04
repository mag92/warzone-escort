// weapons.js (gamerLOL) — pooled effects manager + player rifle (hitscan).
import * as THREE from 'three';
import { rayCylinderY } from './level.js';

// ---------------------------------------------------------------- effects pool
const POOL_SIZES = { flash: 3, tracer: 8, impact: 10, explosion: 4, smoke: 5, sparks: 8 };

export function createEffects(scene, assets) {
  const pools = {}; const live = [];
  const root = new THREE.Group(); root.name = 'fx'; scene.add(root);
  for (const kind of Object.keys(POOL_SIZES)) {
    pools[kind] = [];
    for (let i = 0; i < POOL_SIZES[kind]; i++) {
      let fx = null; try { fx = assets.makeEffect(kind); } catch (e) { fx = null; }
      if (!fx || !fx.root) continue;
      fx.root.visible = false; root.add(fx.root);
      pools[kind].push({ fx, busy: false, age: 0, kind });
    }
  }
  const tmpA = new THREE.Vector3(); const tmpB = new THREE.Vector3();
  return {
    root,
    spawn(kind, from, to, scale) { // optional uniform scale (distance-compensated hit feedback); reset to 1 otherwise
      const pool = pools[kind]; if (!pool || !pool.length) return null;
      let slot = null; for (const s of pool) if (!s.busy) { slot = s; break; }
      if (!slot) { slot = pool.reduce((a, b) => (a.age > b.age ? a : b)); const i = live.indexOf(slot); if (i >= 0) live.splice(i, 1); }
      slot.busy = true; slot.age = 0;
      try { slot.fx.reset(from ? tmpA.copy(from) : null, to ? tmpB.copy(to) : null); slot.fx.root.visible = true; slot.fx.root.scale.setScalar(scale > 0 ? scale : 1); } catch (e) { slot.busy = false; return null; }
      live.push(slot); return slot;
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i]; s.age += dt; let alive = true;
        try { alive = s.fx.update(s.age) !== false; } catch (e) { alive = false; }
        if (!alive) { s.busy = false; s.fx.root.visible = false; live.splice(i, 1); }
      }
    },
    clear() { for (const s of live) { s.busy = false; s.fx.root.visible = false; } live.length = 0; }
  };
}

// ---------------------------------------------------------------- rifle
// impact puffs are ~0.4 m: at 20-35 m they shrink to a 4x5 px speck at 720p (measured), so grow them with distance (1x up to ~6 m, 2.4x max)
const hitScale = (d) => Math.min(2.4, Math.max(1, 0.55 + (d || 0) * 0.07));

export const RIFLE = { dmg: 25, rate: 6, mag: 24, reserve: 144, reload: 1.6, range: 120 };

export function createRifle(ctx, player, enemies) {
  const { level, state, input, rng, fx } = ctx;
  const O = new THREE.Vector3(); const D = new THREE.Vector3(); const P = new THREE.Vector3(); const M = new THREE.Vector3();
  const M2 = new THREE.Vector3(); const tmp = new THREE.Vector3(); const up = new THREE.Vector3(0, 1, 0); const side = new THREE.Vector3(); const upv = new THREE.Vector3();
  const rf = {
    mag: RIFLE.mag, reserve: RIFLE.reserve, reloading: false, reloadT: 0, cooldown: 0, bloom: 0,
    blocked: false, aimDist: 0, aimKind: 'none', pulseAge: 0, lastShotAt: -99
  };

  function trace(o, d, maxT) {
    // nearest of: solids, ground, enemy hit volumes. returns {t, kind, actor, part}
    let best = maxT; let kind = 'none'; let actor = null; let part = null; let solid = null;
    const ts = level.raycast(o.x, o.y, o.z, d.x, d.y, d.z, best, false);
    if (ts < best) { best = ts; kind = 'solid'; solid = level.lastHit; }
    if (d.y < -1e-4) { const tg = -o.y / d.y; if (tg > 0 && tg < best) { best = tg; kind = 'ground'; } }
    const list = enemies && enemies.active ? enemies.active : [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a || a.dead || a.hp <= 0) continue;
      let h = null;
      if (typeof a.rayHit === 'function') h = a.rayHit(o.x, o.y, o.z, d.x, d.y, d.z, best);
      else if (a.root) {
        const t = rayCylinderY(o.x, o.y, o.z, d.x, d.y, d.z, a.root.position.x, a.root.position.z, a.radius || 0.5, 0, a.height || 1.8, best);
        if (t < Infinity) h = { t, part: 'body' };
      }
      if (h && h.t < best) { best = h.t; kind = 'actor'; actor = a; part = h.part || 'body'; }
    }
    return { t: best, kind, actor, part, solid: kind === 'solid' ? solid : null };
  }

  // is the straight muzzle->aim point path blocked by a solid before reaching the aim point?
  function muzzleBlocked(m, p, aimT) {
    tmp.copy(p).sub(m); const len = tmp.length(); if (len < 0.3) return false; tmp.multiplyScalar(1 / len);
    const t = level.raycast(m.x, m.y, m.z, tmp.x, tmp.y, tmp.z, len - 0.3, false);
    return t < len - 0.3 ? t : false;
  }

  rf.reset = function () {
    rf.mag = RIFLE.mag; rf.reserve = RIFLE.reserve; rf.reloading = false; rf.reloadT = 0; rf.cooldown = 0; rf.bloom = 0; rf.blocked = false; rf.pulseAge = 0;
  };
  rf.addReserve = function (n) { rf.reserve += n; };

  rf.reload = function () {
    if (rf.reloading || rf.mag >= RIFLE.mag || rf.reserve <= 0) return false;
    rf.reloading = true; rf.reloadT = 0; ctx.sfx.play('reload', { pos: player.pos }); return true;
  };

  rf.fire = function () {
    if (state.phase !== 'playing' || player.dead || player.sprinting || rf.reloading || rf.cooldown > 0) return false;
    if (rf.mag <= 0) { if (rf.reserve > 0) rf.reload(); return false; }
    const ray = player.aimRay(); O.copy(ray.origin); D.copy(ray.dir);
    // spread: base + movement + bloom
    const spread = 0.0035 + Math.min(0.012, player.speedNow * 0.0016) + rf.bloom;
    const a = rng() * Math.PI * 2; const r = Math.sqrt(rng()) * spread;
    side.crossVectors(D, up); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
    upv.crossVectors(side, D).normalize();
    D.addScaledVector(side, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
    M.copy(player.muzzle());
    const h = trace(O, D, RIFLE.range);
    P.copy(O).addScaledVector(D, h.t);
    let blockedAt = false;
    if (h.kind !== 'none') blockedAt = muzzleBlocked(M, P, h.t);
    let endKind = h.kind; let actor = h.actor; let hitSolid = h.solid;
    if (blockedAt !== false) { // body of the shot stops at scenery between muzzle and target
      hitSolid = level.lastHit; // set by the raycast inside muzzleBlocked()
      tmp.copy(P).sub(M).normalize(); P.copy(M).addScaledVector(tmp, blockedAt); endKind = 'solid'; actor = null;
    }
    rf.mag--; rf.cooldown = 1 / RIFLE.rate; rf.bloom = Math.min(0.02, rf.bloom + 0.0035); rf.lastShotAt = state.time;
    state.shots = (state.shots || 0) + 1;
    player.addKick(0.016 + rng() * 0.008, (rng() - 0.5) * 0.012);
    state.shake = Math.min(1, (state.shake || 0) + 0.02);
    ctx.sfx.play('shot', { pos: M });
    // effects
    tmp.copy(D).multiplyScalar(0.6).add(M);
    fx.spawn('flash', M, tmp);
    const cb = ctx.combat;
    if (cb) { cb.playerShot(M, D); if (M.distanceTo(P) > 3) cb.tracer(M, P); } // muzzle light + brass + travelling tracer
    else if (M.distanceTo(P) > 3) fx.spawn('tracer', M, P);
    if (actor && typeof actor.takeHit === 'function') {
      const before = actor.hp;
      let dealt = 0; try { dealt = actor.takeHit(RIFLE.dmg, h.part); } catch (e) { dealt = 0; }
      if (dealt === undefined) dealt = Math.max(0, before - actor.hp);
      if (dealt > 0) {
        state.hits = (state.hits || 0) + 1;
        const killed = actor.hp <= 0 || actor.dead;
        state.hitMarker = { n: (state.hitMarker ? state.hitMarker.n : 0) + 1, t: state.time, kill: killed, deflect: false };
        fx.spawn('impact', P, null, hitScale(h.t));
        ctx.sfx.play('hit', { pos: P });
      } else {
        state.hitMarker = { n: (state.hitMarker ? state.hitMarker.n : 0) + 1, t: state.time, kill: false, deflect: true };
        fx.spawn('sparks', P, null, hitScale(h.t));
      }
    } else if (endKind !== 'none') {
      if (h.solid && h.solid.tag === 'loader' && blockedAt === false) { // armoured shell: immune
        state.hitMarker = { n: (state.hitMarker ? state.hitMarker.n : 0) + 1, t: state.time, kill: false, deflect: true };
      }
      fx.spawn('impact', P, null, hitScale(h.t));
      if (endKind === 'solid') fx.spawn('sparks', P, null, hitScale(h.t));
      if (cb && (endKind === 'solid' || endKind === 'ground')) cb.decal(P, null, endKind === 'solid' ? hitSolid : null);
    }
    if (rf.mag <= 0 && rf.reserve > 0) rf.pendingReload = 0.18;
    return true;
  };

  rf.update = function (dt) {
    rf.cooldown = Math.max(0, rf.cooldown - dt);
    rf.bloom = Math.max(0, rf.bloom - dt * 0.05);
    const playing = state.phase === 'playing' && !player.dead;
    if (!playing) { input.firePulse = 0; rf.blocked = false; player.firing = false; return; }
    if (input.firePulse > 0) rf.pulseAge += dt; else rf.pulseAge = 0;
    if (rf.pulseAge > 0.3) { input.firePulse = 0; rf.pulseAge = 0; }
    if (rf.reloading) {
      rf.reloadT += dt;
      if (rf.reloadT >= RIFLE.reload) {
        const need = RIFLE.mag - rf.mag; const take = Math.min(need, rf.reserve);
        rf.mag += take; rf.reserve -= take; rf.reloading = false; rf.reloadT = 0;
      }
    } else if (rf.pendingReload !== undefined) {
      rf.pendingReload -= dt; if (rf.pendingReload <= 0) { rf.pendingReload = undefined; rf.reload(); }
    }
    const want = (input.fire || input.firePulse > 0 || input.keys.has('Space'));
    player.firing = want && !player.sprinting;
    if (want && rf.cooldown <= 0 && !rf.reloading && !player.sprinting) {
      if (rf.fire()) input.firePulse = 0;
    } else if (!want) { input.firePulse = 0; }
    // reticle obstruction (muzzle blocked)
    const ray = player.aimRay(); O.copy(ray.origin); D.copy(ray.dir);
    const h = trace(O, D, 80);
    P.copy(O).addScaledVector(D, h.t);
    rf.aimDist = h.t; rf.aimKind = h.kind; rf.aimActor = h.actor;
    M2.copy(player.muzzle());
    rf.blocked = muzzleBlocked(M2, P, h.t) !== false;
  };
  return rf;
}
