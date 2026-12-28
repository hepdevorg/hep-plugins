// One open omp or Pi panel with its keyboard, a fake hep and fake harness steps: for the tests of the panel, however it is drawn.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { mcpCase } from "./fake-mcp.mjs";
import { registerPanel } from "../src/scripts/panel.ts";

export const omp = { harness: "omp", profile: "fallback", provider: "hep-qa-infra", server: "hep-qa:hepm", environment: "qa" };
export const acme = "99999999-1111-2222-3333-aaaaaaaaaaaa", beta = "99999999-1111-2222-3333-bbbbbbbbbbbb";
export const width = s => Array.from(s.replace(/\x1b\[[\d;]*m|\p{Mark}/gu, "").replace(/界|\p{Emoji_Presentation}/gu, "xx")).length;
// Plain words unless a test asks for the emoji: they have to be complete without them.
Object.assign(process.env, { LC_ALL: "C", TERM: "xterm-256color" });
// Never this computer's clipboard or terminal: a test names the programs it wants.
for (const name of ["NO_COLOR", "DISPLAY", "WAYLAND_DISPLAY", "WSL_DISTRO_NAME", "WSL_INTEROP", "SSH_CONNECTION", "SSH_CLIENT", "SSH_TTY", "TMUX", "TERN_PANE", "STY", "ZELLIJ"]) delete process.env[name];
Object.defineProperty(process.stdout, "isTTY", { value: false, writable: true });
export const session = { input: 182_000, cached: 142_000, output: 9400, cost: .42, hidden: false, models: [{ name: "claude-opus-5-5", ours: false, input: 182_000, cached: 142_000, output: 9400, cost: .42 }] };
export const overview = (more = {}) => ({
  schema: "hep.overview/v1", env: "qa", checked_at: "2026-12-22T20:00:00Z", workspace: { id: acme, name: "Acme" },
  spending: { state: "ok", month_usd: "45.6", budgets: [{ name: "Yours", kind: "own", period: "month", used_percent: 45, limit_usd: "100.00", resets_at: "2027-01-01T00:00:00Z" }], url: "https://gateway.qa.hep.dev/s" },
  approvals: { state: "ok", waiting: 2, more: false, items: [{ id: "a", title: "First", url: "https://approvals.qa.hep.dev/a" }, { id: "b", title: "Second", url: "https://approvals.qa.hep.dev/b" }] },
  brain: { state: "ok", entries: 128, changed_7d: 12, needs_attention: 4, project: { slug: "launch", exists: true } },
  todo: { state: "unsupported" }, ...more,
});
export const connected = { mcp: { state: "connected", tools: 14 }, gateway: { model: "claude-opus-5-5", provider: "Anthropic", ours: false, count: 23, state: "ready" } };

// One open panel with its keyboard. hep's answers come from files the test writes.
export function fixture(t, { live = connected, actions = {}, target = omp, answer = overview(), checks = "", repo = true, project = "launch", lesson, ...more } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "hep-panel-")), bin = join(cwd, "bin"), root = join(cwd, "repo");
  mkdirSync(bin); mkdirSync(root);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  t.after(() => { process.env.PATH = path; rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });
  if (repo) execFileSync("git", ["init", "-q", root]);
  const put = (name, text) => writeFileSync(join(cwd, name), text);
  put("current", acme);
  if (answer) put("overview", JSON.stringify(answer));
  put("checks", checks || `{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"brain.config","state":"ok","reason":"configured","source":"checkout"},{"id":"brain.render","state":"ok","reason":"managed_block_present","source":"checkout"},{"id":"registry.installs","state":"ok","reason":"installed","source":"manifest"}`);
  writeFileSync(join(bin, "hep"), `#!/bin/sh
d='${cwd}'; echo "$@" >> $d/log; current=$(cat $d/current)
case "$1 $2" in
"alpha arena") [ "$3" = rooms ] && [ -f $d/rooms ] || exit 2; cat $d/rooms; echo;;
"overview "*) [ -f $d/slow ] && sleep 2; while [ -f $d/held ]; do sleep .05; done; [ -f $d/overview ] || exit $(cat $d/overviewcode 2>/dev/null || echo 2); cat $d/overview; echo; [ -f $d/linger ] && exec sleep 3; exit 0;;
"doctor "*) probe=''; case " $* " in *" --probe "*) probe=',{"id":"cli.workspace","state":"ok","reason":"authenticated","source":"accounts","workspace_id":"'$current'"}';; esac
 echo '{"schema_version":1,"observed_at":"'$(date -u +%FT%TZ)'","harness":"${target.harness}",${target.profile ? `"profile":"${target.profile}",` : ""}"environment":"qa","checks":['"$(cat $d/checks)$probe"']}';;
"workspaces list") for w in ${acme}:Acme ${beta}:Beta; do id=\${w%%:*}; now=false; [ $id = $current ] && now=true; list="$list\${list:+,}{\\"id\\":\\"$id\\",\\"name\\":\\"\${w#*:}\\",\\"current\\":$now}"; done; echo "{\\"env\\":\\"qa\\",\\"workspaces\\":[$list]}";;
"workspaces use") if [ -f $d/stuck ]; then trap 'sleep 0.6; echo '$3' > $d/current; exit 1' TERM; sleep 9 & wait; fi; echo $3 > $d/current;;
"login "*) printf 'To sign hep in to hepos (QA), open\\n  https://id.qa.hep.dev/device\\nand confirm the code ABCD-EFGH. Waiting…\\n' >&2
 case " $* " in *" --no-browser "*) ;; *) [ -n "$SSH_CONNECTION" ] || { echo page >> $d/pages; echo 'hep opened that page in your browser.' >&2; };; esac
 while [ ! -f $d/approve ]; do sleep .05; done;;
${mcpCase}
"brain scopes") [ -f $d/older ] && exit 2; [ -f $d/refused ] && exit 5; echo '{"scopes":[{"path":"/company"},{"path":"/projects/accounts"},{"path":"/projects/repo"},{"path":"/projects/BAD SLUG"},{"path":"/teams/core"}]}';;
"brain api") [ -f $d/refused ] && exit 5; echo '{"id":"'$(cat $d/key 2>/dev/null || echo $current)'"}';;
"brain init") echo $@ | grep -q -- "--workspace $current" || ! echo $@ | grep -q -- --workspace || exit 10; echo "project: $4" > .brain.yaml; printf '/.brain.local.yaml\\n/CLAUDE.local.md\\n' >> .gitignore; [ -f $d/moves ] && echo ${beta} > $d/current;;
"brain sync") [ "$3" = --help ] && { [ -f $d/guard ] && echo '      --workspace string'; exit 0; }
 echo $@ | grep -q -- "--workspace $current" || ! echo $@ | grep -q -- --workspace || exit 10
 [ "$3" = --check ] && { [ -f $d/drift ] && exit 4; exit 0; }
 [ -f $d/syncfail ] && { read -r code said < $d/syncfail; echo "hep: $said" >&2; echo 'hep: warning: something else' >&2; exit \${code:-1}; }
 echo x >> AGENTS.md; echo x >> CLAUDE.local.md; [ -f $d/moves ] && echo ${beta} > $d/current;;
"usage "*) [ -f $d/late ] && while [ -f $d/late ]; do sleep .05; done; cat $d/usage 2>/dev/null || exit 2; echo;;
"install --harness") [ -f $d/refuses ] && exit 4; case " $* " in *" --dry-run "*) cat $d/plan 2>/dev/null || echo '{"harnesses":[{"state":"new","files":["~/.omp/agent/extensions/x/index.ts"]}]}';; *) echo '{}';; esac;;
esac
exit 0
`, { mode: 0o700 });
  let component, size = { cols: 80, rows: 24 }, prompt = "", command;
  const notices = [], opened = [], status = [], drawn = [];
  const ui = {
    notify: message => notices.push(message), setStatus: (...args) => status.push(args), getEditorText: () => prompt, setEditorText(s) { prompt = s; },
    async custom(factory, { signal, ...options }) {
      drawn.push(options);
      const { promise, resolve, reject } = Promise.withResolvers();
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      component = (more.drawn ?? (rows => rows))(factory({ requestRender() {}, size: () => size, ...more.terminal }, { fg: (_, s) => s, bg: (_, s) => s, bold: s => s }, {}, resolve));
      try { return await promise; } finally { component.dispose(); component = undefined; }
    },
  };
  const ctx = { cwd: root, ui, hasUI: true, mode: "tui", isIdle: () => true, ...more.ctx };
  const all = { live: async () => live, can: () => ({ mcp: true, gatewayRefresh: true, gatewaySignIn: true, models: true }), openPage: async url => { opened.push(url); return true; }, ...actions };
  const { reset } = registerPanel({ registerCommand(_, config) { command = config; } }, "hep-qa", target, all, async () => width,
    { project: () => project, lesson, ...more.extras });
  const shown = () => component?.render(size.cols).join("\n") ?? "";
  const until = async pattern => {
    for (let i = 0; i < 300; i++) { if (pattern.test(shown())) { await sleep(1); return shown(); } await sleep(10); }
    assert.match(shown(), pattern);
  };
  const press = (...keys) => { for (const key of keys) component.handleInput({ up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", enter: "\r", esc: "\x1b" }[key] ?? key); };
  const focus = async label => { await until(/Connections/); for (let i = 0; i < 12 && !new RegExp(`› . ${label}`).test(shown()); i++) press("down"); await until(new RegExp(`› . ${label}`)); };
  return {
    ctx, root, put, notices, opened, status, drawn, shown, until, press, focus, reset, yes: () => press("up", "down", "enter"), pages: () => existsSync(join(cwd, "pages")) ? readFileSync(join(cwd, "pages"), "utf8").trim().split("\n").length : 0,
    bin: (name, script) => writeFileSync(join(bin, name), script.replaceAll("$d", cwd), { mode: 0o700 }), size: (cols, rows) => { size = { cols, rows }; },
    has: name => existsSync(join(cwd, name)), log: () => { try { return readFileSync(join(cwd, "log"), "utf8"); } catch { return ""; } },
    open: (args = "") => { const done = command.handler(args, ctx); return done; }, isOpen: () => component !== undefined, component: () => component,
    get prompt() { return prompt; }, set prompt(s) { prompt = s; },
  };
}

export const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();
export const connection = (provider, ...limits) => ({ provider, name: { anthropic: "Claude", openai: "ChatGPT" }[provider] ?? "OpenRouter", status: "active", plan: "Pro", account: { email: "private@example.com" }, limits: limits.map(([hours, left_percent, back, more]) => ({ kind: "window", window_seconds: hours * 3600, models: "all", reading: "read", left_percent, reached: left_percent === 0, resets_at: soon(back), ...more })) });
export const scarce = [connection("anthropic", [5, 62, 1], [168, 71, 72]), connection("openai", [5, 4, 30]), connection("openrouter", [5, null, 1, { kind: "key_limit", reading: "never" }])];
export const withLimits = (limits = scarce) => { const all = overview(); return { ...all, spending: { ...all.spending, today_usd: "1.23", budgets: [], limits } }; };
