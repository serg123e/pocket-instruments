// The whip's field, seen from the side: shoulder, arm, handle, the lash, a flash at a crack. Moved out of Rezina's
// app.js (2026-12-06); the whip itself (the chain of masses) is ../whip.js.
import { BLOCK } from '../synth.js';
import { WHIP, Whip } from '../whip.js';
import { S, px, ink, font, text, circle } from './stage.js';

/**
 * The whip, seen from the side across its swing: the shoulder, the arm, the handle and the lash thinning to the tip,
 * the ground under them; a crack flashes at the tip, a snap a little. A finger on the screen is the hand.
 */
export const WHIP_FLASH_MS = 220;
export let whipFlash = { at: -1e9, x: 0, y: 0, big: false, seen: 0, snaps: 0 };
export const whipMoving = () => !!S.st.whip && S.st.whip[0] > 0.3;
/** Where the shoulder is drawn and how many px a metre is: the whole reach (arm, handle, lash) fits round it. */
export function whipView() {
  const top = S.SOLO ? px(40) : S.below() + px(30), bottom = S.H - px(40);
  const reach = WHIP.armM + WHIP.handleM + WHIP.lashM;
  const s = Math.min(S.W / (2 * reach + 0.4), (bottom - top) / (reach + WHIP.shoulderM + 0.3));
  return { x: S.W / 2, y: top + (reach + 0.1) * s, s };
}
/** The lash at rest, for the screen before the sound starts (the audio thread sends the live one): one block of a Whip of our own. */
let restWhip = null;
export function whipAtRest() {
  if (!restWhip) {
    const w = new Whip(48000), l = new Float32Array(BLOCK), r = new Float32Array(BLOCK);
    w.render(l, r, BLOCK, { active: true, rot: [0, 0, 0] }, 0);
    restWhip = w.whipPts;
  }
  return restWhip;
}
export function drawWhip() {
  S.mouthBox = null;
  const v = whipView(), pts = S.st.whipPts || whipAtRest(), wh = S.st.whip, now = performance.now();
  const X = (i) => v.x + pts[2 * i] * v.s, Y = (i) => v.y - pts[2 * i + 1] * v.s;
  S.ctx.save();
  S.ctx.lineCap = 'round'; S.ctx.lineJoin = 'round';
  S.ctx.strokeStyle = ink(60); S.ctx.lineWidth = px(3);
  S.ctx.beginPath(); S.ctx.moveTo(px(20), v.y + WHIP.shoulderM * v.s); S.ctx.lineTo(S.W - px(20), v.y + WHIP.shoulderM * v.s); S.ctx.stroke();
  circle(v.x, v.y, px(14), ink(90));
  if (pts && pts.length >= 6) {
    const n = pts.length / 2;
    S.ctx.strokeStyle = ink(70); S.ctx.lineWidth = px(10);
    S.ctx.beginPath(); S.ctx.moveTo(v.x, v.y); S.ctx.lineTo(X(0), Y(0)); S.ctx.stroke();      // the arm
    S.ctx.strokeStyle = S.LIGHT ? 'rgb(70,40,20)' : 'rgb(120,74,40)'; S.ctx.lineWidth = px(16);
    S.ctx.beginPath(); S.ctx.moveTo(X(0), Y(0)); S.ctx.lineTo(X(1), Y(1)); S.ctx.stroke();     // the handle
    for (let i = 1; i < n - 1; i++) {                                                  // the lash, thinner to the tip
      const u = (i - 1) / (n - 2);
      S.ctx.strokeStyle = u > 0.93 ? ink(200) : S.LIGHT ? 'rgb(110,66,34)' : 'rgb(176,120,72)';
      S.ctx.lineWidth = px(2 + 9 * (1 - u));
      S.ctx.beginPath(); S.ctx.moveTo(X(i), Y(i)); S.ctx.lineTo(X(i + 1), Y(i + 1)); S.ctx.stroke();
    }
    // a new crack or snap: a flash where the tip is
    if (wh && (wh[2] > whipFlash.seen || wh[4] > whipFlash.snaps)) whipFlash = { at: now, x: X(n - 1), y: Y(n - 1), big: wh[2] > whipFlash.seen, seen: wh[2], snaps: wh[4] };
  }
  const age = now - whipFlash.at;
  if (age < WHIP_FLASH_MS) {
    const k = 1 - age / WHIP_FLASH_MS, r = px(whipFlash.big ? 140 : 50) * (0.4 + 0.6 * (1 - k));
    S.ctx.strokeStyle = `rgba(255,240,190,${k})`; S.ctx.lineWidth = px(whipFlash.big ? 5 : 3);
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * 2 * Math.PI;
      S.ctx.beginPath(); S.ctx.moveTo(whipFlash.x + Math.cos(a) * r * 0.3, whipFlash.y + Math.sin(a) * r * 0.3); S.ctx.lineTo(whipFlash.x + Math.cos(a) * r, whipFlash.y + Math.sin(a) * r); S.ctx.stroke();
    }
  }
  S.ctx.restore();
  if (!wh || (wh[2] === 0 && wh[4] === 0)) { font(34); text('hold the phone as a handle: swing, then stop short', S.W / 2, v.y + (WHIP.shoulderM + 0.15) * v.s - px(60), ink(150), 'center'); }
}
