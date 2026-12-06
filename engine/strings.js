// The harp, Mode.HARP_STRINGS (owner, 2026-11-30: "make a harp"). No Kotlin yet: web only.
// Strings drawn across the screen: a touch plucks the string under it, a finger drawn across the strings plucks each
// one it crosses (a glissando). Each string is a plucked-string model (Karplus–Strong: a delay line as long as one
// period, a loss filter in its loop, a fractional allpass for tuning), plucked at the place touched by a fingertip.
//
// What makes it a harp and not a guitar (owner, 2026-11-30: "it sounds more like a guitar; a harp has that long
// resonator below"): the strings run down into a long tapered soundbox, its soundboard along its top, each string
// tied to the board at its own place (the bass near the wide bottom, the treble up by the narrow top). The board and
// the box are modes (MODES below) that each string drives by the mode's shape where it is tied, so every string is
// coloured its own way; the strings themselves radiate little. The board drives the strings back: none is damped, so
// the others answer a plucked one (the harp's halo). Harpists pluck with the pad of the finger near the middle of the
// string, so the pluck is soft and round; the higher partials die fast and leave a nearly pure tone ringing.

export const STRINGS = {
  /** The strings, lowest first: two octaves of C major (a lever harp in C), C3 … C5. */
  notes: [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72],
  /** How long a string's fundamental rings, s to −60 dB: the low ones long, the high ones short (T60 at C3, at C5). */
  t60Low: 9, t60High: 3,
  /** The loss in the loop: a one-pole low-pass (0 none … 1 all): the higher partials die much faster than the fundamental. */
  lossPole: 0.3,
  /**
   * Where along its length the string is plucked, of its length from the soundboard: most of the screen is the middle
   * (round, as harpists play); only right by the soundboard is it thin and bright ("près de la table"); the place
   * goes as its square.
   */
  pluckMid: 0.5, pluckBoard: 0.1,
  /** The fingertip's pad: the pull smoothed over this share of the string (weak … strong): a soft, round pluck. */
  padWeak: 0.09, padStrong: 0.04,
  /** A string plucked while ringing: the finger stops it first, this much of its swing stays. */
  stopKeep: 0.25,
  /**
   * The soundbox and its board: modes [Hz, Q, gain]; mode m's shape along the board is sin((m + 1) π x), the bass tied
   * at x = tieLow (by the wide bottom), the treble at tieHigh.
   */
  modes: [[92, 9, 1], [148, 10, 0.9], [205, 10, 0.8], [282, 11, 0.7], [365, 10, 0.6], [470, 9, 0.5], [600, 8, 0.4], [760, 7, 0.32], [980, 6, 0.25], [1300, 5, 0.18], [1750, 4, 0.12]],
  tieLow: 0.86, tieHigh: 0.14,
  /** How much the strings themselves are heard against the board, and how strongly the board drives them back. */
  direct: 0.15, board: 1.0, back: 0.0005,
  /**
   * Each string's pluck scaled so that none is lost or sticks out: the board answers some notes far more than others
   * (G3 by its tie sat ~17 dB under D3); measured, three quarters of the difference taken away, the rest is the harp's own.
   */
  even: [1.06, 0.55, 0.81, 1.00, 2.35, 0.89, 1.03, 1.34, 0.89, 1.63, 2.15, 1.47, 1.06, 1.14, 1.00],
  /** Low strings to the left, high to the right, up to this far (−1 … 1). */
  spread: 0.5,
  /** Under this the harp sleeps. */
  quiet: 2e-5,
};

class Str {
  constructor(sr, midi) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), S = STRINGS, d = S.lossPole, w = 2 * Math.PI * f / sr;
    this.f = f;
    // the loop: N whole samples, the loss filter's own delay at f, the allpass the rest
    const lpDelay = Math.atan2(d * Math.sin(w), 1 - d * Math.cos(w)) / w;
    const period = sr / f, n = Math.floor(period - lpDelay - 0.1);
    const frac = period - lpDelay - n;
    this.ap = (1 - frac) / (1 + frac);
    this.buf = new Float32Array(n);
    this.n = n; this.i = 0; this.lp = 0; this.apX = 0; this.apY = 0;
    const u = (midi - S.notes[0]) / (S.notes[S.notes.length - 1] - S.notes[0]);
    // the loss so that the fundamental rings T60: the low-pass alone already takes a little of it each period
    const t60 = S.t60Low * Math.pow(S.t60High / S.t60Low, u), lpGain = (1 - d) / Math.sqrt(1 - 2 * d * Math.cos(w) + d * d);
    this.loss = Math.pow(10, -3 / (t60 * f)) / lpGain;
    this.amp = 0;
    this.u = u;
    this.pan = (u * 2 - 1) * S.spread;
  }

  /** A pluck at `at` (of the length from the soundboard), `vel` 1 = middling. */
  pluck(at, vel, even = 1) {
    const S = STRINGS, n = this.n, b = this.buf, k = Math.max(1, Math.min(n - 2, Math.round(at * n)));
    const pad = S.padWeak + (S.padStrong - S.padWeak) * Math.min(1, Math.max(0, (vel - 0.5) / 1.1));
    const a = 0.3 * vel * even, shape = new Float32Array(n);
    // the string pulled aside at k, rounded over the pad's width: a triangle smoothed both ways
    const halfW = Math.max(1, Math.round(pad * n / 2));
    for (let j = 0; j < n; j++) shape[j] = j <= k ? j / k : (n - j) / (n - k);
    const sm = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      let s = 0, c = 0;
      for (let q = Math.max(0, j - halfW); q <= Math.min(n - 1, j + halfW); q++) { s += shape[q]; c++; }
      sm[j] = s / c;
    }
    let mean = 0;
    for (let j = 0; j < n; j++) mean += sm[j];
    mean /= n;
    for (let j = 0; j < n; j++) { const q = (this.i + j) % n; b[q] = S.stopKeep * b[q] + a * (sm[j] - mean); }
    this.amp = Math.max(this.amp, a);
  }

  /** One sample out of the string where it is tied to the board; `push`: what the board gives it back. */
  tick(push) {
    const b = this.buf, x = b[this.i], d = STRINGS.lossPole;
    this.lp = (1 - d) * x + d * this.lp;
    const v = this.loss * this.lp + push;
    // the tuning's fraction
    const y = this.ap * (v - this.apY) + this.apX;
    this.apX = v; this.apY = y;
    b[this.i] = y;
    this.i = this.i + 1 === this.n ? 0 : this.i + 1;
    return x;
  }
}

