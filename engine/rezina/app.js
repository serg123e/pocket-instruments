// The whole screen, the sensors and the start: port of Android BandView.kt and MainActivity.kt.
//
// Panel: tap a track — select it (tap the selected one — mute/unmute), hold — erase it; «Rec» records the
// selected track; «Sound» switches its instrument (a right click — back); «−» «+» — tempo, a recorded loop
// is stretched to it; «♩» — metronome;
// «Save» keeps the loop in the browser, «Open» lists saved ones (tap — load, hold — delete).
// Keys (a computer): Enter or R — Rec, Space — mute all / unmute all, 1…4 — a track as a tap on it (hold —
// erase), + − — tempo, G — grid, S — save, O — open, M — metronome.
//
// Band: 1 finger — from the peg at the bottom to the finger; 2+ fingers — the two farthest apart are the
// ends, the rest bend it. Length → pitch, crookedness → timbre. In drum mode every new finger is a hit.
//
// The looper lives in the audio thread (worklet.js). This file only sends it messages and draws the
// `state` it posts back. Pixel constants are Android's on a 1080 px wide screen, scaled by px().
import { MODES, Frame, BLOCK, nextMode, KICK_UP_TO, SNARE_UP_TO } from './synth.js';
import { diameters, velumOf, lipsOf, breathOf, throatOf, pluckOf, tipOf, TRACT_N, BreathPump } from './jawharp.js';
import * as Sessions from './sessions.js';

const HOLD_MS = 600;
const ITEM_H = 140;
/** Band length at zero stretch and per full stretch, in screen diagonals. */
const REST = 0.05;
const SPAN = 0.8;
const LABEL_X = 20;
/** Drum sound by stretch: up to this tension → this name. */
const DRUM_ZONES = [[KICK_UP_TO, 'kick'], [SNARE_UP_TO, 'tom / snare'], [1.01, 'hat']];
const TEMPO_STEP = 5;
const MIN_BPM = 40;
const MAX_BPM = 200;
const BURST_S = 0.3;
const GHOST_ALPHA = 0.6;
const BG = 'rgb(16,16,22)';
/** Track colours: ghost bands and the panel cells share them. */
const TRACK_COLORS = [[70, 210, 120], [255, 150, 50], [80, 150, 255], [200, 100, 255]];
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, Menlo, "Roboto Mono", monospace';
/** The browser's own audio latency and CPU under the readout: on with ?debug=1, a hold on ♩ switches it. */
let DEBUG = new URLSearchParams(location.search).get('debug') === '1';

const canvas = document.getElementById('band');
const ctx = canvas.getContext('2d');
/**
 * One sound alone, inside another page: `<canvas id="band" data-solo="harp">` in a box of the page's own size.
 * `harp` is the jaw harp (arpadeboca.es); any other value is a sound's link name as in `?sound=` (`harp-pan`,
 * `harp-saber`: pocket-instruments). No panel, no loop, no keys, no saved sessions; the page draws its own
 * words over the canvas. The jaw harp is picked with `window.rezinaHarp({ f0, blown, brake, reed })` (a note in
 * Hz, the blown kind, `brake: false` if breathing in is not to damp it, a name from REEDS in jawharp-data.js or
 * none). Words the canvas itself writes come in `window.REZINA_TEXT`.
 * Events for the page, on the canvas: `rezina-start` (the sound is on; `detail`: `{ audio, output }`, the
 * AudioContext and the node that feeds its destination, e.g. for recording), `rezina-fail` (it could not start).
 */
const SOLO_SOUND = canvas.dataset.solo || '';
const SOLO = SOLO_SOUND !== '';
const JAW_HARP_ID = MODES.find((m) => m.name === 'JAW_HARP').id;
/** The sound played alone: 'harp' or an unknown name is the jaw harp. */
const soloMode = !SOLO ? -1 : SOLO_SOUND === 'harp' ? JAW_HARP_ID
  : MODES.find((m) => m.name.toLowerCase().replace(/_/g, '-') === SOLO_SOUND)?.id ?? JAW_HARP_ID;
/** What the alone sound draws: its own picture (the pan, the saber) or the mouth, as fieldOf() below. */
const SOLO_FIELD = !SOLO ? null : ['pan', 'saber'].includes(MODES[soloMode].reed) ? MODES[soloMode].reed : 'mouth';
const TEXT = { upright: 'Turn the phone upright', ...(window.REZINA_TEXT || {}) };
/**
 * Alone in a page, the canvas follows the page's theme: `data-theme="light"` or `"dark"` on the canvas, and the
 * page may change it at any time (its visitor's system went dark). Light: the mouth is drawn in dark ink and
 * brass; either way the ground is the colour of the box the canvas sits in. Rezina itself is always dark.
 */
let LIGHT = false;
/** The line colour: white on the dark screen, ink on the light one. */
const ink = (a) => (LIGHT ? `rgba(31,27,22,${Math.min(1, a / 255 * 1.25)})` : `rgba(255,255,255,${a / 255})`);
/** The breath arrows and the vowel marks. */
const sky = (a) => (LIGHT ? `rgba(30,100,180,${Math.min(1, a / 255 * 1.15)})` : `rgba(120,190,255,${a / 255})`);
/** The canvas's ground, and the same as a veil over it (the start, the "turn upright" notice). */
let GROUND = [16, 16, 22];
/** The mouth's own colour: tongue, lips, soft palate, air. */
let FLESH = [255, 190, 90];
function applyTheme() {
  LIGHT = SOLO && canvas.dataset.theme === 'light';
  FLESH = LIGHT ? [176, 122, 42] : [255, 190, 90];
  const box = SOLO && canvas.parentElement ? getComputedStyle(canvas.parentElement).backgroundColor.match(/[\d.]+/g) : null;
  GROUND = box && box.length >= 3 && (box.length < 4 || Number(box[3]) > 0) ? box.slice(0, 3).map(Number) : LIGHT ? [255, 250, 241] : [16, 16, 22];
}
applyTheme();
if (SOLO) new MutationObserver(() => { applyTheme(); dirty = true; }).observe(canvas, { attributes: true, attributeFilter: ['data-theme'] });
/** Height of the harp alone, in widths: the mouth's picture with its margins (MOUTH: 40 + 1194.5 of 1080). */
const SOLO_ASPECT = 1235 / 1080;
let soloHarp = null;
if (SOLO) {
  window.rezinaHarp = (harp) => {
    soloHarp = harp;
    send({ t: 'harp', ...harp });
  };
}

// ---- engine proxy ----

let audio = null;
let node = null;
/** What the audio thread last told us; the defaults are its own until it starts (worklet.js DEFAULT_MODES: 9 = the jaw harp). */
let st = {
  selected: 0, loopLen: 0, pos: 0, recCount: 0, metronome: true, bpm: 100, loopBeats: 0,
  barBlocks: 0, clickBlocks: 0, countingIn: -1,
  tracks: [9, 1, 2, 2].map((mode) => ({ mode, muted: false, hasContent: false, recording: false, level: 0 })),
};
/** Each track's loop as the audio thread last sent it (null when empty): ghosts and saving. */
const trackFrames = [null, null, null, null];
/** The same loops as recorded, before the grid: what Save writes, so the grid stays switchable after a reload. */
const trackRaw = [null, null, null, null];
let blocksPerSecond = 48000 / BLOCK;
let stateSig = '';

const send = (m) => node && node.port.postMessage(m);

/**
 * ?sound=harp-pan: the first track starts on that sound (Mode name, lower case, '_' → '-'), so a link
 * can be sent with the instrument already picked. The Sound button writes the picked one into the address.
 */
const soundSlug = (id) => MODES[id].name.toLowerCase().replace(/_/g, '-');
const linkedSound = (() => {
  const v = new URLSearchParams(location.search).get('sound');
  const m = v && MODES.find((x) => soundSlug(x.id) === v);
  return m ? m.id : -1;
})();
if (linkedSound >= 0) st.tracks[0].mode = linkedSound;
if (SOLO) st.tracks[0].mode = soloMode;
function pickSound(i, mode) {
  send({ t: 'mode', i, mode });
  if (SOLO) return;
  const u = new URL(location.href);
  u.searchParams.set('sound', soundSlug(mode));
  history.replaceState(history.state, '', u);
}

function onEngine(e) {
  const m = e.data;
  if (m.t === 'frames') {
    trackFrames[m.i] = m.frames;
    trackRaw[m.i] = m.raw;
    dirty = true;
  } else if (m.t === 'state') {
    st = m;
    const sig = [m.selected, m.loopLen, m.bpm, m.metronome, m.countingIn,
      ...m.tracks.map((t) => `${t.mode}${t.muted}${t.hasContent}${t.recording}`)].join('|');
    if (sig !== stateSig) dirty = true;
    stateSig = sig;
  }
}

// live gesture
let tension = 0;
let bend = 0;
let gate = false;
let aimNow = 0;
let tiltX = 0;
let tiltY = 0;
let shake = 0;
let sway = 0;

// ---- layout ----

let W = 0;
let H = 0;
let scale = 1;
const px = (v) => v * scale;
const rect = () => ({ x: 0, y: 0, w: 0, h: 0 });
const cells = [rect(), rect(), rect(), rect()];
const recButton = rect(), modeButton = rect(), saveButton = rect(), openButton = rect(), gridButton = rect();
const slowerButton = rect(), tempoButton = rect(), fasterButton = rect(), progress = rect();
let panelBottom = 0;
const listTop = () => panelBottom + px(110);
const contains = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const setRect = (r, x, y, x2, y2) => Object.assign(r, { x, y, w: x2 - x, h: y2 - y });

const safeProbe = document.getElementById('safe');

function layout() {
  // a phone-shaped column: the whole window on a phone, centred on a desktop (alone in a page: its box there)
  const box = SOLO ? canvas.parentElement.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
  H = Math.round(box.height);
  // alone in a page the canvas has the mouth picture's own shape, as large as the box allows, in its middle: a tall
  // box (a phone upright in full screen) leaves bands above and below, a wide one bands either side; the whole box
  // takes fingers all the same (surface)
  // (the pan and the saber alone take the phone-shaped column as the app does)
  const mouthAlone = SOLO_FIELD === 'mouth';
  if (mouthAlone) H = Math.min(H, Math.round(box.width * SOLO_ASPECT));
  W = Math.min(Math.round(box.width), Math.round(mouthAlone ? H / SOLO_ASPECT : H * 0.6));
  if (SOLO) canvas.style.marginTop = `${Math.max(0, Math.round((box.height - H) / 2))}px`;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scale = W / 1080;

  const pad = px(16);
  // below the status bar / notch when installed full screen, as on iOS
  const top = Math.max((safeProbe && parseFloat(getComputedStyle(safeProbe).paddingTop)) || 0, px(60));
  const cellH = H * 0.09;
  const cellW = (W - pad * (cells.length + 1)) / cells.length;
  cells.forEach((r, i) => {
    const x = pad + i * (cellW + pad);
    setRect(r, x, top, x + cellW, top + cellH);
  });
  setRect(progress, pad, top + cellH + px(14), W - pad, top + cellH + px(26));
  const by = progress.y + progress.h + px(14);
  const bh = H * 0.06;
  // REC | − | ♩ | + | Sound, widths in shares of the row
  const shares = [0.32, 0.1, 0.16, 0.1, 0.32];
  const buttons = [recButton, slowerButton, tempoButton, fasterButton, modeButton];
  const rowW = W - pad * (buttons.length + 1);
  let x = pad;
  buttons.forEach((r, i) => {
    setRect(r, x, by, x + rowW * shares[i], by + bh);
    x = r.x + r.w + pad;
  });
  const sy = recButton.y + recButton.h + pad;
  // Save | Open… | Grid
  const third = (W - 4 * pad) / 3;
  setRect(saveButton, pad, sy, pad + third, sy + H * 0.045);
  setRect(openButton, 2 * pad + third, sy, 2 * pad + 2 * third, sy + H * 0.045);
  setRect(gridButton, 3 * pad + 2 * third, sy, W - pad, sy + H * 0.045);
  panelBottom = SOLO ? 0 : saveButton.y + saveButton.h + px(16);
  dirty = true;
}

const peg = () => ({ x: W / 2, y: H * 0.94 });
const diagonal = () => Math.hypot(W, H);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// ---- touches ----

/** Fingers on the band, in touch order: pointer id → point. */
const fingers = new Map();
let band = [];
/** Pointers that landed on the panel: id → where and when, resolved on lift (tap vs hold). */
const panelTouches = new Map();
/** Saved sessions on show over the band, or null when the list is closed. */
let browser = null;
/** Tune of the last drum hit, for the readout. */
let lastHit = 0;

/**
 * Alone in a page the fingers are shown over the whole box, margins included (owner, 2026-11-26: a tap above the
 * picture must show where it landed, even though the tongue takes only the nearest edge): a layer of round marks
 * over the box, kept in step with the fingers on every frame drawn.
 */
let dotLayer = null;
function drawFingerDots() {
  const box = canvas.parentElement;
  if (!dotLayer) {
    dotLayer = document.createElement('div');
    dotLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1';
    box.appendChild(dotLayer);
  }
  const b = box.getBoundingClientRect(), c = canvas.getBoundingClientRect(), r = px(90), list = [...fingers.values()];
  while (dotLayer.children.length < list.length) {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;border-radius:50%;transform:translate(-50%,-50%)';
    dotLayer.appendChild(d);
  }
  [...dotLayer.children].forEach((d, i) => {
    const p = list[i];
    d.style.display = p ? '' : 'none';
    if (!p) return;
    d.style.left = `${p.x + c.left - b.left}px`; d.style.top = `${p.y + c.top - b.top}px`;
    d.style.width = d.style.height = `${2 * r}px`; d.style.background = ink(70);
  });
}

function pointer(e) {
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (SOLO) return { x, y };
  // the app's own page: a finger in the bands beside the column counts at its nearest edge (`out` says it was there)
  return { x: clamp(x, 0, W - 1), y: clamp(y, 0, H - 1), out: x < 0 || x >= W };
}

/**
 * Where fingers are taken. The canvas is a column in the middle (of the page's box alone in a page, of the window
 * in the app's own page), and in landscape or on a computer there are wide margins either side: they are played too
 * (owner, 2026-11-26 for the page, 2026-11-27 for the app), so the whole box or window listens; a finger there counts
 * at the canvas's nearest edge (the tongue all the way back or forward). Beside the panel nothing is pressed. Real
 * buttons over it (full screen) are left alone.
 */
