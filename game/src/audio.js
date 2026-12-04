/**
 * WARZONE: ESCORT — Procedural WebAudio Sound System
 * Author: audioLOL
 *
 * Fully synthesized sound effects and looping ambient war-drone music.
 * Zero external audio assets, zero network requests.
 * Silent and non-throwing before user gesture or when AudioContext is unavailable.
 */

// --- Internal State ---
let audioCtx = null;
let masterGain = null;
let sfxGain = null;
let musicGain = null;

let unlocked = false;
let isMuted = false;
let masterVolume = 0.8;

let activeVoices = 0;
const MAX_VOICES = 24;

let lastFlankTime = -999999;
const FLANK_COOLDOWN = 1.8; // seconds, matching flank warning banner persistence

const listener = {
  pos: { x: 0, y: 0, z: 0 },
  forward: { x: 0, y: 0, z: -1 }
};

let noiseBuffer = null;

// Music system state
let musicNodes = null;
let musicSchedulerTimer = null;
let musicPlaying = false;
let musicWanted = false;
let currentIntensity = 0.0;
let nextPulseTime = 0.0;

// --- Audio Context Helper ---
function getAudioContext() {
  if (audioCtx) return audioCtx;
  try {
    const CtxClass =
      (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
      (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
    if (!CtxClass) return null;

    audioCtx = new CtxClass();

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(isMuted ? 0 : masterVolume, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    sfxGain = audioCtx.createGain();
    sfxGain.gain.setValueAtTime(0.85, audioCtx.currentTime);
    sfxGain.connect(masterGain);

    // Balanced music gain so combat SFX and tactical alert cues are never buried
    musicGain = audioCtx.createGain();
    musicGain.gain.setValueAtTime(0.24, audioCtx.currentTime);
    musicGain.connect(masterGain);

    return audioCtx;
  } catch (_) {
    audioCtx = null;
    return null;
  }
}

// --- Noise Buffer Helper ---
function getNoiseBuffer(ctx) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    try {
      const length = Math.floor(ctx.sampleRate * 2.0); // 2 seconds
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch (_) {
      noiseBuffer = null;
    }
  }
  return noiseBuffer;
}

function playNoise(ctx, startTime, duration) {
  try {
    const buf = getNoiseBuffer(ctx);
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(startTime);
    src.stop(startTime + duration);
    return src;
  } catch (_) {
    return null;
  }
}

// --- Spatial Audio Calculation ---
function calculateSpatial(pos) {
  if (!pos) return { gain: 1.0, pan: 0.0 };
  try {
    let px = 0, py = 0, pz = 0;
    if (typeof pos.x === 'number') {
      px = pos.x;
      py = pos.y ?? 0;
      pz = pos.z ?? 0;
    } else if (Array.isArray(pos)) {
      px = pos[0] ?? 0;
      py = pos[1] ?? 0;
      pz = pos[2] ?? 0;
    } else {
      return { gain: 1.0, pan: 0.0 };
    }

    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      return { gain: 1.0, pan: 0.0 };
    }

    const dx = px - listener.pos.x;
    const dy = py - listener.pos.y;
    const dz = pz - listener.pos.z;
    const dist = Math.hypot(dx, dy, dz);

    // Distance attenuation
    const refDist = 4.0;
    const maxDist = 72.0;
    let distGain = 1.0;
    if (dist > refDist) {
      distGain = refDist / (refDist + (dist - refDist) * 1.15);
    }
    if (dist >= maxDist) {
      distGain = Math.max(0.01, distGain * (1.0 - (dist - maxDist) / 20.0));
    }
    distGain = Math.max(0.01, Math.min(1.0, distGain));

    // Stereo panning relative to listener forward vector in XZ plane
    const fx = listener.forward.x;
    const fz = listener.forward.z;
    const rx = -fz;
    const rz = fx;
    const sideDist = dx * rx + dz * rz;
    const pan = dist > 0.1 ? Math.max(-0.95, Math.min(0.95, sideDist / Math.max(2.5, dist))) : 0.0;

    return { gain: distGain, pan };
  } catch (_) {
    return { gain: 1.0, pan: 0.0 };
  }
}

// --- Procedural Sound Synthesizers ---

/** Punchy rifle shot: noise burst + low thump + filtered tail */
function synthShot(ctx, outNode, now) {
  // 1. Transient noise burst
  const noise = playNoise(ctx, now, 0.18);
  if (noise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(400, now + 0.15);
    filter.Q.setValueAtTime(1.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.8, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noiseGain.gain.linearRampToValueAtTime(0, now + 0.15);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(outNode);
  }

  // 2. Punchy low thump (fast triangle pitch drop)
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.9, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  oscGain.gain.linearRampToValueAtTime(0, now + 0.14);

  osc.connect(oscGain);
  oscGain.connect(outNode);
  osc.start(now);
  osc.stop(now + 0.14);

  return 0.18;
}

/** Enemy energy bolt: descending sci-fi zap */
function synthBolt(ctx, outNode, now) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(1100, now);
  osc.frequency.exponentialRampToValueAtTime(120, now + 0.22);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200, now);
  filter.frequency.exponentialRampToValueAtTime(350, now + 0.22);
  filter.Q.setValueAtTime(3.0, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.65, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
  gain.gain.linearRampToValueAtTime(0, now + 0.25);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(outNode);

  osc.start(now);
  osc.stop(now + 0.25);

  return 0.25;
}

/** Reload: crisp mechanical handling clicks */
function synthReload(ctx, outNode, now) {
  const clicks = [
    { t: 0.00, freq: 1300, noiseFreq: 3200, dur: 0.03, vol: 0.5 },
    { t: 0.14, freq: 850, noiseFreq: 2400, dur: 0.04, vol: 0.6 },
    { t: 0.28, freq: 1600, noiseFreq: 4000, dur: 0.035, vol: 0.7 }
  ];

  clicks.forEach(c => {
    const t0 = now + c.t;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(c.freq, t0);
    osc.frequency.exponentialRampToValueAtTime(c.freq * 0.6, t0 + c.dur);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(c.vol * 0.6, t0);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t0 + c.dur);
    oscGain.gain.linearRampToValueAtTime(0, t0 + c.dur + 0.005);

    osc.connect(oscGain);
    oscGain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + c.dur + 0.01);

    const noise = playNoise(ctx, t0, c.dur);
    if (noise) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(c.noiseFreq, t0);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(c.vol * 0.5, t0);
      nGain.gain.exponentialRampToValueAtTime(0.001, t0 + c.dur);
      nGain.gain.linearRampToValueAtTime(0, t0 + c.dur + 0.005);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(outNode);
    }
  });

  return 0.38;
}

