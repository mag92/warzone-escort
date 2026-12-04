// ambush_check.mjs — no-fire check of the midfield cover ambush (iteration 2, item 4) + pickup exactly-once check (item 7).
//   node game/tests/ambush_check.mjs [--seed=N]
import { register } from 'node:module';
register('./three_hook.mjs', import.meta.url);
const args = process.argv.slice(2);
const SEED = Number((args.find((a) => a.startsWith('--seed=')) || '--seed=1').split('=')[1]);
const THREE = await import('three');
const { loadAssets } = await import('../src/compat.js');
const { createGame } = await import('../src/game.js');
const { CFG } = await import('../src/enemies.js');
const assets = await loadAssets();
const origWarn = console.warn; console.warn = () => {};
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } else console.log('ok:   ' + m); };
const T = 1 / 60;

function game(flags) {
  const g = createGame({ canvas: null, hud: null, seed: SEED, assets, flags });
  const log = []; const orig = g.ctx.sfx.play;
  g.ctx.sfx.play = (n, o) => { log.push({ n, t: g.state.time }); return orig.call(g.ctx.sfx, n, o); };
  g.start(false, { silent: true }); g.log = log; return g;
}

// ---- A: hold before the reveal keeps Rookie back, no raiders awake ----
{
  const g = game({ god: true }); const E = g.enemies;
  ok(E.ambushers.length === 2 && E.ambush.state === 'hidden', 'two raiders start hidden behind cover (' + E.ambushers.map((r) => r.pos.x.toFixed(1) + ',' + r.pos.z.toFixed(1)).join(' | ') + ')');
  ok(!E.active.some((a) => a.ambush), 'hidden pair is not in active (no threat / not targetable)');
  const blk = g.level.coverBoxes.find((b) => Math.abs((b.min.x + b.max.x) / 2 + 7) < 4 && Math.abs((b.min.z + b.max.z) / 2 - 6) < 4);
  ok(!!blk && E.ambushers.every((r) => r.pos.z < blk.min.z), 'pair stands behind (south of) the midfield block');
  // put Rookie 28 m (route distance) before the ambush trigger, on the W2->W3 leg, then hold
  const wp2 = g.ally.wpS[2]; g.rookieTo(2); E.queue.length = 0; E.active.length = 0;
  g.ally.setRouteDistance(wp2 + 2); g.input.press('KeyQ'); g.step(2);
  const s0 = g.ally.s; g.step(60 * 40);
  ok(g.ally.hold && Math.abs(g.ally.s - s0) < 0.05, 'Q-hold before the reveal keeps Rookie back (s ' + s0.toFixed(2) + ' -> ' + g.ally.s.toFixed(2) + ', status ' + g.ally.status + ')');
  ok(E.ambush.state === 'hidden', 'no reveal while Rookie is held far away (state ' + E.ambush.state + ')');
  g.dispose();
}

// ---- B: no-fire run: Rookie approaches; reveal -> warning >= 1 s before first bolt; raider emerges within 20 m and threatens Rookie ----
{
  const g = game({ god: true }); const E = g.enemies;
  g.rookieTo(2); E.queue.length = 0; // skip wave-2 raiders: isolate the ambush
  for (let i = E.active.length - 1; i >= 0; i--) { const a = E.active[i]; if (a.kind === 'raider' && !a.ambush) { a.dead = true; a.root.visible = false; E.active.splice(i, 1); } }
  g.ally.setRouteDistance(g.ally.wpS[2] + 0.5);
  let warnT = -1; let revealT = -1; let firstBoltT = -1; let dAtReveal = -1; let threatAt = -1; let hpLost = 0; const hp0 = g.ally.hp;
  for (let i = 0; i < 60 * 90 && g.state.phase === 'playing'; i++) {
    g.step(1);
    if (warnT < 0 && E.ambush.state === 'warned') warnT = g.state.time;
    if (revealT < 0 && E.ambush.state === 'revealed') { revealT = g.state.time; const r = E.active.find((a) => a.kind === 'raider'); dAtReveal = r ? Math.hypot(r.pos.x - g.ally.pos.x, r.pos.z - g.ally.pos.z) : -1; }
    const b = g.log.find((x) => x.n === 'bolt' && x.t >= warnT && warnT >= 0);
    if (b && firstBoltT < 0) firstBoltT = b.t;
    if (threatAt < 0 && revealT >= 0 && g.ally.status === 'THREAT') threatAt = g.state.time;
    if (threatAt >= 0 && g.state.time > threatAt + 3) break;
  }
  console.log(`      warn@${warnT.toFixed(2)}s reveal@${revealT.toFixed(2)}s firstBolt@${firstBoltT.toFixed(2)}s distAtReveal=${dAtReveal.toFixed(1)}m threat@${threatAt.toFixed(2)}s rookieS=${g.ally.s.toFixed(1)} alarmCues=${g.log.filter((x) => x.n === 'flank').length}`);
  ok(warnT > 0 && firstBoltT - warnT >= 1.0, 'flank warning precedes first incoming bolt by ' + (firstBoltT - warnT).toFixed(2) + ' s (>= 1.0)');
  ok(dAtReveal > 0 && dAtReveal <= 20, 'raider emerges within 20 m of Rookie (' + dAtReveal.toFixed(1) + ' m)');
  ok(threatAt > 0, 'revealed raiders threaten Rookie (THREAT status) with no player fire');
  ok(g.log.filter((x) => x.n === 'flank').length === 1, 'exactly one reveal cue');
  ok(CFG.raiderHp === 50 && CFG.boltDamage === 8 && CFG.fireInterval === 2.0, 'no HP/damage/fire-rate inflation');
  g.dispose();
}

// ---- C: pickups change their resource exactly once ----
{
  const g = game({}); const P = g.player; const R = g.ally;
  const ammo = g.level.pickups.find((p) => p.kind === 'ammo'); const kit = g.level.pickups.find((p) => p.kind === 'kit');
  g.enemies.killAllRaiders(); g.state.god = true;
  const r0 = g.rifle.reserve; g.teleport(ammo.pos.x, ammo.pos.z); g.step(5); g.step(120);
  ok(ammo.used && g.rifle.reserve === r0 + 72, 'ammo cell: reserve ' + r0 + ' -> ' + g.rifle.reserve + ' exactly once (+72) after standing on it for 2 s');
  P.hp = 40; R.hp = 50; g.teleport(kit.pos.x, kit.pos.z); g.step(5); g.step(120);
  ok(kit.used && P.hp === 75 && R.hp === 85, 'repair kit: player 40 -> ' + P.hp + ', Rookie 50 -> ' + R.hp + ' exactly once (+35 each)');
  g.teleport(ammo.pos.x + 5, ammo.pos.z); g.step(10); g.teleport(ammo.pos.x, ammo.pos.z); g.step(60);
  ok(g.rifle.reserve === r0 + 72, 'used pickup does not trigger again');
  g.dispose();
}
console.warn = origWarn;
console.log(fails ? `\n${fails} FAILED` : '\nALL OK'); process.exit(fails ? 1 : 0);