const surface = SOLO ? canvas.parentElement : document.body;
const ownControl = (e) => e.target !== canvas && e.target.closest?.('button, a, select, input, label');
surface.addEventListener('pointerdown', (e) => {
  if (ownControl(e)) return;
  e.preventDefault();
  if (!audio) return void start();
  if (audio.state !== 'running') audio.resume(); // iOS: after a call or the lock screen
  const p = pointer(e);
  if (p.out && (browser || p.y < panelBottom)) return; // beside the panel or the open list: nothing there
  surface.setPointerCapture(e.pointerId);
  if (browser || (!SOLO && p.y < panelBottom)) {   // alone in a page there is no panel: above the canvas is still the harp
    panelTouches.set(e.pointerId, { ...p, t: e.timeStamp, back: e.button === 2 });
    return;
  }
  p.mouse = e.pointerType === 'mouse';
  p.type = e.pointerType;
  p.downAt = performance.now();
  p.w = e.width; p.h = e.height;
  if (panMode()) setTimeout(() => { if (fingers.get(e.pointerId) === p) sendLive(); }, PRESS_AFTER_MS + 5);   // starts damping if still down
  fingers.set(e.pointerId, p);
  updateBand();
  if (harpMode()) {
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
    const sh = pluckOf(shake), dir = hv.dir, vel = p.base ?? sh;
    const pan = panMode() ? panNote(p) : -1;
    if (pan >= 0) panLit[pan] = performance.now();
    // the pan's tune carries the spot on the dome too, inside the note's slot (PAN_SPOT_IN in jawharp.js)
    send({ t: 'hit', tune: pan >= 0 ? (pan + 0.02 + 0.96 * panSpot) / PAN_NOTES.length : tension, vel: pluckOf(shake), x: p.x / W, y: p.y / H, dir });
    if (p.base !== null) send({ t: 'pluckShape', dir, strength: vel, speed: baseSpeed(p.base) });   // the button's or the pen's strength
    showPluck(dir, vel);
    p.down = { t: e.timeStamp, x: p.x, y: p.y, told: false };
    lastPluck = { sh, slide: null, far: 0, ms: 0, dir, sent: vel, mouse: p.mouse };
    if (SOLO) holdForDebug(e.pointerId, p);
  } else if (MODES[st.tracks[st.selected].mode].drums) {
    // each finger hits by its own distance from the peg, as if it were alone:
    // the band's tension with several fingers is the distance between them
    aimNow = aim([peg(), p]);
    lastHit = tensionAt(p);
    sendLive();
    send({ t: 'hit', tune: lastHit, vel: 0.6 + 0.4 * shake, x: p.x / W, y: p.y / H });
  }
});

surface.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (!f) {
    if (e.pointerType === 'mouse') { const q = pointer(e); hover.push([e.timeStamp, q.x, q.y]); while (hover.length > 12) hover.shift(); }
    return;
  }
  Object.assign(f, pointer(e));
  f.w = e.width; f.h = e.height;
  // a finger sliding just after it landed tells the pluck's direction (see pointerdown)
  const d = f.down;
  // both mouse buttons (the second one comes as a move with buttons 3): the hardest strike, as a phone struck
  // hard, so the handpan's clap rings out (owner, 2026-11-28); within PAN_CLAP.late of the strike for the clap,
  // up to CHORD_MS for the loudness
  if (f.mouse && d && !f.chord && (e.buttons & 3) === 3 && e.timeStamp - d.t <= CHORD_MS && harpMode()) {
    f.chord = true;
    f.base = SUPER;
    const dir = lastPluck ? lastPluck.dir : 'in';
    send({ t: 'pluckShape', dir, strength: SUPER, speed: SUPER_SPEED, jolt: SUPER });
    showPluck(dir, SUPER);
    if (lastPluck) lastPluck.sent = SUPER;
  }
  if (debugHold && debugHold.id === e.pointerId && Math.hypot(f.x - debugHold.x, f.y - debugHold.y) > px(DEBUG_STILL_PX)) dropDebugHold();
  if (d && !d.told && harpMode()) {
    const far = Math.hypot(f.x - d.x, f.y - d.y), ms = e.timeStamp - d.t;
    if (ms > DIR_WINDOW_MS) d.told = true;
    else {
      if (lastPluck) Object.assign(lastPluck, { far, ms });
      if (far >= px(DIR_MIN_PX)) {
        d.told = true;
        const v = far / Math.max(1, ms), dir = slideDir(f.x - d.x, f.y - d.y);
        noteSlide(f.type, v);
        const strength = slideStrengthFor(f.type, v), heard = slideSpeedFor(f.type, v);
        const sh = pluckOf(shake);
        // a still phone gives 1: no say; a mouse's or pen's drag only adds to its button or pressure
        const s = f.base != null ? Math.max(strength, f.base) : sh > 1 ? Math.max(strength, sh) : strength;
        send({ t: 'pluckShape', dir, strength: s, speed: f.base != null ? Math.max(heard, baseSpeed(f.base)) : heard });
        showPluck(dir, s);
        if (lastPluck) Object.assign(lastPluck, { sh, slide: { v, strength }, dir, sent: s });
      }
    }
  }
  updateBand();
});
/** A pluck's direction: how far the finger or mouse must travel (px at 1080 wide) and in what time, ms. */
// a slow slide needs time to cover the distance: the window is long enough for one at a third of SLIDE_SLOW
// (owner, 2026-11-26: with 50 ms a slow slide hardly ever counted, it came out as a plain tap)
const DIR_MIN_PX = 12, DIR_WINDOW_MS = 120;
/**
 * A slide's speed (CSS px per ms) as the pluck's strength, `hit`'s vel (1 = as recorded): a quick slide is a strong
 * pluck with a wide swing, a slow one a weak pluck; a plain tap with hardly any slide stays at 1, a middling one
 * (owner, 2026-11-26). Slow is SLIDE_SLOW px/ms and below, quick SLIDE_FAST and above.
 */
const SLIDE_SLOW = 0.4, SLIDE_FAST = 1.6, WEAK = 0.5, STRONG = 1.6;   // WEAK 0.75 until 2026-11-28: the harp hardly told weak from strong
/**
 * A mouse button's or a pen's strength (WEAK … 1 … STRONG) as the slide speed the handpan takes its loudness from,
 * px/ms: a pan tap with no slide is −30 dB and a phone's jolt lifts it, but a computer does not jolt (owner,
 * 2026-11-28: the pan played by mouse was very quiet). Weak ≈ −24 dB, middling ≈ −15, strong ≈ −5 (jawharp.js PAN_SLIDE).
 */
/** Both mouse buttons at once: a strength of 2 (the most a phone's jolt gives) and the pan's fastest slide. */
const SUPER = 2, SUPER_SPEED = 2.5, CHORD_MS = 120;
const baseSpeed = (b) => (b <= 1 ? 0.16 + (0.45 - 0.16) * (b - WEAK) / (1 - WEAK) : 0.45 + (1.5 - 0.45) * (b - 1) / (STRONG - 1));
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
function noteSlide(type, v) {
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
const slideStrengthFor = (type, v) => {
  const { w, n } = calOf(type, v), fixed = (slideStrength(v) - WEAK) / (STRONG - WEAK);
  return WEAK + (STRONG - WEAK) * ((1 - w) * fixed + w * n);
};
/** The speed the handpan hears: its own log scale (jawharp.js PAN_SLIDE 0.08 … 2.5 px/ms), the player's range mixed in. */
const PAN_SLOW = 0.08, PAN_FAST = 2.5;
const slideSpeedFor = (type, v) => {
  const { w, n } = calOf(type, v), fixed = clamp(Math.log(Math.max(v, 1e-3) / PAN_SLOW) / Math.log(PAN_FAST / PAN_SLOW), 0, 1);
  return PAN_SLOW * (PAN_FAST / PAN_SLOW) ** ((1 - w) * fixed + w * n);
};
const slideStrength = (v) => WEAK + (STRONG - WEAK) * Math.min(1, Math.max(0, (v - SLIDE_SLOW) / (SLIDE_FAST - SLIDE_SLOW)));
/** A slide (screen px, y down) as a pluck's direction: the larger of the two moves decides; up or right is away. */
const slideDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'out' : 'in') : (dy < 0 ? 'out' : 'in'));
/** The mouse's last positions over the canvas, before a click: [time, x, y]. */
const hover = [];
function hoverDir(now, x, y) { return hoverShape(now, x, y).dir; }
/** The mouse's way just before a click: its direction and, by its speed, the pluck's strength (null: a still mouse). */
function hoverShape(now, x, y) {
  const back = hover.filter(([t]) => now - t <= 60);
  if (!back.length) return { dir: 'in', strength: null };
  const dx = x - back[0][1], dy = y - back[0][2];
  if (Math.hypot(dx, dy) < px(DIR_MIN_PX) / 2) return { dir: 'in', strength: null };
  const v = Math.hypot(dx, dy) / Math.max(1, now - back[0][0]);
  return { dir: slideDir(dx, dy), strength: slideStrength(v), v };
}

/**
 * The debug readout alone in a page (owner, 2026-11-26): a finger (or the mouse button) held still on the vowel
 * mark "u" for DEBUG_HOLD_MS turns it on or off. It shows how the last pluck was read (the slide's speed, the
 * phone's shake, what was sent and what the harp took) and where the breath comes from (drawDebug).
 */
const DEBUG_HOLD_MS = 10000, DEBUG_STILL_PX = 30;
let debugHold = null, lastPluck = null;
function holdForDebug(id, p) {
  const u = vowelMark(HARP_VOWELS.find(([v]) => v === 'u'));
  if (Math.hypot(p.x - u.x, p.y - u.y) > px(60)) return;
  dropDebugHold();
  debugHold = { id, x: p.x, y: p.y, timer: setTimeout(() => { debugHold = null; DEBUG = !DEBUG; toast(DEBUG ? 'debug on' : 'debug off'); }, DEBUG_HOLD_MS) };
}
function dropDebugHold() {
  if (debugHold) clearTimeout(debugHold.timer);
  debugHold = null;
}

/**
 * The pluck on the picture (owner, 2026-11-26): for a moment the reed is drawn pulled the way the finger went and as
 * far as the pluck is strong (towards the player it goes 0.7 as far: the ring comes up against the face), then it
 * is let go and swings. The pull is shown from the touch on and corrected when the slide tells more.
 */
let shownPluck = null;
function showPluck(dir, strength) {
  const t = shownPluck && performance.now() - shownPluck.at < PULL_SHOW_MS ? shownPluck.at : performance.now();
  shownPluck = { at: t, dir, amount: Math.min(1, Math.max(0.15, (strength - WEAK + 0.15) / (STRONG - WEAK + 0.15))) };
  dirty = true;
}
/** How long the pulled reed is shown, and how long it takes to settle into its swing after it is let go, ms. */
const PULL_SHOW_MS = 70, PULL_LET_MS = 160;

function lift(e, cancelled) {
  const t = panelTouches.get(e.pointerId);
  if (t) {
    panelTouches.delete(e.pointerId);
    if (!cancelled) {
      const hold = e.timeStamp - t.t > HOLD_MS;
      if (browser) browserTap(t.x, t.y, hold);
      else panelTap(t.x, t.y, hold, t.back);
    }
  }
  if (debugHold && debugHold.id === e.pointerId) dropDebugHold();
  if (fingers.delete(e.pointerId)) updateBand();
  dirty = true;
}
surface.addEventListener('pointerup', (e) => lift(e, false));
surface.addEventListener('pointercancel', (e) => lift(e, true));
surface.addEventListener('contextmenu', (e) => { if (!ownControl(e)) e.preventDefault(); });
surface.addEventListener('mousedown', (e) => { if (e.button === 1 && !ownControl(e)) e.preventDefault(); }); // no autoscroll: the middle button plucks softly

/** A tap on track `i`'s cell, or its number key: select; the selected one — mute/unmute; a hold — erase. */
function trackTap(i, hold) {
  if (hold) send({ t: 'clear', i });
  else if (i === st.selected) send({ t: 'mute', i });
  else send({ t: 'select', i });
}

/** `back`: the right mouse button (the sound list goes backwards). */
function panelTap(x, y, hold, back = false) {
  const cell = cells.findIndex((r) => contains(r, x, y));
  if (cell >= 0) trackTap(cell, hold);
  else if (contains(recButton, x, y)) send({ t: 'rec' });
  else if (contains(slowerButton, x, y)) changeTempo(-TEMPO_STEP);
  else if (contains(fasterButton, x, y)) changeTempo(TEMPO_STEP);
  else if (contains(tempoButton, x, y)) {
    if (hold) { DEBUG = !DEBUG; dirty = true; } else send({ t: 'metronome', on: !st.metronome });
  }
  else if (contains(modeButton, x, y)) pickSound(st.selected, nextMode(st.tracks[st.selected].mode, back ? -1 : 1));
  else if (contains(saveButton, x, y)) save();
  else if (contains(openButton, x, y)) openBrowser();
  else if (contains(gridButton, x, y)) setGrid(!grid);
}

// ---- keys (a computer's keyboard): by place on the keyboard, so any layout works ----

/** Number keys held down: code → when pressed; resolved on release, as a tap on the track (tap vs hold). */
const keysDown = new Map();
const TRACK_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

/** Space: if anything sounds, mute every track; if all are muted, unmute them. */
function muteAll() {
  const on = st.tracks.some((t) => !t.muted);
  st.tracks.forEach((t, i) => { if (t.muted !== on) send({ t: 'mute', i }); });
}