/** Hit marker tick: crisp high-frequency blip */
function synthHit(ctx, outNode, now) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2400, now);
  osc.frequency.exponentialRampToValueAtTime(1700, now + 0.035);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.55, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
  gain.gain.linearRampToValueAtTime(0, now + 0.04);

  osc.connect(gain);
  gain.connect(outNode);
  osc.start(now);
  osc.stop(now + 0.04);

  const noise = playNoise(ctx, now, 0.015);
  if (noise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(4500, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.4, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
    nGain.gain.linearRampToValueAtTime(0, now + 0.018);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(outNode);
  }

  return 0.05;
}

/** Flank entry door: directional warning chime + hydraulic groan (1.5s telegraph) */
function synthDoor(ctx, outNode, now) {
  // Chime 1 (E5)
  const chime1 = ctx.createOscillator();
  chime1.type = 'sine';
  chime1.frequency.setValueAtTime(659.25, now);

  const chime1Gain = ctx.createGain();
  chime1Gain.gain.setValueAtTime(0.5, now);
  chime1Gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
  chime1Gain.gain.linearRampToValueAtTime(0, now + 1.3);

  chime1.connect(chime1Gain);
  chime1Gain.connect(outNode);
  chime1.start(now);
  chime1.stop(now + 1.3);

  // Chime 2 (G#5)
  const chime2 = ctx.createOscillator();
  chime2.type = 'sine';
  chime2.frequency.setValueAtTime(830.61, now + 0.15);

  const chime2Gain = ctx.createGain();
  chime2Gain.gain.setValueAtTime(0, now);
  chime2Gain.gain.setValueAtTime(0.45, now + 0.15);
  chime2Gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
  chime2Gain.gain.linearRampToValueAtTime(0, now + 1.3);

  chime2.connect(chime2Gain);
  chime2Gain.connect(outNode);
  chime2.start(now + 0.15);
  chime2.stop(now + 1.3);

  // Low pneumatic/hydraulic groan
  const hum = ctx.createOscillator();
  hum.type = 'triangle';
  hum.frequency.setValueAtTime(65, now);
  hum.frequency.linearRampToValueAtTime(85, now + 0.6);
  hum.frequency.linearRampToValueAtTime(60, now + 1.2);

  const humGain = ctx.createGain();
  humGain.gain.setValueAtTime(0.35, now);
  humGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
  humGain.gain.linearRampToValueAtTime(0, now + 1.2);

  hum.connect(humGain);
  humGain.connect(outNode);
  hum.start(now);
  hum.stop(now + 1.2);

  return 1.35;
}

