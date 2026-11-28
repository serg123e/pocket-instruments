/**
 * Two V.34 modems talking, played live: a port of ~/dev/v34handshake/v34_handshake_sim.py (Phases 2 and 3: the
 * DSP of DSPToolkit, the order of CallerModem / AnswererModem and the timing of HandshakeSimulator) to a sample-by-
 * sample player, so that a finger and the phone can stretch it:
 *
 *   tap      → our modem (the caller) runs Phase 2 up to its L1 probing and holds L1 while the finger stays;
 *   let go   → it finishes L1 (at least the spec's 0.16 s), then L2 and INFO1c; the answering modem, which was waiting
 *              for that, carries on, and both run Phase 3 to its end (the caller's J').
 *   lay flat … upright → the symbol rate of Phase 3, live, one of V.34's six with its pair of carriers (RATES):
 *              flat 2400 … upright 3429 symbols/s — the TRN's hiss narrower or wider, S's two lines closer or further;
 *   (tilt ↔ is the line's phase jitter, a vibrato after the modems: vibrato.js);
 *   pumping the phone up and down (the jaw harp's breath) → `open`: L1 grows a hum an octave under the comb, the
 *              lines between its lines, overtones over 3.75 kHz, every line breathing (`Bloom`); Phase 3 rings in
 *              harmonics the mouth picks from (ring.js, the worklet). Still, it is the plain comb, still known;
 *   a finger on the screen while a TRN plays holds it (`trnHeld`): it does not end until the finger is up.
 *
 * What is fixed (INFO, tones A/B, the answerer's own L1/L2) is made once, as the sim makes it; what a player stretches
 * (the caller's L1, both TRN) runs live. Times are the sim's, at 48 kHz, except where real modems are short
 * (owner, 2026-11-27: "the service sequences between the main ones are far too long, heard as notes; in reality they
 * are a short ripple"):
 *   - tones A and B last 25–40 ms (the sim: 60–250 ms), the answerer's 1800 Hz guard tone 7 dB under tone A (the sim:
 *     as loud), as under its INFO;
 *   - S, S̄ and PP are what V.34 sends, not a tone on the carrier (the sim's shortcut): S alternates two points of the
 *     constellation (two lines at the carrier ± 1500 Hz, beating), S̄ is S turned over, PP a flat periodic sequence
 *     (here a Zadoff–Chu one of 48 symbols: a short hiss); MD (manufacturer-defined, usually empty) is left out.
 */

export const SR = 48000;
const SYM_RATE = 3000, SPS = SR / SYM_RATE, INFO_BAUD = 600, SPB = SR / INFO_BAUD;
const FC = { call: 1829, ans: 1920 }, INFO_FC = { call: 1200, ans: 2400 }, GUARD_HZ = 1800;
const LINE_DELAY_S = 0.025;

/** HandshakeConfig, the parts Phases 2 and 3 use. */
export const CFG = {
  l1: 0.16, l2: 0.40, toneAb1: 0.02, toneAb2: 0.01, toneA2: 0.04, guardDb: -7,
  s: 128, sBar: 16, md: 0, pp: 48, trnAns: 5000, trnCall: 7000, j: 8, jPrime: 3,
  volInfo: 0.25, volTone: 0.30, volProbing: 0.30, volQam: 0.30,
};
/** V.34's symbol rates and their carriers [rate, low, high] (the caller sends on the low one, the answerer on the high,
 *  as the sim's 1829 / 1920 Hz); 3429 has one carrier. Level is 3000, the sim's rate. */
export const RATES = [[2400, 1600, 1800], [2743, 1646, 1829], [2800, 1680, 1867], [3000, 1800, 2000], [3200, 1829, 1920], [3429, 1959, 1959]];

