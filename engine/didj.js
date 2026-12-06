// The didgeridoo, Mode.HARP_DIDJ (owner, 2026-12-02: "a didgeridoo for Rezina, played like the jaw harp, with what is
// special to the didgeridoo"). No Kotlin yet: web only.
//
// How it sounds (Fletcher; Tarnopolsky, Fletcher, Hollenberg, Lange, Smith & Wolfe, "The vocal tract and the sound of a
// didgeridoo", Nature 436, 2005): the player's lips buzz into a long flaring bore and lock to its lowest resonance, the
// drone; its harmonics are all there, but the flow through the lips at each one is the lips' push over the two
// impedances in series, the mouth's behind them and the bore's in front: U ∝ 1 / |Z_mouth + Z_bore|. Where the mouth
// (the vocal tract seen from the lips) has an impedance peak as high as the bore's, the flow there is held back and
// the sound has a dip; between the dips, formants. Moving the tongue moves them: the "wow-wow", the whole art of
// the drone. The bore's own peaks are not harmonic (here 1 : 2.2 : 3.5 : 4.9…): overblown, the lips jump to the
// second, the toot. The mouth is the jaw harp's tract model (jawharp.js Tract: 44 sections, soft walls, the nose);
// the bore 1.4 m, narrow most of the way and flaring to its bell, with wall losses and the bell's radiation.
//
// Played like the jaw harp: a finger held down blows (the drone sounds while a finger is on the screen); where it is
// is the tongue (forward … back, up … down: the vowel); a new touch is a syllable (a soft push of breath that swells
// and falls away); tilted right
// blows harder (louder, brighter), left softer; the phone stood up tightens the lips (brighter) and, upright, the lips
// jump to the toot. The phone pumped towards and away from the face (the jaw harp's breath pump) is the diaphragm:
// a push out swells the drone, a pull in is the circular-breathing sniff (the drone sags on the cheeks' air, a
// sniff of noise, then the accent as the lungs take over again). Shaking growls (the voice under the drone, half its
// pitch).

import { Tract, velumOf } from './jawharp.js';

const RHO = 1.14e-3, C = 35000; // air, CGS (as jawharp.js)
const TABLE = 16384, MASK = TABLE - 1;
const SIN = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SIN[i] = Math.sin(2 * Math.PI * i / TABLE);
const DB = Math.LN10 / 20;

