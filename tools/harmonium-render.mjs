// Renders the harmonium's worklet outside a browser: a C major scale C4…C5, 0.45 s a note, under steady air,
// to a mono 48 kHz WAV, to compare with the recording (tools/harmonium-compare.py).
//   node tools/harmonium-render.mjs out.wav [air inflow, default 0.9]
import { writeFileSync } from 'node:fs';
const sr = 48000;
let Proc = null;
globalThis.sampleRate = sr;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() {}, onmessage: null }; } };
globalThis.registerProcessor = (_, c) => { Proc = c; };
await import('../instruments/harmonium/worklet.js');
const p = new Proc();
const cmd = (m) => p.command(m);
const inflow = Number(process.argv[3] ?? 0.9);
const scale = [60, 62, 64, 65, 67, 69, 71, 72], noteS = 0.45, blocks = Math.round((scale.length * noteS + 0.5) * sr / 128);
const out = new Float32Array(blocks * 128);
cmd({ t: 'air', inflow, auto: 0 });
for (let b = 0; b < blocks; b++) {
  const t = b * 128 / sr, i = Math.floor(t / noteS), prev = Math.floor((t - 128 / sr) / noteS);
  if (i !== prev || b === 0) {
    if (prev >= 0 && prev < scale.length) cmd({ t: 'off', id: 'n' });
    if (i < scale.length) cmd({ t: 'on', id: 'n', note: scale[i] });
  }
  const L = new Float32Array(128);
  p.process([], [[L, L]]);
  out.set(L, b * 128);
}
const buf = Buffer.alloc(44 + out.length * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + out.length * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32);
buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(out.length * 2, 40);
for (let i = 0; i < out.length; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * 32767))), 44 + 2 * i);
writeFileSync(process.argv[2], buf);
let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
console.log(`${process.argv[2]}: ${(out.length / sr).toFixed(2)} s, peak ${peak.toFixed(2)}`);
