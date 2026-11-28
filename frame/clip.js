// Clip recorder shared by every pocket instrument (MIT).
//
// ● records the instrument's canvas and sound into a vertical 9:16 video, 15 s at most (tap again to stop
// sooner), then offers the share sheet. The ◉ button puts the player's face from the front camera in a
// circle (off by default: it asks for the camera). Without the camera, thin bars along the clip's edges
// show what the phone's sensors feel, so a viewer sees the moves the sound follows.
//
//   import { attachClip } from '../frame/clip.js';
//   const clip = attachClip({ canvas, audio, output, title: 'Hum blade' });   // place: 'top-right' | 'bottom-left'
//
// `output` is the AudioNode the instrument sends to `audio.destination`; the recorder taps it too.

// 720×1280, composed 30 times a second: 1080×1920 with a blur filter each frame made phones stutter (2026-11-28)
const W = 720, H = 1280;            // the clip's frame
const U = W / 1080;                 // sizes below are for a 1080 px wide frame
const FPS = 30;
const CAPTION = Math.round(170 * U); // the band at the bottom: title and address
const SITE = '123automate.it/pocket-instruments';
const FACE = Math.round(380 * U);   // the camera circle's diameter
const BAR = Math.round(12 * U);     // edge bars' thickness
const MIMES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
];

/**
 * Chrome records MP4 as fragments and writes 0 for the length in the file's header (mvhd, tkhd, mdhd), so a
 * gallery or a messenger that trusts the header showed a 15 s clip as its first 1–2 s (owner, 2026-11-28).
 * Writes `seconds` into those fields in place: no box changes size, so the fragments' offsets stay right.
 */
export function mp4Duration(v, seconds) {
  const box = (at, end, cb) => {
    while (at + 8 <= end) {
      let size = v.getUint32(at);
      const type = String.fromCharCode(v.getUint8(at + 4), v.getUint8(at + 5), v.getUint8(at + 6), v.getUint8(at + 7));
      if (size === 1) size = Number(v.getBigUint64(at + 8));
      if (size === 0) size = end - at;
      if (size < 8) return;
      cb(type, at, at + size);
      at += size;
    }
  };
  const put = (at, wide, value) => (wide ? v.setBigUint64(at, BigInt(Math.round(value))) : v.setUint32(at, Math.round(value)));
  let movieScale = 1000;
  box(0, v.byteLength, (type, at, end) => {
    if (type !== 'moov') return;
    box(at + 8, end, (t, a, e) => {
      if (t === 'mvhd') {
        const wide = v.getUint8(a + 8) === 1;
        movieScale = v.getUint32(a + (wide ? 28 : 20));
        put(a + (wide ? 32 : 24), wide, seconds * movieScale);
      } else if (t === 'trak') {
        box(a + 8, e, (tt, aa, ee) => {
          if (tt === 'tkhd') {
            const wide = v.getUint8(aa + 8) === 1;
            put(aa + (wide ? 36 : 28), wide, seconds * movieScale);
          } else if (tt === 'mdia') {
            box(aa + 8, ee, (m, ma) => {
              if (m !== 'mdhd') return;
              const wide = v.getUint8(ma + 8) === 1;
              const scale = v.getUint32(ma + (wide ? 28 : 20));
              put(ma + (wide ? 32 : 24), wide, seconds * scale);
            });
          }
        });
      }
    });
  });
}

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

/** What the sensors say, smoothed for drawing. Values in the units the bars use. */
function sensors() {
  const s = { beta: 0, gamma: 0, spin: 0, shake: 0 };
  const onOrient = (e) => { s.beta = e.beta ?? 0; s.gamma = e.gamma ?? 0; };
  const onMotion = (e) => {
    const r = e.rotationRate;
    if (r) s.spin = Math.max(s.spin, Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0));
    const a = e.acceleration;
    if (a && a.x != null) s.shake = Math.max(s.shake, Math.hypot(a.x, a.y, a.z ?? 0));
  };
  addEventListener('deviceorientation', onOrient);
  addEventListener('devicemotion', onMotion);
  s.decay = () => { s.spin *= 0.9; s.shake *= 0.9; };  // peaks fall back over ~0.3 s at 30 fps
  s.stop = () => {
    removeEventListener('deviceorientation', onOrient);
    removeEventListener('devicemotion', onMotion);
  };
  return s;
}

