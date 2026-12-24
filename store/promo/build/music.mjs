// Kora promo — original 120 BPM soundtrack + sound effects, synthesized offline.
// Output: store/promo/build/music.wav (32-bit float stereo, 48 kHz, exactly 30 s).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SR = 48000;
const DUR = 30;
const N = SR * DUR;
const BEAT = 0.5;
const BAR = 2.0;
const TAU = Math.PI * 2;

const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, p) => a + (b - a) * p;

const newStem = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const st = {
  drums: newStem(), bass: newStem(), pad: newStem(), keys: newStem(),
  arp: newStem(), fx: newStem(), ui: newStem()
};

/* ---------- wavetables ---------- */
const WT = 2048;
function makeTable(fn) {
  const t = new Float32Array(WT + 1);
  let peak = 0;
  for (let i = 0; i <= WT; i++) { const v = fn((i / WT) * TAU); t[i] = v; peak = Math.max(peak, Math.abs(v)); }
  for (let i = 0; i <= WT; i++) t[i] /= peak || 1;
  return t;
}
const SINE = makeTable((x) => Math.sin(x));
const SAW = makeTable((x) => { let s = 0; for (let h = 1; h <= 12; h++) s += Math.sin(h * x) / h; return s; });
const TRI = makeTable((x) => { let s = 0; for (let k = 0; k < 6; k++) s += (Math.sin((2 * k + 1) * x) * (k % 2 ? -1 : 1)) / ((2 * k + 1) * (2 * k + 1)); return s; });
function tbl(t, ph) {
  const x = (ph - Math.floor(ph)) * WT;
  const i = x | 0;
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}

/* ---------- deterministic noise ---------- */
let seed = 0x9e3779b9;
function noise() {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return ((seed >>> 0) / 2147483648) - 1;
}
function resetSeed(s) { seed = s >>> 0; }

function add(stem, i, l, r) {
  if (i >= 0 && i < N) { stem.L[i] += l; stem.R[i] += r; }
}
function panGains(pan) {
  const p = clamp(pan, -1, 1);
  return [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];
}

/* ====================================================================== */
/*                               INSTRUMENTS                              */
/* ====================================================================== */

function kick(t0, gain = 1, decay = 0.15) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(0.36 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 46 + 115 * Math.exp(-t / 0.03);
    ph += f / SR;
    let s = Math.sin(TAU * ph) * Math.exp(-t / decay) * Math.min(1, t / 0.0015);
    if (t < 0.006) s += noise() * 0.25 * (1 - t / 0.006);
    s = Math.tanh(s * 1.5) * gain * 0.9;
    add(st.drums, i0 + i, s, s);
  }
}

function clap(t0, gain = 1, decay = 0.16, body = 0.35, hp = 0.92) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round((decay * 5 + 0.06) * SR);
  for (let ch = 0; ch < 2; ch++) {
    let prevN = 0, hpY = 0, lpY = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const burst = (t < 0.03 ? (Math.exp(-t / 0.006) + 0.8 * Math.exp(-((t - 0.011) ** 2) / 0.00002) + 0.7 * Math.exp(-((t - 0.022) ** 2) / 0.00002)) : 0);
      const tail = Math.exp(-t / decay) * 0.55;
      const env = Math.min(1, t / 0.001) * (burst + tail);
      const x = noise();
      hpY = hp * (hpY + x - prevN); prevN = x;
      lpY += 0.35 * (hpY - lpY);
      const s = (lpY * env + body * Math.sin(TAU * 185 * t) * Math.exp(-t / 0.055) * Math.min(1, t / 0.002)) * gain * 0.55;
      if (ch === 0) add(st.drums, i0 + i, s, 0); else add(st.drums, i0 + i, 0, s);
    }
  }
}

function hat(t0, gain = 1, decay = 0.035, pan = 0.15) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(decay * 5 * SR);
  const [gl, gr] = panGains(pan);
  let prev = 0, hpY = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const x = noise();
    hpY = 0.965 * (hpY + x - prev); prev = x;
    const s = hpY * Math.exp(-t / decay) * Math.min(1, t / 0.0008) * gain * 0.28;
    add(st.drums, i0 + i, s * gl, s * gr);
  }
}

function shaker(t0, gain = 1, pan = -0.25) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(0.09 * SR);
  const [gl, gr] = panGains(pan);
  let prev = 0, hpY = 0, prev2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const x = noise();
    const h1 = 0.94 * (hpY + x - prev); prev = x; hpY = h1;
    const h2 = 0.86 * (h1 - prev2 + 0.7 * hpY); prev2 = h1;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.022);
    const s = h2 * env * gain * 0.3;
    add(st.drums, i0 + i, s * gl, s * gr);
  }
}

