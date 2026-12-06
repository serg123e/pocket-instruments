// The saber's field: the hilt and the blade, its colour by its note, its glow by the hum, sparks at a clash.
// Moved out of Rezina's app.js (2026-12-06).
import { S, px, clamp, ink, font, text } from './stage.js';

/**
 * The saber: a hilt at the bottom and the blade out of it, as long as it is out, its colour by its note (red low …
 * blue high), its glow by the hum; it leans with the phone, or points at a finger held on the screen. A clash flickers
 * it and throws sparks.
 */
export function drawSaber() {
  S.mouthBox = null;
  const sab = S.st.saber || [0, -99, 0, 0, 90, 0, 0, 0];
  const hx = S.W / 2, hy = S.H - px(170), len = sab[6] * Math.min(S.H - S.panelBottom - px(300), px(1100));
  const finger = [...S.fingers.values()].slice(-1)[0];
  const ang = finger ? Math.atan2(finger.x - hx, hy - finger.y) : clamp(-S.tiltX, -1, 1) * 0.7;
  const tx = hx + Math.sin(ang) * len, ty = hy - Math.cos(ang) * len;
  const hue = clamp(220 * Math.log2(sab[4] / 64), 0, 220);
  const glow = clamp((sab[1] + 32) / 32, 0.25, 1), clash = sab[3], flick = clash > 0.01 ? 0.6 + 0.4 * Math.random() : 1;
  S.ctx.save();
  S.ctx.lineCap = 'round';
  if (len > 1) {
    S.ctx.shadowColor = `hsl(${hue} 100% 55%)`;
    S.ctx.shadowBlur = px(30 + 50 * glow + 40 * clash) * flick;
    S.ctx.strokeStyle = `hsla(${hue} 100% 55% / ${0.5 * glow * flick})`;
    S.ctx.lineWidth = px(44 + 20 * sab[2]);
    S.ctx.beginPath(); S.ctx.moveTo(hx, hy); S.ctx.lineTo(tx, ty); S.ctx.stroke();
    S.ctx.shadowBlur = px(12);
    S.ctx.strokeStyle = `hsla(${hue} 60% 92% / ${0.8 + 0.2 * glow})`;
    S.ctx.lineWidth = px(16);
    S.ctx.beginPath(); S.ctx.moveTo(hx, hy); S.ctx.lineTo(tx, ty); S.ctx.stroke();
  }
  S.ctx.shadowBlur = 0;
  if (clash > 0.01) {   // sparks where the blade met something: near its tip
    S.ctx.strokeStyle = `hsla(45 100% 75% / ${clash})`;
    S.ctx.lineWidth = px(4);
    for (let i = 0; i < 14; i++) {
      const u = 0.6 + 0.4 * Math.random(), sx = hx + (tx - hx) * u, sy = hy + (ty - hy) * u, a = Math.random() * 2 * Math.PI, r = px(30 + 120 * Math.random()) * clash;
      S.ctx.beginPath(); S.ctx.moveTo(sx, sy); S.ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); S.ctx.stroke();
    }
  }
  // the hilt
  S.ctx.translate(hx, hy); S.ctx.rotate(ang);
  S.ctx.fillStyle = S.LIGHT ? 'rgb(90,94,102)' : 'rgb(150,156,166)';
  S.ctx.fillRect(-px(22), 0, px(44), px(150));
  S.ctx.fillStyle = S.LIGHT ? 'rgb(40,42,48)' : 'rgb(60,64,72)';
  for (let i = 0; i < 4; i++) S.ctx.fillRect(-px(22), px(40 + 22 * i), px(44), px(10));
  S.ctx.fillStyle = sab[0] ? `hsl(${hue} 100% 60%)` : 'rgb(120,30,30)';
  S.ctx.fillRect(-px(8), px(14), px(16), px(16));
  S.ctx.restore();
  if (!sab[0]) { font(34); text('tap to light · swing the phone · stop short to clash', S.W / 2, (S.panelBottom + hy) / 2, ink(150), 'center'); }
}
