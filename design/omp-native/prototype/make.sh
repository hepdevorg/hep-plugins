#!/usr/bin/env bash
# make.sh <dir>: a copy of omp/hep-qa whose panel, in Tern, is drawn by native.tsx. Nothing of the plugin itself changes.
set -eu
here=$(cd "$(dirname "$0")" && pwd); tree=$(cd "$here/../../.." && pwd); mkdir -p "$1"
tar c -C "$tree" .omp-plugin omp | tar x -C "$1"
s=$1/omp/hep-qa/scripts; cp "$here"/{native.tsx,sheet.css} "$s/"
python3 - "$s/panel.ts" <<'P'
import sys
p = sys.argv[1]; s = open(p).read()
was = "      return (model, signal) => ui.custom!(view(model, cells, signal, tern ? sheet : undefined)"
assert was in s
s = s.replace(was, """      const look = process.env.HEPOS_LOOK as "sheet" | "panes" | undefined;
      if (tern && look) {
        const [{ nativeView }, { installNativeStylesheet }] = await Promise.all([import("./native.tsx"), import("@oh-my-pi/pi-tui/native/stylesheets")]);
        installNativeStylesheet("hepos", readFileSync(new URL("./sheet.css", import.meta.url), "utf8"));
        return (model, signal) => ui.custom!(((_: unknown, theme: unknown, __: unknown, done: (r: "close") => void) => nativeView(model, look, () => done("close"), signal, `${model.hub.env} · ${model.hub.scope}`)) as never, { signal, overlay: true });
      }
""" + was).replace('import { execFile, spawn } from "node:child_process";', 'import { execFile, spawn } from "node:child_process";\nimport { readFileSync } from "node:fs";')
open(p, "w").write(s)
P
