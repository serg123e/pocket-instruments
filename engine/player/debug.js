// The debug readout of a sound alone in a page: how the last pluck was read, where the breath comes from, the latency.
// Moved out of Rezina's app.js (2026-12-06).
import { breathOf } from '../jawharp.js';
import { S, px, font, text, ink, toast } from './stage.js';
import { plucked } from './pluck.js';
import { HARP_VOWELS, vowelMark, mouseState } from './mouth.js';
import { pump } from './motion.js';
import { latencyLine } from './audio.js';

/**
 * The debug readout alone in a page (owner, 2026-11-26): a finger (or the mouse button) held still on the vowel
 * mark "u" for DEBUG_HOLD_MS turns it on or off. It shows how the last pluck was read (the slide's speed, the
 * phone's shake, what was sent and what the harp took) and where the breath comes from (drawDebug).
 */
const DEBUG_HOLD_MS = 10000, DEBUG_STILL_PX = 30;
let debugHold = null;
export function holdForDebug(id, p) {
  const u = vowelMark(HARP_VOWELS.find(([v]) => v === 'u'));
  if (Math.hypot(p.x - u.x, p.y - u.y) > px(60)) return;
  dropDebugHold();
  debugHold = { id, x: p.x, y: p.y, timer: setTimeout(() => { debugHold = null; S.DEBUG = !S.DEBUG; toast(S.DEBUG ? 'debug on' : 'debug off'); }, DEBUG_HOLD_MS) };
}
export function dropDebugHold() {
  if (debugHold) clearTimeout(debugHold.timer);
  debugHold = null;
}
/** A finger lifted: the hold is over. */
export function liftForDebug(id) {
  if (debugHold && debugHold.id === id) dropDebugHold();
}
/** A finger moved: a hold that moves is no hold. */
export function moveForDebug(id, f) {
  if (debugHold && debugHold.id === id && Math.hypot(f.x - debugHold.x, f.y - debugHold.y) > px(DEBUG_STILL_PX)) dropDebugHold();
}

/** The debug readout alone in a page, at the bottom left (DEBUG_HOLD_MS): the last pluck, the breath, the tilt. */
export function drawDebug() {
  const n = (x, d = 2) => (typeof x === 'number' && isFinite(x) ? x.toFixed(d) : '–');
  const kind = (v) => (v < 0.9 ? 'weak' : v > 1.3 ? 'strong' : 'medium');
  const lp = plucked.last, [took, reedBlow, level] = S.st.harpNow || [], m = mouseState;
  const lines = [];
  if (!lp) lines.push('pluck: none yet');
  else if (lp.slide) lines.push(`pluck: slide ${n(lp.slide.v)} px/ms → ${kind(lp.slide.strength)} ${n(lp.slide.strength)}`);
  else lines.push(`pluck: tap, ${n(lp.far, 0)} px in ${n(lp.ms, 0)} ms → medium`);
  if (lp) lines.push(`  shake ×${n(lp.sh)} · sent ${n(lp.sent)} ${lp.dir} · harp took ${n(took)}`);
  if (m.y !== null) lines.push(`breath: mouse ${n(m.blow)} breaths · shake ${n(m.shake)}`);
  else lines.push(`breath: pump ${n(pump.smooth * 100, 0)} cm/s → ${S.lastBlow === null ? 'off (own cycle)' : `${n(S.lastBlow)} breaths`}`);
  lines.push(`  tilt x ${n(S.tiltX)} → own cycle ×${n(breathOf(S.tiltX))} · shake ${n(S.shake)}`);
  lines.push(`  past the reed ${n(reedBlow)} breaths · flow ${n(S.st.flow, 3)} L/s · level ${n(level, 0)} dB`);
  lines.push(latencyLine());
  font(24);
  const lh = px(32), w = Math.max(...lines.map((l) => S.ctx.measureText(l).width)) + px(24);
  S.ctx.fillStyle = `rgba(${S.GROUND},0.85)`;
  const top = S.H - lh * lines.length - px(24);   // at the bottom: the vowel marks (and "u", to turn it off) stay free
  S.ctx.fillRect(px(8), top, w, lh * lines.length + px(16));
  lines.forEach((l, i) => text(l, px(20), top + lh * (i + 1), ink(230)));
}
