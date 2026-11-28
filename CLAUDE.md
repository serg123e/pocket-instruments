# Pocket instruments

Public showcase of phone-sensor instruments by 123automate, served by GitHub Pages at
`123automate.it/pocket-instruments/` (any repo of the user account serg123e is served at
`123automate.it/<repo>/`; the address must stay under the personal account, not the `phonomena` org).

**Goal (owner, 2026-11-28):** make the author known as "the one who makes strange instruments".
Not a series of store apps: stores get only one or two hits later (Apple rejects near-identical apps, 4.3).

## Decisions

- **Sources stay where they are:** Rezina (`~/dev/rezina`, `web/`) and v34head (`~/dev/v34head`).
  This repo gets built copies, by one command per source.
- **Licenses:** MIT for engine code (`LICENSE`); CC BY 4.0 for sounds and instrument models of all
  instruments (`LICENSE-sounds`): `sounds/` and files whose first lines say "CC BY 4.0".
- **First set:** jaw harp, Hum blade (Rezina's saber; never call it "lightsaber", a Lucasfilm trademark),
  handpan, v34head. Then one new instrument every 1–2 weeks, the harmonium first (bellows pumped by
  moving the phone).
- **Every instrument records a clip:** ● → 15 s of the screen with sound, vertical 9:16 → share sheet,
  "123automate.it/pocket-instruments" at the bottom.
- **The clip shows the player** (owner, 2026-11-28): ◉ puts the front camera's face in a circle (off by
  default, it asks for the camera); without it, thin bars along the clip's edges show the sensors, so the
  instrument's own screen stays uncluttered.
- **GitHub org `phonomena`** is reserved and empty; this repo can be transferred there later
  (GitHub redirects links and keeps stars), but then the address leaves 123automate.it.

## Plan

