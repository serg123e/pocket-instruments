// A sound with a field of its own (the jaw harp and its kin, the handpan, the saber, the whip, the harp): what a touch
// does, what is sent live, what is drawn, and when the screen must keep redrawing. Used by Rezina's looper for these
// sounds and by solo.js for a sound alone in a page. Moved out of Rezina's app.js (2026-12-06).
import { Frame } from '../synth.js';
import { pluckOf } from '../jawharp.js';
import { WHIP } from '../whip.js';
import { S, send, px, clamp, harpMode, panMode, saberMode, whipMode, stringsMode, harpField } from './stage.js';
import {
  DIR_MIN_PX, DIR_WINDOW_MS, WEAK, STRONG, SUPER, SUPER_SPEED, CHORD_MS, baseSpeed, noteSlide, slideStrengthFor,
  slideSpeedFor, slideDir, hoverShape, showPluck, plucked,
} from './pluck.js';
import { holdForDebug, moveForDebug } from './debug.js';
import { drawMouth } from './mouth.js';
import { PAN_NOTES, panLit, panNote, panSpot, drawPan, pressOf } from './pan.js';
import { drawSaber } from './saber.js';
import { whipView, drawWhip, whipMoving, whipFlash, WHIP_FLASH_MS } from './whip-view.js';
import { harpStrings, nearestString, pluckString, glide, stringLit, drawStrings } from './strings-view.js';

/** The live gesture to the audio thread; `pts` are the points it keeps (a harp-kind sound: the newest finger). */
export function sendLive(pts = [...S.fingers.values()].slice(-1)) {
  const shape = new Float32Array(1 + 2 * Frame.MAX_PTS);
  shape[0] = pts.length;
  pts.forEach((p, i) => {
    shape[1 + 2 * i] = p.x / S.W;
    shape[2 + 2 * i] = p.y / S.H;
  });
  send({ t: 'live', tension: S.tension, bend: S.bend, gate: S.gate, aim: S.aimNow, shape, press: pressOf() });
}

/** The live gesture of a harp-kind sound: no band; the newest finger is the tongue (x: back … forward, y: low … high). */
export function fieldLive() {
  S.dirty = true;
  const p = [...S.fingers.values()].pop();
  // a mouse outside the mouth leads the tip or the breath (mouseExtras); the tongue stays where it was
  const box = S.mouthBox;
  const outside = p && p.mouse && box && (p.x < box.xL || p.x > box.xR + box.q(40));
  if (p && whipMode()) {
    // the whip: the finger is the hand, in metres from the shoulder as drawn (whip.js WHIP.fingerSpan)
    const v = whipView();
    S.tension = clamp(0.5 + (p.x - v.x) / v.s / WHIP.fingerSpan, 0, 1);
    S.bend = clamp(0.5 + (v.y - p.y) / v.s / WHIP.fingerSpan, 0, 1);
  } else if (p && !outside) {
    const f = harpField();
    S.tension = clamp(p.x / S.W, 0, 1);
    S.bend = clamp(1 - (p.y - f.top) / (f.bottom - f.top), 0, 1);
  }
  S.aimNow = 0;
  S.gate = !!p;
  sendLive();
}

/** A finger landed on a harp-kind sound (the host has put it in S.fingers and sent the live gesture). */
export function fieldDown(e, p) {
  if (stringsMode()) {
    // the harp: the nearest string, plucked where it was touched; the finger then plucks each string it crosses
    const k = nearestString(p.x);
    p.sx = harpStrings().xs[k];
    p.sAt = e.timeStamp;
    pluckString(k, p, p.mouse ? (e.button === 2 ? STRONG : e.button === 1 ? WEAK : 1) : pluckOf(S.shake));
    return;
  }
  // every touch plucks the reed; where it lands is where the tongue goes
  // a moving phone plucks harder, up to +12 dB (a hard tap shakes it too; that jolt comes a moment
  // later, and the synth lets the pluck grow with the frame's shake for 60 ms)
  // the pluck's direction: up or right (out of the drawn mouth) is away from the player, down or left is towards; a
  // slide both ways counts by the larger of the two (owner, 2026-11-26; slideDir). A mouse
  // shows it before the click (its way over the last DIR_WINDOW_MS); a finger only after it lands, as it slides:
  // the pluck sounds at once as towards the player, and pointermove corrects it within DIR_WINDOW_MS
  // Strength (owner, 2026-11-28): a finger's tap is middling and its slide sets it (pointermove). A mouse
  // brakes before a click to hit its target, so its way there said "weak" nearly always: now its button
  // sets it (left middling, right strong, middle weak) and a quick drag right after the click, as a
  // finger's slide, can only make it stronger. A pen gives its real pressure. The mouse's way there
  // still gives the direction.
  const hv = p.mouse ? hoverShape(e.timeStamp, p.x, p.y) : { dir: 'in', strength: null };
  p.base = p.mouse ? (e.button === 2 ? STRONG : e.button === 1 ? WEAK : 1)
    : e.pointerType === 'pen' && e.pressure > 0 ? WEAK + (STRONG - WEAK) * Math.min(1, e.pressure) : null;
  const sh = pluckOf(S.shake), dir = hv.dir, vel = p.base ?? sh;
  const pan = panMode() ? panNote(p) : -1;
  if (pan >= 0) panLit[pan] = performance.now();
  // the pan's tune carries the spot on the dome too, inside the note's slot (PAN_SPOT_IN in jawharp.js)
  send({ t: 'hit', tune: pan >= 0 ? (pan + 0.02 + 0.96 * panSpot) / PAN_NOTES.length : S.tension, vel: pluckOf(S.shake), x: p.x / S.W, y: p.y / S.H, dir });
  if (p.base !== null) send({ t: 'pluckShape', dir, strength: vel, speed: baseSpeed(p.base) });   // the button's or the pen's strength
  showPluck(dir, vel);
  p.down = { t: e.timeStamp, x: p.x, y: p.y, told: false };
  plucked.last = { sh, slide: null, far: 0, ms: 0, dir, sent: vel, mouse: p.mouse };
  if (S.SOLO) holdForDebug(e.pointerId, p);
}

