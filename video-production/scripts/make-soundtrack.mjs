// FROVO commercial — original procedural soundtrack.
// Every sound here is synthesized from scratch (oscillators + noise), so the
// track is 100% original and free of any third-party licensing.
//
// 120 BPM -> 1 beat = 0.5 s = 15 frames @ 30 fps. All cues below are in seconds
// and mirror src/timeline.ts so picture and sound stay locked.
//
// Output: public/soundtrack.wav (48 kHz, 16-bit, stereo, exactly 15.000 s)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SR = 48000;
const DUR = 15;
const N = SR * DUR;
const BEAT = 0.5;

// ---------- buses ----------
const L = new Float32Array(N);
const R = new Float32Array(N);
const revL = new Float32Array(N); // reverb send
const revR = new Float32Array(N);
const duck = new Float32Array(N).fill(1); // sidechain envelope written by kicks

// ---------- utils ----------
let seed = 1337;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const noise = () => rnd() * 2 - 1;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const idx = (t) => Math.round(t * SR);

function put(i, l, r, send = 0) {
  if (i < 0 || i >= N) return;
  L[i] += l; R[i] += r;
  if (send) { revL[i] += l * send; revR[i] += r * send; }
}
function panGains(p) { // p in [-1,1], equal power
  const a = (p + 1) * Math.PI / 4;
  return [Math.cos(a), Math.sin(a)];
}

// Chamberlin state-variable filter
function svf() {
  let low = 0, band = 0;
  return (x, fc, q = 0.7) => {
    const f = 2 * Math.sin(Math.PI * clamp(fc, 20, SR / 6) / SR);
    const d = 1 / q;
    low += f * band;
    const high = x - low - d * band;
    band += f * high;
    return { low, band, high };
  };
}

// ---------- instruments ----------
function kick(t, gain = 1, long = false) {
  const s = idx(t), len = idx(long ? 0.9 : 0.42);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const f = 42 + 130 * Math.exp(-tt * 32);
    ph += 2 * Math.PI * f / SR;
    const env = Math.exp(-tt * (long ? 3.2 : 7.5));
    const click = n < 120 ? noise() * 0.35 * (1 - n / 120) : 0;
    const v = (Math.tanh(Math.sin(ph) * 1.6) * env + click) * gain * 0.85;
    put(s + n, v, v);
  }
  // sidechain duck for bass/pad
  const dl = idx(0.28);
  for (let n = 0; n < dl; n++) {
    const i = s + n; if (i >= N) break;
    duck[i] = Math.min(duck[i], 0.25 + 0.75 * Math.pow(n / dl, 1.5));
  }
}

function hat(t, gain = 0.18, open = false, pan = 0.25) {
  const s = idx(t), len = idx(open ? 0.16 : 0.045);
  const f = svf();
  const [gl, gr] = panGains(pan);
  for (let n = 0; n < len; n++) {
    const env = Math.exp(-(n / SR) * (open ? 22 : 90));
    const v = f(noise(), 9000, 0.9).high * env * gain;
    put(s + n, v * gl, v * gr, 0.08);
  }
}

function clap(t, gain = 0.42) {
  const s = idx(t), len = idx(0.32);
  const f = svf();
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    let env = Math.exp(-tt * 16);
    // three fast pre-bursts give the "clap" smear
    if (tt < 0.03) env *= 0.6 + 0.4 * Math.abs(Math.sin(tt * Math.PI / 0.01));
    const v = f(noise(), 1500, 1.4).band * env * gain;
    put(s + n, v * 0.95, v, 0.35);
  }
}

function snareHit(t, gain = 0.5) { // tighter accent for feature cuts
  const s = idx(t), len = idx(0.25);
  const f = svf();
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    ph += 2 * Math.PI * (190 - 40 * tt) / SR;
    const body = Math.sin(ph) * Math.exp(-tt * 30) * 0.6;
    const nz = f(noise(), 3200, 0.8).band * Math.exp(-tt * 20);
    const v = (body + nz) * gain;
    put(s + n, v, v, 0.3);
  }
}

// Bass: detuned saw + sub, lowpassed, ducked by kick
function bassNote(t, dur, midi, gain = 0.32, cutoff = 420) {
  const s = idx(t), len = idx(dur);
  const fq = mtof(midi);
  const f = svf();
  let p1 = 0, p2 = 0, ps = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    p1 = (p1 + fq / SR) % 1; p2 = (p2 + fq * 1.006 / SR) % 1;
    ps += 2 * Math.PI * fq / 2 / SR;
    const saw = (p1 * 2 - 1) + (p2 * 2 - 1);
    const envF = cutoff + 900 * Math.exp(-tt * 9);
    const lp = f(saw * 0.5, envF, 0.9).low;
    const amp = Math.min(1, tt / 0.004) * Math.min(1, (dur - tt) / 0.02);
    const v = (lp * 0.8 + Math.sin(ps) * 0.55) * amp * gain;
    const i = s + n;
    if (i < N) put(i, v * duck[i], v * duck[i]);
  }
}

