// Claude Code's panel (plugins/*/hooks/panel.ts, as generated) over a mods API whose files and processes are real,
// in a throwaway directory with a fake hep. A call the API does not list, such as a model request or a submitted
// prompt, fails the test even where the panel catches it.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test, { afterEach } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { failure, listing, mcpCase, server } from "./fake-mcp.mjs";
import { checkout } from "../src/scripts/checkout.ts";
import { claudeCheckout } from "../src/scripts/claude-host.ts";
import { readGateway, readMcp } from "../src/scripts/claude-live.ts";
import { describe } from "../src/scripts/hub.ts";
import { layout } from "../src/scripts/panel-layout.ts";
import { hepVersion, newerPlugin, switchDetail, switchEffect, switchQuestion } from "../src/scripts/panel-state.ts";

const acme = "99999999-1111-2222-3333-aaaaaaaaaaaa", beta = "99999999-1111-2222-3333-bbbbbbbbbbbb";
const gateways = { prod: "https://gw.llm.hep.dev", qa: "https://gw.llm.qa.hep.dev" };
const signIn = "https://hepm.example/authorize?state=private";
const overview = (env, more = {}) => ({
  schema: "hep.overview/v1", env, checked_at: "2026-12-22T20:00:00Z", workspace: { id: acme, name: "Acme" },
  spending: { state: "ok", today_usd: "1.23", month_usd: "45.6", budgets: [], url: "https://gateway.qa.hep.dev/s",
    usage: { today: { requests: 3, own_connection_estimate: { micros: 4750000, unknown: 0 } }, month: { requests: 9, own_connection_estimate: { micros: 98800000, unknown: 0 } }, models: [] } },
  approvals: { state: "ok", waiting: 2, more: false, items: [{ id: "a", title: "First" }, { id: "b", title: "Second" }], url: "https://approvals.qa.hep.dev/proposals?queue=mine" },
  brain: { state: "ok", entries: 128, changed_7d: 12, needs_attention: 4 }, todo: { state: "unsupported" }, ...more,
});
let loads = 0;
const problems = [];
afterEach(() => assert.deepEqual(problems.splice(0), []));

