"""Harmonic levels note by note: the recorded C major scale against the synth's (tools/harmonium-render.mjs).
python3 tools/harmonium-compare.py <recording scale-48k.wav> <synth.wav>"""
import sys, wave, numpy as np
def load(p):
    w = wave.open(p); a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768; return a, w.getframerate()
def lv(seg, sr, f0, N=16):
    S = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 16)); fr = np.fft.rfftfreq(1 << 16, 1 / sr)
    v = np.array([20 * np.log10(S[(fr > (n - .3) * f0) & (fr < (n + .3) * f0)].max() + 1e-9) for n in range(1, N + 1)])
    return v - v.max()
rec, sr = load(sys.argv[1]); syn, _ = load(sys.argv[2])
REC = [(0.06, 0.48), (0.51, 0.95), (0.96, 1.4), (1.46, 1.86), (1.9, 2.33), (2.36, 2.79), (2.81, 3.25), (3.3, 3.71)]
F = [261.6, 293.7, 329.6, 349.2, 392.0, 440.0, 493.9, 523.3]
tot = []
for i, ((x, y), f) in enumerate(zip(REC, F)):
    a = lv(rec[int((x + .08) * sr):int((y - .05) * sr)], sr, f); b = lv(syn[int((i * .45 + .12) * sr):int((i * .45 + .40) * sr)], sr, f)
    d = np.sqrt(np.mean((a - b) ** 2)); tot.append(d)
    # brightness: power-weighted mean harmonic number
    br = lambda v: (np.arange(1, 17) * 10 ** (v / 10)).sum() / (10 ** (v / 10)).sum()
    print(f'{f:6.1f} Hz  rec {" ".join(f"{v:4.0f}" for v in a[:10])}\n           syn {" ".join(f"{v:4.0f}" for v in b[:10])}   diff rms {d:4.1f} dB  centre rec {br(a):.1f} syn {br(b):.1f}')
print(f'mean difference over 16 harmonics: {np.mean(tot):.1f} dB')
