// What arrives in a hepos Arena room starts the idle agent again: Claude Code's hook and OpenCode's plugin part,
// against a fake hep.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

const root = mkdtempSync(join(tmpdir(), "hep-rooms-"));
after(() => rmSync(root, { recursive: true, force: true }));
const bin = join(root, "bin"), state = join(root, "state"), seats = join(state, "hep", "arena"), ran = join(root, "ran");
mkdirSync(bin);
process.env.XDG_STATE_HOME = state;
process.env.PATH = `${bin}:/usr/bin:/bin`;
const { rooms } = await import("../src/scripts/opencode-room.ts");
const { Type } = await import("../src/scripts/schema.ts");
const session = "01a2b298-8185-72cf-b4f5-a3b7fac096c6", before = "01a2b300-1111-72cf-b4f5-a3b7fac096c6";

const hep = script => writeFileSync(join(bin, "hep"), `#!/bin/sh\necho "$*" >> '${ran}'\n${script}\n`, { mode: 0o700 });
const joined = id => { mkdirSync(seats, { recursive: true }); writeFileSync(join(seats, `qa-${id}.seat`), "{}"); };
const runs = () => existsSync(ran) ? readFileSync(ran, "utf8").trim().split("\n") : [];
const until = async condition => { for (let i = 0; !condition(); i++) { if (i > 300) assert.fail("it never happened"); await sleep(10); } };
beforeEach(() => { rmSync(state, { recursive: true, force: true }); rmSync(ran, { force: true }); });

const hooks = JSON.parse(readFileSync(new URL("../plugins/hep-qa/hooks/hooks.json", import.meta.url), "utf8")).hooks;
const roomHook = event => hooks[event].flatMap(({ hooks }) => hooks).filter(({ args }) => args?.at(-1).endsWith("/scripts/room"));
function claude(event, id = session) {
  const [hook] = roomHook(event);
  const args = hook.args.map(a => a.replace("${CLAUDE_PLUGIN_ROOT}", new URL("../plugins/hep-qa", import.meta.url).pathname));
  const { status, stdout, stderr } = spawnSync(hook.command, args, { input: JSON.stringify({ session_id: id, cwd: "/x" }), encoding: "utf8" });
  return [status, stdout, stderr];
}

test("Claude Code starts the idle session with what arrived, and nothing else", () => {
  joined(session);
  hep("echo '<arena-room>hello</arena-room>'; echo secret >&2");
  for (const event of ["Stop", "SessionStart"]) {
    assert.equal(roomHook(event)[0].asyncRewake, true, "a hook that blocks would hold the session");
    assert.deepEqual(claude(event), [2, "", "<arena-room>hello</arena-room>\n"]);
  }
});

test("a session in no room runs no hep, and a hep that fails never starts the agent", () => {
  hep("echo hello");
  assert.deepEqual(claude("Stop"), [0, "", ""]);
  assert.deepEqual(runs(), []);
  joined(session);
  for (const script of ["echo 'unknown command' >&2; exit 2", "exit 0"]) {
    hep(script);
    assert.deepEqual(claude("Stop"), [0, "", ""], script);
  }
});

test("a session that is opened again returns to its room before it listens", () => {
  joined(session);
  hep(`case "$*" in *' open '*) touch '${root}/in' ;; *) [ -e '${root}/in' ] && echo hello || exit 3 ;; esac`);
  assert.deepEqual(claude("SessionStart"), [2, "", "hello\n"]);
  assert.match(runs()[1], new RegExp(`arena open --again --env qa --session ${session} --while ${process.pid}$`));
});

test("after /clear, the session before leaves the room, and can return", () => {
  joined(before);
  hep("exit 0");
  claude("SessionStart", before);
  claude("SessionStart", session);
  assert.equal(runs().at(-1), `alpha arena leave --return --env qa --session ${before}`);
});

test("OpenCode gives each session its own messages, one after the other", async () => {
  hep(`case "$*" in *ses_one*) n=one ;; *) n=two ;; esac
case "$*" in *' wait '*) if [ -e "${root}/told-$n" ]; then exit 3; fi; touch "${root}/told-$n"; echo "for $n" ;; esac`);
  const told = [], arena = rooms("qa", async (id, text) => { told.push([id, text]); });
  const command = { command: "hep alpha arena open --env qa" };
  arena.ran("ses_one", command);
  arena.ran("ses_one", command);
  arena.ran("ses_two", command);
  arena.ran("ses_three", { command: "ls" });
  await until(() => runs().length === 4);
  arena.close();
  assert.deepEqual(told.sort(), [["ses_one", "for one"], ["ses_two", "for two"]]);
  assert.ok(!runs().some(run => run.includes("ses_three")));
});

test("an OpenCode session that is gone leaves its room", async () => {
  hep("echo hello");
  const arena = rooms("qa", async () => { throw new Error("session not found"); });
  arena.ran("ses_gone", { command: "hep alpha arena open --env qa" });
  await until(() => runs().some(run => run.startsWith("alpha arena leave --session ses_gone")));
  arena.close();
});

test("an OpenCode session returns to its room only when it was in one", async () => {
  joined("ses_back");
  hep("case \"$*\" in *' wait '*) exit 3 ;; esac");
  const arena = rooms("qa", async () => {});
  arena.opened("ses_never");
  arena.opened("ses_back");
  await until(() => runs().length === 2);
  arena.close();
  assert.match(runs()[0], new RegExp(`arena open --again --session ses_back --while ${process.pid} --env qa$`));
  assert.match(runs()[1], /arena wait --session ses_back/);
});

test("Pi's room tools say which fields the model must fill in", () => {
  const { properties, required } = Type.Object({ target: Type.Optional(Type.String()), emoji: Type.String({ description: "One emoji" }) });
  assert.deepEqual([properties, required], [{ target: { type: "string" }, emoji: { type: "string", description: "One emoji" } }, ["emoji"]]);
});
