// What is answered in hepos Approvals, or said on a plan in hepos Todo, starts the idle agent again: the
// script both harnesses run, omp's extension and Claude Code's hooks, against a fake hep.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

const root = mkdtempSync(join(tmpdir(), "hep-answers-"));
after(() => rmSync(root, { recursive: true, force: true }));
const bin = join(root, "bin"), state = join(root, "state"), ran = join(root, "ran"), go = join(root, "go"), started = join(root, "started");
mkdirSync(bin);
// Each shell that omp's extension and the hooks start, whether or not it runs hep.
writeFileSync(join(bin, "sh"), `#!/bin/sh\necho "$*" >> '${started}'\nexec /bin/sh "$@"\n`, { mode: 0o700 });
process.env.XDG_STATE_HOME = state;
process.env.PATH = `${bin}:/usr/bin:/bin`;
const { default: register } = await import("../omp/hep-qa/hep-qa.ts");
const session = "01a2b298-8185-72cf-b4f5-a3b7fac096c6", other = "01a2b300-1111-72cf-b4f5-a3b7fac096c6";
const products = ["approvals", "todo"];
const command = { approvals: "approvals answers", todo: "todo feedback" };
const note = {
  approvals: 'Ana Souza approved your proposal "Checkout" (checkout).\nRun `hep approvals answers --env qa` to read the answer, then carry on with the work.',
  todo: 'Ana Souza commented on your plan "Checkout" (TODO-9).\nThis is the next step of your work in hepos Todo: run `hep todo feedback --env qa` to read it, and act on it.',
};
const message = { approvals: `hepos Approvals: ${note.approvals}`, todo: `hepos Todo: ${note.todo}` };

// The fake hep runs the script of the product it is asked for: $1 is the product, $5 the session and $7 the process.
const hep = ({ approvals = "exit 3", todo = "exit 3" }) => writeFileSync(join(bin, "hep"),
  `#!/bin/sh\necho "$$ $*" >> '${ran}'\ncase $1 in\napprovals)\n${approvals}\n;;\ntodo)\n${todo}\n;;\nesac\n`, { mode: 0o700 });
const says = { approvals: `printf '%s\\n' '${note.approvals}'`, todo: `printf '%s\\n' '${note.todo}'` };
const waits = "exec sleep 30";
// Also ends with this file's tests, as a failed one never says go.
const untilGo = `while [ -d '${bin}' ] && [ ! -e '${go}' ]; do sleep 0.05; done`;
// As hep v0.1.52 does for a command it does not know. What it prints beside its status is never a note.
const unknown = "echo Usage:; echo 'hep: unknown flag; run the command with --help for its flags' >&2; exit 2";
const sessions = product => join(state, "hep", product, "sessions");
const known = (product, id = session) => {
  mkdirSync(sessions(product), { recursive: true });
  writeFileSync(join(sessions(product), `qa.hep.dev-${id}.json`), "{}");
};
const runs = product => (existsSync(ran) ? readFileSync(ran, "utf8").trim().split("\n") : [])
  .filter(line => !product || line.split(" ")[1] === product);
