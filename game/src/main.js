// main.js (gamerLOL) — boot(): flags, assets, renderer/game wiring, fixed-step loop, debug handle.
import { loadAssets } from './compat.js';
import { createGame } from './game.js';

const STEP = 1 / 60;

export function readFlags(search) {
  const p = new URLSearchParams(search || '');
  const num = (k, d) => { const v = Number(p.get(k)); return Number.isFinite(v) && p.get(k) !== null && p.get(k) !== '' ? v : d; };
  return {
    autostart: p.get('autostart') === '1', god: p.get('god') === '1', seed: num('seed', 1) >>> 0 || 1,
    paused: p.get('paused') === '1', fps: p.get('fps') === '1', scale: p.get('scale') === null ? null : num('scale', 1),
    quality: (p.get('quality') || 'high').toLowerCase(), shadows: p.get('shadows') === '0' ? false : undefined, ao: p.get('ao') === '0' ? false : undefined
  };
}

function showError(msg) {
  const el = document.getElementById('boot');
  if (el) { el.style.display = 'block'; el.innerHTML = '<h1>WARZONE: ESCORT</h1><p style="color:#ff7a6a">Failed to start: ' + String(msg).replace(/</g, '&lt;') + '</p>'; }
}

export async function boot() {
  const flags = readFlags(location.search);
  const canvas = document.getElementById('view'); const hud = document.getElementById('hud');
  const mark = (n) => { try { performance.mark('wz:' + n); } catch (e) { /* */ } };
  mark('boot');
  const assets = await loadAssets(); mark('assets');
  const game = createGame({ canvas, hud, seed: flags.seed, assets, flags });
  window.__game = game; mark('game');
  const bootEl = document.getElementById('boot'); if (bootEl) bootEl.style.display = 'none';
  window.addEventListener('resize', () => game.resize());
  game.resize();

  let fpsEl = null;
  if (flags.fps) {
    fpsEl = document.createElement('div');
    fpsEl.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99;font:12px monospace;color:#9f9;background:rgba(0,0,0,.5);padding:2px 6px;pointer-events:none';
    document.body.appendChild(fpsEl);
  }
  // adaptive render resolution: keeps software-WebGL / slow GPUs playable. ?scale=N locks it. Paused => full quality (QA captures).
  let scale = flags.scale || 1; const adaptive = flags.scale === null;
  if (flags.scale) game.setRenderScale(flags.scale);
  let last = performance.now(); let acc = 0; let frames = 0; let fpsT = 0; game.fps = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now; if (!(dt >= 0)) dt = 0; if (dt > 0.25) dt = 0.25;
    if (!game.paused) {
      acc += dt; let n = 0;
      while (acc >= STEP && n < 5) { try { game.update(STEP); } catch (e) { console.error('[update]', e); } acc -= STEP; n++; }
      if (n === 5) acc = 0;
    }
    game.render(dt);
    frames++; fpsT += dt;
    if (fpsT >= 1) {
      game.fps = frames / fpsT; frames = 0; fpsT = 0;
      if (game.paused) { if (adaptive && scale !== 1) { scale = 1; game.setRenderScale(1); } }
      else if (adaptive && !document.hidden) {
        if (game.fps < 28 && scale > 0.4) { scale = Math.max(0.4, scale * 0.8); game.setRenderScale(scale); }
        else if (game.fps > 55 && scale < 1) { scale = Math.min(1, scale * 1.15); game.setRenderScale(scale); }
      }
      if (fpsEl) { const s = game.stats(); fpsEl.textContent = game.fps.toFixed(0) + ' fps' + (s ? ' | ' + s.calls + ' calls | ' + Math.round(s.triangles / 1000) + 'k tris' : ''); }
    }
  }
  if (flags.autostart) game.start(false, { silent: true });
  // QA captures: when paused, wait (bounded) for the HDRI + composer so the first frame already has the final look
  if (flags.paused && game.lookFx) { try { await Promise.race([game.lookFx.ready, new Promise((r) => setTimeout(r, 20000))]); } catch (e) { /* */ } }
  mark('look-ready');
  if (flags.paused) { game.paused = true; game.step(0); }
  mark('first-frame');
  requestAnimationFrame(frame);
  window.__gameReady = true;
  return game;
}

boot().catch((e) => { console.error(e); showError(e && e.message ? e.message : e); });