const INFO0C = '111101110010111111111000101000101110110001111011';
const INFO0A = '111101110010101111111000010001000111110110011111';
const INFO1C = '0111101110010000110000000001100011000010111000' + '010111000010111000010000101010100100100000000011001010100010000111';
const INFO1A = '11110111001010000000000000000000000111100100' + '001011000000000000010011011000011011111';
const J_PATTERN = [0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1];
const JB_PATTERN = [1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1];
const PROBING_PHASES = { 150: 0, 300: 180, 450: 0, 600: 0, 750: 0, 1050: 0, 1350: 0, 1500: 0, 1650: 180, 1950: 0, 2100: 0,
  2250: 180, 2550: 0, 2700: 180, 2850: 0, 3000: 180, 3150: 180, 3300: 180, 3450: 180, 3600: 0, 3750: 0 };
const PROBING_HZ = []; for (let f = 150; f < 3900; f += 150) if (![900, 1200, 1800, 2400].includes(f)) PROBING_HZ.push(f);
const TAU = 2 * Math.PI;

// ---------- DSPToolkit

function applyFade(sig, ms = 2) {
  const n = Math.floor(SR * ms / 1000);
  if (n <= 1 || sig.length < 2 * n) return sig;
  for (let i = 0; i < n; i++) { const r = i / (n - 1); sig[i] *= r; sig[sig.length - 1 - i] *= r; }
  return sig;
}

/** Root-raised-cosine, unit energy (get_rrc_filter). */
function rrc(sps, span, alpha) {
  const L = span * sps + 1, h = new Float64Array(L);
  for (let i = 0; i < L; i++) {
    const t = (i - span * sps / 2) / sps;
    if (t === 0) h[i] = 1 - alpha + 4 * alpha / Math.PI;
    else if (alpha !== 0 && Math.abs(Math.abs(t) - 1 / (4 * alpha)) < 1e-12) {
      h[i] = (alpha / Math.SQRT2) * ((1 + 2 / Math.PI) * Math.sin(Math.PI / (4 * alpha)) + (1 - 2 / Math.PI) * Math.cos(Math.PI / (4 * alpha)));
    } else {
      h[i] = (Math.sin(Math.PI * t * (1 - alpha)) + 4 * alpha * t * Math.cos(Math.PI * t * (1 + alpha))) / (Math.PI * t * (1 - (4 * alpha * t) ** 2));
    }
  }
  let e = 0; for (const v of h) e += v * v; e = Math.sqrt(e);
  return h.map((v) => v / e);
}

/** numpy.convolve(x, h, 'same') for a sparse x (one value every `step` samples). */
function shapeSymbols(values, step, h) {
  const n = values.length * step, out = new Float64Array(n), c = (h.length - 1) >> 1;
  values.forEach((v, j) => {
    if (!v) return;
    const at = j * step;
    for (let k = 0; k < h.length; k++) { const i = at + k - c; if (i >= 0 && i < n) out[i] += v * h[k]; }
  });
  return out;
}

const RRC_INFO = rrc(SPB, 10, 0.75);
/** The QAM's RRC (α 0.25, ±8 symbols) at any point in symbol times, scaled as the sim's at 16 samples a symbol, so that
 *  every rate is as loud: a table of 256 points a symbol, read with linear steps between them. */
const QAM_RRC = (() => {
  const L = 16 * SPS, h16 = rrc(SPS, 16, 0.25), n = 16 * 256 + 1, raw = rrc(256, 16, 0.25);
  const k = h16[L / 2] / raw[n >> 1];
  return raw.map((v) => v * k);
})();
const rrcAt = (tau) => { const x = (tau + 8) * 256; if (x <= 0 || x >= QAM_RRC.length - 1) return 0; const i = x | 0; return QAM_RRC[i] + (QAM_RRC[i + 1] - QAM_RRC[i]) * (x - i); };

