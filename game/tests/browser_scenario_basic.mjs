// SCENARIO=$PWD/game/tests/browser_scenario_basic.mjs node game/tests/browser_probe.mjs "?seed=1"
export default async function run({ evalJs, shot, sleep }) {
  const j = async (e) => JSON.stringify(await evalJs(e));
  console.log('boot phase:', await j('window.__game.state.phase'), '| start card visible:', await j('!document.querySelector(".wz-start").classList.contains("wz-hidden")'));
  await shot('s0_title');
  console.log('click start (keyboard aim):', await j('(document.querySelector("[data-act=kbd]").click(), window.__game.state.phase)'));
  await sleep(1500);
  console.log('after 1.5s real time tick:', await j('window.__game.state.tick'), 'fps', await j('window.__game.fps'));
  await evalJs('(()=>{const g=window.__game;g.pause();g.setGodMode(true);g.rookieTo(3);g.step(60*14);return 1})()');
  console.log('wave3 stats:', await j('window.__game.stats()'), 'raiders', await j('window.__game.enemies.raidersAlive()'), 'bolts/threat', await j('window.__game.ally.status'));
  await shot('s1_wave3');
  await evalJs('window.__game.skipToLoader();window.__game.step(60*8)');
  console.log('loader state:', await j('window.__game.enemies.loader.st'), await j('window.__game.stats()'));
  await shot('s2_loader');
  await evalJs('window.__game.step(60*3)');
  await shot('s2b_loader_open_or_charge');
  console.log('forceWin ->', await j('window.__game.forceWin()'), '| end card visible:', await j('!document.querySelector(".wz-end").classList.contains("wz-hidden")'), await j('document.querySelector(".wz-end .wz-title").textContent'));
  await shot('s3_win');
  console.log('click restart ->', await j('(document.querySelector("[data-act=restart]").click(), window.__game.state.phase + " tick " + window.__game.state.tick)'));
  await evalJs('window.__game.forceLose("ally")');
  console.log('forceLose ->', await j('window.__game.state.phase'), await j('document.querySelector(".wz-end .wz-reason").textContent'));
  await shot('s4_lose');
  // timing: 120 real-time frames at default settings
  await evalJs('window.__game.restart();window.__game.resume()');
  await sleep(3000);
  console.log('realtime fps:', await j('window.__game.fps'), 'tick', await j('window.__game.state.tick'));
}