/**
 * Flank warning cue: distinct two-note procedural alert chime (A5 -> E6).
 * Crisp transients with bandpassed harmonic bite designed to pierce cleanly through gunfire bursts.
 */
function synthFlank(ctx, outNode, now) {
  const notes = [
    { t: 0.00, freq: 880.0, dur: 0.10, vol: 0.58 },
    { t: 0.12, freq: 1318.5, dur: 0.22, vol: 0.62 }
  ];

  notes.forEach(note => {
    const t0 = now + note.t;

    // Body tone (triangle for clean fundamental with punchy attack chirp)
    const oscBody = ctx.createOscillator();
    oscBody.type = 'triangle';
    oscBody.frequency.setValueAtTime(note.freq * 1.35, t0);
    oscBody.frequency.exponentialRampToValueAtTime(note.freq, t0 + 0.012);

    // Harmonic bite (bandpass-filtered sawtooth to cut through gunfire bursts)
    const oscBite = ctx.createOscillator();
    oscBite.type = 'sawtooth';
    oscBite.frequency.setValueAtTime(note.freq, t0);

    const bFilter = ctx.createBiquadFilter();
    bFilter.type = 'bandpass';
    bFilter.frequency.setValueAtTime(note.freq * 1.5, t0);
    bFilter.Q.setValueAtTime(2.2, t0);

    const biteGain = ctx.createGain();
    biteGain.gain.setValueAtTime(0.28, t0);

    oscBite.connect(bFilter);
    bFilter.connect(biteGain);

    // Note envelope
    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.001, t0);
    noteGain.gain.linearRampToValueAtTime(note.vol, t0 + 0.004);
    noteGain.gain.exponentialRampToValueAtTime(0.001, t0 + note.dur);
    noteGain.gain.linearRampToValueAtTime(0, t0 + note.dur + 0.01);

    oscBody.connect(noteGain);
    biteGain.connect(noteGain);
    noteGain.connect(outNode);

    oscBody.start(t0);
    oscBody.stop(t0 + note.dur + 0.015);
    oscBite.start(t0);
    oscBite.stop(t0 + note.dur + 0.015);
  });

  return 0.38;
}

/** Tactical hold command: descending radio confirmation */
function synthHold(ctx, outNode, now) {
  const tones = [
    { t: 0.00, freq: 560, dur: 0.08 },
    { t: 0.09, freq: 392, dur: 0.14 }
  ];

  tones.forEach(tone => {
    const t0 = now + tone.t;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(tone.freq, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + tone.dur);
    gain.gain.linearRampToValueAtTime(0, t0 + tone.dur + 0.01);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + tone.dur + 0.02);
  });

  return 0.25;
}

/** Tactical advance command: ascending radio confirmation */
function synthAdvance(ctx, outNode, now) {
  const tones = [
    { t: 0.00, freq: 440, dur: 0.08 },
    { t: 0.09, freq: 659, dur: 0.15 }
  ];

  tones.forEach(tone => {
    const t0 = now + tone.t;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(tone.freq, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + tone.dur);
    gain.gain.linearRampToValueAtTime(0, t0 + tone.dur + 0.01);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + tone.dur + 0.02);
  });

  return 0.27;
}