// Pad: 4 detuned saws per voice, slow filter, wide stereo
function pad(t, dur, notes, gain = 0.06, cutoff = 1400, attack = 0.25, release = 0.6, send = 0.5) {
  const s = idx(t), len = idx(dur + release);
  for (const m of notes) {
    const fq = mtof(m);
    const fl = svf(), fr = svf();
    const ph = [rnd(), rnd(), rnd(), rnd()];
    const det = [-0.011, -0.004, 0.005, 0.012];
    for (let n = 0; n < len; n++) {
      const tt = n / SR;
      let l = 0, r = 0;
      for (let k = 0; k < 4; k++) {
        ph[k] = (ph[k] + fq * (1 + det[k]) / SR) % 1;
        const v = ph[k] * 2 - 1;
        if (k % 2) r += v; else l += v;
      }
      const a = Math.min(1, tt / attack) * (tt > dur ? Math.exp(-(tt - dur) / (release / 4)) : 1);
      const cf = cutoff * (0.75 + 0.25 * Math.sin(tt * 1.3));
      const i = s + n;
      const d = i < N ? 0.55 + 0.45 * duck[i] : 1;
      put(i, fl(l, cf, 0.8).low * a * gain * d, fr(r, cf, 0.8).low * a * gain * d, send);
    }
  }
}

// Bell / pluck for shimmer and UI blips
function bell(t, midi, gain = 0.12, decay = 1.6, pan = 0, send = 0.6) {
  const s = idx(t), len = idx(decay * 1.5);
  const fq = mtof(midi);
  const [gl, gr] = panGains(pan);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const env = Math.exp(-tt * 4 / decay) * Math.min(1, tt / 0.002);
    const v = (Math.sin(2 * Math.PI * fq * tt) + 0.35 * Math.sin(2 * Math.PI * fq * 2.01 * tt) * Math.exp(-tt * 6)
      + 0.15 * Math.sin(2 * Math.PI * fq * 3.98 * tt) * Math.exp(-tt * 10)) * env * gain;
    put(s + n, v * gl, v * gr, send);
  }
}

// Glitch tick: tiny bit-crushed sine burst, random pan
function tick(t, gain = 0.16) {
  const s = idx(t), len = idx(0.03);
  const fq = 1800 + rnd() * 4200;
  const [gl, gr] = panGains(rnd() * 1.6 - 0.8);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    let v = Math.sin(2 * Math.PI * fq * tt) * Math.exp(-tt * 140);
    v = Math.round(v * 6) / 6; // crush
    v += noise() * 0.25 * Math.exp(-tt * 300);
    put(s + n, v * gain * gl, v * gain * gr, 0.15);
  }
}

// Impact: sub drop + transient + body noise -> big reverb
function impact(t, gain = 1, length = 2.2, send = 0.55) {
  const s = idx(t), len = idx(length);
  const f = svf();
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const fq = 32 + 70 * Math.exp(-tt * 9);
    ph += 2 * Math.PI * fq / SR;
    const sub = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-tt * 2.2 / (length / 2.2));
    const body = f(noise(), 260 + 2600 * Math.exp(-tt * 14), 0.7).low * Math.exp(-tt * 5) * 0.9;
    const crack = n < 600 ? noise() * (1 - n / 600) * 0.7 : 0;
    const v = (sub * 0.9 + body + crack) * gain;
    put(s + n, v, v * 0.97, send * Math.exp(-tt * 3));
  }
}

// Riser: band noise sweeping up + pitch-rising sine, swells into `end`
function riser(start, end, gain = 0.22) {
  const s = idx(start), len = idx(end - start);
  const fl = svf(), fr = svf();
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const x = n / len;
    const fc = 300 * Math.pow(30, x);
    const amp = Math.pow(x, 2.2) * gain;
    ph += 2 * Math.PI * (110 * Math.pow(8, x)) / SR;
    const tone = Math.sin(ph) * 0.25;
    put(s + n, (fl(noise(), fc, 2).band + tone) * amp, (fr(noise(), fc * 1.05, 2).band + tone) * amp, 0.25);
  }
}

// Reverse "suck": exponential noise+tone swell that cuts dead at `end`
function suck(start, end, gain = 0.35) {
  const s = idx(start), len = idx(end - start);
  const f = svf();
  for (let n = 0; n < len; n++) {
    const x = n / len;
    const amp = Math.pow(x, 4) * gain;
    const v = f(noise(), 600 + 6000 * x, 1.2).band * amp;
    put(s + n, v, v, 0.0);
  }
}

