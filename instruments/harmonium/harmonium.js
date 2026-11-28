// The harmonium's page (MIT): two rows of keys (C4–C5 below, C5–C6 above) named in sargam and in letters, the
// bellows pumped by rocking the phone toward and away from you (the gyroscope) or pushing it along the line it
// faces (the accelerometer), or by dragging the strip on the left; drones on Sa and Pa. The sound: worklet.js.
import { attachClip } from '../../frame/clip.js';

const canvas = document.getElementById('band');
const ctx = canvas.getContext('2d');
const notice = document.getElementById('start');

/**
 * The bellows are a feeder: one way (the push) drives its air into the reservoir, the other way (the return) only
 * fills it again. A full stroke is STROKE of the reservoir. Which way pushes does not matter: rocking does both.
 *   - rocking the phone toward and away (its front-back tilt angle): ROCK_DEG of swing is a full stroke; slower than
 *     ROCK_STILL °/s is the hand's tremor;
 *   - pushing the phone along its normal: PUSH_CM of travel is a full stroke (the speed from acceleration, leaking);
 *   - the strip on the left: its height is a full stroke, drag down to push, up to fill;
 *   - space: held, it pushes a full stroke in SPACE_S; let go, the feeder fills again in as long.
 */
const STROKE = 0.6, ROCK_DEG = 30, ROCK_STILL = 12, PUSH_CM = 6, PUMP_LEAK_S = 1, SPACE_S = 0.5;
/** A device that sends no motion within this long: the bellows pump themselves (worklet AUTO_HOLD). */
const NO_MOTION_S = 1.5;

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const SARGAM = { 0: 'Sa', 1: 're', 2: 'Re', 3: 'ga', 4: 'Ga', 5: 'ma', 6: 'Ma', 7: 'Pa', 8: 'dha', 9: 'Dha', 10: 'ni', 11: 'Ni' };
const LETTER = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };
const ROWS = [72, 60];      // MIDI of each row's first key, top row first: C5 … C6, C4 … C5
const DRONES = [{ id: 'drone-sa', note: 48, label: 'Sa drone' }, { id: 'drone-pa', note: 55, label: 'Pa drone' }];
// a computer's keys: the lower row's white keys and its black ones
const KEYS = { a: 60, w: 61, s: 62, e: 63, d: 64, f: 65, t: 66, g: 67, y: 68, h: 69, u: 70, j: 71, k: 72 };

let W = 0, H = 0, dpr = 1, keys = [], strip = null, droneBtns = [], gauge = null;
let audio = null, node = null;
let air = 0.5, held = 0;
const down = new Map();       // pointer id → { key, drone, strip, y, t }
const lit = new Set();        // notes sounding from keys
const drones = new Set();
let pumpV = 0, motionAt = -1, startedAt = 0, auto = 0;
let feeder = 1;               // how much of a stroke the feeder holds (0 … 1)
let pushed = 0;               // stroke shares pushed since the last frame
let flow = 0;                 // reservoir volumes per second, smoothed over a frame or two

function layout() {
  dpr = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const top = 70 + (parseFloat(getComputedStyle(document.getElementById('safe')).paddingTop) || 0);
  const bw = Math.min(70, Math.max(46, W * 0.14)), pad = 8;
  gauge = { x: bw + pad, y: top, w: W - bw - 2 * pad, h: 14 };
  const by = top + 26, bh = 40;
  droneBtns = DRONES.map((d, i) => ({ ...d, x: bw + pad + i * ((W - bw - 2 * pad) / 2 + 4), y: by, w: (W - bw - 2 * pad) / 2 - 4, h: bh }));
  const ky = by + bh + 14, kh = H - ky - 14 - (parseFloat(getComputedStyle(document.getElementById('safe')).paddingBottom) || 0);
  strip = { x: 0, y: top, w: bw, h: H - top - 14 };
  keys = [];
  const rowH = (kh - 10) / 2, kx = bw + pad, kw = W - kx - pad;
  ROWS.forEach((first, r) => {
    const y = ky + r * (rowH + 10), whiteW = kw / 8;
    for (let i = 0; i < 8; i++) {
      const note = first + (i === 7 ? 12 : WHITE[i]);
      keys.push({ note, black: false, x: kx + i * whiteW, y, w: whiteW, h: rowH });
    }
    for (let i = 0; i < 7; i++) {
      const pc = WHITE[i] + 1;
      if (pc === 5 || pc === 12) continue;   // no black key after E and B
      keys.push({ note: first + pc, black: true, x: kx + (i + 1) * whiteW - whiteW * 0.3, y, w: whiteW * 0.6, h: rowH * 0.58 });
    }
  });
}
addEventListener('resize', layout);
layout();