window.addEventListener('keydown', (e) => {
  if (SOLO || e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own: Ctrl+R, Ctrl+S; alone in a page: the page's
  const c = e.code, track = TRACK_KEYS.indexOf(c);
  const known = track >= 0 || ['Enter', 'NumpadEnter', 'Space', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'KeyG', 'KeyR', 'KeyS', 'KeyO', 'KeyM', 'Escape'].includes(c);
  if (!known) return;
  e.preventDefault();
  if (!audio) return void (e.repeat || start());
  if (audio.state !== 'running') audio.resume();
  dirty = true;
  if (browser) { if (!e.repeat && (c === 'Escape' || c === 'KeyO')) browser = null; return; }
  if (c === 'Equal' || c === 'NumpadAdd') return changeTempo(TEMPO_STEP); // these two repeat while held
  if (c === 'Minus' || c === 'NumpadSubtract') return changeTempo(-TEMPO_STEP);
  if (e.repeat) return;
  if (track >= 0) keysDown.set(c, e.timeStamp);
  else if (c === 'Enter' || c === 'NumpadEnter' || c === 'KeyR') send({ t: 'rec' });
  else if (c === 'Space') muteAll();
  else if (c === 'KeyG') setGrid(!grid);
  else if (c === 'KeyS') save();
  else if (c === 'KeyO') openBrowser();
  else if (c === 'KeyM') send({ t: 'metronome', on: !st.metronome });
});
window.addEventListener('keyup', (e) => {
  const t = keysDown.get(e.code);
  if (t === undefined) return;
  keysDown.delete(e.code);
  trackTap(TRACK_KEYS.indexOf(e.code), e.timeStamp - t > HOLD_MS);
  dirty = true;
});
window.addEventListener('blur', () => keysDown.clear());

// ---- grid and latency: how takes are tidied (worklet.js applies both) ----

/**
 * Grid: drum hits and note starts pulled 70 % toward the loop's sixteenths (quantize.js). Only what is
 * played changes; takes are kept and saved as recorded. Remembered on this device.
 */
let grid = readGrid();
function readGrid() {
  try { return localStorage.getItem('rezina.grid') !== 'off'; } catch { return true; }
}
function setGrid(on) {
  grid = on;
  try { localStorage.setItem('rezina.grid', on ? 'on' : 'off'); } catch { /* private mode: not remembered */ }
  send({ t: 'grid', on });
  toast(on ? 'Grid on: hits and note starts pulled to 1/16' : 'Grid off: played as recorded');
}

/** Touch to the page's event, a frame or so on phones (an estimate: browsers do not report it). */
const TOUCH_S = 0.015;
/** Output latency where the browser does not report it (iOS 15 Safari): what a newer iPhone reports. */
const OUTPUT_GUESS_S = 0.01;
let sentLatency = -1;

/**
 * Everything the player is late by: they hear the loop `out` late and play along with that, and their
 * touch reaches us `TOUCH_S` later. Takes are shifted back by it. Re-sent when the browser's figure moves.
 */
function sendLatency() {
  if (!audio || !node) return;
  const out = (audio.baseLatency || 0) + (typeof audio.outputLatency === 'number' ? audio.outputLatency : OUTPUT_GUESS_S);
  const own = (BLOCK + (scriptEngine ? SCRIPT_BUFFER : 0)) / audio.sampleRate;
  const seconds = out + own + TOUCH_S;
  if (Math.abs(seconds - sentLatency) < 0.002) return;
  sentLatency = seconds;
  send({ t: 'latency', seconds });
}

/** Before the first loop: the tempo to count in and record at. With a loop: the loop is stretched to it. */
function changeTempo(delta) {
  const bpm = clamp(st.bpm + delta, MIN_BPM, MAX_BPM);
  if (bpm !== st.bpm && st.barBlocks === 0) send({ t: 'bpm', bpm });
}

/** The loop as it is now, or null with a toast saying why not. */
function currentSession() {
  if (st.loopLen === 0) return toast('Nothing to save'), null;
  if (st.countingIn >= 0 || st.tracks.some((t) => t.recording)) return toast('Finish recording first'), null;
  return {
    sampleRate: audio.sampleRate, loopLen: st.loopLen, loopBeats: st.loopBeats, bpm: st.bpm,
    tracks: st.tracks.map((t, i) => ({ mode: t.mode, muted: t.muted, frames: t.hasContent ? trackRaw[i] : null })),
  };
}

/**
 * The current loop as a .rez file in the phone's downloads (to send to someone, or to another device):
 * the same bytes Import reads. It holds the gestures, tilts and shaking, not the sound.
 */
async function exportFile() {
  const session = currentSession();
  if (!session) return;
  try {
    const d = new Date(), two = (v) => String(v).padStart(2, '0');
    const name = `rezina-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.rez`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await Sessions.encode(session)], { type: 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`File: ${name}`);
  } catch {
    toast('Could not make the file');
  }
}

async function save() {
  const session = currentSession();
  if (!session) return;
  try {
    navigator.storage?.persist?.(); // ask the browser not to clear saved loops when space runs low
    toast(`Saved: ${await Sessions.save(session)}`);
  } catch {
    toast('Could not save');
  }
}

/** Opens the saved-sessions list over the band. */
async function openBrowser() {
  fingers.clear();
  updateBand();
  try {
    browser = await Sessions.list();
  } catch {
    toast('Could not open');
  }
  dirty = true;
}

/** Row 0 of the list is "Import .rez file…" (left half) and "Loop → file" (right half); the saved loops follow. */
function browserTap(x, y, hold) {
  const entries = browser;
  const i = Math.floor((y - listTop()) / px(ITEM_H)) - 1;
  dirty = true;
  if (y < listTop() || i >= entries.length) {
    browser = null; // tap outside the list closes it
    return;
  }
  if (i < 0 && x > W / 2) {
    browser = null;
    exportFile();
    return;
  }
  if (i < 0) {
    importAsked = true; // the file picker opens from the click that follows (a user gesture on iOS too)
    return;
  }
  const entry = entries[i];
  if (hold) {
    browser = entries.filter((e) => e !== entry);
    Sessions.remove(entry.name).catch(() => toast('Could not delete'));
    return;
  }
  browser = null;
  loadSession(entry.session);
  toast(`Opened: ${entry.title}`);
}

// ---- import a .rez file (from another device, or one made elsewhere) ----

const fileInput = document.createElement('input');
fileInput.type = 'file'; // no `accept`: iOS greys out a .rez, an extension it does not know
let importAsked = false;
canvas.addEventListener('click', () => {
  if (!importAsked) return;
  importAsked = false;
  fileInput.value = '';
  fileInput.click();
});
fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  let session;
  try {
    session = await Sessions.decode(await file.arrayBuffer());
  } catch {
    return toast('Not a Rezina loop');
  }
  const label = file.name.replace(/\.rez$/i, '');
  try {
    await Sessions.save(session, label);
  } catch {
    toast('Could not save');
  }
  browser = null;
  loadSession(session);
  toast(`Opened: ${label}`);
});

/**
 * ?session=demo: opens web/sessions/demo.rez on the first tap (the sound lab's "Всё вместе" phrase,
 * made by tools/make-demo-session.mjs), so a link can show the looper playing. Not saved to the list.
 * The metronome goes off with it.
 */
async function openLinkedSession() {
  const name = new URLSearchParams(location.search).get('session');
  if (!name || !/^[a-z0-9-]+$/.test(name)) return;
  try {
    const r = await fetch(`sessions/${name}.rez`);
    if (!r.ok) throw new Error(r.status);
    loadSession(await Sessions.decode(await r.arrayBuffer()));
    send({ t: 'metronome', on: false }); // a linked loop is for listening: no click over it (♩ turns it on)
    toast(`Opened: ${name}`);
  } catch {
    toast(`Could not open ${name}`);
  }
}

/** Replaces the looper with `s`, its frames converted to this context's rate (a file from a 44.1 kHz phone). */
const loadSession = (s) => send({ t: 'load', session: Sessions.atRate(s, audio.sampleRate) });

let toastText = null;
let toastUntil = 0;
function toast(text) {
  toastText = text;
  toastUntil = performance.now() + 2000;
  dirty = true;
}

function sendLive() {
  const shape = new Float32Array(1 + 2 * Frame.MAX_PTS);
  const pts = (harpMode() ? [...fingers.values()].slice(-1) : band).slice(0, Frame.MAX_PTS);
  shape[0] = pts.length;
  pts.forEach((p, i) => {
    shape[1 + 2 * i] = p.x / W;
    shape[2 + 2 * i] = p.y / H;
  });
  send({ t: 'live', tension, bend, gate, aim: aimNow, shape, press: pressOf() });
}

/**
 * The handpan damped by a finger kept down (owner, 2026-11-28): a finger still down PRESS_AFTER_MS after it struck
 * lies on the pan, and the larger its touch the quicker the notes die (PointerEvent width × height, the touch's
 * size: PRESS_SMALL … PRESS_LARGE px across → 0.15 … 1). Where the device does not tell the size (a mouse, most
 * pens, iOS: 1 × 1 or 0) it damps at 0.5. A strike that bounces off at once does not damp its own note.
 */
const PRESS_AFTER_MS = 150, PRESS_SMALL = 8, PRESS_LARGE = 45;
function pressOf() {
  if (!panMode()) return 0;
  let most = 0;
  for (const f of fingers.values()) {
    if (!f.downAt || performance.now() - f.downAt < PRESS_AFTER_MS) continue;
    const d = Math.sqrt((f.w || 0) * (f.h || 0));
    most = Math.max(most, d <= 2 ? 0.5 : clamp((d - PRESS_SMALL) / (PRESS_LARGE - PRESS_SMALL), 0.15, 1));
  }
  return most;
}

/** Rebuilds the band from the fingers and pushes tension/bend to the engine. */
function updateBand() {
  dirty = true;
  if (harpMode()) {
    // jaw harp: no band; the newest finger is the tongue (x: back … forward, y: low … high)
    band = [];
    const p = [...fingers.values()].pop();
    // a mouse outside the mouth leads the tip or the breath (mouseExtras); the tongue stays where it was
    const outside = p && p.mouse && mouthBox && (p.x < mouthBox.xL || p.x > mouthBox.xR + mouthBox.q(40));
    if (p && !outside) {
      const f = harpField();
      tension = clamp(p.x / W, 0, 1);
      bend = clamp(1 - (p.y - f.top) / (f.bottom - f.top), 0, 1);
    }
    aimNow = 0;
    gate = !!p;
    return sendLive();
  }
  band = shapeOf([...fingers.values()]);
  if (band.length < 2) {
    gate = false;
    return sendLive();
  }
  let pathLen = 0;
  for (let i = 1; i < band.length; i++) pathLen += dist(band[i - 1], band[i]);
  const endDist = dist(band[0], band[band.length - 1]);
  tension = clamp((pathLen - diagonal() * REST) / (diagonal() * SPAN), 0, 1);
  bend = pathLen > 1 ? clamp((pathLen - endDist) / pathLen * 4, 0, 1) : 0;
  aimNow = aim(band);
  gate = true;
  sendLive();
}

/** The selected track plays the jaw harp: touches pluck, the finger is the tongue, the grid is a mouth. */
const harpMode = () => !!MODES[st.tracks[st.selected].mode].harp;
/** The handpan (jawharp.js, fx 'pan'): a harp mode drawn as the instrument, where a touch strikes the note field under it. */
const panMode = () => MODES[st.tracks[st.selected].mode].reed === 'pan';
const saberMode = () => MODES[st.tracks[st.selected].mode].reed === 'saber';
/** The cat's purr: its lips go the other way with the phone's lie (jawharp.js lipsOf). */
const purrMode = () => MODES[st.tracks[st.selected].mode].reed === 'purr';
/** What a harp-like sound draws in the field: its own picture (the pan, the saber) or the mouth. */
const fieldOf = (mode) => (mode.reed === 'pan' || mode.reed === 'saber' ? mode.reed : 'mouth');
/** Its notes, lowest first, as jawharp.js PAN_HZ has them: the ding in the middle, the rest round it from the bottom, right and left by turns. */
const PAN_NOTES = ['D3', 'A3', 'B♭3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4'];
/** When each note was last struck (performance.now()), for its glow. */
const panLit = PAN_NOTES.map(() => -1e9);
/** The pan on the screen: the shell's circle and the note fields, { x, y, r } each, the ding first. */
function panFields() {
  const top = panelBottom, cx = W / 2, cy = (top + H) / 2, R = 0.47 * Math.min(W, H - top);
  const fields = [{ x: cx, y: cy, r: 0.3 * R }];
  for (let i = 0; i < 8; i++) {
    // from straight down, 22.5° to the right, then to the left, then 67.5° …
    const a = (22.5 + 45 * (i >> 1)) * (i % 2 ? -1 : 1) * Math.PI / 180;
    fields.push({ x: cx + 0.7 * R * Math.sin(a), y: cy + 0.7 * R * Math.cos(a), r: (0.23 - 0.008 * i) * R });
  }
  return { cx, cy, R, fields };
}
/** The note a touch strikes: the field it is in, else the nearest one's; `spot`: 0 its middle … 1 its edge or beyond. */
function panNote(p) {
  let best = 0, least = Infinity;
  panFields().fields.forEach((f, i) => { const d = Math.hypot(p.x - f.x, p.y - f.y) / f.r; if (d < least) { least = d; best = i; } });
  panSpot = Math.min(1, least);
  return best;
}
let panSpot = 0.5;

/**
 * The saber: a hilt at the bottom and the blade out of it, as long as it is out, its colour by its note (red low …
 * blue high), its glow by the hum; it leans with the phone, or points at a finger held on the screen. A clash flickers
 * it and throws sparks.
 */
function drawSaber() {
  mouthBox = null;
  const sab = st.saber || [0, -99, 0, 0, 90, 0, 0, 0];
  const hx = W / 2, hy = H - px(170), len = sab[6] * Math.min(H - panelBottom - px(300), px(1100));
  const finger = [...fingers.values()].slice(-1)[0];
  const ang = finger ? Math.atan2(finger.x - hx, hy - finger.y) : clamp(-tiltX, -1, 1) * 0.7;
  const tx = hx + Math.sin(ang) * len, ty = hy - Math.cos(ang) * len;
  const hue = clamp(220 * Math.log2(sab[4] / 64), 0, 220);
  const glow = clamp((sab[1] + 32) / 32, 0.25, 1), clash = sab[3], flick = clash > 0.01 ? 0.6 + 0.4 * Math.random() : 1;
  ctx.save();
  ctx.lineCap = 'round';
  if (len > 1) {
    ctx.shadowColor = `hsl(${hue} 100% 55%)`;
    ctx.shadowBlur = px(30 + 50 * glow + 40 * clash) * flick;
    ctx.strokeStyle = `hsla(${hue} 100% 55% / ${0.5 * glow * flick})`;
    ctx.lineWidth = px(44 + 20 * sab[2]);
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.shadowBlur = px(12);
    ctx.strokeStyle = `hsla(${hue} 60% 92% / ${0.8 + 0.2 * glow})`;
    ctx.lineWidth = px(16);
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
  }
  ctx.shadowBlur = 0;
  if (clash > 0.01) {   // sparks where the blade met something: near its tip
    ctx.strokeStyle = `hsla(45 100% 75% / ${clash})`;
    ctx.lineWidth = px(4);
    for (let i = 0; i < 14; i++) {
      const u = 0.6 + 0.4 * Math.random(), sx = hx + (tx - hx) * u, sy = hy + (ty - hy) * u, a = Math.random() * 2 * Math.PI, r = px(30 + 120 * Math.random()) * clash;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); ctx.stroke();
    }
  }
  // the hilt
  ctx.translate(hx, hy); ctx.rotate(ang);
  ctx.fillStyle = LIGHT ? 'rgb(90,94,102)' : 'rgb(150,156,166)';
  ctx.fillRect(-px(22), 0, px(44), px(150));
  ctx.fillStyle = LIGHT ? 'rgb(40,42,48)' : 'rgb(60,64,72)';
  for (let i = 0; i < 4; i++) ctx.fillRect(-px(22), px(40 + 22 * i), px(44), px(10));
  ctx.fillStyle = sab[0] ? `hsl(${hue} 100% 60%)` : 'rgb(120,30,30)';
  ctx.fillRect(-px(8), px(14), px(16), px(16));
  ctx.restore();
  if (!sab[0]) { font(34); text('tap to light · swing the phone · stop short to clash', W / 2, (panelBottom + hy) / 2, ink(150), 'center'); }
}

