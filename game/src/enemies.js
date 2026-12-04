// enemies.js (gamerLOL) — raiders (spawner, AI, bolts) and the armored signal-loader boss.
import * as THREE from 'three';
import { rayCylinderY, raySphere, rayAABB } from './level.js';
import { poseSoldier, makeBlobShadow, approachAngle } from './player.js';

export const CFG = {
  raiderHp: 50, boltDamage: 8, fireInterval: 2.0, boltSpeed: 21, boltLife: 3.2,
  errRookie: 0.11, errPlayer: 0.08,          // aim cone half-angle (rad); bigger = less accurate
  maxActive: 5, releaseEvery: 2.5, telegraph: 1.5,
  runSpeed: 3.4, strafeSpeed: 2.1, shootRangeMax: 24,
  rangeMin: 13, rangeMax: 22,                 // preferred standoff distance: raiders close to 13-22 m, then strafe / take cover
  ambushTrigger: 21, ambushPlayerTrigger: 12, ambushWarn: 1.5, ambushFirstShot: 1.2, // reveal when Rookie is within 21 m; warning -> emerge 1.5 s -> first bolt >= 1.2 s later
  loaderHp: 300, chargeT: 2.0, openT: 3.0, introT: 2.2, blastR: 3.6, blastDmg: 20, lockT: 1.2
};

const WAVES = {
  1: ['A', 'A', 'A', 'A'],
  2: ['B', 'A', 'B', 'A', 'B', 'A'],
  3: ['C', 'B', 'C', 'B', 'C', 'B'],           // + 2 raiders pre-placed behind cover (see AMBUSH below) = the original 8
  4: ['D', 'C', 'D', 'C', 'D', 'C', 'D', 'C'],
  5: ['D', 'D', 'D', 'D']
};
const DOOR_LABEL = { A: 'DOOR A — WEST', B: 'DOOR B — EAST', C: 'DOOR C — WEST', D: 'DOOR D — EAST' };