export const DIDJ = {
  /**
   * The bore: mouthpiece and bell diameters, cm; how it opens (x^flare); wall losses × the smooth tube's. A wide
   * steady cone, 1.6 m for D2, its peaks at 1 : 2.18 : 3.53 : 4.90 (the toot a ninth up; Fletcher's instruments:
   * 1 : 2.3–2.85 : 3.8–4.7). A bore narrow most of the way and flaring at the end had Fletcher's 1 : 2.67, but
   * its 2nd–4th harmonics fell between the peaks, 10–20 dB under recorded drones (2026-12-02, four CC recordings):
   * thin and nasal.
   */
  d0: 3.2, d1: 8, flare: 1.8, loss: 1.5, sections: 70,
  /**
   * The sound as a microphone by the bell hears it: the radiated flow × f^rad (1 = far off, rising 6 dB/oct; 0 = close
   * by). With 1 the drone's fundamental stood 25 dB under the recordings' against its 500 Hz – 1 kHz.
   */
  rad: 0,
  /** Harmonics summed (up to 0.45 of the sample rate). */
  harmonics: 72,
  /**
   * The lips' buzz: its slope, dB per octave, at a normal breath (closed about half of each cycle: pulses whose
   * harmonics fall about as 1/n², Fletcher); a harder breath and tighter lips make it brighter by these, per unit.
   */
  slopeDb: -10, breathSlopeDb: 2, lipsSlopeDb: 2.5, slopeMaxDb: -4,
  /**
   * Above kneeHz the buzz falls hiDb per octave at a normal breath, not slopeDb: the lips' edge rasps (recorded drones
   * keep 2–8 kHz at −10 … −17 dB against 500 Hz – 1 kHz; a steady −10 dB/oct left them at −20 … −44).
   */
  kneeHz: 800, hiDb: 0,
  /** …and only this much louder per dB/oct brighter (see loudnessAt). */
  brightDb: 0.5,
  /** Loudness per unit of breath (dB per doubling), and the level at a normal breath, dB under full scale. */
  breathDb: 6, levelDb: -16,
  /** Blowing starts in this, s; stops in this. */
  onS: 0.035, offS: 0.06,
  /** The tongue follows the finger this quickly, s (a didgeridoo player's tongue is fast: rhythms at 1/32 and quicker). */
  tongueS: 0.01,
  /**
   * The mouth seen from the lips: the lips' opening the tract model is given (they buzz into the mouthpiece), and
   * the glottis (0 shut … 1 open): players keep it nearly shut, or the mouth's peaks, the formants, are weak
   * (Tarnopolsky et al. 2005).
   */
  lips: 0.55, glottis: 0.12,
  /**
   * The mouth's impedance against the bore's, × the model's: at 1 the tongue moved the harmonics 3–20 by 12 dB on
   * average, at 2 by 14 (beyond a real player's mouth, but the wow-wow is the point).
   */
  mouthX: 2,
  /**
   * A new touch is a syllable (owner, 2026-12-02: "the didgeridoo is played by singing syllables into it, each with
   * an attack and a fall, in a pattern; ours was a hum with no beginnings or edges"): a push of breath, this much
   * more breath, swelling in accentOnS and falling away in accentS, sung, soft. A consonant first (the tongue
   * stopping the drone for 20 ms, −24 dB, and a burst of noise as it let go) clicked hard, as the jaw harp's plucks
   * over again (owner, the same day: "in the track the attack is much softer").
   */
  accent: 0.8, accentS: 0.14, accentOnS: 0.035,
  /** The breath set by the tilt (or a take's frames, a step every 1/64) is followed this smoothly, s: a step clicked. */
  breathS: 0.02,
  /** The toot: the lips tightened past tootOn (frame tiltY) jump to the bore's 2nd peak, back under tootOff; the glide, s. */
  tootOn: 0.9, tootOff: 0.8, tootS: 0.03, tootDb: -2,
  /** The pump (c.blow, normal breaths): out swells the breath by this per breath; in past sniffAt is the sniff. */
  pumpOut: 0.6, sniffAt: 0.35, sniffDb: -9, sniffDarkDb: -4, sniffNoiseDb: -20, sniffBack: 0.7,
  /** Growl by shaking: the voice at half the drone, amplitude modulation this deep at full shake. */
  growl: 0.7,
  /** The breath's own noise, dB under the drone at a normal breath. */
  noiseDb: -38,
  /** Under this (dB) and not blown, it sleeps. */
  silentDb: -90,
};

/**
 * Each didgeridoo's own over DIDJ's: E♭2 rough inside (termite-eaten), its walls losing 6 × a smooth tube's, and heard
 * from across the room (rad 1: the bass not lifted as by the bell, and no rasp above the knee): darker and lighter, nearer Aphex Twin's
 * "Digeridoo" (whose drone is synthesized: its fundamental 17 dB under a didgeridoo heard by the bell, its 1–4 kHz 4–7 dB under smooth walls').
 */
export const BORES = { HARP_DIDJ: {}, HARP_DIDJ_EB: { loss: 6, rad: 1, hiDb: -10 } };

