// Jaw harp: a reed whose harmonics are shaped by the player's mouth. A real-time version of the
// "Arpa virtual" model (arpadeboca.es; vargan-shop lab/virtual/synth.js is the reference): the mouth is
// a tube of 44 sections from the throat to the lips, with the windpipe behind it and the nose as a side
// branch; how easily the tube lets each harmonic through is that harmonic's loudness. The reed's own
// spectrum, its decay, the click of a pluck and the timbre right after it are measured from a recording
// (jawharp-data.js, built by tools/make-jawharp.mjs).
//
// What the player controls (Voice passes a frame's fields in Ctl):
//   a touch      → a pluck (hit());
//   tension/bend → where the tongue is: back … forward, low … high (the finger's x and y on the field);
//   tiltY        → lips: flat phone = open, upright = nearly closed;
//   tiltX        → how hard the player breathes through the harp: left = weaker, right = stronger;
//   sway         → the tip of the tongue: sideways jolts lift it to the teeth or drop it (louder/softer, another colour);
//   shake        → the breath trembles; a pluck while the phone shakes is stronger. The tilt picks which
//                  trembles: the tongue's tip only with tiltX above 0 (in full from +0.3), the breath up to +0.2.
// Breathing itself is automatic: steady in and out, with the flow of the recording.
import { HARP, REEDS } from './jawharp-data.js';
export { HARP, REEDS };

const RHO = 1.14e-3, C = 35000; // air: g/cm³, cm/s

// ---- the tube ----

export const TRACT_N = 44;
const TRACT_L = 17;
const DX = TRACT_L / TRACT_N;
/** The nose branches off 9 cm from the lips. */
export const NOSE_K = Math.round((TRACT_L - 9) / DX);
const GLOTTIS_L = 0.3, VELUM_L = 1;
const GLOTTIS_MAX = 1.5, TRACHEA_L = 12, TRACHEA_A = 2.5, LUNGS_A = 10, VELUM_MAX = 1.2, NOSE_L = 11, NOSE_A = 2, NOSTRIL_A = 1;
const WALL = HARP.wallLoss;
/** The tongue's curve: Pink Trombone's ("tongue") or a cavity behind a narrow passage. */
const SHAPE = HARP.tractShape === 'tongue' ? { off: 1.7, end: 39 } : { off: 0, end: 33 };
/** The mouth resonances above this follow the last harmonic below it (the reference's grid ends here). */
const TRACT_TOP_HZ = 3500;

/** Where the tip of the tongue meets the teeth (section) and the gap it leaves when fully up, cm. */
const TIP_K = 38, TIP_MIN_CM = 0.35, TIP_ROUND = 2.5;
/**
 * The tongue against the lowered soft palate: gaps under FROM narrow, and at AT or less (this tube's highest
 * tongue leaves 0.66 cm) the way is shut to GAP, which is as closed as the shut glottis.
 */
const SEAL_FROM_CM = 1.5, SEAL_AT_CM = 0.7, SEAL_GAP_CM = 0.06;
/** Diameters of the 44 sections, cm, throat first (areas() of the reference, before π·(d/2)²). */
export function diameters(tonguePos, tongueH, lips, d = new Float64Array(TRACT_N), tip = 0) {
  for (let i = 0; i < TRACT_N; i++) d[i] = (i < 7 ? 0.6 : i < 12 ? 1.1 : 1.5) * 2;
  const ti = 12.9 + tonguePos * (29.3 - 12.9);
  const td = 3.5 - tongueH * (3.5 - 2.05);
  const fd = 2 + (td - 2) / 1.5;
  for (let k = 10; k < SHAPE.end; k++) {
    let curve = (1.5 - fd + SHAPE.off) * Math.cos(1.1 * Math.PI * (ti - k) / (32 - 10));
    if (k === 10 || k === 31) curve *= 0.8;
    if (k === 9 || k === 32) curve *= 0.94;
    d[k] = Math.max(0.15, 1.5 - curve) * 2;
  }
  // The back of a raised tongue meets the lowered soft palate and shuts the mouth off from the throat: the
  // reed then works on the front of the mouth alone, a small closed cavity. `seal` is how far the palate is
  // down (velumOf: tongue back and up); with it the tongue's narrow place closes to a hair's breadth. A high
  // tongue further forward (as for "i") leaves its gap open: it does not reach the soft palate.
  const seal = velumOf(tonguePos, tongueH);
  if (seal > 0) {
    for (let k = 10; k < SHAPE.end; k++) {
      if (d[k] >= SEAL_FROM_CM) continue;
      const shut = SEAL_GAP_CM + (Math.max(d[k], SEAL_AT_CM) - SEAL_AT_CM) / (SEAL_FROM_CM - SEAL_AT_CM) * (SEAL_FROM_CM - SEAL_GAP_CM);
      d[k] += (shut - d[k]) * seal;
    }
  }
  // The tip stretches out of the tongue: from the top of its hump a ridge reaches forward, toward the teeth,
  // closing in on the palate as it goes. `tip` is how far it has got (1 = at the teeth, a 0.35 cm gap left).
  if (tip > 0 && ti < TIP_K) {
    const dh = d[Math.min(SHAPE.end - 1, Math.max(10, Math.round(ti)))];
    const reach = ti + tip * (TIP_K - ti);
    for (let k = Math.ceil(ti); k <= reach + TIP_ROUND && k < TRACT_N - 3; k++) {
      const u = Math.min(k, reach) - ti, ridge = dh + (TIP_MIN_CM - dh) * u / (TIP_K - ti);
      // the ridge's end is round, not a corner: it falls away over 2 · TIP_ROUND sections
      const e = Math.min(1, Math.max(0, (reach + TIP_ROUND - k) / (2 * TIP_ROUND))), edge = e * e * (3 - 2 * e);
      if (d[k] > ridge) d[k] += (ridge - d[k]) * edge;
    }
  }
  for (let i = TRACT_N - 3; i < TRACT_N; i++) d[i] = 0.4 + lips * 3.2;
  return d;
}

/** The glottis opens with the airflow (at rest it is ajar): you can only breathe through an open one. */
export const throatOf = (flow) => Math.min(1, 0.4 + 0.6 * Math.abs(flow) / 0.3);
/** The soft palate lets air into the nose when the tongue goes back and up. */
export const velumOf = (tonguePos, tongueH) => Math.min(1, Math.max(0, ((1 - tonguePos) * tongueH - 0.35) / 0.4));
/** Lips from the phone's lift: flat = open, upright = nearly closed. */
/**
 * The lips from the phone's lie (`tiltY`: 0 flat … 1 upright): flat opens them, upright nearly closes them. The cat's
 * purr the other way round (`upside`; owner, 2026-11-28): lying, the mouth is shut and it purrs; held up, it opens.
 */
export const lipsOf = (tiltY, upside = false) => {
  const y = Math.min(1, Math.max(0, tiltY));
  return upside ? 0.2 + 0.6 * y : 0.8 - 0.6 * y;
};
/**
 * The tip of the tongue from the phone's sideways jolts (`sway`, −1 … 1: left … right). At rest it is in:
 * the tongue looks and sounds as without it. A jolt to either side sends it out toward the teeth, and it
 * comes back when the phone is still; shaking left-right makes it flutter. A still hand's small tremor
 * (under 0.15 of the full swing) does nothing.
 */
export const tipOf = (sway) => Math.min(1, Math.max(0, (Math.abs(sway) - 0.15) / 0.85));
/**
 * The tilt also picks what the phone's shaking does. The tip of the tongue answers the jolts only with the
 * phone tilted to the right (plus), the more the further: nothing at level, in full from +TIP_FULL on (owner,
 * 2026-11-26: it came on too often, and at once in full; 2026-11-27: to the right, not the left — Android had
 * its signs turned until a96b65e, so the owner had played it on the right). The breath trembles down to
 * -TREMOR_BOTH and on; tilted past +TREMOR_BOTH it stops, fading out over TREMOR_FADE of tilt, so nothing snaps.
 */
const TREMOR_BOTH = 0.2, TREMOR_FADE = 0.05, TIP_FULL = 0.3;
export const tipShare = (tiltX) => Math.min(1, Math.max(0, tiltX / TIP_FULL));
export const breathShare = (tiltX) => Math.min(1, Math.max(0, (TREMOR_BOTH + TREMOR_FADE - tiltX) / TREMOR_FADE));
/** Breath strength from the left/right tilt: 0 (left) … 1 (level) … 2.5 (right). */
export const breathOf = (tiltX) => Math.min(2.5, Math.max(0, 1 + 1.5 * tiltX));

// ---- the cheeks (2026-11-28, owner: "with cheeks it sounds better"): what Chimera's vocal tract does that ours did not ----
/** A section's area from its width d, cm: Chimera's oral law α·d^1.4, scaled to meet a circle's at 3 cm. */
const AREA_REF_CM = 3, AREA_BETA = 1.4;
export const areaOf = (d) => Math.PI / 4 * AREA_REF_CM ** 2 * (d / AREA_REF_CM) ** AREA_BETA;
/** Soft walls (Chimera WALL_SOFT, CGS per cm² of wall) and its perimeter factor (pharynx 1.25, mouth 1.5). */
const WALL_SOFT = { m: 1.5, r: 1600, k: 3e5 }, WALL_PERIM = 1.4;
/** Closed lips push forward: the lip sections grow by this share of their length (0.8 of 1.16 cm). */
const LIP_PROT = 0.7;

/** Input impedance of the tube at fixed frequencies; gain = how easily the reed's air gets in, dB. */
export class Tract {
  constructor(freqs) {
    const n = this.n = freqs.length;
    this.w = new Float64Array(n); this.cy = new Float64Array(n); this.sy = new Float64Array(n); this.sq = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.w[i] = 2 * Math.PI * freqs[i];
      this.cy[i] = Math.cos(this.w[i] * DX / C);
      this.sy[i] = Math.sin(this.w[i] * DX / C);
      this.sq[i] = Math.sqrt(freqs[i]);
    }
    this.zr = new Float64Array(n); this.zi = new Float64Array(n);
    this.vr = new Float64Array(n); this.vi = new Float64Array(n);
    this.d = new Float64Array(TRACT_N);
    this.lips = 0.5;
    this.ywr = new Float64Array(n); this.ywi = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const b = this.w[i] * WALL_SOFT.m - WALL_SOFT.k / this.w[i], q = WALL_SOFT.r * WALL_SOFT.r + b * b;
      this.ywr[i] = WALL_SOFT.r / q; this.ywi[i] = -b / q;
    }
    // phase across the two short passages whose width changes: the glottis (0.3 cm) and the way into the nose (1 cm)
    this.gc = Float64Array.from(this.w, (w) => Math.cos(w * GLOTTIS_L / C)); this.gs = Float64Array.from(this.w, (w) => Math.sin(w * GLOTTIS_L / C));
    this.nc = Float64Array.from(this.w, (w) => Math.cos(w * VELUM_L / C)); this.ns = Float64Array.from(this.w, (w) => Math.sin(w * VELUM_L / C));
    // the windpipe ends in the lungs; the nose in the nostrils: neither depends on the player
    this.trRe = new Float64Array(n).fill(RHO * C / LUNGS_A); this.trIm = new Float64Array(n);
    for (let s = 0; s < 12; s++) this.seg(TRACHEA_A, TRACHEA_L / 12, this.trRe, this.trIm);
    this.znRe = new Float64Array(n); this.znIm = new Float64Array(n);
    const rr = Math.sqrt(NOSTRIL_A / Math.PI), sN = RHO * C / NOSTRIL_A;
    for (let i = 0; i < n; i++) {
      const kr = this.w[i] / C * rr;
      this.znRe[i] = sN * 0.5 * kr * kr;
      this.znIm[i] = sN * 0.85 * kr;
    }
    for (let s = 0; s < 11; s++) this.seg(NOSE_A, NOSE_L / 11, this.znRe, this.znIm);
  }

  /**
   * One section of area `a` and length `l` in front of the load (zr, zi), with wall losses.
   * `cs`, `sn`: cos and sin of the phase across it, when precomputed (the audio thread passes them).
   */
  seg(a, l, zr, zi, cs, sn) {
    const { n, sq, w } = this;
    const Z0 = RHO * C / a, k = WALL * 2.96e-5 / Math.sqrt(a / Math.PI) * l;
    for (let i = 0; i < n; i++) {
      // the loss x is small (< 0.05): cosh and sinh by their series, exact to 1e-9
      const x = k * sq[i], x2 = x * x, chx = 1 + x2 / 2 + x2 * x2 / 24, shx = x * (1 + x2 / 6 + x2 * x2 / 120);
      const c = cs ? cs[i] : Math.cos(w[i] * l / C), s = sn ? sn[i] : Math.sin(w[i] * l / C);
      const chR = chx * c, chI = shx * s, shR = shx * c, shI = chx * s, zR = zr[i], zI = zi[i];
      const nR = chR * zR - chI * zI + Z0 * shR, nI = chR * zI + chI * zR + Z0 * shI;
      const dR = (shR * zR - shI * zI) / Z0 + chR, dI = (shR * zI + shI * zR) / Z0 + chI, q = dR * dR + dI * dI;
      zr[i] = (nR * dR + nI * dI) / q; zi[i] = (nI * dR - nR * dI) / q;
    }
  }

  /**
   * Sections from..to of the mouth. After Chimera's vocal tract ( github.com/jamesondh/chimera-vocal-synth, MIT): a section's
   * area follows A = α·d^1.4 (narrow places stay wider than a circle's), its walls give (mass, spring, damper), and
   * the closing lips push forward, so the lip sections grow longer.
   */
  chain(from, to, zr, zi) {
    const { n, cy, sy, sq, d, w, ywr, ywi } = this;
    for (let s = from; s < to; s++) {
      const lip = s >= TRACT_N - 3, a = lip ? Math.PI * d[s] * d[s] / 4 : areaOf(d[s]);
      const r = Math.sqrt(a / Math.PI), Z0 = RHO * C / a;
      const l = lip ? DX * (1 + LIP_PROT * (1 - this.lips)) : DX, k = WALL * 2.96e-5 / r * l;
      const S = WALL_PERIM * 2 * Math.PI * r * l;
      for (let i = 0; i < n; i++) {
        const x = k * sq[i], x2 = x * x, chx = 1 + x2 / 2 + x2 * x2 / 24, shx = x * (1 + x2 / 6 + x2 * x2 / 120);
        const c = lip ? Math.cos(w[i] * l / C) : cy[i], sn = lip ? Math.sin(w[i] * l / C) : sy[i];
        const chR = chx * c, chI = shx * sn, shR = shx * c, shI = chx * sn;
        let zR = zr[i], zI = zi[i];
        // the soft wall of this section, in parallel: Z / (1 + Z·Y)
        const yr = S * ywr[i], yi = S * ywi[i], eR = 1 + zR * yr - zI * yi, eI = zR * yi + zI * yr, ee = eR * eR + eI * eI;
        const wR = (zR * eR + zI * eI) / ee, wI = (zI * eR - zR * eI) / ee;
        zR = wR; zI = wI;
        const nR = chR * zR - chI * zI + Z0 * shR, nI = chR * zI + chI * zR + Z0 * shI;
        const dR = (shR * zR - shI * zI) / Z0 + chR, dI = (shR * zI + shI * zR) / Z0 + chI, q = dR * dR + dI * dI;
        zr[i] = (nR * dR + nI * dI) / q; zi[i] = (nI * dR - nR * dI) / q;
      }
    }
  }

  gainDb(tonguePos, tongueH, throat, velum, lips, out, tip = 0) {
    const { n, zr, zi, vr, vi } = this;
    diameters(tonguePos, tongueH, lips, this.d, tip);
    this.lips = lips;
    zr.set(this.trRe); zi.set(this.trIm);
    this.seg(0.005 + GLOTTIS_MAX * throat, GLOTTIS_L, zr, zi, this.gc, this.gs);
    this.chain(0, NOSE_K, zr, zi);
    vr.set(this.znRe); vi.set(this.znIm);
    this.seg(0.005 + VELUM_MAX * velum, VELUM_L, vr, vi, this.nc, this.ns);
    for (let i = 0; i < n; i++) { // the nose in parallel
      const aR = zr[i], aI = zi[i], bR = vr[i], bI = vi[i];
      const nR = aR * bR - aI * bI, nI = aR * bI + aI * bR, dR = aR + bR, dI = aI + bI, q = dR * dR + dI * dI;
      zr[i] = (nR * dR + nI * dI) / q; zi[i] = (nI * dR - nR * dI) / q;
    }
    this.chain(NOSE_K, TRACT_N, zr, zi);
    // as loud on average as the tube before the cheeks at the same lips (the soft walls and longer lips took 1…6 dB), so an
    // A/B compares the colour, not the level
    const level = 1 + 6.13 * (0.8 - lips);
    for (let i = 0; i < n; i++) out[i] = level - 10 * Math.log10(zr[i] * zr[i] + zi[i] * zi[i] + 1e-18);
    return out;
  }
}

