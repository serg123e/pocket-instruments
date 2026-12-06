// The phone's sensors (MainActivity.kt): tilt, shake, turning, the jaw harp's breath by pumping the phone. They write
// S.tiltX … S.up and post `motion` to the audio thread. Moved out of Rezina's app.js (2026-12-06).
import { BreathPump } from '../jawharp.js';
import { S, send, clamp, harpMode, toast } from './stage.js';

const G = 9.80665;
const gravity = [0, 0, G];

/**
 * A browser that asks for motion access: iOS and iPadOS — and Chrome too (157, 2026-11-27, Android and desktop).
 * Telling the platform by it, Chrome on Android was taken for iOS: its motion signs were turned over (owner,
 * 2026-11-27: the saber's salute and pocket worked only with the phone upside down) and its full-screen button
 * gave the iPad's advice. It now says only whether to ask (on a finger's lift); the platform is APPLE.
 */
export const ASKS_MOTION = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
/** An iPhone or iPad (iPadOS says Macintosh, with touch). */
export const APPLE = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/**
 * The sign of accelerationIncludingGravity, learnt against deviceorientation's beta, which every browser gives alike
 * (upright facing the player +90°): when the phone clearly tilts up or down, the device's y reading should agree in
 * sign with sin(beta) (Android, the spec) or disagree (old iOS). Until a few readings agree, the platform's guess
 * (old iOS's opposite sign on an iPhone or iPad).
 */
let signScore = 0, sinBeta = null;
const motionSign = () => (Math.abs(signScore) >= 5 ? Math.sign(signScore) : APPLE ? -1 : 1);
export function onOrient(e) {
  if (e.beta != null) sinBeta = Math.sin((e.beta * Math.PI) / 180);
}