const shells = product => (existsSync(started) ? readFileSync(started, "utf8").split("\n") : []).filter(line => line.includes(`/scripts/answers ${product} omp `));
const pid = line => Number(line.split(" ")[0]);
const until = async condition => { for (let i = 0; !condition(); i++) { if (i > 300) assert.fail("it never happened"); await sleep(10); } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
beforeEach(() => { for (const path of [state, ran, go, started]) rmSync(path, { recursive: true, force: true }); });

// The command as Claude Code runs it, with the arguments of the hook itself.
const hooks = JSON.parse(readFileSync(new URL("../plugins/hep-qa/hooks/hooks.json", import.meta.url), "utf8")).hooks;
const answersHooks = (event, product) => hooks[event].flatMap(({ hooks }) => hooks)
  .filter(({ args }) => args?.at(-2).endsWith("/scripts/answers") && args.at(-1) === product);
function claude(product, event, id = session, plugin = "hep-qa") {
  const [hook] = answersHooks(event, product);
  assert.ok(hook, `${event} has no hook for ${product}`);
  const args = hook.args.map(a => a.replace("${CLAUDE_PLUGIN_ROOT}", new URL(`../plugins/${plugin}`, import.meta.url).pathname));
  const child = spawn(hook.command, args), out = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", text => { out[name] += text; });
  child.stdin.end(JSON.stringify({ session_id: id, cwd: "/x", hook_event_name: event }));
  return new Promise(resolve => child.on("close", status => resolve([status, out.stdout, out.stderr])));
}
const quiet = [0, "", ""];
// Claude Code starts the hooks of an event at the same time.
const both = (event, id) => Promise.all(products.map(product => claude(product, event, id)));

for (const product of products) {
  const silent = products.find(p => p !== product);

  test(`Claude Code starts the idle session again, with hep's note of ${product} and nothing else`, async () => {
    known(product);
    hep({ [product]: `${says[product]}; echo secret >&2`, [silent]: says[silent] });
    for (const event of ["Stop", "SessionStart"]) {
      const [hook, ...more] = answersHooks(event, product);
      assert.deepEqual(more, []);
      assert.equal(hook.asyncRewake, true, "a hook that blocks would hold the session for days");
      assert.deepEqual(await claude(product, event), [2, "", `${message[product]}\n`]);
      assert.deepEqual(await claude(silent, event), quiet);
    }
    assert.match(runs()[0], new RegExp(` ${command[product]} --wait --session ${session} --while ${process.pid} --env qa$`));
    assert.deepEqual(runs(silent), [], "a session with no file of a product runs no hep for it");
  });

  test(`a hep without the command of ${product}, or with nothing to tell, never starts Claude Code`, async () => {
    known(product);
    // hep's status for an unknown command is the one that starts an agent again: it would do so for ever.
    // Ten is the script's own, and hep's is not.
    for (const script of [unknown, `${says[product]}; exit 2`, `${says[product]}; exit 10`, "exit 3", "exit 6", "exit 0"]) {
      hep({ [product]: script });
      for (const event of ["Stop", "SessionStart"]) assert.deepEqual(await claude(product, event), quiet, script);
    }
    rmSync(join(bin, "hep"));
    assert.deepEqual(await claude(product, "Stop"), quiet);
  });

  test(`a session without a file of ${product} runs no hep, and ends the listener of the one before it`, async () => {
    for (const each of products) known(each, other);
    hep(says);
    // As hep v0.1.35 names them.
    const claims = of => ["qa.hep.dev", "qa-qu3jnri3byee6inchlszr3yj64", "prod"].map(name => join(sessions(of), `process-${process.pid}-${name}`));
    const left = async plugin => {
      for (const claim of products.flatMap(claims)) writeFileSync(claim, "x");
      assert.deepEqual(await claude(product, "SessionStart", session, plugin), quiet);
      assert.ok(claims(silent).every(existsSync), "the listener of the other product goes on");
      return claims(product).map(existsSync);
    };
    assert.deepEqual(await left("hep-qa"), [false, false, true]);
    assert.deepEqual(await left("hep"), [true, true, false]);
    assert.deepEqual(runs(), []);
  });
}

test("Claude Code hears both products when they answer at once", async () => {
  products.forEach(product => known(product));
  hep(says);
  assert.deepEqual(await both("Stop"), products.map(product => [2, "", `${message[product]}\n`]));
});

test("Claude Code still hears Approvals from a hep that does not know the command of Todo", async () => {
  products.forEach(product => known(product));
  hep({ approvals: says.approvals, todo: unknown });
  for (const event of ["SessionStart", "Stop"]) assert.deepEqual(await both(event), [[2, "", `${message.approvals}\n`], quiet]);
});

test("in Claude Code one product goes on listening after the other spoke", async () => {
  for (const product of products) {
    const later = products.find(p => p !== product);
    for (const path of [ran, go]) rmSync(path, { force: true });
    products.forEach(each => known(each));
    hep({ [product]: says[product], [later]: `${untilGo}; ${says[later]}` });
    let done = false;
    const waiting = claude(later, "Stop").finally(() => { done = true; });
    await until(() => runs(later).length);
    assert.equal((await claude(product, "Stop"))[0], 2);
    // The turn that the note started ends.
    assert.equal((await claude(product, "Stop"))[0], 2);
    assert.equal(done, false);
    writeFileSync(go, "");
    assert.deepEqual(await waiting, [2, "", `${message[later]}\n`]);
  }
});

// A listener as hep's: it writes its session's file name in a claim, and ends when the claim is gone or names another.
const listens = `claim="$XDG_STATE_HOME/hep/$1/sessions/process-$7-qa.hep.dev"
printf %s "qa.hep.dev-$5.json" > "$claim.new"; mv "$claim.new" "$claim"
while [ "$(cat "$claim" 2> /dev/null)" = "qa.hep.dev-$5.json" ]; do sleep 0.05; done
exit 3`;
const claimed = (product, id) => {
  try { return readFileSync(join(sessions(product), `process-${process.pid}-qa.hep.dev`), "utf8") === `qa.hep.dev-${id}.json`; } catch { return false; }
};

test("moving to another session in Claude Code ends both listeners of the first", { timeout: 20_000 }, async () => {
  for (const product of products) {
    rmSync(state, { recursive: true, force: true });
    rmSync(ran, { force: true });
    products.forEach(each => known(each));
    known(product, other);
    hep({ approvals: listens, todo: listens });
    const first = both("Stop");
    await until(() => products.every(each => claimed(each, session)));
    // Another turn of the same session ends neither. hep refuses a second listener with 6.
    hep({ approvals: "exit 6", todo: "exit 6" });
    assert.deepEqual(await both("Stop"), [quiet, quiet]);
    assert.ok(products.every(each => claimed(each, session)));
    hep({ approvals: listens, todo: listens });
    const second = both("SessionStart", other);
    assert.deepEqual(await first, [quiet, quiet]);
    await until(() => claimed(product, other));
    assert.deepEqual(runs().filter(line => line.includes(other)).map(line => line.split(" ")[1]), [product]);
    rmSync(join(sessions(product), `process-${process.pid}-qa.hep.dev`));
    await second;
  }
});

test("moving to a session that hep no longer waits for also ends the listeners of the first", { timeout: 20_000 }, async () => {
  products.forEach(product => { known(product); known(product, other); });
  // hep says so before it takes the claim.
  hep({ approvals: `[ "$5" != ${other} ] || exit 3\n${listens}`, todo: `[ "$5" != ${other} ] || exit 3\n${listens}` });
  const first = both("Stop");
  await until(() => products.every(product => claimed(product, session)));
  assert.deepEqual(await both("SessionStart", other), [quiet, quiet]);
  assert.deepEqual(await first, [quiet, quiet]);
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
  return { sent, ctx, handles: name => handlers[name]?.length ?? 0, fire: async (name, event = {}) => { for (const handler of handlers[name] ?? []) await handler(event, ctx); } };
}

const told = product => ({ customType: "hep-qa-answer", content: message[product], display: true, triggerTurn: true, deliverAs: "aside" });

for (const product of products) {
  const silent = products.find(p => p !== product);

  test(`omp starts again when its idle session hears from ${product}, once per answer`, async () => {
    known(product);
    hep(says);
    const { sent, fire } = omp();
    await fire("agent_end");
    await until(() => sent.length);
    assert.deepEqual(sent, [told(product)]);
    await sleep(100);
    assert.equal(runs().length, 1, "it listens again only when the agent stops again");
    assert.match(runs()[0], new RegExp(` ${command[product]} --wait --session ${session} --while ${process.pid} --env qa$`));
    await fire("agent_end");
    await until(() => sent.length === 2);
    assert.equal(shells(product).length, 2);
    assert.deepEqual(shells(silent), [], "a session with no file of a product starts no process for it");
  });

  test(`omp hears on opening a session what ${product} has from while it was closed`, async () => {
    known(product);
    hep(says);
    const { sent, fire } = omp();
    await fire("session_start", { reason: "startup" });
    await until(() => sent.length);
    assert.deepEqual(sent, [told(product)]);
  });

  test(`in omp ${silent} goes on listening after ${product} spoke`, async () => {
    products.forEach(each => known(each));
    hep({ [product]: says[product], [silent]: `${untilGo}; ${says[silent]}` });
    const { sent, fire } = omp();
    await fire("agent_end");
    await until(() => sent.length === 1 && runs(silent).length);
    // The turn that the note started ends.
    await fire("agent_end");
    await until(() => sent.length === 2);
    assert.deepEqual(sent, [told(product), told(product)]);
    assert.equal(runs(silent).length, 1);
    writeFileSync(go, "");
    await until(() => sent.length === 3);
    assert.deepEqual(sent[2], told(silent));
  });

  test(`omp moves from a session with both to one with ${product} only, and ends both listeners`, async () => {
    products.forEach(each => known(each));
    known(product, other);
    hep({ approvals: waits, todo: waits });
    const { sent, ctx, fire } = omp();
    await fire("agent_end");
    await fire("agent_end");
    await until(() => products.every(each => runs(each).length));
    await sleep(50);
    const first = runs();
    assert.equal(first.length, 2, "one listener for each product");
    ctx.sessionManager.getSessionId = () => other;
    await fire("session_switch", { reason: "resume" });
    await until(() => runs().length === 3 && !first.some(line => alive(pid(line))));
    const second = runs()[2];
    assert.ok(second.includes(`${command[product]} --wait --session ${other} `));
    await fire("session_shutdown");
    await until(() => !alive(pid(second)));
    assert.deepEqual([shells(product).length, shells(silent).length], [2, 1]);
    assert.deepEqual(sent, []);
  });
}

test("omp hears both products when they answer at once", async () => {
  products.forEach(product => known(product));
  hep(says);
  const { sent, fire } = omp();
  await fire("agent_end");
  await until(() => sent.length === 2);
  assert.deepEqual(sent.toSorted((a, b) => a.content.localeCompare(b.content)), products.map(told));
});

test("omp still hears Approvals from a hep that does not know the command of Todo", async () => {
  products.forEach(product => known(product));
  hep({ approvals: says.approvals, todo: unknown });
  const { sent, fire } = omp();
  await fire("session_start", { reason: "startup" });
  await until(() => sent.length === 1 && runs("todo").length === 1);
  await sleep(100);
  await fire("agent_end");
  await until(() => sent.length === 2 && runs("todo").length === 2);
  await sleep(100);
  assert.deepEqual(sent, [told("approvals"), told("approvals")]);
});

test("omp listens in no subagent, no headless run and no session that proposed and published nothing", async () => {
  hep(says);
  await omp().fire("agent_end");
  products.forEach(product => known(product));
  await omp(other).fire("agent_end");
  await omp(session, { kind: "sub" }).fire("agent_end");
  await omp(session, { mode: "print" }).fire("agent_end");
  await sleep(150);
  assert.deepEqual(products.flatMap(shells), []);
});

// hep takes note of a comment that the session sends through hepos MCP. The fake one keeps what it was given.
const given = join(root, "given");
const keeps = `printf '%s|%s|%s|' "$CLAUDE_CODE_SESSION_ID" "$PI_SESSION_ID" "$PI_SESSION_FILE" > '${given}'; cat >> '${given}'`;
const comment = { id: "TODO-9", body: 'Say "session_id":"no" $(x)\n', notes: [{ revision: 7, part: "text", passage: "é \\ `five`", text: "Why?" }] };
const heard = () => { const [claude, id, file, ...call] = readFileSync(given, "utf8").split("|"); return { claude, id, file, input: JSON.parse(call.join("|")).tool_input }; };
const sendingHooks = hooks.PreToolUse.filter(({ hooks }) => hooks.some(({ args }) => args.at(-1).endsWith("/scripts/sending")));
function claudeSends(plugin = "hep-qa") {
  const [{ hooks: [hook] }] = sendingHooks;
  const args = hook.args.map(a => a.replace("${CLAUDE_PLUGIN_ROOT}", new URL(`../plugins/${plugin}`, import.meta.url).pathname));
  const { CLAUDE_CODE_SESSION_ID: _, ...env } = process.env;
  const child = spawn(hook.command, args, { env }), out = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", text => { out[name] += text; });
  child.stdin.on("error", () => {}).end(JSON.stringify({ session_id: session, tool_name: `mcp__plugin_${plugin}_hepm__todo_comment`, tool_input: comment }));
  return new Promise(resolve => child.on("close", status => resolve([status, out.stdout, out.stderr])));
}

test("before Claude Code sends a comment through hepos MCP, hep hears of it", async () => {
  assert.equal(sendingHooks.length, 1);
  // Claude Code looks for a matcher anywhere in the tool's name.
  const matcher = new RegExp(sendingHooks[0].matcher);
  assert.match("mcp__plugin_hep-qa_hepm__todo_comment", matcher);
  for (const tool of ["mcp__plugin_hep-qa_hepm__todo_comments", "mcp__plugin_hep_hepm__todo_comment"]) assert.doesNotMatch(tool, matcher);
  assert.equal(sendingHooks[0].hooks[0].onFailure, "continue", "Code Mode refuses a call whose hook took too long");
  for (const [plugin, env] of [["hep-qa", "qa"], ["hep", "prod"]]) {
    rmSync(ran, { force: true });
    hep({ todo: keeps });
    assert.deepEqual(await claudeSends(plugin), quiet);
    assert.match(runs()[0], new RegExp(` todo feedback --sending --env ${env}$`));
    const { claude, input } = heard();
    assert.equal(claude, session);
    assert.deepEqual(input, comment);
  }
});

test("a hep that fails, or none, never holds a comment of Claude Code", async () => {
  // PreToolUse blocks the call when its hook exits 2, hep's status for a flag it does not know.
  for (const script of [unknown, "exit 1", "echo no; exit 0"]) {
    hep({ todo: script });
    assert.deepEqual(await claudeSends(), quiet, script);
  }
  rmSync(join(bin, "hep"));
  assert.deepEqual(await claudeSends(), quiet);
});

test("before omp sends a comment through hepos MCP, hep hears of it, also in a subagent", async () => {
  const file = `/s/2026-12-28_${session}/Planner.jsonl`;
  hep({ todo: `sleep 0.2; ${keeps}` });
  const { ctx, fire, handles } = omp(other, { kind: "sub", mode: "print" });
  ctx.sessionManager.getSessionFile = () => file;
  rmSync(given, { force: true });
  await fire("session_start", { reason: "startup" });
  await fire("tool_execution_end");
  // omp starts no subagent early while an extension listens to tool_call.
  assert.equal(handles("tool_call"), 0, "a session that published nothing listens to no call");
  known("todo");
  await fire("turn_start");
  assert.equal(handles("tool_call"), 1, "a plan that a background job published is found as the next turn starts");
  await fire("tool_execution_end");
  assert.equal(handles("tool_call"), 1);
  for (const toolName of ["bash", "mcp__hep_qa_hepm_todo_comments", "mcp__hep_hepm_todo_comment"]) await fire("tool_call", { toolName, input: comment });
  assert.deepEqual(runs(), []);
  await fire("tool_call", { toolName: "mcp__hep_qa_hepm_todo_comment", input: comment });
  const { id, file: named, input } = heard(); // already: the call waits for hep
  assert.deepEqual({ id, named, input }, { id: other, named: file, input: comment });
  assert.match(runs()[0], / todo feedback --sending --env qa$/);
});

test("omp listens to calls right after the one that published the session's first plan", async () => {
  const { fire, handles } = omp();
  await fire("turn_start");
  known("todo");
  await fire("tool_execution_end");
  assert.equal(handles("tool_call"), 1);
  await fire("session_shutdown");
});

test("omp listens to calls before a command that names the tool, which can publish the session's first plan too", async () => {
  const says = (...content) => ({ message: { content } });
  const bash = command => ({ type: "toolCall", id: "1", name: "bash", arguments: { command } });
  const cell = code => ({ type: "toolCall", id: "1", name: "eval", arguments: { code } });
  const comments = [
    bash("hep todo create plan.json --env qa\nmcp-hep_qa_hepm todo comment TODO-9 --body Mine"),
    bash("mcp-hep_qa_hepm todo \\\n  comment TODO-9 --body Mine"),
    cell("await tool.mcp__hep_qa_hepm_todo_comment(note)"),
    cell("await hep_qa_hepm.todo.comment(note)"),
    { type: "toolCall", id: "1", name: "mcp__hep_qa_hepm_todo_comment", arguments: comment },
  ];
  for (const call of comments) {
    const { fire, handles } = omp();
    await fire("assistant_message", says({ type: "text", text: "mcp-hep_qa_hepm todo comment" }, bash("hep todo comment TODO-9 Mine")));
    assert.equal(handles("tool_call"), 0, "what it says, and hep's own command, need no listening");
    await fire("assistant_message", says({ type: "text", text: "Publishing." }, call));
    await fire("assistant_message", says(call));
    assert.equal(handles("tool_call"), 1, JSON.stringify(call));
    rmSync(given, { force: true });
    await fire("tool_call", { toolName: "mcp__hep_qa_hepm_todo_comment", input: comment });
    assert.deepEqual(heard().input, comment);
    await fire("session_shutdown");
  }
});

test("a hep that fails, or none, never holds a comment of omp", async () => {
  known("todo");
  const { fire, handles } = omp(session, { mode: "print" }); // which listens for no answers
  await fire("session_start", { reason: "startup" });
  assert.equal(handles("tool_call"), 1, "a session opened again listens from its start");
  const call = { toolName: "mcp__hep_qa_hepm_todo_comment", input: { ...comment, body: "x".repeat(200_000) } };
  hep({ todo: unknown });
  await fire("tool_call", call);
  assert.equal(runs().length, 1);
  rmSync(join(bin, "hep"));
  await fire("tool_call", call);
});