// ---- the instrument ----

const TABLE = 16384, MASK = TABLE - 1;
const SIN = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SIN[i] = Math.sin(2 * Math.PI * i / TABLE);
const DB = Math.LN10 / 20; // 10^(x/20) == exp(x * DB)

/** Above the knee the level bends softly toward the ceiling: the reed cannot swing wider than its frame. */
const softClip = (x, knee, max) => (x <= knee ? x : knee + (max - knee) * Math.tanh((x - knee) / (max - knee)));

/** Normal breathing through the harp, l/s, and how long one breath in (or out) lasts. */
const FLOW_LPS = 0.22;
const BREATH_HALF_S = 1.4;
/**
 * The breath trembles in sixteenths of the tempo (6.7 Hz at 100 bpm), strongest on each sixteenth of the loop:
 * the shaking then pulses with the drums. At a fixed 7 Hz the player followed the tremble instead of the beat.
 */
const TREMBLE_PER_BEAT = 4;
/**
 * The breath led by hand (Ctl.blow, a mouse moved up and down behind the throat): it takes the place of the
 * steady in-and-out, within what lungs can do: no more than BLOW_MAX normal breaths of flow, and the flow
 * follows the hand over BLOW_LAG_S, as a chest does (no instant turns). Let go, the harp's own breathing
 * comes back over BLOW_BACK_S, going on the way the hand left it.
 */
const BLOW_MAX = 3, BLOW_LAG_S = 0.06, BLOW_ON_S = 0.05, BLOW_BACK_S = 0.4;
/**
 * The "blown" harp (the owner's own instrument, recorded 2026-11-25: plucks with a breath in, harder and
 * harder, then with a breath out): the breath is not the same both ways. Breathing in brakes the reed, the
 * more the harder: a strong breath in kills the ring in under half a second. Breathing out feeds it: a light
 * breath out only slows the decay, from about 0.8 of a normal breath the ring stops falling, and a strong one
 * makes it grow into a steady hum (up to BLOWN_HUM_DB under a pluck). Decay rates, dB/s, for a breath of
 * r normal ones through the mouth: in  freeDecay + IN[0] r + IN[1] r²,  out  freeDecay − OUT[0] r − OUT[1] r².
 * It only feeds a reed that already swings: a silent one is not started by breath alone.
 */
const BLOWN_IN = [8, 9], BLOWN_OUT = [10, 8], BLOWN_HUM_DB = -4;
/**
 * A blown harp of our own (`blown: 'both'`; owner, 2026-12-02: "for playing this fast it is natural to pluck both
 * ways in turn; a reed that a breath within some range stops either way, and beyond it drives"): the breath's size
 * matters, not its way. Under `free` normal breaths it rings as an unblown one; from there to `feedAt` it is stopped,
 * the more the stronger, up to `dampDbS` dB/s by `free + dampRise` (a pluck then dies within its 16th at 146 bpm),
 * and the breath does not lift its level (on the recorded blown harp braking with a breath in at most ~84 dB/s, and
 * the breath itself lifted the level as much: no use for fast playing); from `feedAt` on the breath drives it, as a
 * breath out feeds the recorded one from `feedFrom` normal breaths.
 */
const BOTH = { free: 0.15, dampRise: 0.5, dampDbS: 150, feedAt: 1.5, feedFrom: 0.8 };
/**
 * A heavier reed wants less breath to keep going, a lighter one more: the breath that feeds or brakes a
 * blown harp counts as (C2 / its note)^BLOWN_NOTE of itself (F1: 1.36 times, G2: 0.74; C2 as recorded).
 * How long the reed rings by itself matters too, with no constant for it: a reed that dies sooner needs
 * more breath to stop falling (0.79 of a normal breath for a 13 dB/s reed at C2, 1.08 for a 20 dB/s one).
 */
const BLOWN_NOTE = 0.75, BLOWN_REF_HZ = 65.5956;
/**
 * The tip of the tongue pressed to the teeth shuts the mouth off: the tiny space left behind the reed has no
 * air to move, and the whole sound drops, not only its colour. The tube as a filter does not know this (the
 * reed is a source of fixed strength there), so it is added: the owner's recording of 2026-11-26 (open mouth,
 * tip pressed, both in turn, a vibrato with the tip) has a pluck with the tip pressed 13–15 dB under an open
 * one, the middle (0.3–2 kHz) down 13–25 dB, the top above 2 kHz as it was or louder; "almost pressed" is
 * still loud. The tube with its tip lowers the middle but lifts the top by 12–17 dB (the small chamber at the
 * teeth rings at 3.4 kHz), so the whole hardly drops. SEAL_DB is the rest: on every harmonic up to SEAL_F[0]
 * Hz, less above it (down to SEAL_TOP of it from SEAL_F[1] on), and only over the last quarter of the tip's
 * way (from SEAL_FROM to 1). The same constants as in the lab's synth.js (sealDb).
 */
const SEAL_DB = 15, SEAL_F = [4000, 8000], SEAL_TOP = 0.4, SEAL_FROM = 0.75;
/**
 * The harp alone in a page (`shy`): every model there is a blown one, and the harp's own steady breathing (one
 * normal breath) kept them all humming, which confused players (owner, 2026-11-26). There the note decides
 * much more: the main reed stops falling at SHY_G1 of a normal breath at G1 (so the own breathing holds it
 * while it goes out, and F1 more so), at 1.02 at A1 and 1.48 at C2 (so it does not; a higher note wants the
 * breath led by hand), and never asks for more than SHY_MOST (G2 and up). SHY_FREE: the breath at which the
 * main reed (13 dB/s) stops falling when the breath counts in full.
 */
const SHY_G1 = 0.8, SHY_G1_HZ = 48.9994, SHY_NOTE = 2.1, SHY_MOST = 2.5, SHY_FREE = 0.7937;
/** The output's limiter: the block's peak is held to LIMIT (in the tanh's units), reached over LIMIT_RAMP samples. */
const LIMIT = 1.6, LIMIT_RAMP = 48, LIMIT_BACK_S = 0.05;
/** Below this level (dB against the recording's average) nothing is heard: the voice sleeps. */
const SILENT_DB = -75;
/** The mouth curve is recomputed every this many blocks (8 ms at 192 samples). */
const TRACT_EVERY = 2;
/**
 * The finger meets the reed before it lets go: the tone ducks by this much for DAMP_HOLD_S, then comes
 * back over DAMP_RISE_S. Without it a pluck on a ringing reed is only a click. (In the recording the
 * duck comes ~40 ms before the pluck; live, the touch is the first we hear of it.)
 */
const DAMP_DB = -14, DAMP_HOLD_S = 0.004, DAMP_RISE_S = 0.006;
/** The fitted timbre change after a pluck, scaled: below 600 Hz (the hum swells) and above (the top). */
const PLUCK_LOW = 0.5, PLUCK_TOP = -1.6;
/** A pluck's start stands this much above the level it settles to, and falls to it this fast. */
const PUNCH_DB = 6, PUNCH_S = 0.08;
/**
 * How long the tongue takes from one side of the field to the other, at its fastest: TONGUE_CROSS_S, plus up
 * to TONGUE_SLACK_S more, drawn anew at every pluck. No two moves take the same time, as with a live tongue.
 */
const TONGUE_CROSS_S = 0.1, TONGUE_SLACK_S = 0.05;
/**
 * A player underlines each pluck with the breath: a short puff through the reed as the finger lets go.
 * PUFF_LPS is its size for the hardest pluck (half of it for a plain one), dying away over PUFF_S. It adds
 * to the steady breath in the way that is going (out or in), needs the mouth open like any breath, and its
 * loudness comes on top of the reed's ceiling: the steady level is already near it, so nothing else could
 * make a pluck stand out.
 */
const PUFF_LPS = 0.2, PUFF_S = 0.09;
/**
 * What a hard pluck has over a plain one (12 dB per unit of strength) dies away over this long, on top of
 * the reed's ceiling. Kept in the ringing level it was flattened by the ceiling: hard plucks in a row were
 * all equally loud, 3 dB over the ring between them.
 */
const HARD_S = 0.12;
/**
 * The narrowest place between throat and lips, cm across: at SHUT or less no breath passes the mouth (the
 * tongue sealed against the soft palate: 0.06), from OPEN up all of it does; a high tongue in front
 * (0.66) or the tip at the teeth (0.35–0.5) lets part of it through.
 */
const PASSAGE_SHUT_CM = 0.15, PASSAGE_OPEN_CM = 1.0;
/** Clicks against the recording's, dB: live playing wants the pluck clearer than the editor's loop. */
const CLICK_DB = 6;
/** The phone's own jolt from a tap arrives after the touch: for this long a pluck can still grow. */
const LATE_S = 0.06;
/**
 * The direction of a pluck (owner, 2026-11-26): away from the player the finger can pull the ring further than
 * towards the face, so a pluck away is louder: OUT_DB over one towards the player (the ring's way in is 0.7 of
 * the way out, 20·log10(0.7) ≈ −3 dB): the reed starts from a wider swing, so its whole ring is louder. A pluck is taken as towards the player until told otherwise; the page
 * learns the direction from the finger's slide a few ms after the touch (or from the mouse's way before the
 * click) and may say so within DIR_S of the pluck.
 */
// the page waits up to 120 ms for a slow slide (app.js DIR_WINDOW_MS); its word then reaches the harp later still
// (touch events come once a frame, messages wait for the audio block): with 0.13 s a slow slide was often dropped
// (2026-11-26, the debug readout). A word for an older pluck cannot come: messages keep their order.
const OUT_DB = 3, DIR_S = 0.3;
/**
 * A word that comes while the reed already rings (a slow slide's, 60–150 ms on) glides in: what it changes is
 * paid off with this time constant, 95 % in ~45 ms (owner, 2026-11-26: told at once it was a 3.5 dB step in 3 ms).
 */
const GLIDE_S = 0.015;
/**
 * A strength told by the slide (pluckShape) is the reed's swing, so it moves the whole ring too, not only the hard
 * pluck's short extra: SWING_DB per unit of strength (a quick slide, 1.6: +3.6 dB; a slow one, 0.75: −1.5 dB).
 */
const SWING_DB = 9;   // 6 until 2026-11-28: by mouse weak … hardest spanned ~5 dB, too little to hear (owner)
/**
 * A harder pluck is also brighter, as a reed swung wider is (owner, 2026-11-28, with SWING_DB 6 → 9 and app.js WEAK
 * 0.75 → 0.5): BRIGHT_DB per unit of strength on the harmonics above BRIGHT_FROM_HZ, full from 3 octaves up, dying
 * away over BRIGHT_S. A hard pluck's extra loudness is mostly eaten by the reed's ceiling and the limiter, so the
 * scale reaches down instead: measured (Classic, C2) weak 0.5 … hardest 2 is −25 … −13.6 dB over the first 100 ms
 * (was ~5 dB), −22.5 … −16.8 over 100–400 ms, and 2.3 dB more of the sound above 1.5 kHz.
 */
const BRIGHT_DB = 16, BRIGHT_FROM_HZ = 400, BRIGHT_S = 0.25;
/** Pluck strength from the phone's shaking: 1 (still) … 2 (+12 dB), full from a light shake. */
export const pluckOf = (shake) => 1 + Math.min(1, 2.5 * Math.max(0, shake));
/**
 * Instruments no reed could be (a reed's `fx`; trial ones, owner 2026-11-27). The sound is a sum of partials,
 * each with its own pitch and loudness, so they can do what a steel tongue cannot:
 *   purr:    a cat's purr. The note is the purr's rate (26 a second); the overtones start in step, so they add
 *            up to clicks, not a tone. It follows the breath: silent at its turn, louder the harder it goes, and
 *            on the way in a little quicker and brighter, as a cat's. Shaking the phone hurries it.
 *   whale:   a humpback's song, after five real recordings (NOAA, Wikimedia; 2026-11-27): its units are tones of
 *            350 Hz to 1 kHz with six to eight clear harmonics, leaping an octave in a third of a second, and
 *            growls where the tone drops to 40–60 Hz and falls apart into clicks. So the finger leads the note:
 *            40 Hz at the bottom of the screen to 1 kHz at the top, and the partials start in step (clicks when
 *            low). The tilt is the size of the mouth, ×2 … ×8 (dark bands that stay put while the note moves),
 *            shaking makes the tone wavy, and the sea answers with a tail of reflections.
 *   cave:    the mouth grows up to 8 times (its resonances come down by as much), and partials come up between
 *            the overtones, at halves and then quarters of the note: the tone drops an octave, then two. Tilt
 *            right: bigger; left: a mouth down to half the size.
 *   endless: the tone falls or rises for ever: layers an octave apart, each as loud as a bell curve around
 *            the note lets it be, so what leaves at one end comes in unheard at the other. Tilt: which way, how fast.
 *   bird:    a songbird's whistle, led by the finger: up the screen is higher (800 Hz to 3.8 kHz), sliding as
 *            the finger slides; across it, from a pure flute to a reedier tone. It sounds only under the
 *            finger. Tilted, more voices join in tune with it: to the right a major third above and, further,
 *            the fifth (a major chord); to the left a minor third, then the fifth (a minor one). Shaking: a trill.
 *   pan:     a handpan, after two recordings of a Hang (Wikimedia Commons; 2026-11-27): each note is three partials
 *            at 1 : 1.995 : 2.99 of it (the octave and the fifth above it 8–9 dB under the note), in over 4–40 ms,
 *            the note itself dying at about 25 dB/s and the two above at 12–14, so a note changes colour as it
 *            rings. Nine notes of D Kurd (the page draws them as on the instrument and says which was touched:
 *            `hit`'s tune). A strike sounds at once at a guess (PAN_GUESS, ~−22 dB); the faster the finger slides as it lands, the louder,
 *            without steps, over 30 dB (PAN_SLIDE); the phone's jolt at the strike adds up to 12 dB more. The
 *            strongest are squeezed (PAN_KNEE_DB) and their excess dies within a second, so a hard strike does not
 *            ring on and on and several do not clip (owner: too long, rattling). They ring over each other. Moving the phone smoothly (the breath pump's speed) holds the notes ringing,
 *            brings up a hum under each (PAN_MORE) and makes the upper ones shimmer. Struck in the middle of its dome a note is brighter and
 *            sharper, toward the edge softer (PAN_SPOT_*, carried in the tune). Tipped left the notes are damped,
 *            on its edge a note stops at once (PAN_MUTE_*). No mouth: the
 *            tilt moving its bands over the notes could not be heard (owner).
 * cave, endless, whale and bird take the left/right tilt for themselves: the breath is then always the normal one.
 */
