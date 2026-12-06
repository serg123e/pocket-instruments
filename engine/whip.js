// The whip, Mode.HARP_WHIP (owner, 2026-11-29: "as the saber, but a whip that cracks"). No Kotlin yet: web only.
// A physical model: the phone is the handle, a tapered lash hangs from it, and the lash is a chain of point masses
// (heavy at the handle, light at the tip) kept at their lengths. Moving the handle sends a loop down the lash; as
// the loop reaches ever lighter parts it speeds up, and where the tip passes the speed of sound it cracks (a small
// sonic boom). Nothing here is a recording: the crack, the swish and the slap on the ground come from the chain.

export const WHIP = {
  /**
   * The lash: a 1.8 m thong on a 0.25 m handle, the arm holding it 0.65 m from the shoulder (the phone's turning
   * turns all of it). Its diameter falls from 12 mm at the handle to 2.5 mm at thongEnd of its length, then the
   * fall (a thin strip) and the cracker (nylon threads) at the very end. Leather and its plaiting: 880 kg/m³.
   */
  /**
   * The handle's direction in the phone's own axes (x across the screen, y along it, z out of its face): its top
   * (owner, 2026-11-29: the handle is where the phone points, turning with it as seen on the screen; across it, as first
   * fitted to his strokes, it turned unpredictably).
   */
  handleAxis: [0, 1, 0],
  armM: 0.65, handleM: 0.25, lashM: 1.8, shoulderM: 1.5,
  thickM: 0.012, thinM: 0.0025, fallM: 0.0015, crackerM: 0.0008, thongEnd: 0.8, fallEnd: 0.95, density: 880,
  /** Segments of the lash, each this much shorter than the one before (the tip needs the finest steps). */
  segs: 32, shrink: 0.93,
  /** Air: density, kg/m³, and the drag coefficient of a cylinder across the flow; along the lash a fiftieth of it. */
  air: 1.2, drag: 1.1, dragAlong: 0.02,
  /**
   * Bending: the lash's stiffness EI = E · π d⁴ / 64 (a plaited thong is far softer than leather itself, E ~ 30 MPa),
   * so the thick part bends little and the tip freely; without it a chain of points falls into folds of no size and
   * flings its tip as hard as a crack. Its own damping of bending: each piece pulled towards its neighbours' speed, per second.
   */
  stiffE: 1e7, bendDamp: 20,
  /** Ground friction (a share of the speed along the ground lost per second while lying), and the leather's own (per second: a hanging lash stops swinging in a few seconds). */
  rub: 6, still: 0.8,
  /** A length gone astray comes back by this share per step. */
  keep: 0.3,
  /** Substeps: no node moves more than this share of the shortest segment in one (at least minSub per block). */
  stepShare: 0.25, minSub: 4, maxSub: 200,
  /**
   * The speed of sound, m/s; a tip over it cracks, one over snapFrom of it only snaps. After a crack or snap nothing
   * cracks for coolS: the tip's rebound right after a stroke cracked a second time (2026-11-29, the owner's strokes read
   * on the right axes), and a real whip cracks once per stroke.
   */
  sound: 343, snapFrom: 0.72, coolS: 0.3,
  /** No part goes faster than this many times the speed of sound (whips are measured at up to ~2). */
  capMach: 2.5,
  /** The crack's loudness at Mach 1 (dB) and per Mach over it. */
  crackDb: -6, crackDbPerMach: 8,
  /**
   * The crack is the tip's shock wave (owner, 2026-12-03: "it clicks limply, it should sound like a shot; the tip goes
   * through the sound barrier, and what do we make then?"). It had been a burst of filtered noise round 1.5 kHz, ~2 ms,
   * with a small N-wave in it: 12 dB down within 5–10 ms, a tick. Now shocks, each an N-wave (the pressure jumps up at
   * once, falls straight through zero to as far under, jumps back): the first shockS long (Mach 1 … 1.5 and over),
   * then shocksN more within shocksS, each shockLen long and the later the smaller (shockFallDb over shocksS, ± 2 dB):
   * the loop and the cracker's threads going over the speed of sound in turn. A hard crack drives the output into its
   * limit (the first shock is `shock` times the crack's level), as real cracks overload the microphones: there their
   * N-waves come out as square half-waves ~1 ms each. Darkened only over topHz (a shock's front is sharp).
   * Fitted to nine recordings (five close ones on Freesound, CC0/CC BY; Swiss whip crackers outdoors on Commons,
   * public domain; three more) by the level against the crack's first 2 ms: theirs stay within 0 … −7 dB for 10–20 ms,
   * −10 … −20 dB at 50–120 ms, −20 … −30 at 200–300 ms.
   */
  shock: 1.6, shockS: [0.0008, 0.0014], shocksN: 10, shocksS: 0.016, shockLen: [0.0004, 0.0012], shockFallDb: 10, topHz: 12000,
  /**
   * …and what the ground, the grass and anything standing near send back at once: noise fieldDb under the first shock,
   * rising in fieldRiseS, dying at fieldDbS, and darker as it goes (fieldHz, from the first to the second over fieldGlideS);
   * left and right apart. The woods' echoes (below) come later.
   */
  fieldDb: -10, fieldRiseS: 0.004, fieldDbS: 80, fieldHz: [3000, 800], fieldGlideS: 0.08,
  /** A snap (the tip under the speed of sound, no shock): a burst of noise round fizzHz dying in fizzS. */
  fizz: 2.46, fizzHz: 1500, fizzQ: 0.9, fizzS: 0.003,
  /** The swish: Strouhal number (whistle at 0.2 × speed / diameter), its level, and where the ear's band ends, Hz. */
  strouhal: 0.2, swish: 0.0015,
  /** …each part's swish at most this loud (the recordings' swish is far under their crack; ours whistled as loud at 4 kHz) and no higher than swishHz. */
  swishTop: 0.06, swishHz: 2500, earTopHz: 12000,
  /** The arm on the screen when played by a finger: the finger is the hand; its frame holds x, z as 0.5 + metres / span. */
  fingerSpan: 6, mixS: 0.6,
  /**
   * How the phone is held does not count (owner, 2026-12-03: "however the phone is held, it holds the handle"; lying
   * flat the same flick had come out weaker or stronger, the lash on the ground, and drawn end on): the whip's world
   * is the phone's own as it was last held still, upright in it. Only the gyroscope turns the handle; once the phone
   * has turned slower than calm[1] rad/s for homeWaitS, the handle goes back upright over homeS (in full under calm[0]:
   * a hand held still reads up to ~16 °/s). Not at once: a handle turning back the moment a stroke stopped was a second
   * stroke (the tip twice as fast); and the owner's strokes rest at 50–140 °/s between them, the wind-up of the first
   * at 6–30 °/s for 0.4 s: so set, each of them cracks as before, at the same moments.
   */
  homeS: 1, homeWaitS: 0.5, calm: [0.35, 0.8],
  /**
   * The field (owner, 2026-11-29: a whip needs its echo; nobody cracks one indoors, it is a square or a field with a
   * wood a few hundred metres off): no walls near, only the ground under it (groundS, groundDb) and the woods answering
   * after echoS (150 and 270 m away and back) at echoDb, each a smeared dull burst (hundreds of trunks; the air takes the
   * highs on the way: echoHz) rising in echoRiseS and dying in echoDecayS, one side then the other. Noise, not a
   * reverb's combs: those rang metallic on the crack's click.
   */
  groundS: 0.004, groundDb: -8, echoS: [0.87, 1.57], echoDb: [-17, -23], echoHz: [1000, 700], echoRiseS: 0.04, echoDecayS: 0.22,
  /** A stroke that set more of the lash moving cracks louder: dB per doubling of its energy over strokeJ (a lash's top in J). */
  energyDb: 6, strokeJ: 60,
};

