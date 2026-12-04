// fx.js — optional pooled VFX manager wrapper over vfx.js (AAA_SPEC.md makeFX + vfx re-exports). OWNER: artistLOL.
import * as THREE from 'three';
import { makeEffect, makeFireSmokeEmitter, preload } from './vfx.js';

export { makeEffect, makeFireSmokeEmitter, preload };

const DEFAULT_POOLS = {
  flash: 4,
  tracer: 8,
  impact: 10,
  sparks: 8,
  smoke: 6,
  explosion: 4
};

const TYPE_ALIAS = {
  fire: 'flash',
  muzzle: 'flash',
  flash: 'flash',
  tracer: 'tracer',
  impact: 'impact',
  dust: 'impact',
  hit: 'impact',
  sparks: 'sparks',
  ricochet: 'sparks',
  deflect: 'sparks',
  smoke: 'smoke',
  explosion: 'explosion',
  blast: 'explosion'
};

export function makeFX(scene, seed = 1, opts = {}) {
  const root = new THREE.Group();
  root.name = 'fxPool';
  if (scene && typeof scene.add === 'function') scene.add(root);

  const scale = opts.low ? 0.5 : 1.0;
  const pools = {};
  const live = [];

  for (const [kind, count] of Object.entries(DEFAULT_POOLS)) {
    const cap = Math.max(2, Math.round(count * scale));
    pools[kind] = [];
    for (let i = 0; i < cap; i++) {
      const fx = makeEffect(kind);
      fx.root.visible = false;
      root.add(fx.root);
      pools[kind].push({ fx, busy: false, age: 0, kind });
    }
  }

  const tmpFrom = new THREE.Vector3();
  const tmpTo = new THREE.Vector3();

  function emit(type = 'impact', position, normalOrTarget) {
    const kind = TYPE_ALIAS[type] || 'impact';
    const pool = pools[kind];
    if (!pool || !pool.length) return null;

    let slot = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].busy) {
        slot = pool[i];
        break;
      }
    }
    if (!slot) {
      slot = pool[0];
      for (let i = 1; i < pool.length; i++) {
        if (pool[i].age > slot.age) slot = pool[i];
      }
      const idx = live.indexOf(slot);
      if (idx >= 0) live.splice(idx, 1);
    }

    slot.busy = true;
    slot.age = 0;
    try {
      const from = position ? tmpFrom.copy(position) : tmpFrom.set(0, 0, 0);
      let to = null;
      if (normalOrTarget) {
        if (kind === 'tracer') {
          to = tmpTo.copy(normalOrTarget);
        } else {
          // If normal vector (length ~1), convert to world look target `from + normal`
          const lenSq = normalOrTarget.lengthSq ? normalOrTarget.lengthSq() : 0;
          if (lenSq > 0.2 && lenSq < 2.2) {
            to = tmpTo.copy(from).add(normalOrTarget);
          } else {
            to = tmpTo.copy(normalOrTarget);
          }
        }
      }
      slot.fx.reset(from, to);
      slot.fx.root.visible = true;
      live.push(slot);
    } catch (e) {
      slot.busy = false;
      return null;
    }
    return slot;
  }

  function update(dt = 1 / 60) {
    const step = Number.isFinite(dt) && dt >= 0 ? dt : 1 / 60;
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      s.age += step;
      let alive = false;
      try {
        alive = s.fx.update(s.age) !== false;
      } catch (e) {
        alive = false;
      }
      if (!alive) {
        s.busy = false;
        s.fx.root.visible = false;
        live.splice(i, 1);
      }
    }
  }

  function clear() {
    for (let i = 0; i < live.length; i++) {
      live[i].busy = false;
      live[i].fx.root.visible = false;
    }
    live.length = 0;
  }

  function dispose() {
    clear();
    if (root.parent) root.parent.remove(root);
  }

  return { root, emit, spawn: emit, update, clear, dispose };
}
