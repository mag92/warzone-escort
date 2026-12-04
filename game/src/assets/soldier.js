import * as THREE from 'three';

const DEFAULT_PALETTES = {
  guardian: [0x687a62, 0x3b434a, 0xff8a24, 0xdfc0a2],
  rookie: [0x26e8ff, 0x344654, 0x5cf6ff, 0xe2c2a6],
  raider: [0xa63a24, 0x26292e, 0xff861c, 0x383230]
};

const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  taper: new THREE.CylinderGeometry(0.38, 0.52, 1, 8),
  octa: new THREE.OctahedronGeometry(0.5, 0)
};

const RIG_GEO_CACHE = new Map();

function buildPartGeo(specs) {
  let total = 0;
  const items = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const eul = new THREE.Euler();
  const col = new THREE.Color();

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const base = UNIT[s.t || 'box'] || UNIT.box;
    const g = base.index ? base.toNonIndexed() : base.clone();
    pos.set(s.x || 0, s.y || 0, s.z || 0);
    eul.set(s.rx || 0, s.ry || 0, s.rz || 0);
    quat.setFromEuler(eul);
    scl.set(s.sx || 1, s.sy || 1, s.sz || 1);
    mat4.compose(pos, quat, scl);
    g.applyMatrix4(mat4);
    g.computeVertexNormals();

    const pa = g.attributes.position;
    const na = g.attributes.normal;
    const count = pa.count;
    const colors = new Float32Array(count * 3);
    col.set(s.c);

    for (let v = 0; v < count; v++) {
      const ny = na.getY(v);
      const boost = s.boost || 1.0;
      const shade = boost > 1.0 ? boost : (0.90 + Math.max(-0.35, ny) * 0.18);
      colors[v * 3] = Math.max(0, col.r * shade);
      colors[v * 3 + 1] = Math.max(0, col.g * shade);
      colors[v * 3 + 2] = Math.max(0, col.b * shade);
    }
    items.push({ g, count, colors });
    total += count;
  }

  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  let offset = 0;

  for (let i = 0; i < items.length; i++) {
    const { g, count, colors: cArr } = items[i];
    positions.set(g.attributes.position.array, offset * 3);
    normals.set(g.attributes.normal.array, offset * 3);
    colors.set(cArr, offset * 3);
    offset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.computeBoundingSphere();
  return out;
}

function shiftColor(hex, mult) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(mult);
  return c.getHex();
}

function mixColor(hexA, hexB, t) {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, t);
  return a.getHex();
}

