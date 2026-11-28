/**
 * v34head: two V.34 modems shaking hands, played as an instrument (see modem.js for what each gesture does).
 *
 *   finger down  → a new handshake (the one playing stops: two never play together); held, our modem's L1 probing
 *                  goes on; up → the rest, to the end of Phase 3. During a TRN a finger holds that TRN instead
 *                  (the finger then plays the mouth over it); a double tap there starts again
 *   finger place → the tongue in the mouth the sound goes through (across: back … forward; up the screen: higher)
 *   lay flat … upright → the symbol rate of Phase 3 (V.34's six: flat 2400 … upright 3429), with its carriers
 *   tilt ↔       → the line's phase jitter as a vibrato (left none … right ±80 cents); the tunnel always echoes
 *   pump up/down → (the jaw harp's breath in Rezina: the phone moved along the line its screen faces) opens it up:
 *                  the probing comb grows a hum under it and overtones over it, Phase 3 its own overtones
 *
 * The screen is a spectrogram of what comes out (0 … 4.5 kHz, newest at the top) with what each modem does now.
 * On a computer (no tilt sensor) the arrow keys stand in: ←/→ the tilt (vibrato), ↑/↓ flat … upright (rate), space held the pumping.
 */
import { BreathPump } from './lib/jawharp.js';

const canvas = document.getElementById('screen'), ctx = canvas.getContext('2d');
const TOP_HZ = 4500;
let audio = null, node = null, analyser = null, freq = null;
let st = { now: null, playing: false, held: false, rate: [3000, 1800, 2000], vib: 0, open: 0 };
let W = 0, H = 0, dpr = 1, fall = null, fallCtx = null;
let tiltX = 0, tiltY = 0, sensed = false, blow = null, keyBlow = false;
const pump = new BreathPump();
const fingers = new Map();
let tongue = { x: 0.5, y: 0.5 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const send = (m) => node?.port.postMessage(m);

function layout() {
  dpr = window.devicePixelRatio || 1; W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  // the waterfall lives in its own canvas, one row a frame, moved down as it grows
  fall = document.createElement('canvas'); fall.width = Math.max(64, Math.round(W * dpr / 2)); fall.height = Math.max(64, Math.round(H * dpr / 2));
  fallCtx = fall.getContext('2d'); fallCtx.fillStyle = '#07070b'; fallCtx.fillRect(0, 0, fall.width, fall.height);
}

// ---- sound

async function start() {
  audio = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: sound even with the silent switch on
  await audio.audioWorklet.addModule('worklet.js');
  node = new AudioWorkletNode(audio, 'v34head', { outputChannelCount: [2] });
  analyser = audio.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0;
  freq = new Float32Array(analyser.frequencyBinCount);
  node.connect(analyser); node.connect(audio.destination);
  node.port.onmessage = (e) => { if (e.data.t === 'state') st = e.data; };
  send({ t: 'motion', tiltX, tiltY });
  keepAwake();
  // for a page around it (pocket-instruments records clips from this): the context and the node it hears
  canvas.dispatchEvent(new CustomEvent('v34-start', { detail: { audio, output: node } }));
}

let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not offered */ } }
document.addEventListener('visibilitychange', () => {
  if (!audio) return;
  if (document.hidden) audio.suspend(); else { audio.resume(); keepAwake(); }
});

// ---- fingers: the whole window takes them

const ownControl = (e) => e.target !== canvas && e.target.closest?.('button');
const tongueAt = (e) => ({ x: clamp(e.clientX / W, 0, 1), y: clamp(1 - e.clientY / H, 0, 1) });