const send = (m) => node && node.port.postMessage(m);
const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
function keyAt(x, y) {
  return keys.find((k) => k.black && inside(k, x, y)) || keys.find((k) => !k.black && inside(k, x, y)) || null;
}

function press(id, note) { lit.add(note); send({ t: 'on', id, note }); }
function release(id, note) {
  send({ t: 'off', id });
  if (![...down.values()].some((d) => d.key && d.key.note === note)) lit.delete(note);
}

/**
 * A room's echo, made here (no recording of someone's hall): stereo noise dying away, the highs sooner than the lows,
 * after a few early reflections. ROOM_S long, ROOM_RT seconds to fall 60 dB. ROOM_WET 0.9 puts the steady echo ~8 dB
 * under the dry sound: the browser's ConvolverNode normalises the impulse, and at 0.32 it was 17 dB under, unheard.
 */
const ROOM_S = 2.6, ROOM_RT = 1.9, ROOM_PRE_S = 0.012, ROOM_WET = 0.9;
const ROOM_EARLY = [[0.011, 0.5], [0.019, 0.35], [0.027, 0.3], [0.041, 0.22], [0.053, 0.18]];
function room(ctx) {
  const sr = ctx.sampleRate, n = Math.round(ROOM_S * sr), buf = ctx.createBuffer(2, n, sr);
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch), pre = Math.round(ROOM_PRE_S * sr);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      // the low-pass closes as the tail goes on: bright at first, dark at the end
      const a = Math.exp(-2 * Math.PI * (9000 * Math.exp(-t / 0.7) + 900) / sr);
      lp = a * lp + (1 - a) * rnd();
      d[i] = lp * Math.exp(-6.9 * t / ROOM_RT) * Math.min(1, t / 0.02);
    }
    for (const [at, g] of ROOM_EARLY) d[Math.round((at + (ch ? 0.003 : 0)) * sr)] += g * (ch ? -1 : 1);
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const k = 1 / Math.sqrt(e);
    for (let i = 0; i < n; i++) d[i] *= k;
  }
  return buf;
}

async function start() {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    try { await DeviceMotionEvent.requestPermission(); } catch { /* no sensors: the strip and the air floor */ }
    try { await DeviceOrientationEvent.requestPermission?.(); } catch { /* the same */ }
  }
  if (navigator.audioSession) navigator.audioSession.type = 'playback';   // iOS: sound with the silent switch on
  audio = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
  await audio.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
  node = new AudioWorkletNode(audio, 'harmonium', { numberOfInputs: 0, outputChannelCount: [2] });
  node.port.onmessage = (e) => { if (e.data.t === 'air') { air = e.data.air; held = e.data.held; } };
  // a room: the dry sound and a reverb of our own (room() below) into one master, which the clip records too
  const master = audio.createGain(), wet = audio.createGain(), verb = audio.createConvolver();
  verb.buffer = room(audio);
  wet.gain.value = ROOM_WET;
  node.connect(master); node.connect(verb); verb.connect(wet); wet.connect(master);
  master.connect(audio.destination);
  startedAt = performance.now();
  notice.hidden = true;
  window.clip = attachClip({ canvas, audio, output: master, title: 'Harmonium' });
}