async function fixture(t, { plugin = "hep-qa", env: more = {}, settings = {}, version = "2.1.353", interactive = true, surface = "terminal", platform = "linux", taken = false, repo = true, project = "launch", caches = {}, tools = ["authenticate", "complete_authentication"] } = {}) {
  const environment = plugin === "hep" ? "prod" : "qa", prefix = `mcp__plugin_${plugin}_hepm__`;
  const dir = mkdtempSync(join(tmpdir(), "hep-claude-")), root = join(dir, "repo"), bin = join(dir, "bin"), data = join(dir, "data");
  for (const path of [root, bin, data, join(dir, "home")]) mkdirSync(path);
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const put = (name, text) => writeFileSync(join(dir, name), text);
  if (repo) await new Promise(done => execFile("git", ["init", "-q", root], done));
  if (repo && project) writeFileSync(join(root, ".brain.yaml"), `version: 1\nproject: ${project}\n`);
  for (const [name, text] of Object.entries(caches)) { mkdirSync(join(data, name)); writeFileSync(join(data, name, "updates"), text); }
  put("current", acme); put("overview", JSON.stringify(overview(environment)));
  put("checks", `{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"brain.config","state":"ok","reason":"configured","source":"checkout"},{"id":"brain.render","state":"ok","reason":"managed_block_present","source":"checkout"},{"id":"brain.access","state":"skipped","reason":"approval_required","source":"settings"},{"id":"gateway.session","state":"ok","reason":"uses_cli_session","source":"credential_store"},{"id":"registry.installs","state":"ok","reason":"empty","source":"manifest"}`);
  writeFileSync(join(bin, "hep"), `#!/bin/sh
d='${dir}'; echo "$@" >> $d/log; current=$(cat $d/current)
case "$1 $2" in
"version "*) cat $d/version 2>/dev/null || echo '{"version":"v0.1.18","latest":"v0.1.18","update_available":false}';;
"overview "*) [ -f $d/overview ] || exit 2; cat $d/overview; echo; [ -f $d/linger ] && exec sleep 3; exit 0;;
"doctor "*) echo '{"schema_version":1,"observed_at":"'$(date -u +%FT%TZ)'","harness":"claude-code","environment":"${environment}","checks":['"$(case " $* " in *--probe*) cat $d/probe 2>/dev/null || cat $d/checks;; *) cat $d/checks;; esac)"']}';;
"workspaces list") list=''; for w in ${acme}:Acme ${beta}:Beta; do id=\${w%%:*}; now=false; [ $id = $current ] && now=true; list="$list\${list:+,}{\\"id\\":\\"$id\\",\\"name\\":\\"\${w#*:}\\",\\"current\\":$now}"; done; echo "{\\"env\\":\\"${environment}\\",\\"workspaces\\":[$list]}";;
"workspaces use") if [ -f $d/stuck ]; then trap 'echo TERM >> $d/signals; sleep 1.2; echo '$3' > $d/current; echo stored >> $d/signals; exit 1' TERM; trap 'echo HUP >> $d/signals' HUP; : > $d/trapped; sleep 9 > /dev/null 2>&1 & wait; fi; echo $3 > $d/current;;
"login "*) say() { printf 'To sign hep in, open\\n  https://id.qa.hep.dev/device\\nand confirm the code ABCD-EFGH.\\n' >&2; }
 [ -f $d/late ] && { trap 'echo TERM >> $d/signals; say; echo stored >> $d/signals; exit 1' TERM; sleep 9 > /dev/null 2>&1 & wait; }
 trap 'echo TERM >> $d/signals; sleep 0.4; echo stored >> $d/signals; exit 1' TERM; printf 'To sign hep in, open\\n  https://id.qa.hep.dev/device\\nand confirm the code ABCD-EFGH.\\n' >&2; [ -f $d/late-in ] && { while [ ! -f $d/approve ]; do sleep 0.05; done; exit 0; }; sleep 9 > /dev/null 2>&1 & wait;;
${mcpCase}
"brain scope") echo '{"scopes":[{"path":"/projects/accounts"},{"path":"/projects/repo"}]}';;
"brain api") echo '{"id":"'$current'"}';;
"alpha arena") [ "$3" = rooms ] && echo '{"workspace":"${acme}","rooms":["all","jobs"]}';;
"brain init") echo "project: $4" > .brain.yaml;;
"brain sync") [ "$3" = --help ] && exit 0; [ "$3" = --check ] && exit 0; echo x >> AGENTS.md;;
"status "*) cat "$d/status-$4" 2>/dev/null;;
"gateway refresh") trap 'echo TERM >> $d/signals' TERM; echo "hook $CLAUDECODE" >> $d/refresh; [ -f $d/slow-models ] && { sleep 1; echo done >> $d/refresh; }; [ -f $d/models ] && cp $d/models $d/home/.claude/settings.json; [ -f $d/refused ] && exit 4; echo '{"mapped":{},"rows":1,"changed":true}';;
"install --harness") case " $* " in *" --dry-run "*) echo '{"harnesses":[{"files":["~/.claude/settings.json"]}]}';; *) echo '{}';; esac;;
esac
`, { mode: 0o700 });
  writeFileSync(join(bin, "claude"), `#!/bin/sh\necho "claude $@" >> '${dir}/log'\ncase "$2" in list) cat '${dir}/plugins';; esac\n`, { mode: 0o700 });
  put("plugins", '[{"id":"hep-qa@hepos","version":"99.9.9"},{"id":"hep@hepos","version":"99.0.1"}]');
  writeFileSync(join(bin, "xdg-open"), `#!/bin/sh\necho "$1" >> '${dir}/opened'\n[ ! -f '${dir}/browser' ] || { trap 'echo TERM >> ${dir}/browser' TERM; sleep 4; echo closed >> '${dir}/browser'; }\n`, { mode: 0o700 });
  writeFileSync(join(bin, "gio"), `#!/bin/sh\necho "$2" >> '${dir}/opened'\n`, { mode: 0o700 });
  writeFileSync(join(bin, "xclip"), `#!/bin/sh\n[ ! -f '${dir}/noclip' ] || exit 1\necho "$*" >> '${dir}/clip'\ncat > '${dir}/copy'\nsleep 3 &\n`, { mode: 0o700 });
  const env = { HOME: join(dir, "home"), PATH: `${bin}:/usr/bin:/bin`, LANG: "C.UTF-8", TERM: "xterm", DISPLAY: ":77", ANTHROPIC_BASE_URL: "https://api.anthropic.com", ...more };
  let hooks = {};
  const timers = new Set(), logs = [], debug = [], ran = [], signals = [], kept = {}, children = new Map(), runs = new Set(), asked = [], behave = {};
  let box = "", held = "", drawn = "", field = false, open = false, keyed = false, answering = false, focused = 0, listed = tools, scrolls = 0, ring, rows, placement = "inline";
  const start = (argv, cwd) => new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: "pipe" });
    child.on("error", error => reject(new Error(`failed to start: ${error.code}`)));
    child.on("spawn", () => resolve(child));
  });
  const api = {
    session: { version: async () => ({ version }), model: async () => "claude-opus-5-5", cwd: async () => root, info: async () => ({ platform, transcriptPath: `/x/${acme}.jsonl` }), surfaces: async () => behave.surfaces ?? [surface], usage: async () => ({ cost: { usd: 1.129 } }) },
    env: { get: async name => env[name] },
    settings: { read: async ({ source }) => { assert.equal(source, "user"); return behave.settings ?? settings; } },
    config: { list: async () => [{ key: "theme", value: "dark" }] },
    tool: {
      list: async () => [{ name: "Bash" }, ...listed.map(name => ({ name: prefix + name }))],
      async call(input) { assert.deepEqual(input, { tool: `${prefix}authenticate` }); await behave.auth; if (behave.refuse) return { result: { status: "unsupported", message: "private" } }; return { result: { status: "auth_url", authUrl: signIn } }; },
    },
    clock: { after(ms, fn) { const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms === 1000 && behave.quick ? 10 : ms), cancel = () => { timers.delete(timer); clearTimeout(timer); }; timers.add(timer); t.after(cancel); return { cancel }; } },
    fs: {
      exists: async path => existsSync(path), read: async path => readFileSync(path, "utf8"), list: async path => readdirSync(path).map(name => ({ name })),
      async stat(path) { const s = lstatSync(path); return { kind: s.isFile() ? "file" : "dir", size: s.size, mtimeMs: s.mtimeMs, isLink: s.isSymbolicLink(), version: s.ctimeMs }; },
    },
    process: {
      hookEnv: async () => ({ CLAUDE_PLUGIN_DATA: data, CLAUDE_PLUGIN_ROOT: fileURLToPath(new URL(`../plugins/${plugin}`, import.meta.url)) }),
      async run(argv, { cwd, stdin = "" } = {}) {
        const child = await start(argv, cwd);
        child.stdin.on("error", () => {}).end(stdin);
        runs.add(child);
        child.on("exit", () => runs.delete(child));
        let stdout = "";
        child.stdout.on("data", chunk => { stdout += chunk; });
        return new Promise(resolve => child.on("close", exitCode => resolve({ exitCode, stdout, stderr: "", isStdoutTruncated: false })));
      },
      async open({ argv, cwd }) {
        const child = await start(argv, cwd), token = {}, pieces = [];
        let wake = () => {};
        const push = piece => { pieces.push(piece); wake(); };
        child.stdout.on("data", text => push({ stream: "stdout", text: String(text) }));
        child.stderr.on("data", text => push({ stream: "stderr", text: String(text) }));
        child.on("close", (code, signal) => push({ exit: { code, signal } }));
        children.set(token, { child, async next() { while (!pieces.length) await new Promise(resolve => { wake = resolve; }); return pieces.shift(); } });
        return { token };
      },
      send: async ({ token, text }) => { children.get(token).child.stdin.write(text); },
      end: async ({ token }) => { children.get(token).child.stdin.end(); },
      read: ({ token }) => children.get(token).next(),
      signal: async ({ token, signal, to }) => { signals.push(`${signal} ${to}`); children.get(token).child.kill(signal); },
    },
    command: {
      async register(spec) { if (taken) throw new Error("taken"); assert.deepEqual([spec.name, spec.immediate], [plugin, interactive || undefined]); },
      async run({ command, args }) { ran.push(`/${command}${args ? ` ${args}` : ""}`); await behave.command; },
    },
    // The prompt under the panel. Claude Code tells of a change that nobody typed.
    prompt: { read: async () => ({ text: box, cursor: box.length }), async fill({ text, mode }) { if (behave.dialog) return { isFilled: false, refusal: "dialog", text: box, cursor: 0 }; box = mode === "append" ? box + text : text; await (hooks["prompt.change"] ?? passes)($, { text: box, cursor: box.length, origin: { kind: "plugin", name: plugin } }, async e => e); return { isFilled: true, text: box, cursor: box.length }; } },
    // Claude Code keeps it over a reload.
    state: { get: async ({ key }) => ({ value: kept[key], version: 0 }), async set({ plugin: owner, key }, value) { assert.equal(owner, plugin); kept[key] = value; return { isSet: true, version: 1 }; } },
    ui: {
      async focus({ requestId, key }) { assert.equal(requestId, plugin); if ([...nodes(draw())].some(n => n.key === key)) field = true; return {}; },
      log(line, { to } = {}) { (to === "debug" ? debug : logs).push(line); }, invalidate() {}, toast: text => logs.push(text),
      resolve: () => behave.broken ? undefined : Object.fromEntries(["Box", "Button", "Input", "Link", "Text"].map(type => [type, props => ({ type, ...props })])),
      async open(pane) { assert.equal(pane.focus, true); if (behave.unopened) throw new Error("no pane"); if (behave.hidden) return { isPlaced: false }; if (!interactive && surface === "terminal") return { isPlaced: false }; open = true; if (!box) focused++; if (!box && !answering) keyed = true; rows = pane.rows; ring = undefined; if (pane.placement === "full" && !behave.noWindow) placement = "full"; return { isPlaced: true }; },
      async close() { open = false; placement = "inline"; },
      async copy({ text, surface }) { asked.push([surface, text]); return behave.uncopied ? { isCopied: false, reason: "no-clipboard" } : { isCopied: true }; },
      async scroll({ in: id, to }) { assert.deepEqual([id, to], [plugin, "start"]); scrolls++; return {}; },
    },
  };
  const strict = (target, path) => new Proxy(target, { get(value, name) {
    if (!(name in value)) { problems.push(`unexpected call: ${path}.${String(name)}`); throw new Error("unexpected call"); }
    return typeof value[name] === "object" ? strict(value[name], `${path}.${String(name)}`) : value[name];
  } });
  const $ = strict(api, "$");
  const load = async () => {
    const { register } = await import(`../plugins/${plugin}/hooks/panel.ts?${++loads}`);
    hooks = {};
    register((name, ...rest) => {
      if (name === "ui.render" && rest[0].component === "AbovePrompt") (hooks[name] ??= (...args) => hooks[name].pane(...args)).band = rest.at(-1);
      else if (name === "ui.render") (hooks[name] ??= (...args) => hooks[name].pane(...args)).pane = rest.at(-1);
      else if (name === "command.run" && rest.length === 1) hooks["any command"] = rest[0];
      else hooks[name] = rest.at(-1);
      return { catch() {} };
    });
    await hooks["session.start"]($, { isInteractive: interactive }, async e => e);
  };
  await load();
  const size = { width: 90, height: 30, window: 60 };
  const draw = () => hooks["ui.render"]($, { component: "Pane", surface, requestId: plugin, viewport: { columns: size.width, rows: size.window, isFullscreen: true }, props: { placement, bodyColumns: size.width, scroll: { offset: 0, bodyRows: size.height } } }, () => undefined);
  const lines = node => typeof node === "string" ? [node] : !node || node.display === "none" ? [] : node.type === "Text" || node.type === "Button" || (node.type === "Box" && node.flexDirection !== "column")
    ? [node.children.flatMap(lines).join(node.flexDirection === "row" ? "  " : "")] : (node.children ?? []).flatMap(lines);
  const nodes = function* (node) { if (node && typeof node === "object") { yield node; for (const child of node.children ?? []) yield* nodes(child); } };
  // What Claude Code's highlight can be on, in the order Tab takes.
  const stops = () => [...nodes(draw())].filter(n => n.type === "Button" && !n.hotkey);
  const move = by => {
    const keys = stops().map(n => n.key), at = keys.indexOf(ring);
    return hooks["ui.focus"]($, { component: "Pane", requestId: plugin, element: keys.at(at < 0 ? (by > 0 ? 0 : -1) : (at + by) % keys.length), origin: { kind: "person" } }, ({ element }) => { ring = element; return {}; });
  };
  // What a terminal gives at once: a paste, and keys that Claude Code reads together. They go to the field that has the
  // keys, or else to the prompt. Enter sends what stands there, and a refused text goes back into the prompt.
  // While it waits for the panel's answer about them it gives the pane no keys, and says nothing about it.
  const sent = [], input = () => placement !== "full" && open && field && [...nodes(draw())].find(n => n.type === "Input" && n.key === "text");
  const composer = { kind: "composer" }, passes = (_, e, next) => next(e);
  async function type(typed, { enter = false, origin = composer } = {}) {
    const at = input();
    // It keeps its text until it is drawn with another.
    if (at) { if (at.value !== drawn) held = drawn = at.value; at.onInput(held += typed); if (enter) at.onSubmit(held); return sleep(5); }
    keyed = false; answering = true;
    const before = box, edited = await (hooks["prompt.edit"] ?? passes)($, { origin: composer, text: box, cursor: box.length, start: box.length, end: box.length, inputText: typed }, async e => ({ text: e.text + e.inputText, cursor: 0 }));
    box = edited.text; answering = false;
    if (!enter) return sleep(5);
    const text = before + typed;
    box = "";
    if (text.startsWith("/")) { const told = await (hooks["any command"] ?? passes)($, { command: text.slice(1), args: "", origin }, async () => { sent.push(text); return {}; }); if (told.text) logs.push(told.text); return sleep(5); }
    const answer = await (hooks["prompt.submit"] ?? passes)($, { text, wait: false, origin }, async e => { sent.push(e.text); return { text: e.text }; });
    if (answer.drop) { box = text; await (hooks["prompt.change"] ?? passes)($, { text, cursor: text.length, origin: { kind: "engine" } }, async e => e); }
    await sleep(5);
  }
  const f = {
    type, sent, prompt: () => box, draft(text) { box = text; },
    // A command that waited until Claude had finished, and a prompt that the history puts back.
    async waited(command) { await hooks["any command"]($, { command, args: "", origin: composer }, async () => { sent.push(`/${command}`); return {}; }); },
    async recall(text, kind = "history") { box = text; await hooks["prompt.change"]($, { text, cursor: 0, origin: { kind } }, async e => e); await sleep(5); },
    // Another surface of the same session draws the panel too.
    async drawnOn(other) { behave.surfaces = [surface, other]; await hooks["ui.render"]($, { component: "Pane", surface: other, requestId: plugin, props: { placement, bodyColumns: 90, scroll: { offset: 0, bodyRows: 30 } } }, () => undefined); }, unfocus() { field = false; }, keyed: () => keyed, hasField: () => Boolean(input()),
    // Claude Code's own handling of Tab and Enter, for a key the panel does not take, and for keys that arrive at
    // once, which it never shows the panel.
    async tab(shift, together = false) { if (together || await hooks["ui.key"]($, { component: "Pane", requestId: plugin, key: "tab", ...(shift && { shift }) }, () => "claude") === "claude") await move(shift ? -1 : 1); await sleep(5); },
    async enter(together = false) { if (together || await f.key("return") === "claude") stops().find(n => n.key === ring)?.onPress(); await sleep(5); },
    ring: () => ring && lines(stops().find(n => n.key === ring)).join(""),
    asked, copied: () => { try { return readFileSync(join(dir, "copy"), "utf8"); } catch { return ""; } },
    // What stands under the panel's frame. collapsed is the person's own choice.
    async below(isCollapsed = false, maxRows = 20) { return hooks["ui.render"].band($, { component: "AbovePrompt", surface, requestId: "band", props: { bodyColumns: size.width, isCollapsed, maxRows } }, () => undefined); },
    behave, timers, say: text => hooks["session.append"]($, { door: "notice", message: { content: [{ type: "text", text }] } }, async e => e),
    // What Claude Code does to everything a plugin started, and all below it, when it reloads the plugin or quits.
    async end() {
      const roots = [...[...children.values()].map(c => c.child), ...runs].filter(c => c.exitCode === null && c.signalCode === null).map(c => c.pid);
      const table = await new Promise(done => execFile("ps", ["-A", "-o", "pid=,ppid="], (_, out) => done(out.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number)))));
      const tree = roots.flatMap(function below(pid) { return [...table.filter(([, parent]) => parent === pid).flatMap(([child]) => below(child)), pid]; });
      for (const signal of ["SIGTERM", "SIGKILL"]) { for (const pid of tree) try { process.kill(pid, signal); } catch {} await sleep(200); }
      return tree.length;
    },
    async reload() { await f.end(); open = false; await load(); },
    dir, root, put, logs, debug, get opened() { try { return readFileSync(join(dir, "opened"), "utf8").trim().split("\n"); } catch { return []; } }, ran, signals, size, settings, env,
    // The stuck hep can now take a signal: before that, one ends it at once.
    async trapped() { for (let i = 0; i < 500 && !f.has("trapped"); i++) await sleep(10); assert.ok(f.has("trapped")); },
    has: name => existsSync(join(dir, name)), log: () => { try { return readFileSync(join(dir, "log"), "utf8"); } catch { return ""; } },
    shown: () => lines(draw()).join("\n"), nodes: () => [...nodes(draw())], isOpen: () => open, focused: () => focused, scrolls: () => scrolls, rows: () => rows, connect() { listed = ["brain_recall", "todo_list"]; },
    run: (args = "") => hooks["command.run"]($, { args }),
    async key(...names) { const answers = []; for (const key of names) { answers.push(await hooks["ui.key"]($, { component: "Pane", requestId: plugin, key }, () => "claude")); const hot = answers.at(-1) === "claude" && placement !== "full" && [...nodes(draw())].find(n => n.type === "Button" && n.hotkey === key); if (hot) void hot.onPress(); await sleep(5); } return answers.at(-1); },
    // Esc in the whole window is Claude Code's: it gives the panel its place back, without the keys.
    leave() { placement = "inline"; }, placement: () => placement,
    async until(pattern) { for (let i = 0; i < 400; i++) { if (pattern.test(f.shown())) return f.shown(); await sleep(10); } assert.match(f.shown(), pattern); },
    async to(label) { const at = new RegExp(`› . (?:\\S+ | {3})?${label}`, "u"); for (let i = 0; i < 14 && !at.test(f.shown()); i++) await f.key("down"); assert.match(f.shown(), at); },
    // Escape as Claude Code handles it when the panel does not, and the pane's own close mark.
    async escape() { if (await f.key("escape") === "claude") await f.close(); },
    async close() { await hooks["ui.close"]($, { id: plugin, origin: { kind: "person" } }, async () => { open = false; }); await sleep(5); },
    async ready(args) { const answer = await f.run(args); await f.until(/Brain +128 entries/); await f.until(/Workspace +Acme/); return answer; },
  };
  return f;
}
// What a panel says, without its rules.
const text = s => s.replace(/[\s┈]+/g, " ");

test("/hep-qa shows spending first and one repair, and sends nothing to a model", async t => {
  const f = await fixture(t);
  f.put("linger", "");
  const started = Date.now();
  assert.deepEqual(await f.ready(), {});
  assert.ok(Date.now() - started < 2000, "one line is the answer, hep may live on");
  const shown = await f.until(/about \$1\.13 at list prices · not hepos/);
  assert.match(shown, /hepos · QA · Claude Code/);
  assert.ok(shown.indexOf("Spend") < shown.indexOf("need you"));
  assert.match(shown, /Today +hepos +\$1\.23 +🔑 BYOK +~\$4\.75/);
  assert.match(shown, /› ▲ +MCP +Signed out +⏎ Sign in/);
  assert.match(shown, /claude-opus-5-5 · Anthropic, not hepos/);
  assert.deepEqual(f.log().trim().split("\n").sort(), ["doctor --harness claude-code --env qa --json", "overview --env qa --project launch --json", "usage --env qa --json", "version --json --check"]);
  await f.key("r");
  await sleep(200);
  assert.deepEqual([f.logs, f.debug, f.ran, f.opened], [[], [], [], []]);
  await f.escape();
  assert.equal(f.isOpen(), false);
});