/** A finger on the field moved (the host has updated its point; `was`: its x before). */
export function fieldMove(e, f, was) {
  if (f.sx != null && stringsMode()) glide(f, was, e.timeStamp);
  // a finger sliding just after it landed tells the pluck's direction (see fieldDown)
  const d = f.down;
  // both mouse buttons (the second one comes as a move with buttons 3): the hardest strike, as a phone struck
  // hard, so the handpan's clap rings out (owner, 2026-11-28); within PAN_CLAP.late of the strike for the clap,
  // up to CHORD_MS for the loudness
  if (f.mouse && d && !f.chord && (e.buttons & 3) === 3 && e.timeStamp - d.t <= CHORD_MS && harpMode()) {
    f.chord = true;
    f.base = SUPER;
    const dir = plucked.last ? plucked.last.dir : 'in';
    send({ t: 'pluckShape', dir, strength: SUPER, speed: SUPER_SPEED, jolt: SUPER });
    showPluck(dir, SUPER);
    if (plucked.last) plucked.last.sent = SUPER;
  }
  moveForDebug(e.pointerId, f);
  if (d && !d.told && harpMode()) {
    const far = Math.hypot(f.x - d.x, f.y - d.y), ms = e.timeStamp - d.t;
    if (ms > DIR_WINDOW_MS) d.told = true;
    else {
      if (plucked.last) Object.assign(plucked.last, { far, ms });
      if (far >= px(DIR_MIN_PX)) {
        d.told = true;
        const v = far / Math.max(1, ms), dir = slideDir(f.x - d.x, f.y - d.y);
        noteSlide(f.type, v);
        const strength = slideStrengthFor(f.type, v), heard = slideSpeedFor(f.type, v);
        const sh = pluckOf(S.shake);
        // a still phone gives 1: no say; a mouse's or pen's drag only adds to its button or pressure
        const s = f.base != null ? Math.max(strength, f.base) : sh > 1 ? Math.max(strength, sh) : strength;
        send({ t: 'pluckShape', dir, strength: s, speed: f.base != null ? Math.max(heard, baseSpeed(f.base)) : heard });
        showPluck(dir, s);
        if (plucked.last) Object.assign(plucked.last, { sh, slide: { v, strength }, dir, sent: s });
      }
    }
  }
}

/** Draws the field of a harp-kind sound; false for any other sound (the looper draws its own). */
export function drawField() {
  if (saberMode()) drawSaber();
  else if (whipMode()) drawWhip();
  else if (stringsMode()) drawStrings();
  else if (panMode()) drawPan();
  else if (harpMode()) drawMouth();
  else return false;
  return true;
}

/** Something on the field still moves by itself, so the screen keeps redrawing. */
export const fieldBusy = (now) => {
  const st = S.st;
  return (harpMode() && st.swing > 0.03) || // the jaw harp's reed is still swinging
    (panMode() && now - Math.max(...panLit) < 700) || // a struck note's glow is fading
    (saberMode() && st.saber && st.saber[0] > 0) || // a lit blade glows and flickers
    (stringsMode() && ((st.strings && st.strings.some((a) => a > 0.01)) || now - Math.max(...stringLit) < 500)) || // strings ring
    (whipMode() && (whipMoving() || now - whipFlash.at < WHIP_FLASH_MS)); // the lash moves, a crack flashes
};