const G = 9.81;
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const qnorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
/** `v` in the device's axes, in the world's (x right, y forward, z up). */
const turn = (q, v) => { const p = qmul(qmul(q, [0, v[0], v[1], v[2]]), [q[0], -q[1], -q[2], -q[3]]); return [p[1], p[2], p[3]]; };
/** The phone in the whip's world when held still: upright, its face to the player. */
const HOME = [Math.cos(Math.PI / 4), Math.sin(Math.PI / 4), 0, 0];

export class Whip {
  constructor(sr) {
    const S = WHIP;
    this.sr = sr; this.fx = 'whip';
    // the chain: node 0 the butt, 1 the handle's end (both held by the hand), 2 … the lash
    const N = S.segs, n = this.n = N + 2;
    const seg = []; let sum = 0;
    for (let i = 0; i < N; i++) { seg.push(Math.pow(S.shrink, i)); sum += seg[i]; }
    this.len = Float64Array.from([S.handleM, ...seg.map((s) => (s * S.lashM) / sum)]);
    this.minLen = Math.min(...this.len.subarray(1));
    this.m = new Float64Array(n); this.w = new Float64Array(n); this.dia = new Float64Array(n); this.seg = new Float64Array(n);
    this.kd = new Float64Array(n); this.ei = new Float64Array(n); this.fb = new Float64Array(3 * n);
    let at = 0;
    for (let i = 0; i < N; i++) {
      const l = this.len[i + 1], mid = (at + l / 2) / S.lashM; at += l;
      const d = mid < S.thongEnd ? S.thickM + (S.thinM - S.thickM) * (mid / S.thongEnd) : mid < S.fallEnd ? S.fallM : S.crackerM;
      const mass = S.density * Math.PI * d * d / 4 * l;
      // each node carries half of each segment beside it (the last one all of its own half and the tip)
      this.m[i + 1] += mass / 2; this.m[i + 2] += mass / 2;
      this.dia[i + 2] = d; this.seg[i + 2] = l;
    }
    for (let i = 2; i < n; i++) { this.w[i] = 1 / this.m[i]; this.kd[i] = 0.5 * S.air * S.drag * this.dia[i] * this.seg[i] / this.m[i]; }
    // the bend at node j (between segment j-1 and j): EI of the thinner side over the mean length squared
    for (let j = 1; j < n - 1; j++) { const d = this.dia[j + 1], lm = (this.len[j - 1] + this.len[j]) / 2; this.ei[j] = S.stiffE * Math.PI * d ** 4 / 64 / (lm * lm); }
    this.x = new Float64Array(3 * n); this.v = new Float64Array(3 * n);
    const M = n - 2;
    this.nx = new Float64Array(3 * M); this.C = new Float64Array(M); this.lam = new Float64Array(M);
    this.a = new Float64Array(M); this.b = new Float64Array(M); this.cc = new Float64Array(M); this.cp = new Float64Array(M); this.dp = new Float64Array(M);
    // swish groups: the thick part, the thin part, the fall, the cracker
    this.group = Uint8Array.from({ length: n }, (_, i) => {
      const d = this.dia[i];
      return d >= 0.007 ? 0 : d > S.fallM ? 1 : d > S.crackerM ? 2 : 3;
    });
    // the attitude in the whip's world (WHIP.homeS): held still, upright facing the player
    this.q = HOME.slice(); this.calmS = 0;
    this.rot = [0, 0, 0];
    this.handF = null; this.dirF = [0.7071, 0, 0.7071]; this.mix = 0; this.mixDur = WHIP.mixS;
    this.heading = [1, 0];
    this.place();
    this.asleep = true; this.calm = 0;
    // sound
    this.seed = 777;
    this.bands = [0, 1, 2, 3].map(() => ({ low: 0, band: 0, a: 0, f: 0.1 }));
    this.bangs = []; this.sw1 = 0; this.sw2 = 0;
    this.slapLevel = 0; this.slapF = { low: 0, band: 0 };
    this.peak = 0; this.peakAt = 0; this.cool = 0; this.over = false;
    this.ke = 0;
    this.quiet = 0;
    // what the worklet and the screen read off a jaw harp
    this.flow = 0; this.oralFlow = 0; this.swing = 0; this.strength = 1; this.blow = 0; this.breath = 0;
    this.tonguePos = 0.5; this.tongueH = 0.5; this.tip = 0; this.level = -200;
    /** For the screen: [the tip's speed m/s, the last stroke's top speed, cracks so far, the last crack's Mach, snaps so far, finger 0 … phone 1]. */
    this.whipNow = [0, 0, 0, 0, 0, 1];
    /** The lash for the screen: per node, metres across the swing and up, from the shoulder. */
    this.whipPts = new Float32Array(2 * n);
    this.cracks = 0; this.snaps = 0; this.lastMach = 0; this.stroke = 0;
  }

