# Pocket instruments — see CLAUDE.md
ENGINE ?= $(HOME)/dev/pocket-engine
V34HEAD ?= $(HOME)/dev/v34head

.PHONY: sync engine sync-v34head test serve

sync: engine sync-v34head

# The instruments' sound and the screen of one instrument: a copy of ~/dev/pocket-engine (its last commit, the whole
# folder, replaced) → engine/. This repo is public: commit the copy on a Saturday or Sunday only (~/dev/CLAUDE.md).
engine:
	$(ENGINE)/bin/export engine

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
