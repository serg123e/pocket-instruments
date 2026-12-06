// The jaw harp's field: the mouth cut lengthwise (also the didgeridoo's and the purr's), the vowel marks, and what a
// mouse does outside it. Moved out of Rezina's app.js (2026-12-06).
import { diameters, velumOf, lipsOf, throatOf, tipOf, TRACT_N } from '../jawharp.js';
import { S, send, px, clamp, rgb, ink, sky, font, text, circle, ring, harpMode, purrMode, harpField } from './stage.js';
import { shownPluck, PULL_SHOW_MS, PULL_LET_MS } from './pluck.js';

/** Vowels on the jaw harp's field: [letter, tongue forward, tongue up], as on the Arpa virtual page. */
export const HARP_VOWELS = [['i', 0.975, 1.0], ['e', 0.9, 0.825], ['a', 0.025, 0.975], ['o', 0.575, 1.0], ['u', 0.475, 1.0]];
const mouthD = new Float64Array(TRACT_N);
/** Where a vowel's mark is drawn on the canvas. */
export function vowelMark([, vx, vy]) {
  const f = harpField();
  return { x: clamp(vx * S.W, px(50), S.W - px(50)), y: f.bottom - vy * (f.bottom - f.top) };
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
export const MOUTH = {
  left: 70, right: 158, top: 390, throatStep: 67.5, throatW: 50.5, rx: 296, ry: 272, mouthH: 55, jaw: 1.5, smooth: 3,
  stroke: 8, noseH: 224, bone: 24, noseTip: 70, velumLen: 0.73, velumW: 16, velumUp: -8, velumDown: 58, padX: 0.28,
  padY: 0.15, tooth: 68, toothW: 16, lip: 20, arm: 11, reed: 46, reedGap: 40,
};
export function drawTube([tp, th, tip, lips, flow, swing = 0, oral = flow], [cr, cg, cb], alpha) {
  const f = harpField(), M = MOUTH;
  diameters(tp, th, lips, mouthD, tip);
  // on a short screen the whole figure shrinks to fit between the readout and the bottom edge
  const tall = M.top + M.ry + THROAT_N * M.throatStep + 60;
  const k = Math.min(1, (f.bottom + px(60) - f.top) / px(tall)), q = (v) => px(v) * k;
  const turnN = TURN_END - THROAT_N, mouthN = TRACT_N - TURN_END;
  const xL = q(M.left), xR = S.W - q(M.right), Rx = q(M.rx), Ry = q(M.ry);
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
  const line = (pts, on = false) => pts.forEach(([x, y], i) => (i || on ? S.ctx.lineTo(x, y) : S.ctx.moveTo(x, y)));
  const xNose = xR + q(26), yRoof = yTop - q(M.noseH), yFloor = yTop - bone;
  // behind the nose the throat's back wall comes forward (the pad the soft palate shuts against)
  const xPad = xL + M.padX * Rx, yPad = yTop - M.padY * Ry;
  S.ctx.lineCap = 'round'; S.ctx.lineJoin = 'round';

  // air: the nose with the space behind the soft palate (it lights up when the palate lets air in), then the throat and mouth
  S.ctx.fillStyle = rgb(cr, cg, cb, (12 + 32 * velum) * alpha * (S.LIGHT ? 1.6 : 1));
  S.ctx.beginPath();
  S.ctx.moveTo(xPad, yRoof); S.ctx.lineTo(xNose, yRoof); S.ctx.lineTo(xNose, yFloor); S.ctx.lineTo(cx, yFloor); S.ctx.lineTo(cx, yTop);
  S.ctx.ellipse(cx, cy, Rx, Ry, 0, -Math.PI / 2, Math.PI, true);
  S.ctx.lineTo(xL, yTop + 0.3 * Ry); S.ctx.quadraticCurveTo(xL, yPad, xPad, yPad);
  S.ctx.closePath(); S.ctx.fill();
  S.ctx.fillStyle = rgb(cr, cg, cb, 34 * alpha * (S.LIGHT ? 1.6 : 1));
  // (both walls go down to the throat's lower end, where the grey outlines end)
  S.ctx.beginPath(); S.ctx.moveTo(xL, yBot); line(outer, true); line([...inner].reverse(), true); S.ctx.lineTo(inner[0][0], yBot); S.ctx.closePath(); S.ctx.fill();

  // the tongue: from the moving wall down to the jaw
  const from = THROAT_N + 2, to = TRACT_N - 4;
  S.ctx.fillStyle = rgb(cr, cg, cb, 60 * alpha * (S.LIGHT ? 1.5 : 1));
  // (its underside: from behind the lower teeth down to the floor of the mouth and back up to the root)
  const lowAt = inner[TRACT_N - 1][1];
  S.ctx.beginPath(); line(inner.slice(from, to + 1));
  S.ctx.lineTo(inner[to][0], lowAt + q(20));
  S.ctx.bezierCurveTo(inner[to][0] - q(40), yJaw, inner[from][0] + q(120), yJaw + q(40), inner[from][0], inner[from][1]);
  S.ctx.closePath(); S.ctx.fill();
  S.ctx.strokeStyle = rgb(cr, cg, cb, 230 * alpha); S.ctx.lineWidth = q(M.stroke);
  S.ctx.beginPath(); S.ctx.moveTo(inner[0][0], yBot); line(inner, true); S.ctx.stroke();

  // bone and wall: the back of the throat with its pad, the roof of the nose, the tip of the nose, the hard palate
  const xTeeth = outer[TRACT_N - 3][0];
  S.ctx.strokeStyle = ink(120 * alpha); S.ctx.lineWidth = q(5);
  S.ctx.beginPath();
  S.ctx.moveTo(xL, yBot); S.ctx.lineTo(xL, yTop + 0.3 * Ry); S.ctx.quadraticCurveTo(xL, yPad, xPad, yPad); S.ctx.lineTo(xPad, yRoof); S.ctx.lineTo(xNose, yRoof);
  S.ctx.quadraticCurveTo(xNose + q(M.noseTip), yRoof + q(M.noseH) * 0.75, xNose + q(8), yFloor - q(14)); // the nostril stays open below it
  S.ctx.stroke();
  S.ctx.fillStyle = ink(110 * alpha);
  S.ctx.fillRect(cx, yFloor, xTeeth - cx, bone);
  const tw = q(M.toothW);
  // the upper jaw's ridge that holds the front teeth, and the lower jaw: seen in the cut, a rounded wedge
  // with the teeth on top and the chin in front; it goes down with the lower lip as the mouth opens
  S.ctx.beginPath();
  S.ctx.moveTo(xTeeth - q(46), yTop); S.ctx.lineTo(xTeeth + tw / 2 + q(4), yTop + q(10));
  S.ctx.quadraticCurveTo(xTeeth + tw / 2 + q(16), yFloor, xTeeth - q(10), yFloor); S.ctx.closePath(); S.ctx.fill();
  S.ctx.fillStyle = ink(80 * alpha);
  S.ctx.beginPath();
  S.ctx.moveTo(xTeeth - tw / 2 - q(8), low + q(2)); S.ctx.lineTo(xTeeth + tw / 2 + q(6), low + q(2));
  S.ctx.quadraticCurveTo(xTeeth + q(46), low + q(70), xTeeth + q(40), low + q(150));
  S.ctx.quadraticCurveTo(xTeeth + q(20), low + q(196), xTeeth - q(60), low + q(186));
  S.ctx.quadraticCurveTo(xTeeth - q(170), low + q(170), xTeeth - q(150), low + q(120));
  S.ctx.quadraticCurveTo(xTeeth - q(60), low + q(110), xTeeth - tw / 2 - q(8), low + q(2));
  S.ctx.fill();
  // the face from the nose down: upper lip, lower lip, chin, the underside of the jaw and the front of the neck
  const xLip = xR + q(6), yChin = low + q(170), yUnder = Math.max(low + q(236), yJaw + q(70)), xNeck = xL + q(M.throatW) * 2.2 + q(150);
  // The lips are what opens and closes: they slide over the teeth, toward the harp's frame and away from it.
  const lipR = q(M.lip) * 1.6, parted = Math.min(low - yTop + q(40), Math.max(q(10), (0.4 + 3.2 * lips) * q(M.mouthH) * 0.9));
  const mouthMid = (yTop + low) / 2, yUpper = mouthMid - parted / 2 - lipR, yLower = mouthMid + parted / 2 + lipR;
  // the skin goes with them: it ends on the upper lip's top and starts from the lower lip's bottom, wherever they are
  const skinUp = yUpper - lipR * 0.8, skinLow = yLower + lipR * 0.8;
  S.ctx.strokeStyle = ink(120 * alpha); S.ctx.lineWidth = q(5);
  S.ctx.beginPath();
  S.ctx.moveTo(xNose + q(8), yFloor - q(14)); S.ctx.quadraticCurveTo(xNose - q(2), yFloor + q(2), xLip + q(14), skinUp); // under the nose
  S.ctx.moveTo(xLip + q(4), skinLow); S.ctx.quadraticCurveTo(xLip - q(16), skinLow + (yChin - skinLow) * 0.4, xLip + q(26), yChin); // the hollow over the chin
  S.ctx.quadraticCurveTo(xLip + q(30), yUnder + q(6), xLip - q(70), yUnder); // the chin
  S.ctx.lineTo(xNeck + q(90), yUnder - q(6)); S.ctx.quadraticCurveTo(xNeck, yUnder, xNeck, yUnder + q(90)); S.ctx.lineTo(xNeck, yBot); // under the jaw, the neck
  S.ctx.stroke();
  S.ctx.fillStyle = rgb(cr, cg, cb, 210 * alpha);
  S.ctx.beginPath(); S.ctx.ellipse(xLip + q(8), yUpper, q(M.lip), lipR, 0.25, 0, 2 * Math.PI); S.ctx.fill(); // upper lip
  S.ctx.beginPath(); S.ctx.ellipse(xLip + q(6), yLower, q(M.lip) * 1.05, lipR, -0.25, 0, 2 * Math.PI); S.ctx.fill(); // lower lip
  // front teeth, upper and lower, as a front tooth looks from the side: a little narrower toward the end, the end round
  const toothAt = (base, dir) => { // from the gum at `base`, pointing down (dir 1) or up (-1)
    const end = base + dir * tooth, r = tw * 0.36;
    S.ctx.beginPath();
    S.ctx.moveTo(xTeeth - tw / 2, base); S.ctx.lineTo(xTeeth + tw / 2, base);
    S.ctx.lineTo(xTeeth + tw * 0.1 + r, end - dir * r);
    S.ctx.arc(xTeeth + tw * 0.1, end - dir * r, r, 0, Math.PI, dir < 0);
    S.ctx.closePath(); S.ctx.fill();
    if (S.LIGHT) S.ctx.stroke(); // white teeth on a light ground need their outline
  };
  S.ctx.fillStyle = S.LIGHT ? 'white' : ink(200 * alpha);
  S.ctx.strokeStyle = ink(150 * alpha); S.ctx.lineWidth = q(3);
  toothAt(yTop, 1); toothAt(low, -1);
  // The jaw harp, pressed to the teeth: its frame runs across the mouth, so the cut shows the two arms as
  // dots, one on the upper teeth and one on the lower, and the reed between them. The reed swings in and
  // out of the mouth through the gap; its real 65 times a second would be a blur, so it is drawn as the
  // blur (a faint bar as wide as the swing) with the reed itself moving slowly inside it.
  const arm = q(M.arm), hx = xTeeth + tw / 2 + arm + q(2), mid = (yTop + low) / 2;
  S.ctx.fillStyle = S.LIGHT ? rgb(74, 85, 96, 240 * alpha) : rgb(200, 210, 225, 230 * alpha);
  S.ctx.beginPath();
  S.ctx.arc(hx, yTop + tooth - arm * 0.6, arm, 0, 2 * Math.PI);
  S.ctx.moveTo(hx + arm, low - tooth + arm * 0.6); S.ctx.arc(hx, low - tooth + arm * 0.6, arm, 0, 2 * Math.PI);
  S.ctx.fill();
  const reach = q(M.reed) * Math.min(1, swing), reedH = Math.max(q(8), gap - q(6));
  if (reach > q(2)) {
    S.ctx.fillStyle = S.LIGHT ? rgb(74, 85, 96, 60 * alpha) : rgb(200, 210, 225, 60 * alpha);
    S.ctx.fillRect(hx - reach, mid - reedH / 2, 2 * reach, reedH);
  }
  const reedInk = S.LIGHT ? [40, 48, 56] : [235, 240, 250];
  S.ctx.fillStyle = rgb(...reedInk, 255 * alpha);
  const pl = alpha === 1 && shownPluck ? performance.now() - shownPluck.at : Infinity;
  if (pl < PULL_SHOW_MS + PULL_LET_MS) {
    // the pluck (showPluck): held pulled, then let go — it springs back through its rest and settles into the swing
    const full = (shownPluck.dir === 'out' ? 1 : -0.7) * shownPluck.amount * q(M.reed) * 1.6;
    const u = Math.max(0, pl - PULL_SHOW_MS) / PULL_LET_MS;
    const off = full * Math.cos(Math.PI * 3 * u) * (1 - u) ** 2;
    const x = hx + off, tail = q(58), ring = q(13);
    S.ctx.fillRect(x - q(4), mid - reedH / 2, q(8), reedH);
    S.ctx.strokeStyle = rgb(...reedInk, 235 * alpha); S.ctx.lineWidth = Math.max(1.2, q(5));
    S.ctx.beginPath(); S.ctx.moveTo(x, mid); S.ctx.lineTo(x + tail, mid);
    S.ctx.arc(x + tail, mid - ring, ring, Math.PI / 2, Math.PI / 2 - 1.7 * Math.PI, true);   // the bent end with its ring
    S.ctx.stroke();
    S.dirty = true;
  } else S.ctx.fillRect(hx + reach * Math.sin(performance.now() * 0.045) - q(4), mid - reedH / 2, q(8), reedH);

  /** A breath arrow from `ax`, `n` long, right (dir 1) or left (-1). */
  const arrow = (ax, y, n, dir, w, head) => {
    const bx = ax + dir * n;
    S.ctx.strokeStyle = sky(200 * alpha); S.ctx.lineWidth = w;
    S.ctx.beginPath();
    S.ctx.moveTo(ax, y); S.ctx.lineTo(bx, y);
    S.ctx.moveTo(bx - dir * head, y - head * 0.75); S.ctx.lineTo(bx, y); S.ctx.lineTo(bx - dir * head, y + head * 0.75);
    S.ctx.stroke();
  };
  const dir = flow < 0 ? 1 : -1;
  // The soft palate. Lifted, its tip meets the pad on the back wall and the nose is shut (a red mark where
  // it seals). Lowered, it hangs toward the tongue and leaves a clear way up behind it: the nose is open,
  // and a small arrow at the nostril shows the air going through it too.
  S.ctx.strokeStyle = rgb(cr, cg, cb, 230 * alpha); S.ctx.lineWidth = q(M.velumW);
  S.ctx.beginPath(); S.ctx.moveTo(cx, hy); S.ctx.quadraticCurveTo(vcx, vcy, vx, vy); S.ctx.stroke();
  if (velum <= 0.01) circle(xPad, vy, q(9), rgb(255, 90, 80, 220 * alpha));
  else if (Math.abs(flow) > 0.02) {
    const n = q(26) + q(60) * velum;
    arrow(xNose + q(M.noseTip) * 0.6 + (dir > 0 ? 0 : n), yFloor - q(34), n, dir, q(5), q(12));
  }

  // the vocal folds, inside the throat a little above its lower end: two shelves from its walls, the slit
  // between them opens with the airflow
  const fold = 1, yFold = inner[fold][1], w0 = inner[fold][0] - xL, open = w0 * throatOf(flow);
  S.ctx.strokeStyle = ink(170 * alpha); S.ctx.lineWidth = q(8); S.ctx.lineCap = 'butt';
  S.ctx.beginPath();
  S.ctx.moveTo(xL, yFold); S.ctx.lineTo(xL + (w0 - open) / 2, yFold);
  S.ctx.moveTo(xL + w0, yFold); S.ctx.lineTo(xL + w0 - (w0 - open) / 2, yFold);
  S.ctx.stroke();
  S.ctx.lineCap = 'round';

  // the breath at the lips: only the part that gets past the tongue (none when it shuts the mouth off)
  const long = q(150) * Math.min(1, Math.abs(oral) / 0.75);
  if (long > q(8)) arrow(xR + q(50) + (dir > 0 ? 0 : long), (yTop + low) / 2, long, dir, q(6), q(16));
  return { xL, xR, yTop, yBot, yRoof, low, q };
}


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
export const mouseState = { y: null, t: 0, blow: 0, shake: 0, x: null, sent: false, lipY: null };
export function mouseExtras(now) {
  const p = harpMode() && S.mouthBox ? [...S.fingers.values()].find((f) => f.mouse) : null;
  const m = mouseState, q = S.mouthBox ? S.mouthBox.q : px;
  const left = p && p.x < S.mouthBox.xL, right = p && p.x > S.mouthBox.xR + q(40);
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
      S.tiltY = clamp(S.tiltY + (p.y - m.lipY) / span, 0, 1); // down closes, up opens
      send({ t: 'motion', tiltX: S.tiltX, tiltY: S.tiltY, shake: S.shake, sway: S.sway });
      S.dirty = true;
    }
    m.lipY = p.y;
    return send({ t: 'mouse', tip: clamp((p.x - S.mouthBox.xR - q(40)) / q(160), 0, 1), blow: null, shake: 0 });
  }
  m.lipY = null;
  const dt = Math.max(0.004, (now - m.t) / 1000), f = harpField();
  if (m.y !== null && dt < 0.2) {
    // up = in (+): litres per second, in normal breaths; smoothed over a few frames (mouse events come in steps)
    const lps = (m.y - p.y) / ((f.bottom - f.top) * MOUSE_SPAN) * BREATH_L / dt;
    m.blow += (lps / NORMAL_LPS - m.blow) * Math.min(1, dt / 0.05);
    // sideways shaking: a field's width per second is full shaking; it dies away in a fifth of a second
    const speed = Math.abs(p.x - m.x) / S.W / dt;
    m.shake = Math.max(Math.min(1, speed), m.shake * Math.exp(-dt / 0.2));
  }
  m.y = p.y; m.x = p.x; m.t = now;
  send({ t: 'mouse', tip: 0, blow: m.blow, shake: m.shake });
}

export function drawMouth() {
  // the tongue as the synth has it: it glides to the finger
  const m = S.mouthBox = drawTube([S.st.tonguePos ?? S.tension, S.st.tongueH ?? S.bend, S.st.tip ?? tipOf(0), lipsOf(S.tiltY, purrMode()), S.st.flow || 0, S.st.swing || 0, S.st.oralFlow ?? S.st.flow ?? 0], S.FLESH, 1);
  font(30 * m.q(1) / px(1));
  // where to put the finger for each vowel
  for (const mark of HARP_VOWELS) {
    const v = mark[0], { x: cx, y: cy } = vowelMark(mark);
    ring(cx, cy, px(34), px(3), sky(150));
    font(40);
    text(v, cx, cy + px(13), sky(220), 'center');
  }
}