const PURR_IN = 0.1, PURR_HURRY = 0.3, PURR_TILT_FROM_HZ = 150, PURR_TILT_DB = [-5, -3.5], PURR_IN_DB = 2, PURR_GAIN_DB = 6;
const WHALE_LOW_HZ = 40, WHALE_OCT = Math.log2(1000 / 40), WHALE_GLIDE_S = 0.04, WHALE_ON_S = 0.06, WHALE_OFF_S = 0.15, WHALE_DB = -12;
const WHALE_SIZE_OCT = 2, WHALE_SIZE_LAG_S = 0.15, WHALE_TILT_FROM_HZ = 1000, WHALE_TILT_DB = -3, WHALE_TOP_HZ = 5000;
const WHALE_WAVE_HZ = 6.5, WHALE_WAVE_CENTS = 80;
/** The sea: reflections this far behind, s, dying away over RT s (60 dB), each duller than the last. */
const WHALE_SEA_S = [0.311, 0.373, 0.431, 0.497, 0.83], WHALE_SEA_RT_S = 2.5, WHALE_SEA_MIX = 0.22, WHALE_TAIL_S = 6;
const BIRD_LOW_HZ = 800, BIRD_OCT = 2.25, BIRD_GLIDE_S = 0.012, BIRD_ON_S = 0.012, BIRD_OFF_S = 0.05, BIRD_DB = -12;
const BIRD_TRILL_HZ = 28, BIRD_TRILL_CENTS = 150, BIRD_DEAD = 0.12, BIRD_VOICE_DB = -3;
/** The voices' pitches over the finger's: the third is major tilted right, minor tilted left. */
const BIRD_THIRD = [6 / 5, 5 / 4], BIRD_FIFTH = 3 / 2;
/** Each voice's second and third harmonic under its first, dB: a pure flute (finger at the left) … reedy (at the right). */
const BIRD_H2 = [-22, -10], BIRD_H3 = [-30, -16];
const PAN_HZ = [146.83, 220, 233.08, 261.63, 293.66, 329.63, 349.23, 392, 440];
/** A note's partials: pitch over the note, level under it (dB), decay (dB/s). The last is the strike: gone in a tenth of a second. */
const PAN_PART = [[1, 0, 25], [1.995, -9, 12], [2.99, -8, 14], [4.02, -22, 90]];
/** After them, two partials that only a smoothly moving phone brings up: the deep one and a shimmering high one (pitch, dB under the note). */
// The hum a moving phone brings up: an octave under the note (a phone's speaker barely plays it) and that tone's
// third harmonic, a fifth over the note, which the speaker does play and through which the ear hears the low one
const PAN_MORE = [[0.5, 0], [1.5, -4], [5.01, -12]], PAN_P = PAN_PART.length + PAN_MORE.length;
// Where on its dome a note is struck (owner, 2026-11-27): in the middle brighter with a sharper attack, toward the
// edge the note just comes on. The page puts the spot (0 middle … 1 edge) into `hit`'s tune, inside the note's own
// slot (PAN_SPOT_IN of it), so loops keep it. Half way is the sound as it was. Per unit of brightness (−1 … 1): dB
// on the octave and fifth, dB on the strike partial, and the attack's time ×/÷ this.
const PAN_SPOT_IN = [0.02, 0.96], PAN_BRIGHT_DB = [6, 4], PAN_CLANG_DB = [15, 8], PAN_ON_X = 5;
// Only the ding (the middle note) is a dome on the real instrument (owner, 2026-11-27): on it the spot counts twice
// in dB and half as much again in the attack (0.5 ms in its middle … 67 ms at its edge)
const PAN_DING_X = 2, PAN_DING_ON = 1.5;
// The clap of a hard strike (owner, 2026-11-27: the first try, noise at 320–640 Hz, was nothing like it). Measured
// on the 12 hardest strikes of a Hang in a tunnel (YouTube "Solo Hang Drum in a Tunnel", 0:53–1:55), millisecond by
// millisecond against the note ringing alone 80 ms later: the clap is high — 1.6–12.8 kHz rise 17–25 dB at 0–2 ms,
// below 800 Hz hardly anything — and it is not noise but the shell's own ringing (spectral flatness 0.02–0.08):
// close lines at 1.5–3.6 kHz, the same in most strikes, weaker ones up to 9 kHz, each dying at ~250–400 dB/s.
// Its power over the first 43 ms is ~27 dB under the note's (up to 5 dB under on the very hardest). Here those
// lines ([Hz, dB]), each struck with its own random ±4 dB, phase and ±0.3 % pitch, dying at PAN_CLAP.dbs dB/s
// (faster up high: × √(f / 2.5 kHz)); power over the note: `db` at a raw strike of 0 dB, `up`/`down` dB per dB.
// It sounds at the strike, or when the slide is learnt if that is within `late` s (later it would come apart).
const PAN_CLAP_LINES = [[1523, -4], [1734, -2], [1875, -11], [1992, -6], [2109, -3], [2203, -2], [2297, -5], [2367, -5],
  [2461, -6], [2719, -6], [2812, -10], [2977, -8], [3047, -7], [3117, -10], [3234, -15], [3375, -15], [3469, -13],
  [3609, -12], [4570, -14], [5480, -16], [6200, -17], [6900, -18], [7500, -19], [8300, -20], [9000, -20]];
const PAN_CLAP = { db: -27, up: 3.5, down: 2.5, most: -5, late: 0.04, dbs: 330 };
// The tunnel (the same recording, 20 strikes with nothing after them for 0.6 s): the sound dies at 13–17 dB/s in
// 0.5–4 kHz (60 dB in 3.5–4.5 s), its tail 12–20 dB under the strike, the highs going sooner, and over it the
// strike comes back after ~200 ms 7–10 dB down (a wall ~34 m off) and again after ~400 ms. Here a dense reverberation
// (eight delay lines mixed into each other, after three diffusers; PAN_TUNNEL.rt s, darker each round) fed also by a
// 200 ms echo of itself. How much goes in follows the phone: lying flat, all; upright, none (owner: on the table there
// is an echo) — what is already in the tunnel rings out.
const PAN_TUNNEL = { lines: [0.0431, 0.0533, 0.0617, 0.0709, 0.0791, 0.0887, 0.0971, 0.1069], diff: [0.0047, 0.0071, 0.0113], rt: 4,
  dark: 0.45, echo: 0.2, echoDb: -8, echoOut: 0.35, wet: 0.08, flat: 0.2, upright: 0.75, lag: 0.2, tail: 5 };
// The body, worked out from a Hang's shape (two shells 52 cm across, 24 cm tall together: ~28 l of air; the hole
// underneath, the Gu, ~12 cm across). The air in it and the hole make a Helmholtz resonator: f = c/2π·√(A/(V·L)),
// A the hole's area, L its length with the end corrections (2 × 0.85 r) = ~109 Hz; slapped or struck hard it
// booms (Q ~ PAN_GU.q). Inside, the sound runs between the two shells (24 cm: back in 1.4 ms) and across them
// (52 cm: 3.0 ms): short reflections that colour the tone, not an echo. Mixed under the strike: `gain` the boom,
// `mix` and `back` the reflections.
const PAN_GU = { hz: 343 / (2 * Math.PI) * Math.sqrt(Math.PI * 0.06 ** 2 / (0.028 * 1.7 * 0.06)), q: 12, gain: 16 };
const PAN_INSIDE = { s: [2 * 0.24 / 343, 2 * 0.52 / 343], back: 0.5, mix: 0.15 };
const PAN_ON_S = 0.006, PAN_ON_DB = 24, PAN_DB = -8, PAN_SLEEP_DB_S = 10;
/** The slowest slide, dB under a full strike; what the slide adds, from SLOW px/ms (nothing) to FAST (all of it); what the jolt adds; the most. */
export const PAN_TAP_DB = -30, PAN_SLIDE = { db: 30, slow: 0.08, fast: 2.5 }, PAN_JOLT_DB = 12, PAN_MOST_DB = 6;
/**
 * A strike whose slide is not known yet sounds at PAN_GUESS (px/ms, ~−22 dB: between the slowest slide and a
 * middling one), and the slide, when its word comes (16–120 ms on), moves it up or down, gliding (owner,
 * 2026-12-02: the pan sounded noticeably after the strike, not as the jaw harp: it began at the still touch's −30 dB
 * and grew only with the slide). A finger that does not slide stays there. 0.45 (−15 dB) until later that day: a
 * quiet touch then came out middling and fell off sharply with a click (owner); now half way to the still touch
 * (0.2 px/ms, ~−22 dB), and the slide's word glides in over PAN_GLIDE_S [louder, quieter] s, not GLIDE_S (0.015).
 */
const PAN_GUESS = 0.2, PAN_GLIDE_S = [0.03, 0.06];
/** The moving phone: full at this many normal breaths of the pump; it holds the ring (decay × 1 − HOLD), lifts the upper partials and makes them waver. */
// Strong strikes are squeezed: above PAN_KNEE_DB each 2 dB of strike gives 1 (the top lands at −3 dB, not +6),
// and what a note has above that knee dies at PAN_CALM_S, so a hard strike blooms and settles instead of ringing long
// Sustain from the left/right tilt: level or tipped right the notes ring their full length; tipped left they are
// damped, more the further, until on its edge (PAN_MUTE_TILT) a note dies at PAN_MUTE_X times its own rate
const PAN_MUTE_FROM = 0.1, PAN_MUTE_TILT = 0.8, PAN_MUTE_X = 20, PAN_MUTE_LAG_S = 0.05;
const PAN_KNEE_DB = -12, PAN_KNEE_RATIO = 2, PAN_CALM_S = 0.4;
const PAN_SWELL_AT = 1.2, PAN_HOLD = 0.85, PAN_LIFT_DB = 5, PAN_WAVER_DB = 4;
const UNPLUCKED = { purr: true, whale: true, bird: true, pan: true };
/** The purr is not plucked: it swells in over about this long (UNPLUCKED: these leave the pluck's click out). */
const SWELL_DB = 24, SWELL_S = { purr: 0.12 };
const CAVE_OCT = 3, CAVE_TILT = 0.7, CAVE_SUB = 4, CAVE_SUB_TOP_HZ = 3000, CAVE_LAG_S = 0.15;
const ENDLESS_OCT_S = 1 / 6, ENDLESS_TOP_HZ = 5000, ENDLESS_DEAD = 0.1, ENDLESS_LAG_S = 0.2;
/** The mouth for partials that move: computed on this grid (points per octave from LOW to TOP Hz), read between its points. */
const GRID_OCT = 24, GRID_LOW_HZ = 50, GRID_TOP_HZ = 14000, GRID_EVERY = 4;
const FX_MUTE_HZ = 30, FX_OFF_DB = -200;
/** An fx reed rings on only under a finger: let go, it dies away at this rate (silent in about 2 s). */
const FX_RELEASE_DB_S = 30;
const smooth01 = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
const weightDb = (w) => (w > 1e-4 ? 20 * Math.log10(w) : FX_OFF_DB);
/** Value of `v` (one per grid point) at grid position `pos`, the ends held. */
const gridAt = (v, pos) => {
  if (pos <= 0) return v[0];
  const top = v.length - 1;
  if (pos >= top) return v[top];
  const i = pos | 0;
  return v[i] + (v[i + 1] - v[i]) * (pos - i);
};
const logInterp = (x, lf, v) => {
  if (x <= lf[0]) return v[0];
  if (x >= lf[lf.length - 1]) return v[v.length - 1];
  let i = 0;
  while (lf[i + 1] <= x) i++;
  return v[i] + (v[i + 1] - v[i]) * (x - lf[i]) / (lf[i + 1] - lf[i]);
};
const clickGain = (strength) => HARP.clickGain * Math.exp((CLICK_DB + 8 * (strength - 1)) * DB);

/**
 * The breath by moving the phone along the line its screen faces: up (toward the face it shows) breathes in,
 * down breathes out, as fast as it moves. Fed with the phone's own acceleration on that line, gravity taken
 * out by the sensors (`DeviceMotionEvent.acceleration.z`), it keeps the speed (an accelerometer drifts, so the
 * speed leaks away over PUMP_LEAK_S: a steady pumping is followed, a phone carried across the room is not).
 * PUMP_MPS of speed is one normal breath, and the breath grows as the speed to the power PUMP_CURVE: a small move
 * hardly blows, a wide one blows as before (owner, 2026-11-26: weak moves blew too hard; with 0.107 m/s and a straight
 * line a 5 cm move once a second gave 1.4 breaths, now 0.65; a calm 10 cm one gives 1.2). It speaks only once
 * the phone has moved faster than PUMP_MIN_MPS for PUMP_ON_S (a tap on the screen jolts the phone too, but
 * goes down and comes back within a tenth of a second), and falls silent PUMP_OFF_S after the last such
 * moment: then the harp breathes by itself again.
 */
const PUMP_MPS = 0.2, PUMP_CURVE = 1.5, PUMP_LEAK_S = 1.0, PUMP_SMOOTH_S = 0.08, PUMP_MIN_MPS = 0.03, PUMP_ON_S = 0.15, PUMP_OFF_S = 0.5;
export class BreathPump {
  constructor() { this.v = 0; this.smooth = 0; this.above = 0; this.left = 0; }
  /** `az`: m/s² along the screen's normal, + toward the viewer; `dt` s. Returns the breath in normal breaths (+ in), or null. */
  step(az, dt) {
    this.v = (this.v + az * dt) * Math.exp(-dt / PUMP_LEAK_S);
    this.smooth += (this.v - this.smooth) * (1 - Math.exp(-dt / PUMP_SMOOTH_S));
    this.above = Math.abs(this.smooth) > PUMP_MIN_MPS ? this.above + dt : 0;
    this.left = this.above >= PUMP_ON_S ? PUMP_OFF_S : Math.max(0, this.left - dt);
    return this.left > 0 ? Math.sign(this.smooth) * Math.min(3, Math.pow(Math.abs(this.smooth) / PUMP_MPS, PUMP_CURVE)) : null;
  }
}

/**
 * The tunnel the handpan plays in (PAN_TUNNEL): a dense reverberation fed also by a 200 ms echo of itself, and how
 * much goes in, from the phone lying flat (all) to upright (none). Also used by v34head (~/dev/v34head), which passes
 * its own `opts` over PAN_TUNNEL's (a shorter, quieter tunnel).
 */
export class Tunnel {
  constructor(sr, opts = {}) {
    const T = this.T = { ...PAN_TUNNEL, ...opts }, line = (sec) => ({ buf: new Float32Array(Math.round(sec * sr)), at: 0, lp: 0 });
    this.lines = T.lines.map((sec) => ({ ...line(sec), back: Math.pow(10, -3 * sec / T.rt) }));
    this.diff = T.diff.map(line);
    this.echo = line(T.echo); this.echoBack = Math.pow(10, T.echoDb / 20); this.v = new Float64Array(T.lines.length);
    this.send = -1; // −1: not yet known, taken as the phone is at once
  }

