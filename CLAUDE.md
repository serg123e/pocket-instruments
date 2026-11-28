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
- **GitHub org `phonomena`** is reserved and empty; this repo can be transferred there later
  (GitHub redirects links and keeps stars), but then the address leaves 123automate.it.

## Plan

1. This repo: licenses, README. (done)
2. Shared instrument frame: ● record button, 9:16 clip, share, caption.
3. Four standalone pages: jaw-harp, hum-blade, handpan (Rezina's engine without its panel), v34head.
4. Showcase page with four cards; enable GitHub Pages.
5. Redirect rezina.d.123automate.it and v34head.d.123automate.it to the new pages.
