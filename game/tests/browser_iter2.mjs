// browser_iter2.mjs — iteration-2 integration gate in real Chromium (software WebGL).
//   SCENARIO=$PWD/game/tests/browser_iter2.mjs node game/tests/browser_probe.mjs "?seed=1"
// Reports: pickup exactly-once, midfield render ms (dressing on/off A/B), non-god bot clear (sim + wall time), HUD warning vs objective gap, console errors (printed by the probe).
export default async function run({ evalJs, shot, sleep, send }) {
  const j = async (e) => JSON.stringify(await evalJs(e));
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await evalJs('window.dispatchEvent(new Event("resize"))'); await sleep(300);
  console.log('start ->', await j('(document.querySelector("[data-act=kbd]").click(), window.__game.state.phase)'));
  await evalJs('window.__game.pause()');

  // 1. pickup exactly once (real page, real HUD)
  console.log('pickup:', await j(`(()=>{const g=window.__game;g.enemies.killAllRaiders();g.setGodMode(true);
    const a=g.level.pickups.find(p=>p.kind==='ammo');const r0=g.rifle.reserve;g.teleport(a.pos.x,a.pos.z);g.step(5);g.step(120);
    const r1=g.rifle.reserve;g.teleport(a.pos.x+6,a.pos.z);g.step(5);g.teleport(a.pos.x,a.pos.z);g.step(60);
    return {reserveBefore:r0,after:r1,afterAgain:g.rifle.reserve,used:a.used,meshVisible:a.mesh.visible}})()`));

  // 2. HUD: flank warning below the objective panel (>= 8 px) at 1280x720, and minimap not overlapped
  await evalJs(`(()=>{const g=window.__game;g.restart();g.pause();g.setGodMode(true);g.state.warning='FLANK WARNING — RAIDERS BEHIND COVER';g.state.warningUntil=g.state.time+30;g.step(3);})()`);
  console.log('hud layout:', await j(`(()=>{const r=(s)=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:Math.round(b.left),right:Math.round(b.right)}};
    const top=r('.wz-top'),w=r('.wz-warning'),m=r('.wz-minimap');return {win:[innerWidth,innerHeight],top,warning:w,minimap:m,gapPx:w&&top?w.top-top.bottom:null,warningHidesMinimap:!!(w&&m&&w.right>m.left&&w.top<m.bottom)}})()`));
  await shot('iter2_hud_warning');

  // 3. midfield render cost: A/B with dressing hidden (same page, same frame content)
  console.log('midfield render:', await j(`(()=>{const g=window.__game;g.restart();g.pause();g.setGodMode(true);g.enemies.killAllRaiders();g.rookieTo(3);g.teleport(-8,12,0);g.step(30);
    const gl=g.renderer.getContext();const px=new Uint8Array(4);
    const meas=()=>{g.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);const t=performance.now();for(let i=0;i<15;i++){g.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);}return (performance.now()-t)/15};
    const d=g.level.dressing;const on=meas();let off=null;if(d){d.visible=false;off=meas();d.visible=true;}
    return {renderMsDressingOn:+on.toFixed(1),renderMsDressingOff:off===null?null:+off.toFixed(1),hasDressing:!!d,stats:g.stats(),pixelRatio:g.renderer.getPixelRatio()}})()`));
  await shot('iter2_midfield');

  // 4. non-god bot clear in the real page (rendering every 12th tick)
  const res = await evalJs(`(async()=>{const g=window.__game;g.restart();g.pause();g.setGodMode(false);
    const THREE=await import('three');const {runBot}=await import('/tests/bot_lib.mjs');
    return runBot(g,THREE,{seed:1,quiet:true,renderEvery:12});})()`);
  console.log('bot clear (browser, non-god):', JSON.stringify(res));
  console.log('end card:', await j('document.querySelector(".wz-end .wz-title").textContent + " | " + document.querySelector(".wz-end .wz-stats").textContent'));
  console.log('phase/god:', await j('[window.__game.state.phase, window.__game.state.god]'));
  await shot('iter2_win');
}