/** INFO: DPSK at 600 baud, RRC-shaped (gen_info_dpsk). */
function genInfo(bits, fc, vol, guard = false, phase0 = 0) {
  let state = 1;
  const sym = [...bits].map((b) => (b === '1' ? (state *= -1) : state));
  const env = shapeSymbols(sym, SPB, RRC_INFO), out = new Float32Array(env.length);
  for (let i = 0; i < env.length; i++) {
    const t = i / SR;
    out[i] = env[i] * Math.cos(TAU * fc * t + phase0) * vol + (guard ? vol * 0.45 * Math.cos(TAU * GUARD_HZ * t) : 0);
  }
  return { audio: out, phase: (phase0 + TAU * fc * (env.length / SR)) % TAU };
}

/** A tone, optionally turned over (phase reversal) after dur1 (gen_tone). */
function genTone(freq, dur1, dur2 = 0, phase0 = 0, vol = 0.3, guardHz = 0, guardPhase = 0, transMs = 1.5, guardVol = vol) {
  const n1 = Math.round(dur1 * SR), n2 = Math.round(dur2 * SR), n = n1 + n2, out = new Float32Array(n);
  let start = n, end = n;
  if (n2 > 0) {
    const trans = Math.max(2, Math.min(Math.round(transMs / 1000 * SR), n));
    start = Math.max(0, n1 - (trans >> 1)); end = Math.min(n, start + trans);
  }
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 1;
    if (n2 > 0) env = i < start ? 1 : i < end ? Math.cos(Math.PI * (i - start) / (end - start)) : -1;
    out[i] = vol * Math.cos(TAU * freq * t + phase0) * env + (guardHz > 0 ? guardVol * Math.cos(TAU * guardHz * t + guardPhase) : 0);
  }
  let ph = (phase0 + TAU * freq * (n / SR)) % TAU;
  if (n2 > 0) ph = (ph + Math.PI) % TAU;
  const gp = guardHz > 0 ? (guardPhase + TAU * guardHz * (n / SR)) % TAU : guardPhase;
  return { audio: out, phase: ph, guardPhase: gp };
}

/** One period of the probing comb (all tones are multiples of 150 Hz: 320 samples), before its volume. */
const PROBE = Float32Array.from({ length: SR / 150 }, (_, i) => {
  let s = 0;
  for (const f of PROBING_HZ) s += Math.cos(TAU * f * i / SR + (PROBING_PHASES[f] || 0) * Math.PI / 180);
  return s / PROBING_HZ.length;
});
/**
 * What L1 grows into when the phone is pumped up and down (`open` 0 … 1: the jaw harp's breath in Rezina; owner,
 * 2026-11-27: "the comb is known but dull, no wish to play it; add a hum and rich overtones without losing it", then
 * "the pumping should open it"), on top of the comb as it is —
 *   - a hum: 75 Hz (an octave under the comb's 150), with a twin 0.4 Hz off (a slow beat), and the odd multiples of
 *     75 Hz up to 1.9 kHz, each a little off (the comb's gaps filled: it turns into a 75 Hz buzz under the lines);
 *   - overtones: the comb's 150 Hz lines on from 3.9 to 7 kHz, falling 1 dB a line, opening one after another;
 *   - breathing: every line of the comb itself swells and ebbs (±40 %), each at its own slow rate.
 * Still, it is the plain comb. Phases and rates are fixed (a seeded random): every pumping opens it the same way.
 */