canvas.addEventListener('pointerdown', async (e) => {
  e.preventDefault();
  if (!audio) { await start(); }
  if (audio.state !== 'running') audio.resume();
  canvas.setPointerCapture(e.pointerId);
  const x = e.clientX, y = e.clientY;
  const dr = droneBtns.find((b) => inside(b, x, y));
  if (dr) {
    if (drones.has(dr.id)) { drones.delete(dr.id); send({ t: 'off', id: dr.id }); } else { drones.add(dr.id); send({ t: 'on', id: dr.id, note: dr.note }); }
    return;
  }
  if (inside(strip, x, y)) { down.set(e.pointerId, { strip: true, y, t: e.timeStamp }); return; }
  const k = keyAt(x, y);
  if (k) { down.set(e.pointerId, { key: k }); press(`p${e.pointerId}`, k.note); }
});
canvas.addEventListener('pointermove', (e) => {
  const d = down.get(e.pointerId);
  if (!d) return;
  if (d.strip) {
    stroke((e.clientY - d.y) / strip.h);
    d.y = e.clientY; d.t = e.timeStamp;
    return;
  }
  const k = keyAt(e.clientX, e.clientY);   // a finger sliding to the next key plays it, as on the instrument
  if (k && d.key && k.note !== d.key.note) {
    const old = d.key; d.key = k;
    release(`p${e.pointerId}`, old.note); press(`p${e.pointerId}`, k.note);
  }
});
const lift = (e) => {
  const d = down.get(e.pointerId);
  if (!d) return;
  down.delete(e.pointerId);
  if (d.key) release(`p${e.pointerId}`, d.key.note);
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const keysDown = new Set();
let spaceAir = 0;
/** One move of the feeder by `share` of a full stroke: plus pushes what it holds, minus fills it again. */
function stroke(share) {
  if (share > 0) { const out = Math.min(feeder, share); feeder -= out; pushed += out; } else feeder = Math.min(1, feeder - share);
}
addEventListener('keydown', async (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!audio) await start();
  if (e.key === ' ') { spaceAir = 1; e.preventDefault(); return; }
  const note = KEYS[e.key.toLowerCase()];
  if (note && !keysDown.has(e.key)) { keysDown.add(e.key); lit.add(note); send({ t: 'on', id: `k${e.key}`, note }); }
});
addEventListener('keyup', (e) => {
  if (e.key === ' ') { spaceAir = 0; return; }
  const note = KEYS[e.key.toLowerCase()];
  if (note && keysDown.delete(e.key)) { send({ t: 'off', id: `k${e.key}` }); if (![...down.values()].some((d) => d.key && d.key.note === note)) lit.delete(note); }
});

// the bellows by the phone's moves. Rocking is read from the front-back tilt angle (deviceorientation beta), not the
// gyroscope's rotationRate: on the owner's Android Chrome rotationRate.beta followed a tilt to the right (its axes
// are named differently across browsers) and the reservoir filled by itself. The angle is the same everywhere, and a
// sideways tilt does not change it.
let lastMotion = 0, lastBeta = null, lastBetaAt = 0, orientAt = -1;
addEventListener('deviceorientation', (e) => {
  if (e.beta == null) return;
  const now = e.timeStamp;
  motionAt = orientAt = performance.now();
  if (lastBeta !== null) {
    const d = ((e.beta - lastBeta + 540) % 360) - 180, dt = Math.max(0.001, (now - lastBetaAt) / 1000);
    // a jump of beta by ~180 is the phone passing over on its side (gamma's ±90), not a stroke
    if (Math.abs(d) < 60 && Math.abs(d / dt) > ROCK_STILL) stroke(d / ROCK_DEG);
  }
  lastBeta = e.beta; lastBetaAt = now;
});
// without a tilt angle: pushing the phone along its normal
addEventListener('devicemotion', (e) => {
  const a = e.acceleration;
  if (!a || a.z == null || (orientAt >= 0 && performance.now() - orientAt < 1000)) return;
  motionAt = performance.now();
  const now = e.timeStamp, dt = lastMotion ? Math.min(0.1, (now - lastMotion) / 1000) : 0.016;
  lastMotion = now;
  pumpV = (pumpV + a.z * dt) * Math.exp(-dt / PUMP_LEAK_S);
  if (Math.abs(pumpV) > 0.03) stroke(pumpV * 100 * dt / PUSH_CM);
});