  rand() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  hit() { return false; }
  pluckShape() {}
  pluckDir() {}
  static bp(s, x, f, q) { const hi = x - s.low - q * s.band; s.band += f * hi; s.low += f * s.band; return s.band; }

  /** The hand: where the butt is and where the handle points, by the phone's attitude and a finger, blended. */
  pose() {
    const S = WHIP, D = turn(this.q, S.handleAxis);
    const bp = [S.armM * D[0], S.armM * D[1], S.shoulderM + S.armM * D[2]];
    if (this.mix <= 0 || !this.handF) return [bp, D];
    const k = this.mix * this.mix * (3 - 2 * this.mix), bf = this.handF, ox = bf[0], oz = bf[2] - S.shoulderM, od = Math.hypot(ox, oz);
    if (od > 0.1) this.dirF = [ox / od, 0, oz / od];
    const Df = this.dirF;
    const Dm = [D[0] + (Df[0] - D[0]) * k, D[1] + (Df[1] - D[1]) * k, D[2] + (Df[2] - D[2]) * k], l = Math.hypot(...Dm) || 1;
    return [[bp[0] + (bf[0] - bp[0]) * k, bp[1] + (bf[1] - bp[1]) * k, bp[2] + (bf[2] - bp[2]) * k], [Dm[0] / l, Dm[1] / l, Dm[2] / l]];
  }

