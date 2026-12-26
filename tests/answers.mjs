// What a person answers in hepos Approvals starts the idle agent again: the script both harnesses run,
// omp's extension and Claude Code's hooks, against a fake hep.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

const root = mkdtempSync(join(tmpdir(), "hep-answers-"));
after(() => rmSync(root, { recursive: true, force: true }));
const bin = join(root, "bin"), state = join(root, "state"), sessions = join(state, "hep", "approvals", "sessions"), ran = join(root, "ran");
mkdirSync(bin);
process.env.XDG_STATE_HOME = state;
process.env.PATH = `${bin}:/usr/bin:/bin`;
const { default: register } = await import("../omp/hep-qa/hep-qa.ts");
const session = "01a2b298-8185-72cf-b4f5-a3b7fac096c6", other = "01a2b300-1111-72cf-b4f5-a3b7fac096c6";
const note = 'Ana Souza approved your proposal "Checkout" (checkout).\nRun `hep approvals answers --env qa` to read the answer, then carry on with the work.';

const hep = script => writeFileSync(join(bin, "hep"), `#!/bin/sh\necho "$$ $*" >> '${ran}'\n${script}\n`, { mode: 0o700 });
const says = `printf '%s\\n' '${note}'`;
const proposed = id => { mkdirSync(sessions, { recursive: true }); writeFileSync(join(sessions, `qa.hep.dev-${id}.json`), "{}"); };
const runs = () => existsSync(ran) ? readFileSync(ran, "utf8").trim().split("\n") : [];
const until = async condition => { for (let i = 0; !condition(); i++) { if (i > 300) assert.fail("it never happened"); await sleep(10); } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
beforeEach(() => { rmSync(state, { recursive: true, force: true }); rmSync(ran, { force: true }); });

// The command as Claude Code runs it, with the arguments of the hook itself.
const hooks = JSON.parse(readFileSync(new URL("../plugins/hep-qa/hooks/hooks.json", import.meta.url), "utf8")).hooks;
const answersHook = event => hooks[event].flatMap(({ hooks }) => hooks).filter(({ args }) => args?.at(-1).endsWith("/scripts/answers"));
function claude(event, id = session, plugin = "hep-qa") {
  const [hook] = answersHook(event);
  const args = hook.args.map(a => a.replace("${CLAUDE_PLUGIN_ROOT}", new URL(`../plugins/${plugin}`, import.meta.url).pathname));
  return spawnSync(hook.command, args, { input: JSON.stringify({ session_id: id, cwd: "/x", hook_event_name: event }), encoding: "utf8" });
}

test("Claude Code starts the idle session again, with hep's note and nothing else", () => {
  proposed(session);
  hep(`${says}; echo secret >&2`);
  for (const event of ["Stop", "SessionStart"]) {
    assert.equal(answersHook(event).length, 1);
    assert.equal(answersHook(event)[0].asyncRewake, true, "a hook that blocks would hold the session for days");
    const { status, stdout, stderr } = claude(event);
    assert.deepEqual([status, stdout, stderr], [2, "", `hepos Approvals: ${note}\n`]);
  }
  assert.match(runs()[0], new RegExp(`approvals answers --wait --session ${session} --while ${process.pid} --env qa$`));
});

test("a hep without the command, or with nothing to tell, never starts Claude Code", () => {
  proposed(session);
  // hep's status for an unknown command is the one that starts an agent again: it would do so for ever.
  for (const script of ["echo 'unknown command' >&2; exit 2", "exit 3", "exit 0"]) {
    hep(script);
    const { status, stdout, stderr } = claude("Stop");
    assert.deepEqual([status, stdout, stderr], [0, "", ""], script);
  }
  rmSync(join(bin, "hep"));
  assert.equal(claude("Stop").status, 0);
});

test("a session that proposed nothing runs no hep, and ends the listener of the one before it", () => {
  proposed(other);
  hep(says);
  // As hep v0.1.35 names them.
  const claims = ["qa.hep.dev", "qa-qu3jnri3byee6inchlszr3yj64", "hep.dev"].map(name => join(sessions, `process-${process.pid}-${name}`));
  const left = plugin => {
    for (const claim of claims) writeFileSync(claim, "x");
    assert.equal(claude("SessionStart", session, plugin).status, 0);
    return claims.map(existsSync);
  };
  assert.deepEqual(left("hep-qa"), [false, false, true]);
  assert.deepEqual(left("hep"), [true, true, false]);
  assert.deepEqual(runs(), []);
});

function omp(id = session, { kind = "main", mode = "tui" } = {}) {
  const handlers = {}, sent = [];
  const host = {
    on(name, handler) { (handlers[name] ??= []).push(handler); },
    registerCommand() {}, exec: async () => ({ stdout: "", code: 1 }),
    sendMessage(message, options) { sent.push({ ...message, ...options }); },
  };
  register(host);
  const ctx = {
    mode, hasUI: mode === "tui", cwd: root, agent: { kind }, ui: { notify() {} },
    sessionManager: { getBranch: () => [{ type: "message" }], getSessionId: () => id },
  };
  return { sent, ctx, fire: async (name, event = {}) => { for (const handler of handlers[name] ?? []) await handler(event, ctx); } };
}

test("omp starts again when its idle session is answered, once per answer", async () => {
  proposed(session);
  hep(says);
  const { sent, fire } = omp();
  await fire("agent_end");
  await until(() => sent.length);
  assert.deepEqual(sent, [{ customType: "hep-qa-answer", content: `hepos Approvals: ${note}`, display: true, triggerTurn: true, deliverAs: "aside" }]);
  await sleep(100);
  assert.equal(runs().length, 1, "it listens again only when the agent stops again");
  await fire("agent_end");
  await until(() => sent.length === 2);
});

test("omp hears on opening a session what was answered while it was closed", async () => {
  proposed(session);
  hep(says);
  const { sent, fire } = omp();
  await fire("session_start", { reason: "startup" });
  await until(() => sent.length);
});

test("omp keeps one listener, which ends with its session", async () => {
  proposed(session);
  proposed(other);
  hep("exec sleep 30");
  const { sent, ctx, fire } = omp();
  await fire("agent_end");
  await fire("agent_end");
  await until(() => runs().length);
  await sleep(50);
  const [[first]] = runs().map(line => line.split(" "));
  assert.equal(runs().length, 1);
  ctx.sessionManager.getSessionId = () => other;
  await fire("session_switch", { reason: "resume" });
  await until(() => runs().length === 2 && !alive(Number(first)));
  const second = runs()[1].split(" ")[0];
  assert.ok(runs()[1].includes(other));
  await fire("session_shutdown");
  await until(() => !alive(Number(second)));
  assert.deepEqual(sent, []);
});

test("omp listens in no subagent, no headless run and no session that proposed nothing", async () => {
  hep(says);
  await omp().fire("agent_end");
  proposed(session);
  await omp(other).fire("agent_end");
  await omp(session, { kind: "sub" }).fire("agent_end");
  await omp(session, { mode: "print" }).fire("agent_end");
  await sleep(150);
  assert.deepEqual(runs(), []);
});