/** The bore's input impedance and |U at the bell / U in| at `freqs`, for a cone of length L cm. */
export function boreAt(L, freqs, B = DIDJ) {
  const n = B.sections, zr = new Float64Array(freqs.length), zi = new Float64Array(freqs.length), t = new Float64Array(freqs.length);
  freqs.forEach((f, i) => {
    const w = 2 * Math.PI * f, r1 = B.d1 / 2, Z1 = RHO * C / (Math.PI * r1 * r1), ka = w / C * r1;
    let pR = Z1 * 0.25 * ka * ka, pI = Z1 * 0.61 * ka, uR = 1, uI = 0; // the bell: unflanged radiation, U = 1 there
    for (let s = n - 1; s >= 0; s--) {
      const x = (s + 0.5) / n, r = (B.d0 + (B.d1 - B.d0) * Math.pow(x, B.flare)) / 2, Z0 = RHO * C / (Math.PI * r * r), l = L / n;
      const al = B.loss * 2.96e-5 / r * Math.sqrt(f) * l, kl = w / C * l;
      const chR = Math.cosh(al) * Math.cos(kl), chI = Math.sinh(al) * Math.sin(kl), shR = Math.sinh(al) * Math.cos(kl), shI = Math.cosh(al) * Math.sin(kl);
      const npR = chR * pR - chI * pI + Z0 * (shR * uR - shI * uI), npI = chR * pI + chI * pR + Z0 * (shR * uI + shI * uR);
      const nuR = (shR * pR - shI * pI) / Z0 + chR * uR - chI * uI, nuI = (shR * pI + shI * pR) / Z0 + chR * uI + chI * uR;
      pR = npR; pI = npI; uR = nuR; uI = nuI;
    }
    const q = uR * uR + uI * uI;
    zr[i] = (pR * uR + pI * uI) / q; zi[i] = (pI * uR - pR * uI) / q; t[i] = 1 / Math.sqrt(q);
  });
  return { zr, zi, t };
}

/** The bore's impedance peaks under `top` Hz for length L, lowest first. */
export function borePeaks(L, top = 400, B = DIDJ) {
  const fs = []; for (let f = 20; f <= top; f += 0.25) fs.push(f);
  const { zr, zi } = boreAt(L, fs, B), m = fs.map((_, i) => Math.hypot(zr[i], zi[i])), out = [];
  for (let i = 1; i < m.length - 1; i++) if (m[i] > m[i - 1] && m[i] >= m[i + 1]) out.push(fs[i]);
  return out;
}

/** The length (cm) whose lowest peak is at f0. */
export function boreLength(f0, B = DIDJ) {
  let L = 140 * 89 / f0;
  for (let k = 0; k < 6; k++) L *= borePeaks(L, f0 * 1.6, B)[0] / f0;
  return L;
}

/**
 * How many dB to add to harmonics shaped `shape` (dB) at lips' slope `slope` (dB/oct) so their power is what the
 * normal slope gives, + DIDJ.brightDb per dB/oct brighter. A brighter buzz pushed every upper harmonic up and the
 * whole by 20 dB and more (it clipped); a player's harder, brighter tone is only a little louder.
 */
export function loudnessAt(shape, oct, K, slope, normal) {
  let p = 0, q = 0;
  for (let k = 0; k < K; k++) { p += Math.exp((shape[k] + slope * oct[k]) * 2 * DB); q += Math.exp((shape[k] + normal * oct[k]) * 2 * DB); }
  return 10 * Math.log10(q / p) + DIDJ.brightDb * (slope - normal);
}

/**
 * The bore's numbers by (f0, bore): every voice (each track's and the live one) builds both didgeridoos; worked out
 * once, not ten times (37 ms each on a desktop, seconds on a phone at start).
 */
const BORE_CACHE = new Map();
function boreFor(f0, B, harmonics, sr) {
  const key = `${f0}|${sr}|${B.d0}|${B.d1}|${B.flare}|${B.loss}`;
  let v = BORE_CACHE.get(key);
  if (!v) {
    const L = boreLength(f0, B), tootHz = borePeaks(L, f0 * 4, B)[1];
    const at = (f, K) => { const n = Math.max(1, Math.min(K, Math.floor(0.45 * sr / f))); return boreAt(L, Array.from({ length: n }, (_, k) => (k + 1) * f), B); };
    v = { L, tootHz, drone: at(f0, harmonics), toot: at(tootHz, Math.ceil(harmonics / 2)) };
    BORE_CACHE.set(key, v);
  }
  return v;
}