class Bloom {
  constructor() {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const a = 1 / PROBING_HZ.length, osc = []; // { f, amp, ph, open (0 … 1 of the bloom), wob (Hz, of its amplitude), comb }
    osc.push({ f: 75, amp: 2.5 * a, ph: 0, open: 0 }, { f: 75.4, amp: 1.5 * a, ph: 0, open: 0.1 });
    for (let k = 3; 75 * k < 1900; k += 2) osc.push({ f: 75 * k + 0.25 * (rnd() - 0.5), amp: 0.8 * a * Math.sqrt(3 / k), ph: TAU * rnd(), open: 0.15 + 0.35 * (k - 3) / 22 });
    for (let f = 3900, j = 0; f <= 7050; f += 150, j++) osc.push({ f, amp: 0.7 * a * Math.pow(10, -j / 20), ph: TAU * rnd(), open: 0.2 + 0.75 * j / 21 });
    for (const f of PROBING_HZ) osc.push({ f, amp: 0.4 * a, ph: (PROBING_PHASES[f] || 0) * Math.PI / 180, open: 0, wob: 0.25 + 0.9 * rnd(), wph: TAU * rnd(), comb: true });
    this.osc = osc;
  }
  /** The extra at sample `n` of the hold (the comb's own phase there), `t` s into it, opened `b` (0 … 1). */
  at(n, t, b) {
    if (b <= 0.001) return 0;
    let s = 0;
    for (const o of this.osc) {
      const g = Math.min(1, Math.max(0, (b - o.open) / 0.15));
      if (g <= 0) continue;
      const v = Math.cos(TAU * o.f * n / SR + o.ph);
      s += o.comb ? o.amp * g * Math.sin(TAU * o.wob * t + o.wph) * v : o.amp * g * g * v;
    }
    return s;
  }
}
const BLOOM = new Bloom();

/** L1/L2 probing of a fixed length (gen_probing). */
function genProbing(dur, vol) {
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = PROBE[i % PROBE.length] * vol;
  return applyFade(out, 20);
}

/** The V.34 scrambler (V34Scrambler): 24 bits, taps 17 and 22 calling, 4 and 22 answering. */
class Scrambler {
  constructor(mode) { this.reg = new Uint8Array(24); this.a = mode === 'call' ? 17 : 4; }
  bit(b) {
    const out = b ^ this.reg[this.a] ^ this.reg[22];
    this.reg.copyWithin(1, 0, 23); this.reg[0] = out;
    return out;
  }
}

/**
 * QAM, RRC-shaped, live (gen_qam): `next()` gives the next sample. The symbol rate and the carrier are asked for as it
 * goes (`rate()`, `fc()`: the tilt changes them), each symbol keeping the period it was made with; the carrier's phase
 * runs on without a jump. One runs through a modem's whole Phase 3 (S, PP, TRN, J…): `feed()` says what each next
 * symbol is — `{ p: [i, q] }` a point (S, PP), `{ b: [b0, b1] }` two bits (scrambled, differential, as V.34), null
 * none (the end: the filter rings out). The filter looks 8 symbols ahead; it starts with 8 empty symbols, so the sound
 * rises with the pulse instead of starting on its peak (owner, 2026-11-27: clicks around the training, when every
 * step started a QAM afresh and cut the last one's tail off).
 */
class Qam {
  constructor(rate, fc, mode, feed, vol) {
    this.rate = rate; this.fc = fc; this.vol = vol; this.feed = feed; this.scr = new Scrambler(mode); this.zn = 0;
    this.sym = []; this.made = 0; this.given = 0; this.at = 0; this.n = 0; this.ph = 0; // live symbols {t, p, i, q}; samples
  }
  make() {
    let i = 0, q = 0;
    const f = this.made < LEAD ? null : this.feed();
    if (f && f.p) [i, q] = f.p;
    else if (f) {
      const i1 = this.scr.bit(f.b[0]), i2 = this.scr.bit(f.b[1]);
      this.zn = (2 * i2 + i1 + this.zn) % 4;
      const ph = Math.PI / 4 - this.zn * Math.PI / 2; i = Math.cos(ph); q = Math.sin(ph);
    }
    const p = SR / this.rate();
    this.sym.push({ t: this.at, p, i, q }); this.at += p; this.made++;
  }
  next() {
    const t = this.n++;
    while (this.at <= t + 8 * SR / this.rate()) this.make();
    while (this.sym.length && this.sym[0].t + 8 * this.sym[0].p < t) this.sym.shift();
    let si = 0, sq = 0;
    for (const s of this.sym) {
      if (s.t <= t && s.t > t - 1) this.given++; // its moment has come
      const h = rrcAt((t - s.t) / s.p);
      si += s.i * h; sq += s.q * h;
    }
    const out = (si * Math.cos(this.ph) - sq * Math.sin(this.ph)) * this.vol;
    this.ph = (this.ph + TAU * this.fc() / SR) % TAU;
    return out;
  }
  /** Whole symbols given so far (the 8 empty ones first among them). */
  get symbols() { return this.given; }
}
/** Empty symbols before the first: the filter's reach, so Phase 3 rises with its pulse. */
const LEAD = 8;
/** S: points 0 and 2 by turns (S̄ from `turn` on: the same, turned over by 180°). */
const sPoints = (turn) => (k) => { const ph = Math.PI / 4 + Math.PI * ((k + (k >= turn ? 1 : 0)) % 2); return [Math.cos(ph), Math.sin(ph)]; };
/** PP: a flat periodic sequence of 48 symbols (Zadoff–Chu, root 1): every frequency of the band equally, a hiss. */
const ppPoints = (k) => { const ph = -Math.PI * ((k % 48) ** 2) / 48; return [Math.cos(ph), Math.sin(ph)]; };