  /** How much goes in, following the phone (`tiltY`: 0 flat … 1 upright) over PAN_TUNNEL.lag. */
  follow(tiltY, dt) {
    const T = this.T, to = Math.min(1, Math.max(0, (T.upright - tiltY) / (T.upright - T.flat)));
    this.send = this.send < 0 ? to : this.send + (to - this.send) * (1 - Math.exp(-dt / T.lag));
  }

  /** One sample: what is played (`dry`) with the tunnel's answer added. */
  tick(dry) {
    const E = this.echo, v = this.v, L = this.lines, send = this.send, T = this.T;
    const echoed = E.buf[E.at]; // the echo: 200 ms, fed back on itself, a little duller each time
    E.lp += 0.5 * (send * dry + this.echoBack * echoed - E.lp);
    E.buf[E.at] = E.lp; E.at = E.at + 1 === E.buf.length ? 0 : E.at + 1;
    let d = send * dry + echoed;
    for (const a of this.diff) { // allpasses: a strike smeared into a cloud
      const z = a.buf[a.at], u = d + 0.6 * z; a.buf[a.at] = u; a.at = a.at + 1 === a.buf.length ? 0 : a.at + 1; d = z - 0.6 * u;
    }
    let out = 0;
    for (let j = 0; j < 8; j++) { const e = L[j]; v[j] = e.buf[e.at]; out += v[j]; }
    // mixed into each other (Hadamard 8 × 8, scaled to keep the power)
    for (let h = 1; h < 8; h *= 2) for (let j = 0; j < 8; j += 2 * h) for (let q = j; q < j + h; q++) { const p0 = v[q], p1 = v[q + h]; v[q] = p0 + p1; v[q + h] = p0 - p1; }
    for (let j = 0; j < 8; j++) {
      const e = L[j];
      e.lp += T.dark * (v[j] * 0.35355339 * e.back - e.lp); // darker each round
      e.buf[e.at] = e.lp + d * 0.35355339; e.at = e.at + 1 === e.buf.length ? 0 : e.at + 1;
    }
    return dry + T.wet * out + T.echoOut * echoed;
  }
}

export class JawHarp {
  /**
   * `f0`: the harp's note, Hz. The recorded one is HARP.f0 (C2). Another note takes its harmonic levels
   * from the recorded spectrum at the same frequencies (below the recorded fundamental: its level), so
   * it is the same harp's colour at another pitch, not a measured instrument.
   */
  constructor(sr, f0 = HARP.f0, blown = false, reed = HARP, brake = true, shy = false) {
    this.sr = sr; this.f0 = f0;
    /** The reed's own properties: HARP, or HARP with another reed's spectrum and ring over it (REEDS). */
    const H = this.h = reed;
    /** The breath brakes the reed on the way in and feeds it on the way out (BLOWN_IN, BLOWN_OUT). */
    this.blown = blown;
    /**
     * What brakes a blown harp: `true` the breath in (and the breath out feeds it, as on the recorded one);
     * `false` nothing (the breath in leaves it ringing as it was); `'out'` the other way round: the breath
     * out brakes it and the breath in feeds it.
     */
    this.brake = blown === 'both' ? 'both' : brake;
    /** A 'both' harp held quiet by the breath now, 0 … 1: its breath does not lift the level. */
    this.held = 0;
    this.blowGain = shy ? SHY_FREE / Math.min(SHY_MOST, SHY_G1 * Math.pow(f0 / SHY_G1_HZ, SHY_NOTE)) : Math.pow(BLOWN_REF_HZ / f0, BLOWN_NOTE);
    /** The steady breath through the mouth in the last block, in normal breaths: + in, − out. */
    this.blow = 0;
    let K = H.base.length;
    if (f0 !== H.f0) K = Math.min(Math.floor(K * H.f0 / f0), 200); // as far up as the recording goes
    while (K > 0 && K * f0 * 1.01 >= sr / 2) K--;
    this.K = K;
    // the tube is computed at the harmonics up to 3.5 kHz; higher ones take the last one's value
    let nT = 0;
    while (nT < K && (nT + 1) * f0 <= TRACT_TOP_HZ) nT++;
    this.nT = nT;
    this.tract = new Tract(Float64Array.from({ length: nT }, (_, k) => (k + 1) * f0));
    this.mouth = new Float64Array(nT);
    const recF = H.base.map((_, k) => Math.log2((k + 1) * H.f0));
    this.base = Float64Array.from({ length: K }, (_, k) => (f0 === H.f0 ? H.base[k] : logInterp(Math.log2((k + 1) * f0), recF, H.base)) - H.g0);
    // timbre after a pluck, per harmonic: rows by time
    const pr = H.pluckResp, lf = pr.f.map(Math.log2);
    this.prTau = pr.tau;
    // Live, the fitted response is reshaped: the hum's swell is kept at half depth, and the top, which the
    // fit turns down after a pluck, is turned up instead (PLUCK_TOP), a bright start that dies in 0.1 s.
    // As fitted, a pluck on a ringing reed came out duller and quieter than the tone before it.
    this.pr = pr.db.map((row) => Float32Array.from({ length: K }, (_, k) =>
      logInterp(Math.log2((k + 1) * f0), lf, row) * ((k + 1) * f0 < 600 ? PLUCK_LOW : PLUCK_TOP)));
    // where a hard pluck's brightness falls (BRIGHT_DB): 0 below BRIGHT_FROM_HZ, 1 from 3 octaves up
    this.brightShape = Float32Array.from({ length: K }, (_, k) => Math.min(1, Math.max(0, Math.log2((k + 1) * f0 / BRIGHT_FROM_HZ) / 3)));
    this.sharp = 0;
    // An unearthly reed (REEDS.wild): its odd harmonics stand over the even ones by `odd` dB each way (a hollow
    // tone), and its overtones are a little sharp, the higher the more (`stretch`: overtone n at
    // n √(1 + stretch n²) of the note, as a stiff bar's are), so the wave never repeats and shimmers.
    if (H.odd) for (let k = 2; k < K; k++) this.base[k] += k % 2 === 0 ? H.odd : -H.odd;
    const stretch = H.stretch || 0;
    this.inc = Float64Array.from({ length: K }, (_, k) => (k + 1) * Math.sqrt(1 + stretch * (k + 1) * (k + 1)) * f0 * TABLE / sr);
    /** What a fully pressed tip takes from each harmonic, dB (see SEAL_DB). */
    this.seal = Float32Array.from({ length: K }, (_, k) => -SEAL_DB * (1 - (1 - SEAL_TOP) * Math.min(1, Math.max(0, Math.log((k + 1) * f0 / SEAL_F[0]) / Math.log(SEAL_F[1] / SEAL_F[0])))));
    this.phase = Float64Array.from({ length: K }, (_, k) => ((k * 0.6180339887) % 1) * TABLE);
    this.amp = new Float32Array(K);
    this.target = new Float32Array(K);
    this.buf = new Float32Array(4096);

    this.level = -200; // the reed's own swing, dB: set by a pluck, then decays
    this.since = 1e9; // seconds since the last pluck
    this.pending = false;
    this.strength = 1;
    /** What a late pluckShape still has to add to the level and the hard pluck's extra (GLIDE_S). */
    this.levelOwed = 0; this.hardOwed = 0;
    this.hard = 0; // dB a hard pluck still has over a plain one
    this.tonguePos = 0.5; this.tongueH = 0.6; this.lips = 0.6;
    this.aimPos = 0.5; this.aimH = 0.6; // where the tongue is heading, speed-limited
    /** The tip of the tongue: 0 down … 1 at the teeth. */
    this.tip = tipOf(0);
    this.breath = 0; // phase of the breathing cycle, 0..2 (0..1 out, 1..2 in)
    this.slept = true; // was silent in the last block
    /** Airflow now, l/s: + in, − out. The screen draws it. */
    this.flow = 0;
    this.swing = 0;
    /** Share of the breath that goes through the mouth, 0 … 1, and that part of the airflow, l/s. */
    this.passage = 1; this.oralFlow = 0;
    this.time = 0;
    this.trem = 0;
    this.led = 0; this.hand = 0; // the breath led by hand: how much it rules, and its flow in normal breaths
    this.limit = 1;
    this.seed = 1;
    this.cross = TONGUE_CROSS_S;
    this.block = 0;
    // click of the pluck: a grain from the recording, the next one each time
    this.grains = H.clicks.map((g) => Float32Array.from(g));
    this.grain = 0; this.grainPos = -1; this.grainSign = 1; this.grainGain = clickGain(1); // +1: the finger plucks towards the player, as in the lab's 'in'
    /** The tube is recomputed every this many blocks. */
    this.every = TRACT_EVERY;
    /** The reed's `fx` (see PURR_IN) and what it reads off the player now, for the screen: purrs a second, mouth size ×, glide in octaves/s, the whale's or the bird's note in Hz. */
    this.fx = H.fx || null; this.fxNow = 0;
    if (this.fx) this.initFx(f0);
  }