function createTeamGeometries(team, pal) {
  const cMain = pal[0];
  const cDark = pal[1];
  const cAcc = pal[2];
  const cSkin = pal[3] !== undefined ? pal[3] : (team === 'raider' ? 0x383230 : 0xdfc0a2);

  const isGuardian = team === 'guardian';
  const isRookie = team === 'rookie';
  const isRaider = team === 'raider';

  const cMainHi = shiftColor(cMain, 1.22);
  const cMainLo = shiftColor(cMain, 0.80);
  const cBoot = shiftColor(cDark, 0.78);
  const cGunMetal = 0x3a4149;
  const cGunGrip = 0x202429;

  // Player (guardian) gets light stone-sage helmet, shoulder & sleeve planes so they never merge into gray asphalt
  const cGuardLight = mixColor(cMain, 0xe4ece0, 0.68);
  const cGuardCrown = mixColor(cMain, 0xf2f6ee, 0.80);
  const cGuardSleeve = mixColor(cMain, 0xcad6c2, 0.46);
  const cGuardPackRoll = 0xcfc4a8;

  // Rookie gets high-visibility cyan torso armor + crisp pale-ice scout helmet
  const cRookieCyan = 0x24e8ff;
  const cRookieCyanHi = 0x7efaff;
  const cRookieHelm = 0xdcf2f8;
  const cRookieSleeve = 0x8fa9bc;

  // Raider gets bold warm blaze-amber/orange chest, back & shoulder armor panels against dark iron
  const cRaiderPanel = 0xff821c;
  const cRaiderPanelHi = 0xffba42;

  // ---- TORSO (origin at hip/waist y=0.95) ----
  const torsoSpecs = [
    // Pelvis & tactical belt
    { t: 'box', x: 0, y: -0.02, z: 0, sx: 0.38, sy: 0.13, sz: 0.24, c: cDark },
    { t: 'box', x: 0, y: 0.05, z: 0, sx: 0.40, sy: 0.06, sz: 0.26, c: cBoot },
    { t: 'box', x: -0.17, y: 0.04, z: 0.02, sx: 0.075, sy: 0.10, sz: 0.12, c: cMainLo },
    { t: 'box', x: 0.17, y: 0.04, z: 0.02, sx: 0.075, sy: 0.10, sz: 0.12, c: cMainLo }
  ];
  const torsoGlow = [];

  if (isGuardian) {
    torsoSpecs.push(
      // Core jacket + olive-sage plate carrier + light shoulder yoke across upper back
      { t: 'box', x: 0, y: 0.24, z: 0, sx: 0.43, sy: 0.36, sz: 0.24, c: cMain },
      { t: 'box', x: 0, y: 0.27, z: -0.02, sx: 0.45, sy: 0.29, sz: 0.28, c: cMainHi },
      { t: 'box', x: 0, y: 0.41, z: 0.01, sx: 0.46, sy: 0.09, sz: 0.27, c: cGuardLight },
      { t: 'cyl', x: 0, y: 0.46, z: 0, sx: 0.22, sy: 0.10, sz: 0.20, c: cGuardSleeve },
      // Front mag pouches
      { t: 'box', x: -0.10, y: 0.20, z: -0.165, sx: 0.08, sy: 0.13, sz: 0.05, c: cDark },
      { t: 'box', x: 0.0, y: 0.20, z: -0.165, sx: 0.08, sy: 0.13, sz: 0.05, c: cDark },
      { t: 'box', x: 0.10, y: 0.20, z: -0.165, sx: 0.08, sy: 0.13, sz: 0.05, c: cDark },
      // Structured tactical backpack + light khaki top bedroll for crisp silhouette separation
      { t: 'box', x: 0, y: 0.23, z: 0.19, sx: 0.31, sy: 0.31, sz: 0.14, c: 0x4b564e },
      { t: 'cyl', x: 0, y: 0.41, z: 0.18, rz: Math.PI / 2, sx: 0.11, sy: 0.33, sz: 0.11, c: cGuardPackRoll },
      { t: 'box', x: 0, y: 0.13, z: 0.25, sx: 0.25, sy: 0.13, sz: 0.07, c: cGuardSleeve },
      { t: 'cyl', x: -0.12, y: 0.56, z: 0.21, sx: 0.022, sy: 0.34, sz: 0.022, c: cGunMetal }
    );
    torsoGlow.push(
      // Vanguard IFF strip on backpack & chest
      { t: 'box', x: 0, y: 0.29, z: 0.265, sx: 0.19, sy: 0.045, sz: 0.02, c: cAcc, boost: 1.5 },
      { t: 'box', x: 0.12, y: 0.35, z: -0.165, sx: 0.07, sy: 0.035, sz: 0.02, c: cAcc, boost: 1.5 }
    );
  } else if (isRookie) {
    // Unmistakable full 360-degree CYAN courier torso + glowing rear ignition cell (identifiable at 25m+ without labels)
    torsoSpecs.push(
      { t: 'box', x: 0, y: 0.23, z: 0, sx: 0.37, sy: 0.34, sz: 0.22, c: cRookieSleeve },
      { t: 'cyl', x: 0, y: 0.45, z: 0.24, sx: 0.23, sy: 0.055, sz: 0.23, c: cGunMetal },
      { t: 'cyl', x: 0, y: 0.05, z: 0.24, sx: 0.23, sy: 0.055, sz: 0.23, c: cGunMetal },
      { t: 'box', x: -0.12, y: 0.25, z: 0.24, sx: 0.035, sy: 0.38, sz: 0.04, c: cGunMetal },
      { t: 'box', x: 0.12, y: 0.25, z: 0.24, sx: 0.035, sy: 0.38, sz: 0.04, c: cGunMetal }
    );
    torsoGlow.push(
      // Full cyan armored chest & rib vest (front, sides & upper back)
      { t: 'box', x: 0, y: 0.27, z: -0.01, sx: 0.42, sy: 0.32, sz: 0.27, c: cRookieCyan },
      { t: 'box', x: 0, y: 0.31, z: -0.155, sx: 0.28, sy: 0.20, sz: 0.04, c: cRookieCyanHi },
      { t: 'cyl', x: 0, y: 0.45, z: 0, sx: 0.23, sy: 0.09, sz: 0.21, c: cRookieCyanHi },
      // Prominent luminous cyan Ignition Cell cylinder on pack
      { t: 'cyl', x: 0, y: 0.25, z: 0.24, sx: 0.20, sy: 0.35, sz: 0.20, c: cRookieCyanHi }
    );
  } else {
    // Raider: dark gunmetal under-chassis + large warm contrasting blaze-orange/amber chest & back armor panels
    torsoSpecs.push(
      { t: 'box', x: 0, y: 0.24, z: 0, sx: 0.44, sy: 0.36, sz: 0.25, c: cDark },
      { t: 'cyl', x: 0, y: 0.46, z: 0, sx: 0.23, sy: 0.10, sz: 0.21, c: cMain },
      // Crossed dark bandolier strap framing the warm chest panel
      { t: 'box', x: 0, y: 0.27, z: -0.172, rz: 0.58, sx: 0.055, sy: 0.36, sz: 0.025, c: cBoot },
      { t: 'box', x: 0, y: 0.25, z: 0.15, sx: 0.32, sy: 0.32, sz: 0.10, c: cMainLo }
    );
    torsoGlow.push(
      // Broad warm high-contrast front chest plate, side ribs & rear reactor panel
      { t: 'box', x: 0, y: 0.28, z: -0.135, sx: 0.38, sy: 0.28, sz: 0.07, c: cRaiderPanel },
      { t: 'box', x: 0, y: 0.30, z: -0.176, sx: 0.20, sy: 0.15, sz: 0.03, c: cRaiderPanelHi },
      { t: 'box', x: 0, y: 0.28, z: 0.195, sx: 0.30, sy: 0.25, sz: 0.05, c: cRaiderPanel },
      // High-visibility warm shoulder yoke spikes visible above low cover
      { t: 'box', x: -0.18, y: 0.43, z: -0.02, rz: 0.22, sx: 0.13, sy: 0.08, sz: 0.22, c: cRaiderPanelHi },
      { t: 'box', x: 0.18, y: 0.43, z: -0.02, rz: -0.22, sx: 0.13, sy: 0.08, sz: 0.22, c: cRaiderPanelHi }
    );
  }

  // ---- HEAD (origin at neck y=0.50 inside torso -> world 1.45; top at +0.35 -> 1.80) ----
  const headSpecs = [
    { t: 'cyl', x: 0, y: 0.04, z: 0, sx: 0.13, sy: 0.10, sz: 0.13, c: cDark },
    { t: 'box', x: 0, y: 0.15, z: -0.01, sx: 0.22, sy: 0.22, sz: 0.23, c: isRaider ? cDark : cSkin }
  ];

  if (isGuardian) {
    headSpecs.push(
      // Bright light-stone helmet dome, top rail & rear nape plate so player head pops against ground
      { t: 'box', x: 0, y: 0.255, z: 0, sx: 0.29, sy: 0.15, sz: 0.30, c: cGuardLight },
      { t: 'box', x: 0, y: 0.33, z: 0.01, sx: 0.18, sy: 0.035, sz: 0.24, c: cGuardCrown },
      { t: 'box', x: 0, y: 0.20, z: -0.15, rx: 0.15, sx: 0.28, sy: 0.05, sz: 0.06, c: cGuardCrown },
      { t: 'box', x: 0, y: 0.175, z: 0.125, sx: 0.27, sy: 0.14, sz: 0.07, c: cGuardLight },
      // Rear helmet strobe patch
      { t: 'box', x: 0, y: 0.24, z: 0.158, sx: 0.10, sy: 0.05, sz: 0.02, c: 0xf4f8f2, boost: 1.35 },
      // Ear comms & jaw guard
      { t: 'box', x: -0.15, y: 0.17, z: 0.01, sx: 0.05, sy: 0.11, sz: 0.11, c: cDark },
      { t: 'box', x: 0.15, y: 0.17, z: 0.01, sx: 0.05, sy: 0.11, sz: 0.11, c: cDark },
      { t: 'box', x: 0, y: 0.09, z: -0.09, sx: 0.20, sy: 0.09, sz: 0.12, c: cDark },
      { t: 'box', x: 0, y: 0.17, z: -0.135, sx: 0.21, sy: 0.065, sz: 0.03, c: cAcc, boost: 2.2 }
    );
  } else if (isRookie) {
    headSpecs.push(
      // Crisp white-ice & cyan recon helmet
      { t: 'box', x: 0, y: 0.255, z: 0.015, rx: -0.08, sx: 0.28, sy: 0.15, sz: 0.29, c: cRookieHelm },
      { t: 'box', x: 0, y: 0.33, z: 0.01, sx: 0.14, sy: 0.035, sz: 0.25, c: cRookieCyan, boost: 2.0 },
      { t: 'box', x: 0, y: 0.175, z: 0.125, sx: 0.25, sy: 0.12, sz: 0.06, c: cRookieHelm },
      { t: 'box', x: 0, y: 0.175, z: -0.135, sx: 0.23, sy: 0.075, sz: 0.035, c: cRookieCyanHi, boost: 2.6 }
    );
  } else {
    // Raider: angular crimson-rust iron helm + respirator + blazing amber visor slit
    headSpecs.push(
      { t: 'taper', x: 0, y: 0.245, z: 0, sx: 0.32, sy: 0.19, sz: 0.32, c: cMainHi },
      { t: 'box', x: 0, y: 0.33, z: 0, sx: 0.09, sy: 0.05, sz: 0.28, c: cRaiderPanel, boost: 1.8 },
      { t: 'box', x: 0, y: 0.11, z: -0.11, rx: 0.25, sx: 0.18, sy: 0.12, sz: 0.12, c: cGunMetal },
      { t: 'cyl', x: -0.09, y: 0.09, z: -0.15, rx: 1.2, rz: 0.35, sx: 0.075, sy: 0.08, sz: 0.075, c: cDark },
      { t: 'cyl', x: 0.09, y: 0.09, z: -0.15, rx: 1.2, rz: -0.35, sx: 0.075, sy: 0.08, sz: 0.075, c: cDark },
      { t: 'box', x: 0, y: 0.175, z: -0.135, sx: 0.23, sy: 0.06, sz: 0.03, c: cRaiderPanelHi, boost: 2.8 }
    );
  }

  // ---- ARMS (origin at shoulder y=0.38 inside torso; hand at y=-0.44) ----
  const buildArm = (side) => {
    const sgn = side === 'L' ? -1 : 1;
    const pauldronCol = isGuardian
      ? cGuardLight
      : isRookie
        ? cRookieCyan
        : cRaiderPanel;
    const sleeveCol = isGuardian
      ? cGuardSleeve
      : isRookie
        ? cRookieSleeve
        : cDark;
    const forearmCol = isGuardian
      ? cGuardLight
      : isRookie
        ? cRookieHelm
        : cMain;

    const armSpecs = [
      // Broad lighter shoulder pauldron plane
      {
        t: 'box',
        x: sgn * 0.035, y: -0.015, z: 0,
        rz: sgn * (isRaider ? -0.24 : -0.10),
        sx: isGuardian ? 0.20 : 0.185,
        sy: 0.155,
        sz: 0.195,
        c: pauldronCol,
        boost: isGuardian ? 1.0 : 1.55
      },
      // Top shoulder cap highlight plane
      {
        t: 'box',
        x: sgn * 0.03, y: 0.065, z: 0,
        sx: 0.16, sy: 0.03, sz: 0.16,
        c: isGuardian ? cGuardCrown : (isRookie ? cRookieCyanHi : cRaiderPanelHi),
        boost: isGuardian ? 1.08 : 1.8
      },
      // Upper arm sleeve
      { t: 'box', x: 0, y: -0.16, z: 0, sx: 0.135, sy: 0.22, sz: 0.135, c: sleeveCol },
      // Elbow pad + forearm gauntlet
      { t: 'box', x: 0, y: -0.27, z: 0.02, sx: 0.14, sy: 0.08, sz: 0.145, c: cDark },
      { t: 'box', x: 0, y: -0.35, z: -0.01, sx: 0.125, sy: 0.18, sz: 0.125, c: forearmCol },
      // Gloved hand
      { t: 'box', x: 0, y: -0.45, z: -0.02, sx: 0.105, sy: 0.09, sz: 0.11, c: cBoot }
    ];

    if (isGuardian && side === 'R') {
      armSpecs.push({
        t: 'box',
        x: sgn * 0.045, y: -0.03, z: 0,
        sx: 0.16, sy: 0.045, sz: 0.20,
        c: cAcc,
        boost: 2.2
      });
    }
    return { matte: buildPartGeo(armSpecs), glow: null };
  };

  // ---- LEGS (origin at hip y=0.88 inside root; boot sole at y=-0.88 -> world 0.0) ----
  const thighCol = isGuardian ? 0x4b555c : (isRookie ? 0x425868 : cDark);
  const shinCol = isGuardian ? 0x5c6860 : (isRookie ? 0x567184 : cMainLo);
  const buildLeg = () => buildPartGeo([
    { t: 'box', x: 0, y: -0.20, z: 0, sx: 0.175, sy: 0.38, sz: 0.185, c: thighCol },
    { t: 'box', x: 0, y: -0.42, z: -0.06, sx: 0.155, sy: 0.12, sz: 0.09, c: isRaider ? cRaiderPanel : cBoot, boost: isRaider ? 1.4 : 1.0 },
    { t: 'box', x: 0, y: -0.60, z: 0.01, sx: 0.15, sy: 0.34, sz: 0.16, c: shinCol },
    { t: 'box', x: 0, y: -0.81, z: -0.035, sx: 0.16, sy: 0.14, sz: 0.25, c: cBoot }
  ]);

  // ---- WEAPON (parented to armR at (0, -0.44, -0.14), barrel pointing -Z) ----
  const weaponSpecs = isRookie
    ? [
      { t: 'box', x: 0, y: 0.03, z: -0.12, sx: 0.068, sy: 0.11, sz: 0.38, c: cGunMetal },
      { t: 'cyl', x: 0, y: 0.045, z: -0.36, rx: Math.PI / 2, sx: 0.032, sy: 0.18, sz: 0.032, c: cGunGrip },
      { t: 'box', x: 0, y: -0.06, z: -0.16, rx: 0.22, sx: 0.045, sy: 0.13, sz: 0.06, c: cGunGrip },
      { t: 'box', x: 0, y: -0.04, z: -0.01, rx: -0.2, sx: 0.05, sy: 0.11, sz: 0.065, c: cGunGrip }
    ]
    : [
      { t: 'box', x: 0, y: 0.035, z: -0.15, sx: 0.078, sy: 0.12, sz: 0.48, c: isGuardian ? 0x5c6670 : cMainLo },
      { t: 'box', x: 0, y: 0.015, z: 0.13, sx: 0.064, sy: 0.11, sz: 0.16, c: cGunGrip },
      { t: 'box', x: 0, y: 0.04, z: -0.42, sx: 0.060, sy: 0.078, sz: 0.18, c: isGuardian ? cGuardSleeve : cGunGrip },
      { t: 'cyl', x: 0, y: 0.045, z: -0.54, rx: Math.PI / 2, sx: 0.036, sy: 0.12, sz: 0.036, c: cGunMetal },
      { t: 'box', x: 0, y: -0.075, z: -0.20, rx: 0.24, sx: 0.048, sy: 0.15, sz: 0.07, c: cGunGrip },
      { t: 'box', x: 0, y: -0.045, z: -0.03, rx: -0.22, sx: 0.05, sy: 0.11, sz: 0.065, c: cGunGrip },
      { t: 'box', x: 0, y: 0.115, z: -0.13, sx: 0.058, sy: 0.05, sz: 0.11, c: cGunMetal }
    ];

  weaponSpecs.push(
    isRaider
      ? { t: 'box', x: 0, y: 0.055, z: -0.34, sx: 0.085, sy: 0.048, sz: 0.24, c: cRaiderPanelHi, boost: 2.6 }
      : { t: 'box', x: 0, y: 0.118, z: -0.13, sx: 0.042, sy: 0.032, sz: 0.042, c: cAcc, boost: 2.4 }
  );

  return {
    torsoMatte: buildPartGeo(torsoSpecs),
    torsoGlow: torsoGlow.length ? buildPartGeo(torsoGlow) : null,
    headMatte: buildPartGeo(headSpecs),
    headGlow: null,
    armL: buildArm('L'),
    armR: buildArm('R'),
    leg: buildLeg(),
    weaponMatte: buildPartGeo(weaponSpecs),
    weaponGlow: null
  };
}