/** Pickup: bright ascending shimmer arpeggio */
function synthPickup(ctx, outNode, now) {
  const notes = [523.25, 659.25, 783.99, 1046.50];
  notes.forEach((freq, i) => {
    const t0 = now + i * 0.07;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.38, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    gain.gain.linearRampToValueAtTime(0, t0 + 0.20);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + 0.21);
  });

  const noise = playNoise(ctx, now, 0.35);
  if (noise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(4500, now);
    filter.Q.setValueAtTime(2.0, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.2, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    nGain.gain.linearRampToValueAtTime(0, now + 0.35);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(outNode);
  }

  return 0.45;
}

/** Boss charge riser: rising oscillator + accelerating pulsating filter over 2.0s */
function synthCharge(ctx, outNode, now) {
  const duration = 2.0;

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(80, now);
  osc.frequency.exponentialRampToValueAtTime(650, now + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(180, now);
  filter.frequency.exponentialRampToValueAtTime(3200, now + duration);
  filter.Q.setValueAtTime(4.5, now);

  const tremoloOsc = ctx.createOscillator();
  tremoloOsc.type = 'sine';
  tremoloOsc.frequency.setValueAtTime(3, now);
  tremoloOsc.frequency.exponentialRampToValueAtTime(22, now + duration);

  const tremoloGain = ctx.createGain();
  tremoloGain.gain.setValueAtTime(0.35, now);

  const ampGain = ctx.createGain();
  ampGain.gain.setValueAtTime(0.2, now);
  ampGain.gain.linearRampToValueAtTime(0.7, now + duration);

  tremoloOsc.connect(tremoloGain.gain);
  osc.connect(filter);
  filter.connect(ampGain);
  ampGain.connect(outNode);

  osc.start(now);
  tremoloOsc.start(now);
  osc.stop(now + duration);
  tremoloOsc.stop(now + duration);

  return duration + 0.05;
}

/** Explosion / loader discharge: deep sub boom + distorted noise rumble */
function synthBlast(ctx, outNode, now) {
  const duration = 1.2;

  // Sub bass boom
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(130, now);
  sub.frequency.exponentialRampToValueAtTime(28, now + 0.5);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.85, now);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  subGain.gain.linearRampToValueAtTime(0, now + 0.95);

  sub.connect(subGain);
  subGain.connect(outNode);
  sub.start(now);
  sub.stop(now + 0.95);

  // Noise explosion
  const noise = playNoise(ctx, now, duration);
  if (noise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.9);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.8, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    nGain.gain.linearRampToValueAtTime(0, now + duration);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(outNode);
  }

  return duration;
}

/** Win stinger: triumphant brass/synth fanfare */
function synthWin(ctx, outNode, now) {
  const chords = [
    { t: 0.00, notes: [466.16, 587.33, 698.46], dur: 0.28 },
    { t: 0.30, notes: [523.25, 659.25, 783.99], dur: 0.35 },
    { t: 0.68, notes: [349.23, 440.00, 523.25, 698.46, 880.00], dur: 1.8 }
  ];

  chords.forEach(chord => {
    chord.notes.forEach(freq => {
      const t0 = now + chord.t;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.22, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + chord.dur);
      gain.gain.linearRampToValueAtTime(0, t0 + chord.dur + 0.05);

      osc.connect(gain);
      gain.connect(outNode);
      osc.start(t0);
      osc.stop(t0 + chord.dur + 0.06);
    });
  });

  return 2.6;
}

