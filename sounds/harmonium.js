// CC BY 4.0 — Sound: Pocket instruments by 123automate (see LICENSE-sounds).
//
// The harmonium's sound, measured (2026-11-28) on recordings from Wikimedia Commons: "Harmonium (C Major).wav"
// (ShortStat, CC BY-SA 4.0: an Indian hand harmonium as used for Rasiya, C4…C5) and "Harmonium.ogg" (Eskiwiki,
// CC BY-SA 4.0: one held note, 150.5 Hz). tools/harmonium-fit.py fits one timbre curve over all nine notes:
// a harmonic's level by its own frequency (1/3-octave bins), the same instrument at any pitch.

export const HARMONIUM = {
  /** A harmonic's level, dB, by its frequency, Hz (log-interpolated; flat outside). */
  hz: [112.2, 141.4, 178.2, 224.5, 282.8, 356.4, 449.0, 565.7, 712.7, 898.0, 1131.4, 1425.4, 1795.9, 2262.7, 2850.9,
    3591.9, 4525.5, 5701.8, 7183.8],
  db: [-3.5, -3.5, -3.6, -3.6, -3.7, -3.2, -1.4, 0.0, -0.4, -1.4, -4.1, -5.5, -8.0, -9.2, -12.5, -15.8, -19.6, -26.3, -31.7],
  /**
   * Each note's harmonics stray from the curve by 5.6 dB rms in the recordings (one reed is not another): each note
   * gets its own fixed stray of this size, part of it measurement noise, so a little less.
   */
  strayDb: 4,
  /**
   * The fundamental is weaker than the curve says: on the recorded scale it is 7 dB under the loudest harmonic on
   * average (−11 … −15 on half the notes), the curve puts it ~3.5 under (its bins mix fundamentals with others'
   * overtones). Taken off the first harmonic only.
   */
  fundamentalDb: -5,
  /** Two reeds per key, the second this many cents sharp: 906.7 / 908.2 Hz at the 6th harmonic of the held note. */
  detuneCents: 2.9,
  /** A key's reeds speak in ~120 ms on the held note (−3 dB); stop within a few tens of ms. */
  attackS: 0.08, releaseS: 0.05,
  /** The air between the harmonics: −31 dB under the tone on the held note. */
  noiseDb: -31,
  /** Under low pressure a reed swings less wide and sounds darker: this many dB per octave above the note. */
  softTiltDbOct: -4,
};
