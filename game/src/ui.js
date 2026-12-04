// ui.js (gamerLOL) — DOM HUD, title / end screens, minimap, waypoint arrow. Self-styled fallback + style.css hooks.
// Class list is documented in docs/CHANGES.md.

const FALLBACK_CSS = `
:where(#hud .wz-root){position:absolute;inset:0;overflow:hidden;pointer-events:none;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#eef4f7;text-shadow:0 1px 3px rgba(0,0,0,.85);user-select:none}
:where(#hud .wz-hidden){display:none !important}
:where(#hud .wz-vignette){position:absolute;inset:0;opacity:0;box-shadow:inset 0 0 140px 50px rgba(220,20,10,.85)}
:where(#hud .wz-flash){position:absolute;inset:0;opacity:0;background:#ffd9a0}
:where(#hud .wz-top){position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;min-width:260px}
:where(#hud .wz-objective){font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.85}
:where(#hud .wz-status){font-size:18px;font-weight:800;letter-spacing:.14em;padding:3px 16px;border-radius:3px;background:rgba(20,40,50,.7);border:1px solid rgba(53,232,255,.6);color:#35e8ff;min-width:200px;text-align:center}
:where(#hud .wz-status--threat){background:rgba(90,10,10,.75);border-color:#ff4b3a;color:#ff7a6a}
:where(#hud .wz-status--hold){background:rgba(70,55,0,.75);border-color:#ffc83a;color:#ffd75a}
:where(#hud .wz-status--locked){background:rgba(55,30,80,.75);border-color:#b07aff;color:#c9a0ff}
:where(#hud .wz-meters){font-size:13px;opacity:.9}
:where(#hud .wz-bars){position:absolute;left:16px;bottom:16px;display:flex;flex-direction:column;gap:6px;width:250px}
:where(#hud .wz-bar){display:grid;grid-template-columns:58px 1fr 34px;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.06em}
:where(#hud .wz-track){height:12px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);border-radius:2px;overflow:hidden}
:where(#hud .wz-fill){height:100%;width:100%;background:#4be08a;transform-origin:left center}
:where(#hud .wz-bar--ally .wz-fill){background:#35e8ff}
:where(#hud .wz-bar--boss .wz-fill){background:#ffa21a}
:where(#hud .wz-val){text-align:right}
:where(#hud .wz-ammo){position:absolute;right:20px;bottom:16px;text-align:right;font-weight:800;font-size:40px;line-height:1;min-width:170px}
:where(#hud .wz-sep){opacity:.5;margin:0 4px;font-size:26px}
:where(#hud .wz-reserve){font-size:26px;opacity:.85}
:where(#hud .wz-reload){font-size:13px;letter-spacing:.14em;height:16px;margin-top:4px;color:#ffd75a}
:where(#hud .wz-ammo--low .wz-mag){color:#ff6a5a}
:where(#hud .wz-reticle){position:absolute;left:50%;top:50%;width:0;height:0}
:where(#hud .wz-reticle i){position:absolute;background:#fff;box-shadow:0 0 2px #000;opacity:.9}
:where(#hud .wz-reticle i:nth-child(1)){left:-1px;top:-14px;width:2px;height:8px}
:where(#hud .wz-reticle i:nth-child(2)){left:-1px;top:6px;width:2px;height:8px}
:where(#hud .wz-reticle i:nth-child(3)){left:-14px;top:-1px;width:8px;height:2px}
:where(#hud .wz-reticle i:nth-child(4)){left:6px;top:-1px;width:8px;height:2px}
:where(#hud .wz-reticle--blocked i){background:#ff3b30}
:where(#hud .wz-reticle--blocked){transform:rotate(45deg)}
:where(#hud .wz-hitmarker){position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;opacity:0}
:where(#hud .wz-hitmarker::before,#hud .wz-hitmarker::after){content:"";position:absolute;left:12px;top:-2px;width:2px;height:30px;background:#fff}
:where(#hud .wz-hitmarker::before){transform:rotate(45deg)}
:where(#hud .wz-hitmarker::after){transform:rotate(-45deg)}
:where(#hud .wz-hitmarker--on){animation:wz-hit .28s ease-out}
:where(#hud .wz-hitmarker--kill::before,#hud .wz-hitmarker--kill::after){background:#ff4b3a}
:where(#hud .wz-hitmarker--deflect::before,#hud .wz-hitmarker--deflect::after){background:#9aa5ad}
@keyframes wz-hit{0%{opacity:1;transform:scale(.7)}100%{opacity:0;transform:scale(1.25)}}
:where(#hud .wz-warning){position:absolute;top:19%;left:0;right:0;text-align:center;font-size:24px;font-weight:900;letter-spacing:.12em;color:#ffb02e;opacity:0;text-transform:uppercase}
:where(#hud .wz-warning--on){opacity:1;animation:wz-blink .5s steps(2) infinite}
@keyframes wz-blink{50%{opacity:.55}}
:where(#hud .wz-arrow){position:absolute;width:0;height:0;display:flex;flex-direction:column;align-items:center}
:where(#hud .wz-arrow-tip){width:0;height:0;border-left:13px solid transparent;border-right:13px solid transparent;border-bottom:26px solid #35e8ff;filter:drop-shadow(0 0 4px #000);margin-left:-13px;margin-top:-13px}
:where(#hud .wz-arrow-label){margin-top:2px;margin-left:-40px;width:80px;text-align:center;font-size:12px;font-weight:700;color:#35e8ff}
:where(#hud .wz-door-arrow){position:absolute;font-size:12px;font-weight:800;color:#ffb02e;width:120px;margin-left:-60px;text-align:center}
:where(#hud .wz-door-arrow-tip){width:0;height:0;margin:0 auto;border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:22px solid #ffa21a}
:where(#hud .wz-marker){position:absolute;margin:-34px 0 0 -40px;width:80px;text-align:center;font-size:11px;font-weight:800;color:#35e8ff;letter-spacing:.1em}
:where(#hud .wz-marker::after){content:"";display:block;margin:2px auto 0;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:10px solid #35e8ff}
:where(#hud .wz-minimap){position:absolute;right:14px;top:12px;width:150px;height:150px;background:rgba(5,10,14,.6);border:1px solid rgba(255,255,255,.35);border-radius:3px}
:where(#hud .wz-toast){position:absolute;left:50%;bottom:22%;transform:translateX(-50%);padding:6px 14px;background:rgba(0,0,0,.6);border-radius:3px;font-size:15px;opacity:0;white-space:nowrap}
:where(#hud .wz-toast--on){opacity:1}
:where(#hud .wz-screen){position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(6,9,13,.82);pointer-events:auto}
:where(#hud .wz-end){animation:wz-fade .7s .6s both}
@keyframes wz-fade{from{opacity:0}to{opacity:1}}
:where(#hud .wz-card){width:min(620px,92vw);max-height:94vh;overflow:auto;padding:22px 28px;background:rgba(14,20,26,.94);border:1px solid rgba(53,232,255,.45);border-radius:6px;text-align:center}
:where(#hud .wz-title){margin:0;font-size:38px;letter-spacing:.16em;color:#fff}
:where(#hud .wz-sub){margin:2px 0 12px;font-size:15px;letter-spacing:.3em;color:#35e8ff;font-weight:600;text-transform:uppercase}
:where(#hud .wz-brief,#hud .wz-reason){margin:0 0 12px;font-size:14px;line-height:1.45;opacity:.92}
:where(#hud .wz-controls){list-style:none;margin:0 auto 14px;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;text-align:left;font-size:13px}
:where(#hud .wz-controls kbd){display:inline-block;min-width:22px;padding:1px 6px;margin-right:6px;border:1px solid rgba(255,255,255,.5);border-radius:3px;background:rgba(255,255,255,.1);font-family:inherit;font-weight:700;text-align:center}
:where(#hud .wz-buttons){display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
:where(#hud .wz-btn){pointer-events:auto;cursor:pointer;padding:10px 20px;font-size:15px;font-weight:700;letter-spacing:.08em;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.5);border-radius:4px;font-family:inherit}
:where(#hud .wz-btn:hover){background:rgba(255,255,255,.22)}
:where(#hud .wz-btn--primary){background:#0f8fa3;border-color:#35e8ff}
:where(#hud .wz-stats){display:flex;gap:18px;justify-content:center;flex-wrap:wrap;margin:0 0 16px;font-size:14px}
:where(#hud .wz-stat b){display:block;font-size:22px;color:#35e8ff}
:where(#hud .wz-end--lost .wz-title){color:#ff6a5a}
:where(#hud .wz-end--won .wz-title){color:#6dffb0}
`;

