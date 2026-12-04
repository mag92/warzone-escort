// logic_smoke.mjs — headless (no WebGL) gameplay logic test + simple bot.  Run:  node game/tests/logic_smoke.mjs [--bot] [--seed=N] [--quiet]
import { register } from 'node:module';
register('./three_hook.mjs', import.meta.url);
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const arg = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? Number(a.split('=')[1]) : d; };
const SEED = arg('seed', 1);
const THREE = await import('three');
const { loadAssets } = await import('../src/compat.js');
const { createGame } = await import('../src/game.js');
const assets = await loadAssets();
const { CFG } = await import('../src/enemies.js');
if (arg('errR', 0)) CFG.errRookie = arg('errR', 0); if (arg('errP', 0)) CFG.errPlayer = arg('errP', 0);

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } else if (!flag('--quiet')) console.log('ok:   ' + m); };
const origWarn = console.warn; console.warn = () => {};

function mk(seed = SEED, flags = {}) { return createGame({ canvas: null, hud: null, seed, assets, flags }); }
const TICK = 1 / 60;

// ---------------------------------------------------------------- structural checks
{
  const g = mk();
  const L = g.level;
  ok(L.waypoints.length === 7, '7 waypoints');
  ok(Object.keys(L.doors).join('') === 'ABCD', 'doors A-D');
  ok(L.solids.filter((b) => b.tag === 'block').length === 5 && L.solids.filter((b) => b.tag === 'tram').length === 4, '5 blocks + 4 trams colliders');
  ok(L.pickups.length === 4 && L.pickups.filter((p) => p.kind === 'ammo').length === 2, '4 pickups (2 ammo, 2 kit)');
  ok(L.beacon instanceof THREE.Vector3, 'beacon vector');
  ok(g.state.phase === 'ready', 'phase ready at boot');
  // route clearance from solids (3 m corridor => 1.5 m half width)
  let worst = Infinity; let wn = '';
  for (const b of L.solids) {
    if (b.tag === 'wall' || b.tag === 'loader') continue;
    for (let s = 0; s < L.route.total; s += 0.5) {
      const p = L.route.pointAt(s); const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)); const cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
      const d = Math.hypot(p.x - cx, p.z - cz); if (d < worst) { worst = d; wn = b.tag + '@' + ((b.min.x + b.max.x) / 2) + ',' + ((b.min.z + b.max.z) / 2); }
    }
  }
  ok(worst >= 1.9, 'route corridor clear of solids (min gap ' + worst.toFixed(2) + ' m near ' + wn + ')');
  ok(Math.abs(L.route.total - 209) < 8, 'route length ' + L.route.total.toFixed(1));
  // collision
  const p = new THREE.Vector3(-10, 0, 48); L.moveCircle(p, 0.45); ok(!L.inSolid(p.x, p.z, 0.44), 'moveCircle pushes out of block');
  ok(L.raycast(-10, 1, 60, 0, 0, -1, 50, false) < Infinity, 'ray hits block at y=1');
  ok(L.raycast(-10, 1.4, 60, 0, 0, -1, 50, false) === Infinity, 'ray passes over block at y=1.4');
  ok(L.raycast(-10, 1.4, 60, 0, 0, -1, 50, true) < Infinity, 'cover ray blocked at y=1.4');
  g.dispose();
}