function crash(t0, gain = 1, decay = 0.9, hp = 0.94) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(decay * 5 * SR);
  for (let ch = 0; ch < 2; ch++) {
    let prev = 0, hpY = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const x = noise();
      hpY = hp * (hpY + x - prev); prev = x;
      const env = Math.min(1, t / 0.002) * Math.exp(-t / decay);
      const s = hpY * env * gain * 0.5;
      if (ch === 0) add(st.drums, i0 + i, s, 0); else add(st.drums, i0 + i, 0, s);
    }
  }
}

function impact(t0, gain = 1) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(2.2 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 34 + 44 * Math.exp(-t / 0.12);
    ph += f / SR;
    const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.5);
    const s = Math.sin(TAU * ph) * env * gain * 0.75;
    add(st.fx, i0 + i, s, s);
  }
  crash(t0, gain * 0.35, 0.8, 0.95);
}

function bassNote(t0, midi, dur, gain = 1, bright = 1) {
  const i0 = Math.round(t0 * SR);
  const f = freq(midi);
  const n = Math.round((dur + 0.14) * SR);
  let ph = 0, lp = 0, lp2 = 0;
  const cut = 0.075 + 0.085 * bright;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = Math.min(1, t / 0.006);
    if (t > dur) env *= Math.exp(-(t - dur) / 0.045);
    ph += f / SR;
    const saw = tbl(SAW, ph);
    lp += cut * (saw - lp);
    lp2 += cut * (lp - lp2);
    const sub = Math.sin(TAU * ph);
    const s = (sub * 0.8 + lp2 * 0.6 + 0.14 * Math.sin(2 * TAU * ph) * Math.exp(-t / 0.18)) * env * gain * 0.62;
    const sat = Math.tanh(s * 1.35) * 0.9;
    add(st.bass, i0 + i, sat, sat);
  }
}

function padChord(t0, dur, midis, gain = 1, bright = 1, attack = 0.34, release = 0.6) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round((dur + release) * SR);
  const cut = 0.055 + 0.055 * bright;
  const dets = [-7, 0, 7];
  midis.forEach((m, idx) => {
    const f0 = freq(m);
    dets.forEach((cents, v) => {
      const f = f0 * Math.pow(2, cents / 1200);
      const pan = (v === 0 ? -0.42 : v === 1 ? 0.42 : 0) * (idx % 2 === 0 ? 1 : -1) + (idx - 2) * 0.05;
      const [gl, gr] = panGains(pan);
      let ph = ((idx * 0.173 + v * 0.29) % 1 + 1) % 1;
      let lp = 0, lp2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const a = t < attack ? 0.5 - 0.5 * Math.cos(Math.PI * t / attack) : 1;
        const r = t < dur ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, (t - dur) / release));
        const env = a * r;
        ph += f / SR; if (ph >= 1) ph -= 1;
        const raw = tbl(SAW, ph);
        lp += cut * (raw - lp); lp2 += cut * (lp - lp2);
        const s = (lp2 * 0.75 + Math.sin(TAU * ph) * 0.35) * env * gain * 0.24;
        add(st.pad, i0 + i, s * gl, s * gr);
      }
    });
  });
}

function keysNote(t0, midi, dur, gain = 1, pan = 0) {
  const i0 = Math.round(t0 * SR);
  const f = freq(midi);
  const release = 0.14;
  const n = Math.round((dur + 0.45) * SR);
  const [gl, gr] = panGains(pan);
  let cph = 0, mph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = Math.min(1, t / 0.004) * Math.exp(-t / 0.85);
    if (t > dur) env *= Math.exp(-(t - dur) / release);
    cph += f / SR; mph += 2 * f / SR; if (cph >= 1) cph -= 1; if (mph >= 1) mph -= 1;
    const idx = 1.35 * Math.exp(-t / 0.14) + 0.16;
    let s = Math.sin(TAU * cph + idx * Math.sin(TAU * mph));
    s += 0.22 * Math.sin(2 * TAU * cph) * Math.exp(-t / 0.22);
    s *= env * (1 + 0.06 * Math.sin(TAU * 4.7 * t)) * gain * 0.3;
    add(st.keys, i0 + i, s * gl, s * gr);
  }
}