  /** The lash at rest: the handle in the hand, the lash hanging straight down from it and lying on along the ground. */
  place() {
    const [B, D] = this.pose(), { x, n, len } = this;
    x[0] = B[0]; x[1] = B[1]; x[2] = B[2];
    let px = B[0] + D[0] * len[0], py = B[1] + D[1] * len[0], pz = B[2] + D[2] * len[0];
    x[3] = px; x[4] = py; x[5] = pz;
    const hx = Math.hypot(D[0], D[1]) > 0.1 ? D[0] / Math.hypot(D[0], D[1]) : 1, hy = Math.hypot(D[0], D[1]) > 0.1 ? D[1] / Math.hypot(D[0], D[1]) : 0;
    for (let i = 2; i < n; i++) {
      const l = len[i - 1], down = Math.min(l, pz);
      pz -= down;
      const flat = Math.sqrt(Math.max(0, l * l - down * down));
      px += hx * flat; py += hy * flat;
      x[3 * i] = px; x[3 * i + 1] = py; x[3 * i + 2] = pz;
    }
    this.v.fill(0);
  }

  /**
   * One step of the chain: gravity and air drag, the hand moves the handle, the lash is pulled back to its lengths
   * (all the lengths at once: a tridiagonal solve, so a tug reaches the tip in the same step). Returns the tip's speed.
   */
  step(dt, B, D, acc) {
    const S = WHIP, { x, v, n, len, kd, group, dia, seg } = this;
    const rub = Math.max(0, 1 - S.rub * dt), own = 1 - S.still * dt;
    for (let i = 2; i < n; i++) {
      const k = 3 * i, j = k - 3;
      v[k + 2] -= G * dt;
      let tx = x[k] - x[j], ty = x[k + 1] - x[j + 1], tz = x[k + 2] - x[j + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const vt = v[k] * tx + v[k + 1] * ty + v[k + 2] * tz;
      const ux = v[k] - vt * tx, uy = v[k + 1] - vt * ty, uz = v[k + 2] - vt * tz, un = Math.hypot(ux, uy, uz);
      // the swish: what this piece sheds into the air (whistling at Strouhal's frequency)
      if (acc) { const u4 = un * un * un * un, gi = group[i]; acc[gi] += dia[i] * seg[i] * u4; acc[4 + gi] += seg[i] * u4 * un; }
      const across = 1 / (1 + kd[i] * un * dt), along = 1 / (1 + S.dragAlong * kd[i] * Math.abs(vt) * dt);
      v[k] = (vt * along * tx + ux * across) * own; v[k + 1] = (vt * along * ty + uy * across) * own; v[k + 2] = (vt * along * tz + uz * across) * own;
      if (x[k + 2] < 1e-3) { v[k] *= rub; v[k + 1] *= rub; if (v[k + 2] < 0) v[k + 2] = 0; } // lying on the ground: it rubs, and holds it up
    }
    // bending: each joint pushed towards straight, its neighbours the other way (momentum kept)
    const { fb, ei, w } = this;
    fb.fill(0);
    for (let j = 1; j < n - 1; j++) {
      const a = 3 * (j - 1), o = 3 * j, c = 3 * (j + 1), la = len[j - 1], lc = len[j];
      for (let q = 0; q < 3; q++) {
        const f = ei[j] * ((x[a + q] - x[o + q]) / la + (x[c + q] - x[o + q]) / lc);
        fb[o + q] += f; fb[a + q] -= f / 2; fb[c + q] -= f / 2;
      }
    }
    for (let i = 2; i < n; i++) { const k = 3 * i, s = w[i] * dt; v[k] += fb[k] * s; v[k + 1] += fb[k + 1] * s; v[k + 2] += fb[k + 2] * s; }
    // …and its damping: each piece's speed pulled a little towards its neighbours'
    const bd = Math.min(0.3, S.bendDamp * dt);
    for (let i = 2; i < n - 1; i++) for (let q = 0; q < 3; q++) { const k = 3 * i + q; v[k] += bd * ((v[k - 3] + v[k + 3]) / 2 - v[k]); }
    // the hand moves the handle to where it is now
    const T = [B[0], B[1], B[2], B[0] + D[0] * len[0], B[1] + D[1] * len[0], B[2] + D[2] * len[0]];
    for (let k = 0; k < 6; k++) v[k] = (T[k] - x[k]) / dt;
    this.lengths(dt);
    // a guard: a point chain may fold to nothing at the tip and fling it without end; a lash has some stiffness there
    const cap = S.capMach * S.sound;
    for (let i = 6; i < 3 * n; i += 3) { const s2 = v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2]; if (s2 > cap * cap) { const f = cap / Math.sqrt(s2); v[i] *= f; v[i + 1] *= f; v[i + 2] *= f; } }
    for (let i = 0; i < 3 * n; i++) x[i] += v[i] * dt;
    for (let k = 0; k < 6; k++) x[k] = T[k];
    // the ground: a piece falling on it slaps and stops
    for (let i = 2; i < n; i++) {
      const k = 3 * i + 2;
      if (x[k] < 0) { if (acc && v[k] < -1) acc[12] += this.m[i] * v[k] * v[k]; x[k] = 0; if (v[k] < 0) v[k] = 0; }
    }
    const t = 3 * (n - 1);
    return Math.hypot(v[t], v[t + 1], v[t + 2]);
  }

