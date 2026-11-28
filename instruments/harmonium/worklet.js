// The harmonium's sound (MIT). Two reeds per key read one period of the note from a table built from the fitted
// timbre (sounds/harmonium.js): a soft table and a full one, mixed by the air pressure, which also sets how loud.
// The bellows, as on the instrument: the hand's push drives a stroke of air into a reservoir whose spring sets the
// pressure, so the tone stays even while there is air in it; pushing hard adds an accent; every reed sounding lets
// air out, so with nothing pumping the sound sinks and stops in a few seconds.
import { HARMONIUM as H } from '../../sounds/harmonium.js';

const TABLE = 2048;
const LOW = 36, HIGH = 96;          // MIDI notes with tables (C2 … C7)
const MAX_H = 120;
/**
 * The reservoir holds 1; the page sends its strokes as `inflow`, reservoir volumes per second (a full stroke is
 * 0.6). Air goes out at (LEAK_IDLE + LEAK_REED · reeds) · √pressure per second, so that (the owner's rule of thumb,
 * 2026-11-28, from harmonium guides): softly on one key a full stroke lasts ~5 s, loud on three reeds ~2 s.
 */
const LEAK_IDLE = 0.12, LEAK_REED = 0.06;
/** The spring: pressure SPRING_P0 + SPRING_K · volume (soft when low, loud when full), gone as the reservoir empties. */
const SPRING_P0 = 0.4, SPRING_K = 0.7, EMPTY = 0.08;
/** A push adds this much pressure per reservoir-volume-per-second it drives (a hard stroke: ~+3 dB); smoothed. */
const PUSH_P = 0.15, PRESS_S = 0.03;
/** With no motion sensors the bellows keep the reservoir about here by themselves. */
const AUTO_HOLD = 0.6;
/** Below this pressure the reeds do not speak. */
const SPEAK = 0.04;
const AIR_MAX = 1.6;
const OUT_GAIN = 0.16;
/**
 * Life (2026-11-28, measured on a recorded harmonium note, 20 s of D3 held): its pitch wanders ±3 cents and its level
 * ±1.8 dB (std), in slow waves of 3–10 s, and each harmonic is several close lines, not one beat.
 *   - each reed wanders by itself: two slow sines, WANDER_HZ apart, WANDER_CENTS in all;
 *   - more pressure sinks a free reed's pitch: PRESS_CENTS per unit of pressure above 0.75;
 *   - the bellows' unevenness: the level and the brightness wave together, LIFE_DB;
 *   - a third reed at the same pitch, THIRD_CENTS flat and THIRD_DB under the others (Indian harmoniums have two or
 *     three sets of reeds; their beats are what makes the lines).
 */
const WANDER_CENTS = 3, WANDER_HZ = [0.07, 0.3], PRESS_CENTS = -3, LIFE_DB = 1.5, LIFE_HZ = [0.1, 0.27];
const THIRD_CENTS = -1.7, THIRD_DB = -4;

const hzOf = (m) => 440 * 2 ** ((m - 69) / 12);
const dbAt = (f) => {
  const lf = Math.log2(f), x = H.hz.map(Math.log2);
  if (lf <= x[0]) return H.db[0];
  if (lf >= x[x.length - 1]) return H.db[H.db.length - 1];
  let i = 0;
  while (x[i + 1] <= lf) i++;
  return H.db[i] + (H.db[i + 1] - H.db[i]) * (lf - x[i]) / (x[i + 1] - x[i]);
};

/** A small fixed random source: a note always gets the same stray and the same phases. */
function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** One period of note `m`: [soft, full], each scaled to rms 1. */
function tablesFor(m, sr) {
  const f0 = hzOf(m), r = dice(m * 7919 + 17), soft = new Float32Array(TABLE + 1), full = new Float32Array(TABLE + 1);
  const top = Math.min(sr * 0.45, 11000);
  for (let n = 1; n <= MAX_H && n * f0 < top; n++) {
    const f = n * f0, stray = H.strayDb * (2 * r() - 1), ph = 2 * Math.PI * r();
    const a = 10 ** ((dbAt(f) + stray + (n === 1 ? H.fundamentalDb : 0)) / 20), as = a * 10 ** (H.softTiltDbOct * Math.log2(n) / 20);
    for (let k = 0; k <= TABLE; k++) {
      const s = Math.sin(2 * Math.PI * n * k / TABLE + ph);
      full[k] += a * s; soft[k] += as * s;
    }
  }
  for (const t of [soft, full]) {
    let e = 0;
    for (let k = 0; k < TABLE; k++) e += t[k] * t[k];
    const g = 1 / Math.sqrt(e / TABLE);
    for (let k = 0; k <= TABLE; k++) t[k] *= g;
  }
  return [soft, full];
}

