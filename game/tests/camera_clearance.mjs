// camera_clearance.mjs — measures the px distance (1280x720) between screen centre (reticle) and the player silhouette while idle/moving/firing.
import { register } from 'node:module';
register('./three_hook.mjs', import.meta.url);
const THREE = await import('three');
const { loadAssets } = await import('../src/compat.js');
const { createGame } = await import('../src/game.js');
const assets = await loadAssets();
const W = 1280; const H = 720;
const origWarn = console.warn; console.warn = () => {};
const g = createGame({ canvas: null, hud: null, seed: 1, assets, flags: { god: true } });
g.start(false, { silent: true });
g.camera.aspect = W / H; g.camera.updateProjectionMatrix();
const v = new THREE.Vector3();
function silhouette() {
  g.player.root.updateMatrixWorld(true); g.camera.updateMatrixWorld(true);
  let minx = 1e9; let maxx = -1e9; let miny = 1e9; let maxy = -1e9; let n = 0;
  let nearest = 1e9; // min euclid distance of any projected vertex to centre
  g.player.root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.distanceTo(g.camera.position) < 0.3) continue;
      v.project(g.camera); if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * W; const sy = (-v.y * 0.5 + 0.5) * H; n++;
      minx = Math.min(minx, sx); maxx = Math.max(maxx, sx); miny = Math.min(miny, sy); maxy = Math.max(maxy, sy);
      nearest = Math.min(nearest, Math.hypot(sx - W / 2, sy - H / 2));
    }
  });
  return { minx, maxx, miny, maxy, n, nearest };
}
let worst = 1e9;
const cases = [['idle', [], false], ['walk W', ['KeyW'], false], ['walk+fire', ['KeyW'], true], ['strafe L+fire', ['KeyA'], true], ['strafe R+fire', ['KeyD'], true], ['back+fire', ['KeyS'], true], ['sprint', ['KeyW', 'ShiftLeft'], false]];
for (const pitch of [-0.5, 0.05, 0.6]) for (const [name, keys, fire] of cases) {
  g.teleport(0, 20, 0); g.look(0, pitch); for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) g.input.release(k);
  for (const k of keys) g.input.press(k); g.input.fire = fire;
  g.step(40); const s = silhouette();
  const dx = Math.max(s.minx - W / 2, W / 2 - s.maxx); // >0 when centre is outside bbox horizontally
  const clear = Math.max(dx, 0) > 0 ? Math.max(dx, 0) : 0;
  console.log(`pitch ${pitch.toFixed(2)} ${name.padEnd(14)} bbox x ${s.minx.toFixed(0)}..${s.maxx.toFixed(0)} y ${s.miny.toFixed(0)}..${s.maxy.toFixed(0)}  horiz clearance ${dx.toFixed(0)}px  nearest vertex ${s.nearest.toFixed(0)}px`);
  worst = Math.min(worst, s.nearest, dx);
}
g.input.fire = false;
console.warn = origWarn;
console.log('WORST clearance (px):', worst.toFixed(0), worst >= 40 ? 'PASS' : 'FAIL');
process.exit(worst >= 40 ? 0 : 1);
