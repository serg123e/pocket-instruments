// CC BY 4.0 for HARMONIUM (the fitted timbre); the code MIT. No Kotlin yet: web only (PORTING.md).
// The harmonium, Mode.HARMONIUM: a port of pocket-instruments' instruments/harmonium/worklet.js (2026-11-29) played as
// a Rezina sound: each finger's distance from the peg picks its own key (the nearest semitone, as the lit ring;
// owner, 2026-11-29: every finger plays its own), the touch holds it, and rocking the phone toward and away from you
// works the bellows. A band from an older frame or another sound's take plays its one note.

const TAU = 2 * Math.PI;

/**
 * The timbre, measured (2026-11-28) on Wikimedia Commons recordings ("Harmonium (C Major).wav", ShortStat, and
 * "Harmonium.ogg", Eskiwiki, both CC BY-SA 4.0); the same numbers as pocket-instruments' sounds/harmonium.js.
 */
export const HARMONIUM = {
  /** A harmonic's level, dB, by its frequency, Hz (log-interpolated; flat outside). */
  hz: [112.2, 141.4, 178.2, 224.5, 282.8, 356.4, 449.0, 565.7, 712.7, 898.0, 1131.4, 1425.4, 1795.9, 2262.7, 2850.9,
    3591.9, 4525.5, 5701.8, 7183.8],
  db: [-3.5, -3.5, -3.6, -3.6, -3.7, -3.2, -1.4, 0.0, -0.4, -1.4, -4.1, -5.5, -8.0, -9.2, -12.5, -15.8, -19.6, -26.3, -31.7],
  /** Each note's own fixed stray from the curve, dB (one reed is not another). */
  strayDb: 4,
  /** The fundamental is this much under the curve. */
  fundamentalDb: -5,
  /** The second reed is this many cents sharp. */
  detuneCents: 2.9,
  attackS: 0.08, releaseS: 0.05,
  /** The air between the harmonics, dB under the tone. */
  noiseDb: -31,
  /** Under low pressure the reeds sound darker: dB per octave above the note. */
  softTiltDbOct: -4,
};
const H = HARMONIUM;

const TABLE = 2048;
const LOW = 36, HIGH = 96;          // MIDI notes with tables (C2 … C7)
const MAX_H = 120;
/**
 * The bellows, as in pocket-instruments (owner, 2026-11-28: "softly a stroke in 4–6 s, loud on many reeds a short
 * stroke every 2 s"). The feeder: one way pushes what it holds into the reservoir, the other only fills it again;
 * a full stroke is STROKE of the reservoir, ROCK_DEG of the phone's front-back tilt; slower than ROCK_STILL °/s is
 * the hand's tremor. The tilt is the frame's TILT_Y (gravity along the screen's height), so a take pumps as played.
 */
const STROKE = 0.6, ROCK_DEG = 30, ROCK_STILL = 12, FLOW_S = 0.02;
/** A tilt that has not moved at all for this long is a computer (no sensors): the reservoir keeps AUTO_HOLD itself. */
const STILL_S = 1.5, AUTO_HOLD = 0.6;
/** The reservoir holds 1; out (LEAK_IDLE + LEAK_REED · reeds) · √pressure per second. */
const LEAK_IDLE = 0.12, LEAK_REED = 0.06;
/** The spring: pressure SPRING_P0 + SPRING_K · volume, gone as it empties under EMPTY. A push adds PUSH_P per volume/s. */
const SPRING_P0 = 0.4, SPRING_K = 0.7, EMPTY = 0.08, PUSH_P = 0.15, PRESS_S = 0.03;
const SPEAK = 0.04, AIR_MAX = 1.6;
/** Life: each reed wanders ±3 cents, pressure sinks the pitch, level and brightness wave together; a third reed. */
const WANDER_CENTS = 3, WANDER_HZ = [0.07, 0.3], PRESS_CENTS = -3, LIFE_DB = 1.5, LIFE_HZ = [0.1, 0.27];
const THIRD_CENTS = -1.7, THIRD_DB = -4;
/** The room: a Freeverb-like tail (RT60 ~1.9 s), its echo ~8 dB under the dry sound as on the page. */
const ROOM_WET = 0.55, ROOM_TAIL_S = 3;