document.body.addEventListener('pointerdown', async (e) => {
  if (ownControl(e)) return;
  e.preventDefault();
  document.body.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, true);
  if (!audio) await start();
  if (audio.state !== 'running') audio.resume(); // iOS: after a call or the lock screen
  tongue = tongueAt(e);
  send({ t: 'tongue', ...tongue });
  send({ t: 'tap' }); // a second finger too: it starts again
  if (!fingers.size) send({ t: 'release' }); // lifted while the sound was still starting
});
document.body.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  tongue = tongueAt(e);
  send({ t: 'tongue', ...tongue });
});
const lift = (e) => {
  if (!fingers.delete(e.pointerId)) return;
  if (!fingers.size) send({ t: 'release' });
};
document.body.addEventListener('pointerup', lift);
document.body.addEventListener('pointercancel', lift);
document.body.addEventListener('contextmenu', (e) => e.preventDefault());

// ---- the phone's tilt (as Rezina reads it)

const G = 9.80665, gravity = [0, 0, G];
const IOS_SIGNS = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  sensed = true;
  const s = IOS_SIGNS ? -1 : 1;
  // along the screen as seen: on a phone turned on its side x and y turn with it
  const ang = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const v = [(a.x * ca - a.y * sa) * s, (a.x * sa + a.y * ca) * s, a.z * s];
  let iv = e.interval || 16;
  if (iv < 1) iv *= 1000; // old Safari: seconds
  const k = Math.pow(0.9, clamp(iv, 5, 100) / 20); // what changes slowly is gravity
  for (let i = 0; i < 3; i++) gravity[i] = k * gravity[i] + (1 - k) * v[i];
  tiltX = clamp(-gravity[0] / G, -1, 1);
  tiltY = clamp(Math.abs(gravity[1]) / G, 0, 1); // flat → 0, upright → 1
  // the pumping, as Rezina's jaw harp breathes: the acceleration along the screen's normal, gravity taken out by the
  // phone (phones without a gyroscope lack it: then no pumping)
  const own = e.acceleration;
  blow = own && own.z != null ? pump.step(own.z * s, clamp(iv, 5, 100) / 1000) : null;
  send({ t: 'motion', tiltX, tiltY, blow: keyBlow ? 2 : blow });
}
// iOS asks for the sensors only from a finger lifting (not from pointerdown)
let motion = 'off';
document.body.addEventListener('touchend', () => {
  if (!IOS_SIGNS || motion !== 'off') return;
  motion = 'asking';
  DeviceMotionEvent.requestPermission().then((r) => {
    motion = r === 'granted' ? 'on' : 'denied';
    if (motion === 'on') window.addEventListener('devicemotion', onMotion);
  }, () => { motion = 'off'; });
});
if (!IOS_SIGNS) window.addEventListener('devicemotion', onMotion);

// a computer: the arrows stand in for the tilt
window.addEventListener('keydown', (e) => {
  const step = 0.1;
  if (e.key === 'ArrowLeft') tiltX = clamp(tiltX - step, -1, 1);
  else if (e.key === 'ArrowRight') tiltX = clamp(tiltX + step, -1, 1);
  else if (e.key === 'ArrowUp') tiltY = clamp(tiltY + step, 0, 1);
  else if (e.key === 'ArrowDown') tiltY = clamp(tiltY - step, 0, 1);
  else if (e.key === ' ') keyBlow = true;
  else return;
  e.preventDefault();
  send({ t: 'motion', tiltX, tiltY, blow: keyBlow ? 2 : blow });
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { keyBlow = false; send({ t: 'motion', tiltX, tiltY, blow }); } });

// ---- full screen, the orientation locked (the instrument is played by tilting): as in Rezina

if (document.documentElement.requestFullscreen) {
  const btn = document.getElementById('fs');
  btn.hidden = false;
  const show = () => {
    const on = !!document.fullscreenElement;
    btn.querySelector('.fs-in').style.display = on ? 'none' : '';
    btn.querySelector('.fs-out').style.display = on ? '' : 'none';
    btn.title = btn.ariaLabel = on ? 'Exit full screen' : 'Full screen';
  };
  btn.addEventListener('click', async () => {
    btn.blur();
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {});
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.(screen.orientation.type).catch(() => {});
    } catch { /* not allowed here */ }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) screen.orientation?.unlock?.(); show(); });
  show();
}