test("j joins a hepos Arena room by the command the person could type, and leaves the one the session is in", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.key("j");
  await f.until(/#jobs/);
  await f.key("down"); await f.key("return");
  await f.until(/Join as @claude-code-launch/);
  await sleep(700);
  await f.key("right");
  for (let i = 0; i < 300 && !f.ran.length; i++) await sleep(10);
  assert.deepEqual(f.ran, ["/hep-qa:arena join jobs --name claude-code-launch"]);
  const rooms = join(f.env.HOME, ".local/state/hep/arena");
  mkdirSync(rooms, { recursive: true });
  writeFileSync(join(rooms, `qa-${acme}.pid`), `${process.pid}\n`);
  await f.ready();
  await f.key("j");
  await sleep(200);
  assert.match(f.log(), new RegExp(`alpha arena leave --env qa --session ${acme}`));
});

test("a panel that cannot be drawn closes with one sentence", async t => {
  const f = await fixture(t);
  await f.ready();
  f.behave.broken = true;
  assert.equal(f.shown(), "");
  await sleep(20);
  assert.deepEqual([f.isOpen(), f.logs], [false, ["The hepos panel closed, because it could not be drawn. In a terminal: hep doctor --harness claude-code --env qa"]]);
});

test("the green of the brand is only in hepos, and colors are Claude Code's own", async t => {
  const f = await fixture(t);
  await f.ready();
  const green = f.nodes().filter(n => n.type === "Text" && n.color === "#86d489").map(n => n.children.join(""));
  assert.ok(green.includes("os") && green.every(s => s === "os" || /^ *\$/.test(s)), `${green}`);
  assert.ok(f.nodes().some(n => n.type === "Text" && n.color === "ide" && /4\.75/.test(n.children[0])));
  await f.escape();
});

test("text that arrives at once goes into the search or nowhere, never into Claude's prompt", async t => {
  const f = await fixture(t);
  await f.ready();
  assert.ok(f.hasField());
  const nothing = () => assert.deepEqual([f.prompt(), f.sent, f.ran], ["", [], []]);
  // The panel's first screen, a question and an open page: no key, no choice, no text.
  for (const [typed, enter] of [["pasted words"], ["rm"], ["not this", true], ["!touch x", true], ["/clear", true]]) await f.type(typed, { enter });
  nothing();
  assert.match(f.shown(), /At a glance/);
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.type("yes\nyes\n", { enter: true });
  assert.match(f.shown(), /Sign in to MCP\?/); nothing();
  await f.key("escape");
  await f.to("Workspace"); await f.key("return"); await f.until(/Search/);
  await f.type("Be"); assert.match(f.shown(), /Search +Be▏/);
  await f.key("t"); await f.type("a"); assert.match(f.shown(), /Search +Beta▏/);
  await f.key("backspace"); await f.type("a", { enter: true }); assert.match(f.shown(), /Search +Beta▏/, "Enter among them chooses nothing");
  await f.type(" of\nmine\n"); assert.match(f.shown(), /Search +Beta of mine▏/); nothing();
  await f.key("escape"); await f.key("return"); await f.until(/Search/);
  await f.type("Ac"); assert.match(f.shown(), /Search +Ac▏/, "nothing of before");
  await f.key("escape", "escape"); await f.until(/At a glance/).catch(() => {});
  if (f.isOpen()) await f.close();
  // It is the person's again.
  await f.type("hello", { enter: true });
  assert.deepEqual(f.sent, ["hello"]);
});

test("text that arrives at once is searched for, whichever way it came", async t => {
  const f = await fixture(t, { tools: ["brain_recall", "todo_list"] });
  f.put("list--", listing([server("alpha")])); f.put("list-notion-", listing([server("notion")])); f.put("list-notion x-", listing([server("zed")]));
  await f.ready();
  await f.to("MCP"); await f.key("return"); await f.until(/› ● Alpha/);
  await f.type("no\n"); await f.type("tion"); await f.until(/Search notion▏ *\n[^]*› ● Notion/);
  f.unfocus();
  await f.type(" x", { enter: true });
  await f.until(/Search notion x▏ *\n[^]*› ● Zed/);
  assert.deepEqual([f.log().match(/^mcp .*/gm).at(-1), f.opened, f.prompt(), f.sent], ["mcp list --env qa --json --limit 20 -- notion x", [], "", []]);
  await f.key("escape", "escape");
});

test("where the panel's field has not got the keys, the prompt still takes and sends nothing", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.to("Workspace"); await f.key("return"); await f.until(/Search/);
  f.unfocus();
  const before = f.focused();
  await f.type("Be"); assert.match(f.shown(), /Search +Be▏/);
  for (let i = 0; i < 100 && !f.keyed(); i++) await sleep(10);
  assert.ok(f.keyed() && f.focused() > before, "the panel gets the keys back");
  await f.type("ta", { enter: true }); assert.match(f.shown(), /Search +Beta▏/);
  await f.type("/clear", { enter: true });
  assert.deepEqual([f.prompt(), f.sent, f.logs.splice(0)], ["", [], ["/clear was not run, because the hepos panel is open."]]);
  // One that was typed before the panel opened and waited for Claude to finish still runs.
  await sleep(600);
  await f.waited("compact");
  assert.deepEqual([f.sent.splice(0), f.logs], [["/compact"], []]);
  // What does not come from this keyboard is not the panel's.
  await f.type("from a phone", { enter: true, origin: { kind: "bridge" } });
  assert.deepEqual(f.sent, ["from a phone"]);
  await f.close();
  assert.equal(f.prompt(), "", "refused text does not come back");
});

test("a draft of the person's own waits while the panel is open, and comes back", async t => {
  const f = await fixture(t);
  f.draft("my own draft");
  await f.ready();
  assert.equal(f.prompt(), "");
  await f.escape();
  await sleep(10);
  assert.deepEqual([f.isOpen(), f.prompt(), f.sent], [false, "my own draft", []]);
});

test("a draft is never lost: not by a reload, a dialog, an older prompt or what is typed meanwhile", async t => {
  const f = await fixture(t);
  f.draft("my own draft");
  await f.ready();
  assert.equal(f.prompt(), "");
  // An older prompt from the history does not take its place, and another text joins it.
  await f.recall("an old prompt"); assert.equal(f.prompt(), "");
  await f.recall("dictated", "engine"); assert.equal(f.prompt(), "");
  await f.reload(); await sleep(20);
  assert.equal(f.prompt(), "my own draft\ndictated", "after a reload");
  await f.ready(); await sleep(20); assert.equal(f.prompt(), "");
  f.behave.dialog = true;
  await f.close(); await sleep(20);
  assert.equal(f.prompt(), "", "Claude Code asks something and takes no text");
  f.draft("typed meanwhile"); f.behave.dialog = false;
  await sleep(700);
  assert.equal(f.prompt(), "typed meanwhile\nmy own draft\ndictated");
  await f.reload(); await sleep(20);
  assert.equal(f.prompt(), "typed meanwhile\nmy own draft\ndictated", "and only once");
  assert.deepEqual(f.sent, []);
});

test("a long paste, which Claude Code puts into its prompt as one word, never comes back into it", async t => {
  const f = await fixture(t), word = "[Pasted text #1 +39 lines]";
  await f.ready();
  // Right after the panel opened it can be the draft that Claude Code had put aside.
  await f.recall(`${word} and my words`, "engine"); assert.equal(f.prompt(), "");
  await sleep(1000);
  await f.recall(word, "engine"); assert.equal(f.prompt(), "");
  await f.close(); await sleep(20);
  assert.equal(f.prompt(), `${word} and my words`);
});

test("with a phone or an app on the same session, text goes where it was typed and the terminal still sends nothing by itself", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.drawnOn("desktop");
  f.unfocus();
  // Nobody can tell which of the two prompts this is.
  await f.type("on the phone"); assert.equal(f.prompt(), "on the phone");
  await f.type(" or here", { enter: true });
  assert.deepEqual([f.sent, f.prompt(), f.isOpen()], [[], "on the phone or here", false], "refused, not lost, and free to send");
  await f.type("", { enter: true }); assert.deepEqual(f.sent, ["on the phone or here"]);
});

test("a panel that Claude Code does not show gives the prompt back", async t => {
  const f = await fixture(t);
  await f.ready();
  f.unfocus(); f.behave.hidden = true;
  await f.type("for Claude");
  assert.deepEqual([f.prompt(), f.isOpen()], ["for Claude", false]);
  f.behave.hidden = false;
  await f.type(" now", { enter: true }); assert.deepEqual(f.sent, ["for Claude now"]);
});

test("what is sent while the panel is still opening waits too, and never longer than two seconds", async t => {
  const f = await fixture(t);
  const opened = f.run();
  await f.type("early", { enter: true });
  assert.deepEqual(f.sent, []);
  await opened; await f.until(/At a glance/);
  await f.close(); await sleep(10);
  assert.equal(f.prompt(), "early");
  const stuck = await fixture(t);
  stuck.behave.unopened = true;
  await stuck.run().catch(() => {});
  await stuck.type("first", { enter: true }); assert.deepEqual(stuck.sent, []);
  await sleep(2100);
  stuck.draft(""); await stuck.type("second", { enter: true }); assert.deepEqual(stuck.sent, ["second"]);
});

test("another app has its own prompt beside the panel, and the panel leaves that alone", async t => {
  const f = await fixture(t, { surface: "desktop" });
  await f.ready();
  assert.ok(!f.hasField());
  await f.type("hello", { enter: true });
  assert.deepEqual(f.sent, ["hello"]);
  await f.close();
});

test("every question starts on yes, and a second Enter agrees to nothing", async t => {
  const f = await fixture(t);
  await f.ready();
  const quiet = () => f.log().split("\n").filter(line => /use |--yes|claude |brain init/.test(line));
  for (const [row, open, question] of [["MCP", [], /Sign in to MCP\?/], ["Gateway", [], /Set up hepos models\?/], ["Brain", ["right", "down"], /Allow Brain reads\?/], ["Workspace", [], /Search/]]) {
    await f.to(row);
    await f.key(...open, "return");
    await f.until(question);
    if (row === "Workspace") { await f.key("return"); await f.until(/Switch CLI workspace · QA\?/); }
    assert.match(f.shown(), / Cancel/); assert.doesNotMatch(f.shown(), /› +(?:\[ )?Cancel/);
    await f.key("return", "right");
    assert.match(f.shown(), / Cancel/);
    await f.key("left");
    await f.until(/At a glance|Connections/);
  }
  assert.deepEqual(quiet(), []);
  assert.deepEqual([f.opened, f.ran], [[], []]);
  await f.escape();
});

test("hepm signs in from the panel, and its address is only in the clipboard", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.key("return");
  await f.until(/Claude Code keeps the sign-in/);
  await f.key("up", "down", "return");
  const page = await f.until(/Finish the sign-in in your browser/);
  assert.match(text(page), /Then Claude Code asks whether that was you\. Choose Yes there\./);
  assert.match(text(await f.until(/Nothing opened\?/)), /Nothing opened\? The address is in your clipboard: paste it in a browser\. .*a Show address c Copy again Esc Cancel/);
  assert.doesNotMatch(f.shown(), /https:|private/);
  assert.equal(f.copied(), signIn);
  assert.equal(readFileSync(join(f.dir, "clip"), "utf8"), "-selection clipboard\n", "the address is no argument");
  f.put("copy", "");
  await f.key("c");
  await f.until(/Copied again\. Paste it in a browser\./);
  assert.equal(f.copied(), signIn);
  await sleep(100);
  assert.deepEqual(f.opened, [signIn]);
  const before = f.focused();
  f.connect();
  await f.until(/2 tools ready/);
  assert.match(f.shown(), /MCP is connected/);
  assert.equal(f.focused(), before + 1, "its own question took the keys");
  assert.deepEqual([f.logs, f.debug, f.ran], [[], [], []]);
  await f.key("right");
  await f.until(/› +Search *\n +Manage/);
  await f.key("down", "return");
  await sleep(20);
  assert.deepEqual([f.ran, f.isOpen()], [["/mcp"], false]);
});