const CSS = `
.pi-clip{position:fixed;z-index:50;top:calc(env(safe-area-inset-top,0px) + 12px);right:calc(env(safe-area-inset-right,0px) + 12px);
  display:flex;gap:10px;align-items:center;font:600 14px system-ui,sans-serif;touch-action:none}
.pi-clip.bottom-left{top:auto;right:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);left:calc(env(safe-area-inset-left,0px) + 12px);flex-direction:row-reverse}
.pi-clip button{width:48px;height:48px;border-radius:50%;border:2px solid #fff8;background:#0008;color:#fff;
  display:grid;place-items:center;padding:0;cursor:pointer;font:inherit}
.pi-clip button:focus-visible{outline:3px solid #6cf;outline-offset:2px}
.pi-clip .rec i{width:18px;height:18px;border-radius:50%;background:#f33;display:block}
.pi-clip .rec.on{background:conic-gradient(#f33 var(--p,0turn),#0008 0)}
.pi-clip .rec.on i{border-radius:3px;background:#fff}
.pi-clip .cam.on{border-color:#fff;background:#fff3}
.pi-clip video{width:56px;height:56px;border-radius:50%;object-fit:cover;transform:scaleX(-1);border:2px solid #fff}
.pi-sheet{position:fixed;inset:0;z-index:60;background:#000d;display:grid;place-items:center;
  padding:calc(env(safe-area-inset-top,0px) + 16px) 16px calc(env(safe-area-inset-bottom,0px) + 16px)}
.pi-sheet .box{display:grid;gap:12px;justify-items:center;max-height:100%}
.pi-sheet video{max-height:70vh;max-width:100%;border-radius:12px;background:#111}
.pi-sheet .row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.pi-sheet .row>*{font:600 16px system-ui,sans-serif;padding:12px 20px;border-radius:24px;border:0;cursor:pointer;
  background:#fff;color:#000;text-decoration:none}
.pi-sheet .row .quiet{background:#fff3;color:#fff}
.pi-sheet p{color:#fff;font:14px system-ui,sans-serif;margin:0}
`;

