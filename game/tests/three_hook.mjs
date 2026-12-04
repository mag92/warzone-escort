// Node ESM resolve hook: maps the bare specifier "three" to vendor/three.module.js (mirrors the browser importmap).
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: new URL('../vendor/three.module.js', import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