// Whoosh: band-passed noise sweeping across the stereo field
function whoosh(t, dur = 0.38, gain = 0.2, dir = 1) {
  const s = idx(t - dur * 0.6), len = idx(dur);
  const f = svf();
  for (let n = 0; n < len; n++) {
    const x = n / len;
    const env = Math.sin(Math.PI * x) ** 2;
    const fc = 500 + 5000 * Math.sin(Math.PI * x);
    const v = f(noise(), fc, 1.5).band * env * gain;
    const [gl, gr] = panGains(clamp((x * 2 - 1) * dir, -1, 1) * 0.8);
    put(s + n, v * gl, v * gr, 0.2);
  }
}

// ---------- ARRANGEMENT ----------
// Key: D minor. MIDI: D2=38, Bb1=34, F2=41, C2=36

// SCENE 01 — HOOK (0–2s): heartbeat sub, glitch ticks, riser
for (let b = 0; b < 4; b++) kick(b * BEAT, 0.55);
for (let k = 0; k < 15; k++) tick(0.06 + k * 0.125, 0.12 + k * 0.006);
impact(0.5, 0.42, 1.0, 0.3); // headline slam "TOO MUCH GOING ON?"
riser(0.55, 1.94, 0.2);
// dissonant cluster under the chaos
pad(0.0, 1.85, [62, 63, 68], 0.03, 900, 0.3, 0.06, 0.2);

// SCENE 02 — TRANSFORMATION (2–4s)
// 1.94–2.0 silence (everything stops). 2.0–2.5 reverse suck into center, impact at 2.5.
suck(2.0, 2.5, 0.42);
impact(2.5, 1.0, 2.4, 0.6);
pad(2.5, 1.5, [50, 57, 60, 64, 69], 0.05, 1600, 0.05, 0.5, 0.6); // Dm9-ish
bell(2.5, 86, 0.09, 2.2, -0.3); bell(2.75, 81, 0.07, 2, 0.3); bell(3.0, 88, 0.06, 2, -0.1); bell(3.25, 84, 0.05, 2, 0.2);
riser(3.2, 4.0, 0.16);

// SCENES 03–05 — groove (4–13s)
const bassLine = [ // [start, dur, midi]
  [4.0, 0.5, 38], [4.5, 0.25, 38], [4.75, 0.25, 50], [5.0, 0.5, 38], [5.5, 0.5, 41],
  [6.0, 0.5, 34], [6.5, 0.25, 34], [6.75, 0.25, 46], [7.0, 0.5, 34], [7.5, 0.5, 36],
  [8.0, 0.5, 41], [8.5, 0.25, 41], [8.75, 0.25, 53], [9.0, 0.5, 41], [9.5, 0.5, 43],
  [10.0, 0.5, 36], [10.5, 0.25, 36], [10.75, 0.25, 48],
  [11.0, 0.5, 38], [11.5, 0.25, 38], [11.75, 0.25, 50], [12.0, 0.5, 34], [12.5, 0.5, 36],
];
const pads = [
  [4.0, 2.0, [50, 57, 60, 65]],
  [6.0, 2.0, [46, 53, 57, 62]],
  [8.0, 2.0, [53, 57, 60, 64]],
  [10.0, 1.0, [48, 55, 60, 64]],
  [11.0, 2.0, [50, 57, 62, 65, 69]],
];

// kicks: four on the floor 4.0–10.75 (break before the big reveal), then 11–12.75
for (let t = 4.0; t < 10.74; t += BEAT) kick(t, 1);
for (let t = 11.0; t < 12.99; t += BEAT) kick(t, 1.05);
// claps on 2 & 4
for (let t = 4.5; t < 10.6; t += 1.0) clap(t, 0.38);
for (let t = 11.5; t < 13; t += 1.0) clap(t, 0.42);
// hats: 16ths with offbeat opens
for (let t = 4.0; t < 10.7; t += 0.125) {
  const pos = Math.round((t - 4) / 0.125) % 4;
  if (pos === 2) hat(t, 0.13, true, 0.3); else hat(t, pos === 0 ? 0.07 : 0.1, false, -0.25);
}
for (let t = 11.0; t < 12.95; t += 0.125) {
  const pos = Math.round((t - 11) / 0.125) % 4;
  if (pos === 2) hat(t, 0.15, true, 0.3); else hat(t, 0.11, false, -0.25);
}
for (const [t, d, m] of bassLine) bassNote(t, d, m);
for (const [t, d, n] of pads) pad(t, d, n, 0.045, 1700, 0.05, 0.3, 0.45);