export function makeSoldier({ team = 'guardian', palette } = {}) {
  const normTeam = DEFAULT_PALETTES[team] ? team : 'guardian';
  const pal = Array.isArray(palette) && palette.length >= 3
    ? palette
    : DEFAULT_PALETTES[normTeam];

  const key = `${normTeam}:${pal.map((c) => new THREE.Color(c).getHexString()).join(',')}`;
  let geos = RIG_GEO_CACHE.get(key);
  if (!geos) {
    if (RIG_GEO_CACHE.size >= 24) {
      const firstKey = RIG_GEO_CACHE.keys().next().value;
      RIG_GEO_CACHE.delete(firstKey);
    }
    geos = createTeamGeometries(normTeam, pal);
    RIG_GEO_CACHE.set(key, geos);
  }

  // Dedicated per-soldier materials so per-actor hit flash / color tweaks never bleed across actors
  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: normTeam === 'raider' ? 0.22 : 0.14,
    flatShading: true
  });
  const glowHex = normTeam === 'rookie'
    ? 0x18dcff
    : normTeam === 'raider'
      ? 0xff6e14
      : pal[2];
  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: normTeam === 'rookie' ? 0.88 : (normTeam === 'raider' ? 0.78 : 0.65),
    roughness: 0.34,
    metalness: 0.08,
    flatShading: true
  });

  const root = new THREE.Group();
  root.name = `soldier_${normTeam}`;

  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.95, 0);
  torso.add(new THREE.Mesh(geos.torsoMatte, bodyMat));
  if (geos.torsoGlow) torso.add(new THREE.Mesh(geos.torsoGlow, glowMat));
  root.add(torso);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.50, 0);
  head.add(new THREE.Mesh(geos.headMatte, bodyMat));
  if (geos.headGlow) head.add(new THREE.Mesh(geos.headGlow, glowMat));
  torso.add(head);

  const armL = new THREE.Group();
  armL.name = 'armL';
  armL.position.set(-0.28, 0.38, 0);
  armL.add(new THREE.Mesh(geos.armL.matte, bodyMat));
  if (geos.armL.glow) armL.add(new THREE.Mesh(geos.armL.glow, glowMat));
  torso.add(armL);

  const armR = new THREE.Group();
  armR.name = 'armR';
  armR.position.set(0.28, 0.38, 0);
  armR.add(new THREE.Mesh(geos.armR.matte, bodyMat));
  if (geos.armR.glow) armR.add(new THREE.Mesh(geos.armR.glow, glowMat));
  torso.add(armR);

  const weapon = new THREE.Group();
  weapon.name = 'weapon';
  weapon.position.set(0, -0.44, -0.14);
  weapon.add(new THREE.Mesh(geos.weaponMatte, bodyMat));
  if (geos.weaponGlow) weapon.add(new THREE.Mesh(geos.weaponGlow, glowMat));
  armR.add(weapon);

  const legL = new THREE.Group();
  legL.name = 'legL';
  legL.position.set(-0.115, 0.88, 0);
  legL.add(new THREE.Mesh(geos.leg, bodyMat));
  root.add(legL);

  const legR = new THREE.Group();
  legR.name = 'legR';
  legR.position.set(0.115, 0.88, 0);
  legR.add(new THREE.Mesh(geos.leg, bodyMat));
  root.add(legR);

  return {
    root,
    parts: { head, torso, armL, armR, legL, legR, weapon }
  };
}