/** Lose stinger: somber descending dissonance */
function synthLose(ctx, outNode, now) {
  const notes = [
    { t: 0.00, freq: 311.13, dur: 0.4 },
    { t: 0.35, freq: 293.66, dur: 0.45 },
    { t: 0.75, freq: 277.18, dur: 0.5 },
    { t: 1.20, freq: 261.63, dur: 1.2 }
  ];

  notes.forEach(n => {
    const t0 = now + n.t;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(n.freq, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, t0);
    filter.frequency.linearRampToValueAtTime(150, t0 + n.dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + n.dur);
    gain.gain.linearRampToValueAtTime(0, t0 + n.dur + 0.05);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + n.dur + 0.06);
  });

  const lowOsc = ctx.createOscillator();
  lowOsc.type = 'triangle';
  lowOsc.frequency.setValueAtTime(65.41, now);

  const lowGain = ctx.createGain();
  lowGain.gain.setValueAtTime(0.5, now);
  lowGain.gain.exponentialRampToValueAtTime(0.001, now + 2.3);
  lowGain.gain.linearRampToValueAtTime(0, now + 2.4);

  lowOsc.connect(lowGain);
  lowGain.connect(outNode);
  lowOsc.start(now);
  lowOsc.stop(now + 2.4);

  return 2.5;
}

/** Footstep: subtle low scuff */
function synthStep(ctx, outNode, now) {
  const noise = playNoise(ctx, now, 0.07);
  if (noise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    gain.gain.linearRampToValueAtTime(0, now + 0.07);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
  }

  const thud = ctx.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(75, now);
  thud.frequency.exponentialRampToValueAtTime(45, now + 0.05);

  const thudGain = ctx.createGain();
  thudGain.gain.setValueAtTime(0.15, now);
  thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  thudGain.gain.linearRampToValueAtTime(0, now + 0.06);

  thud.connect(thudGain);
  thudGain.connect(outNode);
  thud.start(now);
  thud.stop(now + 0.06);

  return 0.08;
}

/** Enemy shot: distinct plasma discharge */
function synthEnemyShot(ctx, outNode, now) {
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(750, now);
  osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1500, now);
  filter.frequency.exponentialRampToValueAtTime(300, now + 0.18);
  filter.Q.setValueAtTime(3.0, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.5, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  gain.gain.linearRampToValueAtTime(0, now + 0.20);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(outNode);
  osc.start(now);
  osc.stop(now + 0.20);

  return 0.20;
}

/** Enemy kill confirmation cue */
function synthKill(ctx, outNode, now) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.setValueAtTime(1320, now + 0.08);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.5, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  gain.gain.linearRampToValueAtTime(0, now + 0.24);

  osc.connect(gain);
  gain.connect(outNode);
  osc.start(now);
  osc.stop(now + 0.24);

  const pop = ctx.createOscillator();
  pop.type = 'sine';
  pop.frequency.setValueAtTime(120, now);
  pop.frequency.exponentialRampToValueAtTime(40, now + 0.08);

  const popGain = ctx.createGain();
  popGain.gain.setValueAtTime(0.4, now);
  popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  popGain.gain.linearRampToValueAtTime(0, now + 0.09);

  pop.connect(popGain);
  popGain.connect(outNode);
  pop.start(now);
  pop.stop(now + 0.09);

  return 0.25;
}

/** Alarm / warning siren */
function synthAlarm(ctx, outNode, now) {
  const beeps = [
    { t: 0.00, freq: 880, dur: 0.12 },
    { t: 0.14, freq: 659, dur: 0.12 },
    { t: 0.28, freq: 880, dur: 0.12 }
  ];

  beeps.forEach(b => {
    const t0 = now + b.t;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(b.freq, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.4, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + b.dur);
    gain.gain.linearRampToValueAtTime(0, t0 + b.dur + 0.01);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + b.dur + 0.02);
  });

  return 0.45;
}

// Sound registry mapping
const SOUNDS = {
  shot: synthShot,
  bolt: synthBolt,
  reload: synthReload,
  hit: synthHit,
  door: synthDoor,
  flank: synthFlank,
  hold: synthHold,
  advance: synthAdvance,
  pickup: synthPickup,
  charge: synthCharge,
  blast: synthBlast,
  win: synthWin,
  lose: synthLose,
  step: synthStep,
  enemyshot: synthEnemyShot,
  kill: synthKill,
  alarm: synthAlarm
};