/** One set of harmonics on a fundamental: their frequencies, the bore there, the mouth model there, the state of the oscillators. */
class Bank {
  constructor(sr, f, K, B, bore) {
    const top = 0.45 * sr, n = Math.max(1, Math.min(K, Math.floor(top / f)));
    this.K = n; this.f = f;
    this.freqs = Array.from({ length: n }, (_, k) => (k + 1) * f);
    this.bore = bore; this.rad = B.rad ?? DIDJ.rad; this.hiDb = B.hiDb ?? DIDJ.hiDb; this.mouthX = B.mouthX ?? DIDJ.mouthX;
    // the mouth's effect matters up to ~3.5 kHz (jawharp.js TRACT_TOP_HZ); above it the last one is kept
    this.nT = Math.max(1, this.freqs.filter((x) => x <= 3500).length);
    this.tract = new Tract(this.freqs.slice(0, this.nT));
    this.gainDb = new Float32Array(this.nT);
    this.shape = new Float64Array(n); // dB per harmonic from the mouth and bore, without the lips' slope
    this.amp = new Float32Array(n); this.target = new Float32Array(n);
    this.phase = Float64Array.from({ length: n }, (_, k) => ((k * 0.618034) % 1) * TABLE);
    this.inc = Float64Array.from(this.freqs, (x) => x * TABLE / sr);
    this.oct = Float64Array.from({ length: n }, (_, k) => Math.log2(k + 1));
  }

  /** The mouth with the tongue at (x, y): the flow over both impedances, carried to the bell and radiated. */
  mouth(x, y, glottis, lips) {
    const { tract, bore, freqs, shape, nT, K } = this;
    tract.gainDb(x, y, glottis, velumOf(x, y), lips, this.gainDb, 0);
    for (let k = 0; k < K; k++) {
      const j = k < nT ? k : nT - 1;
      const zr = bore.zr[k] + this.mouthX * tract.zr[j], zi = bore.zi[k] + this.mouthX * tract.zi[j];
      // + the knee: above it the buzz falls hiDb/oct, not slopeDb (the slope is added later, the same for all)
      const over = Math.max(0, this.oct[k] - Math.log2(DIDJ.kneeHz / this.f));
      shape[k] = 20 * Math.log10(bore.t[k] * Math.pow(freqs[k], this.rad) / Math.hypot(zr, zi) + 1e-12) + (this.hiDb - DIDJ.slopeDb) * over;
    }
  }
}

export class Didj {
  constructor(sr, f0 = 73.42, bore = {}) {
    this.sr = sr; this.fx = 'didj';
    this.f0 = f0;
    const B = this.B = { ...DIDJ, ...bore };
    const tube = boreFor(f0, B, DIDJ.harmonics, sr);
    this.L = tube.L; this.tootHz = tube.tootHz;
    this.drone = new Bank(sr, f0, DIDJ.harmonics, B, tube.drone);
    this.toot = new Bank(sr, this.tootHz, Math.ceil(DIDJ.harmonics / 2), B, tube.toot);
    // a reference so a normal breath with the tongue at rest peaks near levelDb
    this.drone.mouth(0.5, 0.5, DIDJ.glottis, DIDJ.lips);
    const peak = (b) => Math.max(...Array.from(b.shape, (v, k) => v + DIDJ.slopeDb * b.oct[k]));
    this.ref = peak(this.drone);
    this.toot.mouth(0.5, 0.5, DIDJ.glottis, DIDJ.lips);
    this.tootRef = peak(this.toot);
    this.buf = new Float32Array(4096);
    this.blowing = 0; this.tooting = 0; this.tootOn = false;
    this.accent = 0; this.accentTo = 0; this.pending = false; this.base = 1; this.vel = 1; this.since = 1e9;
    this.sniff = 0; this.sniffing = false; this.afterSniff = 0;
    this.growlPh = 0; this.growlAmt = 0;
    this.n1 = 0; this.n2 = 0; this.seed = 22222;
    this.level = -200; this.slept = true; this.block = 0;
    // what the worklet and the screen read off a jaw harp
    this.tonguePos = 0.5; this.tongueH = 0.5; this.tip = 0; this.lips = 0.5;
    this.flow = 0; this.oralFlow = 0; this.swing = 0; this.strength = 1; this.blow = 0; this.breath = 0;
    /** For the screen: [blowing 0 … 1, level dB, the breath 0 … 2.5, toot 0 … 1, sniff 0 … 1, growl 0 … 1, drone Hz, toot Hz]. */
    this.didjNow = [0, -99, 0, 0, 0, 0, f0, this.tootHz];
  }

