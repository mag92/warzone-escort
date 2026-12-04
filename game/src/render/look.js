// look.js (gamerLOL) — renderer "look": sRGB + ACES, HDRI image based lighting, sun shadows, post (GTAO / bloom / grade / SMAA).
// initLook(renderer, scene, camera, { quality, assets, level, player, flags }) -> { render(dt), resize(w,h), update(playerPos, dt), setQuality(q),
//   setScale(s), flash(pos, kind), dispose(), info(), ready (Promise), quality, sunDir }
// Everything is defensive: a failure in any stage (HDRI, composer, shadows) leaves the plain renderer path working.
import * as THREE from 'three';

const HDRI_URL = new URL('../../assets/hdri/sunset_jhbcentral_2k.hdr', import.meta.url).href;
const VENDOR = (p) => new URL('../../vendor/jsm/' + p, import.meta.url).href;

// -------------------------------------------------------------------- presets
export const PRESETS = {
  low:    { composer: false, shadows: false, shadowSize: 1024, ao: false, bloom: false, grade: false, blobs: true,  flashLights: 0 },
  medium: { composer: false, shadows: true,  shadowSize: 1024, ao: false, bloom: false, grade: false, blobs: false, flashLights: 1 },
  high:   { composer: true,  shadows: true,  shadowSize: 2048, ao: true,  bloom: true,  grade: true,  blobs: false, flashLights: 2 }
};
export function normQuality(q) { q = String(q || 'high').toLowerCase(); return PRESETS[q] ? q : 'high'; }

// tunables (see docs/CHANGES.md gamerLOL AAA notes)
const T = {
  exposure: 0.95,
  envIntensity: 0.75,       // scene IBL strength (applied through material.envMapIntensity: r160 has no scene.environmentIntensity)
  bgIntensity: 0.40,       // sky radiance scale (keeps the HDRI sky from bleaching under ACES)
  bgBlur: 0.03,
  sunColor: 0xffb372, sunIntensity: 4.4,
  sunHoriz: [-0.88, 0.47],  // horizontal direction TOWARD the sun (x,z): left and slightly behind the player's default heading (-Z) -> lit backs/shoulders, shadows fall ahead-right
  sunElev: 19 * Math.PI / 180,
  hemiScale: 0.22,
  shadowHalf: 20,           // half extent of the ortho shadow frustum (m)  -> ~40 m wide, ~2 cm texels at 2048
  fogNear: 30, fogFar: 190,
  bloom: { strength: 0.25, radius: 0.6, threshold: 1.25 }
};

const NO_CAST_RE = /building|beams|glow|smoke|fire|cloth|scorch|pools|backdrop|facade|skyline|ring/i;

// -------------------------------------------------------------------- colour helpers (fog must match the displayed sky)
function acesFilm(r, g, b, exposure) {
  r *= exposure / 0.6; g *= exposure / 0.6; b *= exposure / 0.6;
  const ir = 0.59719 * r + 0.35458 * g + 0.04823 * b; const ig = 0.07600 * r + 0.90834 * g + 0.01566 * b; const ib = 0.02840 * r + 0.13383 * g + 0.83777 * b;
  const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  const fr = fit(ir); const fg = fit(ig); const fb = fit(ib);
  const o = [1.60475 * fr - 0.53108 * fg - 0.07367 * fb, -0.10208 * fr + 1.10813 * fg - 0.00605 * fb, -0.00327 * fr - 0.07276 * fg + 1.07602 * fb];
  return o.map((v) => Math.min(1, Math.max(0, v)));
}
const toSRGB = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