  /** An `fx` reed's own partials (cave, endless: other pitches than the overtones, the mouth read off a grid) and state. */
  initFx(f0) {
    const H = this.h, sr = this.sr, fx = this.fx;
    this.quick = 0; this.size = 0; this.pitch = 0; this.speed = 0; this.inh = 0;
    if (fx === 'bird') { // three voices of three harmonics each, and no mouth
      this.ownTilt = true;
      const K = this.K = 9;
      this.base = new Float64Array(K); this.pr = this.pr.map(() => new Float32Array(K)); this.seal = new Float32Array(K);
      this.inc = new Float64Array(K); this.phase = new Float64Array(K); this.amp = new Float32Array(K); this.target = new Float32Array(K);
      this.mouthK = new Float32Array(K); this.fxDb = new Float32Array(K).fill(FX_OFF_DB);
      this.sing = 0; this.note = 0.5; this.rich = 0.5; this.trill = 0; this.side = 1;
      return;
    }
    if (fx === 'purr') {
      this.fxDb = new Float32Array(this.K);
      this.phase.fill(0); // in step: the partials add up to a click each period
      /** Octaves above where the purr's spectrum starts to fall. */
      this.at = Float32Array.from({ length: this.K }, (_, k) => Math.max(0, Math.log2((k + 1) * f0 / PURR_TILT_FROM_HZ)));
      this.inc0 = Float64Array.from(this.inc);
      return;
    }
    this.ownTilt = true;
    const top = this.K * f0;
    /** Each partial's pitch over the note; endless: where it is on average (its pluck timbre and seal are taken there). */
    const ratio = [];
    if (fx === 'cave') {
      for (let m = 1; m * f0 / CAVE_SUB <= top; m++) if (m % CAVE_SUB === 0 || m * f0 / CAVE_SUB <= CAVE_SUB_TOP_HZ) ratio.push(m / CAVE_SUB);
      /** 0: an overtone of the note; 1: of the octave below; 2: of two octaves below. */
      this.sub = Uint8Array.from(ratio, (q) => (Number.isInteger(q) ? 0 : Number.isInteger(2 * q) ? 1 : 2));
    } else if (fx === 'pan') {
      for (const hz of PAN_HZ) for (const [q] of [...PAN_PART, ...PAN_MORE]) ratio.push(hz * q / f0);
      this.swell = 0; this.mute = 0; this.note = 0;
      this.room = new Tunnel(sr);
      this.tail = 0;
      /** The clap's lines: [re, im] of each, its turn per sample [cos, sin] × its fall. */
      this.cl = PAN_CLAP_LINES.map(() => ({ re: 0, im: 0, c: 1, s: 0 })); this.clapOn = 0; this.seed = 1;
      const w0 = 2 * Math.PI * PAN_GU.hz / sr, al = Math.sin(w0) / (2 * PAN_GU.q), a0 = 1 + al;
      this.gu = { b: al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
      this.inside = PAN_INSIDE.s.map((len) => ({ buf: new Float32Array(Math.round(len * sr)), at: 0, lp: 0 }));
      this.onS = new Float32Array(PAN_HZ.length).fill(PAN_ON_S); this.struck = FX_OFF_DB; this.owed = 0; this.slid = 0; this.tune = 0;
      /** Each partial's level now, dB, and how long ago it was struck. */
      this.ring = new Float32Array(ratio.length).fill(FX_OFF_DB); this.age = new Float32Array(ratio.length).fill(9);
    } else if (fx === 'whale') {
      this.top = Math.min(WHALE_TOP_HZ, top);
      for (let n = 1; n * WHALE_LOW_HZ <= this.top; n++) ratio.push(n);
      this.sea = WHALE_SEA_S.map((len) => ({ buf: new Float32Array(Math.round(len * sr)), at: 0, lp: 0, back: Math.pow(10, -3 * len / WHALE_SEA_RT_S), mix: WHALE_SEA_MIX }));
      this.tail = 0; this.sing = 0; this.note = 0.6; this.trill = 0;
    } else {
      this.top = Math.min(ENDLESS_TOP_HZ, top);
      for (let n = 1; n * f0 / 4 <= this.top; n++) ratio.push(n * 0.375);
    }
    const K = this.K = ratio.length, fr = ratio.map((q) => q * f0);
    const recF = H.base.map((_, k) => Math.log2((k + 1) * H.f0)), level = (f) => logInterp(Math.log2(f), recF, H.base) - H.g0;
    this.base = Float64Array.from(fr, fx === 'cave' ? level : () => 0);
    const pr = H.pluckResp, lf = pr.f.map(Math.log2);
    this.pr = pr.db.map((row) => Float32Array.from(fr, (f) => logInterp(Math.log2(f), lf, row) * (f < 600 ? PLUCK_LOW : PLUCK_TOP)));
    this.inc = Float64Array.from(fr, (f) => f * TABLE / sr);
    this.seal = Float32Array.from(fr, (f) => -SEAL_DB * (1 - (1 - SEAL_TOP) * Math.min(1, Math.max(0, Math.log(f / SEAL_F[0]) / Math.log(SEAL_F[1] / SEAL_F[0])))));
    this.phase = Float64Array.from({ length: K }, (_, k) => ((k * 0.6180339887) % 1) * TABLE);
    this.amp = new Float32Array(K); this.target = new Float32Array(K);
    const grid = Float64Array.from({ length: Math.ceil(Math.log2(GRID_TOP_HZ / GRID_LOW_HZ) * GRID_OCT) + 1 }, (_, i) => GRID_LOW_HZ * Math.pow(2, i / GRID_OCT));
    this.tract = new Tract(grid); this.mouth = new Float64Array(grid.length); this.nT = grid.length;
    this.every = fx === 'pan' ? 64 : GRID_EVERY; // the pan has no mouth
    /** Per partial: the mouth's part of its level, dB (and for endless the reed's own colour there), and the fx's own part. */
    this.mouthK = new Float32Array(K); this.fxDb = new Float32Array(K);
    /** Where each partial is on the grid: cave, as it stands; endless, above the lowest partial. */
    this.at = Float32Array.from(ratio, (q, k) => GRID_OCT * Math.log2(fx === 'cave' || fx === 'pan' ? q * f0 / GRID_LOW_HZ : k + 1));
    if (fx === 'endless') this.colour = Float32Array.from(grid, level);
    if (fx === 'whale') { this.colour = Float32Array.from(grid, (f) => WHALE_TILT_DB * Math.max(0, Math.log2(f / WHALE_TILT_FROM_HZ))); this.phase.fill(0); } // in step: clicks when the note is low
  }

  /** The fx's part of this block: what each partial gets (fxDb, mouthK) and, where they move, the partials' pitches. */
  /** A random number in [0, 1), the same series every run (tests). */
  rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 0) / 4294967296; }

  /** The pan's clap for a strike `raw` dB hard (before the squeeze): a new one, or a louder one for the same strike. */
  clap(raw, fresh) {
    const C = PAN_CLAP, rel = Math.min(C.most, C.db + (raw > 0 ? C.up : C.down) * raw);
    if (rel < -60 || (!fresh && rel <= this.clapRel)) return;
    this.clapRel = rel;
    // the note's own amplitude at this strike, without its attack (as the amplitude loop makes it)
    const k = this.note * PAN_P, hard = raw > PAN_KNEE_DB ? PAN_KNEE_DB + (raw - PAN_KNEE_DB) / PAN_KNEE_RATIO : raw;
    const A = this.h.ampRef * Math.exp((this.base[k] + PAN_DB + hard) * DB);
    // the lines' power, each over the first 43 ms as measured (a fall of τ: its mean power τ/2 / 43 ms of its first)
    let sum = 0;
    const lines = PAN_CLAP_LINES.map(([hz, db]) => {
      const dbs = C.dbs * Math.sqrt(hz / 2500), tau = 8.686 / dbs, w = Math.exp((db + 8 * (this.rand() - 0.5)) * DB);
      sum += w * w * Math.min(1, tau / 2 / 0.043);
      return { hz: hz * (1 + 0.006 * (this.rand() - 0.5)), w, fall: Math.exp(-1 / (tau * this.sr)) };
    });
    const scale = A * Math.exp(rel * DB) / Math.sqrt(sum);
    lines.forEach((l, i) => {
      const o = this.cl[i], ph = 2 * Math.PI * this.rand(), w0 = 2 * Math.PI * l.hz / this.sr;
      o.re = scale * l.w * Math.cos(ph); o.im = scale * l.w * Math.sin(ph); o.c = l.fall * Math.cos(w0); o.s = l.fall * Math.sin(w0);
    });
    this.clapOn = 0.25; // s: the lines are summed for this long
  }

  shapeFx(dt, c, plucked, f0, L) {
    const { fxDb, mouthK, mouth, at, K } = this, kT = this.h.kTract;
    const swell = SWELL_S[this.fx] ? -SWELL_DB * Math.exp(-this.since / SWELL_S[this.fx]) : 0;
    if (this.fx === 'bird') {
      const to = (lag) => 1 - Math.exp(-dt / lag), inc = this.inc;
      if (plucked) this.note = c.bend; else if (c.held) this.note += (c.bend - this.note) * to(BIRD_GLIDE_S);
      if (c.held) this.rich += (c.tension - this.rich) * to(0.05);
      const quiet = this.sing < 0.01;
      this.sing += ((c.held ? 1 : 0) - this.sing) * to(c.held ? BIRD_ON_S : BIRD_OFF_S);
      this.quick += (Math.min(1, 2 * c.shake) - this.quick) * to(0.1);
      this.trill = (this.trill + dt * BIRD_TRILL_HZ) % 1;
      const f1 = this.fxNow = BIRD_LOW_HZ * Math.pow(2, BIRD_OCT * Math.min(1, Math.max(0, this.note)) + BIRD_TRILL_CENTS * this.quick * Math.sin(2 * Math.PI * this.trill) / 1200);
      // the third changes from minor to major only while it is silent (the phone near level, or no finger)
      const t = Math.max(-1, Math.min(1, c.tiltX / CAVE_TILT)), far = Math.abs(t);
      if (far <= BIRD_DEAD || quiet) this.side = t < 0 ? 0 : 1;
      const pitch = [1, BIRD_THIRD[this.side], BIRD_FIFTH], share = [1, smooth01((far - BIRD_DEAD) / 0.3), smooth01((far - 0.5) / 0.3)];
      const rich = Math.min(1, Math.max(0, this.rich)), over = [0, BIRD_H2[0] + (BIRD_H2[1] - BIRD_H2[0]) * rich, BIRD_H3[0] + (BIRD_H3[1] - BIRD_H3[0]) * rich];
      for (let v = 0; v < 3; v++) {
        const voice = BIRD_DB - L + (v ? BIRD_VOICE_DB : 0) + weightDb(this.sing * share[v]); // its own loudness, not the reed's
        for (let h = 0; h < 3; h++) {
          const f = f1 * pitch[v] * (h + 1);
          inc[v * 3 + h] = f * TABLE / this.sr;
          fxDb[v * 3 + h] = f > 0.45 * this.sr ? FX_OFF_DB : Math.max(FX_OFF_DB, voice + over[h]);
        }
      }
    } else if (this.fx === 'purr') {
      this.quick += (Math.min(1, 2 * c.shake) - this.quick) * (1 - Math.exp(-dt / 0.3));
      this.inh += ((this.flow > 0 ? 1 : 0) - this.inh) * (1 - Math.exp(-dt / 0.05));
      const rate = (1 + PURR_IN * this.inh) * (1 + PURR_HURRY * this.quick), inc = this.inc, inc0 = this.inc0;
      const loud = swell + PURR_GAIN_DB + PURR_IN_DB * this.inh + 20 * Math.log10(Math.min(1.5, Math.max(0.03, Math.abs(this.flow) / FLOW_LPS)));
      const tilt = PURR_TILT_DB[0] + (PURR_TILT_DB[1] - PURR_TILT_DB[0]) * this.inh;
      for (let k = 0; k < K; k++) { inc[k] = inc0[k] * rate; fxDb[k] = loud + tilt * at[k]; }
      this.fxNow = rate * f0;
    } else if (this.fx === 'pan') {
      const { ring, age } = this, P = PAN_P, N = PAN_PART.length;
      // how hard: the slide's speed on a log scale, and the phone's jolt (which may still be growing: LATE_S)
      const slid = this.slid > 0 ? this.slid : PAN_GUESS;
      const slide = Math.min(1, Math.max(0, Math.log(slid / PAN_SLIDE.slow) / Math.log(PAN_SLIDE.fast / PAN_SLIDE.slow)));
      const jolt = PAN_JOLT_DB * Math.max(0, Math.min(2, this.strength) - 1);
      const raw = Math.min(PAN_MOST_DB, PAN_TAP_DB + PAN_SLIDE.db * slide + jolt);
      const hard = raw > PAN_KNEE_DB ? PAN_KNEE_DB + (raw - PAN_KNEE_DB) / PAN_KNEE_RATIO : raw;
      if (plucked) {
        const at = Math.min(1, Math.max(0, this.tune)) * PAN_HZ.length;
        this.note = Math.min(PAN_HZ.length - 1, Math.floor(at));
        // the spot on the dome, as brightness: 1 in the middle, 0 half way, −1 at the edge
        const spot = Math.min(1, Math.max(0, (at - this.note - PAN_SPOT_IN[0]) / PAN_SPOT_IN[1])), b = 1 - 2 * spot, side = b > 0 ? 1 : 0;
        const ding = this.note === 0, x = ding ? PAN_DING_X : 1;
        this.clapRel = -99; this.clap(raw, true);
        this.bright = b; this.struck = hard; this.owed = 0; this.onS[this.note] = PAN_ON_S * Math.pow(PAN_ON_X, -b * (ding ? PAN_DING_ON : 1));
        for (let p = 0; p < N; p++) {
          const k = this.note * P + p, to = PAN_PART[p][1] + hard * (p ? 1.2 : 1) + x * b * (p === N - 1 ? PAN_CLANG_DB[side] : p ? PAN_BRIGHT_DB[side] : 0);
          if (to > ring[k] + 6) age[k] = 0; // a note still ringing as loud is not struck in again from nothing
          if (to > ring[k]) ring[k] = to;
        }
      } else if (this.since < DIR_S && hard !== this.struck) { // the slide, learnt a moment later: louder or quieter
        this.owed += hard - this.struck; this.struck = hard;
        if (this.since < PAN_CLAP.late) this.clap(raw, false);
      }
      if (Math.abs(this.owed) > 0.01) {
        const step = this.owed * (1 - Math.exp(-dt / PAN_GLIDE_S[this.owed > 0 ? 0 : 1]));
        for (let p = 0; p < N; p++) ring[this.note * P + p] += step * (p ? 1.2 : 1);
        this.owed -= step;
      }
      const want = c.blowOn ? Math.min(1, Math.abs(c.blow) / PAN_SWELL_AT) : 0;
      this.swell += (want - this.swell) * (1 - Math.exp(-dt / (want > this.swell ? 0.25 : 0.8)));
      // the tunnel takes the phone lying flat (all) … upright (none)
      this.room.follow(c.tiltY, dt);
      // tilted left, or a finger kept down on the pan (c.press: the larger its touch, the quicker), whichever damps more
      const muteTo = Math.max(c.press || 0, Math.min(1, Math.max(0, (-c.tiltX - PAN_MUTE_FROM) / (PAN_MUTE_TILT - PAN_MUTE_FROM))));
      this.mute += (muteTo - this.mute) * (1 - Math.exp(-dt / PAN_MUTE_LAG_S));
      // a damped note is not held by the moving phone either
      const sw = this.swell, mu = this.mute, more = weightDb(sw), t = this.time;
      const hold = (1 - PAN_HOLD * sw * (1 - mu)) * Math.pow(PAN_MUTE_X, mu);
      for (let n = 0; n < PAN_HZ.length; n++) {
        const k0 = n * P;
        for (let p = 0; p < N; p++) {
          const k = k0 + p;
          const over = ring[k] - PAN_PART[p][1] - PAN_KNEE_DB * (p ? 1.2 : 1);
          ring[k] = Math.max(FX_OFF_DB, ring[k] - PAN_PART[p][2] * hold * dt - (over > 0 ? over * (1 - Math.exp(-dt / PAN_CALM_S)) : 0)); age[k] += dt;
          const shimmer = p ? sw * (PAN_LIFT_DB + PAN_WAVER_DB * Math.sin(t * (14 + 5 * p + 1.7 * n) + k)) : 0;
          fxDb[k] = ring[k] < -75 ? FX_OFF_DB : PAN_DB - L + ring[k] + shimmer - PAN_ON_DB * Math.exp(-age[k] / this.onS[n]);
        }
        for (let m = 0; m < PAN_MORE.length; m++) {
          const up = ring[k0] + PAN_MORE[m][1] + more + (m === PAN_MORE.length - 1 ? PAN_WAVER_DB * Math.sin(t * (23 + 2.3 * n)) : 0);
          fxDb[k0 + N + m] = up < -75 ? FX_OFF_DB : PAN_DB - L + up;
        }
      }
      this.fxNow = hard;
      if (plucked || this.panNow) this.panNow = [this.note, hard, this.slid, PAN_SLIDE.db * slide, jolt, sw, mu, this.bright, this.room.send]; // for the screen, once struck
    } else if (this.fx === 'whale') {
      const to = (lag) => 1 - Math.exp(-dt / lag);
      if (plucked) this.note = c.bend; else if (c.held) this.note += (c.bend - this.note) * to(WHALE_GLIDE_S);
      this.sing += ((c.held ? 1 : 0) - this.sing) * to(c.held ? WHALE_ON_S : WHALE_OFF_S);
      this.quick += (Math.min(1, 2 * c.shake) - this.quick) * to(0.2);
      this.trill = (this.trill + dt * WHALE_WAVE_HZ) % 1;
      this.size += (WHALE_SIZE_OCT + Math.max(-1, Math.min(1, c.tiltX / CAVE_TILT)) - this.size) * to(WHALE_SIZE_LAG_S);
      const g = this.fxNow = WHALE_LOW_HZ * Math.pow(2, WHALE_OCT * Math.min(1, Math.max(0, this.note)) + WHALE_WAVE_CENTS * this.quick * Math.sin(2 * Math.PI * this.trill) / 1200);
      const g0 = GRID_OCT * Math.log2(g / GRID_LOW_HZ), inc = this.inc, top = this.top, big = this.size * GRID_OCT;
      let power = 0;
      for (let k = 0; k < K; k++) {
        const f = (k + 1) * g, pos = g0 + at[k];
        inc[k] = f * TABLE / this.sr;
        mouthK[k] = gridAt(this.colour, pos) + kT * gridAt(mouth, pos + big);
        fxDb[k] = f >= top ? FX_OFF_DB : weightDb(Math.min(1, (top - f) / (0.2 * top)));
        if (f < top) power += Math.exp((mouthK[k] + fxDb[k]) * 2 * DB);
      }
      // its own loudness, not the reed's: the same whether five partials sound or a hundred, and wherever the mouth's bands fall
      const voice = WHALE_DB - L + weightDb(this.sing) - 10 * Math.log10(power + 1e-30);
      for (let k = 0; k < K; k++) fxDb[k] = Math.max(FX_OFF_DB, fxDb[k] + voice);
    } else if (this.fx === 'cave') {
      const want = c.tiltX >= 0 ? CAVE_OCT * Math.min(1, c.tiltX / CAVE_TILT) : Math.max(-1, c.tiltX / CAVE_TILT);
      this.size += (want - this.size) * (1 - Math.exp(-dt / CAVE_LAG_S));
      const deep = Math.max(0, this.size) / CAVE_OCT, low = [0, weightDb(smooth01(2 * deep)), weightDb(smooth01(2 * deep - 1))];
      const shift = this.size * GRID_OCT, mute = GRID_OCT * Math.log2(FX_MUTE_HZ / GRID_LOW_HZ);
      for (let k = 0; k < K; k++) {
        mouthK[k] = kT * gridAt(mouth, at[k] + shift);
        fxDb[k] = at[k] < mute ? FX_OFF_DB : low[this.sub[k]];
      }
      this.fxNow = Math.pow(2, this.size);
    } else {
      const t = Math.abs(c.tiltX) < ENDLESS_DEAD ? 0 : Math.sign(c.tiltX) * (Math.min(CAVE_TILT, Math.abs(c.tiltX)) - ENDLESS_DEAD) / (CAVE_TILT - ENDLESS_DEAD);
      this.speed += (t * ENDLESS_OCT_S - this.speed) * (1 - Math.exp(-dt / ENDLESS_LAG_S));
      // `pitch` 0 … 1: how far the lowest layer has fallen through its octave. Past either end every partial
      // hands its place to the one an octave away, which is where it sounds already.
      this.pitch -= this.speed * dt;
      const { phase, amp } = this;
      if (this.pitch >= 1) {
        this.pitch -= 1;
        for (let m = 0; m < K; m++) { const from = 2 * m + 1; if (from < K) { phase[m] = phase[from]; amp[m] = amp[from]; } else amp[m] = 0; }
      } else if (this.pitch < 0) {
        this.pitch += 1;
        for (let m = K - 1; m >= 0; m--) { if (m % 2) { phase[m] = phase[(m - 1) / 2]; amp[m] = amp[(m - 1) / 2]; } else amp[m] = 0; }
      }
      const g = f0 * Math.pow(2, -1 - this.pitch), g0 = GRID_OCT * Math.log2(g / GRID_LOW_HZ), inc = this.inc, top = this.top;
      const bell = (x) => { const v = Math.cos(Math.PI * (x + 0.5) / 3); return v * v; };
      const w0 = bell(-1 - this.pitch), w1 = bell(-this.pitch), w2 = bell(1 - this.pitch);
      for (let k = 0; k < K; k++) {
        const n = k + 1, f = n * g, pos = g0 + at[k];
        inc[k] = f * TABLE / this.sr;
        mouthK[k] = gridAt(this.colour, pos) + kT * gridAt(mouth, pos);
        fxDb[k] = f < FX_MUTE_HZ || f >= top ? FX_OFF_DB : weightDb((w0 + (n % 2 ? 0 : w1) + (n % 4 ? 0 : w2)) * Math.min(1, (top - f) / (0.2 * top)));
      }
      this.fxNow = this.speed;
    }
  }

  /** A pluck; `vel` is how hard: 1 = as in the recording, 2 = 12 dB above it (the phone was shaking). Never a kick. */
  hit(tune, vel, dir = 'in') {
    this.tune = tune;
    if (this.slidEarly) this.slidEarly = false; else this.slid = 0;
    this.pending = true;
    this.strength = vel;
    this.outward = dir === 'out';
    return false;
  }

  /**
   * What the page learnt about the pluck just made, a few ms after it (the finger's slide): its direction and,
   * if given, its strength (as `hit`'s vel). Taken only within DIR_S of the pluck; a strength changes the hard
   * pluck's extra the way `hit` would have set it (the click has already sounded and keeps its loudness).
   */
  pluckShape(dir, strength, speed = 0, jolt = 0) {
    if (this.fx === 'pan') { // the slide's speed, px/ms; it may come before its strike has reached us
      if (speed > 0) { this.slid = speed; this.slidEarly = !this.pending && this.since >= DIR_S; }
      // a jolt told by the page (both mouse buttons: a computer does not jolt), as a late jolt of the phone
      if (jolt > this.strength && this.since < DIR_S) this.strength = jolt;
      return;
    }
    if (this.pending) {
      if (dir === 'out') this.outward = true;
      if (strength > 0) { this.swingDb = SWING_DB * (strength - 1); this.strength = strength; }
      return;
    }
    if (this.since >= DIR_S) return;
    // the ring is sounding already: the change glides in over ~40 ms (GLIDE_S), a step would be heard as one
    if (dir === 'out' && !this.outward) { this.outward = true; this.levelOwed += OUT_DB; }
    if (strength > 0 && strength !== this.strength) {
      this.hardOwed += 12 * (strength - this.strength); this.levelOwed += SWING_DB * (strength - this.strength);
      this.sharp += BRIGHT_DB * (strength - this.strength); this.strength = strength;
    }
  }
  pluckDir(dir) { this.pluckShape(dir, 0); }
  /** A handpan's slide for the strike about to come (a take knows it with its hit). */
  slideFirst(speed) { this.slid = speed; this.slidEarly = true; }

  render(l, r, n, c, gain) {
    if (!this.pending && this.level < SILENT_DB && this.grainPos < 0 && !(this.tail > 0)) {
      if (this.amp[0] !== 0 || this.target[0] !== 0) { this.amp.fill(0); this.target.fill(0); }
      this.flow = 0; this.oralFlow = 0; this.blow = 0;
      this.swing = 0;
      this.slept = true;
      return;
    }
    const sr = this.sr, dt = n / sr, K = this.K;
    this.time += dt;
    let plucked = false;
    if (this.pending) {
      this.pending = false;
      plucked = true;
      this.level = this.h.pluckDb + (this.outward ? OUT_DB : 0) + (this.swingDb || 0);   // a wider swing rings louder all the way down
      this.swingDb = 0;
      this.levelOwed = 0; this.hardOwed = 0;
      this.hard = 12 * (this.strength - 1);
      this.sharp = BRIGHT_DB * (this.strength - 1);
      this.since = 0;
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0; // own dice: a track sounds the same every time it is loaded
      this.cross = TONGUE_CROSS_S + TONGUE_SLACK_S * this.seed / 4294967296;
      this.grain = (this.grain + 1) % this.grains.length;
      this.grainPos = 0;
      // one direction for every pluck, towards the player (owner, 2026-11-26: beginners and slow playing pluck one way;
      // the click used to alternate in, out, in…)
      this.grainGain = clickGain(this.strength); // a harder pluck clicks louder
      this.grainSign = this.outward ? -1 : 1;
    } else {
      let rate = this.h.freeDecayDbS;
      if (this.blown) {
        const r = Math.abs(this.blow) * this.blowGain;
        if (this.brake === 'both') { // either way: stopped within a range of breath, driven beyond it
          this.held = r > BOTH.free && r < BOTH.feedAt ? Math.min(1, (r - BOTH.free) / BOTH.dampRise) : 0;
          if (r >= BOTH.feedAt) { const q = r - BOTH.feedAt + BOTH.feedFrom; rate -= BLOWN_OUT[0] * q + BLOWN_OUT[1] * q * q; }
          else rate += BOTH.dampDbS * this.held;
        } else {
          const feeds = this.brake === 'out' ? this.blow > 0 : this.blow <= 0;
          if (feeds) rate -= BLOWN_OUT[0] * r + BLOWN_OUT[1] * r * r;
          else if (this.brake) rate += BLOWN_IN[0] * r + BLOWN_IN[1] * r * r;
        }
        if (rate < 0 && this.level >= this.h.pluckDb + BLOWN_HUM_DB) rate = 0; // the hum has its size
      }
      if (this.fx === 'pan') rate = PAN_SLEEP_DB_S * (1 - this.swell); // the notes die by themselves: this only says when to stop computing
      else if (this.fx && !c.held) rate = FX_RELEASE_DB_S; // nothing else would ever stop it
      this.level -= rate * dt;
      this.hard *= Math.exp(-dt / HARD_S);
      this.sharp *= Math.exp(-dt / BRIGHT_S);
      const glide = 1 - Math.exp(-dt / GLIDE_S);
      this.level += this.levelOwed * glide; this.levelOwed -= this.levelOwed * glide;
      this.hard += this.hardOwed * glide; this.hardOwed -= this.hardOwed * glide;
      this.since += dt;
      // the tap's jolt reaches the sensor after the touch: the pluck grows with it
      const late = pluckOf(c.shake);
      if (this.since < LATE_S && late > this.strength && late > 1) {   // a still phone (late = 1) leaves a slow slide's weak pluck alone
        this.hard += 12 * (late - this.strength);
        this.sharp += BRIGHT_DB * (late - this.strength);
        this.strength = late;
        this.grainGain = clickGain(late);
      }
    }

    // the mouth follows the finger and the phone a little late, as muscles do
    // A tongue cannot jump: it crosses the whole mouth in no less than this.cross s (0.1 … 0.15) (a new finger
    // far from the last one glides there; a dragged finger is slower than that and is followed as it goes).
    // A pluck is no exception (for a while the tongue hurried to the finger in 16 ms at a pluck: every pluck
    // then began on its new overtone at once, which sounded like a machine, not a player).
    const tiltX = this.ownTilt ? 0 : c.tiltX;
    const follow = 1 - Math.exp(-dt / 0.03);
    if (c.held) {
      const reach = dt / this.cross;
      this.aimPos += Math.min(reach, Math.max(-reach, c.tension - this.aimPos));
      this.aimH += Math.min(reach, Math.max(-reach, c.bend - this.aimH));
    }
    this.tonguePos += (this.aimPos - this.tonguePos) * follow;
    this.tongueH += (this.aimH - this.tongueH) * follow;
    this.lips += (lipsOf(c.tiltY, this.fx === 'purr') - this.lips) * (1 - Math.exp(-dt / 0.06));
    // the tip is the quickest part; held out directly (c.tip) it goes where it is led
    this.tip += (Math.max(tipOf(c.sway) * tipShare(tiltX), c.tip || 0) - this.tip) * (1 - Math.exp(-dt / 0.025));

    // steady breathing: out, in, out… the turn is quick but not instant
    // A recorded frame says where the breath was (c.breath = phase + 1): go there. After silence, at once;
    // otherwise (the loop came round to its start) catch up at up to four times the normal pace, no jump.
    if (c.breath >= 1) {
      let gap = (c.breath - 1 - this.breath) % 2;
      if (gap > 1) gap -= 2; else if (gap < -1) gap += 2;
      const reach = this.slept ? 2 : 3 * dt / BREATH_HALF_S;
      this.breath = (this.breath + Math.min(reach, Math.max(-reach, gap)) + 2) % 2;
    }
    this.slept = false;
    this.breath = (this.breath + dt / BREATH_HALF_S) % 2;
    const wave = -Math.tanh(4 * Math.sin(Math.PI * this.breath)) / 0.99933;
    // with a loop running the tremble sits on its sixteenths; without one it runs free at the tempo's rate
    this.trem = c.step >= 0 ? c.step % 1 : (this.trem + dt * c.bpm / 60 * TREMBLE_PER_BEAT) % 1;
    const tremble = 1 + 0.8 * breathShare(tiltX) * Math.min(1, 2 * c.shake) * Math.cos(2 * Math.PI * this.trem);
    const puff = PUFF_LPS * 0.5 * Math.min(2, this.strength) * Math.exp(-this.since / PUFF_S);
    // led by hand: the hand's flow takes over from the cycle (this.led 0 … 1), and the cycle is kept on the hand's side
    const want = c.blowOn ? Math.min(BLOW_MAX, Math.max(-BLOW_MAX, c.blow)) : 0;
    this.hand += (want - this.hand) * (1 - Math.exp(-dt / BLOW_LAG_S));
    this.led += ((c.blowOn ? 1 : 0) - this.led) * (1 - Math.exp(-dt / (c.blowOn ? BLOW_ON_S : BLOW_BACK_S)));
    if (c.blowOn && Math.abs(this.hand) > 0.1) this.breath = this.hand < 0 ? 0.5 : 1.5;
    const steadyFlow = FLOW_LPS * ((1 - this.led) * breathOf(tiltX) * wave + this.led * this.hand) * tremble;
    const out = this.led > 0.5 && Math.abs(this.hand) > 0.02 ? this.hand < 0 : wave < 0;
    const flow = this.flow = steadyFlow + (out ? -puff : puff);
    // Only the breath that goes out through the mouth passes the reed. When the tongue (or its tip) shuts the
    // mouth off, the player breathes through the nose and the reed just rings, with no breath accents.
    const oral = this.oralFlow = flow * this.passage;
    const steady = Math.abs(oral) - puff * this.passage; // the breath without the puff: the puff is added after the ceiling
    this.blow = Math.sign(oral) * Math.max(0, steady) / FLOW_LPS;
    const boost = (1 - this.held) * softClip(this.h.breathDbPerLps * Math.max(0, steady), this.h.breathKneeDb, this.h.breathMaxDb);
    const L0 = softClip(this.level + boost, this.h.levelKneeDb, this.h.levelMaxDb);
    /** How wide the reed swings, 0 … 1 (1 = as wide as its frame lets it): the screen draws it. */
    this.swing = Math.sqrt(Math.exp((L0 - this.h.levelMaxDb) * DB));
    const duck = DAMP_DB * Math.min(1, Math.max(0, 1 - (this.since - DAMP_HOLD_S) / DAMP_RISE_S));
    // the first moments after the finger lets go are the loudest: without this, fast plucks on a ringing reed barely stand out
    const punch = PUNCH_DB * Math.exp(-this.since / PUNCH_S);
    const L = L0 + duck + punch + this.hard + this.h.breathDbPerLps * puff * this.passage;

    if (plucked || this.block++ % this.every === 0) {
      this.tract.gainDb(this.tonguePos, this.tongueH, throatOf(flow), velumOf(this.tonguePos, this.tongueH), this.lips, this.mouth, this.tip);
      // how open the way from the throat to the lips is at its narrowest (the lips themselves aside)
      let narrow = 9;
      for (let k = 8; k < TRACT_N - 3; k++) if (this.tract.d[k] < narrow) narrow = this.tract.d[k];
      this.passage = Math.min(1, Math.max(0, (narrow - PASSAGE_SHUT_CM) / (PASSAGE_OPEN_CM - PASSAGE_SHUT_CM)));
    }
    if (this.fx) this.shapeFx(dt, c, plucked, this.f0, L);
    if (UNPLUCKED[this.fx]) this.grainPos = -1;
    if (this.sea || this.room) this.tail = this.level >= SILENT_DB ? (this.room ? PAN_TUNNEL.tail : WHALE_TAIL_S) : this.tail - dt;
    // the timbre right after a pluck: the hum swells and the top dies away
    const tau = this.prTau;
    let prA = null, prB = null, prW = 0;
    if (this.since < tau[tau.length - 1]) {
      let i = 0;
      while (i < tau.length - 2 && tau[i + 1] <= this.since) i++;
      prA = this.pr[i]; prB = this.pr[i + 1];
      prW = Math.max(0, (this.since - tau[i]) / (tau[i + 1] - tau[i]));
    }
    const { base, mouth, target, amp, phase, inc, buf } = this;
    const sharp = this.fx ? 0 : this.sharp || 0;   // the reed's own brightness from a hard pluck (not the trial instruments')
    const nT = this.nT, kT = this.h.kTract, ref = this.h.ampRef, own = this.mouthK, fxDb = this.fxDb;
    const su = Math.min(1, Math.max(0, (this.tip - SEAL_FROM) / (1 - SEAL_FROM))), sealed = su * su * (3 - 2 * su), seal = this.seal;
    let loudest = 0;
    for (let k = 0; k < K; k++) {
      let x = base[k] + L + (own ? own[k] : kT * mouth[k < nT ? k : nT - 1]) + sealed * seal[k];
      if (fxDb) x += fxDb[k];
      if (prA) x += prA[k] + (prB[k] - prA[k]) * prW;
      if (sharp) x += sharp * this.brightShape[k];
      const a = target[k] = ref * Math.exp(x * DB);
      if (a > loudest) loudest = a;
    }
    // harmonics 66 dB under the loudest are not heard: they are not summed (most of the cost is this sum)
    const floor = Math.max(1e-5, loudest * 5e-4);

    // the tone drifts by a few cents, as a hand-held reed does
    const tm = this.time;
    const drift = (Math.sin(4.6 * tm) + Math.sin(11.9 * tm + 1) + Math.sin(20.7 * tm + 2)) / 1.2247;
    const ratio = Math.pow(2, this.h.jitterCents * drift / 1200);

    for (let i = 0; i < n; i++) buf[i] = 0;
    for (let k = 0; k < K; k++) {
      const a0 = amp[k], a1 = target[k], step = inc[k] * ratio;
      amp[k] = a1;
      let ph = phase[k];
      if (a1 < floor) {
        amp[k] = 0; // it fades in from silence when it comes back
        if (a0 < floor) {
          phase[k] = (ph + step * n) % TABLE;
          continue;
        }
      }
      const da = (amp[k] - a0) / n;
      let a = a0;
      for (let i = 0; i < n; i++) {
        ph += step; a += da;
        buf[i] += a * SIN[(ph | 0) & MASK];
      }
      phase[k] = ph % TABLE;
    }

    if (this.grainPos >= 0) {
      const g = this.grains[this.grain], rate = 48000 / sr, s = this.grainSign * this.grainGain;
      let p = this.grainPos;
      for (let i = 0; i < n && p < g.length - 1; i++, p += rate) {
        const j = p | 0, u = p - j;
        buf[i] += s * (g[j] + (g[j + 1] - g[j]) * u);
      }
      this.grainPos = p < g.length - 1 ? p : -1;
    }

    if (this.clapOn > 0) { // the pan's clap: the shell's high lines, each a turning, falling phasor
      for (const o of this.cl) {
        let re = o.re, im = o.im;
        const c = o.c, sn = o.s;
        for (let i = 0; i < n; i++) { const r2 = re * c - im * sn; im = re * sn + im * c; re = r2; buf[i] += re; }
        o.re = re; o.im = im;
      }
      this.clapOn -= n / this.sr;
    }

    if (this.gu) { // the pan's body: the Gu's boom and the reflections inside, under what the shell plays; then the tunnel
      const g = this.gu, ins = this.inside, { back, mix } = PAN_INSIDE, room = this.room;
      for (let i = 0; i < n; i++) {
        const x = buf[i], y = g.b * (x - g.x2) - g.a1 * g.y1 - g.a2 * g.y2;
        g.x2 = g.x1; g.x1 = x; g.y2 = g.y1; g.y1 = y;
        let wet = 0;
        for (const e of ins) {
          const d = e.buf[e.at];
          e.lp += 0.5 * (x + back * d - e.lp);
          e.buf[e.at] = e.lp; e.at = e.at + 1 === e.buf.length ? 0 : e.at + 1;
          wet += d;
        }
        const dry = x + PAN_GU.gain * y + mix * wet;
        // the tunnel, here and not after the limiter as the whale's sea: many strikes and their echoes must not clip
        buf[i] = room.tick(dry);
      }
    }

    // A hard pluck with its puff of breath is several times too loud for the output. Turned down as a whole
    // (within a millisecond, back up over LIMIT_BACK_S) it stays a loud pluck; left to the tanh below it was
    // cut flat into a buzz, "a tin can lid". The tanh now only rounds what is left.
    let peak = 0;
    for (let i = 0; i < n; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; }
    const was = this.limit;
    const now = Math.min(peak * gain > LIMIT ? LIMIT / (peak * gain) : 1, was + (1 - was) * (1 - Math.exp(-dt / LIMIT_BACK_S)));
    this.limit = now;
    const ramp = Math.min(n, LIMIT_RAMP);
    for (let i = 0; i < n; i++) {
      const y = Math.tanh(buf[i] * gain * (i < ramp ? was + (now - was) * (i + 1) / ramp : now));
      l[i] += y; r[i] += y;
      buf[i] = y;
    }
    if (this.sea) { // the sea answers (the whale; the pan's tunnel is above)
      for (let i = 0; i < n; i++) {
        let wet = 0;
        for (const e of this.sea) {
          const back = e.buf[e.at];
          e.lp += 0.35 * (buf[i] + e.back * back - e.lp);
          e.buf[e.at] = e.lp; e.at = e.at + 1 === e.buf.length ? 0 : e.at + 1;
          wet += e.mix * back;
        }
        l[i] += wet; r[i] += wet;
      }
    }
  }
}