// ---- drawing

function waterfall() {
  if (!analyser) return;
  analyser.getFloatFrequencyData(freq);
  const fw = fall.width, fh = fall.height, row = fallCtx.createImageData(fw, 1), binHz = audio.sampleRate / analyser.fftSize;
  fallCtx.drawImage(fall, 0, 0, fw, fh - 1, 0, 1, fw, fh - 1); // the old rows one down
  for (let x = 0; x < fw; x++) {
    const db = freq[Math.min(freq.length - 1, Math.round((x / fw) * TOP_HZ / binHz))];
    const v = clamp((db + 100) / 70, 0, 1);
    // dark → violet → amber → white
    row.data[4 * x] = 255 * clamp(1.6 * v - 0.2, 0, 1); row.data[4 * x + 1] = 255 * clamp(1.8 * v - 0.8, 0, 1);
    row.data[4 * x + 2] = 255 * clamp(v < 0.5 ? 1.4 * v : 1.4 - 1.2 * v + 0.4 * (v > 0.85), 0, 1); row.data[4 * x + 3] = 255;
  }
  fallCtx.putImageData(row, 0, 0);
}

function text(s, x, y, size, color, align = 'left') {
  ctx.font = `${size}px ui-monospace, Menlo, Consolas, monospace`; ctx.fillStyle = color; ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

function draw() {
  waterfall();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fall, 0, 0, W, H);
  const pad = 16, top = Math.max(16, parseFloat(getComputedStyle(document.getElementById('safe')).paddingTop) || 0) + 8;
  const size = Math.round(clamp(W / 26, 13, 20));
  // the frequency scale along the top
  for (const hz of [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000]) {
    const x = (hz / TOP_HZ) * W;
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, 0, 1, H);
    if (hz % 1000 === 0) text(`${hz / 1000}k`, x + 3, H - 12, Math.round(size * 0.75), 'rgba(255,255,255,0.45)');
  }
  // what each modem does now
  ctx.fillStyle = 'rgba(7,7,11,0.72)'; ctx.fillRect(0, 0, W, top + 3.4 * size + 12);
  if (!audio) {
    text('v34head', pad, top + size, size * 1.2, '#ffd27a');
    text('tap and hold: our modem probes (L1) while you hold', pad, top + 2.2 * size, size * 0.8, '#ccc');
    text('let go: the answering modem trains to the end of Phase 3', pad, top + 3.1 * size, size * 0.8, '#ccc');
  } else {
    const [call, ans] = st.now || ['—', '—'];
    const hold = (step) => ((st.held && step === 'L1 probing') || (st.trnHeld && step === 'TRN') ? '  ← held' : '');
    text(`CALL  ${call}${hold(call)}`, pad, top + size, size, '#ff9f6a');
    text(`ANS   ${ans}${hold(ans)}`, pad, top + 2.1 * size, size, '#6ad7ff');
    const [rate, lo, hi] = st.rate;
    text(`↕ ${rate} Bd ${lo}/${hi} Hz   ↔ vibrato ±${st.vib}¢   ⇅ open ${Math.round(100 * st.open)}%${sensed ? '' : '   keys ←→↑↓ space'}`, pad, top + 3.2 * size, size * 0.72, '#bbb');
  }
  // the tongue: where the finger last put it
  const tx = tongue.x * W, ty = (1 - tongue.y) * H;
  ctx.strokeStyle = fingers.size ? 'rgba(255,210,122,0.9)' : 'rgba(255,210,122,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(tx, ty, 26, 0, 2 * Math.PI); ctx.stroke();
  requestAnimationFrame(draw);
}

window.addEventListener('resize', layout);
layout();
requestAnimationFrame(draw);
