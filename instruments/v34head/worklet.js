/**
 * The sound: a handshake (modem.js), each modem through the ring of harmonics (ring.js, Phase 3 pumped), the line's jitter (vibrato.js, on the left/right tilt) and the
 * mouth (mouth.js), the calling modem to the left and the
 * answering to the right (as the sim's stereo), then the handpan's tunnel (Rezina's Tunnel) on each side.
 *
 * Messages in: tap (a new handshake: the one playing is cut off within FADE samples — two never play together; but
 * during a TRN a tap holds that TRN until the finger is up, the finger moving the mouth over it, and only a double
 * tap — two within DOUBLE_S — starts again; owner, 2026-11-27), release (the finger is up), tongue {x, y} (0 … 1),
 * motion {tiltX, tiltY, blow (the pumping, in breaths; null: none)}. Out, every ~50 ms: state.
 */
import { Handshake, RATES } from './modem.js';
import { Mouth } from './mouth.js';
import { Vibrato } from './vibrato.js';
import { Ring } from './ring.js';
import { Tunnel } from './lib/jawharp.js';

/** The pumping (the jaw harp's breath, in breaths; ±1 a normal one) to `open`: OPEN_AT breaths is all of it; it comes
 *  over OPEN_UP_S and goes over OPEN_DOWN_S once the pumping stops. */
const OPEN_AT = 1.2, OPEN_UP_S = 0.12, OPEN_DOWN_S = 0.9;
const FADE = 240, SPREAD = 0.25, OUT = 2.2, STATE_EVERY = 0.05, DOUBLE_S = 0.35;
/** A shorter, quieter tunnel than the handpan's (owner, 2026-11-27: "not so plain an echo, dying faster"): the 200 ms
 *  echo 21 dB under the sound (the handpan's 11), the tail 40 dB down after 0.45 s (1.1). */
const TUNNEL = { rt: 1.0, echoDb: -20, echoOut: 0.1, wet: 0.06 };

class V34Head extends AudioWorkletProcessor {
  constructor() {
    super();
    this.hs = null; this.next = null; this.fade = 1;
    this.mouths = [new Mouth(sampleRate), new Mouth(sampleRate)];
    this.rings = [new Ring(sampleRate), new Ring(sampleRate)];
    this.vibs = [new Vibrato(sampleRate, 1, 0), new Vibrato(sampleRate, 1.07, 2.3)];
    this.rooms = [new Tunnel(sampleRate, TUNNEL), new Tunnel(sampleRate, TUNNEL)];
    this.tiltX = 0; this.tiltY = 0; this.held = false; this.since = 0; this.blow = 0; this.open = 0;
    this.clock = 0; this.lastTap = -9; this.trnTap = false; // s; when the last tap came; was it one that held a TRN
    this.port.onmessage = (e) => this.on(e.data);
  }

  on(m) {
    if (m.t === 'tap') {
      this.held = true;
      const cur = this.next || this.hs, double = this.clock - this.lastTap < DOUBLE_S && this.trnTap;
      this.lastTap = this.clock;
      if (cur && !cur.done && cur.inTrn && !double) { cur.trnHeld = true; this.trnTap = true; return; }
      this.trnTap = false;
      const hs = new Handshake(); hs.tilt(this.tiltY, true);
      if (this.hs && !this.hs.done) this.next = hs; else { this.hs = hs; this.fade = 1; }
    } else if (m.t === 'release') {
      this.held = false;
      const cur = this.next || this.hs;
      if (cur) { cur.release(); cur.trnHeld = false; }
    } else if (m.t === 'tongue') {
      for (const mo of this.mouths) mo.tongue(m.x, m.y);
    } else if (m.t === 'motion') {
      this.tiltX = m.tiltX; this.tiltY = m.tiltY;
      this.hs?.tilt(m.tiltY); this.next?.tilt(m.tiltY);
      for (const v of this.vibs) v.tilt(m.tiltX);
      if (m.blow !== undefined) this.blow = m.blow == null ? 0 : Math.abs(m.blow);
    }
  }

  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || out[0], n = L.length, dt = n / sampleRate;
    this.clock += dt;
    const want = Math.min(1, this.blow / OPEN_AT);
    this.open += (want - this.open) * (1 - Math.exp(-dt / (want > this.open ? OPEN_UP_S : OPEN_DOWN_S)));
    if (this.hs) this.hs.open = this.open;
    if (this.next) this.next.open = this.open;
    // Phase 3 rings in harmonics, the mouth sharpened to pick them (L1 has its own bloom: modem.js)
    ['call', 'ans'].forEach((role, k) => {
      const v = this.hs && this.hs.inQam(role) ? this.open : 0;
      this.rings[k].set(v); this.mouths[k].sharpen(v);
    });
    for (const room of this.rooms) room.follow(0, dt); // the tunnel always (the lie that ran it now picks the symbol rate)
    for (let i = 0; i < n; i++) {
      let a = 0, b = 0;
      if (this.hs && !this.hs.done) {
        [a, b] = this.hs.tick();
        if (this.next) { // a new tap: this one goes quiet first
          this.fade -= 1 / FADE; a *= Math.max(0, this.fade); b *= Math.max(0, this.fade);
          if (this.fade <= 0) { this.hs = this.next; this.next = null; this.fade = 1; }
        }
      } else if (this.next) { this.hs = this.next; this.next = null; this.fade = 1; }
      a = this.mouths[0].tick(this.vibs[0].tick(this.rings[0].tick(a))); b = this.mouths[1].tick(this.vibs[1].tick(this.rings[1].tick(b)));
      const l = (1 - SPREAD) * a + SPREAD * b, r = SPREAD * a + (1 - SPREAD) * b;
      L[i] = Math.tanh(OUT * this.rooms[0].tick(l));
      R[i] = Math.tanh(OUT * this.rooms[1].tick(r));
    }
    if ((this.since += dt) >= STATE_EVERY) {
      this.since = 0;
      const hs = this.next || this.hs;
      this.port.postMessage({ t: 'state', now: hs ? hs.now : null, playing: !!hs && !hs.done, held: this.held, trnHeld: !!hs && hs.trnHeld,
        rate: RATES[hs ? hs.rateIdx : 3], vib: this.vibs[0].cents, open: this.open });
    }
    return true;
  }
}

registerProcessor('v34head', V34Head);