export function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  if (sinBeta !== null && Math.abs(sinBeta) > 0.6 && Math.abs(a.y) > 6) signScore = clamp(signScore + Math.sign(a.y * sinBeta), -30, 30);
  const s = motionSign();
  // the sensors' axes are the device's; tilts are meant along the screen as seen, so on a phone turned on its side
  // (the harp alone in a page plays in landscape) x and y are turned by the screen's angle
  const ang = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const v = [(a.x * ca - a.y * sa) * s, (a.x * sa + a.y * ca) * s, a.z * s];
  // the filter constants are Android's at 50 Hz; scale them to this browser's rate
  let iv = e.interval || 16;
  if (iv < 1) iv *= 1000; // old Safari: seconds
  const steps = clamp(iv, 5, 100) / 20;
  // low-pass splits the raw signal: what changes slowly is gravity (tilt), the rest is shaking
  // The jaw harp breathes by the phone's moves to and from the face (BreathPump): those are not shaking, or every
  // pluck while breathing came out strong and the breath trembled at full (owner, 2026-11-26); its shake is
  // counted across the screen only
  const k = Math.pow(0.9, steps), axes = harpMode() ? 2 : 3;
  let energy = 0;
  for (let i = 0; i < 3; i++) {
    gravity[i] = k * gravity[i] + (1 - k) * v[i];
    const lin = v[i] - gravity[i];
    if (i < axes) energy += lin * lin;
  }
  // shake jumps up at once and fades over ~half a second, like a band that keeps quivering
  S.shake = clamp(Math.max(Math.sqrt(energy) / 12, S.shake * Math.pow(0.93, steps)), 0, 1);
  S.tiltX = clamp(-gravity[0] / G, -1, 1); // right edge down → brighter
  S.tiltY = clamp(Math.abs(gravity[1]) / G, 0, 1); // flat → 0, upright → 1
  S.up = clamp(gravity[1] / G, -1, 1); // the same, signed: the top to the sky → 1, to the ground → −1 (the saber)
  // sideways jolt (gravity taken out), for the jaw harp's tongue tip: a gentle 6 m/s² is the full swing
  S.sway = clamp((v[0] - gravity[0]) / 6, -1, 1);
  // the jaw harp's breath by pumping the phone along the line its screen faces (BreathPump); it needs the
  // acceleration with gravity already taken out by the phone's sensors, which phones without a gyroscope lack
  // the saber swings by the phone's turning (the gyroscope, deg/s about all three axes); phones without one leave it 0
  const rr = e.rotationRate;
  S.spin = rr && rr.alpha != null ? Math.hypot(rr.alpha, rr.beta || 0, rr.gamma || 0) / SPIN_FULL_DEG_S : 0;
  const own = e.acceleration;
  // …and clashes by how hard it stops: the acceleration, gravity taken out (by the phone when it can, else our own split)
  const lin = own && own.x != null ? [own.x, own.y, own.z] : v.map((x, i) => x - gravity[i]);
  S.acc = Math.hypot(lin[0], lin[1], lin[2]) / ACC_FULL;
  // the saber's pitch rises as the phone is pushed towards its top (the device's own y, whichever way the screen is
  // turned); only that way: a swing pulls it hard towards the hand (−y), and that must not bend it
  S.thrust = own && own.y != null ? own.y * s / ACC_FULL : 0;
  // the whip turns its handle as the phone turns (rad/s about the screen's x, y and the face's z), however it is held.
  // alpha, beta, gamma are the rates about the device's x, y, z in that order, as Chrome on Android gives them (the
  // owner's calibration, 2026-11-29: the wheel turned gamma, the nod alpha, the door beta; the turning of gravity
  // agreed), not the spec's z, x, y: read the spec's way, the handle turned unpredictably
  const rot = rr && rr.alpha != null ? [(rr.alpha * ca - (rr.beta || 0) * sa) * DEG, (rr.alpha * sa + (rr.beta || 0) * ca) * DEG, (rr.gamma || 0) * DEG] : null;
  const blow = S.lastBlow = own && own.z != null ? pump.step(own.z * s, clamp(iv, 5, 100) / 1000) : null;
  send({ t: 'motion', tiltX: S.tiltX, tiltY: S.tiltY, shake: S.shake, sway: S.sway, blow, spin: S.spin, acc: S.acc, thrust: S.thrust, up: S.up, rot });
}
export const pump = new BreathPump();
/**
 * How fast the phone turns, 1 = a full saber swing (synth.js Frame.SPIN), and its acceleration, 1 = this many m/s²
 * (Frame.ACC). From the owner's recorded gestures (motion.html, 2026-11-27): waving 400–1600 °/s, strikes peaking
 * 1150–1950 and taking 130–200 m/s² as they stop.
 */
export const SPIN_FULL_DEG_S = 900, ACC_FULL = 100, DEG = Math.PI / 180;

/** Listens to the sensors where the browser gives them without asking (all but iOS and newer Chrome: askMotionOnLift). */
export function listenToMotion() {
  if (!ASKS_MOTION) { window.addEventListener('devicemotion', onMotion); window.addEventListener('deviceorientation', onOrient); }
}

/**
 * iOS 13+ sends motion events only after DeviceMotionEvent.requestPermission(), and takes that call only
 * from a finger lifting (touchend) or a click: from pointerdown it is refused without a prompt. Asked on
 * the lift of the first tap; if refused for that reason, asked again on the next lift.
 */
let motion = 'off'; // off → asking → on | denied
export function askMotionOnLift(surface) {
surface.addEventListener('touchend', () => {
  if (!ASKS_MOTION || !S.audio || motion !== 'off') return;
  motion = 'asking';
  // orientation too (it tells the motion's sign: motionSign); both asked in this same lift, as iOS wants
  const orient = typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission
    ? DeviceOrientationEvent.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
  DeviceMotionEvent.requestPermission().then((r) => {
    motion = r === 'granted' ? 'on' : 'denied';
    orient.then((o) => { if (o === 'granted') window.addEventListener('deviceorientation', onOrient); });
    if (motion === 'on') window.addEventListener('devicemotion', onMotion);
    else toast('Motion access denied: tilt and shake are off');
  }, (e) => {
    motion = 'off';
    toast(`Motion sensors: ${e && e.message ? e.message : e}`);
  });
});
}
