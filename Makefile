# Pocket instruments — see CLAUDE.md
REZINA ?= $(HOME)/dev/rezina
V34HEAD ?= $(HOME)/dev/v34head

.PHONY: sync sync-rezina sync-v34head test serve

sync: sync-rezina sync-v34head

# Rezina's web engine (committed files only) → engine/rezina/ (written over); the reeds' data marked CC BY 4.0
sync-rezina:
	mkdir -p engine/rezina
	git -C $(REZINA) archive HEAD web/app.js web/synth.js web/jawharp.js web/jawharp-data.js web/worklet.js \
	  web/quantize.js web/sessions.js web/soundcheck.js | tar -x --strip-components=1 -C engine/rezina
	{ echo '// CC BY 4.0 — Sound: Pocket instruments by 123automate (see LICENSE-sounds). Generated in Rezina, do not edit.'; \
	  cat engine/rezina/jawharp-data.js; } > engine/rezina/jawharp-data.tmp
	mv engine/rezina/jawharp-data.tmp engine/rezina/jawharp-data.js
	git -C $(REZINA) rev-parse --short HEAD > engine/rezina/VERSION
	@echo "engine/rezina = Rezina $$(cat engine/rezina/VERSION)"

# v34head as it is (committed files) → instruments/v34head/ (written over), plus the clip button
sync-v34head:
	mkdir -p instruments/v34head
	git -C $(V34HEAD) archive HEAD index.html icon.svg app.js worklet.js modem.js mouth.js vibrato.js ring.js lib \
	  | tar -x -C instruments/v34head
	sed -i 's#</body>#<script type="module" src="../../frame/v34-page.js"></script>\n</body>#' instruments/v34head/index.html
	grep -q v34-page.js instruments/v34head/index.html
	git -C $(V34HEAD) rev-parse --short HEAD > instruments/v34head/VERSION
	@echo "instruments/v34head = v34head $$(cat instruments/v34head/VERSION)"

test:
	npm test

serve:
	python3 -m http.server 8970 --bind 127.0.0.1
