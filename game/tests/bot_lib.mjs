// bot_lib.mjs — aim-bot playthrough shared by logic_smoke.mjs (node, no WebGL) and browser_iter2.mjs (real page, software WebGL).
// runBot(g, THREE, {seed, err, turn, quiet, renderEvery, onProgress}) -> result object. Never touches the DOM; uses g.update()/g.step().
export function runBot(g, THREE, o = {}) {
  const TICK = 1 / 60; const botSeed = o.seed || 1; const aimErr = o.err !== undefined ? o.err : 0.012; const turnRate = o.turn !== undefined ? o.turn : 4;
  const flag = (n) => n === '--quiet' && !!o.quiet; const arg = (n, d) => (n === 'turn' ? turnRate : d);
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const P = g.player; const R = g.ally; const E = g.enemies; const inp = g.input;
  const rnd = (() => { let a = 12345 + botSeed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
  let holdUsed = 0;
  const camPos = new THREE.Vector3(); const tgt = new THREE.Vector3();
  let t = 0; let maxT = 60 * 60 * 10;
  let rookieHits = 0; let playerHits = 0; const oRT = R.takeDamage; R.takeDamage = function (n) { const r = oRT.call(R, n); if (r) rookieHits++; return r; }; const oPT = P.takeDamage; P.takeDamage = function (n) { const r = oPT.call(P, n); if (r) playerHits++; return r; };
  const step1 = () => { if (o.renderEvery && t % o.renderEvery === 0) g.step(1); else g.update(TICK); };
  while (g.state.phase === 'playing' && t < maxT) {
    // choose target: nearest raider to ROOKIE (threats), else loader if open
    let best = null; let bd = 1e9;
    for (const a of E.active) {
      if (a.kind === 'loader') { if (a.st === 'open') { best = a; bd = -1; } continue; }
      const d = Math.hypot(a.pos.x - R.pos.x, a.pos.z - R.pos.z) + 0.3 * Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z);
      if (d < bd) { bd = d; best = a; }
    }
    // movement goal: stand ~7 m from Rookie on the approach side of the enemy; otherwise near rookie
    let goal = new THREE.Vector3(R.pos.x, 0, R.pos.z + 5);
    const boss = E.loader;
    if (boss.activeFlag) { goal.set(-4, 0, -35); }
    let mvx = 0; let mvz = 0;
    // dodge boss circle
    let dodge = false;
    if (boss.activeFlag && boss.st === 'charge' && boss.t > 0.3) { dodge = true; }
    camPos.copy(g.camera.position);
    if (best) {
      if (best.kind === 'loader') { g.ctx.level.loader.battery.getWorldPosition(tgt); }
      else tgt.set(best.pos.x, best.kneel > 0.6 ? 0.7 : 1.1, best.pos.z);
      const dx = tgt.x - camPos.x; const dy = tgt.y - camPos.y; const dz = tgt.z - camPos.z; const dl = Math.hypot(dx, dy, dz);
      const wy = Math.atan2(-dx, -dz); const wp = Math.asin(dy / dl); const turn = arg('turn', 4) * TICK; // limited human-like turn rate (rad/s)
      let dyaw = ((wy - P.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; dyaw = Math.max(-turn, Math.min(turn, dyaw));
      P.yaw += dyaw + (rnd() - 0.5) * aimErr * 0.5; P.pitch += Math.max(-turn, Math.min(turn, wp - P.pitch)) + (rnd() - 0.5) * aimErr * 0.5;
      const aimed = Math.abs(((wy - P.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.06 + aimErr;
      const inRange = dl < 45 && (best.kind !== 'loader' || best.st === 'open');
      if (inRange && aimed) { inp.fire = true; } else inp.fire = false;
    } else inp.fire = false;
    // walk toward goal (camera-relative keys)
    const gx = goal.x - P.pos.x; const gz = goal.z - P.pos.z; const gd = Math.hypot(gx, gz);
    if (dodge) { const mx = P.pos.x - boss.pos.x; mvx = Math.sign(mx || 1) * 1; const fxv = -Math.sin(P.yaw); const fzv = -Math.cos(P.yaw); const rx = Math.cos(P.yaw); const rz = -Math.sin(P.yaw); mvx = 0; const wantx = Math.sign(mx || 1); mvz = 0; const f = wantx * 0 ; const rr = wantx * rx; const ff = wantx * fxv; inp.keys.delete('KeyW'); inp.keys.delete('KeyS'); inp.keys.delete('KeyA'); inp.keys.delete('KeyD'); inp.keys.add(rr > 0.3 ? 'KeyD' : rr < -0.3 ? 'KeyA' : 'KeyD'); if (ff > 0.3) inp.keys.add('KeyW'); else if (ff < -0.3) inp.keys.add('KeyS'); inp.keys.delete('ShiftLeft'); }
    else {
      inp.keys.delete('KeyW'); inp.keys.delete('KeyS'); inp.keys.delete('KeyA'); inp.keys.delete('KeyD');
      if (gd > 1.5) {
        const dxn = gx / gd; const dzn = gz / gd; const fxv = -Math.sin(P.yaw); const fzv = -Math.cos(P.yaw); const rx = Math.cos(P.yaw); const rz = -Math.sin(P.yaw);
        const f = dxn * fxv + dzn * fzv; const r = dxn * rx + dzn * rz;
        if (f > 0.3) inp.keys.add('KeyW'); else if (f < -0.3) inp.keys.add('KeyS'); if (r > 0.3) inp.keys.add('KeyD'); else if (r < -0.3) inp.keys.add('KeyA');
      }
    }
    if (g.rifle.mag < 6 && !g.rifle.reloading && (!best || bd > 25)) inp.press('KeyR');
    if (g.rifle.mag === 0) inp.press('KeyR');
    // grab pickups when hurt/low
    step1(); t++;
    if (!o.quiet && t % 600 === 0) console.log(`      t=${(t / 60).toFixed(0)}s wp=${R.waypointIndex} status=${R.status} hp=${P.hp}/${R.hp} mag=${g.rifle.mag}/${g.rifle.reserve} raiders=${E.raidersAlive()} q=${E.queue.length} kills=${g.state.kills} boss=${E.loader.hp}`);
  }
  R.takeDamage = oRT; P.takeDamage = oPT;
  const oc = g.state.outcome;
  return { phase: g.state.phase, simTime: g.state.time, wallMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0, kills: g.state.kills, playerHp: P.hp, rookieHp: R.hp, rookieHits, playerHits, accuracy: oc ? oc.accuracy : null, reserve: g.rifle.reserve, reason: oc ? oc.reason : '', ticks: t };
}