test("Enter on a connected MCP searches as one types, and opens the page of the server that is chosen", async t => {
  const f = await fixture(t, { tools: ["brain_recall", "todo_list"] });
  f.put("overview", JSON.stringify(overview("qa", { mcp: { state: "ok", connected: 1, needs_you: 1, more: false } })));
  f.put("list--", listing([server("alpha"), server("notion", "needs_connecting", "connect")], "c1")); f.put("list--c1", listing([server("zed", "can_request", "request")]));
  f.put("list-no x-", listing([server("notion", "needs_connecting", "connect")]));
  await f.ready();
  await f.to("MCP");
  await f.until(/MCP +2 tools ready · 1 to connect +⏎ Search/);
  await f.key("return");
  await f.until(/MCP servers +Acme\n[^]*Search ▏[^]*› ● Alpha +Connected/);
  await f.key("down");
  await f.until(/› ◆ Notion[^]*○ Zed[^]*⏎ Connect/);
  await f.key("n", "o", "space", "x");
  await f.key("right", "left");
  assert.match(f.shown(), /Search no x▏ +Searching…/, "an arrow is no text, and leaves what was typed");
  await f.key("return");
  await f.until(/Search no x▏\n[^]*› ◆ Notion[^]*About notion[^]*⏎ Connect/);
  assert.deepEqual([f.opened, f.log().match(/^mcp .*/gm)], [[], ["mcp list --env qa --json --limit 50", "mcp list --env qa --json --limit 20 --cursor c1", "mcp list --env qa --json --limit 20 -- no x"]]);
  await f.key("return");
  await f.until(/MCP servers[^]*Opening Notion in your browser · address copied/);
  for (let i = 0; i < 100 && !f.opened.length; i++) await sleep(10);
  assert.deepEqual([f.opened, f.copied()], [["https://app.mcp.qa.hep.dev/catalog/notion"], "https://app.mcp.qa.hep.dev/catalog/notion"]);
  // Three lines are the least that Claude Code gives a pane.
  f.size.height = 3; assert.match(f.shown(), /^ {2}Opening Notion[^\n]*\n› ◆ Notion +Needs your account *\n↑?[^\n]*⏎ Connect +Esc Back$/); f.size.height = 30;
  f.put("list-no xy-.fail", failure(5, "auth", "signed_out"));
  await f.key("y");
  await f.until(/hep is signed out, and the search needs its sign-in\.[^]*› +Sign in/);
  await f.key("return");
  await f.until(/Sign hep in to hepos\?/);
  await f.key("escape");
  await f.until(/MCP servers/);
  await f.key("escape");
  await f.until(/At a glance/);
  await f.escape();
});

test("in another app a press on a server opens its page, and a press helps where there is no list", async t => {
  const f = await fixture(t, { interactive: false, surface: "vscode", tools: ["brain_recall"] });
  f.put("list--", listing([server("alpha"), server("beta")])); f.put("list--.fail", failure(1, "failure", "timeout"));
  assert.deepEqual(await f.run(), {});
  await f.until(/Brain +128 entries/);
  const press = async key => { const button = f.nodes().find(n => n.type === "Button" && n.key === key); assert.ok(button, key); button.onPress(); await sleep(20); };
  await press("row-hepm");
  await f.until(/hepos MCP did not answer\./);
  rmSync(join(f.dir, "list--.fail"));
  await press("row-");
  await f.until(/Beta/);
  await press("row-beta");
  await f.until(/Opening Beta in your browser/);
  for (let i = 0; i < 100 && !f.opened.length; i++) await sleep(10);
  assert.deepEqual(f.opened, ["https://app.mcp.qa.hep.dev/catalog/beta"]);
  f.nodes().find(n => n.type === "Input").onInput("none"); f.put("list-none-", listing([]));
  await f.until(/No MCP server has all these words\./);
  await press("back");
  await f.until(/At a glance/);
  await f.close();
});

test("a shows the address under the frame as one text, and only there", async t => {
  const f = await fixture(t);
  await f.ready();
  assert.equal(await f.below(), undefined);
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  assert.deepEqual([f.copied(), f.asked], ["", []], "nothing is copied before a yes");
  await f.key("up", "down", "return");
  await f.until(/Nothing opened\?/);
  await f.key("a");
  assert.match(text(f.shown()), /Open the address below\. a Hide address c Copy again Esc Cancel/);
  assert.doesNotMatch(f.shown(), /https:/);
  const band = await f.below();
  assert.deepEqual(band.children.slice(1).map(({ type, children }) => [type, children.map(({ type, href }) => [type, href])]), [["Text", [["Link", signIn]]]]);
  assert.equal(f.rows(), 3, "the panel makes room for it");
  await f.key("a");
  assert.equal(await f.below(), undefined);
  assert.match(f.shown(), /Nothing opened\?/);
  assert.equal(f.rows(), 28);
  await f.key("a", "escape");
  await f.until(/Sign-in canceled/);
  assert.equal(await f.below(), undefined);
  assert.equal(f.rows(), 28);
  await f.escape();
  assert.deepEqual([f.logs, f.debug], [[], []]);
});

test("without room below, a shows the address alone in the window, never in the frame", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.key("up", "down", "return");
  await f.until(/Nothing opened\?/);
  const alone = async () => { for (let i = 0; i < 100 && f.placement() !== "full"; i++) await sleep(10); assert.equal(f.placement(), "full"); };
  const back = async () => { f.leave(); const before = f.focused(); f.shown(); await sleep(10); assert.equal(f.focused(), before + 1, "the keys come back"); assert.match(f.shown(), /Nothing opened\?[^]*a Show address/); };
  // A small window goes there at once.
  f.size.window = 24;
  f.shown();
  await f.key("a");
  await alone();
  assert.equal(f.shown(), `Finish the sign-in in your browser\n \nOpen the address below.\n \n`);
  assert.deepEqual(f.nodes().filter(n => n.type === "Link").map(n => n.href), [signIn]);
  assert.equal(await f.below(), undefined);
  await sleep(350);
  assert.equal(f.shown().startsWith("Finish"), true, "it stays");
  await back();
  // In a bigger one, what is left below the panel can still be too little, or folded away.
  f.size.window = 60;
  for (const [folded, room] of [[true, 20], [false, 1]]) {
    f.shown();
    f.size.height = 3;
    await f.key("a");
    f.shown();
    await f.below(folded, room);
    await alone();
    f.shown();
    f.size.height = 30;
    await back();
  }
  // Where Claude Code gives no window either, there is no broken selection to make.
  f.behave.noWindow = true;
  f.size.window = 24;
  f.shown();
  await f.key("a");
  assert.match(text(await f.until(/make this window larger/)), /Press c to copy the address, or make this window larger to see it\. a Show address c Copy again Esc Cancel/);
  assert.equal(f.nodes().some(n => n.type === "Link"), false);
  // A sign-in that ends meanwhile says so there.
  f.behave.noWindow = false;
  await f.key("a");
  await alone();
  f.connect();
  await f.until(/MCP is connected\n \nEsc Back/);
  f.leave();
  await f.until(/2 tools ready/);
  await f.escape();
  assert.deepEqual([f.logs, f.debug], [[], []]);
});

test("Esc keeps the clipboard as it is, whatever address comes later", async t => {
  const f = await fixture(t);
  f.put("checks", '{"id":"cli.session","state":"failed","reason":"signed_out","source":"credential_store"}');
  f.put("late", "");
  await f.run("workspace");
  await f.until(/Workspace +Signed out/);
  await f.key("return");
  await f.until(/Sign hep in to hepos\?/);
  await f.key("up", "down", "return");
  await f.until(/Starting the sign-in/);
  await sleep(100);
  await f.key("escape");
  await f.until(/Sign-in canceled/);
  for (let i = 0; i < 200 && !/stored/.test(f.has("signals") && readFileSync(join(f.dir, "signals"), "utf8")); i++) await sleep(10);
  await sleep(100);
  assert.deepEqual([f.copied(), f.asked], ["", []]);
  await f.escape();
});

