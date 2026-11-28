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
- v34head's readout runs along the top, so its clip buttons sit bottom-left (`place: 'bottom-left'`).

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