export function attachClip({ canvas, audio, output, title, seconds = 15, parent = document.body, place = 'top-right' }) {
  const mime = pickMime();
  if (!mime || !canvas.captureStream && !HTMLCanvasElement.prototype.captureStream) return null;

  if (!document.getElementById('pi-clip-css')) {
    const st = document.createElement('style');
    st.id = 'pi-clip-css';
    st.textContent = CSS;
    document.head.append(st);
  }

  const bar = document.createElement('div');
  bar.className = `pi-clip ${place}`;
  bar.innerHTML = `<video muted playsinline hidden></video>
    <button class="cam" type="button" aria-label="Show my face in the clip" aria-pressed="false">◉</button>
    <button class="rec" type="button" aria-label="Record a clip"><i></i></button>`;
  parent.append(bar);
  // the instrument must not take these taps as playing
  for (const t of ['pointerdown', 'touchstart', 'mousedown']) bar.addEventListener(t, (e) => e.stopPropagation());
  const [face, camBtn, recBtn] = bar.children;

  const sense = sensors();
  const frame = document.createElement('canvas');
  frame.width = W; frame.height = H;
  const g = frame.getContext('2d');
  // the margins' blur: the instrument shrunk to 27×48 and stretched back (a filter is too slow on phones)
  const tiny = document.createElement('canvas');
  tiny.width = 27; tiny.height = 48;
  const tg = tiny.getContext('2d');
  let camStream = null, rec = null, raf = 0, t0 = 0, timer = 0;
  const api = { lastFile: null, mime };

  async function camera(on) {
    if (on) {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false,
        });
      } catch {
        camBtn.title = 'The camera was not allowed';
        return;
      }
      face.srcObject = camStream;
      face.hidden = false;
      await face.play().catch(() => {});
    } else {
      camStream?.getTracks().forEach((t) => t.stop());
      camStream = null;
      face.srcObject = null;
      face.hidden = true;
    }
    camBtn.classList.toggle('on', !!camStream);
    camBtn.setAttribute('aria-pressed', String(!!camStream));
  }
  camBtn.addEventListener('click', () => camera(!camStream));

  /** One frame of the clip: the instrument fitted above the caption, the face or the sensor bars. */
  function draw() {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    const aw = W, ah = H - CAPTION;
    // a phone screen is narrower than 9:16: the margins get a blurred, darkened copy of the instrument
    tg.drawImage(canvas, 0, 0, tiny.width, tiny.height);
    g.imageSmoothingEnabled = true;
    g.drawImage(tiny, 0, 0, aw, ah);
    g.fillStyle = '#000000a0';
    g.fillRect(0, 0, aw, ah);
    const k = Math.min(aw / canvas.width, ah / canvas.height);
    const dw = canvas.width * k, dh = canvas.height * k;
    g.drawImage(canvas, (aw - dw) / 2, (ah - dh) / 2, dw, dh);

    if (camStream && face.videoWidth) {
      const x = W - FACE / 2 - 48 * U, y = FACE / 2 + 48 * U, r = FACE / 2;
      const side = Math.min(face.videoWidth, face.videoHeight);
      g.save();
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
      g.translate(x + r, y - r); g.scale(-1, 1);   // a mirror, as the player sees themselves
      g.drawImage(face, (face.videoWidth - side) / 2, (face.videoHeight - side) / 2, side, side, 0, 0, FACE, FACE);
      g.restore();
      g.lineWidth = 8 * U; g.strokeStyle = '#fff';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    } else {
      edgeBars();
    }

    g.fillStyle = '#000';
    g.fillRect(0, H - CAPTION, W, CAPTION);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `600 ${64 * U}px system-ui, sans-serif`;
    g.fillText(title, W / 2, H - CAPTION + 78 * U);
    g.fillStyle = '#fffa';
    g.font = `${40 * U}px system-ui, sans-serif`;
    g.fillText(SITE, W / 2, H - 36 * U);
    sense.decay();
  }

  // left: tilt toward/away (beta), bottom: tilt left/right (gamma), both from the middle;
  // right: how fast it turns (0–720 °/s) from the bottom; top: how hard it is shaken (0–20 m/s²) from the middle out
  function edgeBars() {
    const ah = H - CAPTION;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    g.fillStyle = '#ffffff22';
    g.fillRect(0, 0, BAR, ah); g.fillRect(W - BAR, 0, BAR, ah);
    g.fillRect(0, 0, W, BAR); g.fillRect(0, ah - BAR, W, BAR);
    g.fillStyle = '#7fe0ff';
    const b = clamp(sense.beta / 90) * ah / 2;
    g.fillRect(0, Math.min(ah / 2, ah / 2 - b), BAR, Math.abs(b));
    const gm = clamp(sense.gamma / 90) * W / 2;
    g.fillRect(Math.min(W / 2, W / 2 + gm), ah - BAR, Math.abs(gm), BAR);
    g.fillStyle = '#ffb347';
    const sp = Math.min(1, sense.spin / 720) * ah;
    g.fillRect(W - BAR, ah - sp, BAR, sp);
    const sh = Math.min(1, sense.shake / 20) * W / 2;
    g.fillRect(W / 2 - sh, 0, sh * 2, BAR);
  }

  let next = 0;
  function loop(now = performance.now()) {
    raf = requestAnimationFrame(loop);
    if (now < next) return;  // compose at FPS, not at the screen's 60 or 120 Hz
    next = Math.max(next + 1000 / FPS, now - 1000 / FPS);
    draw();
    const p = (performance.now() - t0) / (seconds * 1000);
    recBtn.style.setProperty('--p', `${Math.min(1, p)}turn`);
  }

  function start() {
    const dest = audio.createMediaStreamDestination();
    output.connect(dest);
    const stream = new MediaStream([
      ...frame.captureStream(FPS).getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);
    const chunks = [];
    rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4e6 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      const ms = performance.now() - t0;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      try { output.disconnect(dest); } catch {}
      stream.getTracks().forEach((t) => t.stop());
      recBtn.classList.remove('on');
      recBtn.setAttribute('aria-label', 'Record a clip');
      rec = null;
      const type = mime.split(';')[0];
      const name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}.${type.endsWith('mp4') ? 'mp4' : 'webm'}`;
      let parts = chunks;
      if (type === 'video/mp4') {
        const buf = await new Blob(chunks).arrayBuffer();
        mp4Duration(new DataView(buf), ms / 1000);
        parts = [buf];
      }
      api.lastFile = new File(parts, name, { type });
      sheet(api.lastFile);
    };
    t0 = performance.now();
    next = 0;
    draw();
    rec.start(1000);
    recBtn.classList.add('on');
    recBtn.setAttribute('aria-label', 'Stop recording');
    loop();
    timer = setTimeout(stop, seconds * 1000);
  }
  function stop() { if (rec && rec.state !== 'inactive') rec.stop(); }
  recBtn.addEventListener('click', () => (rec ? stop() : start()));

  function sheet(file) {
    const url = URL.createObjectURL(file);
    const el = document.createElement('div');
    el.className = 'pi-sheet';
    const canShare = navigator.canShare?.({ files: [file] });
    el.innerHTML = `<div class="box">
      <video src="${url}" controls playsinline loop></video>
      <div class="row">
        ${canShare ? '<button type="button" class="share">Share</button>' : ''}
        <a class="save${canShare ? ' quiet' : ''}" href="${url}" download="${file.name}">Save</a>
        <button type="button" class="quiet close">Close</button>
      </div></div>`;
    for (const t of ['pointerdown', 'touchstart', 'mousedown']) el.addEventListener(t, (e) => e.stopPropagation());
    const close = () => { el.remove(); URL.revokeObjectURL(url); };
    el.querySelector('.close').onclick = close;
    el.querySelector('.share')?.addEventListener('click', async () => {
      try {
        await navigator.share({ files: [file], title, text: `${title}: https://${SITE}/` });
      } catch { /* the player closed the sheet */ }
    });
    document.body.append(el);
    api.sheet = el;
  }

  api.start = start;
  api.stop = stop;
  api.camera = camera;
  api.frame = () => { draw(); return frame; };  // one frame as the clip would show it (for checks)
  api.destroy = () => { stop(); camera(false); sense.stop(); bar.remove(); };
  return api;
}