  rand() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296 - 0.5; }

  /** A touch: a push of breath (an accent), `vel` 1 = middling. The tongue goes where the finger is (c.tension, c.bend). */
  hit(tune, vel) { this.pending = true; this.vel = Math.max(0.3, Math.min(2.5, vel || 1)); return false; }
  /** The finger's slide, told a moment later: a quicker one pushes harder. */
  pluckShape(dir, strength) { if (strength > 0 && this.since < 0.3 && strength > this.vel) { this.accentTo = Math.max(this.accentTo, this.accent) + DIDJ.accent * (strength - this.vel); this.vel = strength; } }
  pluckDir() {}

  render(l, r, n, c, gain) {
    const D = DIDJ, sr = this.sr, dt = n / sr;
    const blowTo = c.held ? 1 : 0;
    if (!c.held && this.blowing < 1e-4 && !this.pending) {
      if (!this.slept) { this.drone.amp.fill(0); this.toot.amp.fill(0); this.slept = true; }
      this.flow = this.oralFlow = this.swing = 0; this.didjNow[0] = 0;
      return;
    }
    this.slept = false;
    this.since += dt;
    if (this.pending) {
      this.pending = false; this.since = 0;
      this.strength = this.vel;
      this.accentTo = Math.max(this.accentTo, this.accent) + D.accent * this.vel;
    }
    this.blowing += (blowTo - this.blowing) * (1 - Math.exp(-dt / (blowTo > this.blowing ? D.onS : D.offS)));
    // the push rises quickly to where the touch sent it, and dies away
    if (this.accentTo > this.accent) { this.accent += (this.accentTo - this.accent) * (1 - Math.exp(-dt / D.accentOnS)); if (this.accentTo - this.accent < 0.02) this.accentTo = 0; }
    else { this.accentTo = 0; this.accent *= Math.exp(-dt / D.accentS); }

    // the tongue, quick; the lips' tension from the phone stood up
    const follow = 1 - Math.exp(-dt / D.tongueS);
    if (c.held) { this.tonguePos += (c.tension - this.tonguePos) * follow; this.tongueH += (c.bend - this.tongueH) * follow; }
    const tight = Math.min(1, Math.max(0, c.tiltY));
    this.lips = 0.8 - 0.5 * tight; // drawn: tight lips are narrow
    if (!this.tootOn && tight >= D.tootOn) this.tootOn = true; else if (this.tootOn && tight < D.tootOff) this.tootOn = false;
    this.tooting += ((this.tootOn ? 1 : 0) - this.tooting) * (1 - Math.exp(-dt / D.tootS));

    // the breath: the tilt sets it (left softer, right harder), the pump swells it or sniffs, a touch pushes it
    this.base += (Math.min(2.5, Math.max(0.15, 1 + 1.5 * (c.tiltX || 0))) - this.base) * (1 - Math.exp(-dt / D.breathS));
    const base = this.base;
    const pump = c.blowOn ? c.blow : 0; // + in, − out (normal breaths)
    const wasSniff = this.sniffing;
    this.sniffing = pump > D.sniffAt;
    if (wasSniff && !this.sniffing) this.accentTo = Math.max(this.accentTo, this.accent) + D.sniffBack; // the lungs take over again: the accent after the sniff
    this.sniff += ((this.sniffing ? 1 : 0) - this.sniff) * (1 - Math.exp(-dt / 0.02));
    const push = Math.max(0, -pump) * D.pumpOut;
    const breath = (base + push) * (1 + this.accent);
    this.breath = breath; this.blow = -pump;
    this.flow = this.oralFlow = -0.3 * breath * this.blowing; // out
    this.growlAmt += (Math.min(1, 2 * (c.shake || 0)) - this.growlAmt) * (1 - Math.exp(-dt / 0.03));

    // the mouth: every other block (the tongue's quickest moves are ~50 ms)
    if (this.block++ % 2 === 0 || this.since === 0) {
      this.drone.mouth(this.tonguePos, this.tongueH, D.glottis, D.lips);
      if (this.tooting > 0.001) this.toot.mouth(this.tonguePos, this.tongueH, D.glottis, D.lips);
    }
    const slope = Math.min(D.slopeMaxDb, D.slopeDb + D.breathSlopeDb * (breath - 1) + D.lipsSlopeDb * tight + D.sniffDarkDb * this.sniff);
    const loud = D.levelDb + D.breathDb * Math.log2(Math.max(0.05, breath)) + D.sniffDb * this.sniff;
    const on = 20 * Math.log10(Math.max(1e-5, this.blowing));
    this.level = loud + on;
    this.swing = Math.min(1, this.blowing * Math.min(1, breath / 1.5));

    const buf = this.buf;
    for (let i = 0; i < n; i++) buf[i] = 0;
    const tw = this.tooting;
    this.sum(this.drone, loud + on + 20 * Math.log10(Math.max(1e-4, 1 - tw)) - this.ref, slope, n);
    if (tw > 0.001) this.sum(this.toot, loud + on + D.tootDb + 20 * Math.log10(tw) - this.tootRef, slope, n);

    // growl: the voice under the drone at half its pitch, as amplitude modulation; the breath's noise; the sniff's
    const g = D.growl * this.growlAmt, wg = 2 * Math.PI * (this.f0 / 2) / sr;
    const nAmp = Math.exp((loud + on + D.noiseDb) * DB) * 4, sAmp = Math.exp((D.levelDb + D.sniffNoiseDb) * DB) * 4 * this.sniff;
    const out = gain * 3;
    let lv = 0;
    for (let i = 0; i < n; i++) {
      let x = buf[i];
      if (g > 0.001) { this.growlPh += wg; x *= 1 - g * 0.5 * (1 - Math.cos(this.growlPh)); }
      // two one-pole filters make a soft band of noise round 1–3 kHz
      const w = this.rand();
      this.n1 += 0.35 * (w - this.n1); this.n2 += 0.08 * (this.n1 - this.n2);
      x += (nAmp + sAmp) * (this.n1 - this.n2);
      x *= out;
      // a hard push on a toot may reach full scale: over 0.6 it bends softly towards 1
      if (x > 0.6) x = 0.6 + 0.4 * Math.tanh((x - 0.6) / 0.4); else if (x < -0.6) x = -0.6 - 0.4 * Math.tanh((-x - 0.6) / 0.4);
      l[i] += x; r[i] += x;
      const a = x < 0 ? -x : x; if (a > lv) lv = a;
    }
    if (this.growlPh > 1e6) this.growlPh %= 2 * Math.PI;
    const now = this.didjNow;
    now[0] = this.blowing; now[1] = this.level; now[2] = breath; now[3] = tw; now[4] = this.sniff; now[5] = this.growlAmt;
  }

  /** Adds a bank's harmonics into buf: each at its mouth-and-bore shape, the lips' slope and the level, gliding over the block. */
  sum(bank, levelDb, slope, n) {
    const { K, shape, oct, amp, target, phase, inc } = bank, buf = this.buf;
    // brighter is not much louder: the power is what the same mouth gives at the normal slope, +brightDb per dB/oct
    const norm = loudnessAt(shape, oct, K, slope, DIDJ.slopeDb);
    let loudest = 0;
    for (let k = 0; k < K; k++) {
      const a = target[k] = Math.exp((levelDb + norm + shape[k] + slope * oct[k]) * DB);
      if (a > loudest) loudest = a;
    }
    const floor = loudest * 3e-4;
    for (let k = 0; k < K; k++) {
      const a0 = amp[k], a1 = target[k] < floor ? 0 : target[k], step = inc[k];
      amp[k] = a1;
      let ph = phase[k];
      if (a0 === 0 && a1 === 0) { phase[k] = (ph + step * n) % TABLE; continue; }
      const da = (a1 - a0) / n;
      let a = a0;
      for (let i = 0; i < n; i++) { ph += step; a += da; buf[i] += a * SIN[(ph | 0) & MASK]; }
      phase[k] = ph % TABLE;
    }
  }
}
