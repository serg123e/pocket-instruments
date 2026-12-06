// How a touch plucks: its strength from a slide's speed (calibrated to the player), a mouse button or a pen's pressure,
// its direction, and the pulled reed shown for a moment. Shared by the jaw harp, the handpan and the harp.
// Moved out of Rezina's app.js (2026-12-06).
import { PAN_SLIDE } from '../jawharp.js';
import { S, px, clamp } from './stage.js';

/** A pluck's direction: how far the finger or mouse must travel (px at 1080 wide) and in what time, ms. */
// a slow slide needs time to cover the distance: the window is long enough for one at a third of SLIDE_SLOW
// (owner, 2026-11-26: with 50 ms a slow slide hardly ever counted, it came out as a plain tap)
export const DIR_MIN_PX = 12, DIR_WINDOW_MS = 120;
/**
 * A slide's speed (CSS px per ms) as the pluck's strength, `hit`'s vel (1 = as recorded): a quick slide is a strong
 * pluck with a wide swing, a slow one a weak pluck; a plain tap with hardly any slide stays at 1, a middling one
 * (owner, 2026-11-26). Slow is SLIDE_SLOW px/ms and below, quick SLIDE_FAST and above.
 */
export const SLIDE_SLOW = 0.4, SLIDE_FAST = 1.6, WEAK = 0.5, STRONG = 1.6;   // WEAK 0.75 until 2026-11-28: the harp hardly told weak from strong
/**
 * A mouse button's or a pen's strength (WEAK … 1 … STRONG) as the slide speed the handpan takes its loudness from,
 * px/ms: a pan tap with no slide sounds at a guess (jawharp.js PAN_GUESS, ~−22 dB) and a phone's jolt lifts it, but a computer does not jolt (owner,
 * 2026-11-28: the pan played by mouse was very quiet). Weak ≈ −24 dB, middling ≈ −15, strong ≈ −5 (jawharp.js PAN_SLIDE).
 */
/** Both mouse buttons at once: a strength of 2 (the most a phone's jolt gives) and the pan's fastest slide. */
export const SUPER = 2, SUPER_SPEED = 2.5, CHORD_MS = 120;
export const baseSpeed = (b) => (b <= 1 ? 0.16 + (0.45 - 0.16) * (b - WEAK) / (1 - WEAK) : 0.45 + (1.5 - 0.45) * (b - 1) / (STRONG - 1));
/**
 * Auto-calibration (owner, 2026-11-28): the slide scale stretches over the player's own slides, per way of playing
 * (finger, mouse, pen): the slowest tenth of the last CAL_N slides is weak and the quickest tenth strong, on a log
 * scale. It comes in gradually, never as a step (owner): its weight grows from 0 at CAL_FROM slides to 1 at CAL_N,
 * mixed with the fixed scale, and the range's ends move a quarter of the way to where the slides put them at each
 * slide. Anchored so it cannot drift: the low end never above CAL_MID px/ms, the high end never below it, at least
 * CAL_SPAN times apart (a player who always slides quickly keeps strong plucks, one who always slides slowly weak ones).
 */
