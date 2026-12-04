/**
 * WARZONE: ESCORT — Audio System Headless Smoke Test
 * Tests that game/src/audio.js can be imported and executed in a headless
 * Node.js environment (no AudioContext, no window) without throwing exceptions.
 */

import {
  sfx,
  music,
  unlockAudio,
  setMasterVolume,
  setMuted,
  setListener,
  play
} from '../src/audio.js';

console.log('[SMOKE TEST] Testing audio.js in headless environment (AudioContext undefined)...');

// Verify exports
if (!sfx || typeof sfx.play !== 'function') {
  throw new Error('sfx.play must be an exported function');
}
if (!music || typeof music.start !== 'function' || typeof music.stop !== 'function' || typeof music.setIntensity !== 'function') {
  throw new Error('music must export start(), stop(), and setIntensity()');
}
if (typeof unlockAudio !== 'function') {
  throw new Error('unlockAudio must be an exported function');
}
if (typeof setMasterVolume !== 'function') {
  throw new Error('setMasterVolume must be an exported function');
}
if (typeof setMuted !== 'function') {
  throw new Error('setMuted must be an exported function');
}
if (typeof setListener !== 'function') {
  throw new Error('setListener must be an exported function');
}

console.log('[PASS] All required exports exist with correct types.');

// 1. Test listener setting
setListener({ x: 0, y: 1.5, z: 5 }, { x: 0, y: 0, z: -1 });
setListener([10, 0, -20], [1, 0, 0]);
setListener(null, null);
setListener({ x: NaN, y: Infinity, z: -5 }, { x: 0, y: 0, z: -1 });
console.log('[PASS] setListener handled standard and edge-case inputs without error.');

// 2. Test master volume and mute
setMasterVolume(0.5);
setMasterVolume(2.5); // should clamp
setMasterVolume(-1.0); // should clamp
setMuted(true);
setMuted(false);
console.log('[PASS] setMasterVolume and setMuted executed without error.');

// 3. Test unlockAudio in headless environment
const unlockResult = unlockAudio();
console.log(`[PASS] unlockAudio executed without error (result: ${unlockResult}).`);

// 4. Test music interface
music.start();
music.setIntensity(0.0);
music.setIntensity(0.5);
music.setIntensity(1.0);
music.setIntensity(2.0); // clamp
music.setIntensity(-0.5); // clamp
music.stop();
console.log('[PASS] music.start, music.setIntensity, and music.stop executed without error.');

// 5. Test all sound effects (standard spec + extra sounds)
const soundNames = [
  'shot',
  'bolt',
  'reload',
  'hit',
  'door',
  'flank',
  'hold',
  'advance',
  'pickup',
  'charge',
  'blast',
  'win',
  'lose',
  'step',
  'enemyShot',
  'enemyshot',
  'kill',
  'alarm'
];

for (const name of soundNames) {
  // Test 2D / non-positional
  sfx.play(name);
  // Test 3D positional with object
  sfx.play(name, { pos: { x: -10, y: 0, z: 25 } });
  // Test 3D positional with array
  sfx.play(name, { pos: [15, 0, -30] });
  // Test direct play alias
  play(name, { pos: { x: 0, y: 0, z: 0 } });
}
console.log(`[PASS] All ${soundNames.length} sound names tested in 2D and 3D without throwing.`);

// 6. Test robustness edge cases
sfx.play('');
sfx.play(null);
sfx.play(undefined);
sfx.play('nonexistent_sound_name');
sfx.play('shot', null);
sfx.play('shot', { pos: null });
sfx.play('shot', { pos: { x: NaN, y: 'bad', z: undefined } });

console.log('[PASS] Edge cases and invalid parameters safely ignored.');
console.log('[SUCCESS] All audio smoke tests passed cleanly!');