const hzOf = (m) => 440 * 2 ** ((m - 69) / 12);
const dbAt = (f) => {
  const lf = Math.log2(f), x = H.hz.map(Math.log2);
  if (lf <= x[0]) return H.db[0];
  if (lf >= x[x.length - 1]) return H.db[H.db.length - 1];
  let i = 0;
  while (x[i + 1] <= lf) i++;
  return H.db[i] + (H.db[i + 1] - H.db[i]) * (lf - x[i]) / (x[i + 1] - x[i]);
};

/** A small fixed random source: a note always gets the same stray and phases, a take always the same sound. */
function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** One period of note `m`: [soft, full], each scaled to rms 1. */
function tablesFor(m, sr) {
  const f0 = hzOf(m), r = dice(m * 7919 + 17), soft = new Float32Array(TABLE + 1), full = new Float32Array(TABLE + 1);
  const top = Math.min(sr * 0.45, 11000);
  for (let n = 1; n <= MAX_H && n * f0 < top; n++) {
    const stray = H.strayDb * (2 * r() - 1), ph = TAU * r();
    const a = 10 ** ((dbAt(n * f0) + stray + (n === 1 ? H.fundamentalDb : 0)) / 20), as = a * 10 ** (H.softTiltDbOct * Math.log2(n) / 20);
    for (let k = 0; k <= TABLE; k++) {
      const s = Math.sin(TAU * n * k / TABLE + ph);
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
/** Shared by every voice of a page: built when a note is first played. */
const TABLES = new Map();
const tablesOf = (m, sr) => {
  const key = m * 1e6 + sr;
  if (!TABLES.has(key)) TABLES.set(key, tablesFor(m, sr));
  return TABLES.get(key);
};

/** Small Freeverb: 4 combs + 2 allpasses per side (synth.js has the same; this one is the harmonium's room). */
class Room {
  constructor(sr) {
    const s = sr / 44100 * 1.3;
    const buf = (n) => ({ b: new Float32Array(Math.round(n)), i: 0, f: 0 });
    this.cl = [1557, 1617, 1491, 1422].map((n) => buf(n * s));
    this.cr = [1580, 1640, 1514, 1445].map((n) => buf(n * s));
    this.al = [556, 441].map((n) => buf(n * sr / 44100));
    this.ar = [579, 464].map((n) => buf(n * sr / 44100));
    this.fb = 0.86; this.damp = 0.35;
    this.outL = 0; this.outR = 0;
  }
  comb(c, x) {
    const y = c.b[c.i];
    c.f = y * (1 - this.damp) + c.f * this.damp;
    c.b[c.i] = x + c.f * this.fb;
    if (++c.i === c.b.length) c.i = 0;
    return y;
  }
  allpass(a, x) {
    const y = a.b[a.i];
    a.b[a.i] = x + y * 0.5;
    if (++a.i === a.b.length) a.i = 0;
    return y - x;
  }
  run(x) {
    x *= 0.16;
    let yl = 0, yr = 0;
    for (let j = 0; j < 4; j++) { yl += this.comb(this.cl[j], x); yr += this.comb(this.cr[j], x); }
    for (let j = 0; j < 2; j++) { yl = this.allpass(this.al[j], yl); yr = this.allpass(this.ar[j], yr); }
    this.outL = yl; this.outR = yr;
  }
}

export class Harmonium {
  constructor(sr) {
    this.sr = sr;
    this.r = dice(4242);
    /** The keys sounding or dying away. */
    this.voices = [];
    this.want = [];
    /** The reservoir's volume (0 … 1): half full, so the first key sounds at once. */
    this.air = 0.5;
    this.p = 0;
    this.feeder = 1; this.inflow = 0;
    this.lastTilt = NaN; this.still = STILL_S;
    this.t = 0;
    this.life = LIFE_HZ.map((hz) => [hz, TAU * this.r()]);
    this.nz = { seed: 12345, z1: 0, z2: 0 };
    const w = TAU * 2000 / sr, al = Math.sin(w) / 1.4, a0 = 1 + al;
    this.bq = [al / a0, -al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0];   // b0, b2, a1, a2: a band round 2 kHz
    this.room = new Room(sr);
    this.quiet = 0;
    this.dry = new Float32Array(1024);
  }

  hit() { return false; }

  /** The bellows by the frame's tilt: rocking feeds the reservoir; a computer's still tilt keeps it by itself. */
  pump(c, dt) {
    const deg = Math.asin(Math.min(1, Math.max(0, c.tiltY))) * 180 / Math.PI;
    const d = deg - this.lastTilt;
    this.lastTilt = deg;
    let pushed = 0;
    if (d === 0) this.still += dt;
    else if (d === d) {
      this.still = 0;
      if (Math.abs(d) < 60 && Math.abs(d / dt) > ROCK_STILL) {
        const share = d / ROCK_DEG;
        if (share > 0) { pushed = Math.min(this.feeder, share); this.feeder -= pushed; } else this.feeder = Math.min(1, this.feeder - share);
      }
    }
    this.inflow += (STROKE * pushed / dt - this.inflow) * (1 - Math.exp(-dt / FLOW_S));
    let flow = this.inflow;
    if (this.still >= STILL_S && this.air < AUTO_HOLD) flow = Math.max(flow, 2 * (AUTO_HOLD - this.air) + 0.3);
    let held = 0;
    for (const v of this.voices) if (v.on) held++;
    const v = this.air, room = Math.min(1, Math.max(0, v / EMPTY));
    const spring = (SPRING_P0 + SPRING_K * v) * room * room * (3 - 2 * room);
    const target = Math.min(AIR_MAX, spring + PUSH_P * this.inflow * (v > 0.02 ? 1 : 0.5));
    this.p += (target - this.p) * (1 - Math.exp(-dt / PRESS_S));
    this.air = Math.min(1, Math.max(0, v + (flow - (LEAK_IDLE + LEAK_REED * held) * Math.sqrt(this.p)) * dt));
  }

  /** The keys the fingers point at (or the band's one note): the nearest semitones, as the lit rings. */
  press(c) {
    const want = this.want;
    want.length = 0;
    if (c.gate) {
      const fs = c.keys.length ? c.keys : [c.freq];
      for (let i = 0; i < fs.length; i++) {
        const m = Math.min(HIGH, Math.max(LOW, Math.round(69 + 12 * Math.log2(fs[i] / 440))));
        if (!want.includes(m)) want.push(m);
      }
    }
    for (const v of this.voices) v.on = want.includes(v.m);
    for (const m of want) {
      if (this.voices.some((v) => v.m === m)) continue;
      const [soft, full] = tablesOf(m, this.sr), r = this.r;
      this.voices.push({
        m, soft, full, on: true, env: 0, base: hzOf(m) * TABLE / this.sr,
        p1: r() * TABLE, p2: r() * TABLE, p3: r() * TABLE,
        wander: [0, 1, 2].map(() => WANDER_HZ.map((hz) => [hz * (0.7 + 0.6 * r()), TAU * r()])),
      });
    }
  }

  render(l, r, n, c, gain) {
    const dt = n / this.sr;
    if (c.active) this.pump(c, dt);
    else { this.inflow = 0; this.air = Math.max(0, this.air - LEAK_IDLE * Math.sqrt(this.p) * dt); }
    this.press(c);
    if (!this.voices.length) {
      if (this.quiet > ROOM_TAIL_S * this.sr) return;
      this.quiet += n;
    } else this.quiet = 0;
    this.t += dt;
    const p = this.p, speak = p > SPEAK ? Math.min(1, (p - SPEAK) / 0.15) : 0, t = this.t;
    const wave = (w) => 0.6 * Math.sin(TAU * w[0][0] * t + w[0][1]) + 0.4 * Math.sin(TAU * w[1][0] * t + w[1][1]);
    const life = wave(this.life);
    const level = speak * Math.pow(Math.min(p, AIR_MAX), 0.8) * 10 ** (LIFE_DB * life / 20);
    const mix = Math.min(1, Math.max(0, Math.min(1, Math.max(0, p)) ** 0.7 + 0.08 * life));
    const sink = PRESS_CENTS * (p - 0.75), g3 = 10 ** (THIRD_DB / 20), norm = 0.5 * Math.SQRT2 / Math.sqrt(2 + g3 * g3);
    const up = 1 - Math.exp(-dt / H.attackS), down = 1 - Math.exp(-dt / H.releaseS);
    const dry = this.dry;
    dry.fill(0, 0, n);
    let sounding = 0;
    for (let k = this.voices.length - 1; k >= 0; k--) {
      const v = this.voices[k], e0 = v.env;
      v.env += ((v.on ? 1 : 0) - v.env) * (v.on ? up : down);
      if (!v.on && v.env < 1e-4) { this.voices.splice(k, 1); continue; }
      sounding += v.env;
      const { soft, full, wander: wd } = v, de = (v.env - e0) / n;
      const inc1 = v.base * 2 ** ((sink + WANDER_CENTS * wave(wd[0])) / 1200);
      const inc2 = v.base * 2 ** ((sink + H.detuneCents + WANDER_CENTS * wave(wd[1])) / 1200);
      const inc3 = v.base * 2 ** ((sink + THIRD_CENTS + WANDER_CENTS * wave(wd[2])) / 1200);
      let e = e0, p1 = v.p1, p2 = v.p2, p3 = v.p3;
      for (let i = 0; i < n; i++) {
        e += de;
        const i1 = p1 | 0, f1 = p1 - i1, i2 = p2 | 0, f2 = p2 - i2, i3 = p3 | 0, f3 = p3 - i3;
        const sa = soft[i1] + (soft[i1 + 1] - soft[i1]) * f1 + soft[i2] + (soft[i2 + 1] - soft[i2]) * f2 +
          g3 * (soft[i3] + (soft[i3 + 1] - soft[i3]) * f3);
        const ua = full[i1] + (full[i1 + 1] - full[i1]) * f1 + full[i2] + (full[i2 + 1] - full[i2]) * f2 +
          g3 * (full[i3] + (full[i3 + 1] - full[i3]) * f3);
        dry[i] += e * norm * (sa + mix * (ua - sa));
        p1 += inc1; if (p1 >= TABLE) p1 -= TABLE;
        p2 += inc2; if (p2 >= TABLE) p2 -= TABLE;
        p3 += inc3; if (p3 >= TABLE) p3 -= TABLE;
      }
      v.p1 = p1; v.p2 = p2; v.p3 = p3;
    }
    const nz = this.nz, [b0, b2, a1, a2] = this.bq, ng = 10 ** (H.noiseDb / 20) * Math.sqrt(sounding) * 2, room = this.room;
    for (let i = 0; i < n; i++) {
      nz.seed = (nz.seed * 1664525 + 1013904223) >>> 0;
      const x = (nz.seed / 2147483648 - 1) * ng, y = b0 * x + nz.z1;
      nz.z1 = -a1 * y + nz.z2; nz.z2 = b2 * x - a2 * y;
      const s = Math.tanh((dry[i] + y) * level * 1.2) / 1.2;
      room.run(s);
      l[i] += (s + ROOM_WET * room.outL) * gain;
      r[i] += (s + ROOM_WET * room.outR) * gain;
    }
  }
}