// ---------- the two modems, as lists of steps

/**
 * A step: { name, buf } a fixed sound; { name, sil } silence (s); { name, hold } the caller's L1, held;
 * { name, wait } the answerer waiting for the caller's L1 + L2 (stretched by the hold); { name, sync } both modems
 * meet (Phase 3 starts after both are done with Phase 2); { name, qam: { trn | bits } } live QAM.
 */
function phase2Caller() {
  const c = CFG, steps = [{ name: 'silence', sil: 0.07 }];
  const info0 = genInfo(INFO0C, INFO_FC.call, c.volInfo);
  steps.push({ name: 'INFO0c', buf: info0.audio });
  const tb = genTone(INFO_FC.call, c.toneAb1, c.toneAb2, info0.phase);
  steps.push({ name: 'Tone B', buf: applyFade(tb.audio, 5) });
  steps.push({ name: 'waits: answerer L1 L2', sil: c.l1 + c.l2 + 0.02 });
  const tb2 = genTone(INFO_FC.call, c.toneAb1, c.toneAb2, tb.phase);
  steps.push({ name: 'Tone B', buf: applyFade(tb2.audio, 5) });
  steps.push({ name: 'L1 probing', hold: c.volProbing * 3 });
  steps.push({ name: 'L2 probing', buf: genProbing(c.l2, c.volProbing) });
  steps.push({ name: 'INFO1c', buf: applyFade(genInfo(INFO1C, INFO_FC.call, c.volInfo, false, tb2.phase).audio) });
  return steps;
}

function phase2Answerer() {
  const c = CFG, v = c.volInfo * 0.88, gv = v * Math.pow(10, c.guardDb / 20), steps = [];
  const info0 = genInfo(INFO0A, INFO_FC.ans, c.volInfo, true);
  steps.push({ name: 'INFO0a', buf: info0.audio });
  const ta = genTone(INFO_FC.ans, c.toneAb1, c.toneAb2, info0.phase, v, GUARD_HZ, 0, 1.5, gv);
  steps.push({ name: 'Tone A', buf: applyFade(ta.audio, 5) });
  const ta10 = genTone(INFO_FC.ans, 0.01, 0, ta.phase, v, GUARD_HZ, ta.guardPhase, 1.5, gv);
  steps.push({ name: 'Tone A', buf: ta10.audio });
  steps.push({ name: 'L1 probing', buf: genProbing(c.l1, c.volProbing) });
  steps.push({ name: 'L2 probing', buf: genProbing(c.l2, c.volProbing) });
  const ta2r = genTone(INFO_FC.ans, c.toneAb1, c.toneAb2, ta10.phase, v, GUARD_HZ, ta10.guardPhase, 1.5, gv);
  steps.push({ name: 'Tone A', buf: applyFade(ta2r.audio, 5) });
  steps.push({ name: 'waits: caller L1 L2', wait: c.l1 + c.l2 });
  const ta2 = genTone(INFO_FC.ans, c.toneA2, 0, ta2r.phase, v, GUARD_HZ, ta2r.guardPhase, 1.5, gv);
  steps.push({ name: 'Tone A', buf: applyFade(ta2.audio, 5) });
  steps.push({ name: 'INFO1a', buf: applyFade(genInfo(INFO1A, INFO_FC.ans, c.volInfo, true, ta2.phase).audio) });
  return steps;
}

