// game.js (gamerLOL) — createGame(): owns scene, fixed update order, win/lose, HUD view, debug handle.
import * as THREE from 'three';
import { fallbackAssets } from './compat.js';
import { buildLevel, BEACON_POS } from './level.js';
import { createInput, createPlayer } from './player.js';
import { createAlly } from './ally.js';
import { createEnemies } from './enemies.js';
import { createEffects, createRifle } from './weapons.js';
import { createHUD } from './ui.js';
import { initLook, normQuality } from './render/look.js';
import { createCombat } from './render/combat.js';

export function mulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LANDMARKS = [
  'Cracked ticket hall — convoy radio: "Stay on the route. Q holds Rookie."',
  'Overturned kiosk — flank warning: raiders from door A',
  'Broken tram crossing — raiders from doors B and A',
  'Bell tower stump — raiders from doors C and B',
  'Floodlit repair bay — raiders from doors D and C',
  'Signal gate — the signal-loader wakes. Shoot its battery when it opens!',
  'Friendly outpost — almost there!'
];

export function createGame({ canvas, hud, seed = 1, assets, flags = {} } = {}) {
  const A = assets || fallbackAssets();
  seed = (Number(seed) || 1) >>> 0;

  // ---------------------------------------------------------------- renderer / scene
  let renderer = null;
  const quality = normQuality(flags.quality);
  if (canvas) {
    try {
      // MSAA on the default framebuffer only for the plain (low/medium) path; the high path anti-aliases with SMAA after the composer.
      renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'high', powerPreference: 'high-performance' });
      const headless = typeof navigator !== 'undefined' && navigator.webdriver;
      renderer.setPixelRatio(headless ? 1 : Math.min((typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1) || 1, 1.5));
      renderer.setSize(typeof innerWidth !== 'undefined' ? innerWidth : 960, typeof innerHeight !== 'undefined' ? innerHeight : 540, false);
      renderer.shadowMap.enabled = false; // look.js turns shadows on per quality preset
    } catch (e) { console.error('[game] WebGL init failed', e); renderer = null; }
  }
  const basePR = renderer ? renderer.getPixelRatio() : 1;
  let renderScale = 1;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, (canvas && canvas.clientWidth && canvas.clientHeight) ? canvas.clientWidth / canvas.clientHeight : 16 / 9, 0.1, 400);
  scene.add(camera);

  let gen = mulberry32(seed);
  const rng = () => gen();
  const state = {
    phase: 'ready', time: 0, clock: 0, tick: 0, seed, god: !!flags.god, kills: 0, shots: 0, hits: 0,
    lastWaypoint: -1, hold: false, threatNear: false, loaderAlive: true, shake: 0, damage: 0, flash: 0, hitMarker: null,
    warning: '', warningUntil: 0, bossWarn: '', bossWarnUntil: 0, toast: '', toastUntil: 0, outcome: null
  };
  const input = createInput(canvas);
  const ctx = { scene, camera, input, rng, state, sfx: A.sfx, assets: A, level: null, fx: null };
  const level = buildLevel(scene, rng, A); ctx.level = level;
  const fx = createEffects(scene, A); ctx.fx = fx;
  const player = createPlayer(ctx);
  const combat = createCombat(ctx, player); ctx.combat = combat; // pooled tracers / casings / impact decals / muzzle-light hook
  const ally = createAlly(ctx);
  const enemies = createEnemies(ctx, player, ally);
  const rifle = createRifle(ctx, player, enemies);

  // AAA look (IBL, sun shadows, composer). Safe to fail: the plain renderer path keeps working.
  let look = null;
  if (renderer) { try { look = initLook(renderer, scene, camera, { quality, assets: A, level, player, flags }); ctx.look = look; } catch (e) { console.error('[game] initLook failed', e); look = null; } }
  let hudApi = { update() {} };
  const api = { paused: false, lockMode: false };

  // ---------------------------------------------------------------- helpers
  let seenWp = -1;
  function toast(text, secs = 3) { state.toast = text; state.toastUntil = state.time + secs; }

  function resetRun() {
    gen = mulberry32(seed);
    Object.assign(state, {
      time: 0, tick: 0, kills: 0, shots: 0, hits: 0, lastWaypoint: -1, hold: false, threatNear: false, loaderAlive: true, shake: 0, damage: 0, flash: 0,
      hitMarker: null, warning: '', warningUntil: 0, bossWarn: '', bossWarnUntil: 0, toast: '', toastUntil: 0, outcome: null
    });
    seenWp = -1;
    fx.clear(); combat.reset(); level.resetPickups();
    player.reset(); ally.reset(); enemies.reset(); rifle.reset();
    input.clearTransient();
  }

  function endGame(won, reason) {
    if (state.phase !== 'playing') return;
    state.phase = won ? 'won' : 'lost';
    const route = level.route;
    state.outcome = {
      won, reason, escorted: ally.s, total: route.total, time: state.time, kills: state.kills,
      accuracy: state.shots ? Math.round(100 * state.hits / state.shots) : 0
    };
    input.fire = false; input.releaseLock();
    A.sfx.play(won ? 'win' : 'lose', { pos: player.pos });
    if (!won) A.music.stop();
  }

  function checkTerminal() {
    if (state.phase !== 'playing') return;
    if (player.hp <= 0) return endGame(false, 'You were killed. Rookie never made it to the convoy.');
    if (ally.hp <= 0) return endGame(false, 'Rookie went down. The convoy left without the ignition cell.');
    const d = Math.hypot(ally.pos.x - level.beacon.x, ally.pos.z - level.beacon.z);
    if (d <= 2) endGame(true, 'Rookie reached the convoy beacon with the ignition cell.');
  }

  function onArrive(i) {
    toast(LANDMARKS[i] || '', 4.5);
  }

  function updatePickups() {
    for (const p of level.pickups) {
      if (p.used) continue;
      if (Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z) <= 2) {
        level.collectPickup(p);
        if (p.kind === 'ammo') { rifle.addReserve(72); toast('Ammo cell: +72 reserve', 2.5); }
        else { player.heal(35); ally.heal(35); toast('Repair kit: +35 HP to you and Rookie', 2.5); }
        A.sfx.play('pickup', { pos: p.pos }); state.flash = Math.max(state.flash, 0.18);
      }
    }
  }

  // ---------------------------------------------------------------- update
  function update(dt) {
    state.clock += dt; state.tick++;
    const playing = state.phase === 'playing';
    if (playing) {
      state.time += dt;
      if (input.consumePress('KeyR')) rifle.reload();
      if (input.consumePress('KeyQ')) {
        const hold = ally.toggleHold();
        toast(hold ? 'Rookie: HOLD' + (state.threatNear || ally.gateLocked ? ' (threat/gate overrides)' : '') : 'Rookie: ADVANCE', 1.8);
      }
    } else input.pressed.clear();
    if (state.phase === 'ready') { player.yaw = Math.sin(state.clock * 0.25) * 0.3; }
    player.update(dt);
    enemies.update(dt);
    rifle.update(dt);
    if (playing) updatePickups();
    ally.update(dt);
    while (seenWp < state.lastWaypoint) { seenWp++; enemies.onWaypoint(seenWp); onArrive(seenWp); }
    checkTerminal();
    state.shake *= Math.exp(-5 * dt); if (state.shake < 0.002) state.shake = 0;
    state.damage = Math.max(0, state.damage - dt * 0.9);
    state.flash = Math.max(0, state.flash - dt * 2.2);
    fx.update(dt); combat.update(dt);
    level.update(dt, state.clock);
    if (look) look.update(player.pos, dt);
    if (state.tick % 6 === 0) { camera.getWorldDirection(_fwd); A.setListener(player.pos, _fwd); }
    if (level.waitingUnit) level.waitingUnit.root.rotation.y = 0.4 + Math.sin(state.clock * 0.5) * 0.15;
    hudApi.update(buildView());
  }

  // ---------------------------------------------------------------- HUD view
  const _v = new THREE.Vector3(); const _fwd = new THREE.Vector3();
  const mapSolids = level.solids.filter((b) => b.tag !== 'wall' && b.tag !== 'gate').map((b) => [b.min.x, b.min.z, b.max.x, b.max.z]);
  const mapRoute = level.route.pts.map((p) => [p.x, p.z]);
  const mapDoors = Object.keys(level.doors).map((k) => ({ name: k, x: level.doors[k].x, z: level.doors[k].z, alert: false }));
  const mapPickups = level.pickups.map((p) => ({ kind: p.kind, x: p.pos.x, z: p.pos.z, used: false }));
  const mapView = { px: 0, pz: 0, yaw: 0, solids: mapSolids, route: mapRoute, doors: mapDoors, pickups: [], enemies: [], rookie: { x: 0, z: 0 }, beacon: [BEACON_POS[0], BEACON_POS[1]] };
  function bearing(tx, tz) {
    const dx = tx - player.pos.x; const dz = tz - player.pos.z; const yaw = player.yaw;
    const fx_ = -Math.sin(yaw); const fz_ = -Math.cos(yaw); const rx = Math.cos(yaw); const rz = -Math.sin(yaw);
    return Math.atan2(dx * rx + dz * rz, dx * fx_ + dz * fz_);
  }
  function buildView() {
    const boss = enemies.loader;
    const route = level.route;
    // rookie arrow / marker
    _v.set(ally.pos.x, 2.25, ally.pos.z).project(camera);
    const on = _v.z < 1 && Math.abs(_v.x) < 0.88 && Math.abs(_v.y) < 0.82;
    const rd = Math.hypot(ally.pos.x - player.pos.x, ally.pos.z - player.pos.z);
    const arrow = { ang: bearing(ally.pos.x, ally.pos.z), dist: rd, on, sx: _v.x * 0.5 + 0.5, sy: -_v.y * 0.5 + 0.5 };
    let doorArrow = null;
    if (enemies.telegraphDoor && level.doors[enemies.telegraphDoor]) {
      const d = level.doors[enemies.telegraphDoor]; doorArrow = { ang: bearing(d.x, d.z), name: enemies.telegraphDoor };
    }
    mapView.px = player.pos.x; mapView.pz = player.pos.z; mapView.yaw = player.yaw;
    mapView.rookie.x = ally.pos.x; mapView.rookie.z = ally.pos.z;
    mapView.pickups.length = 0; for (const p of level.pickups) if (!p.used) mapView.pickups.push({ kind: p.kind, x: p.pos.x, z: p.pos.z });
    mapView.enemies.length = 0; for (const a of enemies.active) mapView.enemies.push({ x: a.pos.x, z: a.pos.z, boss: a.kind === 'loader' });
    for (const d of mapDoors) d.alert = enemies.telegraphDoor === d.name;
    let warning = '';
    if (state.bossWarnUntil > state.time && boss && boss.activeFlag) warning = state.bossWarn;
    else if (state.warningUntil > state.time) warning = state.warning;
    else if (state.bossWarnUntil > state.time) warning = state.bossWarn;
    let objective = 'Escort Rookie to the convoy beacon';
    if (state.lastWaypoint < 0) objective = 'Follow the route — clear the way for Rookie';
    if (state.loaderAlive && state.lastWaypoint >= 5) objective = 'Break the signal-loader: shoot its battery when it opens';
    const hm = state.hitMarker;
    return {
      phase: state.phase, hp: player.hp, maxHp: player.maxHp, allyHp: ally.hp, allyMax: ally.maxHp, status: ally.status,
      meters: route.total - ally.s, mag: rifle.mag, reserve: rifle.reserve, reloading: rifle.reloading, reloadPct: rifle.reloading ? rifle.reloadT / 1.6 : 0,
      warning, blocked: rifle.blocked, hit: hm || { n: 0 }, damage: state.damage, flash: state.flash,
      bossActive: !!(boss && boss.activeFlag), bossHp: boss ? boss.hp : 0, bossMax: boss ? boss.maxHp : 300, bossState: boss ? boss.st : 'dormant',
      arrow, doorArrow, map: mapView, toast: state.toastUntil > state.time ? state.toast : '', objective, outcome: state.outcome,
      hold: ally.hold, kills: state.kills
    };
  }

  // ---------------------------------------------------------------- render / resize
  let lastRenderT = 0;
  function render(dt) {
    if (!renderer) return;
    if (dt === undefined) { const n = typeof performance !== 'undefined' ? performance.now() : 0; dt = lastRenderT ? Math.min(0.1, (n - lastRenderT) / 1000) : 1 / 60; lastRenderT = n; }
    try { if (look) look.render(dt); else renderer.render(scene, camera); } catch (e) { console.error('[render]', e); }
  }
  function setRenderScale(sc) {
    sc = Math.max(0.3, Math.min(1, sc || 1)); renderScale = sc;
    if (renderer) { renderer.setPixelRatio(basePR * sc); if (look) look.setScale(sc); }
    return sc;
  }
  function resize(w, h) {
    w = w || (typeof innerWidth !== 'undefined' ? innerWidth : 960); h = h || (typeof innerHeight !== 'undefined' ? innerHeight : 540);
    if (renderer) { renderer.setSize(w, h, false); if (look) look.resize(); }
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }
  function setQuality(q) { return look ? look.setQuality(q) : null; }

  // ---------------------------------------------------------------- debug / control handle
  function start(lock, opts = {}) {
    if (state.phase !== 'ready') return false;
    state.phase = 'playing'; api.lockMode = !!lock;
    if (lock) input.requestLock(); else input.keyboardAim = true;
    if (!opts.silent) { A.unlockAudio(); A.music.start(); }
    toast('Rookie walks on his own. Q = hold / advance, R = reload', 4);
    return true;
  }
  function restart() {
    resetRun(); state.phase = 'playing';
    if (api.lockMode) input.requestLock();
    A.unlockAudio(); A.music.start();
    toast('Rookie walks on his own. Q = hold / advance, R = reload', 4);
    return true;
  }
  function reset() { resetRun(); state.phase = 'ready'; }
  function step(n = 1) { n = Math.max(0, Math.floor(n)); for (let i = 0; i < n; i++) update(1 / 60); render(); return state.tick; }
  function rookieTo(i) {
    i = Math.max(0, Math.min(6, i | 0));
    ally.setWaypoint(i); enemies.onWaypoint(i); seenWp = Math.max(seenWp, i); onArrive(i);
    return i;
  }
  function skipToLoader() {
    enemies.killAllRaiders(); enemies.markFired([0, 1, 2, 3, 4]);
    ally.setWaypoint(5); seenWp = 5; enemies.onWaypoint(5); onArrive(5);
    player.teleport(-5, -33, Math.atan2(-5, 17)); input.dx = input.dy = 0;
    return true;
  }
  function forceWin() {
    if (state.phase === 'ready') state.phase = 'playing';
    enemies.killAllRaiders();
    ally.setRouteDistance(level.route.total); ally.hp = Math.max(ally.hp, 1);
    player.teleport(-2.8, -57, 0); player.hp = Math.max(player.hp, 1);
    checkTerminal(); hudApi.update(buildView()); render(); return state.phase;
  }
  function forceLose(who = 'player') {
    if (state.phase === 'ready') state.phase = 'playing';
    if (who === 'ally' || who === 'rookie') ally.hp = 0; else player.hp = 0;
    checkTerminal(); hudApi.update(buildView()); render(); return state.phase;
  }
  Object.assign(api, {
    state, player, ally, enemies, rifle, level, scene, camera, renderer, input, fx, ctx, combat, lookFx: look, hudApi: null, keys: input.keys,
    update, render, resize, setQuality, start, restart, reset, setRenderScale, get renderScale() { return renderScale; },
    teleport(x, z) { player.teleport(x, z); return [player.pos.x, player.pos.z]; },
    setGodMode(b) { state.god = !!b; return state.god; },
    pause() { api.paused = true; }, resume() { api.paused = false; },
    step, rookieTo, skipToLoader, forceWin, forceLose,
    look(yaw, pitch) { if (yaw !== undefined) player.yaw = yaw; if (pitch !== undefined) player.pitch = pitch; player.updateCamera(0, true); },
    clearEnemies() { enemies.killAllRaiders(); },
    view() { return buildView(); },
    stats() {
      if (!renderer) return null;
      const li = look ? look.info() : null; const ri = renderer.info;
      return {
        calls: li ? li.calls : ri.render.calls, triangles: li ? li.triangles : ri.render.triangles, geometries: ri.memory.geometries, textures: ri.memory.textures,
        programs: ri.programs ? ri.programs.length : 0, quality: li ? li.quality : 'plain', hdri: li ? li.hdri : 'n/a', composer: li ? li.composer : 'off', shadows: li ? li.shadows : false, look: li, fx: combat.stats()
      };
    },
    dispose() { input.dispose(); if (look) look.dispose(); if (renderer) renderer.dispose(); }
  });
  // __game.look stays the legacy look(yaw, pitch) function (QA scripts use it); the render-look API hangs off it as properties: __game.look.info(), .ready, .setQuality()...
  if (look) { for (const k of ['info', 'ready', 'flash', 'setQuality', 'setScale', 'scan', 'sunDir']) api.look[k] = look[k]; Object.defineProperty(api.look, 'quality', { get: () => look.quality }); }
  hudApi = createHUD(hud, { onStart: (lock) => start(lock), onRestart: () => restart() });
  api.hudApi = hudApi;
  resetRun();
  hudApi.update(buildView());
  return api;
}