  /**
   * Keeps the lash at its lengths: no piece may move apart from or into the next along the line between them, and a
   * length gone astray comes back by keep per step. Constraint e joins nodes e+1 and e+2 (node 1 is held); all of
   * them are solved at once (a tridiagonal system), so a tug at the handle reaches the tip within the step.
   */
  lengths(dt) {
    const { x, v, n, len, w, nx, C, a, b, cc, cp, dp, lam } = this, M = n - 2, keep = WHIP.keep / dt;
    for (let e = 0; e < M; e++) {
      const i = 3 * (e + 1), j = i + 3;
      const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = Math.hypot(dx, dy, dz) || 1e-9;
      const o = 3 * e; nx[o] = dx / l; nx[o + 1] = dy / l; nx[o + 2] = dz / l;
      C[e] = nx[o] * (v[j] - v[i]) + nx[o + 1] * (v[j + 1] - v[i + 1]) + nx[o + 2] * (v[j + 2] - v[i + 2]) + keep * (l - len[e + 1]);
    }
    for (let e = 0; e < M; e++) {
      const wi = w[e + 1], wj = w[e + 2], o = 3 * e;
      b[e] = wi + wj;
      a[e] = e > 0 ? -wi * (nx[o] * nx[o - 3] + nx[o + 1] * nx[o - 2] + nx[o + 2] * nx[o - 1]) : 0;
      cc[e] = e < M - 1 ? -wj * (nx[o] * nx[o + 3] + nx[o + 1] * nx[o + 4] + nx[o + 2] * nx[o + 5]) : 0;
    }
    cp[0] = cc[0] / b[0]; dp[0] = -C[0] / b[0];
    for (let e = 1; e < M; e++) { const den = b[e] - a[e] * cp[e - 1]; cp[e] = cc[e] / den; dp[e] = (-C[e] - a[e] * dp[e - 1]) / den; }
    lam[M - 1] = dp[M - 1];
    for (let e = M - 2; e >= 0; e--) lam[e] = dp[e] - cp[e] * lam[e + 1];
    for (let e = 0; e < M; e++) {
      const i = 3 * (e + 1), j = i + 3, L = lam[e], wi = w[e + 1] * L, wj = w[e + 2] * L, o = 3 * e;
      v[i] -= wi * nx[o]; v[i + 1] -= wi * nx[o + 1]; v[i + 2] -= wi * nx[o + 2];
      v[j] += wj * nx[o]; v[j + 1] += wj * nx[o + 1]; v[j + 2] += wj * nx[o + 2];
    }
  }

  /** The tip's top speed in a stroke over snapFrom × sound: a crack (over the speed of sound) or a snap, at sample `at`. */
  bang(peak, at) {
    const S = WHIP, mach = peak / S.sound;
    if (mach >= 1) { this.cracks++; this.lastMach = mach; } else this.snaps++;
    const u = Math.min(1, Math.max(0, (mach - 1) * 2)), sr = this.sr;
    // the shocks: the first, then the others within shocksS, the later the smaller (none for a snap)
    let shocks = null;
    if (mach >= 1) {
      shocks = [{ at: 0, len: Math.round(sr * (S.shockS[0] + (S.shockS[1] - S.shockS[0]) * u)), amp: S.shock }];
      for (let i = 0; i < S.shocksN; i++) {
        const w = (i + this.rand()) / S.shocksN;
        shocks.push({ at: Math.round(sr * S.shocksS * w), len: Math.round(sr * (S.shockLen[0] + (S.shockLen[1] - S.shockLen[0]) * this.rand())),
          amp: S.shock * Math.exp(-(S.shockFallDb * w + 4 * this.rand() - 2) * Math.LN10 / 20) });
      }
    }
    this.bangs.push({
      t: -at, mach, shocks, end: shocks ? Math.max(...shocks.map((q) => q.at + q.len)) : 0,
      a: mach >= 1 ? Math.exp((S.crackDb + S.crackDbPerMach * Math.min(1, mach - 1) + Math.max(-8, Math.min(6, S.energyDb * Math.log2(Math.max(1e-3, this.ke) / S.strokeJ)))) * Math.LN10 / 20)
        : 0.06 * Math.pow((mach - S.snapFrom) / (1 - S.snapFrom), 2),
      f: { low: 0, band: 0 }, d1: 0, fl: 0, fr: 0, e: S.echoS.map(() => [0, 0]), g: new Float32Array(Math.round(S.groundS * sr) + 1), gi: 0, gl: 0,
    });
    if (this.bangs.length > 12) this.bangs.shift();
  }