/** S + S̄, (MD,) S + S̄, PP (answering) or S + S̄, PP (calling), as V.34 sends them: points, through the QAM. */
function preamble(role) {
  const c = CFG, ss = { name: 'S S̄', qam: { points: sPoints(c.s), count: c.s + c.sBar } };
  return role === 'ans' ? [ss, ...(c.md ? [{ name: 'MD', sil: c.md / SYM_RATE }] : []), ss, { name: 'PP', qam: { points: ppPoints, count: c.pp } }]
    : [ss, { name: 'PP', qam: { points: ppPoints, count: c.pp } }];
}

function phase3Answerer() {
  const c = CFG;
  return [{ name: 'silence', sil: 0.07 }, ...preamble('ans'),
    { name: 'TRN', qam: { trn: c.trnAns } }, { name: 'J', qam: { bits: J_PATTERN, reps: c.j } }];
}

function phase3Caller() {
  const c = CFG;
  return [...preamble('call'), { name: 'TRN', qam: { trn: c.trnCall } },
    { name: 'J', qam: { bits: J_PATTERN, reps: c.j } }, { name: "J'", qam: { bits: JB_PATTERN, reps: c.jPrime } }];
}

/** The answerer's S…PP before its TRN, + its 70 ms of silence: the caller starts its Phase 3 after hearing it. */
const ANS_PREAMBLE_S = (2 * CFG.s + 2 * CFG.sBar + CFG.md + CFG.pp) / SYM_RATE + 0.07;

// the steps are made once (the fixed sounds take a moment); each handshake walks them afresh
const STEPS = {
  call: [...phase2Caller(), { name: 'sync', sync: true }, { name: 'waits: answerer S…PP', sil: 2 * LINE_DELAY_S + ANS_PREAMBLE_S + LINE_DELAY_S }, ...phase3Caller()],
  ans: [...phase2Answerer(), { name: 'sync', sync: true }, { name: 'silence', sil: 2 * LINE_DELAY_S }, ...phase3Answerer()],
};

/**
 * One modem walking its steps. Its Phase 3 is one QAM (`Qam`), the steps S, PP, TRN, J… one after another in it: what
 * the filter makes runs 8 symbols ahead of what is heard, so the steps are counted twice — `feed()` walks them in
 * symbols made (`mi`, `mk`: which step, how many of it so far), and records where each ends (`ends[i]`, symbols); the
 * screen's step (`i`) moves on when the symbols heard pass that. After the last the filter rings out (8 symbols).
 */