function keysChord(t0, midis, dur, gain = 1, strum = 0, vel = 0) {
  midis.forEach((m, idx) => {
    const jitter = 1 + vel * (((idx * 37) % 11) / 11 - 0.5);
    keysNote(t0 + strum * idx, m, dur, gain * (idx === 0 ? 1 : 0.84) * jitter, (idx - (midis.length - 1) / 2) * 0.2);
  });
}

function pluck(t0, midi, gain = 1, pan = 0, decay = 0.17) {
  const i0 = Math.round(t0 * SR);
  const f = freq(midi);
  const n = Math.round((decay * 5 + 0.05) * SR);
  const [gl, gr] = panGains(pan);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.002) * Math.exp(-t / decay);
    ph += f / SR; if (ph >= 1) ph -= 1;
    let s = Math.sin(TAU * ph) * 0.62 + tbl(TRI, ph) * 0.42;
    s += 0.2 * Math.sin(2 * TAU * ph) * Math.exp(-t / (decay * 0.45));
    s *= env * gain * 0.3;
    add(st.arp, i0 + i, s * gl, s * gr);
  }
}

function bell(t0, midi, gain = 1, pan = 0, decay = 0.65, dest = st.ui) {
  const i0 = Math.round(t0 * SR);
  const f = freq(midi);
  const n = Math.round(decay * 5 * SR);
  const [gl, gr] = panGains(pan);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const idx = 2.1 * Math.exp(-t / 0.13) + 0.1;
    let s = Math.sin(TAU * f * t + idx * Math.sin(TAU * f * 2 * t));
    s += 0.25 * Math.sin(TAU * f * 3 * t) * Math.exp(-t / 0.1);
    s *= Math.min(1, t / 0.002) * Math.exp(-t / decay) * gain * 0.22;
    add(dest, i0 + i, s * gl, s * gr);
  }
}

function uiPop(t0, gain = 1, f0 = 520, f1 = 980, pan = 0) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(0.09 * SR);
  const [gl, gr] = panGains(pan);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f0 + (f1 - f0) * (1 - Math.exp(-t / 0.018));
    ph += f / SR;
    const s = Math.sin(TAU * ph) * Math.exp(-t / 0.028) * Math.min(1, t / 0.002) * gain * 0.26;
    add(st.ui, i0 + i, s * gl, s * gr);
  }
}

function uiTick(t0, gain = 1, pitch = 1750, pan = 0, decay = 0.012) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(0.035 * SR);
  const [gl, gr] = panGains(pan);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const s = (Math.sin(TAU * pitch * t) * 0.6 + noise() * 0.4) * Math.exp(-t / decay) * Math.min(1, t / 0.0006) * gain * 0.16;
    add(st.ui, i0 + i, s * gl, s * gr);
  }
}

function riser(t0, dur, gain = 1, panDir = 0) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  const noiseL = new Float32Array(n), noiseR = new Float32Array(n);
  let prevL = 0, hpL = 0, prevR = 0, hpR = 0, lpL = 0, lpR = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const p = t / dur;
    const env = Math.pow(p, 2.4) * (0.35 + 0.65 * Math.min(1, p * 1.2));
    const xl = noise(), xr = noise();
    hpL = 0.93 * (hpL + xl - prevL); prevL = xl;
    hpR = 0.93 * (hpR + xr - prevR); prevR = xr;
    const cut = 0.05 + 0.5 * p * p;
    lpL += cut * (hpL - lpL); lpR += cut * (hpR - lpR);
    const rise = Math.sin(TAU * (freq(50) + p * p * 220) * t) * 0.16 * env;
    const sweep = Math.sin(TAU * t * (180 + 900 * p * p)) * 0.09 * env;
    const l = (lpL * 0.9 + sweep + rise) * env * gain * 0.3;
    const r = (lpR * 0.9 + sweep + rise) * env * gain * 0.3;
    noiseL[i] = l; noiseR[i] = r;
  }
  const [gl, gr] = panGains(panDir * 0.3);
  for (let i = 0; i < n; i++) {
    add(st.fx, i0 + i, noiseL[i] * gl, noiseR[i] * gr);
  }
}

