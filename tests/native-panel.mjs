// The panel in Tern's own elements, driven as a person does. A few lines stand in for omp's drawing, and every node is
// checked against what Tern 1.0.0 draws.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { failure, listing, server } from "./fake-mcp.mjs";
import { acme, beta, connected, connection, fixture, omp, overview, scarce, session, soon, withLimits } from "./panel-fixture.mjs";
import { kinds, load, nativeView } from "../src/scripts/native-view.ts";
import { brandName } from "../src/scripts/ink.ts";
import { support } from "../src/scripts/panel-layout.ts";

// What Tern 1.0.0 documents for the elements that the panel uses. It draws nothing of a page with a kind that it does not know.
const common = "actions grow role title";
const props = Object.fromEntries(Object.entries({
  overlay: "anchor head icon meta modal size", col: "align gap justify wrap", row: "align gap justify wrap", text: "spans wrap truncate", icon: "name tone", button: "keys text variant",
  list: "empty max selected", item: "detail label tone value", table: "cols rows", meter: "tone value", chart: "cells cols kind rows size summary tips token", input: "cursor placeholder sendable text", spinner: "style", spacer: "size",
}).map(([kind, own]) => [kind, new Set(`${common} ${own}`.split(" "))]));
const icons = new Set("arrow-up back box brain chart check chev clock cpu help inbox info lightbulb message minus plug users warn x-circle".split(" "));
// These are omp's: they never reach Tern as they are.
const attributes = new Set(["children", "scroll", "reveal"]);
const tokens = new Set("accent muted dim strong success warning error info code pending neutral".split(" "));