export class Harp {
  constructor(sr) {
    this.sr = sr;
    const S = STRINGS;
    this.strings = S.notes.map((m) => new Str(sr, m));
    // each mode: a resonator (a two-pole band-pass, its peak gain g: a stronger one fed back into the strings rang up
    // without end), how each string drives it and is driven back
    this.modes = S.modes.map(([f, q, g], m) => {
      const r = Math.exp(-Math.PI * f / (q * sr)), w = 2 * Math.PI * f / sr;
      const shape = this.strings.map((s) => Math.sin((m + 1) * Math.PI * (S.tieLow + (S.tieHigh - S.tieLow) * s.u)));
      return { a1: 2 * r * Math.cos(w), a2: -r * r, norm: (1 - r * r) / 2 * g, shape, x1: 0, x2: 0, y2: 0 };
    });
    this.asleep = true;
    /** For the screen: each string's swing, 0 … 1, and [the last string plucked, its vel, plucks]. */
    this.stringsNow = new Float32Array(S.notes.length);
    this.pluckNow = [-1, 0, 0];
    this.out = new Float32Array(S.notes.length);
    this.peak = new Float32Array(S.notes.length);
  }

  /** A pluck: `tune` = (string + place) / strings, the place 0 at the neck … 1 at the soundboard; `vel` 1 = middling. */
  hit(tune, vel) {
    const N = this.strings.length, x = Math.max(0, Math.min(0.9999, tune)) * N, k = Math.floor(x), place = Math.min(1, Math.max(0, (x - k - 0.02) / 0.96));
    const S = STRINGS, at = S.pluckMid + (S.pluckBoard - S.pluckMid) * place * place;
    this.strings[k].pluck(at, Math.max(0.3, Math.min(2, vel || 1)), S.even[k]);
    this.pluckNow = [k, vel, this.pluckNow[2] + 1];
    this.asleep = false;
    return false;
  }

  pluckShape() {}

  render(l, r, n, c, gain) {
    if (this.asleep) return;
    const S = STRINGS, strs = this.strings, modes = this.modes, K = strs.length, M = modes.length, out = this.out, peak = this.peak;
    const g = gain * 5, back = -S.back, direct = S.direct, board = S.board;
    // flat, for speed: the mode shapes at the strings' ties, the modes' states, the strings' sides
    const sh = this.sh || (this.sh = Float64Array.from({ length: K * M }, (_, q) => modes[q % M].shape[Math.floor(q / M)]));
    const side = this.side || (this.side = Float64Array.from(strs, (st) => 0.5 + 0.5 * st.pan));
    // the box is wide: its modes sound from all of it, a little to one side or the other by turns
    const mside = this.mside || (this.mside = Float64Array.from(modes, (_, m) => 0.5 + (m % 2 ? 0.15 : -0.15) * Math.min(1, m / 3)));
    const y1 = this.my1 || (this.my1 = new Float64Array(M));
    peak.fill(0);
    let loud = 0;
    for (let j = 0; j < n; j++) {
      // the strings, each pushed by the board where it is tied
      let dl = 0, dr = 0;
      for (let k = 0, q = 0; k < K; k++) {
        let push = 0;
        for (let m = 0; m < M; m++, q++) push += sh[q] * y1[m];
        const y = strs[k].tick(back * push);
        out[k] = y;
        const a = y < 0 ? -y : y; if (a > peak[k]) peak[k] = a;
        dl += (1 - side[k]) * y; dr += side[k] * y;
      }
      // the board and the box, driven by every string where it is tied
      let bl = 0, br = 0;
      for (let m = 0; m < M; m++) {
        const md = modes[m];
        let drive = 0;
        for (let k = 0, q = m; k < K; k++, q += M) drive += sh[q] * out[k];
        const y = md.a1 * y1[m] + md.a2 * md.y2 + md.norm * (drive - md.x2);
        md.x2 = md.x1; md.x1 = drive; md.y2 = y1[m]; y1[m] = y;
        bl += (1 - mside[m]) * y; br += mside[m] * y;
      }
      const L = direct * dl + board * bl, R = direct * dr + board * br;
      l[j] += g * L; r[j] += g * R;
      const a = (L < 0 ? -L : L) + (R < 0 ? -R : R); if (a > loud) loud = a;
    }
    let any = loud > S.quiet;
    for (let k = 0; k < K; k++) { strs[k].amp = peak[k]; this.stringsNow[k] = Math.min(1, peak[k] / 0.3); if (peak[k] > S.quiet) any = true; }
    if (!any) {
      this.asleep = true;
      for (const s of strs) { s.buf.fill(0); s.lp = s.apX = s.apY = 0; }
      for (const md of modes) md.x1 = md.x2 = md.y2 = 0;
      y1.fill(0);
    }
  }
}