/**
 * The saber (owner, 2026-11-27): a tap lights the blade, a moving phone makes it sing, a sudden stop is a clash.
 * Measured on the classic film sounds (YouTube clips, 2026-11-27):
 * - the hum is a buzzing motor tone: harmonics of 85–91 Hz, the 2nd and 4th the loudest, with a band of buzz at
 *   1–3 kHz only 6 dB under the low part (a television's interference in the original recipe);
 * - lighting is a broadband hiss to 8 kHz that dies in ~0.6 s, under which the hum's lines rise into place;
 * - a swing makes the hum louder and brighter (up to 4–8 kHz) for ~0.3 s, and its lines dip ~8 % in pitch;
 * - a clash is a crackle over the whole band (0–10 kHz), up in 2–10 ms, held almost flat 0.4–0.6 s, its energy
 *   at 2–5 kHz, peaky (crest 5–6: sparks, not a smooth hiss), with whistles falling through it.
 * Beyond the films: the tap's place is the blade's note (a tune of 0 … 1 is an octave from 64 Hz), the hum's colour
 * turns as the blade does (two colours crossfaded by the angle swept, as hobby sabers' "smooth swing"), the pitch
 * rises as a swing speeds up and falls as it slows (Doppler), and the clash is as long and loud as the swing it stopped.
 * The swing is read from the phone's turning (c.spin, 1 = app.js SPIN_FULL_DEG_S) or a finger dragged across the screen.
 */