  render(l, r, n, c, gain) {
    const S = WHIP, sr = this.sr, dt = n / sr;
    if (c.active) this.asleep = false;
    if (this.asleep) return;
    // the hand: a finger on the screen (its frame: x, z from the shoulder), else the phone's attitude
    const finger = c.active && c.held;
    let f0 = this.handF, f1 = this.handF;
    if (finger) {
      // (the hand stays above the ground, the handle's length and a little more)
      f1 = [(c.tension - 0.5) * S.fingerSpan, 0, Math.max(S.handleM + 0.05, S.shoulderM + (c.bend - 0.5) * S.fingerSpan)];
      if (!f0 || this.mix <= 0) f0 = f1;
    }
    // a finger landing far from the hand takes it there slowly (at most 1.5 m/s and 1.5 rad/s), or the lash would crack
    if (finger && this.mix <= 0) {
      const [bp, D] = this.pose(), d = Math.hypot(f1[0] - bp[0], f1[1] - bp[1], f1[2] - bp[2]);
      const ox = f1[0], oz = f1[2] - S.shoulderM, od = Math.hypot(ox, oz) || 1, cos = (D[0] * ox + D[2] * oz) / od;
      this.mixDur = Math.max(S.mixS, d / 1.5, Math.acos(Math.max(-1, Math.min(1, cos))) / 1.5);
    }
    const mixTo = finger ? 1 : 0, mix0 = this.mix, md = finger ? this.mixDur : S.mixS;
    this.mix = mixTo > mix0 ? Math.min(1, mix0 + dt / md) : mixTo < mix0 ? Math.max(0, mix0 - dt / md) : mix0;
    const rot0 = this.rot, rot1 = c.active && c.rot ? c.rot : [0, 0, 0];
    this.rot = [rot1[0], rot1[1], rot1[2]];
    // how the phone is held does not count: while it turns slowly the handle goes back upright (WHIP.homeS), the
    // whip's world turning after the phone (and the gyroscope's drift goes with it)
    const turning = Math.hypot(...rot1), still = Math.min(1, Math.max(0, (S.calm[1] - turning) / (S.calm[1] - S.calm[0])));
    this.calmS = turning > S.calm[1] ? 0 : this.calmS + dt;
    if (still > 0 && this.calmS > S.homeWaitS) {
      const q = this.q, k = still * Math.min(1, dt / S.homeS), sgn = q[0] * HOME[0] + q[1] * HOME[1] + q[2] * HOME[2] + q[3] * HOME[3] < 0 ? -1 : 1;
      this.q = qnorm(q.map((x, i) => x + (sgn * HOME[i] - x) * k));
    }

    // the lash's energy, its top over the last ~0.3 s (how much of it the stroke set moving)
    let ke = 0;
    for (let i = 2; i < this.n; i++) { const k = 3 * i; ke += this.m[i] * (this.v[k] ** 2 + this.v[k + 1] ** 2 + this.v[k + 2] ** 2); }
    this.ke = Math.max(ke / 2, this.ke * Math.exp(-dt / 0.3));
    // how fine to step: the fastest node may move a quarter of the shortest segment per step
    const { v } = this;
    let fast = 0;
    for (let i = 3; i < v.length; i += 3) { const s = v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2]; if (s > fast) fast = s; }
    fast = Math.sqrt(fast) + Math.hypot(...rot1) * (S.armM + S.handleM);
    const sub = this.sub = Math.min(S.maxSub, Math.max(S.minSub, Math.ceil(fast * dt / (S.stepShare * this.minLen))));
    const h = dt / sub, acc = this.acc || (this.acc = new Float64Array(13));
    acc.fill(0);
    let tipTop = 0;
    for (let k = 0; k < sub; k++) {
      const u = (k + 0.5) / sub, wx = rot0[0] + (rot1[0] - rot0[0]) * u, wy = rot0[1] + (rot1[1] - rot0[1]) * u, wz = rot0[2] + (rot1[2] - rot0[2]) * u;
      if (wx || wy || wz) this.q = qnorm(qmul(this.q, [1, wx * h / 2, wy * h / 2, wz * h / 2]));
      if (f1) { const t = (k + 1) / sub; this.handF = [f0[0] + (f1[0] - f0[0]) * t, 0, f0[2] + (f1[2] - f0[2]) * t]; }
      const [B, D] = this.pose();
      const tip = this.step(h, B, D, acc);
      if (tip > tipTop) tipTop = tip;
      // a stroke: the tip over snapFrom × sound until it falls under half of that; its top over the speed of sound
      // cracks as the tip slows from it, else the stroke snaps as it ends
      this.cool -= h;
      if (tip > S.snapFrom * S.sound) {
        if (!this.over) { this.over = true; this.peak = 0; this.fired = false; }
        if (tip > this.peak) { this.peak = tip; this.peakAt = Math.floor(n * k / sub); }
      }
      if (this.over && !this.fired && this.peak >= S.sound && tip < 0.85 * this.peak && this.cool <= 0) { this.bang(this.peak, this.peakAt); this.fired = true; this.cool = S.coolS; }
      if (this.over && tip < 0.5 * S.snapFrom * S.sound) {
        if (!this.fired && this.cool <= 0) { this.bang(this.peak, Math.floor(n * k / sub)); this.cool = S.coolS; }
        this.over = false; this.stroke = this.peak;
      }
    }
    this.handF = f1;
    if (tipTop > 1 && !this.over) this.stroke = Math.max(this.stroke * Math.exp(-dt / 1.5), tipTop);

