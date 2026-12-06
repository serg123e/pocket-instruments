// The screen of one instrument: what every part of the player shares (moved out of Rezina's app.js, 2026-12-06).
//
// One page shows one instrument, so this is module state, `S`: the canvas and its size, the theme, what the audio
// thread last said (`S.st`), the fingers, the live gesture and the sensors. The parts (mouth.js, pan.js, field.js…)
// and the page that hosts them (Rezina's looper, solo.js for a sound alone in a page) read and write the same `S`.
// Pixel constants are Android's on a 1080 px wide screen, scaled by px().
import { MODES, Kind } from '../synth.js';

export const S = {
  canvas: null, ctx: null,
  /** CSS px of the canvas, device px per CSS px, and CSS px per 1080-wide px. */
  W: 0, H: 0, dpr: 1, scale: 1,
  /** Alone in a page (solo.js): no looper panel, the page's own theme and words. */
  SOLO: false,
  /** Where the looper's panel ends (0 alone in a page), and where its readout ends (`below()`, the host's). */
  panelBottom: 0,
  below: () => 0,
  /** What the audio thread last told us; the defaults are its own until it starts (worklet.js DEFAULT_MODES: 9 = the jaw harp). */
  st: {
    selected: 0, loopLen: 0, pos: 0, recCount: 0, metronome: true, bpm: 100, loopBeats: 0,
    barBlocks: 0, clickBlocks: 0, countingIn: -1,
    tracks: [9, 1, 2, 2].map((mode) => ({ mode, muted: false, hasContent: false, recording: false, level: 0 })),
  },
  /** Fingers on the instrument, in touch order: pointer id → point. */
  fingers: new Map(),
  /** The live gesture sent to the audio thread. */
  tension: 0, bend: 0, gate: false, aimNow: 0,
  /** The sensors (motion.js). */
  tiltX: 0, tiltY: 0, shake: 0, sway: 0, spin: 0, acc: 0, thrust: 0, up: 0,
  /** The pump's last word, in normal breaths (null: it is silent), for the debug readout. */
  lastBlow: null,
  /** Something changed: draw the next frame. */
  dirty: true,
  /** The light theme (a page's, alone in it), the canvas's ground and the mouth's colour. */
  LIGHT: false, GROUND: [16, 16, 22], FLESH: [255, 190, 90],
  /** The latency line (the looper) or the debug readout (alone in a page). */
  DEBUG: false,
  /** The AudioContext, the node the page talks to (the worklet, or the script engine's stand-in), which of the two. */
  audio: null, node: null, scriptEngine: false,
  /** Where the mouth was last drawn (drawTube's return): the mouse zones outside it are measured from its walls. */
  mouthBox: null,
  toastText: null, toastUntil: 0,
};

export const send = (m) => S.node && S.node.port.postMessage(m);

export const px = (v) => v * S.scale;
export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, Menlo, "Roboto Mono", monospace';

/** The sound of the selected track, and what kind of field it plays on. */
export const modeNow = () => MODES[S.st.tracks[S.st.selected].mode];
/** The selected track plays the harmonium: every finger is its own key. */
export const reedMode = () => modeNow().kind === Kind.REED;
/** The selected track plays the jaw harp or one of its kin: touches pluck, the finger is the tongue, the grid is a mouth. */
export const harpMode = () => !!modeNow().harp;
/** The handpan (jawharp.js, fx 'pan'): a harp mode drawn as the instrument, where a touch strikes the note field under it. */
export const panMode = () => modeNow().reed === 'pan';
export const saberMode = () => modeNow().reed === 'saber';
export const whipMode = () => modeNow().reed === 'whip';
/** The harp (strings.js): strings across the screen, plucked by a touch or by a finger drawn across them. */
export const stringsMode = () => modeNow().reed === 'strings';
/** The didgeridoo (didj.js): a held finger blows, its place is the tongue; the mouth is drawn as the jaw harp's. */
export const didjMode = () => modeNow().reed === 'didj';
/** The cat's purr: its lips go the other way with the phone's lie (jawharp.js lipsOf). */
export const purrMode = () => modeNow().reed === 'purr';
/** What a harp-like sound draws in the field: its own picture (the pan, the saber, the whip) or the mouth. */
export const fieldOf = (mode) => (['pan', 'saber', 'whip', 'strings'].includes(mode.reed) ? mode.reed : 'mouth');
/** Where the tongue's y runs on screen: under the readout (high) to the bottom edge (low). */
export const harpField = () => ({ top: S.SOLO ? px(40) : S.below() + px(40), bottom: S.H - px(60) });

