# Usage: python3 tools/harmonium-fit.py <folder with c3-48k.wav and scale-48k.wav> tools <out.json>
# The recordings (Wikimedia Commons): Harmonium.ogg (Eskiwiki, CC BY-SA 4.0), Harmonium (C Major).wav (ShortStat,
# CC BY-SA 4.0), decoded to mono 48 kHz WAV with ffmpeg. They are not kept in the repo.
# Fit E(f): harmonic level (dB) by absolute frequency, shared by all notes, plus a constant per note.
import sys, json, numpy as np
sys.path.insert(0, sys.argv[2])
from harmonium_analyze import load, env
d = sys.argv[1]
def levels(seg, sr, f0, fmax=8000):
    w = np.hanning(len(seg)); S = np.abs(np.fft.rfft(seg * w, 1 << 16)); fr = np.fft.rfftfreq(1 << 16, 1 / sr)
    out = []
    n = 1
    while n * f0 < fmax:
        m = (fr > n * f0 - 0.3 * f0) & (fr < n * f0 + 0.3 * f0); out.append((n * f0, 20 * np.log10(S[m].max() + 1e-9))); n += 1
    return out
notes = []
a, sr = load(d + '/c3-48k.wav'); notes.append(('D3-', levels(a[sr:4 * sr], sr, 150.5)))
a, sr = load(d + '/scale-48k.wav')
runs = [(0.06, 0.48), (0.51, 0.95), (0.96, 1.4), (1.46, 1.86), (1.9, 2.33), (2.36, 2.79), (2.81, 3.25), (3.3, 3.71)]
F = [261.5, 293.5, 328.5, 348.8, 392.2, 439.8, 492.9, 524.0]
for (x, y), f0 in zip(runs, F):
    notes.append((f'{f0:.0f}', levels(a[int((x + 0.08) * sr):int((y - 0.05) * sr)], sr, f0)))
# bins: 1/3 octave from 100 Hz
edges = 100 * 2 ** (np.arange(0, 20) / 3); centers = np.sqrt(edges[:-1] * edges[1:])
B, N = len(centers), len(notes)
rows, rhs = [], []
for i, (_, lv) in enumerate(notes):
    for f, L in lv:
        b = np.searchsorted(edges, f) - 1
        if 0 <= b < B:
            r = np.zeros(B + N); r[b] = 1; r[B + i] = 1; rows.append(r); rhs.append(L)
A = np.array(rows); y = np.array(rhs)
# smoothness: neighbouring bins alike; and fix the note constants' mean to 0
reg = []
for b in range(B - 1):
    r = np.zeros(B + N); r[b] = 3; r[b + 1] = -3; reg.append(r)
r = np.zeros(B + N); r[7] = 10; reg.append(r)   # pin E at 566 Hz to 0 (E and the note constants are known up to a shift)
A2 = np.vstack([A, np.array(reg)]); y2 = np.concatenate([y, np.zeros(len(reg))])
sol, *_ = np.linalg.lstsq(A2, y2, rcond=None)
E = sol[:B]; E -= E.max()
res = y - A @ sol
print('bins Hz:', ' '.join(f'{c:.0f}' for c in centers))
print('E dB   :', ' '.join(f'{e:.0f}' for e in E))
print(f'fit residual: rms {np.sqrt(np.mean(res ** 2)):.1f} dB (the per-harmonic irregularity)')
json.dump({'hz': [round(c, 1) for c in centers], 'db': [round(e, 1) for e in E], 'irregular_db': round(float(np.sqrt(np.mean(res ** 2))), 1)}, open(sys.argv[3], 'w'))