// --- Ambient War-Drone Music System ---

function playPercussionPulse(ctx, time, intensity) {
  try {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(85, time);
    osc.frequency.exponentialRampToValueAtTime(32, time + 0.15);

    const gain = ctx.createGain();
    const vol = 0.14 + intensity * 0.26;
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
    gain.gain.linearRampToValueAtTime(0, time + 0.28);

    osc.connect(gain);
    gain.connect(musicGain);
    osc.start(time);
    osc.stop(time + 0.28);

    const noise = playNoise(ctx, time, 0.2);
    if (noise) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(180 + intensity * 200, time);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.4, time);
      nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
      nGain.gain.linearRampToValueAtTime(0, time + 0.2);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(musicGain);
    }

    if (intensity > 0.4) {
      const offbeatTime = time + (1.8 - intensity * 1.05) * 0.5;
      const metallic = playNoise(ctx, offbeatTime, 0.08);
      if (metallic) {
        const bpf = ctx.createBiquadFilter();
        bpf.type = 'bandpass';
        bpf.frequency.setValueAtTime(1600, offbeatTime);
        bpf.Q.setValueAtTime(6.0, offbeatTime);

        const mGain = ctx.createGain();
        mGain.gain.setValueAtTime((intensity - 0.4) * 0.25, offbeatTime);
        mGain.gain.exponentialRampToValueAtTime(0.001, offbeatTime + 0.07);
        mGain.gain.linearRampToValueAtTime(0, offbeatTime + 0.08);

        metallic.connect(bpf);
        bpf.connect(mGain);
        mGain.connect(musicGain);
      }
    }
  } catch (_) {}
}

function scheduleMusicPulse() {
  if (!musicPlaying || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    const lookahead = 0.25;
    const period = 1.8 - currentIntensity * 1.05;

    while (nextPulseTime < now + lookahead) {
      if (nextPulseTime >= now - 0.1) {
        playPercussionPulse(audioCtx, nextPulseTime, currentIntensity);
      }
      nextPulseTime += period;
    }
  } catch (_) {}
}

function startMusicNodes(ctx) {
  if (musicNodes || !ctx) return;
  try {
    const now = ctx.currentTime;

    const dGain = ctx.createGain();
    dGain.gain.setValueAtTime(0.001, now);
    dGain.gain.linearRampToValueAtTime(1.0, now + 1.2);
    dGain.connect(musicGain);

    const dFilter = ctx.createBiquadFilter();
    dFilter.type = 'lowpass';
    const targetCutoff = 140 + currentIntensity * 560;
    dFilter.frequency.setValueAtTime(targetCutoff, now);
    dFilter.Q.setValueAtTime(2.0, now);
    dFilter.connect(dGain);

    // Root drone: D1 (36.7Hz) + D2 (73.4Hz)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(73.42, now);
    osc1.detune.setValueAtTime(-5, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(36.71, now);
    osc2.detune.setValueAtTime(4, now);

    // Tension oscillator: F2 (87.3Hz)
    const tensionOsc = ctx.createOscillator();
    tensionOsc.type = 'sawtooth';
    tensionOsc.frequency.setValueAtTime(87.31, now);
    tensionOsc.detune.setValueAtTime(2, now);

    const tensionGain = ctx.createGain();
    tensionGain.gain.setValueAtTime(currentIntensity * 0.25, now);
    tensionOsc.connect(tensionGain);
    tensionGain.connect(dFilter);

    // Slow LFO for breathing filter
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.12, now);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(40, now);
    lfo.connect(lfoGain);
    lfoGain.connect(dFilter.frequency);

    osc1.connect(dFilter);
    osc2.connect(dFilter);

    osc1.start(now);
    osc2.start(now);
    tensionOsc.start(now);
    lfo.start(now);

    musicNodes = {
      dGain,
      dFilter,
      osc1,
      osc2,
      tensionOsc,
      tensionGain,
      lfo,
      lfoGain
    };

    musicPlaying = true;
    nextPulseTime = ctx.currentTime + 0.1;

    if (musicSchedulerTimer) clearInterval(musicSchedulerTimer);
    musicSchedulerTimer = setInterval(scheduleMusicPulse, 100);
  } catch (_) {
    musicNodes = null;
    musicPlaying = false;
  }
}