function drawPan() {
  const { cx, cy, R, fields } = panFields(), now = performance.now();
  mouthBox = null; // no mouth here: the mouse's breath and tongue-tip zones beside it are off
  const shell = ctx.createRadialGradient(cx - 0.3 * R, cy - 0.35 * R, 0.1 * R, cx, cy, R);
  shell.addColorStop(0, LIGHT ? 'rgb(150,160,172)' : 'rgb(78,86,100)'); shell.addColorStop(1, LIGHT ? 'rgb(96,104,116)' : 'rgb(34,38,48)');
  circle(cx, cy, R, shell);
  ring(cx, cy, R, px(4), rgb(255, 255, 255, 40));
  fields.forEach((f, i) => {
    const glow = Math.max(0, 1 - (now - panLit[i]) / 600);
    // a dome: lit in its middle, where a strike sounds brightest
    const dome = ctx.createRadialGradient(f.x - 0.15 * f.r, f.y - 0.2 * f.r, 0, f.x, f.y, f.r);
    dome.addColorStop(0, rgb(255, 225, 170, 90 + 150 * glow)); dome.addColorStop(1, rgb(255, 200, 110, 20 + 130 * glow));
    circle(f.x, f.y, f.r, dome);
    ring(f.x, f.y, f.r, px(3), rgb(255, 255, 255, 90 + 120 * glow));
    if (i === 0) ring(f.x, f.y, 0.45 * f.r, px(3), rgb(255, 255, 255, 70));
    font(34);
    text(PAN_NOTES[i], f.x, f.y + px(12), rgb(255, 255, 255, 200), 'center');
  });
}
/** Where the tongue's y runs on screen: under the readout (high) to the bottom edge (low). */
const harpField = () => ({ top: SOLO ? px(40) : plate().y + plate().h + px(40), bottom: H - px(60) });

/** The tension one finger at `p` would give: its distance from the peg. */
const tensionAt = (p) => clamp((dist(peg(), p) - diagonal() * REST) / (diagonal() * SPAN), 0, 1);

/**
 * Where the band points, as extra tilt: the angle of its far end (from the peg) off straight up,
 * 45° left = -0.5 … 45° right = +0.5. Playing left of centre sounds like tilting the phone left.
 */
function aim(b) {
  const p = peg();
  const a = b[0], z = b[b.length - 1];
  const far = dist(p, a) > dist(p, z) ? a : z;
  return Math.atan2(far.x - p.x, p.y - far.y) / (Math.PI / 2);
}

/** Orders points into a band: farthest pair are the ends, the rest sorted along the line between them. */
function shapeOf(pts) {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [peg(), pts[0]];
  let a = pts[0], b = pts[1];
  for (const p of pts) for (const q of pts) if (dist(p, q) > dist(a, b)) { a = p; b = q; }
  const dx = b.x - a.x, dy = b.y - a.y;
  const along = (p) => (p.x - a.x) * dx + (p.y - a.y) * dy;
  const middle = pts.filter((p) => p !== a && p !== b).sort((p, q) => along(p) - along(q));
  return [a, ...middle, b];
}

// ---- sensors (MainActivity.kt) ----

const G = 9.80665;
const gravity = [0, 0, G];
/**
 * Safari before 16 (iOS 15 and older, every iOS browser there): an AudioWorklet in the context makes all
 * of its sound click ~48 times a second, so the synth runs on a ScriptProcessorNode there
 * (startScriptEngine). Told apart by `roundRect`, new in Safari 16. `?engine=worklet|script` forces one.
 */
const OLD_WEBKIT = typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect &&
  typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
/** The ScriptProcessorNode's buffer: 1024 samples was click-free on iOS 15.8 (an iPhone 6s-class phone). */
const SCRIPT_BUFFER = 1024;
let scriptEngine = false;

/**
 * A browser that asks for motion access: iOS and iPadOS — and Chrome too (157, 2026-11-27, Android and desktop).
 * Telling the platform by it, Chrome on Android was taken for iOS: its motion signs were turned over (owner,
 * 2026-11-27: the saber's salute and pocket worked only with the phone upside down) and its full-screen button
 * gave the iPad's advice. It now says only whether to ask (on a finger's lift); the platform is APPLE.
 */
const ASKS_MOTION = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
/** An iPhone or iPad (iPadOS says Macintosh, with touch). */
const APPLE = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/**
 * The sign of accelerationIncludingGravity, learnt against deviceorientation's beta, which every browser gives alike
 * (upright facing the player +90°): when the phone clearly tilts up or down, the device's y reading should agree in
 * sign with sin(beta) (Android, the spec) or disagree (old iOS). Until a few readings agree, the platform's guess
 * (old iOS's opposite sign on an iPhone or iPad).
 */
let signScore = 0, sinBeta = null;
const motionSign = () => (Math.abs(signScore) >= 5 ? Math.sign(signScore) : APPLE ? -1 : 1);
function onOrient(e) {
  if (e.beta != null) sinBeta = Math.sin((e.beta * Math.PI) / 180);
}

function onMotion(e) {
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
  shake = clamp(Math.max(Math.sqrt(energy) / 12, shake * Math.pow(0.93, steps)), 0, 1);
  tiltX = clamp(-gravity[0] / G, -1, 1); // right edge down → brighter
  tiltY = clamp(Math.abs(gravity[1]) / G, 0, 1); // flat → 0, upright → 1
  up = clamp(gravity[1] / G, -1, 1); // the same, signed: the top to the sky → 1, to the ground → −1 (the saber)
  // sideways jolt (gravity taken out), for the jaw harp's tongue tip: a gentle 6 m/s² is the full swing
  sway = clamp((v[0] - gravity[0]) / 6, -1, 1);
  // the jaw harp's breath by pumping the phone along the line its screen faces (BreathPump); it needs the
  // acceleration with gravity already taken out by the phone's sensors, which phones without a gyroscope lack
  // the saber swings by the phone's turning (the gyroscope, deg/s about all three axes); phones without one leave it 0
  const rr = e.rotationRate;
  spin = rr && rr.alpha != null ? Math.hypot(rr.alpha, rr.beta || 0, rr.gamma || 0) / SPIN_FULL_DEG_S : 0;
  const own = e.acceleration;
  // …and clashes by how hard it stops: the acceleration, gravity taken out (by the phone when it can, else our own split)
  const lin = own && own.x != null ? [own.x, own.y, own.z] : v.map((x, i) => x - gravity[i]);
  acc = Math.hypot(lin[0], lin[1], lin[2]) / ACC_FULL;
  const blow = lastBlow = own && own.z != null ? pump.step(own.z * s, clamp(iv, 5, 100) / 1000) : null;
  send({ t: 'motion', tiltX, tiltY, shake, sway, blow, spin, acc, up });
}
const pump = new BreathPump();
/**
 * How fast the phone turns, 1 = a full saber swing (synth.js Frame.SPIN), and its acceleration, 1 = this many m/s²
 * (Frame.ACC). From the owner's recorded gestures (motion.html, 2026-11-27): waving 400–1600 °/s, strikes peaking
 * 1150–1950 and taking 130–200 m/s² as they stop.
 */
const SPIN_FULL_DEG_S = 900, ACC_FULL = 100;
let spin = 0, acc = 0, up = 0;
/** The pump's last word, in normal breaths (null: it is silent), for the debug readout. */
let lastBlow = null;

// ---- start, pause ----

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not offered: fine */ }
}