export const SABER = {
  /** The blade's note at tune 0 (an octave above at tune 1), Hz. */
  lowHz: 64,
  /**
   * The hum's voices (owner, 2026-11-27: the first one was poor and flat; more harmonious hum, rich in overtones):
   * the main one (harmonics 1 … main); two twins a few cents off either way, left and right, their detune breathing
   * slowly and widening in a swing (beats and width); an undertone an octave down with only its odd harmonics
   * (×0.5, 1.5, 2.5 …: a phone plays the upper ones, and through them the ear hears the low one). dB against the main.
   */
  main: 40, twins: 24, twinDb: -4, twinCents: [5, 3], under: 16, underDb: -3,
  /** The hum alone after lighting, dB under its first moment, and how fast it gets there, s (owner, 2026-11-27: −26 dB over ~3 s hummed too loud and too long). */
  idleDb: -34, igniteS: 0.35,
  /** The phone's turning under this (1 = app.js SPIN_FULL_DEG_S: 45 °/s; held still it read up to 16) is a hand holding it, not a swing. */
  turnDead: 0.05,
  /**
   * Taken out of a pocket it lights (owner, 2026-11-27: "up and a turn"): the phone's top was down (c.up at most
   * drawFromUp) and within drawS comes up (at least drawToUp) while turning at least drawTurn. Recorded: from −1.1 to
   * +0.1…+0.2 g (held nearly level) within 0.4 s, turning ~450 °/s, then +0.5 later. Put back (top going down) it does not. Turning alone no longer lights it.
   */
  drawFromUp: -0.4, drawToUp: 0.1, drawS: 2, drawTurn: 0.2,
  /**
   * Put into a pocket it goes out (owner, 2026-11-27): lit, its top held down (c.up at most pocketUp) for pocketS.
   * (The turn of a draw counts within drawS before it comes up: the tilt is smoothed ~0.2 s and lags the turning, so
   * a turn that had to happen while the top still read down was missed — the draw did not work on the phone.)
   */
  pocketUp: -0.6, pocketS: 1,
  /**
   * …and only while the phone is calm (acceleration under steadyAcc, turning under steadyTurn): swinging, the sensor
   * feels the swing's pull towards the hand, up to 7 g, and the smoothed "up" read −1 in the owner's waving and
   * strikes (it put the blade out mid-fight).
   */
  steadyAcc: 0.05, steadyTurn: 0.15,
  /** Lighting: the hum's lines start this much lower and rise into place in sweepS; the hiss dies in hissS. */
  sweepFrom: 0.55, sweepS: 0.25, hissS: 0.22,
  /** A full swing brings the hum up to this, dB under the lighting's flare, brightens it above 300 Hz by up to brightDb, and whooshes. */
  swingTopDb: -2, brightDb: 4, whoosh: 0.035,
  /** How fast the swing is followed up and down, s. A finger crossing the whole screen in 1/fingerFull s is a full swing. */
  swingUpS: 0.02, swingDownS: 0.12, fingerFull: 3,
  /** Doppler: pitch up to this share up while a swing speeds up, down while it slows. */
  doppler: 0.08,
  /** Turns of the hum's colour per full-swing second (two colours crossfaded by the angle swept). */
  wahPerS: 1.6,
  /**
   * A clash: the turning (its peak over the last clashWithinS at least clashFrom) falls under clashRatio of that peak,
   * and the phone's acceleration (c.acc, gravity taken out) reached clashAcc within the last clashAccS (it peaks with the
   * turning, ~0.1 s before the fall is done). From the
   * owner's recorded gestures (2026-11-27, one take each, 60 Hz): strikes stopped short peaked 1150–1950 °/s, fell to
   * 30 % in 67–133 ms, and the phone took 130–200 m/s² as it stopped (6 of 7; the 7th 76); waving peaked 660–1600 °/s
   * and fell as fast at times; around its stops the phone took up to 128 m/s² (within 0.2 s), so the line is 130: it
   * misses one weak strike of the 7 (115). One take of each: to be set again from more. Lunges, stabs and a salute: at most 82. Earlier rules by the
   * turning alone clashed on swings to and fro, or missed real stops (owner). A finger's swing has no acceleration:
   * it clashes by the speed alone.
   */
  clashFrom: 1, clashRatio: 0.3, clashWithinS: 0.15, clashAcc: 1.3, clashAccS: 0.2, clashCoolS: 0.25,
  /** The clash's length, s, at the weakest and the hardest; sparks per second; falling whistles' start, Hz. */
  clashS: [0.3, 0.65], sparks: 1800, whistles: [5600, 4300, 3300],
  /** Left still this long the blade goes out by itself, s, and retracts in retractS. */
  offAfterS: 30, retractS: 0.6,
  /**
   * The pitch follows the phone pushed towards its top (owner, 2026-12-02: the stab as a gesture got in the way of
   * playing it as an instrument; the pitch should rise with the acceleration along its length): c.thrust over
   * thrustFrom (5 m/s²) bends it up, thrustSemis at thrustFull (40 m/s²) and above, followed up in thrustUpS and back
   * in thrustDownS. Only towards the top: a swing pulls the phone towards the hand. In the owner's takes
   * (2026-11-27) waving reached +4 m/s² that way (−105 the other), strikes +20, lunges +32, stabs +43. It replaces the
   * lunge and the stab, moves told apart only when their burst was over (0.03–0.4 s late). An octave at first: half
   * as much the same day (owner: it spoilt the sound), and its lift 3 dB lower.
   */
  thrustFrom: 0.05, thrustFull: 0.4, thrustSemis: 6, thrustUpS: 0.01, thrustDownS: 0.08,
  /**
   * A salute, only with the blade lit: raised (turning at least saluteFrom within saluteAfterS) to stand with its top
   * up towards the head (c.up at least saluteUp, within ~28° of upright: the recorded salute held +0.95…1.0; looking at
   * the screen the phone leans back ~40°, +0.78, as at the end of the strikes' take — no salute; on the phone the
   * first rule, still under 63 °/s for 0.6 s and |tiltX| under 0.2, did not play — owner, 2026-11-27; c.up is signed, so upside down,
   * as in a pocket, is no salute — owner, 2026-11-27: with |tiltY| it played upside down and in a pocket), not
   * leaning sideways (|tiltX| under saluteLean: the salute 0.0–0.1; a pause between strikes leaned 0.4–0.5) and
   * still (turning under saluteStill) for saluteHoldS; again only once it has been lowered (c.up under saluteDown).
   */
  saluteFrom: 0.25, saluteAfterS: 2, saluteUp: 0.88, saluteLean: 0.3, saluteStill: 0.12, saluteHoldS: 0.5, saluteDown: 0.5,
  /** After a move the hum falls back to the idle this fast, dB/s. */
  liftFallDbS: 12,
  /** The salute's tune (our own fanfare, on the blade's note): [semitones over it, seconds] … and the glide between notes, s. */
  tune: [[0, 0.18], [7, 0.18], [12, 0.36], [11, 0.14], [12, 0.14], [16, 0.3], [19, 0.9]], tuneGlideS: 0.03, tuneDb: -6,
};

const sabDb = (n, f) => {
  // the classic hum: 2nd and 4th strongest, the 1st and odd ones lower; then a gentler slope than the films' (richer), and the buzz band at 1–3 kHz
  const low = [0, -4, 0, -7, -4, -9][n] ?? -11 - 0.35 * (n - 6);
  const buzz = 5 * Math.exp(-Math.pow(Math.log2(f / 2000), 2) / (2 * 0.45 * 0.45));
  return low + buzz;
};

