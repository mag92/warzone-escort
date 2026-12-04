// browser_probe.mjs — drives headless Chromium over CDP: loads the game, collects console errors, runs scripted checks.
// usage: node game/tests/browser_probe.mjs [url-query] ; env CHROME=/path/to/chrome
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = process.env.CHROME || '/opt/hermes/tools/chromium-1248/chrome-linux64/chrome';
const BASE = process.env.BASE || 'http://localhost:8765/index.html';
const PORT = 9333 + Math.floor(Math.random() * 500);
const query = process.argv[2] || '?autostart=1&god=1&paused=1';
const outDir = process.env.OUT || '/opt/data/cache/scratch';
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=960,540', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + fs.mkdtempSync(outDir + '/prof-'), 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; let id = 0; const pending = new Map(); const logs = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const pg = list.find((t) => t.type === 'page'); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); return; } } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('no CDP');
}
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return { error: r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description }; return r.result && r.result.result ? r.result.result.value : undefined; };
try {
  await connect();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
    if (d.method === 'Runtime.consoleAPICalled') { const t = d.params.type; if (t === 'error' || t === 'warning') logs.push(t + ': ' + d.params.args.map((a) => a.value || a.description).join(' ')); }
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') logs.push('LOG: ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
  };
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + query });
  for (let i = 0; i < 100; i++) { await sleep(200); if (await evalJs('!!window.__gameReady')) break; }
  console.log('ready:', await evalJs('!!window.__gameReady'));
  const scenario = process.env.SCENARIO ? (await import(process.env.SCENARIO)).default : null;
  const api = { evalJs, send, sleep, shot: async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.result.data, 'base64')); return `${outDir}/${name}.png`; } };
  if (scenario) await scenario(api); else {
    console.log('state', JSON.stringify(await evalJs('(()=>{const g=window.__game;g.step(30);return {phase:g.state.phase,tick:g.state.tick,stats:g.stats(),px:g.renderer&&g.renderer.getPixelRatio()}})()')));
    console.log('shot', await api.shot('probe_start'));
  }
  console.log('CONSOLE PROBLEMS:', logs.length ? '\n' + logs.join('\n') : 'none');
} catch (e) { console.log('probe error', e); } finally { try { ws && ws.close(); } catch (e) { /* */ } chrome.kill('SIGKILL'); process.exit(0); }
