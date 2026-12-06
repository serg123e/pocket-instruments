// Starting the sound: the AudioContext, the audio thread (worklet.js's Engine in an AudioWorklet, or on old Safari on
// the page's thread), the latency it reports, the screen kept awake. Moved out of Rezina's app.js (2026-12-06).
import { BLOCK } from '../synth.js';
import { S, send } from './stage.js';
import { listenToMotion } from './motion.js';

/**
 * Safari before 16 (iOS 15 and older, every iOS browser there): an AudioWorklet in the context makes all
 * of its sound click ~48 times a second, so the synth runs on a ScriptProcessorNode there
 * (startScriptEngine). Told apart by `roundRect`, new in Safari 16. `?engine=worklet|script` forces one.
 */
export const OLD_WEBKIT = typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect &&
  typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
/** The ScriptProcessorNode's buffer: 1024 samples was click-free on iOS 15.8 (an iPhone 6s-class phone). */
export const SCRIPT_BUFFER = 1024;

/** Touch to the page's event, a frame or so on phones (an estimate: browsers do not report it). */
const TOUCH_S = 0.015;
/** Output latency where the browser does not report it (iOS 15 Safari): what a newer iPhone reports. */
const OUTPUT_GUESS_S = 0.01;
let sentLatency = -1;

/**
 * Everything the player is late by: they hear the loop `out` late and play along with that, and their
 * touch reaches us `TOUCH_S` later. Takes are shifted back by it. Re-sent when the browser's figure moves.
 */
export function sendLatency() {
  if (!S.audio || !S.node) return;
  const out = (S.audio.baseLatency || 0) + (typeof S.audio.outputLatency === 'number' ? S.audio.outputLatency : OUTPUT_GUESS_S);
  const own = (BLOCK + (S.scriptEngine ? SCRIPT_BUFFER : 0)) / S.audio.sampleRate;
  const seconds = out + own + TOUCH_S;
  if (Math.abs(seconds - sentLatency) < 0.002) return;
  sentLatency = seconds;
  send({ t: 'latency', seconds });
}

let wakeLock = null;
export async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not offered: fine */ }
}

/**
 * The first tap: audio and sensors may only start from a user gesture. Opens the context, starts the audio thread
 * and sends its messages to `onMessage` (as a MessagePort's event: `e.data`). False if this browser cannot play it.
 */
export async function startAudio(onMessage) {
  // iOS: the sensors wait for a permission asked when the finger lifts (askMotionOnLift)
  listenToMotion();
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: sound even with the silent switch on
  // Test switches for crackling phones: ?rate=native leaves the rate to the device (no resampling, but
  // .rez speed follows that rate), ?hint=balanced|playback|<seconds> asks for a bigger output buffer.
  const q = new URLSearchParams(location.search);
  const hint = q.get('hint');
  const opts = { latencyHint: hint === null ? 'interactive' : Number.isNaN(Number(hint)) ? hint : Number(hint) };
  if (q.get('rate') !== 'native') opts.sampleRate = 48000;
  try {
    S.audio = new AudioContext(opts);
  } catch {
    S.audio = new AudioContext({ latencyHint: 'interactive' });
  }
  if (q.get('reopen') === '1') {
    // Test for old iOS Safari, which can open its first context at a rate the hardware does not run at
    // and then clicks at every hardware buffer (~48 per second): play a one-sample buffer to settle the
    // audio session, close, and open again.
    const b = S.audio.createBuffer(1, 1, S.audio.sampleRate);
    const s = S.audio.createBufferSource();
    s.buffer = b;
    s.connect(S.audio.destination);
    s.start();
    S.audio.close();
    S.audio = new AudioContext(opts);
  }
  S.audio.resume();
  S.dirty = true;
  if (q.get('engine') === 'script' || (OLD_WEBKIT && q.get('engine') !== 'worklet')) {
    await startScriptEngine(onMessage);
  } else {
    try {
      await S.audio.audioWorklet.addModule(new URL('../worklet.js', import.meta.url));
    } catch {
      S.audio.close();
      S.audio = null;
      return false;
    }
    S.node = new AudioWorkletNode(S.audio, 'rezina', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    S.node.port.onmessage = onMessage;
    S.node.connect(S.audio.destination);
  }
  return true;
}

/**
 * The same Engine on the page's own thread through a ScriptProcessorNode (SCRIPT_BUFFER samples, ~21 ms
 * more latency), no AudioWorklet at all: on old Safari (OLD_WEBKIT) or with ?engine=script.
 */
async function startScriptEngine(onMessage) {
  const { Engine } = await import('../worklet.js');
  const engine = new Engine(S.audio.sampleRate, (m) => onMessage({ data: m }));
  // one input: old Safari does not call onaudioprocess on a processor without inputs
  const sp = S.audio.createScriptProcessor(SCRIPT_BUFFER, 1, 2);
  S.scriptEngine = true;
  sp.onaudioprocess = (e) => engine.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
  sp.connect(S.audio.destination);
  // the rest of the page talks to `node` as to the worklet
  S.node = {
    port: { postMessage: (m) => engine.command(m) },
    connect: () => sp.connect(S.audio.destination),
    disconnect: () => sp.disconnect(),
    sp, // kept referenced: Safari stops a processor that gets garbage-collected
  };
  engine.sendState();
}

/**
 * What the browser says it adds between our samples and the speaker: base (the audio graph's own
 * buffering) + output (the device and OS) + our block, which can hold a sample up to 4 ms. Shown as
 * `lat base+out+block=total` (ms); `?` where the browser does not tell (older Safari: outputLatency).
 * Then `cpu`: the audio thread's share of its time budget (worklet.js `cpu`); near 100 % the sound crackles;
 * `max`: its longest single call that second, ms (a 128-sample call has 2.7 ms at 48 kHz).
 */
export function latencyLine() {
  if (!S.audio) return 'audio: not started';
  const ms = (s) => (typeof s === 'number' ? (s * 1000).toFixed(1) : '?');
  // our own buffering: the 192-sample block, plus the processor's buffer when there is no worklet
  const own = (BLOCK + (S.scriptEngine ? SCRIPT_BUFFER : 0)) / S.audio.sampleRate;
  const total = (S.audio.baseLatency || 0) + (S.audio.outputLatency || 0) + own;
  const rate = ` @${S.audio.sampleRate / 1000}k`;
  return `lat ${ms(S.audio.baseLatency)}+${ms(S.audio.outputLatency)}+${ms(own)}=${ms(total)}${rate}${S.scriptEngine ? ' sp' : ''} cpu ${Math.round((S.st.cpu || 0) * 100)}% max ${S.st.peakMs || 0}`;
}