// SCENE 03 — UI reveal blips (dashboard widgets land on 8ths)
const blipNotes = [81, 84, 86, 88, 86, 84, 81];
for (let k = 0; k < 7; k++) bell(4.25 + k * 0.25, blipNotes[k], 0.045, 0.6, (k % 2 ? 0.4 : -0.4), 0.35);
whoosh(4.0, 0.5, 0.22, 1);

// SCENE 04 — feature cuts on the 8th grid: Tasks, Projects, Finance, Notes, Goals
const featureCuts = [7.0, 8.0, 8.75, 9.5, 10.25];
featureCuts.forEach((t, k) => {
  whoosh(t, 0.32, 0.2, k % 2 ? -1 : 1);
  snareHit(t, 0.32);
  bell(t, [74, 77, 81, 84, 86][k], 0.06, 0.9, k % 2 ? 0.35 : -0.35, 0.5);
});
// arpeggio to drive the montage
const arp = [62, 69, 74, 77, 74, 69, 65, 72, 77, 81, 77, 72, 65, 72, 77, 84];
arp.forEach((m, k) => bell(7.0 + k * 0.25, m + 12, 0.03, 0.35, k % 2 ? 0.5 : -0.5, 0.3));

// break + riser into the big reveal
riser(9.9, 11.0, 0.26);
suck(10.6, 11.0, 0.25);

// SCENE 05 — BIG REVEAL (11–13s)
impact(11.0, 0.85, 1.8, 0.5);
bell(11.0, 86, 0.08, 2.2, 0); bell(11.0, 93, 0.04, 2.2, 0.3);

// SCENE 06 — BRAND ENDING (13–15s): final signature hit + long tail, then silence
impact(13.0, 1.15, 2.0, 0.75);
pad(13.0, 0.9, [38, 50, 57, 62, 65, 69, 76], 0.05, 2200, 0.01, 1.0, 0.8);
bell(13.0, 86, 0.11, 2.6, -0.15, 0.8);
bell(13.0, 93, 0.06, 2.6, 0.2, 0.8);
bell(13.6, 81, 0.05, 1.8, 0.1, 0.8); // tagline accent

// ---------- REVERB (Schroeder: 4 combs + 2 allpasses per channel) ----------
function schroeder(input, offset) {
  const out = new Float32Array(N);
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round((d + offset) * SR / 44100));
  const fb = 0.83, damp = 0.25;
  for (const d of combs) {
    const buf = new Float32Array(d); let p = 0, lp = 0;
    for (let i = 0; i < N; i++) {
      const y = buf[p];
      lp = y * (1 - damp) + lp * damp;
      buf[p] = input[i] + lp * fb;
      p = (p + 1) % d;
      out[i] += y * 0.25;
    }
  }
  for (const d0 of [225, 556]) {
    const d = Math.round((d0 + offset) * SR / 44100);
    const buf = new Float32Array(d); let p = 0;
    for (let i = 0; i < N; i++) {
      const b = buf[p];
      const x = out[i];
      buf[p] = x + b * 0.5;
      out[i] = b - x * 0.5;
      p = (p + 1) % d;
    }
  }
  return out;
}
const wetL = schroeder(revL, 0);
const wetR = schroeder(revR, 23);

// ---------- MASTER ----------
const WET = 0.55;
let peak = 0;
const outL = new Float32Array(N), outR = new Float32Array(N);
// silence gap at 1.94–2.0 ("everything stops") and fade tail at the very end
const gapA = idx(1.94), gapB = idx(2.0);
let raw = 0;
for (let i = 0; i < N; i++) raw = Math.max(raw, Math.abs(L[i] + wetL[i] * WET), Math.abs(R[i] + wetR[i] * WET));
const drive = 1.5 / raw; // loudest transient lands at tanh(1.5) — gentle glue, no crushing
for (let i = 0; i < N; i++) {
  let l = L[i] + wetL[i] * WET;
  let r = R[i] + wetR[i] * WET;
  if (i >= gapA && i < gapB) { l *= 0.02; r *= 0.02; }
  const t = i / SR;
  if (t > 14.2) { const g = Math.max(0, 1 - (t - 14.2) / 0.75); l *= g * g; r *= g * g; }
  l = Math.tanh(l * drive); r = Math.tanh(r * drive);
  outL[i] = l; outR[i] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
const norm = 0.88 / peak;

// ---------- WAV ----------
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(clamp(outL[i] * norm, -1, 1) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(clamp(outR[i] * norm, -1, 1) * 32767), 46 + i * 4);
}
const out = path.join(__dirname, '..', 'public', 'soundtrack.wav');
fs.writeFileSync(out, buf);
console.log(`soundtrack.wav written: ${DUR}s, peak normalised from ${peak.toFixed(3)}`);