/* cleaner stereo whoosh (overrides earlier helper usage) */
function airWhoosh(tBoundary, gain = 1, dir = 1, pre = 0.3, tail = 0.3) {
  const t0 = tBoundary - pre;
  const i0 = Math.round(t0 * SR);
  const n = Math.round((pre + tail) * SR);
  for (let ch = 0; ch < 2; ch++) {
    let prev = 0, hpY = 0, lpY = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = t < pre ? Math.pow(t / pre, 2.4) : Math.exp(-(t - pre) / (tail * 0.4));
      const x = noise();
      hpY = 0.84 * (hpY + x - prev); prev = x;
      lpY += 0.16 * (hpY - lpY);
      const p = clamp(t / (pre + tail));
      const pan = clamp(mix(-0.55 * dir, 0.55 * dir, p), -1, 1) * (ch === 0 ? 1 : -1) * 0.55;
      const [gl, gr] = panGains(pan);
      const s = lpY * env * gain * 0.34;
      add(st.fx, i0 + i, s * gl, s * gr);
    }
  }
}

/* ====================================================================== */
/*                              COMPOSITION                               */
/* ====================================================================== */

const CH = {
  D: {
    bass: 38, pad: [50, 57, 62, 66, 69], keys: [62, 66, 69, 73],
    arp: [74, 78, 81, 85, 86, 85, 81, 78]
  },
  Bm: {
    bass: 35, pad: [47, 54, 59, 62, 66], keys: [59, 62, 66, 69],
    arp: [71, 74, 78, 81, 83, 81, 78, 74]
  },
  G: {
    bass: 43, pad: [43, 50, 55, 59, 62, 66], keys: [59, 62, 66, 67],
    arp: [71, 74, 78, 79, 83, 79, 78, 74]
  },
  A: {
    bass: 33, pad: [45, 52, 57, 61, 64, 71], keys: [57, 61, 64, 71],
    arp: [69, 73, 76, 83, 81, 76, 73, 69]
  }
};
const PROG = ['D', 'Bm', 'G', 'A', 'D', 'Bm', 'G', 'A', 'D', 'Bm', 'G', 'A', 'A', 'D', 'D'];

resetSeed(0xC0FFEE);