/** First tap: audio and sensors may only start from a user gesture. */
async function start() {
  // iOS: the sensors wait for a permission asked when the finger lifts (askMotion)
  if (!ASKS_MOTION) { window.addEventListener('devicemotion', onMotion); window.addEventListener('deviceorientation', onOrient); }
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: sound even with the silent switch on
  // Test switches for crackling phones: ?rate=native leaves the rate to the device (no resampling, but
  // .rez speed follows that rate), ?hint=balanced|playback|<seconds> asks for a bigger output buffer.
  const q = new URLSearchParams(location.search);
  const hint = q.get('hint');
  const opts = { latencyHint: hint === null ? 'interactive' : Number.isNaN(Number(hint)) ? hint : Number(hint) };
  if (q.get('rate') !== 'native') opts.sampleRate = 48000;
  try {
    audio = new AudioContext(opts);
  } catch {
    audio = new AudioContext({ latencyHint: 'interactive' });
  }
  if (q.get('reopen') === '1') {
    // Test for old iOS Safari, which can open its first context at a rate the hardware does not run at
    // and then clicks at every hardware buffer (~48 per second): play a one-sample buffer to settle the
    // audio session, close, and open again.
    const b = audio.createBuffer(1, 1, audio.sampleRate);
    const s = audio.createBufferSource();
    s.buffer = b;
    s.connect(audio.destination);
    s.start();
    audio.close();
    audio = new AudioContext(opts);
  }
  audio.resume();
  dirty = true;
  // Session frames are per block, so a 48 kHz context keeps .rez files at Android's speed.
  blocksPerSecond = audio.sampleRate / BLOCK;
  if (q.get('engine') === 'script' || (OLD_WEBKIT && q.get('engine') !== 'worklet')) {
    await startScriptEngine();
  } else {
    try {
      await audio.audioWorklet.addModule(new URL('worklet.js', import.meta.url));
    } catch {
      audio.close();
      audio = null;
      canvas.dispatchEvent(new Event('rezina-fail'));
      return toast('This browser cannot play the synth');
    }
    node = new AudioWorkletNode(audio, 'rezina', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = onEngine;
    node.connect(audio.destination);
  }
  send({ t: 'grid', on: grid });
  sendLatency();
  setInterval(sendLatency, 2000); // outputLatency settles after start and changes with headphones
  keepAwake();
  if (SOLO) {
    send({ t: 'metronome', on: false });
    if (soloMode !== JAW_HARP_ID) send({ t: 'mode', i: 0, mode: soloMode });
    if (soloHarp) send({ t: 'harp', ...soloHarp });
    canvas.dispatchEvent(new CustomEvent('rezina-start', { detail: { audio, output: node.sp || node } }));
    return;
  }
  if (linkedSound >= 0) send({ t: 'mode', i: 0, mode: linkedSound });
  openLinkedSession();
  if (new URLSearchParams(location.search).get('test') === 'offline') offlineTest();
}

/**
 * ?test=offline: renders 4 s of a held Growl note with no deadline (OfflineAudioContext, the same
 * worklet), then plays, with the live synth disconnected: a plain browser sine, that note quiet, that
 * note at full level, 2 s each with a label. A crackling sine blames the browser's output on that phone;
 * a crackle only at full level, the level. `jumps`: samples of the render that leap by more than 0.25,
 * which a smooth note never does (0 on a desktop and on iOS 15): >0 would blame our DSP.
 */
async function offlineTest() {
  const sr = 48000;
  const secs = 4;
  try {
    const off = new OfflineAudioContext(2, sr * secs, sr);
    await off.audioWorklet.addModule(new URL('worklet.js', import.meta.url));
    const n = new AudioWorkletNode(off, 'rezina', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    n.connect(off.destination);
    n.port.postMessage({ t: 'metronome', on: false });
    n.port.postMessage({ t: 'live', tension: 0.3, bend: 0.2, gate: true, aim: 0, shape: new Float32Array(1 + 2 * Frame.MAX_PTS) });
    await new Promise((r) => setTimeout(r, 200)); // let the processor start and take the messages
    const t0 = performance.now();
    const buf = await off.startRendering();
    const took = performance.now() - t0;
    let jumps = 0;
    for (let c = 0; c < 2; c++) {
      const x = buf.getChannelData(c);
      for (let i = 1; i < x.length; i++) if (Math.abs(x[i] - x[i - 1]) > 0.25) jumps++;
    }
    // Then three 2 s stages with our live synth disconnected, to find where crackling starts:
    // the browser's own sine, our note at a quarter level, our note at full level.
    node.disconnect();
    const t = audio.currentTime + 0.5;
    const osc = audio.createOscillator();
    const og = audio.createGain();
    osc.frequency.value = 220;
    og.gain.value = 0.3;
    osc.connect(og).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 2);
    [0.25, 1].forEach((level, k) => {
      const src = audio.createBufferSource();
      const g = audio.createGain();
      src.buffer = buf;
      g.gain.value = level;
      src.connect(g).connect(audio.destination);
      src.start(t + 2.5 + 2.5 * k, 1, 2);
    });
    const stages = ['1/3 sine (browser)', '2/3 bass, quiet', '3/3 bass, full'];
    stages.forEach((name, k) => setTimeout(() => {
      toast(`${name} · ${Math.round(took)} ms, jumps ${jumps}`);
      toastUntil = performance.now() + 2400;
    }, 500 + 2500 * k));
    setTimeout(() => { node.connect(audio.destination); toast('test done'); }, 8200);
  } catch (e) {
    toast(`offline test failed: ${e && e.message ? e.message : e}`);
  }
}

/**
 * The same Engine on the page's own thread through a ScriptProcessorNode (SCRIPT_BUFFER samples, ~21 ms
 * more latency), no AudioWorklet at all: on old Safari (OLD_WEBKIT) or with ?engine=script.
 */
async function startScriptEngine() {
  const { Engine } = await import('./worklet.js');
  const engine = new Engine(audio.sampleRate, (m) => onEngine({ data: m }));
  // one input: old Safari does not call onaudioprocess on a processor without inputs
  const sp = audio.createScriptProcessor(SCRIPT_BUFFER, 1, 2);
  scriptEngine = true;
  sp.onaudioprocess = (e) => engine.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
  sp.connect(audio.destination);
  // the rest of the page talks to `node` as to the worklet
  node = {
    port: { postMessage: (m) => engine.command(m) },
    connect: () => sp.connect(audio.destination),
    disconnect: () => sp.disconnect(),
    sp, // kept referenced: Safari stops a processor that gets garbage-collected
  };
  engine.sendState();
}

/**
 * iOS 13+ sends motion events only after DeviceMotionEvent.requestPermission(), and takes that call only
 * from a finger lifting (touchend) or a click: from pointerdown it is refused without a prompt. Asked on
 * the lift of the first tap; if refused for that reason, asked again on the next lift.
 */
let motion = 'off'; // off → asking → on | denied
surface.addEventListener('touchend', () => {
  if (!ASKS_MOTION || !audio || motion !== 'off') return;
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

document.addEventListener('visibilitychange', () => {
  if (!audio) return;
  if (document.hidden) {
    // like Android onPause: the sound stops, fingers are gone
    fingers.clear();
    panelTouches.clear();
    updateBand();
    audio.suspend();
  } else {
    audio.resume();
    keepAwake();
    dirty = true;
  }
});

// ---- drawing ----

const rgb = (r, g, b, a = 255) => `rgba(${r},${g},${b},${a / 255})`;
const dim = ([r, g, b]) => rgb(Math.trunc(r * 2 / 5), Math.trunc(g * 2 / 5), Math.trunc(b * 2 / 5));

/** The live band: yellow when slack, red when stretched (HSV 40°→0°, s 0.85, v 1). */
function hot(t) {
  const h = (40 - 40 * t) / 60;
  const s = 0.85;
  const f = (n) => {
    const k = (n + h) % 6;
    return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

const midi = (freq) => 69 + 12 * Math.log2(freq / 440);
function noteName(freq) {
  const m = midi(freq);
  const n = Math.round(m);
  const cents = Math.trunc((m - n) * 100);
  return `${NOTES[((n % 12) + 12) % 12]}${Math.trunc(n / 12) - 1} ${cents >= 0 ? '+' : ''}${cents}¢`;
}

function font(size, family = SANS) {
  ctx.font = `${px(size)}px ${family}`;
}

function text(s, x, y, color, align = 'left') {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

/** A rounded-rectangle path; `ctx.roundRect` itself is Safari 16+ and black-screened iOS 15. */
function roundPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function roundRect(r, color, radius = px(16)) {
  ctx.fillStyle = color;
  roundPath(r.x, r.y, r.w, r.h, radius);
  ctx.fill();
}

function circle(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

function ring(x, y, r, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(r, 0), 0, 2 * Math.PI);
  ctx.stroke();
}

/** Centre text on a button, baseline a little below the middle like Android's +13 px. */
const buttonText = (s, r, color = 'white') => text(s, r.x + r.w / 2, r.y + r.h / 2 + px(13), color, 'center');

function draw() {
  ctx.fillStyle = SOLO ? `rgb(${GROUND})` : BG;
  ctx.fillRect(0, 0, W, H);
  if (!SOLO) drawPanel();
  if (saberMode()) drawSaber();
  else if (panMode()) drawPan();
  else if (harpMode()) drawMouth();
  else drawNoteGrid();
  if (!SOLO) drawReadout();
  const c = peg();
  if (!harpMode()) circle(c.x, c.y, px(18), 'gray');
  drawGhosts();
  if (SOLO) drawFingerDots();   // over the whole box, not only the canvas
  if (SOLO && DEBUG) drawDebug();
  else for (const p of fingers.values()) circle(p.x, p.y, px(90), ink(70));
  drawBand(band, tension, hot(tension));

  if (browser) drawBrowser(browser);
  drawToast();
  if (testLines) return drawTest();
  if (!audio) drawStart();
  // alone in a page the harp plays in landscape too (owner, 2026-11-26: full screen on its side); the app stays upright
  else if (!SOLO && window.innerWidth > window.innerHeight && matchMedia('(pointer: coarse)').matches) drawUpright();
}

/** Under the readout: its line count is fixed (3, or 4 with the debug line). */
const plate = () => {
  const lines = DEBUG ? 4 : 3;
  return { x: px(12), y: panelBottom + px(10), w: W - px(24), h: px(50) + (lines - 1) * px(46) + px(26) };
};

/** The sound and the sensors, as text over the note grid. */
function drawReadout() {
  const mode = MODES[st.tracks[st.selected].mode];
  if (mode.harp) return drawHarpReadout(mode);
  let sound;
  if (!gate) sound = '—';
  else if (mode.drums) sound = DRUM_ZONES.find(([upTo]) => lastHit < upTo)[1]; // the last finger's zone
  else {
    const f = mode.freq(tension);
    sound = `${f.toFixed(1).padStart(6)} Hz  ${noteName(f)}`;
  }
  const lines = [
    `${mode.title}: ${sound}`,
    `stretch ${tension.toFixed(2).padStart(4)}  bend ${bend.toFixed(2).padStart(4)}`,
    `tilt ↔ ${clamp(tiltX + aimNow, -1, 1).toFixed(2).padStart(5)}  ↕ ${tiltY.toFixed(2).padStart(4)}  shake ${shake.toFixed(2).padStart(4)}`,
  ];
  if (DEBUG) lines.push(latencyLine()); // plate() counts these lines
  // a see-through plate: the note rings stay visible behind the text
  roundRect(plate(), rgb(16, 16, 22, 150));
  font(36, MONO);
  lines.forEach((s, i) => text(s, px(24), panelBottom + px(50) + i * px(46), 'lightgray'));
}

function drawHarpReadout(mode) {
  const flow = st.flow || 0, pan = st.pan, db = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)} dB`;
  const sab = st.saber;
  const lines = saberMode() ? [
    // the saber's own: lit or not, its note and hum, how fast it swings (the phone's turning or a dragged finger), clashes
    `${mode.title}: ${sab && sab[0] ? `${sab[4].toFixed(0)} Hz ${noteName(sab[4])}  hum ${db(sab[1])}` : 'tap to light it'}`,
    `swing ${(sab ? sab[2] : 0).toFixed(2)}  turn ${(spin * SPIN_FULL_DEG_S).toFixed(0).padStart(4)}°/s  move ${sab && sab[11] ? ['', 'lunge', 'stab', 'salute'][sab[11]] : '—'} ×${sab ? sab[10] : 0}`,
    // the acceleration now and at the last quick stop, m/s², clashed or not (a clash needs ACC_FULL × SABER.clashAcc); where the top points
    `clash ${sab && sab[3] > 0.01 ? (sab[3]).toFixed(2) : ' —  '} ×${sab ? sab[7] : 0}  acc ${(acc * ACC_FULL).toFixed(0).padStart(3)}  stop ${((sab ? sab[9] : 0) * ACC_FULL).toFixed(0).padStart(3)}  up ${(sab ? sab[12] : up).toFixed(2)}`,
  ] : panMode() ? [
    // the handpan's own: which note, how hard (from the slide and the jolt), how much the moving phone holds it
    `${mode.title}: ${pan ? `${PAN_NOTES[pan[0]]}  strike ${db(pan[1])}  ${pan[7] > 0.33 ? 'middle' : pan[7] < -0.33 ? 'edge' : 'between'}` : 'touch a note'}`,
    pan ? `slide ${pan[2].toFixed(2)} px/ms ${db(pan[3])}  jolt ${db(pan[4])}` : 'slide as you touch: louder',
    `echo ${(pan ? pan[8] ?? 0 : 0).toFixed(2)}  hum ${(pan ? pan[5] : 0).toFixed(2)}  ring ${pan ? (pan[6] > 0.97 ? 'stopped' : pan[6] < 0.03 ? 'full' : `×${Math.pow(20, -pan[6]).toFixed(2)}`) : 'full'}  ↔ ${tiltX.toFixed(2).padStart(5)}`,
  ] : [
    `${mode.title}: tongue ${tension.toFixed(2)} → ${bend.toFixed(2)} ↑`,
    `lips ${lipsOf(tiltY, purrMode()).toFixed(2)}  tip ${(st.tip ?? tipOf(0)).toFixed(2)}  breath ${flow > 0.02 ? 'in ' : flow < -0.02 ? 'out' : ' · '} ×${breathOf(tiltX).toFixed(1)}`,
    `tilt ↔ ${tiltX.toFixed(2).padStart(5)}  ↕ ${tiltY.toFixed(2).padStart(4)}  shake ${shake.toFixed(2).padStart(4)}`,
  ];
  if (DEBUG) lines.push(latencyLine());
  roundRect(plate(), rgb(16, 16, 22, 150));
  font(36, MONO);
  lines.forEach((s, i) => text(s, px(24), panelBottom + px(50) + i * px(46), 'lightgray'));
}

/** Vowels on the jaw harp's field: [letter, tongue forward, tongue up], as on the Arpa virtual page. */
const HARP_VOWELS = [['i', 0.975, 1.0], ['e', 0.9, 0.825], ['a', 0.025, 0.975], ['o', 0.575, 1.0], ['u', 0.475, 1.0]];
const mouthD = new Float64Array(TRACT_N);
/** Where a vowel's mark is drawn on the canvas. */
function vowelMark([, vx, vy]) {
  const f = harpField();
  return { x: clamp(vx * W, px(50), W - px(50)), y: f.bottom - vy * (f.bottom - f.top) };
}

/**
 * The jaw harp's field: the mouth cut lengthwise, throat on the left, lips on the right, the palate on
 * top and the tongue below, as the synth's tube has it now (the finger's place, the phone's lift, the breath).
 */
/**
 * One mouth: [tongue forward, tongue up, tip, lips, airflow], in `color`. The live one is drawn at alpha 1;
 * a recorded jaw harp track playing in the loop is drawn in its track's colour, fainter (drawGhosts).
 *
 * Drawn as a head cut down the middle, facing right, the way anatomy plates show it: the throat rises from
 * the vocal folds at the bottom left, turns forward behind the tongue and runs under the palate to the
 * lips; the nose is a second passage above the hard palate, joining the throat at the back. The soft
 * palate hangs from the hard palate's rear edge: lifted, it lies against the throat's back wall and shuts
 * the nose off; lowered, air goes through the nose too. The synth's tube is the same thing straightened:
 * sections 0–6 are drawn as the throat, 7–15 as the turn, 16–43 as the mouth (so that the tongue's hump,
 * which the tube has at sections 13–29, sits in the mouth and not round the corner), and each section's width is drawn
 * inward from the fixed wall (back of the throat, palate) to the moving one (tongue, lower lip).
 */
const THROAT_N = 7, TURN_END = 16;
/**
 * The drawing's proportions, in px of a 1080-wide screen. The owner set them by eye on a page of sliders
 * (2026-11-25, the "Разрез рта варгана" artifact; its JSON has these keys): the turn of the throat is a
 * quarter of an ellipse, so the mouth can be tall without being wide.
 */
const MOUTH = {
  left: 70, right: 158, top: 390, throatStep: 67.5, throatW: 50.5, rx: 296, ry: 272, mouthH: 55, jaw: 1.5, smooth: 3,
  stroke: 8, noseH: 224, bone: 24, noseTip: 70, velumLen: 0.73, velumW: 16, velumUp: -8, velumDown: 58, padX: 0.28,
  padY: 0.15, tooth: 68, toothW: 16, lip: 20, arm: 11, reed: 46, reedGap: 40,
};
function drawTube([tp, th, tip, lips, flow, swing = 0, oral = flow], [cr, cg, cb], alpha) {
  const f = harpField(), M = MOUTH;
  diameters(tp, th, lips, mouthD, tip);
  // on a short screen the whole figure shrinks to fit between the readout and the bottom edge
  const tall = M.top + M.ry + THROAT_N * M.throatStep + 60;
  const k = Math.min(1, (f.bottom + px(60) - f.top) / px(tall)), q = (v) => px(v) * k;
  const turnN = TURN_END - THROAT_N, mouthN = TRACT_N - TURN_END;
  const xL = q(M.left), xR = W - q(M.right), Rx = q(M.rx), Ry = q(M.ry);
  const u = (xR - xL - Rx) / mouthN; // one section of the mouth
  const yTop = f.top + q(M.top); // the palate
  const cx = xL + Rx, cy = yTop + Ry, step = q(M.throatStep);
  const yBot = cy + THROAT_N * step; // the vocal folds
  const yJaw = yTop + M.jaw * Ry;
  /** Section i: its point `cm` wide inward from the fixed wall (0 = on the wall). */
  const at = (i, cm) => {
    const s = i + 0.5, wx = cm * q(M.throatW), wy = cm * q(M.mouthH);
    if (s < THROAT_N) return [xL + wx, yBot - s * step];
    if (s < TURN_END) {
      const a = (s - THROAT_N) / turnN * Math.PI / 2;
      return [cx - (Rx - Math.min(wx, 0.93 * Rx)) * Math.cos(a), cy - (Ry - Math.min(wy, 0.93 * Ry)) * Math.sin(a)];
    }
    return [cx + (s - TURN_END) * u, yTop + Math.min(wy, yJaw - yTop - q(10))];
  };
  // widths; behind the tongue the tube's steps (throat 1.2 cm, then 2.2) are rounded off for the eye
  const wide = Array.from(mouthD);
  for (let pass = 0; pass < M.smooth; pass++) for (let i = 1; i < 13; i++) wide[i] = (wide[i - 1] + 2 * wide[i] + wide[i + 1]) / 4;
  const inner = wide.map((w, i) => at(i, w)), outer = wide.map((_, i) => at(i, 0));
  // The teeth and the jaw do not move: the harp's frame is pressed against them. So the front of the mouth
  // is as tall as two teeth and the gap the reed swings through, whatever the lips do (in the tube the last
  // three sections are the lips' opening; here that opening is drawn by the lips alone).
  const tooth = q(M.tooth), gap = q(M.reedGap), low = yTop + 2 * tooth + gap;
  for (let i = TRACT_N - 3; i < TRACT_N; i++) inner[i][1] = low;
  // the soft palate's line: from the hard palate's rear edge, up to the back wall (shut) or down (open)
  const velum = velumOf(tp, th), bone = q(M.bone);
  const ang = (M.velumUp + (M.velumDown - M.velumUp) * velum) * Math.PI / 180, len = M.velumLen * Rx, hy = yTop - bone / 2;
  const vx = cx - len * Math.cos(ang), vy = hy + len * Math.sin(ang);
  const vcx = cx - len * 0.55, vcy = hy + len * Math.sin(ang) * 0.35; // its curve's control point
  // A lowered soft palate lies on the tongue: the tongue's surface never gets past it. Seen from the middle
  // of the turn (the ellipse squeezed to a circle), the palate is a line at some distance; wherever the tube
  // would put the tongue beyond that line (a sealed tongue is drawn at the tube's wall, which is behind the
  // palate), it is drawn just under it.
  const clear = (q(M.velumW) / 2 + q(M.stroke) / 2) / Math.min(Rx, Ry); // the two lines just touch
  const palate = [];
  for (let n = 0; n <= 12; n++) {
    const t = n / 12, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
    const x = (cx - (a * cx + b * vcx + c * vx)) / Rx, y = (cy - (a * hy + b * vcy + c * vy)) / Ry;
    palate.push([Math.atan2(y, x), Math.hypot(x, y)]);
  }
  /** How far from the middle of the turn the palate is in direction `dir`; Infinity where it does not reach. */
  const palateAt = (dir) => {
    for (let n = 1; n < palate.length; n++) {
      const [a0, r0] = palate[n - 1], [a1, r1] = palate[n];
      if ((dir - a0) * (dir - a1) <= 0 && a0 !== a1) return r0 + (r1 - r0) * (dir - a0) / (a1 - a0);
    }
    return Infinity;
  };
  const i0 = Math.max(0, THROAT_N - 4), i1 = TURN_END + 6, push = new Float64Array(TRACT_N);
  for (let i = THROAT_N; i < TURN_END; i++) {
    const x = (cx - inner[i][0]) / Rx, y = (cy - inner[i][1]) / Ry;
    push[i] = Math.max(0, Math.hypot(x, y) - (palateAt(Math.atan2(y, x)) - clear));
  }
  // the dent is spread to the neighbours, so the tongue stays one smooth surface under the palate
  for (let pass = 0; pass < 6; pass++) {
    for (let i = i0 + 1; i < i1 - 1; i++) push[i] = Math.max(push[i], 0.47 * (push[i - 1] + push[i + 1]));
  }
  for (let i = i0; i < i1; i++) {
    if (!push[i]) continue;
    if (i + 0.5 >= TURN_END) { inner[i][1] += push[i] * Ry; continue; }
    const x = (cx - inner[i][0]) / Rx, y = (cy - inner[i][1]) / Ry, n = Math.hypot(x, y) || 1, r = Math.max(0, n - push[i]);
    inner[i][0] = cx - x / n * r * Rx; inner[i][1] = cy - y / n * r * Ry;
  }
  /** Adds the points to the path; `on` continues the current outline instead of starting one. */
  const line = (pts, on = false) => pts.forEach(([x, y], i) => (i || on ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  const xNose = xR + q(26), yRoof = yTop - q(M.noseH), yFloor = yTop - bone;
  // behind the nose the throat's back wall comes forward (the pad the soft palate shuts against)
  const xPad = xL + M.padX * Rx, yPad = yTop - M.padY * Ry;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // air: the nose with the space behind the soft palate (it lights up when the palate lets air in), then the throat and mouth
  ctx.fillStyle = rgb(cr, cg, cb, (12 + 32 * velum) * alpha * (LIGHT ? 1.6 : 1));
  ctx.beginPath();
  ctx.moveTo(xPad, yRoof); ctx.lineTo(xNose, yRoof); ctx.lineTo(xNose, yFloor); ctx.lineTo(cx, yFloor); ctx.lineTo(cx, yTop);
  ctx.ellipse(cx, cy, Rx, Ry, 0, -Math.PI / 2, Math.PI, true);
  ctx.lineTo(xL, yTop + 0.3 * Ry); ctx.quadraticCurveTo(xL, yPad, xPad, yPad);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgb(cr, cg, cb, 34 * alpha * (LIGHT ? 1.6 : 1));
  // (both walls go down to the throat's lower end, where the grey outlines end)
  ctx.beginPath(); ctx.moveTo(xL, yBot); line(outer, true); line([...inner].reverse(), true); ctx.lineTo(inner[0][0], yBot); ctx.closePath(); ctx.fill();

  // the tongue: from the moving wall down to the jaw
  const from = THROAT_N + 2, to = TRACT_N - 4;
  ctx.fillStyle = rgb(cr, cg, cb, 60 * alpha * (LIGHT ? 1.5 : 1));
  // (its underside: from behind the lower teeth down to the floor of the mouth and back up to the root)
  const lowAt = inner[TRACT_N - 1][1];
  ctx.beginPath(); line(inner.slice(from, to + 1));
  ctx.lineTo(inner[to][0], lowAt + q(20));
  ctx.bezierCurveTo(inner[to][0] - q(40), yJaw, inner[from][0] + q(120), yJaw + q(40), inner[from][0], inner[from][1]);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = rgb(cr, cg, cb, 230 * alpha); ctx.lineWidth = q(M.stroke);
  ctx.beginPath(); ctx.moveTo(inner[0][0], yBot); line(inner, true); ctx.stroke();

  // bone and wall: the back of the throat with its pad, the roof of the nose, the tip of the nose, the hard palate
  const xTeeth = outer[TRACT_N - 3][0];
  ctx.strokeStyle = ink(120 * alpha); ctx.lineWidth = q(5);
  ctx.beginPath();
  ctx.moveTo(xL, yBot); ctx.lineTo(xL, yTop + 0.3 * Ry); ctx.quadraticCurveTo(xL, yPad, xPad, yPad); ctx.lineTo(xPad, yRoof); ctx.lineTo(xNose, yRoof);
  ctx.quadraticCurveTo(xNose + q(M.noseTip), yRoof + q(M.noseH) * 0.75, xNose + q(8), yFloor - q(14)); // the nostril stays open below it
  ctx.stroke();
  ctx.fillStyle = ink(110 * alpha);
  ctx.fillRect(cx, yFloor, xTeeth - cx, bone);
  const tw = q(M.toothW);
  // the upper jaw's ridge that holds the front teeth, and the lower jaw: seen in the cut, a rounded wedge
  // with the teeth on top and the chin in front; it goes down with the lower lip as the mouth opens
  ctx.beginPath();
  ctx.moveTo(xTeeth - q(46), yTop); ctx.lineTo(xTeeth + tw / 2 + q(4), yTop + q(10));
  ctx.quadraticCurveTo(xTeeth + tw / 2 + q(16), yFloor, xTeeth - q(10), yFloor); ctx.closePath(); ctx.fill();
  ctx.fillStyle = ink(80 * alpha);
  ctx.beginPath();
  ctx.moveTo(xTeeth - tw / 2 - q(8), low + q(2)); ctx.lineTo(xTeeth + tw / 2 + q(6), low + q(2));
  ctx.quadraticCurveTo(xTeeth + q(46), low + q(70), xTeeth + q(40), low + q(150));
  ctx.quadraticCurveTo(xTeeth + q(20), low + q(196), xTeeth - q(60), low + q(186));
  ctx.quadraticCurveTo(xTeeth - q(170), low + q(170), xTeeth - q(150), low + q(120));
  ctx.quadraticCurveTo(xTeeth - q(60), low + q(110), xTeeth - tw / 2 - q(8), low + q(2));
  ctx.fill();
  // the face from the nose down: upper lip, lower lip, chin, the underside of the jaw and the front of the neck
  const xLip = xR + q(6), yChin = low + q(170), yUnder = Math.max(low + q(236), yJaw + q(70)), xNeck = xL + q(M.throatW) * 2.2 + q(150);
  // The lips are what opens and closes: they slide over the teeth, toward the harp's frame and away from it.
  const lipR = q(M.lip) * 1.6, parted = Math.min(low - yTop + q(40), Math.max(q(10), (0.4 + 3.2 * lips) * q(M.mouthH) * 0.9));
  const mouthMid = (yTop + low) / 2, yUpper = mouthMid - parted / 2 - lipR, yLower = mouthMid + parted / 2 + lipR;
  // the skin goes with them: it ends on the upper lip's top and starts from the lower lip's bottom, wherever they are
  const skinUp = yUpper - lipR * 0.8, skinLow = yLower + lipR * 0.8;
  ctx.strokeStyle = ink(120 * alpha); ctx.lineWidth = q(5);
  ctx.beginPath();
  ctx.moveTo(xNose + q(8), yFloor - q(14)); ctx.quadraticCurveTo(xNose - q(2), yFloor + q(2), xLip + q(14), skinUp); // under the nose
  ctx.moveTo(xLip + q(4), skinLow); ctx.quadraticCurveTo(xLip - q(16), skinLow + (yChin - skinLow) * 0.4, xLip + q(26), yChin); // the hollow over the chin
  ctx.quadraticCurveTo(xLip + q(30), yUnder + q(6), xLip - q(70), yUnder); // the chin
  ctx.lineTo(xNeck + q(90), yUnder - q(6)); ctx.quadraticCurveTo(xNeck, yUnder, xNeck, yUnder + q(90)); ctx.lineTo(xNeck, yBot); // under the jaw, the neck
  ctx.stroke();
  ctx.fillStyle = rgb(cr, cg, cb, 210 * alpha);
  ctx.beginPath(); ctx.ellipse(xLip + q(8), yUpper, q(M.lip), lipR, 0.25, 0, 2 * Math.PI); ctx.fill(); // upper lip
  ctx.beginPath(); ctx.ellipse(xLip + q(6), yLower, q(M.lip) * 1.05, lipR, -0.25, 0, 2 * Math.PI); ctx.fill(); // lower lip
  // front teeth, upper and lower, as a front tooth looks from the side: a little narrower toward the end, the end round
  const toothAt = (base, dir) => { // from the gum at `base`, pointing down (dir 1) or up (-1)
    const end = base + dir * tooth, r = tw * 0.36;
    ctx.beginPath();
    ctx.moveTo(xTeeth - tw / 2, base); ctx.lineTo(xTeeth + tw / 2, base);
    ctx.lineTo(xTeeth + tw * 0.1 + r, end - dir * r);
    ctx.arc(xTeeth + tw * 0.1, end - dir * r, r, 0, Math.PI, dir < 0);
    ctx.closePath(); ctx.fill();
    if (LIGHT) ctx.stroke(); // white teeth on a light ground need their outline
  };
  ctx.fillStyle = LIGHT ? 'white' : ink(200 * alpha);
  ctx.strokeStyle = ink(150 * alpha); ctx.lineWidth = q(3);
  toothAt(yTop, 1); toothAt(low, -1);
  // The jaw harp, pressed to the teeth: its frame runs across the mouth, so the cut shows the two arms as
  // dots, one on the upper teeth and one on the lower, and the reed between them. The reed swings in and
  // out of the mouth through the gap; its real 65 times a second would be a blur, so it is drawn as the
  // blur (a faint bar as wide as the swing) with the reed itself moving slowly inside it.
  const arm = q(M.arm), hx = xTeeth + tw / 2 + arm + q(2), mid = (yTop + low) / 2;
  ctx.fillStyle = LIGHT ? rgb(74, 85, 96, 240 * alpha) : rgb(200, 210, 225, 230 * alpha);
  ctx.beginPath();
  ctx.arc(hx, yTop + tooth - arm * 0.6, arm, 0, 2 * Math.PI);
  ctx.moveTo(hx + arm, low - tooth + arm * 0.6); ctx.arc(hx, low - tooth + arm * 0.6, arm, 0, 2 * Math.PI);
  ctx.fill();
  const reach = q(M.reed) * Math.min(1, swing), reedH = Math.max(q(8), gap - q(6));
  if (reach > q(2)) {
    ctx.fillStyle = LIGHT ? rgb(74, 85, 96, 60 * alpha) : rgb(200, 210, 225, 60 * alpha);
    ctx.fillRect(hx - reach, mid - reedH / 2, 2 * reach, reedH);
  }
  const reedInk = LIGHT ? [40, 48, 56] : [235, 240, 250];
  ctx.fillStyle = rgb(...reedInk, 255 * alpha);
  const pl = alpha === 1 && shownPluck ? performance.now() - shownPluck.at : Infinity;
  if (pl < PULL_SHOW_MS + PULL_LET_MS) {
    // the pluck (showPluck): held pulled, then let go — it springs back through its rest and settles into the swing
    const full = (shownPluck.dir === 'out' ? 1 : -0.7) * shownPluck.amount * q(M.reed) * 1.6;
    const u = Math.max(0, pl - PULL_SHOW_MS) / PULL_LET_MS;
    const off = full * Math.cos(Math.PI * 3 * u) * (1 - u) ** 2;
    const x = hx + off, tail = q(58), ring = q(13);
    ctx.fillRect(x - q(4), mid - reedH / 2, q(8), reedH);
    ctx.strokeStyle = rgb(...reedInk, 235 * alpha); ctx.lineWidth = Math.max(1.2, q(5));
    ctx.beginPath(); ctx.moveTo(x, mid); ctx.lineTo(x + tail, mid);
    ctx.arc(x + tail, mid - ring, ring, Math.PI / 2, Math.PI / 2 - 1.7 * Math.PI, true);   // the bent end with its ring
    ctx.stroke();
    dirty = true;
  } else ctx.fillRect(hx + reach * Math.sin(performance.now() * 0.045) - q(4), mid - reedH / 2, q(8), reedH);

  /** A breath arrow from `ax`, `n` long, right (dir 1) or left (-1). */
  const arrow = (ax, y, n, dir, w, head) => {
    const bx = ax + dir * n;
    ctx.strokeStyle = sky(200 * alpha); ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(ax, y); ctx.lineTo(bx, y);
    ctx.moveTo(bx - dir * head, y - head * 0.75); ctx.lineTo(bx, y); ctx.lineTo(bx - dir * head, y + head * 0.75);
    ctx.stroke();
  };
  const dir = flow < 0 ? 1 : -1;
  // The soft palate. Lifted, its tip meets the pad on the back wall and the nose is shut (a red mark where
  // it seals). Lowered, it hangs toward the tongue and leaves a clear way up behind it: the nose is open,
  // and a small arrow at the nostril shows the air going through it too.
  ctx.strokeStyle = rgb(cr, cg, cb, 230 * alpha); ctx.lineWidth = q(M.velumW);
  ctx.beginPath(); ctx.moveTo(cx, hy); ctx.quadraticCurveTo(vcx, vcy, vx, vy); ctx.stroke();
  if (velum <= 0.01) circle(xPad, vy, q(9), rgb(255, 90, 80, 220 * alpha));
  else if (Math.abs(flow) > 0.02) {
    const n = q(26) + q(60) * velum;
    arrow(xNose + q(M.noseTip) * 0.6 + (dir > 0 ? 0 : n), yFloor - q(34), n, dir, q(5), q(12));
  }

  // the vocal folds, inside the throat a little above its lower end: two shelves from its walls, the slit
  // between them opens with the airflow
  const fold = 1, yFold = inner[fold][1], w0 = inner[fold][0] - xL, open = w0 * throatOf(flow);
  ctx.strokeStyle = ink(170 * alpha); ctx.lineWidth = q(8); ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(xL, yFold); ctx.lineTo(xL + (w0 - open) / 2, yFold);
  ctx.moveTo(xL + w0, yFold); ctx.lineTo(xL + w0 - (w0 - open) / 2, yFold);
  ctx.stroke();
  ctx.lineCap = 'round';

  // the breath at the lips: only the part that gets past the tongue (none when it shuts the mouth off)
  const long = q(150) * Math.min(1, Math.abs(oral) / 0.75);
  if (long > q(8)) arrow(xR + q(50) + (dir > 0 ? 0 : long), (yTop + low) / 2, long, dir, q(6), q(16));
  return { xL, xR, yTop, yBot, yRoof, low, q };
}

/** Where the mouth was last drawn (drawTube's return): the mouse zones outside it are measured from its walls. */
let mouthBox = null;
/**
 * A mouse can leave the mouth, which a finger on a phone has no reason to (it has the phone's tilt and
 * shaking instead). Dragged out past the lips, to the right, it pulls the tip of the tongue after it, and
 * moving it up and down there opens and closes the lips (it stands in for the phone's lift, `tiltY`; they stay
 * as left). Dragged out behind the throat, to the left, it is the breath: moving it up breathes in, down
 * breathes out, as fast as it moves, and shaking it sideways makes the breath tremble. Both go by MOUSE_SPAN
 * of the field's height: that far is one whole breath in or out (as much air as the harp's own breath
 * moves), or the lips from wide open to nearly shut (owner, 2026-11-26). The engine gets them as `mouse`.
 */
const MOUSE_SPAN = 1 / 3, NORMAL_LPS = 0.22, BREATH_L = 0.22 * 1.4;
const mouseState = { y: null, t: 0, blow: 0, shake: 0, x: null, sent: false, lipY: null };
function mouseExtras(now) {
  const p = harpMode() && mouthBox ? [...fingers.values()].find((f) => f.mouse) : null;
  const m = mouseState, q = mouthBox ? mouthBox.q : px;
  const left = p && p.x < mouthBox.xL, right = p && p.x > mouthBox.xR + q(40);
  if (!left && !right) {
    m.y = null; m.x = null; m.blow = 0; m.shake = 0; m.lipY = null;
    if (m.sent) { m.sent = false; send({ t: 'mouse', tip: 0, blow: null, shake: 0 }); }
    return;
  }
  m.sent = true;
  if (right) {
    m.y = null; m.x = null;
    const span = (harpField().bottom - harpField().top) * MOUSE_SPAN;
    if (m.lipY !== null && p.y !== m.lipY) {
      tiltY = clamp(tiltY + (p.y - m.lipY) / span, 0, 1); // down closes, up opens
      send({ t: 'motion', tiltX, tiltY, shake, sway });
      dirty = true;
    }
    m.lipY = p.y;
    return send({ t: 'mouse', tip: clamp((p.x - mouthBox.xR - q(40)) / q(160), 0, 1), blow: null, shake: 0 });
  }
  m.lipY = null;
  const dt = Math.max(0.004, (now - m.t) / 1000), f = harpField();
  if (m.y !== null && dt < 0.2) {
    // up = in (+): litres per second, in normal breaths; smoothed over a few frames (mouse events come in steps)
    const lps = (m.y - p.y) / ((f.bottom - f.top) * MOUSE_SPAN) * BREATH_L / dt;
    m.blow += (lps / NORMAL_LPS - m.blow) * Math.min(1, dt / 0.05);
    // sideways shaking: a field's width per second is full shaking; it dies away in a fifth of a second
    const speed = Math.abs(p.x - m.x) / W / dt;
    m.shake = Math.max(Math.min(1, speed), m.shake * Math.exp(-dt / 0.2));
  }
  m.y = p.y; m.x = p.x; m.t = now;
  send({ t: 'mouse', tip: 0, blow: m.blow, shake: m.shake });
}

function drawMouth() {
  // the tongue as the synth has it: it glides to the finger
  const m = mouthBox = drawTube([st.tonguePos ?? tension, st.tongueH ?? bend, st.tip ?? tipOf(0), lipsOf(tiltY, purrMode()), st.flow || 0, st.swing || 0, st.oralFlow ?? st.flow ?? 0], FLESH, 1);
  font(30 * m.q(1) / px(1));
  // where to put the finger for each vowel
  for (const mark of HARP_VOWELS) {
    const v = mark[0], { x: cx, y: cy } = vowelMark(mark);
    ring(cx, cy, px(34), px(3), sky(150));
    font(40);
    text(v, cx, cy + px(13), sky(220), 'center');
  }
}

/**
 * What the browser says it adds between our samples and the speaker: base (the audio graph's own
 * buffering) + output (the device and OS) + our block, which can hold a sample up to 4 ms. Shown as
 * `lat base+out+block=total` (ms); `?` where the browser does not tell (older Safari: outputLatency).
 * Then `cpu`: the audio thread's share of its time budget (worklet.js `cpu`); near 100 % the sound crackles;
 * `max`: its longest single call that second, ms (a 128-sample call has 2.7 ms at 48 kHz).
 */
/** The debug readout alone in a page, at the bottom left (DEBUG_HOLD_MS): the last pluck, the breath, the tilt. */
function drawDebug() {
  const n = (x, d = 2) => (typeof x === 'number' && isFinite(x) ? x.toFixed(d) : '–');
  const kind = (v) => (v < 0.9 ? 'weak' : v > 1.3 ? 'strong' : 'medium');
  const lp = lastPluck, [took, reedBlow, level] = st.harpNow || [], m = mouseState;
  const lines = [];
  if (!lp) lines.push('pluck: none yet');
  else if (lp.slide) lines.push(`pluck: slide ${n(lp.slide.v)} px/ms → ${kind(lp.slide.strength)} ${n(lp.slide.strength)}`);
  else lines.push(`pluck: tap, ${n(lp.far, 0)} px in ${n(lp.ms, 0)} ms → medium`);
  if (lp) lines.push(`  shake ×${n(lp.sh)} · sent ${n(lp.sent)} ${lp.dir} · harp took ${n(took)}`);
  if (m.y !== null) lines.push(`breath: mouse ${n(m.blow)} breaths · shake ${n(m.shake)}`);
  else lines.push(`breath: pump ${n(pump.smooth * 100, 0)} cm/s → ${lastBlow === null ? 'off (own cycle)' : `${n(lastBlow)} breaths`}`);
  lines.push(`  tilt x ${n(tiltX)} → own cycle ×${n(breathOf(tiltX))} · shake ${n(shake)}`);
  lines.push(`  past the reed ${n(reedBlow)} breaths · flow ${n(st.flow, 3)} L/s · level ${n(level, 0)} dB`);
  lines.push(latencyLine());
  font(24);
  const lh = px(32), w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + px(24);
  ctx.fillStyle = `rgba(${GROUND},0.85)`;
  const top = H - lh * lines.length - px(24);   // at the bottom: the vowel marks (and "u", to turn it off) stay free
  ctx.fillRect(px(8), top, w, lh * lines.length + px(16));
  lines.forEach((l, i) => text(l, px(20), top + lh * (i + 1), ink(230)));
}

function latencyLine() {
  if (!audio) return 'audio: not started';
  const ms = (s) => (typeof s === 'number' ? (s * 1000).toFixed(1) : '?');
  // our own buffering: the 192-sample block, plus the processor's buffer when there is no worklet
  const own = (BLOCK + (scriptEngine ? SCRIPT_BUFFER : 0)) / audio.sampleRate;
  const total = (audio.baseLatency || 0) + (audio.outputLatency || 0) + own;
  const rate = ` @${audio.sampleRate / 1000}k`;
  return `lat ${ms(audio.baseLatency)}+${ms(audio.outputLatency)}+${ms(own)}=${ms(total)}${rate}${scriptEngine ? ' sp' : ''} cpu ${Math.round((st.cpu || 0) * 100)}% max ${st.peakMs || 0}`;
}

/** Band length (from the peg, one finger) that gives `t`. */
const radius = (t) => diagonal() * (REST + SPAN * t);

/**
 * Where to put one finger: rings around the peg. Melodic modes — a ring per semitone (C bright and labelled,
 * other naturals labelled, sharps faint), the sounding note lit; drums — the three zones.
 */
function drawNoteGrid() {
  const mode = MODES[st.tracks[st.selected].mode];
  const c = peg();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, panelBottom, W, H - panelBottom);
  ctx.clip();
  font(30);
  if (mode.drums) {
    let inner = 0;
    DRUM_ZONES.forEach(([upTo, name], i) => {
      const outer = radius(Math.min(upTo, 1));
      ring(c.x, c.y, (inner + outer) / 2, outer - inner, rgb(255, 150, 50, i % 2 === 0 ? 26 : 12));
      // near the inner edge (the outer zone runs off-screen); the first zone's clear of the peg
      labelRing(name, i === 0 ? px(250) : inner + px(70), rgb(255, 255, 255, 150));
      inner = outer;
    });
  } else {
    const playing = gate && fingers.size === 1 ? Math.round(midi(mode.freq(tension))) : -1;
    const lo = Math.ceil(midi(mode.freq(0)));
    const hi = Math.floor(midi(mode.freq(1)));
    for (let m = lo; m <= hi; m++) {
      const r = radius(mode.tension(440 * Math.pow(2, (m - 69) / 12)));
      const name = NOTES[m % 12];
      const natural = name.length === 1;
      if (m === playing) ring(c.x, c.y, r, px(6), rgb(255, 220, 120, 220));
      else if (name === 'C') ring(c.x, c.y, r, px(3), rgb(255, 255, 255, 110));
      else if (natural) ring(c.x, c.y, r, px(2), rgb(255, 255, 255, 45));
      else ring(c.x, c.y, r, px(1), rgb(255, 255, 255, 18));
      if (natural || m === playing) {
        const alpha = m === playing ? 255 : name === 'C' ? 200 : 110;
        labelRing(`${name}${Math.trunc(m / 12) - 1}`, r, rgb(255, 255, 255, alpha));
      }
    }
  }
  ctx.restore();
}

/** Labels a ring where it meets the left edge, away from the band; small rings at their leftmost point. */
function labelRing(s, r, color) {
  const c = peg();
  const dx = c.x - px(LABEL_X);
  const y = r > dx ? c.y - Math.sqrt(r * r - dx * dx) : c.y;
  const x = r > dx ? px(LABEL_X) : c.x - r + px(8);
  const p = plate();
  if (y - px(8) < p.y + p.h + px(30)) return; // the ring shows through the readout, its name would collide
  text(s, x, y - px(8), color);
}

function drawBrowser(entries) {
  ctx.fillStyle = rgb(16, 16, 22, 235);
  ctx.fillRect(0, panelBottom, W, H - panelBottom);
  font(36, MONO);
  text('Saved loops: tap — open, hold — delete', px(24), panelBottom + px(60), 'white');
  const first = { x: px(16), y: listTop(), w: W / 2 - px(24), h: px(ITEM_H) - px(16) };
  ctx.strokeStyle = rgb(255, 255, 255, 110);
  ctx.lineWidth = px(3);
  roundPath(first.x, first.y, first.w, first.h, px(16));
  ctx.stroke();
  roundPath(W / 2 + px(8), first.y, first.w, first.h, px(16));
  ctx.stroke();
  font(36);
  text('＋ Import file…', px(40), first.y + px(75), 'white');
  text('↓ Loop → file', W / 2 + px(32), first.y + px(75), 'white');
  if (entries.length === 0) text('Nothing saved yet', px(40), listTop() + px(ITEM_H) + px(60), 'lightgray');
  entries.forEach((entry, k) => {
    const top = listTop() + (k + 1) * px(ITEM_H);
    if (top + px(ITEM_H) > H) return;
    roundRect({ x: px(16), y: top, w: W - px(32), h: px(ITEM_H) - px(16) }, rgb(42, 42, 52));
    font(40);
    text(entry.title, px(40), top + px(52), 'white');
    font(30);
    text(entry.summary, px(40), top + px(98), rgb(255, 255, 255, 170));
  });
}

function drawToast() {
  if (!toastText || performance.now() > toastUntil) {
    toastText = null;
    return;
  }
  font(38);
  const w = ctx.measureText(toastText).width;
  const h = px(38) * 1.2;
  const r = { x: (W - w) / 2 - px(36), y: H * 0.84, w: w + px(72), h: h + px(36) };
  roundRect(r, rgb(60, 60, 72, 240), r.h / 2);
  text(toastText, W / 2, r.y + px(18) + px(38) * 0.95, 'white', 'center');
}

/** Before the first tap: browsers start sound only from a gesture. */
function drawStart() {
  ctx.fillStyle = rgb(...GROUND, LIGHT ? 190 : 215);
  ctx.fillRect(0, panelBottom, W, H - panelBottom);
  if (SOLO) return; // the page writes its own words over the canvas
  font(64);
  text('Tap to start', W / 2, H * (harpMode() ? 0.36 : 0.48), 'white', 'center');
  font(34);
  // track 1 starts as the jaw harp, so that is what the first screen explains; the band is one button away
  const lines = harpMode()
    ? ['A jaw harp. Sound on.', '',
      'Tap to pluck it.',
      'Slide your finger: it is the tongue.',
      'Lay the phone flat to open the lips,',
      'stand it up to close them.',
      'Tilt left or right for less or more breath.',
      'Shake it sideways to flick the tongue tip.', '',
      'The sound button: other harps, and basses,',
      'drums and leads played on a rubber band.']
    : ['Stretch and bend the band with your fingers,', 'tilt and shake the phone. Sound on.'];
  lines.forEach((s, i) => text(s, W / 2, H * (harpMode() ? 0.36 : 0.48) + px(80) + i * px(48), rgb(255, 255, 255, i === 0 ? 220 : 170), 'center'));
}

/** The tilt axes and the layout assume portrait. */
function drawUpright() {
  ctx.fillStyle = rgb(...GROUND, 235);
  ctx.fillRect(0, 0, W, H);
  font(44);
  text(TEXT.upright, W / 2, H / 2, ink(255), 'center');
}

function drawPanel() {
  const pulse = performance.now() % 600 < 300;
  st.tracks.forEach((tr, i) => {
    const r = cells[i];
    let color;
    if (tr.recording || st.countingIn === i || st.armed === i) color = pulse ? rgb(200, 40, 40) : rgb(140, 30, 30);
    else if (!tr.hasContent) color = rgb(42, 42, 52);
    else if (tr.muted) color = rgb(30, 30, 34);
    else color = dim(TRACK_COLORS[i]);
    roundRect(r, color);
    if (tr.level > 0) {
      ctx.fillStyle = rgb(255, 255, 255, 140);
      ctx.fillRect(r.x + px(10), r.y + r.h - px(16), (r.w - px(20)) * tr.level, px(8));
    }
    if (i === st.selected) {
      ctx.strokeStyle = 'white';
      ctx.lineWidth = px(5);
      roundPath(r.x, r.y, r.w, r.h, px(16));
      ctx.stroke();
    }
    let state;
    if (tr.recording) state = '● rec';
    else if (st.countingIn === i) state = 'count-in';
    else if (st.armed === i) state = 'waiting';
    else if (!tr.hasContent) state = 'empty';
    else if (tr.muted) state = 'muted';
    else state = 'playing';
    font(34);
    text(`${i + 1} ${MODES[tr.mode].short}`, r.x + r.w / 2, r.y + r.h * 0.4, 'white', 'center');
    font(28);
    text(state, r.x + r.w / 2, r.y + r.h * 0.72, 'white', 'center');
  });

  // metronome ticking: four beat cells, the current one lit; otherwise the loop's progress
  ctx.fillStyle = rgb(42, 42, 52);
  ctx.fillRect(progress.x, progress.y, progress.w, progress.h);
  const loopLen = st.loopLen;
  const bar = st.barBlocks;
  const beat = bar > 0 ? Math.trunc((st.clickBlocks % bar) * 4 / bar) : -1;
  if (beat >= 0) {
    const cw = progress.w / 4;
    ctx.fillStyle = beat === 0 ? rgb(255, 210, 80) : rgb(90, 160, 255);
    ctx.fillRect(progress.x + beat * cw + px(4), progress.y, cw - px(8), progress.h);
  } else if (loopLen > 0) {
    ctx.fillStyle = rgb(90, 160, 255);
    ctx.fillRect(progress.x, progress.y, progress.w * st.pos / loopLen, progress.h);
    // a take in progress: what it has recorded so far is red, bar after bar
    if (st.tracks.some((t) => t.recording)) {
      ctx.fillStyle = rgb(230, 60, 60);
      const from = st.recStart, n = Math.min(st.recCount, loopLen);
      const span = (a, b) => ctx.fillRect(progress.x + progress.w * a / loopLen, progress.y, progress.w * (b - a) / loopLen, progress.h);
      if (from + n <= loopLen) span(from, from + n);
      else { span(from, loopLen); span(0, from + n - loopLen); }
    }
    // bar lines, so the loop reads as bars of the metronome's grid
    ctx.fillStyle = BG;
    const bars = Math.trunc(st.loopBeats / 4);
    for (let b = 1; b < bars; b++) {
      const x = progress.x + progress.w * b / bars;
      ctx.fillRect(x - px(3), progress.y, px(6), progress.h);
    }
  }

  const selected = st.tracks[st.selected];
  const firstTake = loopLen === 0 && selected.recording;
  const counting = st.countingIn === st.selected;
  const waiting = st.armed === st.selected;
  roundRect(recButton, selected.recording || counting || waiting ? rgb(170, 40, 40) : rgb(60, 60, 72));
  font(38);
  let recText;
  if (counting) recText = `Count-in… ${4 - beat}`;
  else if (waiting) {
    // beats left to the bar line the take starts on
    const left = (st.armedAt - st.pos + loopLen) % loopLen;
    recText = `● Rec in ${Math.max(1, Math.ceil(left / (loopLen / st.loopBeats)))}`;
  }
  else if (firstTake && bar > 0) recText = `■ Stop · bar ${Math.trunc(st.recCount / bar) + 1}`;
  else if (firstTake) recText = `■ Stop · ${(st.recCount / blocksPerSecond).toFixed(1)} s`;
  else if (selected.recording) recText = '■ Stop';
  else if (loopLen === 0) recText = '● Rec';
  else recText = `● Rec · ${(loopLen / blocksPerSecond).toFixed(1)} s`;
  buttonText(recText, recButton);

  // tempo: any time but while a take is recorded or waited for; the metronome toggles any time
  roundRect(slowerButton, rgb(60, 60, 72));
  roundRect(fasterButton, rgb(60, 60, 72));
  const tempoColor = st.barBlocks === 0 && st.armed < 0 && !st.tracks.some((t) => t.recording) ? 'white' : rgb(255, 255, 255, 110);
  buttonText('−', slowerButton, tempoColor);
  buttonText('+', fasterButton, tempoColor);
  roundRect(tempoButton, st.metronome ? rgb(90, 80, 30) : rgb(60, 60, 72));
  buttonText(st.metronome ? `♩ ${st.bpm}` : '♩ off', tempoButton);

  roundRect(modeButton, rgb(60, 60, 72));
  buttonText(`${MODES[selected.mode].title} ▸`, modeButton);

  roundRect(saveButton, rgb(60, 60, 72));
  roundRect(openButton, rgb(60, 60, 72));
  buttonText('Save', saveButton);
  buttonText(browser ? 'Close' : 'Open…', openButton);
  roundRect(gridButton, grid ? rgb(90, 80, 30) : rgb(60, 60, 72));
  buttonText(grid ? 'Grid 1/16' : 'Grid off', gridButton);
}

/** Replays each audible track's recorded shapes at the playhead: the band as held, a burst at each drum hit. */
function drawGhosts() {
  const len = st.loopLen;
  if (len === 0) return;
  const now = (st.pos - 1 + len) % len; // the block being heard
  const lookBack = Math.min(len, Math.trunc(BURST_S * blocksPerSecond));
  st.tracks.forEach((tr, ti) => {
    const f = trackFrames[ti];
    if (!tr.hasContent || tr.muted || tr.recording || !f || f.length < len * Frame.SIZE) return;
    // a jaw harp track's mouth, finger and plucks belong to the mouth's field: with another sound selected
    // they would lie over its band or drum zones
    // a handpan track lights its notes over the pan, and only there; a jaw harp's mouth is not drawn over the pan
    // a saber track likewise lights the blade only over the blade
    const isPan = MODES[tr.mode].reed === 'pan', field = fieldOf(MODES[tr.mode]);
    if (tr.harp && (!harpMode() || field !== fieldOf(MODES[st.tracks[st.selected].mode]))) return;
    const color = TRACK_COLORS[ti];
    const o = now * Frame.SIZE;
    if (tr.harp && field === 'mouth') drawTube(tr.harp, color, GHOST_ALPHA); // a jaw harp track: its mouth moves as it plays
    if (f[o + Frame.GATE] > 0.5) {
      const pts = ghostShape(f, o);
      // a jaw harp track has one point: the finger that was the tongue
      if (pts.length === 1) circle(pts[0].x, pts[0].y, px(60), rgb(...color, 255 * GHOST_ALPHA * 0.6));
      else drawBand(pts, f[o + Frame.TENSION], color, GHOST_ALPHA);
    }
    for (let k = 0; k < lookBack; k++) {
      const e = ((now - k + len) % len) * Frame.SIZE;
      if (f[e + Frame.EVENT] !== Frame.EV_HIT) continue;
      // the struck note glows as under a finger (the tune carries the note: (note + spot) / 9)
      if (isPan) { const nt = Math.min(PAN_NOTES.length - 1, Math.floor(f[e + Frame.EV_A] * PAN_NOTES.length)); panLit[nt] = Math.max(panLit[nt], performance.now() - 1000 * k / blocksPerSecond); }
      const p = 1 - k / blocksPerSecond / BURST_S;
      circle(f[e + Frame.EV_X] * W, f[e + Frame.EV_Y] * H, px(40) + px(120) * (1 - p), rgb(...color, 255 * p * GHOST_ALPHA));
    }
  });
}

function ghostShape(f, o) {
  const n = Math.min(f[o + Frame.COUNT], Frame.MAX_PTS);
  const pts = [];
  for (let i = 0; i < n; i++) pts.push({ x: f[o + Frame.PTS + 2 * i] * W, y: f[o + Frame.PTS + 2 * i + 1] * H });
  return pts;
}

/** Smooth curve through the points; thinner as it stretches, like real rubber. */
function drawBand(pts, t, [r, g, b], alpha = 1) {
  if (pts.length < 2) return;
  ctx.strokeStyle = rgb(r, g, b, alpha * 255);
  ctx.lineWidth = px(36) * (1 - 0.75 * t);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const a = pts[0], z = pts[pts.length - 1];
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.lineTo(z.x, z.y);
  ctx.stroke();
}

// ---- frame loop: redraw only while something moves (as on iOS: an idle redraw costs battery) ----

let dirty = true;
let busyLastFrame = false;
let shown = [0, 0, 0, 0, 0, 0, 0];

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  mouseExtras(now);
  const busy = fingers.size > 0 || gate || st.countingIn >= 0 || st.barBlocks > 0 || st.loopLen > 0 ||
    st.tracks.some((t) => t.recording) || (toastText !== null && now < toastUntil + 100) ||
    (harpMode() && st.swing > 0.03) || // the jaw harp's reed is still swinging
    (panMode() && now - Math.max(...panLit) < 700) || // a struck note's glow is fading
    (saberMode() && st.saber && st.saber[0] > 0) || // a lit blade glows and flickers
    (SOLO && DEBUG); // the debug readout's numbers change all the time
  // the jaw harp's breath arrow moves by itself
  const live = [clamp(tiltX + aimNow, -1, 1), tiltY, shake, harpMode() ? st.flow || 0 : 0,
    harpMode() ? 3 * (st.tonguePos || 0) : 0, harpMode() ? 3 * (st.tongueH || 0) : 0, harpMode() ? 2 * (st.tip || 0) : 0];
  const moved = live.some((v, i) => Math.abs(v - shown[i]) > 0.03);
  if (busy || busyLastFrame || dirty || moved) {
    draw();
    shown = live;
    dirty = false;
  }
  busyLastFrame = busy;
}

/**
 * ?test=sound: runs the `npm test` sound check (soundcheck.js) on this browser's main thread and shows
 * the rows. A FAIL on a phone where the desktop passes means that browser computes the synth differently.
 */
let testLines = null;
if (new URLSearchParams(location.search).get('test') === 'sound') {
  testLines = ['running the sound check…'];
  setTimeout(async () => {
    try {
      const { soundcheck, format } = await import('./soundcheck.js');
      const t0 = performance.now();
      const rows = soundcheck();
      testLines = [`${rows.filter((r) => !r.ok).length} failed, ${Math.round(performance.now() - t0)} ms`, ...rows.map(format)];
    } catch (e) {
      testLines = [`sound check failed: ${e && e.message ? e.message : e}`];
    }
    dirty = true;
  }, 300);
}

function drawTest() {
  ctx.fillStyle = rgb(16, 16, 22, 245);
  ctx.fillRect(0, 0, W, H);
  font(24, MONO);
  testLines.forEach((s, i) => text(s, px(16), px(80) + i * px(40), s.startsWith('FAIL') ? rgb(255, 120, 100) : 'white'));
}

/**
 * Full screen: a button in the bottom right corner, as on arpadeboca.es's jaw harp page (owner, 2026-11-27). In full
 * screen the orientation is locked as it was: the instruments are played by tilting the phone, and the screen must
 * not turn (`screen.orientation.lock` works only in full screen, on Android). Where the page cannot go full screen
 * (iPhone) there is no button: the app already fills the window. Alone in a page the page has its own.
 * On an iPad (APPLE) the button does not go full screen: Safari takes
 * quick taps in full screen for typing on a fake keyboard (anti-phishing) and stops the play with "you are typing
 * in full screen", the sound stuttering (owner, 2026-11-27, screenshot); an instrument is all quick taps. Nor
 * can it lock the orientation. It says instead how to open Rezina from the Home Screen, full screen of itself
 * (manifest `display: fullscreen`); opened that way there is no button.
 */
const HOME_APP = navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
if (!SOLO && !HOME_APP && document.documentElement.requestFullscreen) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.style.cssText = 'position:fixed;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));z-index:2;'
    + 'width:44px;height:44px;display:grid;place-items:center;padding:0;cursor:pointer;border:1px solid #3a3a48;border-radius:12px;'
    + 'background:rgba(16,16,22,.75);color:#ccc;touch-action:manipulation';
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path class="fs-in" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path class="fs-out" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  const show = () => {
    const on = !!document.fullscreenElement;
    btn.querySelector('.fs-in').style.display = on ? 'none' : '';
    btn.querySelector('.fs-out').style.display = on ? '' : 'none';
    btn.title = btn.ariaLabel = on ? 'Exit full screen' : 'Full screen';
  };
  btn.addEventListener('click', async () => {
    btn.blur(); // the keys stay the app's: a focused button would take Space
    if (APPLE) return void toast('Full screen: Share → Add to Home Screen, then open Rezina from there');
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {});
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.(screen.orientation.type).catch(() => {});
    } catch { toast('Full screen is not allowed here'); }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) screen.orientation?.unlock?.(); show(); });
  show();
  document.body.appendChild(btn);
}

window.addEventListener('resize', layout);
layout();
requestAnimationFrame(frame);

if (!SOLO && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