const CONTROLS = [
  ['WASD', 'Move'], ['Mouse', 'Aim'], ['LMB / hold', 'Fire rifle'], ['R', 'Reload'],
  ['Shift', 'Sprint (cannot shoot)'], ['Q', 'Rookie hold / advance'], ['Arrows', 'Aim without mouse'], ['Click', 'Shoot (keyboard-aim mode)']
];

export function createHUD(node, { onStart, onRestart } = {}) {
  const noop = { update() {}, root: null, destroy() {} };
  if (!node || typeof document === 'undefined') return noop;
  if (!document.getElementById('wz-fallback-style')) {
    const st = document.createElement('style'); st.id = 'wz-fallback-style'; st.textContent = FALLBACK_CSS; document.head.appendChild(st);
  }
  node.innerHTML = `
<div class="wz-root" data-phase="ready" data-status="MOVING">
  <div class="wz-vignette"></div>
  <div class="wz-flash"></div>
  <div class="wz-top">
    <div class="wz-objective">Escort Rookie to the convoy beacon</div>
    <div class="wz-status wz-status--moving">MOVING</div>
    <div class="wz-meters"></div>
  </div>
  <div class="wz-bars">
    <div class="wz-bar wz-bar--boss wz-hidden"><span class="wz-label">LOADER</span><div class="wz-track"><div class="wz-fill"></div></div><span class="wz-val"></span></div>
    <div class="wz-bar wz-bar--ally"><span class="wz-label">ROOKIE</span><div class="wz-track"><div class="wz-fill"></div></div><span class="wz-val"></span></div>
    <div class="wz-bar wz-bar--player"><span class="wz-label">YOU</span><div class="wz-track"><div class="wz-fill"></div></div><span class="wz-val"></span></div>
  </div>
  <div class="wz-ammo"><span class="wz-mag">24</span><span class="wz-sep">/</span><span class="wz-reserve">144</span><div class="wz-reload"></div></div>
  <div class="wz-reticle"><i></i><i></i><i></i><i></i></div>
  <div class="wz-hitmarker"></div>
  <div class="wz-warning"></div>
  <div class="wz-arrow wz-hidden"><div class="wz-arrow-tip"></div><div class="wz-arrow-label">ROOKIE</div></div>
  <div class="wz-door-arrow wz-hidden"><div class="wz-door-arrow-tip"></div><div class="wz-door-arrow-label"></div></div>
  <div class="wz-marker wz-hidden">ROOKIE</div>
  <canvas class="wz-minimap" width="150" height="150"></canvas>
  <div class="wz-toast"></div>
  <div class="wz-screen wz-start">
    <div class="wz-card">
      <h1 class="wz-title">WARZONE: ESCORT</h1>
      <h2 class="wz-sub">Last Tram Out</h2>
      <p class="wz-brief">You are Rookie's guardian. Rookie carries the last ignition cell and walks the route to the cyan convoy beacon on its own. Raiders will flank through the doors. Clear them before Rookie walks into fire, ask Rookie to wait with Q, and break the signal-loader at the final gate by shooting its battery when it opens. If you or Rookie fall, the convoy leaves without you.</p>
      <ul class="wz-controls">${CONTROLS.map(([k, d]) => `<li><kbd>${k}</kbd>${d}</li>`).join('')}</ul>
      <div class="wz-buttons">
        <button class="wz-btn wz-btn--primary" data-act="start">Start (mouse look)</button>
        <button class="wz-btn" data-act="kbd">Keyboard aim</button>
      </div>
    </div>
  </div>
  <div class="wz-screen wz-end wz-hidden">
    <div class="wz-card">
      <h1 class="wz-title"></h1>
      <p class="wz-reason"></p>
      <div class="wz-stats"></div>
      <div class="wz-buttons"><button class="wz-btn wz-btn--primary" data-act="restart">Play again</button></div>
    </div>
  </div>
</div>`;
  const $ = (s) => node.querySelector(s);
  const el = {
    root: $('.wz-root'), vignette: $('.wz-vignette'), flash: $('.wz-flash'), objective: $('.wz-objective'), status: $('.wz-status'), meters: $('.wz-meters'),
    barP: $('.wz-bar--player'), barA: $('.wz-bar--ally'), barB: $('.wz-bar--boss'), ammo: $('.wz-ammo'), mag: $('.wz-mag'), reserve: $('.wz-reserve'), reload: $('.wz-reload'),
    reticle: $('.wz-reticle'), hit: $('.wz-hitmarker'), warning: $('.wz-warning'), arrow: $('.wz-arrow'), arrowLabel: $('.wz-arrow-label'), arrowTip: $('.wz-arrow-tip'),
    doorArrow: $('.wz-door-arrow'), doorTip: $('.wz-door-arrow-tip'), doorLabel: $('.wz-door-arrow-label'), marker: $('.wz-marker'), map: $('.wz-minimap'), toast: $('.wz-toast'),
    start: $('.wz-start'), end: $('.wz-end'), endTitle: $('.wz-end .wz-title'), endReason: $('.wz-end .wz-reason'), endStats: $('.wz-end .wz-stats')
  };
  const bar = (b) => ({ fill: b.querySelector('.wz-fill'), val: b.querySelector('.wz-val'), root: b });
  const bP = bar(el.barP); const bA = bar(el.barA); const bB = bar(el.barB);
  const mctx = el.map.getContext ? el.map.getContext('2d') : null;
  const C = {}; // value cache
  const setText = (k, e, v) => { if (C[k] !== v) { C[k] = v; e.textContent = v; } };
  const setCls = (k, e, cls, on) => { const v = !!on; if (C[k] !== v) { C[k] = v; e.classList.toggle(cls, v); } };
  const setHidden = (k, e, h) => setCls(k, e, 'wz-hidden', h);

  node.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null; if (!b) return;
    const act = b.getAttribute('data-act');
    try {
      if (act === 'start') onStart && onStart(true);
      else if (act === 'kbd') onStart && onStart(false);
      else if (act === 'restart') onRestart && onRestart();
    } catch (e) { console.error(e); }
  });
  const onKey = (e) => {
    if (e.code !== 'Enter') return;
    if (C.phase === 'ready') { onStart && onStart(true); } else if (C.phase === 'won' || C.phase === 'lost') { onRestart && onRestart(); }
  };
  window.addEventListener('keydown', onKey);

  function setBar(b, key, hp, max, bossStyle) {
    const f = Math.max(0, Math.min(1, max > 0 ? hp / max : 0));
    const k1 = Math.round(f * 200);
    if (C[key] !== k1) { C[key] = k1; b.fill.style.transform = 'scaleX(' + f.toFixed(3) + ')'; if (!bossStyle) b.fill.style.background = f < 0.3 ? '#ff4b3a' : ''; }
    setText(key + 't', b.val, String(Math.max(0, Math.ceil(hp))));
  }

  function drawMap(m) {
    if (!mctx || !m) return;
    const W = el.map.width; const H = el.map.height; const S = 2.3; const cx = W / 2; const cy = H / 2;
    const X = (x) => cx + (x - m.px) * S; const Y = (z) => cy + (z - m.pz) * S;
    mctx.clearRect(0, 0, W, H);
    mctx.fillStyle = 'rgba(8,14,18,0.75)'; mctx.fillRect(0, 0, W, H);
    // arena bounds
    mctx.strokeStyle = 'rgba(255,255,255,0.35)'; mctx.lineWidth = 1; mctx.strokeRect(X(-35), Y(-72), 70 * S, 144 * S);
    mctx.fillStyle = 'rgba(150,150,150,0.55)';
    for (const b of m.solids) mctx.fillRect(X(b[0]), Y(b[1]), (b[2] - b[0]) * S, (b[3] - b[1]) * S);
    mctx.strokeStyle = 'rgba(53,232,255,0.55)'; mctx.lineWidth = 1.5; mctx.beginPath();
    m.route.forEach((p, i) => { if (i === 0) mctx.moveTo(X(p[0]), Y(p[1])); else mctx.lineTo(X(p[0]), Y(p[1])); }); mctx.stroke();
    for (const d of m.doors) { mctx.fillStyle = d.alert ? '#ffb02e' : 'rgba(255,176,46,0.35)'; mctx.fillRect(X(d.x) - 3, Y(d.z) - 3, 6, 6); }
    for (const p of m.pickups) { mctx.fillStyle = p.kind === 'ammo' ? '#ffb02e' : '#42e685'; mctx.fillRect(X(p.x) - 2, Y(p.z) - 2, 4, 4); }
    const clampPt = (x, z) => {
      let sx = X(x); let sy = Y(z); const o = (sx < 6 || sx > W - 6 || sy < 6 || sy > H - 6);
      sx = Math.max(6, Math.min(W - 6, sx)); sy = Math.max(6, Math.min(H - 6, sy)); return [sx, sy, o];
    };
    const [bx, by] = clampPt(m.beacon[0], m.beacon[1]); mctx.strokeStyle = '#35e8ff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(bx, by, 5, 0, 6.283); mctx.stroke();
    for (const e of m.enemies) { mctx.fillStyle = e.boss ? '#ff8a1a' : '#ff4b3a'; const r = e.boss ? 5 : 3; mctx.fillRect(X(e.x) - r, Y(e.z) - r, r * 2, r * 2); }
    const [rx, ry, ro] = clampPt(m.rookie.x, m.rookie.z); mctx.fillStyle = '#35e8ff'; mctx.beginPath(); mctx.arc(rx, ry, ro ? 3 : 4, 0, 6.283); mctx.fill();
    mctx.strokeStyle = '#fff'; mctx.lineWidth = 1; mctx.stroke();
    // player
    mctx.save(); mctx.translate(cx, cy); mctx.rotate(-m.yaw);
    mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4.5, 5); mctx.lineTo(-4.5, 5); mctx.closePath(); mctx.fill(); mctx.restore();
  }

  // Keep the flank/boss banner BELOW the objective/status panel (>= 10 px gap) whatever the stylesheet says.
  function placeWarning() {
    try {
      const top = node.querySelector('.wz-top'); if (!top) return;
      const a = top.getBoundingClientRect(); const h = node.getBoundingClientRect();
      if (!a.height) return;
      el.warning.style.top = Math.round(a.bottom - h.top + 10) + 'px';
    } catch (e) { /* layout probe must never break the HUD */ }
  }
  window.addEventListener('resize', () => { C.warnPlaced = null; });

  let mapTick = 0;
  function update(v) {
    if (!v) return;
    const ph = v.phase || 'ready';
    if (C.phase !== ph) { C.phase = ph; el.root.setAttribute('data-phase', ph); }
    setHidden('startH', el.start, ph !== 'ready');
    setHidden('endH', el.end, !(ph === 'won' || ph === 'lost'));
    if (ph === 'won' || ph === 'lost') {
      setCls('endW', el.end, 'wz-end--won', ph === 'won'); setCls('endL', el.end, 'wz-end--lost', ph === 'lost');
      const o = v.outcome || {};
      setText('endT', el.endTitle, ph === 'won' ? 'CONVOY REACHED' : 'MISSION FAILED');
      setText('endR', el.endReason, o.reason || '');
      const mm = Math.floor((o.time || 0) / 60); const ss = Math.floor((o.time || 0) % 60);
      const html = `<div class="wz-stat"><b>${Math.round(o.escorted || 0)} / ${Math.round(o.total || 0)} m</b>escorted</div>`
        + `<div class="wz-stat"><b>${mm}:${String(ss).padStart(2, '0')}</b>time</div>`
        + `<div class="wz-stat"><b>${o.kills || 0}</b>raiders down</div>`
        + `<div class="wz-stat"><b>${o.accuracy || 0}%</b>accuracy</div>`;
      if (C.endS !== html) { C.endS = html; el.endStats.innerHTML = html; }
    }
    const playing = ph === 'playing';
    const st = v.status || 'MOVING';
    if (C.status !== st) {
      C.status = st; el.status.textContent = st; el.root.setAttribute('data-status', st);
      el.status.classList.remove('wz-status--threat', 'wz-status--hold', 'wz-status--moving', 'wz-status--locked');
      el.status.classList.add(st === 'THREAT' ? 'wz-status--threat' : st === 'YOUR HOLD' ? 'wz-status--hold' : st === 'GATE LOCKED' ? 'wz-status--locked' : 'wz-status--moving');
    }
    setText('obj', el.objective, v.objective || '');
    setText('meters', el.meters, v.meters != null ? Math.max(0, Math.round(v.meters)) + ' m to convoy' : '');
    setBar(bP, 'hpP', v.hp, v.maxHp || 100); setBar(bA, 'hpA', v.allyHp, v.allyMax || 100);
    setHidden('bossH', el.barB, !v.bossActive); if (v.bossActive) setBar(bB, 'hpB', v.bossHp, v.bossMax || 300, true);
    setText('mag', el.mag, String(v.mag)); setText('res', el.reserve, String(v.reserve));
    setCls('low', el.ammo, 'wz-ammo--low', v.mag <= 6); setCls('reloadc', el.ammo, 'wz-ammo--reloading', !!v.reloading);
    setText('reloadt', el.reload, v.reloading ? 'RELOADING ' + Math.round((v.reloadPct || 0) * 100) + '%' : (v.mag === 0 && v.reserve === 0 ? 'NO AMMO' : (v.mag === 0 ? 'RELOAD [R]' : '')));
    setCls('blocked', el.reticle, 'wz-reticle--blocked', !!v.blocked);
    setHidden('reticleH', el.reticle, !playing);
    // hitmarker restart
    const hn = v.hit ? v.hit.n : 0;
    if (C.hitn !== hn) {
      C.hitn = hn;
      if (hn > 0 && playing) {
        el.hit.classList.remove('wz-hitmarker--on', 'wz-hitmarker--kill', 'wz-hitmarker--deflect'); void el.hit.offsetWidth;
        el.hit.classList.add('wz-hitmarker--on'); if (v.hit.kill) el.hit.classList.add('wz-hitmarker--kill'); if (v.hit.deflect) el.hit.classList.add('wz-hitmarker--deflect');
      }
    }
    const dm = Math.round((v.damage || 0) * 50) / 50; if (C.dmg !== dm) { C.dmg = dm; el.vignette.style.opacity = String(dm); }
    const fl = Math.round((v.flash || 0) * 50) / 50; if (C.fl !== fl) { C.fl = fl; el.flash.style.opacity = String(fl); }
    setText('warn', el.warning, v.warning || ''); setCls('warnOn', el.warning, 'wz-warning--on', !!v.warning && playing);
    if (v.warning && playing && (C.warnPlaced !== v.warning || C.warnPlacedH !== node.clientHeight)) { C.warnPlaced = v.warning; C.warnPlacedH = node.clientHeight; placeWarning(); }
    else if (!v.warning) C.warnPlaced = null;
    setText('toast', el.toast, v.toast || ''); setCls('toastOn', el.toast, 'wz-toast--on', !!v.toast);
    // rookie arrow / marker
    const a = v.arrow;
    if (a && playing) {
      const onscreen = !!a.on;
      setHidden('arrH', el.arrow, onscreen); setHidden('mkH', el.marker, !onscreen);
      if (onscreen) {
        const L = (a.sx * 100).toFixed(1) + '%'; const T = (a.sy * 100).toFixed(1) + '%';
        if (C.mkL !== L || C.mkT !== T) { C.mkL = L; C.mkT = T; el.marker.style.left = L; el.marker.style.top = T; }
        setText('mkT', el.marker, 'ROOKIE ' + Math.round(a.dist) + 'm');
      } else {
        const L = (50 + Math.sin(a.ang) * 40).toFixed(1) + '%'; const T = (50 - Math.cos(a.ang) * 36).toFixed(1) + '%';
        if (C.arL !== L || C.arT !== T) { C.arL = L; C.arT = T; el.arrow.style.left = L; el.arrow.style.top = T; }
        const rot = 'rotate(' + a.ang.toFixed(3) + 'rad)'; if (C.arR !== rot) { C.arR = rot; el.arrowTip.style.transform = rot; }
        setText('arLbl', el.arrowLabel, 'ROOKIE ' + Math.round(a.dist) + 'm');
      }
    } else { setHidden('arrH', el.arrow, true); setHidden('mkH', el.marker, true); }
    const d = v.doorArrow;
    if (d && playing) {
      setHidden('doorH', el.doorArrow, false);
      const L = (50 + Math.sin(d.ang) * 42).toFixed(1) + '%'; const T = (50 - Math.cos(d.ang) * 40).toFixed(1) + '%';
      if (C.dL !== L || C.dT !== T) { C.dL = L; C.dT = T; el.doorArrow.style.left = L; el.doorArrow.style.top = T; }
      const rot = 'rotate(' + d.ang.toFixed(3) + 'rad)'; if (C.dR !== rot) { C.dR = rot; el.doorTip.style.transform = rot; }
      setText('dLbl', el.doorLabel, 'FLANK ' + d.name);
    } else setHidden('doorH', el.doorArrow, true);
    setHidden('mapH', el.map, !playing);
    if (playing && v.map && (mapTick++ % 2 === 0)) drawMap(v.map);
  }
  return { update, root: el.root, destroy() { window.removeEventListener('keydown', onKey); } };
}
