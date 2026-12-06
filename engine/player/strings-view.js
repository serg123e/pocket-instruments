// The harp's field: strings across the screen, plucked by a touch or a finger drawn across them. Moved out of Rezina's
// app.js (2026-12-06); the strings themselves are ../strings.js.
import { STRINGS } from '../strings.js';
import { S, send, px, clamp, ink, font, text, NOTES, harpField } from './stage.js';
import { WEAK, STRONG } from './pluck.js';

/**
 * The harp on the screen: STRINGS.notes.length strings, the lowest on the left; each runs from the neck (its top)
 * down to the soundboard, the low ones longer. A string's place under a touch goes with its pluck: 0 at the neck …
 * 1 at the soundboard (strings.js: the middle of the string … near its end).
 */
export function harpStrings() {
  const n = STRINGS.notes.length, top = harpField().top, bottom = S.H - px(100), h = bottom - top;
  const x0 = S.W * 0.12, x1 = S.W * 0.92, xs = [], tops = [], bottoms = [];
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1);
    xs.push(x0 + (x1 - x0) * u);
    tops.push(top + h * (0.04 + 0.22 * u * u));       // the neck curves down to the treble
    bottoms.push(bottom - h * 0.3 * u);                 // the soundboard rises to the treble
  }
  return { xs, tops, bottoms, gap: (x1 - x0) / (n - 1) };
}
export const nearestString = (x) => { const { xs } = harpStrings(); let b = 0; xs.forEach((v, k) => { if (Math.abs(v - x) < Math.abs(xs[b] - x)) b = k; }); return b; };
/** When each string was last plucked here (performance.now()), for its glow. */
export const stringLit = STRINGS.notes.map(() => -1e9);
export function pluckString(k, p, vel) {
  const { tops, bottoms } = harpStrings(), n = STRINGS.notes.length;
  const place = clamp((p.y - tops[k]) / (bottoms[k] - tops[k]), 0, 1);
  stringLit[k] = performance.now();
  send({ t: 'hit', tune: (k + 0.02 + 0.96 * place) / n, vel, x: p.x / S.W, y: p.y / S.H, dir: 'in' });
  S.dirty = true;
}
/**
 * A finger drawn across the strings plucks each one it crosses, in order, as hard as it moves: 0.25 px/ms … 2.5 →
 * weak … strong (a glissando). It starts from the string it landed on, so that one is not plucked twice.
 */
export function glide(f, was, t) {
  const { xs } = harpStrings(), from = f.sx, to = f.x, v = Math.abs(to - was) / px(1) / Math.max(1, t - f.sAt);
  f.sAt = t;
  if (to === from) return;
  const vel = clamp(WEAK + (STRONG - WEAK) * (v - 0.25) / 2.25, WEAK, STRONG);
  const crossed = xs.map((x, k) => k).filter((k) => (from < xs[k] && xs[k] <= to) || (to <= xs[k] && xs[k] < from));
  if (to < from) crossed.reverse();
  for (const k of crossed) pluckString(k, f, vel);
  f.sx = to;
}
export const NOTE_NAMES = (m) => `${NOTES[m % 12]}${Math.trunc(m / 12) - 1}`;
export function drawStrings() {
  S.mouthBox = null;
  const { xs, tops, bottoms, gap } = harpStrings(), now = performance.now(), n = xs.length, sw = S.st.strings;
  S.ctx.save();
  S.ctx.lineCap = 'round';
  // the frame: the pillar on the left, the neck over the strings' tops, the soundboard under their ends
  const wood = S.LIGHT ? 'rgb(120,78,40)' : 'rgb(150,100,56)';
  S.ctx.strokeStyle = wood; S.ctx.lineWidth = px(18);
  S.ctx.beginPath(); S.ctx.moveTo(xs[0] - gap * 0.9, bottoms[0] + px(20)); S.ctx.lineTo(xs[0] - gap * 0.9, tops[0] - px(10)); S.ctx.stroke();
  S.ctx.lineWidth = px(14);
  S.ctx.beginPath(); S.ctx.moveTo(xs[0] - gap * 0.9, tops[0] - px(10));
  xs.forEach((x, k) => S.ctx.lineTo(x, tops[k] - px(10))); S.ctx.lineTo(xs[n - 1] + gap * 0.5, tops[n - 1] - px(20)); S.ctx.stroke();
  S.ctx.lineWidth = px(26);
  S.ctx.beginPath(); S.ctx.moveTo(xs[0] - gap * 0.9, bottoms[0] + px(14)); S.ctx.lineTo(xs[n - 1] + gap * 0.5, bottoms[n - 1] + px(14)); S.ctx.stroke();
  for (let k = 0; k < n; k++) {
    const m = STRINGS.notes[k], pc = m % 12, swing = sw ? sw[k] : 0, glow = Math.max(0, 1 - (now - stringLit[k]) / 500);
    // as on a real harp: the C strings red, the F strings blue
    const hue = pc === 0 ? 'rgb(220,60,50)' : pc === 5 ? (S.LIGHT ? 'rgb(40,70,180)' : 'rgb(90,130,240)') : S.LIGHT ? 'rgb(150,120,70)' : 'rgb(235,220,190)';
    S.ctx.strokeStyle = hue;
    S.ctx.lineWidth = px(2 + 4 * (1 - k / (n - 1)) + 2 * glow);
    // a ringing string drawn swinging: its middle off to one side and back
    const off = swing * gap * 0.4 * Math.sin(now * 0.06 * (1 + k / 6));
    const my = (tops[k] + bottoms[k]) / 2;
    S.ctx.beginPath(); S.ctx.moveTo(xs[k], tops[k]); S.ctx.quadraticCurveTo(xs[k] + 2 * off, my, xs[k], bottoms[k]); S.ctx.stroke();
    if (pc === 0) { font(28); text(NOTE_NAMES(m), xs[k], bottoms[k] + px(62), ink(150), 'center'); }
  }
  S.ctx.restore();
  if (!S.st.plucked || S.st.plucked[2] === 0) { font(32); text('touch a string · slide across them', S.W / 2, tops[n - 1] + px(40), ink(150), 'center'); }
}