let lastFrame = 0;
function frame() {
  const now = performance.now();
  const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0.016;
  lastFrame = now;
  if (spaceAir) stroke(dt / SPACE_S); else if (!down.size || ![...down.values()].some((d) => d.strip)) feeder = Math.min(1, feeder + (motionAt < 0 ? dt / SPACE_S : 0));
  if (audio && now - startedAt > NO_MOTION_S * 1000 && (motionAt < 0 || now - motionAt > 3000)) auto = 1; else auto = 0;
  flow += (STROKE * pushed / dt - flow) * 0.6;
  pushed = 0;
  send({ t: 'air', inflow: flow, auto });
  draw(flow);
  requestAnimationFrame(frame);
}

function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function draw(inflow) {
  ctx.fillStyle = '#17120e'; ctx.fillRect(0, 0, W, H);
  // the bellows: folds open as the feeder fills, close as it pushes
  const s = strip, folds = 9, open = feeder;
  ctx.fillStyle = '#2a1d14'; rr(s.x + 6, s.y, s.w - 10, s.h, 8); ctx.fill();
  for (let i = 0; i < folds; i++) {
    const y = s.y + 10 + (i + 0.5) * (s.h - 20) / folds, d = 4 + 10 * open;
    ctx.strokeStyle = i % 2 ? '#7a5534' : '#a8774a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(s.x + 10, y - d / 2); ctx.lineTo(s.x + s.w - 8, y); ctx.lineTo(s.x + 10, y + d / 2); ctx.stroke();
  }
  ctx.fillStyle = '#e8d7bf'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.save(); ctx.translate(s.x + s.w / 2 + 1, s.y + s.h / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText(auto ? 'drag to swell' : 'rock the phone · or drag', 0, 0); ctx.restore();
  // the air gauge
  const g = gauge;
  ctx.fillStyle = '#2a1d14'; rr(g.x, g.y, g.w, g.h, 7); ctx.fill();
  ctx.fillStyle = air < 0.08 ? '#c0583a' : '#e0a84c'; rr(g.x, g.y, Math.max(6, g.w * Math.min(1, air)), g.h, 7); ctx.fill();
  ctx.fillStyle = '#e8d7bf'; ctx.textAlign = 'left'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(air < 0.08 && held ? 'no air: pump the bellows' : `air${inflow > 0.05 ? ' ↑' : ''}`, g.x + 4, g.y - 6);
  // drones
  for (const b of droneBtns) {
    const on = drones.has(b.id);
    ctx.fillStyle = on ? '#e0a84c' : '#2a1d14'; rr(b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.fillStyle = on ? '#1b120b' : '#e8d7bf'; ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 5);
  }
  // the keys: white first, then black over them
  for (const black of [false, true]) for (const k of keys) {
    if (k.black !== black) continue;
    const on = lit.has(k.note);
    ctx.fillStyle = black ? (on ? '#a8774a' : '#1a1410') : (on ? '#f3c97e' : '#f2eadb');
    rr(k.x + 1.5, k.y, k.w - 3, k.h, black ? 4 : 6); ctx.fill();
    if (!black) { ctx.strokeStyle = '#8c7a62'; ctx.lineWidth = 1; ctx.stroke(); }
    const pc = ((k.note % 12) + 12) % 12;
    ctx.textAlign = 'center';
    ctx.fillStyle = black ? '#d9c6a7' : '#4a3828';
    ctx.font = `600 ${Math.max(10, Math.min(15, k.w * 0.32))}px system-ui, sans-serif`;
    ctx.fillText(SARGAM[pc], k.x + k.w / 2, k.y + k.h - (black ? 10 : 26));
    if (!black) { ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#8c7a62'; ctx.fillText(LETTER[pc] + Math.floor(k.note / 12 - 1), k.x + k.w / 2, k.y + k.h - 9); }
  }
}
requestAnimationFrame(frame);