test("a copy is claimed only when a program took it, and other apps answer for their own clipboard", async t => {
  const signIn_ = async (f, key) => { await f.run(); await f.until(/Brain +128 entries/); await f.to("MCP"); await f.key("return"); await f.until(/Sign in to MCP\?/); await f.key("up", "down", "return"); return text(await f.until(/Nothing opened\?/)); };
  for (const [what, options, prepare, says, asked] of [
    ["over SSH", { env: { SSH_CONNECTION: "10.0.0.1 1 10.0.0.2 22" } }, () => {}, /The address was sent to your terminal's clipboard: paste it/, "terminal"],
    ["in a tmux that started here and is now used over SSH", { env: { TMUX: "x" } }, f => writeFileSync(join(f.dir, "bin", "tmux"), "#!/bin/sh\necho 'SSH_CONNECTION=10.0.0.1 1 10.0.0.2 22'\n", { mode: 0o700 }), /The address was sent to your terminal's clipboard: paste it/, "terminal"],
    ["without a program", {}, f => f.put("noclip", ""), /The address was sent to your terminal's clipboard: paste it/, "terminal"],
    ["with no clipboard at all", {}, f => { f.put("noclip", ""); f.behave.uncopied = true; }, /Nothing opened\? Show the address and open it yourself\. a Show address Esc Cancel/, "terminal"],
    ["in VS Code", { interactive: false, surface: "vscode" }, () => {}, /The address is in your clipboard: paste it/, "vscode"],
  ]) await t.test(what, async t => {
    const f = await fixture(t, options);
    prepare(f);
    assert.match(await signIn_(f), says);
    assert.deepEqual([f.asked, f.copied()], [[[asked, signIn]], ""]);
    if (asked === "vscode") {
      const press = async key => { f.nodes().find(n => n.key === key).onPress(); await sleep(20); };
      await press("copy"); assert.match(f.shown(), /Copied again/);
      await press("show"); assert.match(f.shown(), /Open the address below/);
    }
    await f.close();
  });
});

test("a switch waits for hep to end after its one SIGTERM, also when the panel is opened again", async t => {
  const f = await fixture(t);
  await f.ready();
  f.put("stuck", "");
  await f.to("Workspace");
  await f.key("return");
  await f.until(/Search/);
  await f.key("B", "e");
  await f.until(/Search Be/);
  await f.key("return");
  assert.match(text(await f.until(/Switch CLI workspace · QA\?/)), new RegExp(`To Beta \\(${beta}\\)`));
  await f.key("up", "down", "return");
  await f.until(/Switching to Beta/);
  await f.trapped();
  await f.escape();
  await f.until(/Finishing the switch/);
  assert.doesNotMatch(f.shown(), /Acme|Beta|\$1\.23|128 entries/, "nothing the old workspace said");
  await f.close();
  rmSync(join(f.dir, "stuck"));
  await f.run("workspace");
  await f.until(/Finishing the switch/);
  const listed = f.log().match(/workspaces list/g).length;
  await f.until(/Workspace +Acme/);
  assert.deepEqual(readFileSync(join(f.dir, "signals"), "utf8").trim().split("\n"), ["TERM", "stored"]);
  assert.deepEqual(f.signals, ["SIGTERM child"]);
  assert.equal(f.log().match(/workspaces list/g).length, listed);
  assert.equal(f.log().match(/workspaces use/g).length, 1);
  await f.escape();
});

test("the panel runs Claude Code's own commands instead of leaving them in the prompt", async t => {
  const f = await fixture(t, { tools: ["brain_recall"], settings: { env: { ANTHROPIC_BASE_URL: gateways.qa, ANTHROPIC_DEFAULT_OPUS_MODEL: "claude-opus-5.5" }, modelPicker: { options: [{ model: "gpt-5.4" }, null, {}] } }, env: { ANTHROPIC_BASE_URL: gateways.qa } });
  await f.ready();
  assert.match(await f.until(/claude-opus-5\.5 · hepos/), /claude-opus-5\.5 · hepos/);
  await f.to("Gateway");
  assert.match(f.shown(), /2 hepos models available/);
  await f.key("return");
  await sleep(20);
  assert.deepEqual([f.ran, f.isOpen()], [["/model"], false]);
  // m does the same from another row, once.
  await f.ready();
  await f.to("Approvals");
  assert.match(f.shown(), /r Refresh +m Model +j Join Arena +Esc Close/);
  await Promise.all([f.key("m"), f.key("m")]);
  await sleep(20);
  assert.deepEqual([f.ran, f.isOpen()], [["/model", "/model"], false]);
});

test("m is a letter in a search, and Claude Code's where the Gateway row has no step", async t => {
  const f = await fixture(t);
  await f.ready("workspace");
  await f.key("return");
  await f.until(/Search/);
  await f.key("m");
  await f.until(/Search m/);
  await f.key("escape");
  await f.until(/At a glance/);
  await f.key("m");
  await f.until(/Set up hepos models\?/);
  await f.key("escape"); await f.escape();
  const other = await fixture(t, { env: { ANTHROPIC_BASE_URL: gateways.prod } });
  await other.ready();
  assert.doesNotMatch(other.shown(), /m Model/);
  assert.equal(await other.key("m"), "claude");
  await other.escape();
});

test("Brain is set up in a repository from the panel, by hep, after one question", async t => {
  const f = await fixture(t, { project: "" });
  f.put("checks", `{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"brain.config","state":"skipped","reason":"not_configured","source":"checkout"}`);
  await f.run();
  await f.until(/Brain +Not set up in this repository/);
  await f.to("Brain");
  await f.key("return");
  assert.match(await f.until(/Which Brain project/), /› +repo +matches this repository/);
  await f.key("return");
  assert.match(text(await f.until(/Set up Brain with repo\?/)), /\.brain\.yaml/);
  assert.equal(existsSync(join(f.root, ".brain.yaml")), false);
  await f.key("up", "down", "return");
  const done = await f.until(/Brain is set up with repo/);
  assert.match(done, /Review and commit:\s+\.brain\.yaml\s+AGENTS\.md/);
  await f.key("escape");
  await f.escape();
});

test("a choice of its own lets the agent read Brain without asking", async t => {
  const f = await fixture(t);
  await f.ready("brain");
  await f.key("right");
  assert.match(text(await f.until(/Allow Brain reads/)), /asks before each Brain read, unless a project or organization rule allows it/);
  await f.key("down", "return");
  assert.match(text(await f.until(/Allow Brain reads\?/)), /To take them out, run in a terminal: hep brain reads ask --harness claude-code --env qa/);
  await f.key("up", "down", "return");
  await f.until(/can read Brain without asking/);
  assert.match(f.log(), /brain reads allow --harness claude-code --env qa --yes --json/);
  f.put("checks", '{"id":"brain.access","state":"ok","reason":"preapproved","source":"settings"}');
  await f.key("escape", "r");
  await sleep(200);
  await f.key("right");
  assert.match(text(await f.until(/Your user settings let/)), /read Brain without asking\. Project or organization rules can differ\./);
  assert.doesNotMatch(f.shown(), /Allow Brain reads/);
  await f.key("escape");
  await f.escape();
});

async function update(f) {
  await f.ready();
  await f.to("Updates");
  await f.key("return");
  assert.match(text(await f.until(/Update the hepos plugin\?/)), /Runs claude plugin marketplace update hepos, claude plugin update hep@hepos/);
  await f.key("up", "down", "return");
}
const claudeRan = f => f.log().split("\n").filter(line => line.startsWith("claude"));

test("production finds the newest plugin release the session start saw, installs it and loads it", async t => {
  const f = await fixture(t, { plugin: "hep", caches: { "startup-a": "1 99.0.1 -\n", "startup-b": "1 99.0.0 -\n", sessions: "1 99.9.9 -\n" } });
  f.put("version", '{"version":"v0.1.18","latest":"v0.1.19","update_available":true,"upgrade_command":"rm -rf private"}');
  await f.ready();
  await f.until(/Updates +Plugin 99\.0\.1 is ready/);
  await f.to("Updates");
  await f.key("right");
  assert.match(await f.until(/hep v0\.1\.19 is available/), /You have v0\.1\.18/);
  assert.doesNotMatch(f.shown(), /private/);
  f.put("plugins", '[{"id":"hep-qa@hepos","version":"99.9.9"},{"id":"hep@hepos","version":"99.0.2"}]');
  f.behave.command = new Promise(() => {});
  await f.key("escape");
  await update(f);
  // A newer release than the one that was seen came with it.
  assert.match(text(await f.until(/Updates +Plugin 99\.0\.2 is installed/)), /Claude Code loads it as soon as this session is idle/);
  assert.deepEqual(claudeRan(f), ["claude plugin marketplace update hepos", "claude plugin update hep@hepos", "claude plugin list --json"]);
  assert.deepEqual(f.ran, ["/reload-plugins"]);
  // It waits for the end of the turn. Until then the panel is not stuck.
  await f.to("MCP");
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.key("escape");
  await f.escape();
});

test("an update that changed nothing is not called one", async t => {
  const f = await fixture(t, { plugin: "hep", caches: { "startup-a": "1 99.0.1 -\n" } });
  writeFileSync(join(f.dir, "bin", "claude"), "#!/bin/sh\necho 'hep is already at the latest version (0.5.0).'\n", { mode: 0o700 });
  await update(f);
  assert.match(text(await f.until(/did not confirm the update/)), /claude plugin marketplace update hepos claude plugin update hep@hepos/);
  assert.deepEqual(f.ran, []);
  await f.key("escape");
  await f.escape();
});

test("an update that Claude Code's copy of the marketplace does not take installs nothing", async t => {
  const f = await fixture(t, { plugin: "hep", caches: { "startup-a": "1 99.0.1 -\n" } });
  writeFileSync(join(f.dir, "bin", "claude"), `#!/bin/sh\necho "claude $@" >> '${f.dir}/log'\n[ "$2" != marketplace ]\n`, { mode: 0o700 });
  await update(f);
  assert.match(text(await f.until(/could not be updated/)), /did not take the new version\. Nothing was installed\. .*claude plugin marketplace update hepos/);
  assert.deepEqual([claudeRan(f), f.ran], [["claude plugin marketplace update hepos"], []]);
  await f.key("escape");
  await f.escape();
});

test("Enter on Approvals opens the page once and copies its address, and says so on the first screen", async t => {
  const url = "https://approvals.qa.hep.dev/proposals?queue=mine", f = await fixture(t);
  await f.ready();
  await f.to("Approvals");
  await f.key("return", "return");
  await f.until(/Opening hepos Approvals in your browser · address copied[^]*At a glance/);
  for (let i = 0; i < 100 && !f.opened.length; i++) await sleep(10);
  assert.deepEqual([f.opened, f.copied()], [[url], url]);
  await f.escape();
  // Over SSH there is no browser, and the terminal has the clipboard.
  const far = await fixture(t, { env: { SSH_CONNECTION: "1" } });
  await far.ready();
  await far.to("Approvals");
  await far.key("return");
  await far.until(/No browser opened here\. The address was sent to your clipboard[^]*At a glance/);
  assert.deepEqual([far.opened, far.asked], [[], [["terminal", url]]]);
  // A terminal does not confirm it. When nothing is there, Enter again offers the address itself.
  await sleep(1600);
  await far.to("Approvals");
  await far.key("return");
  await far.until(/No browser could be opened from here[^]*a Show address/);
  await far.key("escape");
  await far.escape();
});

test("Refresh looks for updates again", async t => {
  const f = await fixture(t);
  f.put("version", '{"version":"v0.1.17","latest":"v0.1.18","update_available":true}');
  await f.ready();
  await f.until(/hep v0\.1\.18 is ready/);
  rmSync(join(f.dir, "version"));
  await f.key("r");
  for (let i = 0; i < 100 && /Updates/.test(f.shown()); i++) await sleep(10);
  assert.doesNotMatch(f.shown(), /Updates/);
  await f.escape();
});

test("Esc goes back one level, the pane's own close closes from any page, and keys it does not use stay Claude Code's", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  assert.deepEqual(await f.key("escape"), {});
  await f.until(/At a glance/);
  assert.equal(f.isOpen(), true);
  assert.equal(await f.key("pagedown"), "claude");
  assert.equal(await f.key("escape"), "claude");
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.close();
  assert.equal(f.isOpen(), false);
  await f.run();
  await f.until(/At a glance/);
  const again = f.focused();
  assert.deepEqual(await f.run(), {}, "asked again while open");
  assert.equal(f.focused(), again + 1);
  await f.escape();
});

test("each page and each new size opens on its first line, a redraw does not move it", async t => {
  const f = await fixture(t);
  await f.ready();
  f.shown();
  const before = f.scrolls();
  f.shown();
  assert.equal(f.scrolls(), before);
  await f.key("right");
  f.shown();
  assert.equal(f.scrolls(), before + 1);
  f.size.height = 6;
  f.shown();
  assert.equal(f.scrolls(), before + 2);
  await f.close();
});

test("other apps get buttons for what the keys do", async t => {
  const f = await fixture(t, { interactive: false, surface: "vscode" });
  assert.deepEqual(await f.run(), {});
  await f.until(/Brain +128 entries/);
  const press = async key => { const button = f.nodes().find(n => n.type === "Button" && n.key === key); assert.ok(button, key); button.onPress(); await sleep(20); };
  assert.match(f.nodes().find(n => n.key === "row-hepm").label, /MCP +Signed out/);
  await press("row-approvals");
  await f.until(/Opening hepos Approvals in your browser · address copied/);
  assert.deepEqual(f.asked, [["vscode", "https://approvals.qa.hep.dev/proposals?queue=mine"]]);
  for (let i = 0; i < 100 && !f.opened.length; i++) await sleep(10);
  await sleep(50);
  await press("row-workspace");
  await f.until(/Beta/);
  f.nodes().find(n => n.type === "Input").onInput("zz");
  assert.doesNotMatch(f.shown(), /Beta/);
  await press("back");
  await press("refresh");
  await f.close();
});

test("Tab moves the one choice that Enter takes, in every question, list and row", async t => {
  const f = await fixture(t);
  await f.ready();
  const chosen = () => /^›.*/m.exec(f.shown())[0].replace(/\s+/g, " ");
  // Rows.
  assert.match(chosen(), /MCP/);
  await f.tab();
  assert.match(chosen(), /Approvals/);
  assert.equal(f.ring(), undefined);
  // A list.
  await f.to("Workspace");
  await f.key("right");
  await f.until(/Check again/);
  assert.match(chosen(), /Switch/);
  await f.tab();
  assert.match(chosen(), /Check again/);
  await f.tab(true);
  assert.match(chosen(), /Switch/);
  await f.key("escape");
  // A question: from Sign in to Cancel.
  await f.to("MCP");
  await f.enter();
  await f.until(/Sign in to MCP\?/);
  assert.match(chosen(), /Sign in/);
  await f.tab();
  assert.match(chosen(), /Cancel/);
  assert.equal(f.ring(), undefined);
  await f.enter();
  await f.until(/At a glance/);
  // The same in the small pane, where the choices stand side by side.
  f.size.height = 5;
  await f.enter();
  await f.until(/Sign in to MCP\?/);
  await f.tab();
  assert.match(f.shown(), /› \[ Cancel \]/);
  assert.equal(f.ring(), undefined);
  await f.tab();
  assert.match(f.shown(), /› \[ Sign in \]/);
  // Keys that arrive at once never reach the panel. They agree to nothing.
  await f.tab(false, true);
  assert.equal(f.ring(), undefined);
  await f.enter(true);
  assert.match(f.shown(), /Sign in to MCP\?/);
  await f.key("escape");
  // A search takes no Tab as a letter.
  f.size.height = 30;
  await f.to("Workspace");
  await f.enter();
  await f.until(/Search/);
  await f.tab();
  assert.match(f.shown(), /Search ▏/);
  await f.key("escape");
  await f.escape();
  assert.deepEqual(f.opened, []);
});

test("in another app the choice follows the highlight that Enter presses there", async t => {
  const f = await fixture(t, { interactive: false, surface: "vscode" });
  await f.run();
  await f.until(/Brain +128 entries/);
  await f.to("MCP");
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.tab(false, true);
  assert.match(f.ring(), /Sign in/);
  assert.match(f.shown(), /^›.*Sign in/m);
  await f.tab(false, true);
  assert.match(f.ring(), /Cancel/);
  assert.match(f.shown(), /^›.*Cancel/m);
  await f.enter(true);
  await f.until(/At a glance/);
  await f.close();
  assert.deepEqual(f.opened, []);
});

test("where xdg-open is missing or refuses, a page and a sign-in open with the next program, once", async t => {
  const direct = "url.dll,FileProtocolHandler ";
  for (const [platform, env, programs, how] of [
    ["wsl", { DISPLAY: "" }, { "rundll32.exe": 0 }, direct], ["wsl", { DISPLAY: "" }, { "xdg-open": 3, wslview: 0, "rundll32.exe": 0 }, ""],
    ["linux", { DISPLAY: "", WSL_INTEROP: "/run/WSL/1_interop" }, { wslview: 1, "rundll32.exe": 0 }, direct], ["linux", {}, { "xdg-open": 3, gio: 0 }, "open "],
  ]) {
    const f = await fixture(t, { platform, env });
    for (const name of ["xdg-open", "gio"]) rmSync(join(f.dir, "bin", name));
    for (const [name, code] of Object.entries(programs)) writeFileSync(join(f.dir, "bin", name), `#!/bin/sh\n[ ${code} != 0 ] || echo "$*" >> '${f.dir}/opened'\nexit ${code}\n`, { mode: 0o700 });
    await f.ready();
    await f.to("Approvals");
    await f.key("return");
    for (let i = 0; i < 200 && !f.opened.length; i++) await sleep(10);
    await f.to("MCP");
    await f.key("return");
    await f.until(/Sign in to MCP\?/);
    await f.key("up", "down", "return");
    for (let i = 0; i < 200 && f.opened.length < 2; i++) await sleep(10);
    await sleep(200);
    assert.deepEqual(f.opened, [`${how}https://approvals.qa.hep.dev/proposals?queue=mine`, `${how}${signIn}`], JSON.stringify([platform, programs]));
    assert.doesNotMatch(f.shown(), /No browser/);
    await f.key("escape"); await f.escape();
  }
});

test("nothing ends the browser: not Claude Code, and not a time limit", async t => {
  const f = await fixture(t);
  f.put("browser", "");
  await f.ready();
  await f.to("Approvals");
  await f.key("return");
  await f.until(/Opening hepos Approvals in your browser/);
  for (let i = 0; i < 100 && !f.opened.length; i++) await sleep(10);
  assert.ok(await f.end() > 0, "it is still open");
  for (let i = 0; i < 40 && !/closed/.test(readFileSync(join(f.dir, "browser"), "utf8")); i++) await sleep(100);
  assert.equal(readFileSync(join(f.dir, "browser"), "utf8"), "closed\n");
  await f.close();
});

test("hep gets one signal and finishes, after Esc and a reload too, and the new panel waits for it", async t => {
  const f = await fixture(t);
  await f.ready();
  f.put("stuck", "");
  await f.to("Workspace");
  await f.key("return");
  await f.until(/Search/);
  await f.key("return");
  await f.until(/Switch CLI workspace · QA\?/);
  await f.key("up", "down", "return");
  await f.until(/Switching to Beta/);
  await f.trapped();
  await f.key("escape");
  await f.until(/Finishing the switch/);
  await f.reload();
  assert.equal(readFileSync(join(f.dir, "signals"), "utf8"), "TERM\n", "not finished");
  f.put("overview", JSON.stringify(overview("qa", { workspace: { id: beta, name: "Beta" } })));
  await f.run();
  assert.match(await f.until(/Finishing the switch/), /Reading your spending/);
  assert.doesNotMatch(f.shown(), /Acme|Beta/);
  await f.until(/Workspace +Beta/);
  assert.equal(readFileSync(join(f.dir, "signals"), "utf8"), "TERM\nstored\n");
  const marks = () => readdirSync(join(f.dir, "data")).filter(name => name.startsWith("switching"));
  assert.deepEqual(marks(), []);
  await f.escape();
  // A file that was left behind says nothing about a process that is gone, or that got its number.
  f.put("data/switching-999999999", "");
  await f.run();
  await f.until(/Workspace +Beta/);
  await f.escape();
  const live = `data/switching-${process.pid}`;
  f.put(live, "");
  utimesSync(join(f.dir, live), new Date(0), new Date(0));
  await f.run();
  await f.until(/Workspace +Beta/);
  await f.escape();
  assert.deepEqual(marks(), ["switching-999999999"], "an old one goes");
  // Another session's switch that still runs counts, and one that ends takes only its own file along.
  f.put(live, "");
  await promisify(execFile)("sh", [fileURLToPath(new URL("../src/scripts/apart", import.meta.url)), "--mark", join(f.dir, "data", "switching"), "true"]);
  assert.ok(marks().includes(`switching-${process.pid}`));
  await f.run();
  await f.until(/Finishing the switch/);
  rmSync(join(f.dir, live));
  await f.until(/Workspace +Beta/);
  await f.escape();
});

test("hep that is signing in gets one signal when Claude Code quits", async t => {
  const f = await fixture(t);
  f.put("checks", '{"id":"cli.session","state":"failed","reason":"signed_out","source":"credential_store"}');
  await f.run("workspace");
  await f.until(/Workspace +Signed out/);
  await f.key("return");
  await f.until(/Sign hep in to hepos\?/);
  await f.key("up", "down", "return");
  await f.until(/Confirm the code ABCD-EFGH/);
  await f.end();
  await sleep(700);
  assert.equal(readFileSync(join(f.dir, "signals"), "utf8"), "TERM\nstored\n");
  await f.close();
});

test("Esc before the address is there opens nothing", async t => {
  const f = await fixture(t);
  let answer;
  f.behave.auth = new Promise(resolve => { answer = resolve; });
  await f.ready();
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.key("up", "down", "return");
  await f.until(/Asking MCP how to sign in/);
  await f.key("escape");
  await f.until(/Sign-in canceled/);
  answer();
  await sleep(150);
  assert.deepEqual(f.opened, []);
  await f.escape();
});

test("a sign-in that is finished after Esc shows by itself, also in a panel opened later", async t => {
  for (const later of [false, true]) {
    const f = await fixture(t);
    await f.ready();
    await f.key("return");
    await f.until(/Sign in to MCP\?/);
    await f.key("up", "down", "return");
    await f.until(/Finish the sign-in/);
    await f.key("escape");
    await f.until(/Sign-in canceled/);
    if (later) { await f.escape(); await f.ready(); }
    f.connect();
    assert.match(await f.until(/2 tools ready/), /MCP is connected/);
    await f.escape();
  }
});

test("a No to Claude Code's own question ends the wait", async t => {
  const f = await fixture(t);
  await f.ready();
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.key("up", "down", "return");
  await f.until(/Finish the sign-in/);
  await f.say("Another plugin's news");
  await sleep(3500);
  await f.say("The sign-in to plugin:hep-qa:hepm didn't finish. Run /mcp to sign in.");
  const before = f.focused();
  await sleep(1500);
  assert.match(f.shown(), /Finish the sign-in/, "the tools can take a moment after a Yes");
  await f.until(/The sign-in did not finish/);
  assert.match(f.shown(), /MCP +Signed out +⏎ Sign in/);
  assert.equal(f.focused(), before + 1);
  // Then it starts no other one for the panel, and says that only /mcp can.
  f.behave.refuse = true;
  await f.key("return");
  await f.until(/Sign in to MCP\?/);
  await f.key("up", "down", "return");
  assert.match(text(await f.until(/MCP +Signed out +⏎ Open \/mcp/)), /Sign in from \/mcp .*You answered No, so Claude Code now signs in to MCP only from \/mcp\./);
  assert.equal(f.opened.length, 1);
  await f.key("r");
  await sleep(200);
  await f.key("return");
  await sleep(20);
  assert.deepEqual([f.ran, f.isOpen()], [["/mcp"], false]);
});

test("Esc between the two steps of an update stops the second", async t => {
  const f = await fixture(t, { plugin: "hep", caches: { "startup-a": "1 99.0.1 -\n" } });
  writeFileSync(join(f.dir, "bin", "claude"), `#!/bin/sh\necho "claude $@" >> '${f.dir}/log'\ncase "$2" in marketplace) sleep 0.5;; esac\n`, { mode: 0o700 });
  await update(f);
  await f.until(/Looking for the new version/);
  await sleep(100);
  await f.key("escape");
  await f.until(/Update canceled/);
  await sleep(600);
  assert.doesNotMatch(f.log(), /plugin update hep/);
  assert.deepEqual(f.ran, []);
  await f.escape();
});

test("the headline cries no wolf while hepm still connects, and never calls what nobody checked fine", async t => {
  const f = await fixture(t, { tools: [] });
  const checks = readFileSync(join(f.dir, "checks"), "utf8");
  f.put("overview", JSON.stringify(overview("qa", { approvals: { state: "ok", waiting: 0, more: false, items: [] } })));
  await f.ready();
  assert.match(f.shown(), /^◌ Checking…/m);
  assert.match(f.shown(), /MCP +Connecting…/);
  f.connect();
  await f.until(/2 tools ready/);
  assert.match(f.shown(), /^● Nothing needs you ┈+$/m);
  await f.escape();
  // It never listed a tool: that is not fine, and not known either.
  const g = await fixture(t, { tools: [] });
  g.behave.quick = true;
  g.put("overview", readFileSync(join(f.dir, "overview"), "utf8"));
  await g.ready();
  await g.until(/^· Not checked: MCP ┈+$/m);
  assert.match(g.shown(), /MCP +No tools listed yet/);
  g.put("checks", checks.replace(/,\{"id":"registry[^}]*\}/, ""));
  await g.key("r");
  await g.until(/^· Not checked: MCP, Registry ┈+$/m);
  await g.escape();
});

test("without a pane no timer is left behind", async t => {
  const f = await fixture(t, { interactive: false, tools: [] });
  await f.run();
  await sleep(120);
  assert.equal(f.timers.size, 0);
});

test("headless and older sessions get text that no model reads, and a taken name stays the person's", async t => {
  const headless = await fixture(t, { interactive: false });
  const answer = await headless.run();
  assert.equal(answer.isTextDisplayOnly, true);
  assert.match(answer.text, /^hepos · QA · Claude Code\n.*need(?:s)? you\nSpend: Today: hepos \$1\.23 · BYOK ~\$4\.75/);
  assert.match((await headless.run("bogus")).text, /^\/hep-qa doctor \| setup/);
  const older = await fixture(t, { version: "2.1.336" });
  assert.deepEqual(await older.run(), {});
  for (let i = 0; i < 200 && !/hepm: /.test(older.logs.join("\n")); i++) await sleep(10);
  assert.match(older.logs.join("\n"), /MCP: Signed out/);
  // Before 2.1.336 it cannot start hep, so it knows nothing.
  for (const interactive of [true, false]) {
    const old = await fixture(t, { version: "2.1.335", interactive }), { text = old.logs.join("\n") } = await old.run();
    assert.equal(text, "/hep-qa needs Claude Code 2.1.337 or later. This is 2.1.335. To update it, run in a terminal: claude update");
    assert.deepEqual([old.isOpen(), old.log()], [false, ""]);
  }
  assert.equal(older.isOpen(), false);
  const taken = await fixture(t, { taken: true });
  assert.equal(taken.debug.length, 1);
});

test("hep is found in ~/.local/bin, and a slow one is stopped once", async t => {
  const f = await fixture(t);
  const home = join(f.env.HOME, ".local", "bin");
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, "hep"), readFileSync(join(f.dir, "bin", "hep")), { mode: 0o700 });
  rmSync(join(f.dir, "bin", "hep"));
  await f.ready();
  await f.escape();
  rmSync(join(home, "hep"));
  await f.run();
  await f.until(/hep is not installed/);
  await f.escape();
});

test("the session's Gateway comes from its base URL and provider, not from what hep configured", () => {
  const session = { model: "claude-opus-5-5", models: ["claude-opus-5.5"], setUp: gateways.prod };
  const at = (more, env = "prod") => readGateway({ ...session, ...more }, env, gateways);
  assert.deepEqual([at({ baseUrl: `${gateways.prod}/` }).state, at({ baseUrl: `${gateways.prod}/` }).ours], ["unchecked", true], "in use is not the same as works");
  assert.equal(at({ baseUrl: "https://gw.llm.hep.dev.evil.example" }).provider, "another address");
  assert.match(at({ baseUrl: "https://api.anthropic.com" }).why, /hep claude --direct/);
  const cloud = at({ cloud: "Amazon Bedrock", baseUrl: gateways.prod });
  assert.deepEqual([cloud.ours, cloud.provider, cloud.state], [false, "Amazon Bedrock", "off"]);
  assert.deepEqual([at({ baseUrl: gateways.qa }).wrong, at({ baseUrl: gateways.qa }).provider], [true, "hepos QA"]);
  assert.equal(at({ baseUrl: gateways.prod, login: true }).login, true);
  assert.equal(at({ setUp: undefined }).state, "missing");
  assert.equal(at({ setUp: "not a url", baseUrl: "not a url" }).state, "missing");
});

test("a Gateway in use counts as fine only after an answer: the spending with hep's sign-in, or hep's try with a key", async t => {
  const row = (reason, state = "ok") => `{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"brain.config","state":"ok","reason":"configured","source":"checkout"},{"id":"registry.installs","state":"ok","reason":"empty","source":"manifest"},{"id":"gateway.session","state":"${state}","reason":"${reason}","source":"${state === "ok" ? "credential_store" : "gateway"}"}`;
  const f = await fixture(t, { env: { ANTHROPIC_BASE_URL: gateways.qa } }), tries = () => f.log().split("--probe").length - 1;
  await f.run("workspace");
  await f.until(/● +Gateway +[^\n]*· hepos/);
  assert.equal(tries(), 0, "the spending is proof enough");
  f.put("checks", row("key_present"));
  await f.key("r");
  await f.until(/· +Gateway +[^\n]*· hepos/);
  for (let i = 0; i < 200 && !tries(); i++) await sleep(10);
  assert.equal(tries(), 1);
  assert.doesNotMatch(f.shown(), /Nothing needs you/);
  await f.until(/^(?![^]*Refreshing)/);
  f.put("probe", `${row("credential_refused", "failed")},{"id":"gateway.catalog","state":"failed","reason":"credential_refused","source":"gateway"}`);
  await f.key("r");
  await f.until(/✕ +Gateway[^\n]*Try again/);
  await f.until(/^(?![^]*Refreshing)/);
  f.put("probe", `${row("key_present")},{"id":"gateway.catalog","state":"ok","reason":"models_listed","source":"gateway"}`);
  await f.key("r");
  await f.until(/● +Gateway/);
  await f.escape();
});

// The person's settings as hep wrote them, and what hep says about both environments.
const hepos = (...models) => ({ env: { ANTHROPIC_BASE_URL: gateways.qa, ANTHROPIC_DEFAULT_OPUS_MODEL: "claude-opus-5.5" }, modelPicker: { options: models.map(model => ({ model })) } });
const installed = (env, install = "") => JSON.stringify({ gateway: { env, session: { signed_in: true, subject: "s", workspace: "w" }, installs: install ? [{ harness: "claude-code", auth: "login", drift: [], found: true, ...install }] : [] } });
async function refreshable(t, { qa = {}, prod } = {}) {
  const f = await fixture(t, { env: { ANTHROPIC_BASE_URL: gateways.qa }, settings: hepos("gpt-5.6") });
  mkdirSync(join(f.dir, "home/.claude"));
  writeFileSync(join(f.dir, "home/.claude/settings.json"), JSON.stringify(hepos("gpt-5.6")));
  f.put("status-qa", installed("qa", qa)); f.put("status-prod", installed("prod", prod));
  // Claude Code sees what hep wrote a moment later.
  f.writes = (...models) => { f.put("models", JSON.stringify(hepos(...models))); void (async () => { while (readFileSync(join(f.dir, "home/.claude/settings.json"), "utf8") !== JSON.stringify(hepos(...models))) await sleep(10); await sleep(300); f.behave.settings = hepos(...models); })(); };
  f.refreshes = () => f.log().split("\n").filter(line => line.startsWith("gateway refresh"));
  f.rested = async () => { for (let i = 0; i < 400 && /Refreshing/.test(f.shown()); i++) await sleep(10); };
  return f;
}

test("opening the panel and r let hep refresh the models, and the Gateway row tells only what changed", async t => {
  const f = await refreshable(t), command = "gateway refresh --harness claude-code --env qa --json";
  f.put("slow-models", ""); f.writes("gpt-5.6", "kimi-k3", "glm-5.1");
  await f.ready("workspace");
  await f.to("Gateway");
  await f.until(/2 hepos models\s+available\./);
  assert.ok(!f.has("refresh") || !readFileSync(join(f.dir, "refresh"), "utf8").includes("done"), "no row waits for it");
  assert.match(text(await f.until(/new hepos models are in \/model\./)), /need you 2 new hepos models are in \/model .*4 hepos models available\. 2 new hepos models are in \/model\./);
  assert.deepEqual([f.refreshes(), readFileSync(join(f.dir, "refresh"), "utf8")], [[command], "hook 1\ndone\n"]);
  await f.key("r");
  await f.rested();
  assert.deepEqual(f.refreshes(), [command, command]);
  assert.match(f.shown(), /4 hepos models\s+available\./);
  assert.doesNotMatch(f.shown(), /\/model/);
  f.writes("kimi-k3", "qwen-4");
  await f.key("r");
  await f.until(/need you +1 new hepos model is in \/model, 2 are gone/);
  await f.rested();
  f.writes("kimi-k3");
  await f.key("r");
  await f.until(/1 hepos model is gone from \/model\./);
  assert.deepEqual([f.logs, f.debug, f.ran, f.signals], [[], [], [], []]);
  await f.escape();
});

test("a refresh that failed is told only to the person who asked for it, and stays on offer", async t => {
  const f = await refreshable(t), failed = /need you +Could not refresh the hepos models/;
  f.put("refused", "");
  await f.ready("workspace");
  for (let i = 0; i < 300 && !existsSync(join(f.dir, "data/models.failed")); i++) await sleep(10);
  await sleep(300);
  assert.doesNotMatch(f.shown(), /Could not refresh/);
  await f.key("r");
  await f.until(failed);
  await f.to("Gateway");
  await f.key("right");
  await f.until(/Refresh the model list/);
  assert.doesNotMatch(f.shown(), failed);
  for (let i = 0; i < 5 && !/› +(?:\[ )?Refresh the model list/.test(f.shown()); i++) await f.key("down");
  await f.key("return");
  await f.until(failed);
  rmSync(join(f.dir, "refused"));
  await f.key("r");
  await f.rested();
  assert.doesNotMatch(f.shown(), /Could not refresh/);
  assert.equal(f.refreshes().length, 4);
  await f.escape();
});

test("the note about new models goes when a later refresh brings none, is refused or is not allowed", async t => {
  for (const later of [f => f.put("refused", ""), f => f.put("status-prod", installed("prod", {}))]) {
    const f = await refreshable(t);
    f.writes("gpt-5.6", "kimi-k3");
    await f.ready("workspace");
    await f.to("Gateway");
    await f.until(/available\. 1 new hepos model is\s+in \/model\./);
    later(f);
    await f.key("r");
    await f.rested();
    assert.match(f.shown(), /3 hepos models\s+available\./);
    assert.doesNotMatch(f.shown(), /\/model/);
    await f.escape();
  }
});

const signedOut = f => f.put("status-qa", readFileSync(join(f.dir, "status-qa"), "utf8").replace('"signed_in":true', '"signed_in":false'));

test("where the setup does not allow a refresh, the Gateway's details say why and what to do", async t => {
  for (const [setup, brief, detail] of [
    [{ qa: { drift: ["settings.json"] } }, "changed by hand", "somebody changed hep's settings by hand. To put hep's own settings back, run in a terminal: hep install --harness claude-code --env qa --force"],
    [{ prod: {} }, "PROD and QA set up", "Claude Code is set up for PROD and QA, and can use only one. To take PROD out, run in a terminal: hep uninstall --harness claude-code --env prod"],
  ]) {
    const f = await refreshable(t, setup);
    await f.ready("workspace");
    await f.to("Gateway");
    await sleep(600);
    assert.doesNotMatch(f.shown(), /refreshed|does not refresh/, "quiet until somebody asks");
    await f.key("r");
    await f.until(new RegExp(`Models not refreshed: ${brief}`));
    await f.rested();
    await f.key("right");
    const page = text(await f.until(/does not refresh the list/));
    assert.ok(page.includes(`This panel does not refresh the list of models: ${detail}`), page);
    assert.doesNotMatch(page, /Refresh the model list|Sign in/, "no button that cannot help");
    assert.deepEqual(f.refreshes(), [], brief);
    await f.key("escape"); await f.escape();
  }
});

test("with a workspace key or in one project, hep refreshes the models when a person asks, and never by itself", async t => {
  for (const [setup, prepare] of [[{ qa: { auth: "key" } }, () => {}], [{ qa: { auth: "key" } }, signedOut], [{ qa: { scope: "project" } }, () => {}]]) {
    const f = await refreshable(t, setup), what = JSON.stringify([setup, prepare === signedOut]);
    prepare(f);
    f.writes("gpt-5.6", "kimi-k3");
    await f.ready("workspace");
    await f.to("Gateway");
    await sleep(600);
    assert.deepEqual(f.refreshes(), [], what);
    await f.key("r");
    await f.until(/1 new hepos model is in \/model/);
    await f.rested();
    assert.equal(f.refreshes().length, 1, what);
    await f.key("right");
    await f.until(/Refresh the model list/);
    assert.doesNotMatch(f.shown(), /does not refresh/);
    for (let i = 0; i < 5 && !/› +(?:\[ )?Refresh the model list/.test(f.shown()); i++) await f.key("down");
    await f.key("return");
    for (let i = 0; i < 500 && f.refreshes().length < 2; i++) await sleep(10);
    assert.equal(f.refreshes().length, 2, what);
    await f.until(/At a glance/); await f.escape();
  }
});

test("where hep is signed out, the Gateway's button signs it in, and the models follow", async t => {
  const f = await refreshable(t);
  signedOut(f);
  f.put("late-in", ""); f.writes("gpt-5.6", "kimi-k3");
  await f.ready("workspace");
  await f.to("Gateway");
  await f.key("r");
  await f.until(/Models not refreshed: hep is signed out/);
  await f.rested();
  await f.key("right");
  const page = text(await f.until(/does not refresh the list/));
  assert.match(page, /does not refresh the list of models: hep is signed out\. /);
  assert.doesNotMatch(page, /Refresh the model list|hep login/);
  for (let i = 0; i < 5 && !/› +(?:\[ )?Sign in/.test(f.shown()); i++) await f.key("down");
  await f.key("return");
  await f.until(/Sign hep in to hepos\?/);
  assert.deepEqual(f.refreshes(), []);
  await f.key("up", "down", "return");
  await f.until(/Finish the sign-in|Confirm the code/);
  f.put("status-qa", installed("qa", {})); f.put("approve", "");
  await f.until(/1 new hepos model is in \/model/);
  assert.equal(f.refreshes().length, 1);
  await f.escape();
  // hepos refused that sign-in: the row itself offers it.
  const g = await refreshable(t);
  g.put("overview", JSON.stringify(overview("qa", { spending: { state: "signed_out" } })));
  g.put("probe", '{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"gateway.session","state":"ok","reason":"uses_cli_session","source":"credential_store"},{"id":"gateway.catalog","state":"failed","reason":"credential_refused","source":"gateway"}');
  await g.run("workspace");
  await g.to("Gateway");
  assert.match(text(await g.until(/Gateway[^\n]*⏎ Sign in/)), /It uses hep's sign-in, which hepos did not accept\. Sign in again\./);
  await g.key("m");
  await g.until(/Sign hep in to hepos\?/);
  await g.key("escape"); await g.escape();
});

test("a refresh that cannot start is not offered again", async t => {
  const f = await refreshable(t);
  rmSync(join(f.dir, "status-qa"));
  await f.ready("workspace");
  await f.to("Gateway");
  await f.key("r");
  await f.rested();
  assert.doesNotMatch(f.shown(), /not refreshed/);
  await f.key("right");
  await f.until(/Requests to hepos models go through/);
  assert.doesNotMatch(f.shown(), /Refresh the model list/);
  await f.key("escape"); await f.escape();
});

test("neither closing the panel nor a reload stops hep while it writes the models", async t => {
  const f = await refreshable(t);
  f.put("slow-models", "");
  await f.run();
  for (let i = 0; i < 300 && !f.has("refresh"); i++) await sleep(10);
  await f.escape();
  await f.reload();
  await sleep(1200);
  assert.deepEqual([readFileSync(join(f.dir, "refresh"), "utf8"), f.has("signals"), f.signals], ["hook 1\ndone\n", false, []]);
  assert.ok(!existsSync(join(f.dir, "data/models.lock")), "the next one can run");
});

test("with changed settings the spending proves the Gateway only when Claude Code's own settings name hep's sign-in", async t => {
  const helper = (auth, environment = "qa") => `/usr/bin/hep gateway token --harness claude-code --env ${environment} --auth ${auth}`;
  for (const [settings, sign] of [[{ apiKeyHelper: helper("login") }, "●"], [{ apiKeyHelper: helper("key") }, "·"], [{ apiKeyHelper: helper("login", "prod") }, "·"], [{ apiKeyHelper: "echo mine" }, "·"], [{}, "·"],
    [{ apiKeyHelper: helper("login"), env: { ANTHROPIC_AUTH_TOKEN: "mine" } }, "·"]]) {
    const f = await fixture(t, { env: { ANTHROPIC_BASE_URL: gateways.qa }, settings });
    f.put("checks", `{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"gateway.config","state":"failed","reason":"configuration_changed","source":"settings"},{"id":"gateway.session","state":"skipped","reason":"configuration_unconfirmed","source":"manifest"}`);
    await f.run("workspace");
    await f.until(/\$45\.60/);
    await f.to("Gateway");
    assert.match(await f.until(/settings changed since/), new RegExp(`${sign} +Gateway +[^\\n]*· hepos`), JSON.stringify(settings));
    await f.escape();
  }
});

test("both panels read only a small file, and follow a link only where asked", async t => {
  const dir = mkdtempSync(join(tmpdir(), "hep-small-")), at = name => join(dir, name);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(at("file"), "text"); writeFileSync(at("large"), "x".repeat(20)); mkdirSync(at("folder")); execFileSync("mkfifo", [at("pipe")]);
  for (const name of ["file", "large", "folder", "pipe", "missing"]) symlinkSync(name, at(`to-${name}`));
  symlinkSync("to-file", at("chain")); symlinkSync("loop", at("loop"));
  const claude = claudeCheckout({
    fs: {
      async stat(path) { const s = lstatSync(path); return { kind: s.isFile() ? "file" : "other", isLink: s.isSymbolicLink(), size: s.size }; },
      read: async path => readFileSync(path, "utf8"),
    },
    process: { run: ([command, ...args]) => promisify(execFile)(command, args).then(({ stdout }) => ({ exitCode: 0, stdout }), () => ({ exitCode: 1, stdout: "" })) },
  });
  for (const [host, { small }] of [["omp and Pi", checkout], ["Claude Code", claude]]) {
    for (const [name, followed, plain = ""] of [["file", "text", "text"], ["to-file", "text"], ["chain", "text"], ["large", ""], ["to-large", ""], ["folder", ""],
      ["to-folder", ""], ["pipe", ""], ["to-pipe", ""], ["missing", ""], ["to-missing", ""], ["loop", ""]]) {
      assert.equal(await small(at(name), 10, true), followed, `${host}: ${name}, following links`);
      assert.equal(await small(at(name), 10), plain, `${host}: ${name}`);
    }
  }
});

test("a repository that turns Brain off is a quiet row in Claude Code too, and names no project to hep", async t => {
  const f = await fixture(t);
  writeFileSync(join(f.root, "shared.yaml"), "enabled: false\nproject: launch\n");
  rmSync(join(f.root, ".brain.yaml")); symlinkSync("shared.yaml", join(f.root, ".brain.yaml"));
  f.put("checks", '{"id":"cli.session","state":"ok","reason":"credential_present","source":"credential_store"},{"id":"brain.config","state":"failed","reason":"invalid_configuration","source":"checkout"},{"id":"brain.access","state":"skipped","reason":"approval_required","source":"settings"}');
  await f.run("brain");
  await f.until(/› · +(?:🧠 )?Brain +Off in this repository/);
  await f.key("right"); await f.until(/turns Brain off here/);
  assert.doesNotMatch(f.shown(), /Allow Brain reads|configuration/);
  assert.doesNotMatch(f.log(), /--project/);
  await f.escape();
});

test("each cloud that Claude Code can use is named", async t => {
  for (const [name, cloud] of [["BEDROCK", "Amazon Bedrock"], ["MANTLE", "Amazon Bedrock"], ["VERTEX", "Google Cloud"], ["ANTHROPIC_GOOGLE_CLOUD", "Google Cloud"], ["FOUNDRY", "Microsoft Foundry"], ["ANTHROPIC_AWS", "Claude Platform on AWS"]]) {
    const f = await fixture(t, { env: { [`CLAUDE_CODE_USE_${name}`]: "1", ANTHROPIC_BASE_URL: gateways.qa }, repo: false });
    await f.run("workspace");
    await f.until(new RegExp(`claude-opus-5-5 · ${cloud}, not hepos`));
    await f.escape();
  }
});

test("hepm's state comes from its tools", () => {
  const prefix = "mcp__plugin_hep_hepm__";
  assert.deepEqual(readMcp(["Bash", `${prefix}brain_recall`, "mcp__plugin_hep-qa_hepm__x"], prefix), { state: "connected", tools: 1 });
  assert.deepEqual(readMcp([`${prefix}authenticate`, `${prefix}complete_authentication`], prefix), { state: "signed_out" });
  assert.equal(readMcp(["Bash"], prefix).state, "unknown");
});

test("a switch says what happens to Claude Code's Gateway, which takes hep's sign-in", () => {
  const report = reason => ({ status: "ok", checks: new Map([["gateway.session", { state: "ok", reason, source: "credential_store" }]]) });
  assert.equal(switchEffect("claude-code", report("uses_cli_session")), "Claude Code's Gateway follows within 10 minutes. MCP keeps its own workspace.");
  assert.match(switchEffect("claude-code", report("authenticated")), /unless it uses a workspace key/);
  assert.match(switchEffect("claude-code", report("key_present")), /keeps its key's workspace/);
  assert.equal(switchEffect("claude-code"), "MCP keeps its own workspace.");
  const from = { id: acme, name: "Acme" }, to = { id: beta, name: "Beta" };
  assert.equal(switchDetail("qa", from, to, "omp", report("uses_cli_session"))[2], "Changes every QA CLI terminal. Gateway and MCP keep their grants.");
});

const cells = s => [...s.normalize("NFC")].reduce((n, c) => n + (/[\u3000-\u9fff]|\p{Emoji_Presentation}/u.test(c) ? 2 : 1), 0);
const screen = layout(cells, { sign: () => "" });
const told = rows => rows.map(({ line, choices }) => choices ? choices.map(c => `${c.on ? "›" : " "} ${c.label}`).join("  ") : line.map(([s]) => s).join(""));
const target = { harness: "claude-code", environment: "qa", provider: "hep-qa-infra", server: "plugin:hep-qa:hepm" };
const hub = describe({ target, live: { mcp: { state: "signed_out" }, gateway: { model: "opus", provider: "Anthropic", ours: false, count: 0, state: "missing" } }, can: {}, now: 0, report: { status: "ok", checks: new Map() }, overview: null });

test("a question and its effect come uncut before its choices in the smallest panes, details after them", () => {
  const long = "Département de l'Ingénierie 世界一長いワークスペース名 — Plateforme & Observabilité 2026";
  for (const names of [["Studio", "Sandbox"], ["Studio", "Studio"], [long, "Customer Success Workspace Number 1 (Europe)"], [long, long], [`${long} A ${long}`, `${long} B ${long}`]]) {
    const spaces = [acme, beta].map((id, i) => ({ id, name: names[i], current: !i }));
    // The body Claude Code gives at 48x16, 48x24 and 80x24.
    for (const [width, height] of [[44, 3], [44, 6], [76, 7]]) {
      const page = { title: "Switch CLI workspace · QA?", lines: switchDetail("qa", ...spaces, "claude-code"), options: [{ id: "yes", label: "Switch" }, { id: "no", label: "Cancel" }],
        short: { lead: (room, cells) => switchQuestion("qa", spaces, spaces[1], room, cells), effect: switchEffect("claude-code"), rest: switchDetail("qa", ...spaces, "claude-code").slice(0, 2) }, done() {} };
      const lines = told(screen.pane({ hub, focus: "spend", page }, width, height)), where = `${width}x${height} ${names.map(n => n.slice(0, 9))}`;
      assert.ok(lines.every(line => cells(line) <= width), where);
      // A pane with room for all of it shows the page as omp does.
      if (lines[0].startsWith("hepos ·")) {
        assert.ok(lines.length <= height && lines.findIndex(line => line.startsWith("›   Switch")) > lines.findIndex(line => line.includes("MCP keeps its own workspace.")), where);
        continue;
      }
      const choices = lines.findIndex(line => line.includes("[ Cancel ]"));
      assert.ok(choices > 0 && choices < height, where);
      assert.match(lines[choices], /^ *\[ Cancel \] +› \[ Switch \]$/, where);
      const above = lines.slice(0, choices).join(" ");
      assert.match(above, /^Switch every QA CLI terminal from .+ to .+\?/, where);
      assert.equal(lines.indexOf("MCP keeps its own workspace."), height === 3 ? choices + 1 : choices - 1, where);
      if (names[0] === names[1]) assert.match(above, /aaaaaaaa to .*bbbbbbbb\?/, where);
      const rest = lines.slice(choices).join("");
      for (const id of [acme, beta]) assert.ok(rest.includes(id) && !above.includes(id), where);
    }
  }
});

test("a same-named workspace that is not the current one is told apart in the question too", () => {
  const spaces = [{ id: acme, name: "Home", current: true }, { id: beta, name: "Studio" }, { id: `${acme.slice(0, -1)}c`, name: "Studio" }];
  assert.match(switchQuestion("qa", spaces, spaces[1], 80, cells), /from Home to Studio · bbbbbbbb\?$/);
});

test("a pane too short for the panel keeps the row the keys act on and its neighbours", () => {
  for (const [width, height] of [[44, 3], [44, 4], [44, 6], [76, 7], [76, 10]]) for (const [i, { id, label }] of hub.items.entries()) {
    const lines = told(screen.pane({ hub, focus: id }, width, height)), where = `${width}x${height} ${label}`;
    assert.ok(lines.length <= height && lines.every(line => cells(line) <= width), where);
    const at = lines.findIndex(line => line.startsWith("›"));
    assert.ok(lines[at].includes(label), where);
    for (const near of [hub.items[i - 1], hub.items[i + 1]]) if (near) assert.ok(lines.some(line => line.includes(near.label)), `${where} beside ${near.label}`);
    if (height >= 5) assert.ok(lines.some(line => line.includes("Spend")) && /hepos · QA/.test(lines[0]), where);
  }
});

test("a page of details names itself where it has room", () => {
  const page = { title: "Brain", head: "128 entries", lines: ["One.", "Two.", "Three.", "Four.", "Five."], index: 0, options: ["Check files", "Open"].map(label => ({ id: label, label })), done() {} };
  const at = height => told(screen.pane({ hub, focus: "brain", page }, 76, height));
  assert.deepEqual(at(9).slice(0, 4), ["hepos · QA › Brain", "", "128 entries", "One."]);
  assert.equal(at(8)[0], "128 entries");
  assert.ok(at(9).includes("Five.") && at(8).includes("Five."));
});

test("very long names stay cheap to measure", () => {
  const spaces = [acme, beta].map((id, i) => ({ id, name: `${i} ${"long name ".repeat(100)}${i}`, current: !i }));
  let measured = 0;
  const counted = layout(s => { measured += s.length; return cells(s); }, { sign: () => "" });
  counted.pane({ hub, focus: "spend", page: { title: "Switch?", lines: Array(9).fill("More"), index: 0, options: [{ id: "no", label: "Cancel" }], short: { lead: (room, cells) => switchQuestion("qa", spaces, spaces[1], room, cells), effect: "x" }, done() {} } }, 44, 6);
  assert.ok(measured < 100_000, `${measured} characters`);
});

test("only version numbers leave hep's answer and the session start's cache", () => {
  assert.deepEqual(hepVersion({ code: 0, stdout: '{"version":"v0.1.2; private","latest":"$(private)","update_available":true}' }), { hep: undefined, newHep: undefined });
  assert.equal(newerPlugin("0.5.9", "1766000000 0.5.10 -\n"), "0.5.10");
  for (const cached of ["1766000000 0.5.9 -", "1766000000 - v0.2.0", "1766000000 9;private -", ""]) assert.equal(newerPlugin("0.5.9", cached), undefined);
});