for (let bar = 0; bar < 15; bar++) {
  const t0 = bar * BAR;
  const ch = CH[PROG[bar]];
  const intro = bar < 2;
  const finale = bar >= 13;
  const lastBar = bar === 14;
  const build = bar === 12;
  const light = bar === 11;
  const sectionEnergy = intro ? 0.72 : lastBar ? 0.7 : 1;

  /* ---------- pad ---------- */
  const padGain = intro ? 1.22 : lastBar ? 1.35 : 0.95;
  if (!lastBar) {
    padChord(t0, BAR - 0.04, ch.pad, padGain * 0.9, intro ? 0.75 : 1.0, 0.36, 0.62);
  } else {
    // final Dmaj9 swell, 2 bars long
    padChord(t0, 1.75, [38, 50, 57, 61, 64, 66, 69, 73], 1.5, 0.8, 0.35, 1.1);
  }

  /* ---------- keys ---------- */
  if (bar === 0) {
    keysChord(t0 + 0.02, ch.keys, 1.6, 0.8, 0.035, 0.3);
    keysChord(t0 + 1.0, ch.keys.slice(1), 0.7, 0.45, 0.03, 0.2);
  } else if (bar === 1) {
    keysChord(t0, ch.keys, 1.1, 0.85, 0.028, 0.25);
    keysChord(t0 + 1.0, ch.keys, 0.4, 0.5, 0.02, 0.2);
  } else if (lastBar) {
    keysChord(t0 + 0.02, [62, 66, 69, 73, 76], 1.55, 1.05, 0.055, 0.2);
  } else if (bar === 12) {
    keysChord(t0, ch.keys, 0.9, 0.85, 0.02, 0.2);
    keysChord(t0 + 1.0, ch.keys, 0.45, 0.62, 0.018, 0.25);
    keysChord(t0 + 1.5, ch.keys, 0.45, 0.56, 0.018, 0.25);
  } else if (light) {
    keysChord(t0, ch.keys, 1.25, 0.86, 0.028, 0.25);
    keysChord(t0 + 1.25, ch.keys.filter((_, i) => i !== 1), 0.6, 0.56, 0.02, 0.2);
  } else {
    keysChord(t0, ch.keys, 1.15, 0.82, 0.03, 0.28);
    keysChord(t0 + 0.75, ch.keys.filter((_, i) => i !== 1), 0.32, 0.42, 0.016, 0.2);
    keysChord(t0 + 1.25, ch.keys, 0.38, 0.58, 0.02, 0.25);
    keysChord(t0 + 1.75, ch.keys.filter((_, i) => i !== 0), 0.3, 0.36, 0.016, 0.2);
  }

  /* ---------- bass ---------- */
  if (bar === 0) {
    bassNote(t0 + 0.02, ch.bass, 1.5, 0.52, 0.45);
    bassNote(t0 + 1.75, ch.bass, 0.22, 0.4, 0.45);
  } else if (lastBar) {
    bassNote(t0 + 0.02, 38, 1.5, 0.8, 0.6);
  } else if (bar === 1) {
    for (let b = 0; b < 4; b++) bassNote(t0 + b * BEAT, ch.bass, 0.28, 0.5 + (b === 0 ? 0.14 : 0), 0.6);
  } else if (bar === 12) {
    const pat = [[0, 0, 0.42, 0.95], [0.5, 0, 0.22, 0.65], [1, 12, 0.3, 0.78], [1.75, 0, 0.22, 0.62], [2, 0, 0.42, 0.9], [2.5, 7, 0.22, 0.7], [3, 0, 0.3, 0.76], [3.5, 12, 0.18, 0.6]];
    pat.forEach(([b, off, len, g]) => bassNote(t0 + b * BEAT, ch.bass + off, len, g, 0.82 + 0.18 * clamp((b - 2) / 2)));
    // add a rising octave accent under the roll
    bassNote(t0 + 3.25 * BEAT, ch.bass + 12, 0.2, 0.62, 1.0);
  } else if (light) {
    const pat = [[0, 0, 0.46, 0.9], [0.5, 0, 0.24, 0.6], [1, 12, 0.3, 0.66], [1.75, 0, 0.24, 0.58], [2, 0, 0.46, 0.86], [2.5, 7, 0.24, 0.62], [3.25, 0, 0.26, 0.62]];
    pat.forEach(([b, off, len, g]) => bassNote(t0 + b * BEAT, ch.bass + off, len, g, 0.7));
  } else {
    const pat = [[0, 0, 0.44, 0.98], [0.5, 0, 0.22, 0.64], [1, 12, 0.3, 0.8], [1.75, 0, 0.22, 0.64], [2, 0, 0.42, 0.94], [2.5, 7, 0.22, 0.72], [3, 0, 0.3, 0.8], [3.5, 12, 0.22, 0.68]];
    pat.forEach(([b, off, len, g]) => bassNote(t0 + b * BEAT, ch.bass + off, len, g, 0.88 + 0.12 * (finale ? 1 : 0)));
  }

  /* ---------- drums ---------- */
  if (bar === 1) {
    kick(t0, 0.42, 0.13); kick(t0 + 2 * BEAT, 0.42, 0.13);
    clap(t0 + 3 * BEAT, 0.45, 0.12, 0.2, 0.9);
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 2) hat(t0 + s * 0.125, 0.34, 0.075, 0.2);
      else if (s % 2 === 0) hat(t0 + s * 0.125, 0.22, 0.025, -0.2);
    }
  } else if (bar === 0) {
    // just soft shakers starting at beat 2
    for (let s = 8; s < 16; s++) shaker(t0 + s * 0.125, 0.35 + 0.15 * (s - 8) / 8, 0.3);
  } else if (lastBar) {
    kick(t0, 0.8, 0.24);
    clap(t0, 0.3, 0.22, 0.18, 0.9);
    hat(t0 + 0.25, 0.3, 0.09, 0.2);
    // gentle tail of shakers fading
    for (let s = 0; s < 8; s++) shaker(t0 + 0.5 + s * 0.125, 0.42 * (1 - s / 10), s % 2 ? -0.3 : 0.3);
  } else {
    // four-on-the-floor (rest in second half of build? keep full for drive)
    for (let b = 0; b < 4; b++) {
      const g = build ? 0.6 + 0.08 * b : (light ? 0.62 : finale ? 0.76 : 0.68);
      kick(t0 + b * BEAT, g, 0.15);
    }
    // backbeat
    clap(t0 + 1 * BEAT, build ? 0.62 : finale ? 0.82 : 0.74, 0.16, 0.35, 0.92);
    clap(t0 + 3 * BEAT, build ? 0.7 : finale ? 0.86 : 0.78, 0.16, 0.35, 0.92);
    if (light || build) clap(t0 + 2.5 * BEAT, 0.38, 0.09, 0.15, 0.95);
    // hats / shakers
    for (let s = 0; s < 16; s++) {
      const ts = t0 + s * 0.125;
      const step = s % 4;
      if (step === 2) hat(ts, finale ? 0.95 : light ? 0.7 : 0.82, 0.09, 0.22);
      else hat(ts, (step === 0 ? 0.5 : 0.34) * (0.9 + 0.2 * ((s * 7) % 5) / 5), 0.026, s % 2 ? -0.24 : 0.16);
      shaker(ts, 0.62 + 0.18 * Math.sin(s * 0.8), s % 2 ? 0.34 : -0.34);
    }
    // extra open-hat lift on finale
    if (finale) for (let s = 2; s < 16; s += 4) hat(t0 + s * 0.125 + 0.0625, 0.42, 0.06, -0.25);
  }

  /* ---------- arp ---------- */
  if (bar === 0) {
    const pat8 = [0, 2, 4, 2, 5, 4, 2, 0];
    pat8.forEach((idx, k) => pluck(t0 + k * 0.25, ch.arp[idx], k % 2 === 0 ? 0.62 : 0.42, k % 2 ? 0.3 : -0.3, 0.22));
  } else if (bar === 1) {
    const pat8 = [0, 2, 4, 6, 5, 4, 2, 4];
    pat8.forEach((idx, k) => pluck(t0 + k * 0.25, ch.arp[idx], k % 2 === 0 ? 0.7 : 0.5, k % 2 ? 0.32 : -0.32, 0.19));
  } else if (lastBar) {
    const spark = [74, 78, 81, 86, 90, 93, 98];
    spark.forEach((m, k) => pluck(t0 + 0.02 + k * 0.062, m, 0.62 - k * 0.05, k % 2 ? 0.36 : -0.36, 0.35));
  } else {
    const pat16 = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 4, 6, 3, 5];
    const pat8 = [0, 2, 4, 6, 5, 4, 2, 4];
    if (light) {
      pat8.forEach((idx, k) => pluck(t0 + k * 0.25, ch.arp[idx], k % 2 === 0 ? 0.78 : 0.52, k % 2 ? 0.34 : -0.34, 0.2));
    } else {
      pat16.forEach((idx, k) => {
        const acc = (k % 4 === 0 ? 1 : k % 2 === 0 ? 0.72 : 0.55);
        let m = ch.arp[idx];
        if (build && k >= 8) m += 12;
        if (finale && k % 4 !== 0) m += 12 * (k % 3 === 0 ? 1 : 0);
        pluck(t0 + k * 0.125, m, acc * (build ? 0.68 + 0.3 * (k / 15) : 0.86), k % 2 ? 0.34 : -0.34, build ? 0.13 : 0.165);
      });
    }
  }
}

