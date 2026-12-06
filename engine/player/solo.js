// One sound alone in a page: the jaw harp (arpadeboca.es, pocket-instruments, the store app), the saber, the handpan,
// the whip, the harp, the didgeridoo… No panel, no loop, no keys, no saved sessions: the page writes its own words.
// Until 2026-12-06 this was Rezina's app.js with `data-solo` on its canvas.
//
//   <div id="stage"><canvas></canvas></div>          a box of the page's own size, `position: relative`
//   import { mount } from '…/engine/player/solo.js';
//   const player = mount(canvas, { sound: 'harp', harp: { f0: 65.6, blown: true, brake: false } });
//   canvas.addEventListener('instrument-start', (e) => e.detail.audio /* AudioContext */ && e.detail.output /* its node */);
//   player.setHarp({ f0: 98, reed: 'titan', blown: true });   // any time
//
// - `sound`: 'harp' (the jaw harp) or a harp-kind sound's link name as in Rezina's `?sound=` (`harp-saber`, `harp-pan`,
//   `harp-whip`, `harp-strings`, `harp-didj`…); anything else is the jaw harp.
// - `harp` (the jaw harp only): a note in Hz (20–200), the blown kind (`blown`), `brake: false` if breathing in is not
//   to damp it (`'out'`: the other way round), a reed name from REEDS in jawharp-data.js or none.
// - The first tap anywhere in the box starts the sound (browsers allow it only from a gesture); until then the canvas
//   is veiled. Events on the canvas: `instrument-start` (`detail`: `{ audio, output }`, the AudioContext and the node
//   that feeds its destination, e.g. to record a clip), `instrument-fail` (this browser cannot play it).
// - The theme: `data-theme="light"` or `"dark"` on the canvas, changeable at any time; the ground is the box's colour.
// - The canvas takes the box's height; the mouth keeps its picture's shape (1080 × 1235), so give the box that shape
//   and nothing is left empty; the other fields take a phone-shaped column. The whole box takes fingers: a finger
//   beside the canvas counts at its nearest edge.
// - A finger (or the mouse button) held still on the vowel mark "u" for 10 s switches a debug readout on and off.
import { MODES } from '../synth.js';
import {
  S, send, px, rgb, ink, circle, toast, drawToast, applyTheme, acceptState, liveSignature, fieldOf, panMode,
} from './stage.js';
import { askMotionOnLift } from './motion.js';
import { startAudio, sendLatency, keepAwake } from './audio.js';
import { hoverPush } from './pluck.js';
import { liftForDebug, drawDebug } from './debug.js';
import { mouseExtras } from './mouth.js';
import { pressLater } from './pan.js';
import { sendLive, fieldLive, fieldDown, fieldMove, drawField, fieldBusy } from './field.js';

/** Height of the harp alone, in widths: the mouth's picture with its margins (MOUTH: 40 + 1194.5 of 1080). */
const SOLO_ASPECT = 1235 / 1080;
const JAW_HARP_ID = MODES.find((m) => m.name === 'JAW_HARP').id;
const slug = (m) => m.name.toLowerCase().replace(/_/g, '-');