export function animateSoldier(parts, { speed = 0, t = 0, aiming = false, crouch = 0 } = {}) {
  if (!parts) return;
  const stride = Math.min(1, Math.max(0, speed / 4.3));
  const phase = t * 9.0;
  const swing = Math.sin(phase) * 0.72 * stride;
  const cr = Math.min(1, Math.max(0, crouch));
  const aim = typeof aiming === 'number' ? Math.min(1, Math.max(0, aiming)) : (aiming ? 1 : 0);

  if (parts.legL) parts.legL.rotation.x = swing * (1 - cr) + 1.2 * cr;
  if (parts.legR) parts.legR.rotation.x = -swing * (1 - cr) - 1.3 * cr;
  if (parts.torso) {
    parts.torso.position.y = 0.95 + Math.abs(Math.cos(phase)) * 0.03 * stride;
    parts.torso.rotation.x = cr * 0.18 + stride * 0.07;
  }
  const armAimX = 1.4;
  if (parts.armL) {
    parts.armL.rotation.x = (-swing * 0.8) * (1 - aim) + (armAimX - 0.1) * aim;
    parts.armL.rotation.z = -0.3 * aim;
  }
  if (parts.armR) {
    parts.armR.rotation.x = (swing * 0.7) * (1 - aim) + armAimX * aim;
  }
  if (parts.weapon) {
    parts.weapon.rotation.x = -armAimX * aim;
  }
}
