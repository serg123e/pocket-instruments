import sys, numpy as np, wave
def load(p):
    w = wave.open(p); n = w.getnframes(); a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768; return a, w.getframerate()
def env(a, sr, ms=10):
    h = int(sr * ms / 1000); n = len(a) // h
    return np.sqrt(np.mean(a[:n * h].reshape(n, h) ** 2, axis=1) + 1e-12), h
def f0_of(seg, sr, lo=60, hi=1200):
    seg = seg - seg.mean(); c = np.correlate(seg, seg, 'full')[len(seg) - 1:]
    a, b = int(sr / hi), int(sr / lo); k = a + np.argmax(c[a:b])
    # parabolic refine
    y0, y1, y2 = c[k - 1], c[k], c[k + 1]; d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    return sr / (k + d)
def harmonics(seg, sr, f0, N=30):
    w = np.hanning(len(seg)); S = np.abs(np.fft.rfft(seg * w)); fr = np.fft.rfftfreq(len(seg), 1 / sr)
    out = []
    for n in range(1, N + 1):
        f = n * f0
        if f > sr / 2 - 200: break
        m = (fr > f - f0 * 0.25) & (fr < f + f0 * 0.25)
        out.append(20 * np.log10(S[m].max() + 1e-12))
    out = np.array(out); return out - out[0], S, fr
def note(name, a, sr, t0, t1):
    seg = a[int(t0 * sr):int(t1 * sr)]
    e, h = env(seg, sr); edb = 20 * np.log10(e)
    on = np.argmax(edb > edb.max() - 30); peak = edb[on:on + 300].max()
    att = (np.argmax(edb[on:] > peak - 3)) * h / sr * 1000
    steady = seg[int(len(seg) * 0.3):int(len(seg) * 0.7)]
    f0 = f0_of(steady[:int(0.1 * sr)], sr)
    hd, S, fr = harmonics(steady, sr, f0)
    # beating: AM of the envelope in the steady part, 0.5–12 Hz
    es, hh = env(steady, sr, 5); es = es / es.mean() - 1
    sp = np.abs(np.fft.rfft(es * np.hanning(len(es)))); fq = np.fft.rfftfreq(len(es), hh / sr)
    m = (fq > 0.5) & (fq < 12); bk = fq[m][np.argmax(sp[m])]; depth = es.std() * 100
    # noise: energy between harmonics (bins farther than 0.2 f0 from any harmonic), 200 Hz–8 kHz
    hn = np.round(fr / f0); dist = np.abs(fr - hn * f0); mband = (fr > 200) & (fr < 8000)
    noise = 10 * np.log10((S[mband & (dist > 0.2 * f0)] ** 2).sum() / (S[mband] ** 2).sum())
    # split peaks: a second reed set shows as a double peak around a harmonic: width of harmonic 1..4 peaks
    print(f'{name}: f0 {f0:.2f} Hz  attack(−3 dB) {att:.0f} ms  beat {bk:.2f} Hz depth {depth:.1f} %  noise {noise:.1f} dB')
    print('   harmonics dB vs 1st:', ' '.join(f'{x:.0f}' for x in hd[:30]))
    return f0, hd
if __name__ == '__main__':
    d = sys.argv[1]
    a, sr = load(d + '/c3-48k.wav'); e, h = env(a, sr); edb = 20 * np.log10(e)
    on = np.where(edb > edb.max() - 25)[0]; print('c3 sounding', on[0] * h / sr, '…', on[-1] * h / sr, 's')
    note('C3 (Harmonium.ogg)', a, sr, on[0] * h / sr, on[-1] * h / sr)
    a, sr = load(d + '/c4cis4-48k.wav'); e, h = env(a, sr); edb = 20 * np.log10(e)
    loud = edb > edb.max() - 25; edges = np.flatnonzero(np.diff(loud.astype(int)))
    print('c4cis4 segments (s):', [round(x * h / sr, 2) for x in edges])
    a2, sr = load(d + '/scale-48k.wav'); e, h = env(a2, sr); edb = 20 * np.log10(e)
    print('scale envelope every 100 ms dB:', ' '.join(f'{x:.0f}' for x in edb[::10]))
