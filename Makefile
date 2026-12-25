SHELL := /bin/bash
.PHONY: all test release
all:
	bash scripts/build.sh
test:
	node scripts/boot.cjs
release: all test
	bash scripts/package.sh