// -------------------------------------------------------------------- grade shader (display referred: runs after OutputPass + SMAA)
const GradeShader = {
  name: 'WZGrade',
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, resolution: { value: new THREE.Vector2(1280, 720) }, vignette: { value: 0.34 }, grain: { value: 0.028 }, aberration: { value: 0.0035 }, grade: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform vec2 resolution; uniform float vignette; uniform float grain; uniform float aberration; uniform float grade;
    varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      vec2 off = c * r2 * aberration;
      vec3 col; col.r = texture2D(tDiffuse, vUv + off).r; col.g = texture2D(tDiffuse, vUv).g; col.b = texture2D(tDiffuse, vUv - off).b;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // warm highlights / teal shadows, gentle S-curve, a touch of saturation
      vec3 tint = mix(vec3(0.90, 1.0, 1.07), vec3(1.07, 1.0, 0.91), smoothstep(0.18, 0.72, l));
      col *= mix(vec3(1.0), tint, grade);
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.22 * grade);
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, 1.0 + 0.07 * grade);
      float d = length(c) * 1.4142;
      col *= 1.0 - vignette * smoothstep(0.42, 1.05, d);
      float g = hash(vUv * resolution + fract(time * 0.7) * vec2(37.0, 17.0)) - 0.5;
      col += g * grain * (0.4 + 0.6 * (1.0 - l2));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`
};

// -------------------------------------------------------------------- main
export function initLook(renderer, scene, camera, opts = {}) {
  const level = opts.level || null;
  let quality = normQuality(opts.quality);
  let cfg = PRESETS[quality];
  const flags = opts.flags || {};
  const v2 = new THREE.Vector2();
  const state = { hdri: 'pending', composer: 'off', frames: 0, scale: 1, aoOn: true, disposed: false, errors: 0, frameCalls: 0, frameTris: 0 };

  // ---- renderer base
  try {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = T.exposure;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.info.autoReset = false;
  } catch (e) { /* */ }

  // ---- lights
  let sun = (level && level.sun) || null; let hemi = (level && level.hemi) || null;
  if (!sun || !hemi) scene.traverse((o) => { if (!sun && o.isDirectionalLight) sun = o; if (!hemi && o.isHemisphereLight) hemi = o; });
  if (!sun) { sun = new THREE.DirectionalLight(T.sunColor, T.sunIntensity); scene.add(sun); }
  if (!sun.target.parent) scene.add(sun.target);
  const base = { sunColor: sun.color.clone(), sunI: sun.intensity, hemiI: hemi ? hemi.intensity : 0 };
  const sunDir = new THREE.Vector3(T.sunHoriz[0], 0, T.sunHoriz[1]).normalize().multiplyScalar(Math.cos(T.sunElev)); sunDir.y = Math.sin(T.sunElev);
  sunDir.normalize();
  let hdriLight = false; // true once the HDRI arrived and lights were re-balanced

  // ---- shadow bookkeeping
  const _lx = new THREE.Vector3(); const _ly = new THREE.Vector3(); const _lz = new THREE.Vector3(); const _tg = new THREE.Vector3(); const _cf = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  function configureShadow() {
    const sh = sun.shadow; const R = T.shadowHalf;
    sh.camera.left = -R; sh.camera.right = R; sh.camera.top = R; sh.camera.bottom = -R; sh.camera.near = 85 - 34; sh.camera.far = 85 + 45; // casters farther than ~34 m toward the sun are clipped (distant ruins never blanket the arena)
    sh.camera.updateProjectionMatrix();
    const size = cfg.shadowSize;
    if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    sh.bias = -0.0004; sh.normalBias = size >= 2048 ? 0.035 : 0.06; sh.radius = 1.5;
  }
  function positionSun(p) {
    const texel = (2 * T.shadowHalf) / cfg.shadowSize;
    _lz.copy(sunDir); _lx.crossVectors(UP, _lz).normalize(); _ly.crossVectors(_lz, _lx);
    const x = Math.round(p.dot(_lx) / texel) * texel; const y = Math.round(p.dot(_ly) / texel) * texel; const z = Math.round(p.dot(_lz) / 4) * 4;
    _tg.set(0, 0, 0).addScaledVector(_lx, x).addScaledVector(_ly, y).addScaledVector(_lz, z);
    sun.target.position.copy(_tg); sun.position.copy(_tg).addScaledVector(_lz, 85);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }
  sun.position.copy(sunDir).multiplyScalar(85);

  // ---- object tagging (cast/receive shadows, env intensity, blob shadows, AO-skip list)
  const stdMats = new Set(); const blobs = new Set(); const aoSkip = new Set();
  let envI = 1; // multiplier currently applied (1 until the HDRI is in)
  const skyRoot = () => (level && level.sky) || null;
  function inSky(o) { const s = skyRoot(); for (let p = o; p; p = p.parent) if (p === s) return true; return false; }
  // MeshLambert/Phong materials ignore scene.environment in r160 (they would only see the dimmed hemisphere light and go black in shade);
  // once the HDRI is active they are swapped for equivalent rough MeshStandardMaterials so they share the same IBL. Shared materials stay shared.
  const lambMap = new Map();
  function toStd(m) {
    let s = lambMap.get(m); if (s) return s;
    s = new THREE.MeshStandardMaterial({
      color: m.color ? m.color.clone() : 0xffffff, map: m.map || null, vertexColors: !!m.vertexColors, emissive: m.emissive ? m.emissive.clone() : 0x000000, emissiveIntensity: m.emissiveIntensity === undefined ? 1 : m.emissiveIntensity,
      emissiveMap: m.emissiveMap || null, side: m.side, flatShading: !!m.flatShading, transparent: !!m.transparent, opacity: m.opacity, alphaTest: m.alphaTest || 0, fog: m.fog !== false,
      roughness: m.isMeshPhongMaterial ? Math.max(0.3, 1 - (m.shininess || 30) / 150) : 0.92, metalness: 0
    });
    s.name = m.name; s.userData.__lkFrom = m; lambMap.set(m, s); return s;
  }
  function convertMats(o) {
    if (!hdriLight || !o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) { for (let i = 0; i < o.material.length; i++) { const m = o.material[i]; if (m && (m.isMeshLambertMaterial || m.isMeshPhongMaterial)) o.material[i] = toStd(m); } }
    else if (o.material.isMeshLambertMaterial || o.material.isMeshPhongMaterial) o.material = toStd(o.material);
  }
  function tagObject(o) {
    const ud = o.userData; if (ud.__lk) return;
    convertMats(o);
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    ud.__lk = 1;
    if (o.isSprite) aoSkip.add(o); // override-material gbuffer passes would draw sprites as flat quads
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const m0 = mats[0]; if (!m0) return;
    for (const m of mats) {
      if (m && m.isMeshStandardMaterial && !stdMats.has(m)) { stdMats.add(m); if (m.userData.__lkBase === undefined) m.userData.__lkBase = m.envMapIntensity; m.envMapIntensity = m.userData.__lkBase * envI; }
    }
    if (ud.blob) { blobs.add(o); o.visible = blobWanted(); }
    const fxLike = m0.transparent || m0.isMeshBasicMaterial || m0.isShaderMaterial || m0.isPointsMaterial || m0.blending === THREE.AdditiveBlending;
    if (fxLike) { if (m0.transparent || m0.blending === THREE.AdditiveBlending) aoSkip.add(o); return; }
    if (inSky(o)) return;
    const lit = m0.isMeshStandardMaterial || m0.isMeshLambertMaterial || m0.isMeshPhongMaterial;
    if (!lit) return;
    o.receiveShadow = true;
    // the tall perimeter building shells (merged, 13-20 m) would throw ~50 m shadows over half the arena at a 19 deg sun: they receive but do not cast
    const nm = (o.name || '') + ' ' + ((o.parent && o.parent.name) || '');
    if (!ud.ground && !ud.noCast && !NO_CAST_RE.test(nm)) o.castShadow = true;
  }
  function scan() { scene.traverse(tagObject); }
  function setEnvIntensity(k) {
    envI = k; for (const m of stdMats) m.envMapIntensity = (m.userData.__lkBase === undefined ? 1 : m.userData.__lkBase) * k;
  }
  // blob contact patch shows exactly when real shadows are NOT being rendered (not by quality label)
  function blobWanted() { return !(renderer.shadowMap.enabled && sun.castShadow); }
  function refreshBlobs() { const v = blobWanted(); for (const b of blobs) b.visible = v; }

  // ---- muzzle flash lights (pooled; created once per quality switch so the light count stays constant between frames)
  const flashLights = []; // { light, t, dur, peak }
  function buildFlashLights() {
    for (const f of flashLights) { scene.remove(f.light); f.light.dispose && f.light.dispose(); }
    flashLights.length = 0;
    for (let i = 0; i < cfg.flashLights; i++) {
      const l = new THREE.PointLight(0xffa24a, 0, 13, 2); l.castShadow = false; l.name = 'muzzleLight';
      scene.add(l); flashLights.push({ light: l, t: 9, dur: 0.05, peak: 0 });
    }
    scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
  }
  // kind: 'player' (bright) | 'enemy' (dimmer, redder)
  function flash(pos, kind) {
    if (!flashLights.length || !pos) return;
    let f = null;
    if (kind === 'enemy') f = flashLights.length > 1 ? flashLights[1] : null; else f = flashLights[0];
    if (!f) return;
    const enemy = kind === 'enemy';
    f.light.position.set(pos.x, pos.y, pos.z); f.t = 0; f.dur = enemy ? 0.06 : 0.055; f.peak = enemy ? 38 : 85;
    f.light.color.setHex(enemy ? 0xff8a3a : 0xffb060); f.light.intensity = f.peak;
  }
  function updateFlashes(dt) {
    for (const f of flashLights) {
      if (f.t >= f.dur) { if (f.light.intensity !== 0) f.light.intensity = 0; continue; }
      f.t += dt; const u = Math.min(1, f.t / f.dur); f.light.intensity = f.t >= f.dur ? 0 : f.peak * (1 - u) * (1 - u);
    }
  }

  // ---- quality application
  function applyFog() {
    if (!scene.fog || !scene.fog.isFog) return;
    const c = state.haze; if (!c) return;
    const hi = cfg.composer && composer && !composerBroken;
    // composer path: fog is mixed in linear HDR before OutputPass; direct path: fog is mixed AFTER tone mapping + sRGB encode
    if (hi) scene.fog.color.setRGB(c.lin[0], c.lin[1], c.lin[2], THREE.LinearSRGBColorSpace);
    else scene.fog.color.setRGB(c.disp[0], c.disp[1], c.disp[2], THREE.LinearSRGBColorSpace);
  }
  function applyQuality(first) {
    cfg = PRESETS[quality];
    const shadowsOn = cfg.shadows && flags.shadows !== false;
    const was = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = shadowsOn;
    sun.castShadow = shadowsOn;
    configureShadow();
    refreshBlobs();
    if (!first && was !== shadowsOn) scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
    if (first || flashLights.length !== cfg.flashLights) buildFlashLights();
    if (cfg.composer && !composer && !composerLoading && !composerBroken) composerP = ensureComposer();
    state.composer = cfg.composer ? (composer ? (composerBroken ? 'broken' : 'on') : 'loading') : 'off';
    if (composer) { gtaoPass && (gtaoPass.enabled = cfg.ao && state.aoOn && flags.ao !== false); bloomPass && (bloomPass.enabled = cfg.bloom); gradePass && (gradePass.enabled = cfg.grade); }
    applyFog();
  }

  // ---- composer (loaded lazily: low quality never downloads the postprocessing modules)
  let composer = null; let composerBroken = false; let composerLoading = false; let composerP = Promise.resolve();
  let gtaoPass = null; let bloomPass = null; let gradePass = null; let smaaPass = null; let outputPass = null;
  async function ensureComposer() {
    if (composer || composerLoading || composerBroken) return composerP;
    composerLoading = true;
    try {
      const ex = renderer.extensions;
      if (ex && typeof ex.has === 'function' && !(ex.has('EXT_color_buffer_float') || ex.has('EXT_color_buffer_half_float'))) throw new Error('no float render targets');
      const [EC, RP, GT, BL, OP, SM, SP] = await Promise.all([
        import(VENDOR('postprocessing/EffectComposer.js')), import(VENDOR('postprocessing/RenderPass.js')), import(VENDOR('postprocessing/GTAOPass.js')),
        import(VENDOR('postprocessing/UnrealBloomPass.js')), import(VENDOR('postprocessing/OutputPass.js')), import(VENDOR('postprocessing/SMAAPass.js')),
        import(VENDOR('postprocessing/ShaderPass.js'))
      ]);
      if (state.disposed) return;
      renderer.getSize(v2); const pr = renderer.getPixelRatio(); const w = Math.max(2, Math.floor(v2.x * pr)); const h = Math.max(2, Math.floor(v2.y * pr));
      const c = new EC.EffectComposer(renderer);
      c.addPass(new RP.RenderPass(scene, camera));
      try {
        gtaoPass = new GT.GTAOPass(scene, camera, Math.ceil(w / 2), Math.ceil(h / 2));
        gtaoPass.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.0, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
        gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 12 });
        gtaoPass.blendIntensity = 0.9;
        const orig = gtaoPass.render.bind(gtaoPass);
        const hidden = [];
        gtaoPass.render = function (...a) {
          // gbuffer-only pass: no sky, no translucent fx (they would write bogus depth), and the shadow map from RenderPass is reused
          const bg = scene.background; const sa = renderer.shadowMap.autoUpdate;
          scene.background = null; renderer.shadowMap.autoUpdate = false;
          hidden.length = 0; for (const o of aoSkip) if (o.visible) { o.visible = false; hidden.push(o); }
          try { orig(...a); } finally { for (const o of hidden) o.visible = true; scene.background = bg; renderer.shadowMap.autoUpdate = sa; }
        };
        c.addPass(gtaoPass);
      } catch (e) { console.warn('[look] GTAO unavailable', e && e.message); gtaoPass = null; }
      bloomPass = new BL.UnrealBloomPass(new THREE.Vector2(w, h), T.bloom.strength, T.bloom.radius, T.bloom.threshold);
      c.addPass(bloomPass);
      outputPass = new OP.OutputPass(); c.addPass(outputPass);
      try { smaaPass = new SM.SMAAPass(w, h); c.addPass(smaaPass); } catch (e) { smaaPass = null; }
      gradePass = new SP.ShaderPass(GradeShader); c.addPass(gradePass);
      composer = c; composerFixSizes();
      state.composer = 'on'; applyQuality(false);
    } catch (e) {
      console.warn('[look] composer unavailable, using plain renderer', e && e.message); composerBroken = true; state.composer = 'broken'; applyFog();
    } finally { composerLoading = false; }
  }
  function composerFixSizes() {
    if (!composer) return;
    renderer.getSize(v2); const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr); composer.setSize(v2.x, v2.y);
    if (gtaoPass) gtaoPass.setSize(Math.max(2, Math.ceil(v2.x * pr / 2)), Math.max(2, Math.ceil(v2.y * pr / 2)));
    if (gradePass) gradePass.uniforms.resolution.value.set(v2.x * pr, v2.y * pr);
  }

  // ---- HDRI (async, never blocks start; failure leaves the old lighting)
  let envRT = null;
  async function loadHDRI() {
    try {
      const mod = await import(VENDOR('loaders/RGBELoader.js'));
      const tex = await new mod.RGBELoader().setDataType(THREE.HalfFloatType).loadAsync(HDRI_URL);
      if (state.disposed) { tex.dispose(); return; }
      const info = processHDR(tex);
      const pm = new THREE.PMREMGenerator(renderer);
      envRT = pm.fromEquirectangular(tex);
      pm.dispose(); tex.dispose();
      scene.environment = envRT.texture;
      scene.background = envRT.texture;
      scene.backgroundBlurriness = T.bgBlur; scene.backgroundIntensity = T.bgIntensity;
      setEnvIntensity(T.envIntensity);
      // lights re-balanced: IBL carries the sky/ground fill, the directional sun is the warm key
      sun.color.setHex(T.sunColor); sun.intensity = T.sunIntensity;
      if (hemi) hemi.intensity = base.hemiI * T.hemiScale;
      hdriLight = true; scene.traverse((o) => { if (o.userData.__lk) convertMats(o); }); // already-tagged meshes (Lambert -> Standard), then re-tag the new materials
      scene.traverse((o) => { if (o.isMesh) { delete o.userData.__lk; } }); scan();
      const sk = skyRoot(); if (sk) sk.visible = false; // the HDRI has its own skyline; the procedural dome/skyline ring would double it
      if (info && info.haze) {
        const h = info.haze.map((v) => v * T.bgIntensity * 0.62); // slightly under the sky so distant geometry never glows brighter than the horizon
        const d = acesFilm(h[0], h[1], h[2], T.exposure).map(toSRGB);
        state.haze = { lin: h.map((v) => Math.min(v, 1)), disp: d };
        if (scene.fog && scene.fog.isFog) { scene.fog.near = T.fogNear; scene.fog.far = T.fogFar; }
        applyFog();
      }
      state.hdri = 'ready'; state.hdriInfo = info && info.debug;
    } catch (e) {
      state.hdri = 'failed'; console.warn('[look] HDRI unavailable, keeping procedural lighting', e && e.message);
    }
  }

  // Analyse + re-orient the equirect data in place: put the HDRI's sun glow where the directional sun is (r160 has no scene.backgroundRotation),
  // and measure the horizon haze colour for the fog.
  function processHDR(tex) {
    const img = tex.image; const W = img.width; const H = img.height; const src = img.data;
    const f = THREE.DataUtils.fromHalfFloat; const lum = (i) => 0.2126 * f(src[i]) + 0.7152 * f(src[i + 1]) + 0.0722 * f(src[i + 2]);
    // brightest region in the band elev 0..45 deg
    const y0 = Math.floor(H * 0.25); const y1 = Math.floor(H * 0.5);
    let best = -1; let bx = 0; let by = 0;
    for (let y = y0; y < y1; y += 2) for (let x = 0; x < W; x += 2) { const l = lum((y * W + x) * 4); if (l > best) { best = l; bx = x; by = y; } }
    let sx = 0; let sy = 0; let sw = 0;
    for (let y = Math.max(0, by - 36); y < Math.min(H, by + 36); y++) for (let dx = -64; dx <= 64; dx++) {
      const x = (bx + dx + W) % W; const l = lum((y * W + x) * 4);
      if (l > 0.35 * best) { const w = l * l; sx += dx * w; sy += y * w; sw += w; }
    }
    const cx = bx + (sw ? sx / sw : 0); const cy = sw ? sy / sw : by;
    const phiS = ((cx + 0.5) / W - 0.5) * Math.PI * 2; const phiD = Math.atan2(T.sunHoriz[1], T.sunHoriz[0]);
    let s = Math.round(((phiD - phiS) / (Math.PI * 2)) * W); s = ((s % W) + W) % W;
    const dst = new Uint16Array(src.length);
    for (let y = 0; y < H; y++) {
      const o = y * W * 4;
      if (s === 0) { dst.set(src.subarray(o, o + W * 4), o); continue; }
      dst.set(src.subarray(o, o + (W - s) * 4), o + s * 4);
      dst.set(src.subarray(o + (W - s) * 4, o + W * 4), o);
    }
    tex.image = { data: dst, width: W, height: H }; tex.needsUpdate = true;
    // haze: average radiance in the band 2..9 deg above the horizon
    const hy0 = Math.floor(H / 2 - (9 / 180) * H); const hy1 = Math.floor(H / 2 - (2 / 180) * H);
    let r = 0; let g = 0; let b = 0; let n = 0;
    for (let y = hy0; y < hy1; y += 3) for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4; r += f(src[i]); g += f(src[i + 1]); b += f(src[i + 2]); n++; }
    const haze = n ? [r / n, g / n, b / n] : null;
    const elev = ((0.5 - (cy + 0.5) / H) * Math.PI) * 180 / Math.PI;
    return { haze, debug: { sunPixel: [Math.round(cx), Math.round(cy)], sunElevDeg: Math.round(elev * 10) / 10, shiftPx: s, peak: best } };
  }

  // ---- per frame
  let tick = 0; let gradeTime = 0; let frameNo = 0;
  function update(p, dt) {
    if (state.disposed) return;
    tick++;
    try {
      if (tick % 15 === 1) scan();
      if (cfg.flashLights) updateFlashes(dt || 0);
      if (sun.castShadow && p) {
        camera.getWorldDirection(_cf); _cf.y = 0; if (_cf.lengthSq() > 1e-6) _cf.normalize();
        _tg.set(p.x + _cf.x * 7, 0, p.z + _cf.z * 7);
        positionSun(_tg);
      } else if (!sun.castShadow) { sun.position.copy(sunDir).multiplyScalar(85); }
    } catch (e) { if (state.errors++ < 3) console.warn('[look] update', e); }
  }
  function render(dt) {
    if (state.disposed) return;
    frameNo++; gradeTime += dt || 0.016;
    renderer.info.reset();
    if (composer && cfg.composer && !composerBroken) {
      try {
        if (gradePass) gradePass.uniforms.time.value = gradeTime;
        composer.render(dt || 0.016);
        // black-frame guard: some GPUs/drivers (and a few headless stacks) lack usable half-float targets and the composer outputs pure black.
        // Probe a grid of pixels in the first frames; if the whole frame is black twice, fall back to the plain renderer for good.
        if (frameNo >= 3 && frameNo <= 14 && !state.composerVerified) {
          renderer.setRenderTarget(null); const gl = renderer.getContext(); const w = gl.drawingBufferWidth; const h = gl.drawingBufferHeight; const px = new Uint8Array(4); let lit = 0;
          for (let gx = 1; gx <= 5; gx++) for (let gy = 1; gy <= 3; gy++) { gl.readPixels(Math.floor(w * gx / 6), Math.floor(h * gy / 4), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (px[0] + px[1] + px[2] > 6) lit++; }
          if (lit < 4) { state.blackFrames = (state.blackFrames || 0) + 1; if (state.blackFrames >= 2) { console.warn('[look] composer output is black on this GPU — falling back to the plain renderer'); composerBroken = true; state.composer = 'broken'; try { renderer.setRenderTarget(null); } catch (e2) { /* */ } applyFog(); renderer.render(scene, camera); } }
          else { state.blackFrames = 0; state.okFrames = (state.okFrames || 0) + 1; if (state.okFrames > 3) state.composerVerified = true; }
        }
        state.frameCalls = renderer.info.render.calls; state.frameTris = renderer.info.render.triangles; return;
      } catch (e) {
        console.error('[look] composer render failed — falling back to the plain renderer', e); composerBroken = true; state.composer = 'broken';
        try { renderer.setRenderTarget(null); } catch (e2) { /* */ } applyFog();
      }
    }
    renderer.render(scene, camera);
    state.frameCalls = renderer.info.render.calls; state.frameTris = renderer.info.render.triangles;
  }
  function resize(w, h) {
    if (w && h) renderer.setSize(w, h, false);
    composerFixSizes();
  }
  // adaptive resolution hook: game.setRenderScale -> here. GTAO costs a second geometry pass, so it is dropped below 0.7 scale.
  function setScale(sc) {
    state.scale = sc; const want = sc >= 0.7;
    if (want !== state.aoOn) { state.aoOn = want; if (gtaoPass) gtaoPass.enabled = cfg.ao && want && flags.ao !== false; }
    composerFixSizes();
  }
  function setQuality(q) {
    q = normQuality(q); if (q === quality) return quality;
    quality = q; applyQuality(false); composerFixSizes(); return quality;
  }
  function info() {
    return {
      quality, hdri: state.hdri, hdriInfo: state.hdriInfo || null, composer: state.composer, hdriLight, shadows: !!sun.castShadow, shadowSize: cfg.shadowSize, ao: !!(gtaoPass && gtaoPass.enabled),
      calls: state.frameCalls, triangles: state.frameTris, frame: frameNo, flashLights: flashLights.length, sunDir: sunDir.toArray().map((v) => Math.round(v * 1000) / 1000), scale: state.scale
    };
  }
  function dispose() {
    state.disposed = true;
    try { if (composer) { for (const p of composer.passes) p.dispose && p.dispose(); composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); } if (envRT) envRT.dispose(); } catch (e) { /* */ }
  }

  // ---- go
  applyQuality(true);
  scan();
  const ready = loadHDRI().then(() => composerP).catch(() => {});
  return { render, resize, update, setQuality, setScale, flash, dispose, info, ready, scan, get quality() { return quality; }, sunDir, THREE_FLAGS: flags };
}
