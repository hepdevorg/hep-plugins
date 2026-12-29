.POSIX:

SHELL_SCRIPTS = src/scripts/session-start src/scripts/answers src/scripts/sending src/scripts/room src/scripts/apart src/scripts/brain-decline src/scripts/prompt src/scripts/notes src/scripts/commit src/scripts/subagent src/scripts/brain-line \
	scripts/package-branches scripts/release scripts/validate scripts/vendor-skills tests/run tests/lib tests/*.sh

check: generated validate test lint

generated:
	scripts/vendor-skills --check
	scripts/generate --check
	scripts/twice

# The lists of the coding tools installed here, each in a home of its own. Not part of check.
twice-tools:
	scripts/twice --tools

validate:
	scripts/validate . plugins/hep plugins/hep-qa

test:
	tests/run
	node --test tests/*.mjs

lint:
	perl -wc scripts/generate
	@if command -v shellcheck >/dev/null 2>&1; then \
		shellcheck -x $(SHELL_SCRIPTS); \
	else \
		echo 'shellcheck is not installed; skipping lint'; \
	fi

.PHONY: check generated twice-tools validate test lint