    // the swish of each part: level by Σ d·l·u⁴, its whistle at Strouhal's 0.2·u/d; whistles above the ear's band fade
    for (let gi = 0; gi < 4; gi++) {
      const e = acc[gi] / sub, bnd = this.bands[gi];
      const uOverD = e > 0 ? acc[4 + gi] / acc[gi] : 0; // speed over diameter, weighted as the level is
      const fc = S.strouhal * uOverD, heard = fc > S.earTopHz ? Math.pow(S.earTopHz / fc, 2) : 1;
      bnd.a = S.swishTop * Math.tanh(S.swish * Math.sqrt(e) * heard / S.swishTop);
      bnd.f = 2 * Math.sin(Math.PI * Math.min(S.swishHz, Math.max(150, fc)) / sr);
    }
    if (acc[12] > 0) this.slapLevel = Math.max(this.slapLevel * Math.exp(-dt / 0.006), Math.min(0.6, 0.5 * Math.sqrt(acc[12] / sub)));

    // the sound: the swish bands, the slaps, the bangs, each bang with the ground under it and the woods' echoes
    const sw = this.bands, C = (hz) => 1 - Math.exp(-2 * Math.PI * hz / sr);
    const fSlap = 2 * Math.sin(Math.PI * 1400 / sr), fFizz = 2 * Math.sin(Math.PI * S.fizzHz / sr), qF = 1 / S.fizzQ;
    const cSwish = C(S.swishHz * 1.6), cTop = C(S.topHz), cE = S.echoHz.map(C), cGround = C(2500);
    const nFizz = S.fizzS * sr, nRise = S.echoRiseS * sr, nEcho = S.echoDecayS * sr;
    const dE = S.echoS.map((t) => Math.round(t * sr)), gE = S.echoDb.map((d) => Math.exp(d * Math.LN10 / 20)), gG = Math.exp(S.groundDb * Math.LN10 / 20);
    // the field's answer: its level (a one-pole's noise made up to the shock's scale), rise, fall and darkening, in samples
    const gF = S.shock * Math.exp(S.fieldDb * Math.LN10 / 20) * Math.sqrt(sr / (Math.PI * S.fieldHz[0])), nFR = S.fieldRiseS * sr, nFD = 20 / (S.fieldDbS * Math.LN10) * sr;
    const wF = 2 * Math.PI / sr, nFG = S.fieldGlideS * sr, nFEnd = 6 * nFD;
    const k = gain / 0.08;
    let loud = 0;
    for (let i = 0; i < n; i++) {
      const x = 2 * this.rand() - 1, x2 = 2 * this.rand() - 1;
      let y = 0, yl = 0, yr = 0;
      let air = 0;
      for (let gi = 0; gi < 4; gi++) if (sw[gi].a > 1e-5) air += sw[gi].a * Whip.bp(sw[gi], x, sw[gi].f, 0.9);
      this.sw1 += cSwish * (air - this.sw1); this.sw2 += cSwish * (this.sw1 - this.sw2); // a hiss, not white noise's top
      y += this.sw2;
      if (this.slapLevel > 1e-4) { y += this.slapLevel * Whip.bp(this.slapF, x, fSlap, 0.7); this.slapLevel *= 0.9965; }
      for (const bg of this.bangs) {
        const t = bg.t++;
        if (t < 0) continue;
        const a = bg.a;
        // the crack: its shocks, each an N-wave (up at once, straight down through zero to as far under, back at once);
        // a snap, a burst of noise
        let v = 0;
        if (bg.shocks) {
          if (t < bg.end) for (const s of bg.shocks) { const u = t - s.at; if (u >= 0 && u < s.len) v += s.amp * (1 - 2 * u / s.len); }
          // the field answers at once, darker as it dies, left and right apart
          if (t < nFEnd) {
            const env = a * gF * (1 - Math.exp(-t / nFR)) * Math.exp(-t / nFD);
            const cf = 1 - Math.exp(-wF * (S.fieldHz[1] + (S.fieldHz[0] - S.fieldHz[1]) * Math.exp(-t / nFG)));
            bg.fl += cf * (x * env - bg.fl); bg.fr += cf * (x2 * env - bg.fr);
            yl += bg.fl; yr += bg.fr;
          }
        } else if (t < 8 * nFizz) v = S.fizz * 3 * Whip.bp(bg.f, x * Math.exp(-t / nFizz), fFizz, qF);
        bg.d1 += cTop * (v - bg.d1);
        y += a * bg.d1;
        // the ground under it answers at once, a little darker
        const gb = bg.g, back = gb[bg.gi];
        gb[bg.gi] = v; if (++bg.gi === gb.length) bg.gi = 0;
        bg.gl += cGround * (back - bg.gl);
        y += a * gG * bg.gl;
        // the woods: smeared dull bursts, the farther one later and darker, one side then the other
        for (let q = 0; q < dE.length; q++) {
          const tq = t - dE[q];
          if (tq < 0 || tq > 6 * nEcho) continue;
          const e = bg.e[q], env = (1 - Math.exp(-tq / nRise)) * Math.exp(-tq / nEcho);
          e[0] += cE[q] * ((q % 2 ? x2 : x) * env - e[0]); e[1] += cE[q] * (e[0] - e[1]);
          const w = a * gE[q] * 6 * e[1];
          if (q % 2) { yr += w; yl += 0.4 * w; } else { yl += w; yr += 0.4 * w; }
        }
      }
      const L = y + yl, R = y + yr;
      l[i] += Math.tanh(L * k); r[i] += Math.tanh(R * k);
      loud = Math.max(loud, Math.abs(L));
    }
    const life = dE[dE.length - 1] + 6 * nEcho;
    this.bangs = this.bangs.filter((bg) => bg.t < life);
    this.level = loud > 0 ? 20 * Math.log10(loud) : -200;
    this.swing = Math.min(1, tipTop / S.sound);