function stopMusicNodes() {
  if (musicSchedulerTimer) {
    clearInterval(musicSchedulerTimer);
    musicSchedulerTimer = null;
  }
  if (!musicNodes || !audioCtx) {
    musicNodes = null;
    musicPlaying = false;
    return;
  }
  try {
    const now = audioCtx.currentTime;
    musicNodes.dGain.gain.linearRampToValueAtTime(0.0001, now + 0.4);
    const nodesToStop = musicNodes;
    musicNodes = null;
    musicPlaying = false;
    setTimeout(() => {
      try {
        nodesToStop.osc1.stop();
        nodesToStop.osc2.stop();
        nodesToStop.tensionOsc.stop();
        nodesToStop.lfo.stop();
        nodesToStop.dGain.disconnect();
      } catch (_) {}
    }, 450);
  } catch (_) {
    musicNodes = null;
    musicPlaying = false;
  }
}

// --- Public Exports ---

/**
 * Sound effects interface
 */
export const sfx = {
  play(name, options = {}) {
    try {
      if (!name || typeof name !== 'string') return false;
      if (!unlocked) return false;

      const ctx = getAudioContext();
      if (!ctx || ctx.state === 'suspended') return false;

      const key = name.trim().toLowerCase();
      const synthFn = SOUNDS[key];
      if (!synthFn) return false;

      // Crucial tactical / outcome cues are never dropped by voice limiting
      if (activeVoices >= MAX_VOICES && key !== 'flank' && key !== 'win' && key !== 'lose') {
        return false;
      }

      // Rate-limit flank warning cue: plays once per reveal and does NOT retrigger
      // while the warning banner persists (~1.8s - 2.2s). Can be forced via options.force.
      const now = ctx.currentTime;
      if (key === 'flank') {
        if (!options?.force && lastFlankTime !== -999999 && now >= lastFlankTime && (now - lastFlankTime) < FLANK_COOLDOWN) {
          return false;
        }
        lastFlankTime = now;
      }

      let spatial = calculateSpatial(options?.pos);
      // Ensure tactical alert cue cuts through combat noise regardless of door distance
      if (key === 'flank') {
        spatial = { gain: Math.max(0.42, spatial.gain), pan: spatial.pan };
      }
      if (spatial.gain < 0.015) return false;

      activeVoices++;

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(spatial.gain, now);

      let panner = null;
      if (ctx.createStereoPanner && Math.abs(spatial.pan) > 0.02) {
        try {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(spatial.pan, now);
          voiceGain.connect(panner);
          panner.connect(sfxGain);
        } catch (_) {
          voiceGain.connect(sfxGain);
        }
      } else {
        voiceGain.connect(sfxGain);
      }

      let duration = 0.2;
      try {
        duration = synthFn(ctx, voiceGain, now) || 0.2;
      } catch (_) {
        duration = 0.1;
      }

      // Release voice concurrency slot after peak transient (~0.35s max)
      // to rate-limit rapid bursts without starving combat sounds on long tails
      const voiceSlotDelay = Math.max(0.05, Math.min(0.35, duration));
      setTimeout(() => {
        activeVoices = Math.max(0, activeVoices - 1);
      }, voiceSlotDelay * 1000);

      // Clean up and disconnect nodes after sound is fully done
      const cleanupDelay = Math.max(0.08, duration + 0.06);
      setTimeout(() => {
        try {
          voiceGain.disconnect();
          if (panner) panner.disconnect();
        } catch (_) {}
      }, cleanupDelay * 1000);

      return true;
    } catch (_) {
      return false;
    }
  }
};

/** Direct alias for sfx.play */
export const play = (name, options) => sfx.play(name, options);

/**
 * Looping ambient war-drone music system
 */