/* ---------- arp delay (dotted eighth + echoes) ---------- */
function addDelay(stem, time, gain, cross = true) {
  const d = Math.round(time * SR);
  const srcL = stem.L.slice(), srcR = stem.R.slice();
  for (let i = d; i < N; i++) {
    stem.L[i] += (cross ? srcR[i - d] : srcL[i - d]) * gain;
    stem.R[i] += (cross ? srcL[i - d] : srcR[i - d]) * gain;
  }
}
addDelay(st.arp, 0.375, 0.3, true);
addDelay(st.arp, 0.75, 0.16, true);
addDelay(st.arp, 1.125, 0.08, true);

/* ====================================================================== */
/*                            TRANSITIONS & SFX                           */
/* ====================================================================== */

// --- scene transitions ---
riser(3.02, 0.98, 0.72, -0.25);
airWhoosh(4.0, 0.95, 1, 0.24, 0.34);
crash(4.0, 0.5, 0.8, 0.95);
impact(4.0, 0.45);

riser(9.25, 0.73, 0.32, 0.2);
airWhoosh(10.0, 0.8, -1, 0.26, 0.3);
crash(10.0, 0.3, 0.55, 0.95);

airWhoosh(14.0, 0.85, 1, 0.26, 0.3);
crash(14.0, 0.32, 0.55, 0.95);

riser(17.15, 0.85, 0.5, 0.25);
airWhoosh(18.0, 1.0, -1, 0.26, 0.38);
crash(18.0, 0.5, 0.8, 0.95);
impact(18.0, 0.4);

airWhoosh(22.0, 0.9, 1, 0.26, 0.32);
crash(22.0, 0.36, 0.6, 0.95);

riser(24.8, 1.2, 0.82, -0.3);
airWhoosh(26.0, 1.1, -1, 0.3, 0.45);
crash(26.0, 0.68, 1.0, 0.95);
impact(26.0, 0.72);

// s7 final hit at 28.0
riser(27.2, 0.8, 0.32, 0.2);
crash(28.0, 0.52, 1.1, 0.95);
impact(28.0, 0.55);