// As in omp, only a signal that changes draws again.
let version = 0;
const signal = value => Object.assign(() => value, { peek: () => value, set(next) { value = next; version++; } });
const jsx = (kind, props, key) => ({ kind, key, props });
const read = value => typeof value === "function" ? value() : value;
function check(node) {
  const own = props[node.kind];
  assert.ok(own, `Tern 1.0.0 draws ${node.kind}`);
  for (const [name, value] of Object.entries(node.props)) if (!attributes.has(name) && !/^on[A-Z]/.test(name) && value !== undefined) assert.ok(own.has(name), `${node.kind} takes ${name}`);
  if (node.kind === "icon") assert.ok(icons.has(node.props.name), node.props.name);
  for (const { t, s = "" } of node.props.spans ?? []) {
    assert.equal(typeof t, "string");
    for (const token of s.split(" ").filter(Boolean)) assert.ok(tokens.has(token), token);
  }
  const spans = node.props.spans ?? node.props.head ?? [], said = spans.map(({ t }) => t).join("");
  if (brandName.test(said)) assert.ok(spans.some(({ t, s }) => t === "os" && s.includes("success")), `a green os in: ${said}`);
  const names = node.children.map(child => child.key).filter(key => key !== undefined);
  assert.equal(new Set(names).size, names.length, `one name each: ${names}`);
}
// A node with its functions called, as omp does, and only what Tern gets.
function drawn(node) {
  const own = Object.fromEntries(Object.entries(node.props).map(([name, value]) => [name, /^on[A-Z]/.test(name) ? value : read(value)]));
  const result = { kind: node.kind, key: node.key, props: own, children: [own.children].flat(9).map(read).flat(9).filter(Boolean).map(drawn) };
  check(result);
  return result;
}
const all = (node, kind) => [...(node.kind === kind ? [node] : []), ...node.children.flatMap(child => all(child, kind))];
const say = spans => typeof spans === "string" ? spans : (spans ?? []).map(({ t }) => t).join("");
// The words on the screen, a line for each text, button and row of a table. The chosen row begins with ›.
function words(node, wide = true, on = false) {
  const { kind, props: p, children, key } = node;
  if (p.role?.startsWith(wide ? "hepos.lines" : "hepos.columns")) return "";
  const cell = c => c?.meter ? `[${Math.round(c.meter.value * 100)}]` : say(c?.text ?? c);
  const own = kind === "text" ? say(p.spans) : kind === "button" ? `[${p.text}${p.variant === "primary" ? " ⏎" : ""}]` : kind === "overlay" ? `${say(p.head)} | ${say(p.meta)}` : kind === "input" ? `Search ${p.text}▏`
    : kind === "meter" ? cell({ meter: p }) : kind === "table" ? [p.cols.some(c => c.head) ? p.cols.map(c => say(c.head)).join("  ") : "", ...p.rows.map(row => p.cols.map(c => cell(row.cells[c.id])).filter(Boolean).join("  "))].filter(Boolean).join("\n") : "";
  const inside = children.map(child => words(child, wide, kind === "list" && child.key === p.selected)).filter(Boolean).join(kind === "row" || kind === "item" ? "  " : "\n");
  return `${kind === "item" ? on ? "› " : "  " : ""}${[own, inside, kind === "item" ? say(p.value) : "", kind === "list" && !children.length ? say(p.empty) : ""].filter(Boolean).join(kind === "item" ? "  " : "\n")}`;
}
const names = { up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", enter: "\r", esc: "\x1b", pagedown: "\x1b[6~", pageup: "\x1b[5~" };
// The panel of the fixture, drawn natively. press() still sends keys, click() what Tern sends for a mouse.
function native(t, options = {}) {
  let root, wide = true, last, at;
  const views = [], f = fixture(t, { ...options, extras: { inTern: async () => true, native: async () => (model, rows) => { const view = nativeView({ jsx, signal }, model, rows); return (...host) => { const node = view(...host); views.push(model); return node; }; }, ...options.extras },
    drawn: node => { root = node; return { render: () => words(tree(), wide).split("\n"), handleInput: raw => assert.equal(root.props.onKey({ id: Object.keys(names).find(name => names[name] === raw) ?? raw, raw, kind: "press" }), true), dispose() {} }; } });
  const tree = () => { if (at !== version || last.root !== root) { last = { root, node: drawn(root) }; at = version; } return last.node; };
  const click = async (label, quick = false) => {
    if (!quick) await sleep(510);
    const node = all(tree(), "button").find(b => b.props.text === label) ?? assert.fail(`no button ${label} in ${f.shown()}`);
    root.props.onAction(node.props.actions.click);
  };
  const row = (label, what, quick = false) => {
    const list = all(tree(), "list")[0], item = list.children.find(i => i.kind === "item" && words(i).includes(label)) ?? assert.fail(`no row ${label}`);
    return (quick ? Promise.resolve() : sleep(510)).then(() => list.props[what](item.key));
  };
  return Object.assign(f, { tree, click, row, model: () => views.at(-1), narrow: on => { wide = !on; }, root: () => root, scroll: () => all(tree(), "col").find(c => c.props.role === "hepos.body").props.scroll,
    paste: text => assert.equal(root.props.onPaste({ text }), true) });
}
const buttons = f => all(f.tree(), "button").map(b => `${b.props.text}${b.props.variant === "primary" ? " ⏎" : ""}`);

test("Tern's Arena button searches the workspace and confirms the suggested name before joining", async t => {
  const calls = [];
  const f = native(t, { extras: { arena: { joined: () => false, join: (_, pick) => calls.push(pick) } } }), done = f.open();
  f.put("rooms", JSON.stringify({ workspace: acme, rooms: ["all", "design"] }));
  await f.until(/Join Arena/);
  await f.click("Join Arena");
  await f.until(/#design/);
  f.paste("des");
  assert.doesNotMatch(f.shown(), /#all/);
  await f.click("Choose");
  await f.until(/Join as @omp-launch/);
  assert.deepEqual(calls, []);
  await sleep(240);
  await f.click("Join as @omp-launch");
  await done;
  assert.deepEqual(calls, [{ workspace: acme, room: "design", name: "omp-launch" }]);
});

test("the first page: spending, what needs the person, the rest, and today's keys", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-01T00:00:00Z") });
  const limits = [connection("anthropic", [5, 62, 1], [168, 71, 72]), connection("openai", [5, 4, 30])];
  const f = native(t, { answer: withLimits(limits), actions: { session: () => session } }), done = f.open();
  await f.until(/Brain +128/);
  assert.match(f.shown(), /^hepos \| QA · omp profile fallback\nToday\n\$1\.23\ncharged by hepos {2}January\n\$45\.60\n/);
  assert.match(f.shown(), /Left\nChatGPT 4%, back .*\nClaude 62% of 5 h\nSession {2}182k in/);
  assert.match(f.shown(), /\n1 thing needs you\n› Approvals {2}2 waiting for you\nUnchanged longest: First\nAt a glance\n/);
  assert.ok(f.shown().indexOf("At a glance") < f.shown().indexOf("Connections"));
  assert.deepEqual(buttons(f), ["Refresh", "Model", "Details ⏎"]);
  // Bold as well as the plate: the chosen row shows without color.
  const chosen = () => all(all(f.tree(), "list")[0].children.find(i => i.key === all(f.tree(), "list")[0].props.selected), "text")[0].props.spans[0];
  assert.deepEqual(chosen(), { t: "Approvals", s: "strong" });
  f.press("down"); assert.match(f.shown(), /› Decisions|› Brain/);
  f.press("up", "up"); assert.equal(all(f.tree(), "list")[0].props.selected, null, "the spending is chosen");
  assert.equal(all(f.tree(), "col").filter(c => c.props.role === "hepos.tiles.on").length, 1);
  f.press("r"); await f.until(/Refreshing/);
  f.press("esc"); await done;
  assert.deepEqual([f.isOpen(), f.prompt], [false, ""]);
});

test("the spending has every limit with its owner, the amounts, budgets of an older hep and the year", async t => {
  const f = native(t, { answer: withLimits() });
  const to = new Date(), date = back => new Date(to - back * 864e5).toISOString().slice(0, 10);
  f.put("usage", JSON.stringify({ schema: "hep.usage/v1", env: "qa", as_of: to.toISOString(), limits: [...scarce, { ...connection("openai", [5, 50, 2]), name: "Work", status: "reauthorization_required" }, { ...connection("openai", [5, 0, 2, { read_at: soon(-9) }], [168, null, 9, { reading: "never" }]), name: "Late", read_at: soon(-5) }, { ...connection("openai"), name: "Free" }], activity: { from: date(364), to: date(0), recorded_from: date(100), days: [{ day: date(3), requests: 7 }, { day: date(2), requests: 1 }] } }));
  const done = f.open();
  await f.until(/Brain +128/);
  f.press("up", "enter"); await f.until(/Your last year/);
  const shown = f.shown();
  assert.match(shown, /What you have left\nClaude {2}Pro {2}5 hours {2}\[62\] {2}62% {2}resets /);
  assert.match(shown, /OpenRouter  Pro  Shows after hepos next checks the key/);
  assert.match(shown, /ChatGPT  Pro  5 hours  \[4\]  4%  resets/);
  assert.match(shown, /Work  Pro  5 hours · signed out, so not known\nLate  Pro  5 hours · read 5 h ago  \[0\]  Used up  resets .*\nRead 9 h ago\n7 days · no answer yet\nFree  Pro  No limit\n/);
  assert.match(shown, /8 requests on 2 days · since /);
  const [chart] = all(f.tree(), "chart"), cells = chart.props.cells.flat().filter(c => c !== null);
  assert.equal(cells.length, 101, "nothing for the days before hepos counted");
  assert.equal(chart.props.cells[0].length, 53, "a short history still spans the full year");
  assert.ok(chart.props.cols.some(col => col.at < 5), "months before recording started are still labelled");
  assert.equal(chart.props.tips.flat().filter(Boolean).length, 101, "no zero-request tooltips before recording");
  assert.ok(chart.props.tips.flat().some(tip => /· 7 requests$/.test(tip)) && chart.props.tips.flat().some(tip => /· 1 request$/.test(tip)));
  // Where the table would leave out a column, each source stands over its limits, and each amount says who paid.
  f.narrow(true);
  assert.match(f.shown(), /Claude · Pro\n5 hours {2}62% · resets .*\n7 days {2}71%/);
  assert.match(f.shown(), /Month\ncharged by hepos \$45\.60/);
  f.narrow(false);
  const form = () => all(f.tree(), "col").map(c => c.props.role).filter(role => /^hepos\.(?:columns|lines)/.test(role));
  assert.deepEqual(form(), ["hepos.columns", "hepos.lines", "hepos.columns", "hepos.lines"]);
  // Long names need more room before a column would go, and at last there is no table.
  const { spending } = f.model().page, [source] = spending.limits.sources, name = source.name;
  source.name = "Claude of the platform team"; f.model().render(); assert.deepEqual(form().slice(0, 2), ["hepos.columns.long", "hepos.lines.long"]);
  source.name = "Claude of the platform and the infrastructure team"; f.model().render(); assert.equal(form().length, 2); assert.match(f.shown(), /infrastructure team · Pro\n5 hours {2}62%/);
  source.name = name; f.model().render();
  f.press("pagedown"); assert.deepEqual(f.scroll(), { by: "page-down", n: 1 });
  f.press("down"); assert.deepEqual(f.scroll(), { by: "line-down", n: 2 });
  f.press("esc"); await f.until(/At a glance/); f.press("esc"); await done;

  const old = native(t), closed = old.open();
  await old.until(/Budget\n\[45\]\n45% of \$100/);
  old.press("up", "enter"); await old.until(/Budgets\nBudget {2}\[45\]\n45% of \$100/);
  assert.doesNotMatch(old.shown(), /What you have left/);
  old.press("esc"); old.press("esc"); await closed;
});

test("a question starts on yes, a quick Enter agrees to nothing, and a click only where it is aimed", async t => {
  const f = native(t), done = f.open();
  await f.until(/Brain +128/);
  await f.row("Workspace", "onSelect"); assert.match(f.shown(), /› Workspace/);
  await f.row("Workspace", "onActivate"); await f.until(/Now: Acme/);
  assert.match(f.shown(), /hepos {2}› {2}Switch CLI workspace · QA \| .*\nNow: Acme\nSearch ▏\n› Beta {2}bbbbbbbb|Beta\nbbbbbbbb/);
  f.paste("be\rta"); assert.match(f.shown(), /Search be ta▏/, "an Enter in a paste chooses nothing");
  for (let i = 0; i < 5; i++) f.press("\x7f");
  await f.row("Beta", "onActivate"); await f.until(/From Acme/);
  assert.match(f.shown(), /^Switch CLI workspace · QA\? \|/);
  assert.deepEqual(buttons(f), ["Cancel", "Switch ⏎"]);
  assert.equal(f.root().props.icon(), "help");
  // The rest of a double click lands on a button of the page that opened.
  await f.click("Switch", true); assert.match(f.shown(), /From Acme/);
  f.press("enter"); assert.match(f.shown(), /From Acme/);
  f.press("\x1b[D"); await f.until(/At a glance/);
  assert.doesNotMatch(f.log(), /workspaces use/);
  await f.row("Workspace", "onActivate"); await f.until(/Now: Acme/); f.press("enter"); await f.until(/From Acme/);
  f.press("up"); assert.match(buttons(f).join(), /^Cancel ⏎,Switch$/);
  await f.click("Switch"); await f.until(/Now in Beta/);
  assert.match(f.log(), new RegExp(`workspaces use ${beta}`));
  f.press("esc"); await done;
  assert.equal(f.prompt, "");
});

test("a click on a page that is gone does nothing", async t => {
  const f = native(t), done = f.open();
  await f.until(/Brain +128/);
  const before = all(f.tree(), "col").find(c => c.props.role === "hepos.body").key;
  f.press("right"); await f.until(/›.*Approvals/);
  assert.notEqual(all(f.tree(), "col").find(c => c.props.role === "hepos.body").key, before, "another page has other nodes");
  f.root().props.onAction("act:approvals"); await sleep(520); f.root().props.onAction("choose:gone"); f.root().props.onAction("act:approvals");
  assert.deepEqual(f.opened, []);
  f.press("esc"); f.press("esc"); await done;
});

test("the servers: searching, connecting, what went wrong and the way back", async t => {
  const f = native(t); f.put("list--", listing([server("linear", "connected", "none", { tools: 12 }), server("figma", "needs_connecting", "connect")]));
  const done = f.open();
  await f.until(/MCP +14 tools/);
  await f.row("MCP", "onActivate"); await f.until(/Linear/);
  assert.match(f.shown(), /^hepos {2}› {2}MCP servers \| Acme\nSearch ▏/);
  await f.row("Figma", "onSelect"); assert.match(f.shown(), /› Figma/);
  assert.deepEqual(buttons(f), ["Back", "Connect ⏎"]);
  f.put("list-l-.fail", failure(5, "unauthenticated", "signed_out")); f.press("l"); assert.match(f.shown(), /Search l▏/); await f.until(/hep is signed out/);
  assert.deepEqual(buttons(f), ["Back", "Sign in ⏎"]);
  f.press("esc"); await f.until(/At a glance/); f.press("esc"); await done;
});

test("a sign-in keeps its address off the page, and shows, copies and stops by key or by click", async t => {
  const log = [], f = native(t, { terminal: { suspend: async () => { log.push("shown"); } }, checks: `{"id":"cli.session","state":"failed","reason":"signed_out","source":"credential_store"}`, answer: overview({ workspace: undefined }) });
  f.bin("xclip", "#!/bin/sh\ncat > $d/copied\n"); process.env.DISPLAY = ":7"; t.after(() => { delete process.env.DISPLAY; });
  const done = f.open();
  await f.until(/Workspace.*[Ss]igned out|Workspace.*Sign in/); await f.row("Workspace", "onActivate"); await f.until(/Sign hep in to hepos\?/);
  f.yes(); await f.until(/Confirm the code ABCD-EFGH.*[^]*clipboard/);
  assert.doesNotMatch(f.shown(), /https?:/);
  assert.equal(all(f.tree(), "spinner").length, 1);
  assert.deepEqual(buttons(f), ["Cancel", "Show address", "Copy again"]);
  await f.click("Show address"); f.press("a"); assert.deepEqual(log, ["shown", "shown"]);
  await f.click("Copy again"); await f.until(/Copied again/);
  await f.click("Cancel"); await f.until(/Sign-in canceled/);
  f.press("esc"); await done;
});

test("every page of the panel is drawn from what is there, whatever its shape", async t => {
  const f = native(t), done = f.open();
  await f.until(/Brain +128/);
  const model = f.model(), show = page => { model.page = { done() {}, ...page }; model.render(); return f.shown(); };
  const cases = {
    "facts": [{ title: "Workspace", head: "Acme", tone: "ok", lines: ["Signed in", "", support, "cli.session: credential present", "hep skills --env qa"], options: [{ id: "act", label: "Switch" }, { id: "check", label: "Check again" }] }, /› {2}Workspace \|.*\nAcme\nSigned in\nFor support\ncli\.session.*\nhep skills --env qa\n\[Back\] {2}\[Switch ⏎\] {2}\[Check again\]/],
    "the name": [{ title: "Set up hepos models?", lines: ["hepos keeps it.", "You choose a hepos model."], options: [{ id: "yes", label: "Set up" }, { id: "no", label: "Cancel" }], index: 1 }, /^Set up hepos models\? \|/],
    "nothing to choose": [{ title: "Set up Brain", head: "This is not a Git repository.", tone: "warn", lines: ["Open omp inside one."] }, /This is not a Git repository\.\nOpen omp inside one\.\n\[Back\]$/],
    "work under way": [{ title: "Save a lesson", busy: true, head: "Drafting with one model turn…" }, /Drafting with one model turn…\n\[Cancel\]$/],
    "an address": [{ title: "Open this page", head: "No browser could be opened from here.", tone: "note", address: { url: "https://hep.dev/x", words: "Show the address and open it yourself.", copied: false, copy() {} } }, /opened from here\.\nShow the address and open it yourself\.\n\[Back\] {2}\[Show address\]$/],
    "similar lessons": [{ title: "Similar entries", tone: "note", index: 1, head: "Not saved yet · 2 to compare", lines: ["Open each entry."], options: [{ id: "0", label: "First", note: "Same" }, { id: "1", label: "Second", note: "/projects/x" }, { id: "own", label: "Read yours again" }] }, /First\nSame\n› Second\n\/projects\/x\n {2}Read yours again\n\[Back\] {2}\[Choose ⏎\]/],
    "how lessons compare": [{ title: "How does it compare with yours?", head: "Title", tone: "note", lines: ["/projects/x · revision 3", "", "Body"], options: ["Same lesson · Link to it, add no new entry", "Builds on it · Add mine and link them", "Unrelated · Add mine without a link"].map((label, id) => ({ id: `${id}`, label })) }, /› Same lesson · Link to it, add no new entry\n/],
    "a refused lesson": [{ title: "Save a lesson", head: "Brain did not answer.", tone: "warn", index: 2, options: ["Try again", "Edit the lesson", "Stop · Save nothing"].map(label => ({ id: label, label })) }, /\[Try again\] {2}\[Edit the lesson\] {2}\[Stop · Save nothing ⏎\]/],
    "a third answer": [{ title: "Sign in to MCP?", index: 1, lines: ["Opens your browser."], options: [{ id: "check", label: "Check again", note: "if you signed in in another omp session" }, { id: "yes", label: "Sign in" }, { id: "no", label: "Cancel" }] }, /^Sign in to MCP\? \|.*\nOpens your browser\.\nCheck again: if you signed in in another omp session\n\[Cancel\] {2}\[Check again\] {2}\[Sign in ⏎\]$/],
    "many models": [{ title: "Choose a hepos model", filter: "", options: [{ id: "", label: "Keep a", keep: true }, ...Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, label: `model ${i}` }))] }, /Search ▏\n› Keep a\n {2}model 0/],
    "no match": [{ title: "Choose a hepos model", filter: "zzz", options: [{ id: "a", label: "a" }] }, /Search zzz▏\nNo match\n\[Back\]$/],
    "servers on their way": [{ title: "MCP servers", filter: "", options: [], search: { from: "Acme", behind: true, seen() {}, typed() {}, moved() {} } }, /Reading the servers of Acme…\n\[Back\]$/],
    "more servers": [{ title: "MCP servers", filter: "", options: [{ id: "a", label: "A", says: ["Connected"], does: "Open" }], search: { from: "Acme", behind: false, tail: "Loading more…", seen() {}, typed() {}, moved() {} } }, /› A {2}Connected\nLoading more…\n\[Back\] {2}\[Open ⏎\]/],
  };
  for (const [name, [page, wanted]] of Object.entries(cases)) assert.match(show(page), wanted, name);
  assert.ok(f.isOpen() && !f.notices.length);
  model.page = undefined;
  model.render();
  // What a page that opened did, whole.
  model.hub.notice = { words: ["No browser opened here. The address is in your clipboard", "No browser"], failed: true };
  model.render();
  assert.match(f.shown(), /No browser opened here\. The address is in your clipboard/);
  model.hub.notice = undefined;
  model.hub.items[0] = { ...model.hub.items[0], spending: undefined, value: "Checking…" };
  model.render();
  assert.match(f.shown(), /Spend\nChecking…/);
  f.press("esc"); await done;
});

test("where Tern or omp cannot draw this, the rows of today are drawn", async t => {
  const tui = { nativeRendering: () => true, nativeFeature: () => true, nativeSupports: () => true, signal }, sheets = [];
  const modules = (more = {}) => async name => name.endsWith("jsx-runtime") ? { jsx } : name.endsWith("stylesheets") ? { installNativeStylesheet: (...sheet) => sheets.push(sheet) } : { ...tui, ...more };
  assert.equal(typeof await load(modules()), "function");
  assert.deepEqual(sheets.map(([name]) => name), ["hepos-panel"]);
  assert.equal(await load(modules({ nativeRendering: () => false })), undefined, "plain rows");
  assert.equal(await load(modules({ nativeFeature: name => name !== "styles" })), undefined);
  for (const missing of kinds) assert.equal(await load(modules({ nativeSupports: kind => kind !== missing })), undefined, missing);
  assert.equal(sheets.length, 1);
  await assert.rejects(load(async () => { throw new Error("an older omp"); }));
  for (const broken of [async () => undefined, async () => (model, rows) => nativeView({ jsx() { throw new Error("private"); }, signal }, model, rows)]) {
    const f = fixture(t, { extras: { inTern: async () => true, native: broken } }), done = f.open();
    await f.until(/› ◆ Approvals|› . Approvals/); f.press("esc"); await done;
    assert.deepEqual([f.drawn, f.notices], [[{ overlay: true }], []]);
  }
});

test("a page that cannot be drawn closes the panel with one sentence", async t => {
  const f = native(t), done = f.open();
  await f.until(/Brain +128/);
  f.model().page = { title: "x", get options() { throw new Error("private"); }, done() {} };
  f.model().render();
  assert.doesNotThrow(() => { f.shown(); f.press("down"); });
  await done;
  assert.deepEqual(f.notices, ["The hepos panel closed, because it could not be drawn. In a terminal: hep doctor --harness omp --env qa --omp-profile fallback"]);
});

test("omp's start loads none of this", () => {
  const extension = readFileSync(new URL("../omp/hep/hep.ts", import.meta.url), "utf8");
  assert.doesNotMatch(extension, /^import .*(?:native-view|pi-tui)/m);
  assert.match(extension, /native: \(\) => import\("\.\/scripts\/native-view\.ts"\)/);
});