export function createEnemies(ctx, player, ally) {
  const { scene, level, state, rng, fx, assets } = ctx;
  const A = assets;
  const root = new THREE.Group(); root.name = 'enemies'; scene.add(root);
  const active = []; // live actors: raiders + (activated) loader
  const pool = []; const corpses = [];
  const queue = []; const fired = new Set();
  const ambushers = []; // hidden midfield pair waiting behind cover (not in `active` until revealed)
  const E = {
    active, queue, ambushers, ambush: { state: 'none', t: 0 }, root, wave: 0, released: 0, relT: 0, telegraphDoor: null, loader: null,
    raidersAlive() { let n = 0; for (const a of active) if (a.kind === 'raider') n++; return n; }
  };
  const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3(); const v3 = new THREE.Vector3();
  const eye = new THREE.Vector3(); const chest = new THREE.Vector3();
  let idCounter = 0;

  // ------------------------------------------------------------ bolts
  const bolts = []; const MAXB = 24;
  const boltGeo = new THREE.SphereGeometry(0.14, 8, 6); const haloGeo = new THREE.SphereGeometry(0.34, 8, 6);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0 });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xff8a12, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < MAXB; i++) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(boltGeo, boltMat)); g.add(new THREE.Mesh(haloGeo, haloMat));
    g.scale.set(1, 1, 2.2); g.visible = false; root.add(g);
    bolts.push({ g, on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, owner: null });
  }
  function spawnBolt(from, dirUnit, owner) {
    let b = bolts.find((x) => !x.on); if (!b) b = bolts.reduce((a, c) => (a.age > c.age ? a : c));
    b.on = true; b.age = 0; b.owner = owner; b.pos.copy(from); b.vel.copy(dirUnit).multiplyScalar(CFG.boltSpeed);
    b.g.visible = true; b.g.position.copy(from); v1.copy(from).add(dirUnit); b.g.lookAt(v1);
  }
  function killBolt(b) { b.on = false; b.g.visible = false; }
  function updateBolts(dt) {
    for (const b of bolts) {
      if (!b.on) continue;
      b.age += dt;
      const sp = b.vel.length(); const len = sp * dt; v2.copy(b.vel).multiplyScalar(1 / sp);
      let tBest = len; let who = null;
      const ts = level.raycast(b.pos.x, b.pos.y, b.pos.z, v2.x, v2.y, v2.z, tBest, true);
      if (ts < tBest) { tBest = ts; who = 'solid'; }
      if (v2.y < -1e-4 && b.pos.y > 0) { const tg = -b.pos.y / v2.y; if (tg < tBest) { tBest = tg; who = 'ground'; } }
      const targets = [ally, player];
      for (const tg of targets) {
        if (!tg || tg.hp <= 0) continue;
        const h = tg === ally ? (ally.kneeling ? 1.15 : 1.8) : 1.8;
        const t = rayCylinderY(b.pos.x, b.pos.y, b.pos.z, v2.x, v2.y, v2.z, tg.pos.x, tg.pos.z, 0.5, 0, h, tBest);
        if (t < tBest) { tBest = t; who = tg; }
      }
      if (who) {
        b.pos.addScaledVector(v2, tBest);
        if (who === player) { player.takeDamage(CFG.boltDamage); if (b.owner) b.owner.aggroUntil = state.time + 4; }
        else if (who === ally) ally.takeDamage(CFG.boltDamage);
        fx.spawn('impact', b.pos, null);
        if (ctx.combat && (who === 'solid' || who === 'ground')) ctx.combat.decal(b.pos, null, who === 'solid' ? level.lastHit : null);
        killBolt(b); continue;
      }
      b.pos.addScaledVector(v2, len); b.g.position.copy(b.pos);
      if (b.age > CFG.boltLife || Math.abs(b.pos.x) > 45 || Math.abs(b.pos.z) > 80 || b.pos.y > 20) killBolt(b);
    }
  }

  // ------------------------------------------------------------ raiders
  function makeRaider() {
    const group = new THREE.Group(); group.name = 'raider'; group.visible = false; root.add(group);
    const sol = A.makeSoldier({ team: 'raider' }); group.add(sol.root); group.add(makeBlobShadow(0.55));
    const r = {
      id: idCounter++, kind: 'raider', root: group, soldier: sol, pos: group.position, hp: CFG.raiderHp, maxHp: CFG.raiderHp,
      dead: false, radius: 0.45, height: 1.8, mode: 'advance', yaw: 0, phase: 0, speed: 0, kneel: 0, flinch: 0, deadT: 0,
      aggroUntil: 0, fireCd: 1.5, strafeDir: 1, strafeT: 2, engT: 4, coverT: 0, coverProne: false, spot: null, noLosT: 0,
      range: 11, los: false, losT: 0, detourT: 0, lastX: 0, lastZ: 0, stuckT: 0, aimAmt: 0, target: null, door: 'A', cooldownSpot: 0
    };
    r.takeHit = function (n) {
      if (r.dead || r.hp <= 0) return 0;
      const dealt = Math.min(n, r.hp); r.hp -= n; r.flinch = 1; 
      if (r.hp <= 0) die(r);
      return dealt;
    };
    r.rayHit = function (ox, oy, oz, dx, dy, dz, maxT) {
      if (r.dead) return null;
      const h = r.kneel > 0.6 ? 1.15 : 1.8;
      const t = rayCylinderY(ox, oy, oz, dx, dy, dz, r.pos.x, r.pos.z, 0.5, 0, h, maxT);
      if (t === Infinity) return null;
      return { t, part: (oy + dy * t) > h - 0.35 ? 'head' : 'body' };
    };
    r.update = (dt) => raiderUpdate(r, dt);
    return r;
  }

  function die(r) {
    r.dead = true; r.hp = 0; r.deadT = 0; r.spot = null;
    // visual-only RNG (not the gameplay stream): fall back/forward with a random twist, slight roll and slide
    const vr = ((r.id * 2654435761 + state.kills * 40503 + 12345) >>> 0) / 4294967296;
    r.fallSign = vr < 0.28 ? -1 : 1; r.fallYaw = (vr - 0.5) * 1.5; r.fallRoll = (((vr * 7.31) % 1) - 0.5) * 0.5; r.fallSlide = 0.25 + ((vr * 3.7) % 1) * 0.35;
    const i = active.indexOf(r); if (i >= 0) active.splice(i, 1);
    corpses.push(r);
    state.kills = (state.kills || 0) + 1;
    v1.copy(r.pos); v1.y = 1.0; fx.spawn('sparks', v1, null); fx.spawn('smoke', v1, null);
    ctx.sfx.play('kill', { pos: r.pos });
  }

  function targetOf(r) {
    if (!player.dead && state.time < r.aggroUntil) return player;
    if (ally.hp > 0) return ally;
    return player;
  }
  function targetY(t) { return t === ally ? (ally.kneeling ? 0.75 : 1.2) : 1.2; }

  function hasLOS(r, t) {
    eye.set(r.pos.x, r.kneel > 0.6 ? 1.0 : 1.45, r.pos.z); chest.set(t.pos.x, targetY(t), t.pos.z);
    return !level.blocked(eye, chest, true);
  }

  function pickCover(r, t) {
    let best = null; let bd = Infinity;
    for (const b of level.coverBoxes) {
      const cx = (b.min.x + b.max.x) / 2; const cz = (b.min.z + b.max.z) / 2; const hx = (b.max.x - b.min.x) / 2; const hz = (b.max.z - b.min.z) / 2;
      if (Math.hypot(cx - r.pos.x, cz - r.pos.z) > 16) continue;
      let dx = t.pos.x - cx; let dz = t.pos.z - cz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const px = -dz; const pz = dx; const ext = Math.abs(px) * hx + Math.abs(pz) * hz;
      for (const sg of [-1, 1]) {
        const sx = cx + px * sg * (ext + 0.75) - dx * 0.3; const sz = cz + pz * sg * (ext + 0.75) - dz * 0.3;
        if (Math.abs(sx) > 33 || Math.abs(sz) > 70 || level.inSolid(sx, sz, 0.4)) continue;
        const dt = Math.hypot(sx - t.pos.x, sz - t.pos.z); if (dt < 6 || dt > r.range + 4) continue;
        eye.set(sx, 1.0, sz); chest.set(t.pos.x, targetY(t), t.pos.z);
        if (level.blocked(eye, chest, true)) continue;
        const d = Math.hypot(sx - r.pos.x, sz - r.pos.z);
        if (d < bd) { bd = d; best = new THREE.Vector3(sx, 0, sz); }
      }
    }
    return best;
  }

  function moveRaider(r, dirx, dirz, speed, dt) {
    const l = Math.hypot(dirx, dirz); if (l < 1e-6) return;
    r.pos.x += dirx / l * speed * dt; r.pos.z += dirz / l * speed * dt;
    level.moveCircle(r.pos, 0.45);
    r.speed = speed;
  }

  function raiderUpdate(r, dt) {
    const t = targetOf(r); r.target = t;
    const tx = t.pos.x - r.pos.x; const tz = t.pos.z - r.pos.z; const dist = Math.hypot(tx, tz) || 0.001;
    const ux = tx / dist; const uz = tz / dist;
    r.losT -= dt; if (r.losT <= 0) { r.los = hasLOS(r, t); r.losT = 0.12 + (r.id % 3) * 0.02; }
    r.speed = 0; r.strafeT -= dt; r.fireCd -= dt; r.flinch = Math.max(0, r.flinch - dt * 4);
    let faceYaw = Math.atan2(-ux, -uz); let wantKneel = 0; let aiming = false;
    const sx0 = r.pos.x; const sz0 = r.pos.z;

    if (r.mode === 'advance') {
      if (r.los && dist <= r.range) { r.mode = 'engage'; r.engT = 3 + rng() * 3; r.fireCd = Math.max(r.fireCd, 0.7 + rng() * 0.7); }
      else {
        // run for cover first when a block/tram is nearby and we are still outside the preferred standoff range
        if (r.coverProne && !r.coverTried && dist < 36 && dist > r.range + 2) {
          r.coverTried = true; const sp2 = pickCover(r, t);
          if (sp2) { r.spot = sp2; r.mode = 'cover'; r.coverT = 0; r.arrived = false; }
        }
        // weave while closing in so a straight hitscan line is harder to hold
        const wv = Math.sin(state.time * 1.9 + r.id * 2.3) * 0.5;
        let dx = ux - uz * wv; let dz = uz + ux * wv;
        if (r.detourT > 0) { r.detourT -= dt; const px = -uz * r.strafeDir; const pz = ux * r.strafeDir; dx = ux * 0.25 + px; dz = uz * 0.25 + pz; }
        moveRaider(r, dx, dz, CFG.runSpeed, dt);
        faceYaw = Math.atan2(-dx, -dz);
        // stuck detection
        const moved = Math.hypot(r.pos.x - sx0, r.pos.z - sz0);
        if (moved < CFG.runSpeed * dt * 0.35) { r.stuckT += dt; if (r.stuckT > 0.35 && r.detourT <= 0) { r.detourT = 1.4; r.stuckT = 0; if (rng() < 0.5) r.strafeDir *= -1; } } else r.stuckT = 0;
        aiming = r.los && dist < CFG.shootRangeMax && r.fireCd <= 0.3;
      }
    } else if (r.mode === 'engage') {
      aiming = true;
      if (!r.los || dist > r.range + 4) { r.noLosT += dt; if (r.noLosT > 0.6) { r.mode = 'advance'; r.noLosT = 0; } } else r.noLosT = 0;
      if (r.strafeT <= 0) { r.strafeDir = rng() < 0.5 ? -1 : 1; r.strafeT = 1.2 + rng() * 2; }
      let mvx = -uz * r.strafeDir; let mvz = ux * r.strafeDir; let sp = CFG.strafeSpeed;
      if (dist < 6.5) { mvx = -ux; mvz = -uz; sp = CFG.strafeSpeed * 1.3; }
      else if (dist > r.range) { mvx = ux; mvz = uz; sp = CFG.runSpeed * 0.8; }
      moveRaider(r, mvx, mvz, sp, dt);
      if (r.speed > 0 && Math.hypot(r.pos.x - sx0, r.pos.z - sz0) < sp * dt * 0.3) r.strafeDir *= -1; // blocked sideways
      r.engT -= dt;
      if (r.engT <= 0 && r.coverProne) {
        const sp2 = pickCover(r, t);
        if (sp2) { r.spot = sp2; r.mode = 'cover'; r.coverT = 0; r.arrived = false; } else r.engT = 2 + rng() * 2;
      } else if (r.engT <= 0) r.engT = 3 + rng() * 3;
    } else if (r.mode === 'cover') {
      aiming = r.los;
      if (!r.spot) r.mode = 'engage';
      else {
        const sx = r.spot.x - r.pos.x; const sz = r.spot.z - r.pos.z; const sd = Math.hypot(sx, sz);
        if (!r.arrived) {
          if (sd < 0.35) { r.arrived = true; r.coverT = 3 + rng() * 2.5; }
          else { moveRaider(r, sx, sz, CFG.runSpeed, dt); faceYaw = Math.atan2(-sx, -sz); aiming = false; if (Math.hypot(r.pos.x - sx0, r.pos.z - sz0) < CFG.runSpeed * dt * 0.3) { r.stuckT += dt; if (r.stuckT > 0.6) { r.arrived = true; r.coverT = 2; } } else r.stuckT = 0; }
        }
        if (r.arrived) {
          wantKneel = 1; r.coverT -= dt;
          if (r.coverT <= 0 || !r.los && r.coverT < 2.0) { r.mode = 'engage'; r.engT = 3 + rng() * 3; r.spot = null; }
        }
      }
    }

    // shooting
    if (r.los && dist < CFG.shootRangeMax && r.fireCd <= 0 && (r.mode !== 'cover' || r.arrived)) {
      fireAt(r, t); r.fireCd = CFG.fireInterval;
    }
    // separation
    for (let i = 0; i < active.length; i++) {
      const o = active[i]; if (o === r || o.kind !== 'raider') continue;
      const dx = r.pos.x - o.pos.x; const dz = r.pos.z - o.pos.z; const d2 = dx * dx + dz * dz;
      if (d2 < 1.0 && d2 > 1e-6) { const d = Math.sqrt(d2); const push = (1 - d) * 0.5; r.pos.x += dx / d * push; r.pos.z += dz / d * push; }
    }
    // pose
    r.yaw = approachAngle(r.yaw, faceYaw, 9 * dt); r.root.rotation.y = r.yaw;
    r.kneel += (wantKneel - r.kneel) * Math.min(1, dt * 8);
    r.aimAmt += ((aiming ? 1 : 0) - r.aimAmt) * Math.min(1, dt * 8);
    r.phase += r.speed * dt * 2.1;
    poseSoldier(r.soldier, { speed: r.speed, phase: r.phase, aim: r.aimAmt, aimPitch: 0, crouch: r.kneel, flinch: r.flinch });
    r.height = r.kneel > 0.6 ? 1.15 : 1.8;
  }

  const bdir = new THREE.Vector3(); const bfrom = new THREE.Vector3(); const baim = new THREE.Vector3();
  function fireAt(r, t) {
    bfrom.set(r.pos.x - Math.sin(r.yaw) * 0.7, r.kneel > 0.6 ? 0.95 : 1.35, r.pos.z - Math.cos(r.yaw) * 0.7);
    baim.set(t.pos.x, targetY(t), t.pos.z);
    bdir.copy(baim).sub(bfrom); const dist = bdir.length(); bdir.multiplyScalar(1 / (dist || 1));
    const err = (t === player ? CFG.errPlayer : CFG.errRookie);
    const a = rng() * Math.PI * 2; const e = Math.sqrt(rng()) * err;
    v3.set(-bdir.z, 0, bdir.x); if (v3.lengthSq() < 1e-6) v3.set(1, 0, 0); v3.normalize();
    v2.crossVectors(bdir, v3).normalize();
    bdir.addScaledVector(v3, Math.cos(a) * e).addScaledVector(v2, Math.sin(a) * e).normalize();
    spawnBolt(bfrom, bdir, r);
    v1.copy(bdir).multiplyScalar(0.5).add(bfrom); fx.spawn('flash', bfrom, v1);
    if (ctx.combat) ctx.combat.enemyShot(bfrom, bdir);
    ctx.sfx.play('bolt', { pos: bfrom });
  }

  function acquireRaider() {
    let r = pool.find((x) => !x.root.visible && !corpses.includes(x) && !active.includes(x));
    if (!r) { r = makeRaider(); pool.push(r); }
    return r;
  }
  function spawnRaider(doorName) {
    const d = level.doors[doorName]; const r = acquireRaider();
    const inward = d.x < 0 ? 1 : -1;
    r.pos.set(d.x + inward * 2.2, 0, d.z + (rng() - 0.5) * 2.2);
    r.hp = r.maxHp = CFG.raiderHp; r.dead = false; r.door = doorName; r.mode = 'advance'; r.kneel = 0; r.aimAmt = 0; r.flinch = 0;
    r.aggroUntil = 0; r.fireCd = 1.2 + rng() * 1.0; r.strafeDir = rng() < 0.5 ? -1 : 1; r.strafeT = 1 + rng() * 2; r.coverProne = rng() < 0.65;
    r.range = CFG.rangeMin + rng() * (CFG.rangeMax - CFG.rangeMin); r.spot = null; r.coverTried = false; r.ambush = false; r.noLosT = 0; r.detourT = 0; r.stuckT = 0; r.los = false; r.losT = 0; r.arrived = false;
    r.yaw = -inward * Math.PI / 2; r.root.rotation.set(0, r.yaw, 0); r.soldier.root.rotation.set(0, 0, 0); r.soldier.root.position.set(0, 0, 0);
    r.root.visible = true; active.push(r); E.released++;
    return r;
  }

  // ------------------------------------------------------------ midfield cover ambush
  // One existing midfield pair (wave 3's first C/B pair) starts crouched BEHIND the block nearest the bell-tower stump instead of
  // walking in from a door at 40 m. They are dormant (not in `active`: no threat, not targetable) until Rookie (or the player)
  // approaches; then: FLANK WARNING + chime -> CFG.ambushWarn s later they emerge beside the cover -> first bolt >= CFG.ambushFirstShot s after that.
  function ambushCover() {
    let best = null; let bd = Infinity;
    for (const b of level.coverBoxes) {
      if (b.tag !== 'block') continue;
      const cx = (b.min.x + b.max.x) / 2; const cz = (b.min.z + b.max.z) / 2; const d = Math.hypot(cx + 9, cz - 9);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function placeAmbush() {
    ambushers.length = 0; E.ambush.state = 'none'; E.ambush.t = 0;
    const b = ambushCover(); if (!b) return;
    const cx = (b.min.x + b.max.x) / 2; const zBack = b.min.z - 0.85; // south face: away from Rookie's approach (W2 is to the north-east)
    const spots = [[cx - 0.9, zBack], [cx + 0.9, zBack]];
    for (let i = 0; i < spots.length; i++) {
      let [x, z] = spots[i];
      if (level.inSolid(x, z, 0.4)) { z = b.max.z + 0.85; if (level.inSolid(x, z, 0.4)) continue; }
      const r = acquireRaider();
      r.pos.set(x, 0, z); r.hp = r.maxHp = CFG.raiderHp; r.dead = false; r.door = i ? 'B' : 'C'; r.mode = 'ambush'; r.ambush = true;
      r.kneel = 1; r.aimAmt = 0; r.flinch = 0; r.aggroUntil = 0; r.fireCd = 9; r.strafeDir = i ? 1 : -1; r.strafeT = 1.5; r.coverProne = true; r.coverTried = true;
      r.range = 16 + i * 2; r.spot = null; r.noLosT = 0; r.detourT = 0; r.stuckT = 0; r.los = false; r.losT = 0; r.arrived = false;
      r.yaw = Math.PI; r.root.rotation.set(0, r.yaw, 0); r.soldier.root.rotation.set(0, 0, 0); r.soldier.root.position.set(0, 0, 0);
      r.root.visible = true; r.height = 1.15; ambushers.push(r);
      poseSoldier(r.soldier, { speed: 0, phase: 0, aim: 0, crouch: 1 });
    }
  }
  function triggerAmbush() {
    E.ambush.state = 'warned'; E.ambush.t = CFG.ambushWarn;
    const r0 = ambushers[0]; const id = r0 ? 'C' : null;
    state.warning = 'FLANK WARNING — RAIDERS BEHIND COVER'; state.warningUntil = state.time + CFG.ambushWarn + 1.6; state.warningDoor = id;
    if (r0) ctx.sfx.play('flank', { pos: r0.pos }); // audioLOL's distinct two-note flank cue (once per reveal)
  }
  function revealAmbush() {
    E.ambush.state = 'revealed';
    for (let i = 0; i < ambushers.length; i++) {
      const r = ambushers[i]; r.ambush = false; r.mode = 'engage'; r.engT = 0; r.noLosT = 0; r.fireCd = CFG.ambushFirstShot + i * 0.5 + rng() * 0.4;
      active.push(r); E.released++;
      const sp = pickCover(r, targetOf(r)); // step out to a spot BESIDE the block with a line to the target
      if (sp) { r.spot = sp; r.mode = 'cover'; r.coverT = 0; r.arrived = false; } else r.mode = 'advance';
    }
    ambushers.length = 0;
  }
  function ambushUpdate(dt) {
    const am = E.ambush;
    if (am.state === 'none' || am.state === 'revealed') return;
    const r0 = ambushers[0]; if (!r0) { am.state = 'revealed'; return; }
    // face the Rookie while crouched (tiny head-turn, keeps them readable but hidden behind the 1.2 m block)
    for (const r of ambushers) {
      const fy = Math.atan2(-(ally.pos.x - r.pos.x), -(ally.pos.z - r.pos.z)); r.yaw = approachAngle(r.yaw, fy, 3 * dt); r.root.rotation.y = r.yaw;
      poseSoldier(r.soldier, { speed: 0, phase: 0, aim: 0, crouch: 1 });
    }
    if (am.state === 'hidden') {
      const dA = Math.hypot(ally.pos.x - r0.pos.x, ally.pos.z - r0.pos.z); const dP = Math.hypot(player.pos.x - r0.pos.x, player.pos.z - r0.pos.z);
      if (dA <= CFG.ambushTrigger || dP <= CFG.ambushPlayerTrigger || state.lastWaypoint >= 3) triggerAmbush();
    } else if (am.state === 'warned') {
      am.t -= dt; if (am.t <= 0) revealAmbush();
    }
  }

  // ------------------------------------------------------------ loader boss
  const L = level.loader;
  const boss = {
    kind: 'loader', root: L.root, hp: CFG.loaderHp, maxHp: CFG.loaderHp, dead: false, activeFlag: false, st: 'dormant', t: 0, cycles: 0,
    radius: 2.2, height: 3.4, pos: L.root.position, yaw: 0, markerLocked: false, open: false, glowV: 0, cycleCount: 0
  };
  E.loader = boss;
  const batteryMats = [];
  if (L.battery) {
    L.battery.traverse((o) => {
      if (o.material) {
        o.material = o.material.clone(); const m = o.material;
        batteryMats.push({ m, base: m.color ? m.color.clone() : null, ei: m.emissiveIntensity !== undefined ? m.emissiveIntensity : 1 });
      }
    });
  }
  // glow halo on the battery
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.visible = false;
  const batteryLocal = L.battery ? L.battery.position.clone() : new THREE.Vector3(0, 1.9, 1.55);
  halo.position.copy(batteryLocal); L.root.add(halo);
  const dark = new THREE.Color(0x2a1a0a);
  function setGlow(v) {
    boss.glowV = v;
    for (const b of batteryMats) {
      if (b.m.emissive) b.m.emissiveIntensity = b.ei * (0.05 + 1.6 * v);
      if (b.m.color && b.base) b.m.color.copy(dark).lerp(b.base, v);
    }
    halo.visible = v > 0.05; halo.material.opacity = 0.55 * v;
  }
  // blast marker
  const marker = new THREE.Group(); marker.visible = false;
  const mDisc = new THREE.Mesh(new THREE.CircleGeometry(CFG.blastR, 40), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const mRing = new THREE.Mesh(new THREE.RingGeometry(CFG.blastR - 0.22, CFG.blastR, 48), new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  marker.add(mDisc, mRing); marker.rotation.x = -Math.PI / 2; marker.position.y = 0.08; scene.add(marker);
  const markerPos = new THREE.Vector3();
  const bw = new THREE.Vector3();
  function batteryWorld(out) {
    L.root.updateMatrixWorld(true);
    if (L.battery) return L.battery.getWorldPosition(out);
    return out.copy(boss.pos).add(new THREE.Vector3(0, 1.9, 1.55));
  }
  boss.rayHit = function (ox, oy, oz, dx, dy, dz, maxT) {
    if (!boss.activeFlag || boss.dead) return null;
    if (boss.st === 'open') {
      batteryWorld(bw);
      const t = raySphere(ox, oy, oz, dx, dy, dz, bw.x, bw.y, bw.z, 0.85, maxT);
      if (t < Infinity) return { t, part: 'battery' };
    }
    const b = L.collider; const t = rayAABB(ox, oy, oz, dx, dy, dz, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, maxT);
    if (t < Infinity) return { t, part: 'shell' };
    return null;
  };
  boss.takeHit = function (n, part) {
    if (!boss.activeFlag || boss.dead) return 0;
    if (boss.st === 'open' && part === 'battery') {
      const dealt = Math.min(n, boss.hp); boss.hp -= n; boss.flash = 1;
      if (boss.hp <= 0) { boss.hp = 0; bossDie(); }
      return dealt;
    }
    return 0;
  };
  boss.update = (dt) => bossUpdate(dt);
  function activateBoss() {
    if (boss.activeFlag || boss.dead) return;
    boss.activeFlag = true; boss.st = 'intro'; boss.t = 0;
    active.push(boss); state.bossWarn = 'SIGNAL LOADER ONLINE'; state.bossWarnUntil = state.time + 3;
    ctx.sfx.play('charge', { pos: boss.pos });
  }
  function bossDie() {
    boss.dead = true; boss.st = 'dead'; boss.t = 0; boss.activeFlag = false;
    const i = active.indexOf(boss); if (i >= 0) active.splice(i, 1);
    state.loaderAlive = false; marker.visible = false; setGlow(0);
    L.collider.makeEmpty();
    state.kills = (state.kills || 0) + 1;
    state.bossWarn = 'LOADER DOWN — GATE OPEN'; state.bossWarnUntil = state.time + 4;
    batteryWorld(bw); fx.spawn('explosion', bw, null); fx.spawn('smoke', bw, null);
    ctx.sfx.play('blast', { pos: boss.pos }); state.shake = 1;
  }
  function bossUpdate(dt) {
    const pd = player.pos; const dx = pd.x - boss.pos.x; const dz = pd.z - boss.pos.z;
    if (boss.dead) {
      boss.t += dt;
      if (boss.t < 2.2) { boss.root.rotation.x = Math.min(0.28, boss.t * 0.2); boss.root.position.y = -Math.min(0.5, boss.t * 0.3); if (Math.floor(boss.t * 6) !== Math.floor((boss.t - dt) * 6)) { batteryWorld(bw); bw.x += (rng() - 0.5) * 2.5; bw.y += rng() * 1.5; bw.z += (rng() - 0.5) * 2.5; fx.spawn(rng() < 0.5 ? 'explosion' : 'sparks', bw, null); } }
      return;
    }
    if (!boss.activeFlag) { setGlow(0.0); return; }
    boss.t += dt;
    // face player slowly
    boss.yaw = approachAngle(boss.yaw, Math.atan2(dx, dz), (boss.st === 'charge' ? 0.5 : 1.1) * dt); boss.root.rotation.y = boss.yaw;
    boss.flash = Math.max(0, (boss.flash || 0) - dt * 5);
    if (boss.st === 'intro') {
      setGlow(0.15 + 0.1 * Math.sin(boss.t * 6));
      if (boss.t >= CFG.introT) startCharge();
    } else if (boss.st === 'charge') {
      const lock = boss.t >= CFG.lockT;
      if (!lock) markerPos.set(pd.x, 0, pd.z);
      marker.position.set(markerPos.x, 0.08, markerPos.z); marker.visible = true;
      const flicker = (Math.sin(boss.t * 22) > 0) ? 1 : 0.15; setGlow(flicker * 0.9);
      mDisc.material.opacity = lock ? 0.38 + 0.2 * Math.sin(boss.t * 30) : 0.22; mRing.material.color.setHex(lock ? 0xffffff : 0xff5a3a);
      mRing.scale.setScalar(1);
      state.bossWarn = lock ? 'IMPACT — GET OUT OF THE CIRCLE!' : 'LOADER CHARGING — MOVE!'; state.bossWarnUntil = state.time + 0.2;
      if (boss.t >= CFG.chargeT) discharge();
    } else if (boss.st === 'open') {
      setGlow(0.85 + 0.15 * Math.sin(boss.t * 9) + (boss.flash || 0) * 0.3);
      if (L.battery) L.battery.scale.setScalar(1.08 + 0.06 * Math.sin(boss.t * 9));
      state.bossWarn = 'BATTERY EXPOSED — FIRE!'; state.bossWarnUntil = state.time + 0.2;
      if (boss.t >= CFG.openT) { boss.st = 'charge'; boss.t = 0; startCharge(true); }
    }
  }
  function startCharge() {
    boss.st = 'charge'; boss.t = 0; markerPos.set(player.pos.x, 0, player.pos.z); marker.visible = true;
    if (L.battery) L.battery.scale.setScalar(1);
    ctx.sfx.play('charge', { pos: boss.pos });
  }
  function discharge() {
    marker.visible = false;
    v1.set(markerPos.x, 0.3, markerPos.z); fx.spawn('explosion', v1, null); fx.spawn('smoke', v1, null);
    ctx.sfx.play('blast', { pos: v1 }); state.shake = Math.min(1, (state.shake || 0) + 0.7); state.flash = 0.5;
    if (Math.hypot(player.pos.x - markerPos.x, player.pos.z - markerPos.z) < CFG.blastR) player.takeDamage(CFG.blastDmg);
    if (Math.hypot(ally.pos.x - markerPos.x, ally.pos.z - markerPos.z) < CFG.blastR) ally.takeDamage(CFG.blastDmg);
    boss.st = 'open'; boss.t = 0; boss.cycleCount++;
  }
  boss.reset = function () {
    boss.hp = boss.maxHp = CFG.loaderHp; boss.dead = false; boss.activeFlag = false; boss.st = 'dormant'; boss.t = 0; boss.cycleCount = 0; boss.yaw = 0;
    L.root.rotation.set(0, 0, 0); L.root.position.copy(L.pos); marker.visible = false; setGlow(0);
    if (L.battery) L.battery.scale.setScalar(1);
    L.collider.copy(L.colliderSrc); state.loaderAlive = true;
  };

  // ------------------------------------------------------------ spawner
  function doorYawText(name) { return DOOR_LABEL[name] || ('DOOR ' + name); }
  function updateSpawner(dt) {
    if (!queue.length) {
      if (E.telegraphDoor) { level.setAlert(E.telegraphDoor, 0); E.telegraphDoor = null; }
      return;
    }
    E.relT -= dt;
    const head = queue[0];
    if (E.relT <= CFG.telegraph) {
      if (E.telegraphDoor !== head) {
        if (E.telegraphDoor) level.setAlert(E.telegraphDoor, 0);
        E.telegraphDoor = head; level.setAlert(head, 1);
        ctx.sfx.play('door', { pos: level.doors[head] }); ctx.sfx.play('flank', { pos: level.doors[head] });
        state.warning = 'FLANK WARNING — ' + doorYawText(head); state.warningUntil = state.time + 2.2; state.warningDoor = head;
      }
    }
    if (E.relT <= 0 && E.raidersAlive() < CFG.maxActive) {
      const d = queue.shift(); spawnRaider(d); E.relT = CFG.releaseEvery;
      level.setAlert(d, 0); E.telegraphDoor = null;
    } else if (E.relT < 0) E.relT = 0;
  }

  E.onWaypoint = function (i) {
    if (fired.has(i)) return false; fired.add(i);
    E.wave = i;
    if (WAVES[i]) {
      const first = queue.length === 0;
      for (const d of WAVES[i]) queue.push(d);
      if (first) E.relT = CFG.telegraph;
    }
    if (i === 5) activateBoss();
    return true;
  };

  E.markFired = function (list) { for (const i of list) fired.add(i); };

  E.update = function (dt) {
    if (state.phase === 'playing') {
      updateSpawner(dt);
      ambushUpdate(dt);
      // proximity-activate the loader if the player blunders next to it early
      if (!boss.activeFlag && !boss.dead && Math.hypot(player.pos.x - boss.pos.x, player.pos.z - boss.pos.z) < 16) activateBoss();
      for (let i = active.length - 1; i >= 0; i--) { const a = active[i]; if (a) a.update(dt); }
      updateBolts(dt);
      computeThreat();
    }
    // corpses fade even after the game ends
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i]; c.deadT += dt;
      const u = Math.min(1, c.deadT / 0.55); const k = u * u * (3 - 2 * u) + (u >= 1 ? 0.05 * Math.sin(Math.min(1, (c.deadT - 0.55) / 0.3) * Math.PI) : 0);
      const sr = c.soldier.root; sr.rotation.order = 'YXZ'; sr.rotation.x = 1.5 * k * (c.fallSign || 1); sr.rotation.y = (c.fallYaw || 0) * u; sr.rotation.z = (c.fallRoll || 0) * u;
      sr.position.y = -0.1 * k; sr.position.z = (c.fallSlide || 0) * u * (c.fallSign || 1); c.root.rotation.y = c.yaw;
      if (c.deadT > 4.5) { c.root.visible = false; corpses.splice(i, 1); }
    }
    if (boss.dead) bossUpdate(dt);
    if (state.phase !== 'playing') for (const b of bolts) if (b.on && b.age > 0.01) { b.g.position.copy(b.pos); }
  };

  function computeThreat() {
    let near = false; let yaw; let best = 13;
    for (const a of active) {
      if (a.dead) continue;
      const d = Math.hypot(a.pos.x - ally.pos.x, a.pos.z - ally.pos.z);
      if (d > 12) continue;
      let vis = d < 6.5;
      if (!vis) { eye.set(a.pos.x, 1.45, a.pos.z); chest.set(ally.pos.x, 1.2, ally.pos.z); vis = !level.blocked(eye, chest, true); }
      if (vis) { near = true; if (d < best) { best = d; yaw = Math.atan2(-(a.pos.x - ally.pos.x), -(a.pos.z - ally.pos.z)); } }
    }
    state.threatNear = near; state.threatYaw = yaw;
  }

  E.killAllRaiders = function () {
    for (let i = active.length - 1; i >= 0; i--) { const a = active[i]; if (a.kind === 'raider') { a.dead = true; a.root.visible = false; active.splice(i, 1); } }
    for (const c of corpses) c.root.visible = false; corpses.length = 0;
    for (const b of bolts) killBolt(b);
    for (const r of ambushers) { r.dead = true; r.root.visible = false; } ambushers.length = 0; E.ambush.state = 'revealed';
    queue.length = 0; if (E.telegraphDoor) { level.setAlert(E.telegraphDoor, 0); E.telegraphDoor = null; }
  };

  E.reset = function () {
    E.killAllRaiders(); fired.clear(); E.wave = 0; E.released = 0; E.relT = 0; E.telegraphDoor = null;
    for (const r of pool) { r.root.visible = false; r.dead = false; }
    for (let i = active.length - 1; i >= 0; i--) active.splice(i, 1);
    for (const k of Object.keys(level.doors)) level.setAlert(k, 0);
    boss.reset(); state.threatNear = false; state.threatYaw = undefined;
    placeAmbush(); E.ambush.state = ambushers.length ? 'hidden' : 'revealed';
  };
  E.reset();
  return E;
}