// --- S1 typing ticks + send chime ---
// A character appears every 0.062 s from 0.46 s (see promo.js updateS1), so the first tick lands at 0.522 s.
for (let n = 0; n < 18; n++) uiTick(0.522 + 0.062 * n, 0.72 + (n % 3) * 0.08, 1650 + (n % 4) * 110, -0.1 + (n % 5) * 0.05, 0.011);
uiPop(3.58, 1.1, 420, 880, 0.25);
bell(3.62, 86, 0.55, 0.2, 0.35); bell(3.69, 93, 0.48, -0.2, 0.35); bell(3.76, 98, 0.42, 0.25, 0.4);

// --- S2 build shimmer + task entry ---
bell(5.66, 86, 0.35, -0.35, 0.45); bell(5.8, 90, 0.32, 0.3, 0.45); bell(5.96, 93, 0.34, -0.2, 0.5); bell(6.12, 98, 0.36, 0.25, 0.55);
uiPop(6.02, 0.6, 620, 1180, 0.3);
for (let n = 0; n < 10; n++) uiTick(7.2 + 0.056 * n, 0.62, 1720 + (n % 3) * 90, 0.15, 0.01);
uiPop(8.06, 1.0, 380, 860, 0.2);
bell(8.14, 86, 0.62, 0.1, 0.45); bell(8.23, 90, 0.52, -0.15, 0.45);

// --- S3 theme change sweep + pop ---
airWhoosh(12.12, 0.55, 1, 0.42, 0.24);
bell(12.18, 86, 0.55, -0.25, 0.45); bell(12.27, 93, 0.5, 0.25, 0.45); bell(12.36, 98, 0.42, -0.1, 0.5);
uiPop(12.48, 0.95, 430, 920, 0);

// --- S4 starter cards, taps, quiz success ---
[0.4, 0.51, 0.62, 0.73].forEach((t, i) => uiPop(t, 0.62, 380 + i * 70, 760 + i * 90, i % 2 ? 0.3 : -0.3));
uiTick(16.08, 1.15, 1250, 0.05, 0.016); uiPop(16.08, 0.85, 320, 680, 0.05);
airWhoosh(16.52, 0.42, 1, 0.28, 0.26);
uiTick(17.04, 1.1, 1350, 0.15, 0.016); uiPop(17.04, 0.8, 360, 760, 0.1);
bell(17.12, 79, 0.55, 0.2, 0.4); bell(17.2, 86, 0.58, -0.15, 0.42); bell(17.28, 91, 0.55, 0.25, 0.46); bell(17.36, 98, 0.4, 0, 0.5);

// --- S5 share, cards, copy ---
uiTick(19.0, 1.0, 1300, 0.3, 0.015); uiPop(19.0, 0.82, 360, 780, 0.3);
uiPop(19.12, 0.72, 430, 940, 0.4);
airWhoosh(19.7, 0.36, -1, 0.26, 0.24);
uiTick(20.24, 1.1, 1280, 0.4, 0.016); uiPop(20.24, 0.85, 350, 760, 0.4);
bell(20.32, 86, 0.52, 0.35, 0.4); bell(20.4, 90, 0.52, 0.1, 0.4); bell(20.48, 93, 0.5, -0.2, 0.45); bell(20.58, 98, 0.36, 0.2, 0.5);

// --- S6 source cards, busy blip, failover ping, trust cards ---
[0.34, 0.45, 0.56, 0.67].forEach((t, i) => uiPop(t, 0.58, 360 + i * 60, 720 + i * 80, i % 2 ? 0.32 : -0.32));
// busy blip (descending, gentle)
uiPop(23.48, 0.9, 720, 520, 0.2);
uiPop(23.58, 0.7, 520, 390, 0.2);
// travel whoosh + success
airWhoosh(24.1, 0.36, 1, 0.3, 0.22);
uiPop(24.14, 0.85, 500, 1020, 0.35);
bell(24.2, 81, 0.5, 0.35, 0.38); bell(24.3, 88, 0.55, 0.1, 0.42); bell(24.4, 93, 0.45, -0.15, 0.46);
[24.36, 24.48, 24.6].forEach((t, i) => uiPop(t, 0.62, 400 + i * 50, 800 + i * 80, i % 2 ? 0.25 : -0.25));