/**
 * Alone in a page, the canvas follows the page's theme: `data-theme="light"` or `"dark"` on the canvas, and the
 * page may change it at any time (its visitor's system went dark). Light: the mouth is drawn in dark ink and
 * brass; either way the ground is the colour of the box the canvas sits in. Rezina itself is always dark.
 */
export function applyTheme() {
  const canvas = S.canvas;
  S.LIGHT = S.SOLO && canvas.dataset.theme === 'light';
  S.FLESH = S.LIGHT ? [176, 122, 42] : [255, 190, 90];
  const box = S.SOLO && canvas.parentElement ? getComputedStyle(canvas.parentElement).backgroundColor.match(/[\d.]+/g) : null;
  S.GROUND = box && box.length >= 3 && (box.length < 4 || Number(box[3]) > 0) ? box.slice(0, 3).map(Number) : S.LIGHT ? [255, 250, 241] : [16, 16, 22];
}
/** The line colour: white on the dark screen, ink on the light one. */
export const ink = (a) => (S.LIGHT ? `rgba(31,27,22,${Math.min(1, a / 255 * 1.25)})` : `rgba(255,255,255,${a / 255})`);
/** The breath arrows and the vowel marks. */
export const sky = (a) => (S.LIGHT ? `rgba(30,100,180,${Math.min(1, a / 255 * 1.15)})` : `rgba(120,190,255,${a / 255})`);
export const rgb = (r, g, b, a = 255) => `rgba(${r},${g},${b},${a / 255})`;

export const midi = (freq) => 69 + 12 * Math.log2(freq / 440);
export function noteName(freq) {
  const m = midi(freq);
  const n = Math.round(m);
  const cents = Math.trunc((m - n) * 100);
  return `${NOTES[((n % 12) + 12) % 12]}${Math.trunc(n / 12) - 1} ${cents >= 0 ? '+' : ''}${cents}¢`;
}

export function font(size, family = SANS) {
  S.ctx.font = `${px(size)}px ${family}`;
}

export function text(s, x, y, color, align = 'left') {
  const ctx = S.ctx;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

/** A rounded-rectangle path; `ctx.roundRect` itself is Safari 16+ and black-screened iOS 15. */
export function roundPath(x, y, w, h, r) {
  const ctx = S.ctx;
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function roundRect(r, color, radius = px(16)) {
  S.ctx.fillStyle = color;
  roundPath(r.x, r.y, r.w, r.h, radius);
  S.ctx.fill();
}

export function circle(x, y, r, color) {
  const ctx = S.ctx;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

export function ring(x, y, r, width, color) {
  const ctx = S.ctx;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(r, 0), 0, 2 * Math.PI);
  ctx.stroke();
}

/** A line of text at the bottom for 2 s (the debug switch, the sensors refused, a saved loop…). */
export function toast(text) {
  S.toastText = text;
  S.toastUntil = performance.now() + 2000;
  S.dirty = true;
}

export function drawToast() {
  if (!S.toastText || performance.now() > S.toastUntil) {
    S.toastText = null;
    return;
  }
  const W = S.W, H = S.H;
  font(38);
  const w = S.ctx.measureText(S.toastText).width;
  const h = px(38) * 1.2;
  const r = { x: (W - w) / 2 - px(36), y: H * 0.84, w: w + px(72), h: h + px(36) };
  roundRect(r, rgb(60, 60, 72, 240), r.h / 2);
  text(S.toastText, W / 2, r.y + px(18) + px(38) * 0.95, 'white', 'center');
}

let stateSig = '';
/** The audio thread's `state` message: kept in S.st, and a redraw when what the screen shows of it changed. */
export function acceptState(m) {
  S.st = m;
  const sig = [m.selected, m.loopLen, m.bpm, m.metronome, m.countingIn,
    ...m.tracks.map((t) => `${t.mode}${t.muted}${t.hasContent}${t.recording}`)].join('|');
  if (sig !== stateSig) S.dirty = true;
  stateSig = sig;
}

/** What the screen shows of the live gesture and the sensors: a redraw when any of it moves by more than 0.03. */
export const liveSignature = () => {
  const st = S.st, harp = harpMode();
  return [clamp(S.tiltX + S.aimNow, -1, 1), S.tiltY, S.shake, harp ? st.flow || 0 : 0,
    harp ? 3 * (st.tonguePos || 0) : 0, harp ? 3 * (st.tongueH || 0) : 0, harp ? 2 * (st.tip || 0) : 0];
};