1. This repo: licenses, README. (done)
2. Shared instrument frame: ● record button, 9:16 clip, share, caption. (done)
3. Four standalone pages: jaw-harp, hum-blade, handpan (Rezina's engine without its panel), v34head. (done)
4. Showcase page with four cards; enable GitHub Pages. (done)
5. Redirect rezina.d.123automate.it and v34head.d.123automate.it to the new pages.

## Layout

```
engine/rezina/        Rezina's web engine, copied by `make sync-rezina` (committed files; VERSION = its commit)
engine/rezina-lab/    a hand-made copy of it to try a new mouth (only jawharp.js differs); sync leaves it alone
instruments/<slug>/   one page per instrument: jaw-harp, hum-blade, handpan (Rezina, data-solo), v34head (a copy,
                      `make sync-v34head`, plus frame/v34-page.js)
frame/                clip.js (the recorder), rezina-page.js / v34-page.js (start notice + clip button),
                      instrument.css, demo.html
```

- **A Rezina instrument page** is `instruments/<slug>/index.html`: `<canvas id="band" data-solo="<sound>">` in
  `#stage`, a `#start` notice (how to play), `<body data-title>`, then `frame/rezina-page.js`. `data-solo` is
  `harp` (jaw harp) or a Rezina sound's link name (`harp-saber`, `harp-pan`): see `~/dev/rezina/web/CLAUDE.md`,
  "Any sound alone in another page". Never edit `engine/` or `instruments/v34head/` here: change the source, commit
  there, `make sync`.
- `engine/rezina/jawharp-data.js` gets a "CC BY 4.0" first line on sync (the reeds' models).
- The jaw harp page plays the harp arpadeboca.es starts with ("Classic": C2, `blown: true, brake: false`, set by
  `rezina-page.js` through `window.rezinaHarp`); without it Rezina's plain jaw harp played.
- **The jaw harp lab** (`instruments/jaw-harp-lab/`, 2026-11-28, noindex, not on the showcase): the jaw harp
  page with `data-engine="lab"`, so `rezina-page.js` loads `engine/rezina-lab/` instead. Its `jawharp.js` (Rezina
  `c0e678a`) changes only `Tract`, after Chimera's vocal tract (github.com/jamesondh/chimera-vocal-synth, MIT):
  - section area `α·d^1.4` (Chimera's oral law), equal to a circle's at 3 cm: narrow places are wider;
  - soft walls (Chimera `WALL_SOFT`: 1.5 g/cm², 1600, 3e5; perimeter ×1.4) as a shunt on every section;
  - closing lips push forward: the lip sections grow up to +70 % (`LIP_PROT`);
  - a level offset (`1 + 6.13·(0.8 − lips)` dB) keeps the mean gain the old tube's at the same lips (±0.9 dB), so
    an A/B hears the colour, not the loudness.
  - Measured on the C2 harmonics: the lowest mouth resonance moves up about one harmonic with the lips closed, and
    the resonance peaks stand up to 11 dB less above the rest (the walls damp them). If the owner prefers it, the
    change goes into `~/dev/rezina/web/jawharp.js` and the lab copy is deleted.
- v34head's readout runs along the top, so its clip buttons sit bottom-left (`place: 'bottom-left'`).

## Harmonium (`instruments/harmonium/`, our own code, not Rezina)

- **Sound** (`worklet.js`, `sounds/harmonium.js` CC BY): two reeds per key (the second 2.9 cents sharp: a double peak
  906.7 / 908.2 Hz on a recording), each reading one period from a table built from the fitted timbre: a harmonic's
  level by its own frequency (flat −3.5 dB to 360 Hz, peak 450–900, −8 at 1.8 kHz, −20 at 4.5, −32 at 7.2), the
  fundamental 5 dB under that, and each note's own fixed stray (4 dB). A soft table (−4 dB/octave) and a full one
  are mixed by the air pressure, which also sets how loud; a little band noise at −31 dB. Fitted by
  `tools/harmonium-fit.py` on Wikimedia Commons recordings (an Indian hand harmonium's C major scale, ShortStat,
  CC BY-SA 4.0; a held note, Eskiwiki, CC BY-SA 4.0; not kept here). `node tools/harmonium-render.mjs out.wav`
  renders the same scale from the worklet and `tools/harmonium-compare.py` compares it note by note: 7.5 dB rms over
  16 harmonics (the recordings' own stray is 5.6, ours 4: ~6.9 is the floor), spectral centre 3.3 vs 3.5 harmonics.
- **Life and room** (2026-11-28, owner: webharmonium.vercel.app "sounds interesting, ours does not"; it plays one
  recorded D3 note, 22 s, pitch-shifted, through a recorded 5.8 s hall; we keep our synthesis):
  - three reeds per key (+2.9 and −1.7 cents, the third 4 dB under; as loud together as two were), each wandering
    ±3 cents by itself in two slow sines (0.07 and 0.3 Hz, each reed its own rate and phase);
  - pressure sinks the pitch 3 cents per unit above 0.75; level ±1.5 dB and brightness wave together (0.1, 0.27 Hz);
  - measured on their note and ours (D3 held 20 s): level std 1.77 vs 1.58 dB, range 9.7 vs 8.2, the lines round each
    harmonic spread over ~3 Hz alike;
  - a room of our own (`room()` in `harmonium.js`: stereo noise, RT60 1.9 s, highs dying sooner, a few early
    reflections), 0.32 of it under the dry sound; the clip records the master after it.
- **Bellows** (2026-11-28, after harmonium guides; owner: "softly a stroke in 4–6 s, loud on many reeds a short
  stroke every 2 s"): a one-way feeder and a spring reservoir.
  - Feeder (`harmonium.js` `stroke()`): one direction pushes what it holds into the reservoir, the other only fills it
    again; a full stroke is 0.6 of the reservoir. Sources: rocking (the front-back tilt angle, `deviceorientation`
    beta, 30° = a full stroke, under 12 °/s ignored; not `rotationRate.beta`: on the owner's Android Chrome it
    followed a tilt to the right and filled the reservoir), else pushing along the normal (`acceleration.z`
    integrated, 6 cm), the strip
    (its height, down pushes), space (a stroke in 0.5 s; without motion sensors the feeder refills by itself).
  - Reservoir (`worklet.js`, 0 … 1, the rest lost through the safety valve): pressure 0.4 + 0.7 · volume (soft when
    low, loud when full), gone under 0.08; a push adds 0.15 per volume/s (a 0.12 s stroke ≈ +4 dB accent, a normal
    one ≈ +1.4 dB: the pulse of each stroke). Out (0.12 + 0.06 · voices) · √pressure per second, drones count.
  - Measured offline (`node` on the worklet): one key, a stroke every 5 s holds; three keys every 2 s holds; plus both
    drones it slowly empties; three keys not pumped sink 4 dB in 4 s and stop at 5.5 s.
  - A device that sends no motion for 1.5 s: the worklet holds the reservoir at 0.6 itself (`auto`).
- **Keys**: two rows, C4–C5 below, C5–C6 above, named in sargam (Sa re Re ga Ga ma Ma Pa dha Dha ni Ni) and letters;
  a finger sliding to the next key plays it; Sa and Pa drones (C3, G3); a computer's keys A W S E D F T G Y H U J K.

## Showcase (`index.html`)

Four cards (picture 3:4, name in the instrument's colour, one line on how it is played, "Play →"), a note for
desktop visitors (`pointer: fine`) to open it on a phone, the licenses and the GitHub link. `img/share.png` is the
link preview (og:image, 1200×630). Pictures: `node tools/shots.mjs` catches each instrument mid-play in headless
Chrome (clip buttons and back link hidden) as `img/<slug>.png` (git-ignored), then `python3 tools/shots.py` crops
the cards (`TOP`: where on the screen the instrument is) to `img/<slug>.webp` and builds `share.png`. A new
instrument: a gesture in `PLAY` (shots.mjs), a `TOP` (shots.py), a card in `index.html`. Later the pictures may
become short clips recorded with the instrument's own ● button.

## Deploy

Push to `main` → `.github/workflows/pages.yml` publishes the site (Pages source: GitHub Actions). It copies
`frame/`, `engine/`, `instruments/`, `sounds/`, `index.html`, `img/*.webp` + `img/share.png` and the licenses (not `test/`, not `node_modules`) and
stamps every relative script URL (`'x.js'`, `'./x.js'`, `'../../frame/x.js'`, also in `addModule` and `new URL`)
with `?v=<commit>`: Cloudflare in front of
123automate.it tells browsers to keep `.js` for 4 hours (pages 10 minutes), and a phone or Firefox otherwise
plays with yesterday's scripts. Write script URLs as plain relative strings so the stamp finds them.

## Clip frame (`frame/clip.js`)

```js
import { attachClip } from '../frame/clip.js';
const clip = attachClip({ canvas, audio, output, title: 'Hum blade' });   // null where MediaRecorder is missing
```

- `output`: the AudioNode the instrument sends to `audio.destination`; the recorder taps it with a
  `MediaStreamAudioDestinationNode` while recording.
- The clip is 720×1280, composed 30 times a second (1080×1920 with a per-frame blur filter stuttered on a
  phone, 2026-11-28): the instrument's canvas fitted above a caption (title + `123automate.it/pocket-instruments`),
  its margins the instrument shrunk to 27×48 and stretched back, darkened (no canvas filter: too slow). MP4 (H.264/AAC) where the browser records
  it (Chrome, Safari), else WebM. 15 s at most; ● again stops sooner. Then a sheet: Share (Web Share with
  the file, where `navigator.canShare` allows), Save, Close.
- **MP4 length:** Chrome writes 0 as the length in the header of its fragmented MP4, and a gallery or messenger
  then showed a 15 s clip as its first 1–2 s (owner, 2026-11-28). `mp4Duration()` writes the real length into
  `mvhd`, `tkhd` and `mdhd` in place (no box changes size). WebM (Firefox) still has no length in its header.
- Edge bars without the camera: left = tilt toward/away (beta), bottom = tilt left/right (gamma), both from
  the middle; right = turning speed 0–720 °/s; top = shake 0–20 m/s² (`acceleration`, without gravity).
- The buttons stop `pointerdown`/`touchstart`/`mousedown` from reaching the instrument.
- `frame/demo.html`: a stand-in instrument (finger = pitch, tilt = loudness) to try the frame alone.

## Test

```bash
npm i && npm test     # headless Chrome (/usr/bin/google-chrome or $CHROME), fake camera
```

`test/pages.mjs` opens each instrument page, taps to start, records 2 s of playing and checks the clip has
sound and the page threw nothing (screenshots in `test/out/`). `test/clip.mjs` records 2 s of the demo and checks a 720×1280 video with sound; it writes composed frames to
`test/out/` (git-ignored) to look at. Sensors and the share sheet need a real phone over https.
