// The handpan's field: the shell and its nine note fields, the note a touch strikes, a finger kept down damping it.
// Moved out of Rezina's app.js (2026-12-06).
import { S, px, clamp, rgb, font, text, circle, ring, panMode } from './stage.js';

/** Its notes, lowest first, as jawharp.js PAN_HZ has them: the ding in the middle, the rest round it from the bottom, right and left by turns. */
export const PAN_NOTES = ['D3', 'A3', 'B♭3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4'];
/** When each note was last struck (performance.now()), for its glow. */
export const panLit = PAN_NOTES.map(() => -1e9);
/** The pan on the screen: the shell's circle and the note fields, { x, y, r } each, the ding first. */
export function panFields() {
  const top = S.panelBottom, cx = S.W / 2, cy = (top + S.H) / 2, R = 0.47 * Math.min(S.W, S.H - top);
  const fields = [{ x: cx, y: cy, r: 0.3 * R }];
  for (let i = 0; i < 8; i++) {
    // from straight down, 22.5° to the right, then to the left, then 67.5° …
    const a = (22.5 + 45 * (i >> 1)) * (i % 2 ? -1 : 1) * Math.PI / 180;
    fields.push({ x: cx + 0.7 * R * Math.sin(a), y: cy + 0.7 * R * Math.cos(a), r: (0.23 - 0.008 * i) * R });
  }
  return { cx, cy, R, fields };
}
/** The note a touch strikes: the field it is in, else the nearest one's; `spot`: 0 its middle … 1 its edge or beyond. */
export function panNote(p) {
  let best = 0, least = Infinity;
  panFields().fields.forEach((f, i) => { const d = Math.hypot(p.x - f.x, p.y - f.y) / f.r; if (d < least) { least = d; best = i; } });
  panSpot = Math.min(1, least);
  return best;
}
export let panSpot = 0.5;

export function drawPan() {
  const { cx, cy, R, fields } = panFields(), now = performance.now();
  S.mouthBox = null; // no mouth here: the mouse's breath and tongue-tip zones beside it are off
  const shell = S.ctx.createRadialGradient(cx - 0.3 * R, cy - 0.35 * R, 0.1 * R, cx, cy, R);
  shell.addColorStop(0, S.LIGHT ? 'rgb(150,160,172)' : 'rgb(78,86,100)'); shell.addColorStop(1, S.LIGHT ? 'rgb(96,104,116)' : 'rgb(34,38,48)');
  circle(cx, cy, R, shell);
  ring(cx, cy, R, px(4), rgb(255, 255, 255, 40));
  fields.forEach((f, i) => {
    const glow = Math.max(0, 1 - (now - panLit[i]) / 600);
    // a dome: lit in its middle, where a strike sounds brightest
    const dome = S.ctx.createRadialGradient(f.x - 0.15 * f.r, f.y - 0.2 * f.r, 0, f.x, f.y, f.r);
    dome.addColorStop(0, rgb(255, 225, 170, 90 + 150 * glow)); dome.addColorStop(1, rgb(255, 200, 110, 20 + 130 * glow));
    circle(f.x, f.y, f.r, dome);
    ring(f.x, f.y, f.r, px(3), rgb(255, 255, 255, 90 + 120 * glow));
    if (i === 0) ring(f.x, f.y, 0.45 * f.r, px(3), rgb(255, 255, 255, 70));
    font(34);
    text(PAN_NOTES[i], f.x, f.y + px(12), rgb(255, 255, 255, 200), 'center');
  });
}

/**
 * The handpan damped by a finger kept down (owner, 2026-11-28): a finger still down PRESS_AFTER_MS after it struck
 * lies on the pan, and the larger its touch the quicker the notes die (PointerEvent width × height, the touch's
 * size: PRESS_SMALL … PRESS_LARGE px across → 0.15 … 1). Where the device does not tell the size (a mouse, most
 * pens, iOS: 1 × 1 or 0) it damps at 0.5. A strike that bounces off at once does not damp its own note.
 */
export const PRESS_AFTER_MS = 150, PRESS_SMALL = 8, PRESS_LARGE = 45;
export function pressOf() {
  if (!panMode()) return 0;
  let most = 0;
  for (const f of S.fingers.values()) {
    if (!f.downAt || performance.now() - f.downAt < PRESS_AFTER_MS) continue;
    const d = Math.sqrt((f.w || 0) * (f.h || 0));
    most = Math.max(most, d <= 2 ? 0.5 : clamp((d - PRESS_SMALL) / (PRESS_LARGE - PRESS_SMALL), 0.15, 1));
  }
  return most;
}
/** A finger still down PRESS_AFTER_MS after it struck lies on the pan: tell the audio thread then. */
export function pressLater(id, p, sendLive) {
  setTimeout(() => { if (S.fingers.get(id) === p) sendLive(); }, PRESS_AFTER_MS + 5);
}
