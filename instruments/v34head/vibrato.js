/**
 * The line's phase jitter, made a vibrato (owner, 2026-11-27, on the left/right tilt in place of the pre-emphasis,
 * which was hardly heard): a real line shakes a carrier's phase at the mains' 50 Hz by a few degrees; here each modem's
 * whole sound goes through a delay swinging at a voice's vibrato rate, so every line in it bends up and down by the same
 * cents. Level: none (owner, 2026-11-27); tipped left, up to on its side: a light one, up to ±LEFT_CENTS; right: a
 * deep one, up to ±RIGHT_CENTS, faster. The two modems swing at rates 7 % apart and out of step, so they beat.
 */
const LEFT_CENTS = 20, RIGHT_CENTS = 80, DEAD = 0.12, RATE_HZ = [4, 7], GLIDE_S = 0.08, LEN = 2048;

export class Vibrato {
  constructor(sr, skew = 1, phase = 0) {
    this.sr = sr; this.skew = skew; this.ph = phase; this.depth = 0; this.want = 0;
    this.buf = new Float32Array(LEN); this.w = 0;
    this.g = 1 - Math.exp(-1 / (GLIDE_S * sr));
  }
  /** The phone's tilt, −1 (left, on its side) … 1 (right); `want` in ± cents. */
  tilt(x) {
    const k = Math.min(1, Math.max(0, (Math.abs(x) - DEAD) / (1 - DEAD)));
    this.want = (x < 0 ? LEFT_CENTS : RIGHT_CENTS) * k * k * (3 - 2 * k);
  }
  /** How deep now, ± cents. */
  get cents() { return Math.round(this.want); }
  tick(x) {
    this.depth += (this.want - this.depth) * this.g;
    const hz = (RATE_HZ[0] + (RATE_HZ[1] - RATE_HZ[0]) * this.depth / RIGHT_CENTS) * this.skew;
    this.ph = (this.ph + 2 * Math.PI * hz / this.sr) % (2 * Math.PI);
    // a delay d(t) = D·sin bends the pitch by 1 − d'(t): its peak 2π·hz·D is the wanted deviation
    const dev = Math.pow(2, this.depth / 1200) - 1, D = dev / (2 * Math.PI * hz) * this.sr;
    const d = 2 + D * (1 + Math.sin(this.ph)); // samples, never below 2
    this.buf[this.w] = x;
    const r = this.w - d + LEN, i = Math.floor(r), f = r - i;
    const a = this.buf[i % LEN], b = this.buf[(i + 1) % LEN];
    this.w = (this.w + 1) % LEN;
    return a + (b - a) * f;
  }
}
