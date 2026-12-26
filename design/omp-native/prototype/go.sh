#!/usr/bin/env bash
# go.sh <tree of make.sh> <walk.py arguments...>: a real omp with a fake hep and a throwaway HOME, in front of tern.py.
rig=/tmp/term-approval/designs/mcp-search/rig; here_=$(cd "$(dirname "$0")" && pwd)
export COLS=${COLS:-} TERN_LOG=${TERN_LOG:-} THEMES="${THEMES:-dark light}"
export here_ rig WALK_ARGS="${*:2}" KIND=${KIND:-plenty} CALM=${CALM:-} HEPOS_LOOK=${HEPOS_LOOK-sheet}
exec bash -c '. $rig/run.sh; here=$rig; . $rig/walk.sh; . /tmp/term-approval/designs/limits/rig/wrap.sh
work new; have $KIND; [ -z "$CALM" ] || touch $WORK/calm
cd $WORK/repo; OMP=$OMP STUB=$here/gateway-stub.ts; $ENVV TERM=xterm-256color TERM_PROGRAM=tern TERM_PROGRAM_VERSION=1.0.0 TERN_LOG=$TERN_LOG HEPOS_LOOK=$HEPOS_LOOK THEMES="$THEMES" COLS=$COLS OMP_BIN=$OMP STUB=$here/gateway-stub.ts python3 $here_/walk.py $WALK_ARGS' "$rig/run.sh" "$1" "${OMP:-/home/linuxbrew/.linuxbrew/bin/omp}"