// --- S7 confetti burst + CTA pop + sparkle ---
[26.3, 26.42, 26.54, 26.66].forEach((t, i) => uiPop(t, 0.5, 520 + i * 80, 980 + i * 100, i % 2 ? 0.3 : -0.3));
bell(26.4, 86, 0.58, -0.25, 0.55); bell(26.5, 90, 0.55, 0.2, 0.55); bell(26.6, 93, 0.52, -0.1, 0.55); bell(26.72, 98, 0.5, 0.2, 0.6);
uiPop(27.52, 1.0, 420, 940, 0);
bell(27.6, 86, 0.42, -0.2, 0.45); bell(27.7, 93, 0.4, 0.2, 0.5); bell(27.82, 98, 0.36, 0, 0.55);
bell(28.06, 86, 0.45, -0.25, 0.8); bell(28.14, 90, 0.42, 0.25, 0.8); bell(28.22, 93, 0.4, -0.1, 0.8); bell(28.3, 98, 0.36, 0.15, 0.85);
[28.36, 28.5, 28.64, 28.78, 28.92].forEach((t, i) => bell(t, [86, 90, 93, 98, 102][i], 0.3 - i * 0.03, i % 2 ? 0.4 : -0.4, 0.5));

/* ====================================================================== */
/*                                  MIX                                   */
/* ====================================================================== */
const GAINS = { drums: 0.64, bass: 0.24, pad: 0.115, keys: 1.0, arp: 1.22, fx: 0.86, ui: 0.95 };

function stats(stem, name) {
  let peak = 0, sum = 0;
  for (let i = 0; i < N; i++) {
    const a = Math.abs(stem.L[i]), b = Math.abs(stem.R[i]);
    if (a > peak) peak = a; if (b > peak) peak = b;
    sum += stem.L[i] * stem.L[i] + stem.R[i] * stem.R[i];
  }
  const rms = Math.sqrt(sum / (2 * N));
  console.log(name.padEnd(6), 'peak', peak.toFixed(3), 'rms', rms.toFixed(4), 'rmsdB', (20 * Math.log10(rms + 1e-12)).toFixed(1));
}
for (const [name, stem] of Object.entries(st)) stats(stem, name);

const M = { L: new Float32Array(N), R: new Float32Array(N) };
for (const [name, stem] of Object.entries(st)) {
  const g = GAINS[name];
  for (let i = 0; i < N; i++) { M.L[i] += stem.L[i] * g; M.R[i] += stem.R[i] * g; }
}

// gentle soft-knee limiter only on the very top of transients
let prePeak = 0;
for (let i = 0; i < N; i++) { prePeak = Math.max(prePeak, Math.abs(M.L[i]), Math.abs(M.R[i])); }
console.log('pre-master peak', prePeak.toFixed(3));
const knee = 0.82;
for (let i = 0; i < N; i++) {
  for (const ch of ['L', 'R']) {
    const x = M[ch][i];
    const a = Math.abs(x);
    M[ch][i] = a <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)));
  }
}

// global fades: 60 ms in, 1.1 s out
const fadeIn = Math.round(0.06 * SR);
const fadeOutStart = Math.round(28.9 * SR);
for (let i = 0; i < N; i++) {
  let g = 1;
  if (i < fadeIn) g = i / fadeIn;
  if (i > fadeOutStart) g *= Math.max(0, 1 - (i - fadeOutStart) / (N - fadeOutStart)) ** 1.4;
  M.L[i] *= g; M.R[i] *= g;
}

// normalize to peak 0.9
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(M.L[i]), Math.abs(M.R[i]));
const norm = 0.9 / peak;
let sq = 0;
for (let i = 0; i < N; i++) {
  M.L[i] *= norm; M.R[i] *= norm;
  sq += M.L[i] * M.L[i] + M.R[i] * M.R[i];
}
console.log('music peak', (0.9).toFixed(2), 'rms', Math.sqrt(sq / (2 * N)).toFixed(4), 'gain', norm.toFixed(3));
for (let b = 0; b < 15; b++) {
  let s2 = 0;
  for (let i = b * 2 * SR; i < (b + 1) * 2 * SR; i++) s2 += M.L[i] * M.L[i] + M.R[i] * M.R[i];
  console.log('bar', String(b).padStart(2), 'rms', (20 * Math.log10(Math.sqrt(s2 / (4 * SR)) + 1e-12)).toFixed(1), 'dB');
}

/* ---------- write 32-bit float WAV ---------- */
function writeWavFloat(file, L, R) {
  const dataBytes = N * 2 * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataBytes, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 8, 28); buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataBytes, 40);
  let o = 44;
  for (let i = 0; i < N; i++) { buf.writeFloatLE(L[i], o); o += 4; buf.writeFloatLE(R[i], o); o += 4; }
  fs.writeFileSync(file, buf);
}
const out = path.join(__dirname, 'music.wav');
writeWavFloat(out, M.L, M.R);
console.log('wrote', out, fs.statSync(out).size, 'bytes');