const CAL_N = 24, CAL_FROM = 4, CAL_MID = 0.8, CAL_SPAN = 3, CAL_EASE = 0.25;
/** Per way of playing: the last slides, px/ms, and the range [slow, quick] as it has moved so far. */
const slideCal = new Map();
export function noteSlide(type, v) {
  const c = slideCal.get(type) || { log: [], lo: SLIDE_SLOW, hi: SLIDE_FAST };
  c.log.push(v);
  if (c.log.length > CAL_N) c.log.shift();
  const s = [...c.log].sort((x, y) => x - y);
  let lo = clamp(s[Math.floor(s.length * 0.1)], 0.05, CAL_MID), hi = Math.max(CAL_MID, s[Math.ceil(s.length * 0.9) - 1]);
  if (hi / lo < CAL_SPAN) { const m = Math.sqrt(lo * hi), k = Math.sqrt(CAL_SPAN); lo = m / k; hi = m * k; }
  c.lo *= (lo / c.lo) ** CAL_EASE;   // a quarter of the way, in log
  c.hi *= (hi / c.hi) ** CAL_EASE;
  slideCal.set(type, c);
}
/** How much the player's range counts, 0 … 1, and where a slide falls in it, 0 … 1. */
function calOf(type, v) {
  const c = slideCal.get(type);
  const w = c ? clamp((c.log.length - CAL_FROM) / (CAL_N - CAL_FROM), 0, 1) : 0;
  return { w, n: w > 0 ? clamp(Math.log(Math.max(v, 1e-3) / c.lo) / Math.log(c.hi / c.lo), 0, 1) : 0 };
}
export const slideStrengthFor = (type, v) => {
  const { w, n } = calOf(type, v), fixed = (slideStrength(v) - WEAK) / (STRONG - WEAK);
  return WEAK + (STRONG - WEAK) * ((1 - w) * fixed + w * n);
};
/** The speed the handpan hears: its own log scale (jawharp.js PAN_SLIDE 0.08 … 2.5 px/ms), the player's range mixed in. */
const PAN_SLOW = PAN_SLIDE.slow, PAN_FAST = PAN_SLIDE.fast;
export const slideSpeedFor = (type, v) => {
  const { w, n } = calOf(type, v), fixed = clamp(Math.log(Math.max(v, 1e-3) / PAN_SLOW) / Math.log(PAN_FAST / PAN_SLOW), 0, 1);
  return PAN_SLOW * (PAN_FAST / PAN_SLOW) ** ((1 - w) * fixed + w * n);
};
export const slideStrength = (v) => WEAK + (STRONG - WEAK) * Math.min(1, Math.max(0, (v - SLIDE_SLOW) / (SLIDE_FAST - SLIDE_SLOW)));
/** A slide (screen px, y down) as a pluck's direction: the larger of the two moves decides; up or right is away. */
export const slideDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'out' : 'in') : (dy < 0 ? 'out' : 'in'));
/** The mouse's last positions over the canvas, before a click: [time, x, y]. */
const hover = [];
/** The mouse's way just before a click: its direction and, by its speed, the pluck's strength (null: a still mouse). */
export function hoverShape(now, x, y) {
  const back = hover.filter(([t]) => now - t <= 60);
  if (!back.length) return { dir: 'in', strength: null };
  const dx = x - back[0][1], dy = y - back[0][2];
  if (Math.hypot(dx, dy) < px(DIR_MIN_PX) / 2) return { dir: 'in', strength: null };
  const v = Math.hypot(dx, dy) / Math.max(1, now - back[0][0]);
  return { dir: slideDir(dx, dy), strength: slideStrength(v), v };
}
/** Keeps the mouse's way over the canvas before a click (hoverShape reads it). */
export function hoverPush(t, x, y) {
  hover.push([t, x, y]);
  while (hover.length > 12) hover.shift();
}

/** The last pluck as it was read, for the debug readout (debug.js). */
export const plucked = { last: null };

/**
 * The pluck on the picture (owner, 2026-11-26): for a moment the reed is drawn pulled the way the finger went and as
 * far as the pluck is strong (towards the player it goes 0.7 as far: the ring comes up against the face), then it
 * is let go and swings. The pull is shown from the touch on and corrected when the slide tells more.
 */
export let shownPluck = null;
export function showPluck(dir, strength) {
  const t = shownPluck && performance.now() - shownPluck.at < PULL_SHOW_MS ? shownPluck.at : performance.now();
  shownPluck = { at: t, dir, amount: Math.min(1, Math.max(0.15, (strength - WEAK + 0.15) / (STRONG - WEAK + 0.15))) };
  S.dirty = true;
}
/** How long the pulled reed is shown, and how long it takes to settle into its swing after it is let go, ms. */
export const PULL_SHOW_MS = 70, PULL_LET_MS = 160;
