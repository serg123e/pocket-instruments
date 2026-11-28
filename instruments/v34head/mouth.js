/**
 * The modems' sound through a mouth, as the jaw harp's partials go through it in Rezina: the same Tract (the tube from
 * throat to lips, lib/jawharp.js), its gain at every frequency, here applied to a whole sound — short-time Fourier
 * transform, 512 samples with √Hann windows, a new window every 256 (perfect reconstruction when the gains stand
 * still), each bin times the mouth's gain there. The tongue (0 … 1: back … forward, low … high) glides to the finger
 * over GLIDE_S, as the harp's does. The loudness through the mouth is kept: the gains are scaled so that a flat sound
 * of 300 Hz – 3.8 kHz (where the modems are) comes out as loud whatever the tongue does; only the colour changes.
 */
import { Tract, HARP, velumOf } from './lib/jawharp.js';

const N = 512, HOP = N / 2, GLIDE_S = 0.04, LIPS = 0.6, BAND = [300, 3800], SHARP = 2;

/** In-place radix-2 FFT of (re, im), length a power of 2; inverse when `inv`. */
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

export class Mouth {
  constructor(sr) {
    this.sr = sr;
    this.win = Float64Array.from({ length: N }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
    const freqs = Float64Array.from({ length: N / 2 + 1 }, (_, k) => Math.max(1, k) * sr / N);
    this.tract = new Tract(freqs); this.db = new Float64Array(freqs.length); this.gain = new Float64Array(freqs.length).fill(1);
    this.band = freqs.map((f) => (f >= BAND[0] && f <= BAND[1] ? 1 : 0));
    this.inBuf = new Float64Array(N); this.outBuf = new Float64Array(N); this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.fill = 0; this.read = 0;
    this.pos = 0.5; this.height = 0.5; this.wantPos = 0.5; this.wantHeight = 0.5; this.sharp = 0; this.wantSharp = 0;
    this.shape();
  }

  /** Where the finger puts the tongue (0 … 1 each). */
  tongue(pos, height) { this.wantPos = pos; this.wantHeight = height; }

  /** Pumped in Phase 3 (ring.js): the mouth's peaks and troughs deepened, up to (1 + SHARP)× in dB at 1. */
  sharpen(v) { this.wantSharp = v; }

  /** The mouth's gain at every bin, for the tongue (and the sharpening) as they are now. */
  shape() {
    const { db, gain, band } = this, k = HARP.kTract * (1 + SHARP * this.sharp);
    this.tract.gainDb(this.pos, this.height, 1, velumOf(this.pos, this.height), LIPS, db);
    let p = 0, w = 0;
    for (let i = 0; i < db.length; i++) {
      gain[i] = Math.pow(10, k * db[i] / 20); if (band[i]) { p += gain[i] * gain[i]; w++; }
    }
    const norm = 1 / Math.sqrt(p / w);
    for (let i = 0; i < gain.length; i++) gain[i] *= norm;
  }

  /** One sample in, one out (N samples late: 10.7 ms at 48 kHz). */
  tick(x) {
    const out = this.outBuf[this.read];
    this.inBuf[HOP + this.fill] = x; this.outBuf[this.read] = 0;
    this.read++; this.fill++;
    if (this.fill === HOP) this.hop();
    return out;
  }

  hop() {
    const { inBuf, outBuf, re, im, win, gain } = this, dt = HOP / this.sr, g = 1 - Math.exp(-dt / GLIDE_S);
    this.pos += (this.wantPos - this.pos) * g; this.height += (this.wantHeight - this.height) * g; this.sharp += (this.wantSharp - this.sharp) * g;
    this.shape();
    for (let i = 0; i < N; i++) { re[i] = inBuf[i] * win[i]; im[i] = 0; }
    fft(re, im, false);
    for (let k = 0; k <= N / 2; k++) {
      re[k] *= gain[k]; im[k] *= gain[k];
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    fft(re, im, true);
    // the next window starts where this one is half way: what is already summed moves to the front
    for (let i = 0; i < HOP; i++) { outBuf[i] = outBuf[i + HOP] + re[i] * win[i]; outBuf[i + HOP] = re[i + HOP] * win[i + HOP]; }
    inBuf.copyWithin(0, HOP);
    this.fill = 0; this.read = 0;
  }
}