class Side {
  constructor(role, hs) {
    this.role = role; this.hs = hs; this.steps = STEPS[role]; this.i = -1; this.done = false;
    this.qam = null; this.mi = -1; this.mk = 0; this.ends = []; this.next();
  }
  get step() { return this.steps[this.i]; }
  next() {
    this.i++; this.n = 0;
    if (this.i >= this.steps.length) { this.done = true; return; }
    if (this.step.qam && !this.qam) {
      const hs = this.hs, role = this.role;
      this.mi = this.i; this.mk = 0;
      this.qam = new Qam(() => hs.symRate, () => hs.carrier(role), role, () => this.feed(), CFG.volQam);
    }
  }
  /** The next symbol for the filter: walks the QAM steps in symbols made. */
  feed() {
    for (;;) {
      const s = this.steps[this.mi], q = s && s.qam;
      if (!q) return null; // past the last: nothing more
      const count = q.trn || (q.points ? q.count : (q.bits.length * q.reps) / 2);
      if (this.mk < count || (q.trn && this.hs.trnHeld && this.i === this.mi)) {
        const k = this.mk++;
        return q.points ? { p: q.points(k) } : q.trn ? { b: [1, 1] } : { b: [q.bits[(2 * k) % q.bits.length], q.bits[(2 * k + 1) % q.bits.length]] };
      }
      this.ends[this.mi] = this.qam.made; this.mi++; this.mk = 0;
    }
  }
  /** The next sample of this modem (0 while it is silent, waiting or done). */
  tick() {
    for (let guard = 0; guard < 4 && !this.done; guard++) {
      const s = this.step, t = this.n / SR, hs = this.hs;
      if (s.buf) { if (this.n < s.buf.length) return s.buf[this.n++]; }
      else if (s.sil != null) { if (t < s.sil) { this.n++; return 0; } }
      else if (s.hold) {
        // L1: the comb for as long as the finger stays (at least the spec's L1), with the sim's 20 ms fades
        const fade = 0.02, min = CFG.l1;
        if (hs.heldOn || t < min - fade) {
          this.n++; return s.hold * (PROBE[(this.n - 1) % PROBE.length] + BLOOM.at(this.n - 1, t, hs.open)) * Math.min(1, t / fade);
        }
        if (this.endAt == null) this.endAt = t;
        if (t < this.endAt + fade) { this.n++; return s.hold * (PROBE[(this.n - 1) % PROBE.length] + BLOOM.at(this.n - 1, t, hs.open)) * (1 - (t - this.endAt) / fade); }
        hs.extra = Math.max(0, t - min); // how much longer than the spec's L1 it was held
        this.endAt = null;
      } else if (s.wait != null) { if (hs.extra == null || t < s.wait + hs.extra) { this.n++; return 0; } }
      else if (s.sync) { if (!hs.call.atSync || !hs.ans.atSync) { this.atSync = true; this.n++; return 0; } }
      else if (s.qam) {
        const q = this.qam, end = this.ends[this.i], last = !(this.steps[this.i + 1] && this.steps[this.i + 1].qam);
        // the last step goes on while its tail rings (8 symbols past its end)
        if (end == null || q.symbols < end + (last ? 8 : 0)) { this.n++; return q.next(); }
      }
      this.next();
    }
    return 0;
  }
}

/** A handshake, from a tap to the end of Phase 3. */
export class Handshake {
  constructor() {
    this.heldOn = true; this.extra = null; this.rateIdx = 3;
    this.open = 0; // how far the pumping opens L1 (0 … 1; Phase 3's ringing is the worklet's: ring.js)
    this.trnHeld = false; // a finger put down during a TRN: it goes on until the finger is up
    this.call = new Side('call', this); this.ans = new Side('ans', this);
  }
  release() { this.heldOn = false; }
  /**
   * The phone's lie, flat … upright (0 … 1), picks the symbol rate (owner, 2026-11-27; first on the left/right tilt);
   * it moves on only 0.6 of a step past the middle of the next, so that a hand's tremble does not flicker between two.
   */
  tilt(tiltY, now = false) {
    const r = Math.max(0, Math.min(1, tiltY)) * (RATES.length - 1);
    if (now || Math.abs(r - this.rateIdx) > 0.6) this.rateIdx = Math.round(r);
  }
  get symRate() { return RATES[this.rateIdx][0]; }
  /** Is this modem sending Phase 3 (QAM) now? */
  inQam(role) { const s = this[role]; return !s.done && !!s.step.qam; }
  carrier(role) { return RATES[this.rateIdx][role === 'call' ? 1 : 2]; }
  get done() { return this.call.done && this.ans.done; }
  /** Is either modem in its TRN now? */
  get inTrn() { return [this.call, this.ans].some((s) => !s.done && s.step.qam && s.step.qam.trn); }
  /** [calling, answering] for one sample. */
  tick() { return [this.call.tick(), this.ans.tick()]; }
  /** What each is doing now, for the screen. */
  get now() { return [this.call, this.ans].map((s) => (s.done ? 'done' : s.step.sync ? 'waits' : s.step.name)); }
}