class Harmonium extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sr = sampleRate;
    this.tables = new Map();
    this.voices = new Map();       // id → voice (keys and drones)
    this.air = 0.5;                // the reservoir's volume (0 … 1): half full, so the first key sounds at once
    this.p = 0;                    // the pressure on the reeds
    this.inflow = 0;
    this.auto = 0;                 // an air floor for devices without motion sensors
    this.noise = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0, seed: 12345 };
    this.band(2000, 0.7);
    this.tick = 0;
    this.t = 0;                    // seconds played, for the slow waves
    this.life = LIFE_HZ.map((hz) => [hz, 2 * Math.PI * Math.random()]);
    for (let m = 48; m <= 84; m++) this.table(m);   // the usual range ready before the first key
    this.port.onmessage = (e) => this.command(e.data);
  }

  table(m) {
    m = Math.min(HIGH, Math.max(LOW, m));
    if (!this.tables.has(m)) this.tables.set(m, tablesFor(m, this.sr));
    return this.tables.get(m);
  }

  band(f, q) {   // the air noise's colour: a band round 2 kHz
    const w = 2 * Math.PI * f / this.sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, n = this.noise;
    n.b0 = al / a0; n.b1 = 0; n.b2 = -al / a0; n.a1 = -2 * Math.cos(w) / a0; n.a2 = (1 - al) / a0;
  }

  command(m) {
    if (m.t === 'on') {
      const [soft, full] = this.table(m.note), f = hzOf(m.note);
      const old = this.voices.get(m.id);
      this.voices.set(m.id, {
        soft, full, inc1: 0, inc2: 0, inc3: 0, base: f * TABLE / this.sr,
        p1: old ? old.p1 : Math.random() * TABLE, p2: old ? old.p2 : Math.random() * TABLE, p3: old ? old.p3 : Math.random() * TABLE,
        env: old ? old.env : 0, on: true,
        // each reed's own wander: [rate, phase] for two sines, three reeds
        wander: old ? old.wander : Array.from({ length: 3 }, () => WANDER_HZ.map((hz) => [hz * (0.7 + 0.6 * Math.random()), 2 * Math.PI * Math.random()])),
      });
    } else if (m.t === 'off') {
      const v = this.voices.get(m.id);
      if (v) v.on = false;
    } else if (m.t === 'air') {
      this.inflow = Math.max(0, m.inflow);
      if (m.auto !== undefined) this.auto = m.auto;
    }
  }

  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || out[0], n = L.length, dt = n / this.sr;
    // the reservoir: what the bellows bring in, what the speaking reeds let out
    let held = 0;
    for (const v of this.voices.values()) if (v.on) held++;
    const v = this.air, room = Math.min(1, Math.max(0, v / EMPTY));
    const spring = (SPRING_P0 + SPRING_K * v) * room * room * (3 - 2 * room);
    const target = Math.min(AIR_MAX, spring + PUSH_P * this.inflow * (v > 0.02 ? 1 : 0.5));
    this.p += (target - this.p) * (1 - Math.exp(-dt / PRESS_S));
    let inflow = this.inflow;
    if (this.auto && v < AUTO_HOLD) inflow = Math.max(inflow, 2 * (AUTO_HOLD - v) + 0.3);
    // the safety valve: a full reservoir lets the rest go
    this.air = Math.min(1, Math.max(0, v + (inflow - (LEAK_IDLE + LEAK_REED * held) * Math.sqrt(this.p)) * dt));
    const p = this.p, speak = p > SPEAK ? Math.min(1, (p - SPEAK) / 0.15) : 0;
    this.t += dt;
    const t = this.t, wave = (w) => 0.6 * Math.sin(2 * Math.PI * w[0][0] * t + w[0][1]) + 0.4 * Math.sin(2 * Math.PI * w[1][0] * t + w[1][1]);
    const life = wave(this.life);
    const level = OUT_GAIN * speak * Math.pow(Math.min(p, AIR_MAX), 0.8) * 10 ** (LIFE_DB * life / 20);
    const mix = Math.min(1, Math.max(0, Math.min(1, Math.max(0, p)) ** 0.7 + 0.08 * life));   // soft table … full table
    const sink = PRESS_CENTS * (p - 0.75), g3 = 10 ** (THIRD_DB / 20), norm = 0.5 * Math.SQRT2 / Math.sqrt(2 + g3 * g3);   // as loud as two reeds were
    const up = 1 - Math.exp(-dt / H.attackS), down = 1 - Math.exp(-dt / H.releaseS);
    L.fill(0);
    let sounding = 0;
    for (const [id, v] of this.voices) {
      const to = v.on ? 1 : 0, e0 = v.env;
      v.env += (to - v.env) * (v.on ? up : down);
      if (!v.on && v.env < 1e-4) { this.voices.delete(id); continue; }
      sounding += v.env;
      const { soft, full, wander: wd } = v, de = (v.env - e0) / n;
      v.inc1 = v.base * 2 ** ((sink + WANDER_CENTS * wave(wd[0])) / 1200);
      v.inc2 = v.base * 2 ** ((sink + H.detuneCents + WANDER_CENTS * wave(wd[1])) / 1200);
      v.inc3 = v.base * 2 ** ((sink + THIRD_CENTS + WANDER_CENTS * wave(wd[2])) / 1200);
      let e = e0, p1 = v.p1, p2 = v.p2, p3 = v.p3;
      for (let i = 0; i < n; i++) {
        e += de;
        const i1 = p1 | 0, f1 = p1 - i1, i2 = p2 | 0, f2 = p2 - i2;
        const s1 = soft[i1] + (soft[i1 + 1] - soft[i1]) * f1, u1 = full[i1] + (full[i1 + 1] - full[i1]) * f1;
        const s2 = soft[i2] + (soft[i2 + 1] - soft[i2]) * f2, u2 = full[i2] + (full[i2 + 1] - full[i2]) * f2;
        const i3 = p3 | 0, f3 = p3 - i3;
        const s3 = g3 * (soft[i3] + (soft[i3 + 1] - soft[i3]) * f3), u3 = g3 * (full[i3] + (full[i3 + 1] - full[i3]) * f3);
        const sa = s1 + s2 + s3, ua = u1 + u2 + u3;
        L[i] += e * norm * (sa + mix * (ua - sa));
        p1 += v.inc1; if (p1 >= TABLE) p1 -= TABLE;
        p2 += v.inc2; if (p2 >= TABLE) p2 -= TABLE;
        p3 += v.inc3; if (p3 >= TABLE) p3 -= TABLE;
      }
      v.p1 = p1; v.p2 = p2; v.p3 = p3;
    }
    // the air through the reeds, as loud as they sound together
    const nz = this.noise, ng = 10 ** (H.noiseDb / 20) * Math.sqrt(sounding) * 2;
    for (let i = 0; i < n; i++) {
      nz.seed = (nz.seed * 1664525 + 1013904223) >>> 0;
      const x = (nz.seed / 2147483648 - 1) * ng;
      const y = nz.b0 * x + nz.z1;
      nz.z1 = nz.b1 * x - nz.a1 * y + nz.z2; nz.z2 = nz.b2 * x - nz.a2 * y;
      const s = (L[i] + y) * level;
      L[i] = Math.tanh(s * 1.2) / 1.2;   // several keys at full air stay under 1
    }
    if (R !== L) R.set(L);
    if ((this.tick++ & 7) === 0) this.port.postMessage({ t: 'air', air: this.air, p, held });
    return true;
  }
}

registerProcessor('harmonium', Harmonium);