export function mount(canvas, { sound = 'harp', harp = null } = {}) {
  if (S.canvas) throw new Error('one instrument per page');
  const ctx = canvas.getContext('2d');
  Object.assign(S, { SOLO: true, canvas, ctx, panelBottom: 0 });
  const found = MODES.find((m) => m.harp && slug(m) === sound);
  const soloMode = sound === 'harp' || !found ? JAW_HARP_ID : found.id;
  S.st.tracks[0].mode = soloMode;
  const mouthAlone = fieldOf(MODES[soloMode]) === 'mouth';
  let soloHarp = harp;
  applyTheme();
  new MutationObserver(() => { applyTheme(); S.dirty = true; }).observe(canvas, { attributes: true, attributeFilter: ['data-theme'] });

  // ---- layout: the canvas in the middle of its box ----
  const box = canvas.parentElement;
  function layout() {
    const b = box.getBoundingClientRect();
    // the mouth has its picture's own shape, as large as the box allows: a tall box (a phone upright in full screen)
    // leaves bands above and below, a wide one bands either side; the other fields take a phone-shaped column
    let H = Math.round(b.height);
    if (mouthAlone) H = Math.min(H, Math.round(b.width * SOLO_ASPECT));
    const W = Math.min(Math.round(b.width), Math.round(mouthAlone ? H / SOLO_ASPECT : H * 0.6));
    canvas.style.marginTop = `${Math.max(0, Math.round((b.height - H) / 2))}px`;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Object.assign(S, { W, H, dpr, scale: W / 1080, dirty: true });
  }

  /**
   * The fingers are shown over the whole box, margins included (owner, 2026-11-26: a tap above the picture must
   * show where it landed, even though the tongue takes only the nearest edge): a layer of round marks over the box,
   * kept in step with the fingers on every frame drawn.
   */
  let dotLayer = null;
  function drawFingerDots() {
    if (!dotLayer) {
      dotLayer = document.createElement('div');
      dotLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1';
      box.appendChild(dotLayer);
    }
    const b = box.getBoundingClientRect(), c = canvas.getBoundingClientRect(), r = px(90), list = [...S.fingers.values()];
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

  // ---- touches: the whole box listens; a finger beside the canvas counts at its nearest edge ----
  const pointer = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const ownControl = (e) => e.target !== canvas && e.target.closest?.('button, a, select, input, label');
  box.addEventListener('pointerdown', (e) => {
    if (ownControl(e)) return;
    e.preventDefault();
    if (!S.audio) return void start();
    if (S.audio.state !== 'running') S.audio.resume(); // iOS: after a call or the lock screen
    const p = pointer(e);
    box.setPointerCapture(e.pointerId);
    p.mouse = e.pointerType === 'mouse';
    p.type = e.pointerType;
    p.downAt = performance.now();
    p.w = e.width; p.h = e.height;
    if (panMode()) pressLater(e.pointerId, p, sendLive);   // starts damping if still down
    S.fingers.set(e.pointerId, p);
    fieldLive();
    fieldDown(e, p);
  });
  box.addEventListener('pointermove', (e) => {
    const f = S.fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType === 'mouse') { const q = pointer(e); hoverPush(e.timeStamp, q.x, q.y); }
      return;
    }
    const was = f.x;
    Object.assign(f, pointer(e));
    f.w = e.width; f.h = e.height;
    fieldMove(e, f, was);
    fieldLive();
  });
  const lift = (e) => {
    liftForDebug(e.pointerId);
    if (S.fingers.delete(e.pointerId)) fieldLive();
    S.dirty = true;
  };
  box.addEventListener('pointerup', lift);
  box.addEventListener('pointercancel', lift);
  box.addEventListener('contextmenu', (e) => { if (!ownControl(e)) e.preventDefault(); });
  box.addEventListener('mousedown', (e) => { if (e.button === 1 && !ownControl(e)) e.preventDefault(); }); // no autoscroll: the middle button plucks softly
  askMotionOnLift(box);

  // ---- start, pause ----
  async function start() {
    const ok = await startAudio((e) => { if (e.data.t === 'state') acceptState(e.data); });
    if (!ok) {
      canvas.dispatchEvent(new Event('instrument-fail'));
      return toast('This browser cannot play the synth');
    }
    sendLatency();
    setInterval(sendLatency, 2000); // outputLatency settles after start and changes with headphones
    keepAwake();
    send({ t: 'metronome', on: false });
    if (soloMode !== JAW_HARP_ID) send({ t: 'mode', i: 0, mode: soloMode });
    if (soloHarp) send({ t: 'harp', ...soloHarp });
    canvas.dispatchEvent(new CustomEvent('instrument-start', { detail: { audio: S.audio, output: S.node.sp || S.node } }));
  }
  document.addEventListener('visibilitychange', () => {
    if (!S.audio) return;
    if (document.hidden) {
      // like Android onPause: the sound stops, fingers are gone
      S.fingers.clear();
      fieldLive();
      S.audio.suspend();
    } else {
      S.audio.resume();
      keepAwake();
      S.dirty = true;
    }
  });

  // ---- drawing: only while something moves ----
  function draw() {
    // set at every drawing: Chrome on Android drops a hidden page's canvas and gives it back reset (owner, 2026-12-04)
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.fillStyle = `rgb(${S.GROUND})`;
    ctx.fillRect(0, 0, S.W, S.H);
    drawField();
    drawFingerDots();   // over the whole box, not only the canvas
    if (S.DEBUG) drawDebug();
    else for (const p of S.fingers.values()) circle(p.x, p.y, px(90), ink(70));
    drawToast();
    if (!S.audio) {   // before the first tap: the page's own words lie over this veil
      ctx.fillStyle = rgb(...S.GROUND, S.LIGHT ? 190 : 215);
      ctx.fillRect(0, 0, S.W, S.H);
    }
  }
  let busyLastFrame = false, shown = [0, 0, 0, 0, 0, 0, 0];
  canvas.addEventListener('contextrestored', () => { S.dirty = true; });
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now(), st = S.st;
    mouseExtras(now);
    const busy = S.fingers.size > 0 || S.gate || st.countingIn >= 0 || st.barBlocks > 0 || st.loopLen > 0 ||
      (S.toastText !== null && now < S.toastUntil + 100) || fieldBusy(now) ||
      S.DEBUG; // the debug readout's numbers change all the time
    const live = liveSignature();
    const moved = live.some((v, i) => Math.abs(v - shown[i]) > 0.03);
    if (busy || busyLastFrame || S.dirty || moved) {
      draw();
      shown = live;
      S.dirty = false;
    }
    busyLastFrame = busy;
  }
  window.addEventListener('resize', layout);
  layout();
  requestAnimationFrame(frame);

  return {
    /** Another jaw harp: { f0, blown, brake, reed } (see above); kept for the start if the sound is not on yet. */
    setHarp(h) {
      soloHarp = h;
      send({ t: 'harp', ...h });
    },
  };
}