// ---------------------------------------------------------------- flow checks
{
  const g = mk(SEED, { god: true });
  g.start(false, { silent: true });
  ok(g.state.phase === 'playing', 'start() -> playing');
  g.step(60);
  ok(g.state.tick === 60, 'step(60) advanced 60 ticks');
  ok(g.ally.s > 0.5, 'rookie advanced along route (' + g.ally.s.toFixed(2) + ' m)');
  g.input.press('KeyW'); g.step(60); g.input.release('KeyW');
  ok(g.player.pos.z < 65, 'W moves player forward (z=' + g.player.pos.z.toFixed(2) + ')');
  g.teleport(0, 0); ok(Math.abs(g.player.pos.x) < 4 && Math.abs(g.player.pos.z) < 4, 'teleport');
  // hold toggle
  g.input.press('KeyQ'); g.step(2); ok(g.ally.hold === true && g.ally.status === 'YOUR HOLD', 'Q -> YOUR HOLD (' + g.ally.status + ')');
  g.step(40); const s0 = g.ally.s; g.step(60); ok(Math.abs(g.ally.s - s0) < 0.05, 'rookie stays on hold');
  g.input.press('KeyQ'); g.step(2); ok(g.ally.status === 'MOVING', 'Q again -> MOVING');
  // waypoint events
  g.rookieTo(1); g.step(1);
  ok(g.enemies.queue.length === 4 || g.enemies.active.length > 0, 'W1 queues raiders from A');
  g.step(60 * 10);
  ok(g.enemies.raidersAlive() > 0, 'raiders released (' + g.enemies.raidersAlive() + ')');
  ok(g.enemies.queue.length + g.enemies.raidersAlive() + g.state.kills >= 4, 'wave accounted for');
  // threat -> THREAT status
  g.step(60 * 20);
  console.log('      after 20s: status=' + g.ally.status + ' raiders=' + g.enemies.raidersAlive() + ' allyHp=' + g.ally.hp + ' playerHp=' + g.player.hp);
  // pickups
  const kit = g.level.pickups.find((p) => p.kind === 'kit'); g.player.hp = 50; g.teleport(kit.pos.x, kit.pos.z); g.step(2);
  ok(kit.used && g.player.hp === 85, 'repair kit collected (+35)');
  const ammo = g.level.pickups.find((p) => p.kind === 'ammo'); const r0 = g.rifle.reserve; g.teleport(ammo.pos.x, ammo.pos.z); g.step(2);
  ok(ammo.used && g.rifle.reserve === r0 + 72, 'ammo cell collected (+72)');
  // reload
  g.rifle.mag = 3; g.input.press('KeyR'); g.step(2); ok(g.rifle.reloading, 'R starts reload'); g.step(100); ok(g.rifle.mag === 24 && !g.rifle.reloading, 'reload finishes (mag ' + g.rifle.mag + ')');
  // forced endings
  g.forceWin(); ok(g.state.phase === 'won', 'forceWin -> won'); ok(g.state.outcome && g.state.outcome.won, 'outcome recorded');
  g.restart(); ok(g.state.phase === 'playing' && g.ally.s === 0 && g.state.kills === 0 && g.level.pickups.every((p) => !p.used), 'restart resets run');
  g.forceLose('ally'); ok(g.state.phase === 'lost', 'forceLose(ally) -> lost (god mode must not block forced HP=0)');
  g.restart(); g.forceLose('player'); ok(g.state.phase === 'lost', 'forceLose(player) -> lost');
  // death resolves before arrival on same tick
  g.restart(); g.ally.setRouteDistance(g.level.route.total); g.player.hp = 0; g.step(1); ok(g.state.phase === 'lost', 'death beats arrival on same tick');
  g.dispose();
}

// ---------------------------------------------------------------- determinism
{
  const run = () => {
    const g = mk(7, { god: true }); g.start(false, { silent: true }); g.rookieTo(2); g.step(60 * 25);
    const sig = g.enemies.active.map((a) => a.pos.x.toFixed(3) + ',' + a.pos.z.toFixed(3)).join('|') + '#' + g.state.kills + '#' + g.ally.s.toFixed(3);
    g.dispose(); return sig;
  };
  const a = run(); const b = run(); ok(a === b, 'same seed => identical state after 25 s');
}

// ---------------------------------------------------------------- boss
{
  const g = mk(SEED, { god: true }); g.start(false, { silent: true });
  g.skipToLoader(); g.step(5);
  const B = g.enemies.loader;
  ok(B.activeFlag && g.enemies.active.includes(B), 'loader active after skipToLoader');
  let sawCharge = false; let sawOpen = false; let blastHit = false;
  g.state.god = false; const hp0 = g.player.hp;
  for (let i = 0; i < 60 * 14; i++) { g.step(1); if (B.st === 'charge') sawCharge = true; if (B.st === 'open') sawOpen = true; }
  ok(sawCharge && sawOpen, 'loader cycles charge -> open');
  // battery only vulnerable when open
  g.state.god = true;
  let guard = 0; while (B.st !== 'charge' && guard++ < 2000) g.step(1);
  ok(B.takeHit(25, 'battery') === 0, 'battery immune while closed/charging');
  guard = 0; while (B.st !== 'open' && guard++ < 2000) g.step(1);
  const h0 = B.hp; B.takeHit(25, 'battery'); ok(B.hp === h0 - 25, 'battery takes damage when open');
  B.takeHit(25, 'shell'); ok(B.hp === h0 - 25, 'shell immune');
  while (B.hp > 0) B.takeHit(25, 'battery');
  g.step(2);
  ok(B.dead && g.state.loaderAlive === false, 'loader dies at 0 battery HP');
  ok(g.level.loader.collider.isEmpty(), 'loader collider removed');
  g.dispose();
}

// ---------------------------------------------------------------- bot playthrough (optional)
if (flag('--bot')) {
  const { runBot } = await import('./bot_lib.mjs');
  const g = mk(SEED, {}); g.start(false, { silent: true });
  const r = runBot(g, THREE, { seed: SEED, err: arg('err', 0.012), turn: arg('turn', 4), quiet: flag('--quiet') });
  console.log(`BOT RESULT rookieHits=${r.rookieHits} playerHits=${r.playerHits} seed=${SEED} phase=${r.phase} time=${r.simTime.toFixed(0)}s (sim) wall=${(r.wallMs / 1000).toFixed(1)}s kills=${r.kills} playerHp=${r.playerHp} rookieHp=${r.rookieHp} acc=${r.accuracy}% reserve=${r.reserve} ${r.reason}`);
  ok(r.phase === 'won', 'non-god bot clear wins');
  g.dispose();
}

console.warn = origWarn;
console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
