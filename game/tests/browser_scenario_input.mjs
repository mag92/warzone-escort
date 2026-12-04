// real CDP input events: WASD, arrows, Q, R, click-to-shoot (keyboard-aim fallback)
export default async function run({ evalJs, send, sleep }) {
  const j = async (e) => JSON.stringify(await evalJs(e));
  const key = async (code, key, down) => send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Shift: 16 })[key] || 0 });
  await evalJs('document.querySelector("[data-act=kbd]").click()');
  const p0 = await evalJs('[window.__game.player.pos.x, window.__game.player.pos.z]');
  await key('KeyW', 'w', true); await sleep(1000); await key('KeyW', 'w', false);
  console.log('W moved:', JSON.stringify(p0), '->', await j('[window.__game.player.pos.x, window.__game.player.pos.z]'));
  const y0 = await evalJs('window.__game.player.yaw');
  await key('ArrowLeft', 'ArrowLeft', true); await sleep(500); await key('ArrowLeft', 'ArrowLeft', false);
  console.log('ArrowLeft yaw:', y0, '->', await j('window.__game.player.yaw'));
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 480, y: 270, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 480, y: 270, button: 'left', clickCount: 1 });
  await sleep(300);
  console.log('click shot -> mag:', await j('window.__game.rifle.mag'), 'shots', await j('window.__game.state.shots'));
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 480, y: 270, button: 'left', clickCount: 1 }); await sleep(700);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 480, y: 270, button: 'left', clickCount: 1 });
  console.log('hold fire 0.7s -> mag:', await j('window.__game.rifle.mag'));
  await key('KeyR', 'r', true); await key('KeyR', 'r', false); await sleep(300);
  console.log('R -> reloading:', await j('window.__game.rifle.reloading'));
  await sleep(1800); console.log('after reload mag:', await j('window.__game.rifle.mag'), 'reserve', await j('window.__game.rifle.reserve'));
  await key('KeyQ', 'q', true); await key('KeyQ', 'q', false); await sleep(200);
  console.log('Q -> status:', await j('window.__game.ally.status'), 'hud status text:', await j('document.querySelector(".wz-status").textContent'));
  console.log('hud mag text:', await j('document.querySelector(".wz-mag").textContent'), 'toast:', await j('document.querySelector(".wz-toast").textContent'));
  await key('ShiftLeft', 'Shift', true); await key('KeyW', 'w', true); await sleep(300);
  console.log('sprinting:', await j('window.__game.player.sprinting'));
  await key('KeyW', 'w', false); await key('ShiftLeft', 'Shift', false);
}