export const music = {
  start() {
    try {
      musicWanted = true;
      if (unlocked) {
        const ctx = getAudioContext();
        if (ctx && !musicPlaying) {
          startMusicNodes(ctx);
        }
      }
      return true;
    } catch (_) {
      return false;
    }
  },
  stop() {
    try {
      musicWanted = false;
      stopMusicNodes();
      return true;
    } catch (_) {
      return false;
    }
  },
  setIntensity(v) {
    try {
      currentIntensity = Math.max(0, Math.min(1, Number(v) || 0));
      if (musicNodes && audioCtx) {
        const now = audioCtx.currentTime;
        const targetCutoff = 140 + currentIntensity * 560;
        musicNodes.dFilter.frequency.setTargetAtTime(targetCutoff, now, 0.25);
        musicNodes.tensionGain.gain.setTargetAtTime(currentIntensity * 0.25, now, 0.25);
      }
      return true;
    } catch (_) {
      return false;
    }
  },
  isPlaying() {
    return musicPlaying;
  },
  getIntensity() {
    return currentIntensity;
  }
};

/**
 * Unlocks WebAudio context on user gesture.
 * Safe no-op if context is already running or unavailable.
 */
export function unlockAudio() {
  try {
    unlocked = true;
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx && musicWanted && !musicPlaying) {
      startMusicNodes(ctx);
    }
    return true;
  } catch (_) {
    return false;
  }
}

/** Set master volume [0..2] */
export function setMasterVolume(v) {
  try {
    masterVolume = Math.max(0, Math.min(2, Number(v) ?? 1.0));
    if (masterGain && audioCtx) {
      const target = isMuted ? 0 : masterVolume;
      masterGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.04);
    }
  } catch (_) {}
}

/** Toggle mute state */
export function setMuted(b) {
  try {
    isMuted = !!b;
    if (masterGain && audioCtx) {
      const target = isMuted ? 0 : masterVolume;
      masterGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.04);
    }
  } catch (_) {}
}

/**
 * Set listener position and forward orientation for crude stereo panning and distance attenuation.
 * @param {THREE.Vector3|{x:number,y:number,z:number}|number[]} pos
 * @param {THREE.Vector3|{x:number,y:number,z:number}|number[]} forward
 */
export function setListener(pos, forward) {
  try {
    if (pos) {
      if (typeof pos.x === 'number') {
        listener.pos.x = Number.isFinite(pos.x) ? pos.x : 0;
        listener.pos.y = Number.isFinite(pos.y) ? pos.y : 0;
        listener.pos.z = Number.isFinite(pos.z) ? pos.z : 0;
      } else if (Array.isArray(pos)) {
        listener.pos.x = Number.isFinite(pos[0]) ? pos[0] : 0;
        listener.pos.y = Number.isFinite(pos[1]) ? pos[1] : 0;
        listener.pos.z = Number.isFinite(pos[2]) ? pos[2] : 0;
      }
    }
    if (forward) {
      let fx = 0, fz = -1;
      if (typeof forward.x === 'number') {
        fx = Number.isFinite(forward.x) ? forward.x : 0;
        fz = Number.isFinite(forward.z) ? forward.z : -1;
      } else if (Array.isArray(forward)) {
        fx = Number.isFinite(forward[0]) ? forward[0] : 0;
        fz = Number.isFinite(forward[2]) ? forward[2] : (Number.isFinite(forward[1]) ? forward[1] : -1);
      }
      const len = Math.hypot(fx, fz);
      if (len > 0.0001) {
        listener.forward.x = fx / len;
        listener.forward.z = fz / len;
      }
    }
  } catch (_) {}
}

// Auto-attach user gesture listeners in browser environments
if (typeof window !== 'undefined') {
  const onGesture = () => {
    unlockAudio();
    try {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      window.removeEventListener('touchstart', onGesture);
    } catch (_) {}
  };
  try {
    window.addEventListener('pointerdown', onGesture, { passive: true, once: true });
    window.addEventListener('keydown', onGesture, { passive: true, once: true });
    window.addEventListener('touchstart', onGesture, { passive: true, once: true });
  } catch (_) {}
}

export default {
  sfx,
  play,
  music,
  unlockAudio,
  setMasterVolume,
  setMuted,
  setListener
};
