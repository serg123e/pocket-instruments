/**
 * Phase 3 ringing in harmonics when the phone is pumped (owner, 2026-11-27: the overtones at 2–3 × the carrier were
 * "hard sand", the vibrato not heard in TRN — its scrambler spreads it evenly over the band, a hiss; "let the mouth pick
 * out narrow harmonics and hold down the rest, something tonal"). The QAM goes round a loop 1/F0_HZ long (a comb:
 * peaks at every multiple of 150 Hz, the probing comb's own lines), so the hiss rings as a drone of harmonics; the
 * mouth, sharpened by as much (mouth.js `sharpen`), then picks one or two of them as a jaw harp's mouth does, and the
 * finger's tongue plays them. `amount` 0 … 1: dry … the loop's feedback at G_MAX (peaks ~40 dB over the troughs);
 * the loudness is kept.
 */
const F0_HZ = 150, G_MAX = 0.985, DAMP = 0.6, GLIDE_S = 0.03;

export class Ring {
  constructor(sr) {
    this.T = Math.round(sr / F0_HZ); this.buf = new Float32Array(this.T); this.at = 0; this.lp = 0;
    this.amount = 0; this.want = 0; this.g = 1 - Math.exp(-1 / (GLIDE_S * sr));
  }
  /** How much, 0 … 1 (glides over GLIDE_S). */
  set(v) { this.want = v; }
  tick(x) {
    this.amount += (this.want - this.amount) * this.g;
    const a = this.amount;
    if (a < 1e-4 && this.want === 0) { this.buf[this.at] = 0; this.at = (this.at + 1) % this.T; this.lp = 0; return x; }
    const fb = G_MAX * Math.sqrt(a);
    // the loop: what went round T samples ago, a little duller (the higher harmonics ring shorter), fed back
    this.lp += DAMP * (this.buf[this.at] - this.lp);
    const y = x + fb * this.lp;
    this.buf[this.at] = y; this.at = (this.at + 1) % this.T;
    // a hiss through it comes out 1 / (1 − fb²) as strong: scaled back
    return (1 - a) * x + a * y * Math.sqrt(1 - fb * fb);
  }
}