export class Saber {
  constructor(sr, f0 = 90) {
    this.sr = sr; this.fx = 'saber';
    this.f0 = f0; this.aimF0 = f0;
    // the hum's partials, voice by voice (SABER.main …): times the note, two colours (A: as measured; B: its odd
    // harmonics up, the even down), left and right gains, which voice (0 main and undertone, 1 and 2 the twins)
    const S = SABER, parts = [];
    const add = (mult, d, odd, lg, rg, voice) => parts.push([mult, d, d + odd, lg, rg, voice]);
    for (let n = 1; n <= S.main; n++) add(n, sabDb(n, n * f0), n === 1 ? 0 : n % 2 ? 3 : -6, 0.75, 0.75, 0);
    for (const [voice, lg, rg] of [[1, 0.45, 0.95], [2, 0.95, 0.45]]) for (let n = 1; n <= S.twins; n++) add(n, sabDb(n, n * f0) + S.twinDb, n % 2 ? -4 : 2, lg, rg, voice);
    for (let j = 1; j <= S.under; j++) add(j - 0.5, j === 1 ? S.underDb : S.underDb - 5 - 0.8 * (j - 2), j % 2 ? 0 : -4, 0.75, 0.75, 0);
    const K = this.K = parts.length;
    this.mult = Float64Array.from(parts, (p) => p[0]);
    this.colA = Float32Array.from(parts, (p) => Math.exp(p[1] * DB)); this.colB = Float32Array.from(parts, (p) => Math.exp(p[2] * DB));
    this.lg = Float32Array.from(parts, (p) => p[3]); this.rg = Float32Array.from(parts, (p) => p[4]);
    this.voice = Uint8Array.from(parts, (p) => p[5]);
    this.phase = Float64Array.from({ length: K }, (_, k) => ((k * 0.6180339887) % 1) * TABLE);
    this.amp = new Float32Array(K); this.target = new Float32Array(K);
    this.bufL = new Float32Array(4096); this.bufR = new Float32Array(4096);
    this.norm = 0.5 / this.colA.reduce((a, b) => a + b, 0) * 1.6;
    this.time = 0;
    this.on = false; this.age = 1e9; this.retract = -1; this.still = 0;
    this.pending = false; this.vel = 1;
    this.sw = 0; this.turn = 0; this.finger = 0; this.lastT = 0; this.lastB = 0; this.wasHeld = false;
    this.fast = 0; this.recent = null; this.at = 0; this.acc = 0; this.stopAcc = 0; this.sinceDown = 1e9; this.sinceDrawTurn = 1e9; this.downFor = 0; this.pocketed = 0; this.cool = 0; this.prevSw = 0; this.dop = 0;
    this.thrust = 0;
    this.move = null; this.moveAge = 0; this.moves = 0; this.lastMove = 0; this.bend = 0;
    this.sinceTurn = 1e9; this.upright = 0; this.armed = true; this.lift = -200;
    this.angle = 0; this.wah = 0;
    this.clashAge = 1e9; this.clashLen = 0; this.clashPow = 0; this.clashes = 0;
    this.whistle = SABER.whistles.map(() => ({ ph: 0, f: 0 }));
    this.seed = 12345;
    this.nz = { low: 0, band: 0 }; this.sp1 = { low: 0, band: 0 }; this.sp2 = { low: 0, band: 0 }; this.hs = { low: 0, band: 0 }; this.lp = 0;
    this.flick = 1; this.flickLeft = 0;
    this.level = -200; this.L = -200;
    // what the worklet and the screen read off a jaw harp
    this.flow = 0; this.oralFlow = 0; this.swing = 0; this.strength = 1; this.blow = 0; this.breath = 0;
    this.tonguePos = 0.5; this.tongueH = 0.5; this.tip = 0;
    /** For the screen: [lit 0/1, hum dB, swing 0 … 1.5, clash 0 … 1, note Hz, colour 0 … 1, blade out 0 … 1, clashes so far, acceleration now, at the last quick stop (1 = app.js ACC_FULL), moves so far, the last move (3 salute; 1 and 2 were the lunge and the stab), where the top points (c.up)]. */
    this.saberNow = [0, -99, 0, 0, f0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  rand() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  hit(tune, vel) {
    this.aimF0 = SABER.lowHz * Math.pow(2, Math.min(1, Math.max(0, tune)));
    this.pending = true; this.vel = vel;
    return false;
  }
  pluckShape() {}
  pluckDir() {}

  /** One band-pass step (Chamberlin state-variable filter), `f` = 2 sin(π fc / sr), `q` = 1/Q. */
  static bp(s, x, f, q) { const hi = x - s.low - q * s.band; s.band += f * hi; s.low += f * s.band; return s.band; }

  /** The salute: standing up still after a turn (SABER.salute…). Sets this.move; true when one began in this block. */
  gesture(c, dt) {
    const S = SABER, was = this.moves, spinNow = c.spin || 0;
    this.sinceTurn = spinNow >= S.saluteFrom ? 0 : this.sinceTurn + dt;
    const up = c.up || 0;
    if (up < S.saluteDown) this.armed = true;
    this.upright = up >= S.saluteUp && Math.abs(c.tiltX || 0) < S.saluteLean && spinNow < S.saluteStill ? this.upright + dt : 0;
    if (this.on && this.armed && this.upright >= S.saluteHoldS && this.sinceTurn <= S.saluteAfterS + S.saluteHoldS) {
      this.armed = false; this.move = 'tune'; this.moveAge = 0; this.moves++; this.lastMove = 3;
    }
    return this.moves > was;
  }

  render(l, r, n, c, gain) {
    const sr = this.sr, dt = n / sr, S = SABER;
    if (this.pending) {
      this.pending = false;
      if (!this.on || this.retract >= 0) { this.on = true; this.age = 0; this.f0 = this.aimF0; }
      else this.age = Math.min(this.age, S.igniteS * 0.25); // lit already: a smaller flare, and the note glides over
      this.retract = -1; this.still = 0;
    }
    // only the selected sound answers the phone: another one selected, a lit blade goes out (owner, 2026-11-27: it lit up under other instruments)
    if (c.active === false) {
      if (!this.on) return void (this.saberNow[0] = this.saberNow[6] = this.swing = 0);
      if (this.retract < 0) this.retract = 0;
      c = { ...c, spin: 0, acc: 0, held: false };
    }
    if (c.active !== false) this.gesture(c, dt);
    // taken out of a pocket: its top was down, and comes up turning
    const up = c.up || 0;
    this.sinceDown = up <= S.drawFromUp ? 0 : this.sinceDown + dt;
    this.sinceDrawTurn = (c.spin || 0) >= S.drawTurn ? 0 : this.sinceDrawTurn + dt;
    this.downFor = up <= S.pocketUp && (c.acc || 0) < S.steadyAcc && (c.spin || 0) < S.steadyTurn ? this.downFor + dt : 0;
    this.saberNow[12] = up;
    if (!this.on) {
      if (!(c.active !== false && up >= S.drawToUp && this.sinceDown <= S.drawS && this.sinceDrawTurn <= S.drawS)) { this.saberNow[0] = 0; this.saberNow[6] = 0; this.swing = 0; return; }
      this.sinceDown = 1e9; this.on = true; this.age = 0; this.f0 = this.aimF0; this.retract = -1; this.still = 0;
    }
    if (this.retract < 0 && this.downFor >= S.pocketS && c.active !== false) { this.retract = 0; this.pocketed++; } // put into a pocket
    this.age += dt; this.time += dt;
    this.f0 += (this.aimF0 - this.f0) * (1 - Math.exp(-dt / 0.015));   // a new note: 0.06 until 2026-12-02, it came late (owner)
    const thrustTo = S.thrustSemis * Math.min(1, Math.max(0, ((c.thrust || 0) - S.thrustFrom) / (S.thrustFull - S.thrustFrom)));
    this.thrust += (thrustTo - this.thrust) * (1 - Math.exp(-dt / (thrustTo > this.thrust ? S.thrustUpS : S.thrustDownS)));

    // the swing: the phone's turning, or a finger dragged (a lifted finger fades out slowly: lifting is no clash)
    const fv = c.held && this.wasHeld ? Math.hypot(c.tension - this.lastT, c.bend - this.lastB) / dt / S.fingerFull : 0;
    this.lastT = c.tension; this.lastB = c.bend; this.wasHeld = c.held;
    this.finger += (fv - this.finger) * (1 - Math.exp(-dt / (c.held ? 0.04 : 0.3)));
    this.turn = Math.max(0, (c.spin || 0) - S.turnDead) / (1 - S.turnDead);
    const want = Math.min(1.5, Math.max(this.turn, this.finger));
    this.sw += (want - this.sw) * (1 - Math.exp(-dt / (want > this.sw ? S.swingUpS : S.swingDownS)));
    const sw = this.sw;
    // Doppler: up while the swing speeds up, down while it slows
    const accel = (sw - this.prevSw) / dt; this.prevSw = sw;
    this.dop += (S.doppler * Math.tanh(accel / 6) - this.dop) * (1 - Math.exp(-dt / 0.05));
    this.angle += sw * dt * S.wahPerS * Math.PI;
    this.wah = Math.pow(Math.sin(this.angle), 2);

    // a clash: the swing stopped short; read off the quick speed (the heard swing above lingers 0.12 s, as long as the peak's memory)
    this.cool -= dt;
    this.fast += (want - this.fast) * (1 - Math.exp(-dt / 0.015));
    const fast = this.fast;
    if (!this.recent) { this.recent = new Float32Array(Math.ceil(S.clashWithinS / dt) + 1); this.accs = new Float32Array(Math.ceil(S.clashAccS / dt) + 1); }
    const recent = this.recent, accs = this.accs;
    recent[this.at % recent.length] = fast; accs[this.at % accs.length] = c.acc || 0; this.at++;
    let peak = 0;
    for (let i = 0; i < recent.length; i++) if (recent[i] > peak) peak = recent[i];
    this.acc = 0;
    for (let i = 0; i < accs.length; i++) if (accs[i] > this.acc) this.acc = accs[i];
    if (peak >= S.clashFrom && fast < S.clashRatio * peak) {
      this.stopAcc = this.acc; // shown: how hard the last quick stop was, clashed or not
      if (this.cool <= 0 && (this.finger > this.turn || this.acc >= S.clashAcc)) {
        this.clashPow = Math.min(1, 0.4 + 0.3 * (peak - S.clashFrom) + 0.3 * Math.max(0, this.acc - S.clashAcc));
        this.clashLen = S.clashS[0] + (S.clashS[1] - S.clashS[0]) * this.clashPow;
        this.clashAge = 0; this.cool = S.clashCoolS; this.clashes++;
        this.whistle.forEach((w, i) => { w.f = S.whistles[i] * (0.85 + 0.3 * this.rand()); });
      }
      recent.fill(0);
    }
    this.clashAge += dt;
    const inClash = this.clashAge < this.clashLen + 0.06;
    const ce = !inClash ? 0 : Math.min(1, this.clashAge / 0.003) * (this.clashAge < this.clashLen ? 1 - 0.3 * this.clashAge / this.clashLen : 0.7 * Math.max(0, 1 - (this.clashAge - this.clashLen) / 0.06));
    const clash = ce * this.clashPow;

    // what the move does to the pitch (semitones) and the hum's floor (dB)
    let lift = -200;
    if (this.move) {
      this.moveAge += dt;
      const t = this.moveAge;
      if (this.move === 'tune') {
        let at = 0, i = 0;
        while (i < S.tune.length && at + S.tune[i][1] <= t) at += S.tune[i++][1];
        if (i >= S.tune.length) { this.move = null; this.bend = 0; }
        else {
          this.bend += (S.tune[i][0] - this.bend) * (1 - Math.exp(-dt / S.tuneGlideS));
          lift = S.tuneDb + (i === S.tune.length - 1 ? -12 * Math.pow((t - at) / S.tune[i][1], 2) : 0);
        }
      }
    } else this.bend *= Math.exp(-dt / 0.05);
    // a push is heard over the idle hum, as loud as it bends (as the stab's rise was)
    if (this.thrust > 0.05) lift = Math.max(lift, S.tuneDb - 9 + 6 * this.thrust / S.thrustSemis);
    // the lift falls back slowly: dropped at once at a move's end, the hum fell a step into near silence (owner, 2026-11-27)
    this.lift = lift >= this.lift ? lift : Math.max(lift, this.lift - S.liftFallDbS * dt);

    // left still, the blade goes out by itself
    this.still = sw > 0.05 || c.held ? 0 : this.still + dt;
    if (this.retract < 0 && this.still > S.offAfterS) this.retract = 0;
    let out = Math.min(1, this.age / 0.15);
    let sweep = S.sweepFrom + (1 - S.sweepFrom) * (1 - Math.exp(-3 * this.age / S.sweepS));
    let fade = 0;
    if (this.retract >= 0) {
      this.retract += dt;
      const u = Math.min(1, this.retract / S.retractS);
      out = 1 - u; sweep *= 1 - 0.55 * u; fade = -40 * u * u;
      if (u >= 1) { this.on = false; this.L = -200; this.amp.fill(0); this.recent?.fill(0); this.swing = 0; this.saberNow[0] = 0; this.saberNow[6] = 0; return; }
    }

    // the hum's level: the lighting's flare dying to the idle hum, the swing over it, a clash over that
    const lit = S.idleDb * (1 - Math.exp(-this.age / S.igniteS));
    const moving = S.idleDb + (S.swingTopDb - S.idleDb) * Math.pow(Math.min(1, sw), 0.8);
    const L = this.L = 10 * Math.log10(Math.pow(10, lit / 10) + Math.pow(10, moving / 10) + Math.pow(10, this.lift / 10) + 10 * clash) + fade;   // a clash: the hum flares too (in the films the low part is most of it)
    this.level = L; this.swing = Math.min(1, sw);
    const ratio = sweep * (1 + this.dop - 0.03 * Math.min(1, sw)) * Math.pow(2, (this.bend + this.thrust) / 12);

    const { amp, target, phase, bufL, bufR, colA, colB, K, mult, lg, rg, voice } = this;
    const f0 = this.f0 * ratio, inc0 = f0 * TABLE / sr, wah = this.wah, g = this.norm * Math.exp(L * DB);
    // the twins' detune breathes slowly and widens in a swing; their loudness sways a little
    const wide = 1 + 2 * Math.min(1, sw), tm = this.time, [c0, c1] = S.twinCents;
    const vRatio = [1, Math.pow(2, wide * (c0 + c1 * Math.sin(2 * Math.PI * 0.23 * tm)) / 1200), Math.pow(2, -wide * (c0 + c1 * Math.sin(2 * Math.PI * 0.31 * tm + 1)) / 1200)];
    const vGain = [1, 1 + 0.25 * Math.sin(2 * Math.PI * 0.17 * tm), 1 + 0.25 * Math.sin(2 * Math.PI * 0.13 * tm + 2)];
    let loudest = 0;
    for (let k = 0; k < K; k++) {
      const f = mult[k] * f0;
      if (f > sr * 0.45) { target[k] = 0; continue; }
      const bright = S.brightDb * Math.min(1, sw) * Math.min(1, Math.max(0, Math.log2(f / 300) / 4));
      const a = target[k] = g * vGain[voice[k]] * (colA[k] * (1 - wah) + colB[k] * wah) * Math.exp(bright * DB);
      if (a > loudest) loudest = a;
    }
    const floor = loudest * 5e-4;
    for (let i = 0; i < n; i++) { bufL[i] = 0; bufR[i] = 0; }
    for (let k = 0; k < K; k++) {
      const a0 = amp[k], a1 = target[k] < floor ? 0 : target[k], step = mult[k] * inc0 * vRatio[voice[k]];
      amp[k] = a1;
      let ph = phase[k];
      if (a0 === 0 && a1 === 0) { phase[k] = (ph + step * n) % TABLE; continue; }
      const da = (a1 - a0) / n, gl = lg[k], gr = rg[k];
      let a = a0;
      for (let i = 0; i < n; i++) { ph += step; a += da; const v = a * SIN[(ph | 0) & MASK]; bufL[i] += gl * v; bufR[i] += gr * v; }
      phase[k] = ph % TABLE;
    }

    // noises: the lighting's hiss, the swing's whoosh, the clash's sparks and whistles; the hum flickers in a clash
    const hiss = 0.35 * Math.exp(-this.age / S.hissS) * (this.retract >= 0 ? 0 : 1) + (this.retract >= 0 ? 0.12 * Math.exp(-this.retract / 0.2) : 0);
    const wh = S.whoosh * Math.min(1.5, sw) * Math.min(1.5, sw);
    const fW = 2 * Math.sin(Math.PI * Math.min(0.2 * sr, 300 + 1500 * Math.min(1, sw)) / sr);
    const fH = 2 * Math.sin(Math.PI * 2000 / sr), f1 = 2 * Math.sin(Math.PI * 2600 / sr), f2 = 2 * Math.sin(Math.PI * 4400 / sr);
    const pSpark = S.sparks / sr;
    const nz = this.nz, s1 = this.sp1, s2 = this.sp2;
    for (let i = 0; i < n; i++) {
      const x = 2 * this.rand() - 1;
      let y = 0;
      if (hiss > 1e-4) y += hiss * Saber.bp(this.hs, x, fH, 1); // the hiss, round 2 kHz as in the films
      if (wh > 1e-4) y += wh * Saber.bp(nz, x, fW, 0.8);
      if (clash > 1e-4) {
        if (inClash && --this.flickLeft <= 0) { this.flick = 1 + 0.8 * (this.rand() - 0.5); this.flickLeft = (sr / 40) | 0; }
        const spark = this.rand() < pSpark ? (this.rand() < 0.5 ? -1 : 1) * (0.3 + 1.7 * this.rand()) : 0;
        this.lp += 0.45 * (spark + 0.1 * x - this.lp); // the sparks' own crack, under ~6 kHz (the films have little above 8)
        y += clash * (0.2 * Saber.bp(s1, spark + 0.08 * x, f1, 0.3) + 0.15 * Saber.bp(s2, spark + 0.08 * x, f2, 0.3) + 0.12 * this.lp);
        bufL[i] *= this.flick; bufR[i] *= this.flick;
      }
      bufL[i] += y; bufR[i] += y;
    }
    if (clash > 1e-4) {
      for (const w of this.whistle) {
        const decay = Math.exp(-dt / (this.clashLen * 0.6));
        const fStep = w.f * TABLE / sr, a = 0.07 * clash;
        let ph = w.ph;
        for (let i = 0; i < n; i++) { ph += fStep; const v = a * SIN[(ph | 0) & MASK]; bufL[i] += v; bufR[i] += v; }
        w.ph = ph % TABLE; w.f = Math.max(700, w.f * decay);
      }
    }
    const k = gain / 0.08;
    for (let i = 0; i < n; i++) { l[i] += Math.tanh(bufL[i] * k); r[i] += Math.tanh(bufR[i] * k); }
    const now = this.saberNow;
    now[0] = 1; now[1] = L; now[2] = sw; now[3] = clash; now[4] = this.f0; now[5] = wah; now[6] = out; now[7] = this.clashes; now[8] = this.acc; now[9] = this.stopAcc; now[10] = this.moves; now[11] = this.lastMove;
  }
}