    // the screen: the lash in the whip's upright plane across the screen's face (held still, the screen's own), so
    // the handle stands on the screen however the phone is held and turns as a stroke turns it; a finger plays in
    // the screen's plane
    const F = turn(this.q, [0, 0, 1]), fl = Math.hypot(F[0], F[1]);
    if (fl > 0.4) {
      const k = Math.min(1, dt / 0.5);
      const hx = this.heading[0] + (-F[1] / fl - this.heading[0]) * k, hy = this.heading[1] + (F[0] / fl - this.heading[1]) * k, hn = Math.hypot(hx, hy) || 1;
      this.heading = [hx / hn, hy / hn];
    }
    const mx = this.mix, ax = mx + (1 - mx) * this.heading[0], ay = (1 - mx) * this.heading[1], an = Math.hypot(ax, ay) || 1;
    for (let i = 0; i < this.n; i++) {
      this.whipPts[2 * i] = (this.x[3 * i] * ax + this.x[3 * i + 1] * ay) / an;
      this.whipPts[2 * i + 1] = this.x[3 * i + 2] - S.shoulderM;
    }
    const now = this.whipNow;
    now[0] = tipTop; now[1] = this.stroke; now[2] = this.cracks; now[3] = this.lastMach; now[4] = this.snaps; now[5] = 1 - mx;

    // asleep when another sound is chosen and it has come to rest
    this.calm = !c.active && fast < 0.02 && !this.bangs.length && loud < 1e-4 ? this.calm + dt : 0;
    if (this.calm > 3) this.asleep = true;
  }
}
