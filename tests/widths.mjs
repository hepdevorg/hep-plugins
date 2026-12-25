// Every page of the panel at every width, with long names, values that are missing and old readings: nothing may throw,
// because in omp and Pi that can end the whole harness.
import assert from "node:assert/strict";
import test from "node:test";
import { describe, readOverview } from "../src/scripts/hub.ts";
import { inks } from "../src/scripts/ink.ts";
import { readUsage } from "../src/scripts/limits.ts";
import { layout } from "../src/scripts/panel-layout.ts";
import { switchDetail, switchEffect, switchQuestion } from "../src/scripts/panel-state.ts";
import { summary } from "../src/scripts/spend-view.ts";

const hour = 3_600_000, now = Date.parse("2026-12-25T18:00:00Z"), iso = hours => new Date(now + hours * hour).toISOString();
const cells = s => Array.from(s.replace(/\p{Mark}/gu, "").replace(/[界名]|\p{Emoji_Presentation}/gu, "xx")).length;
const signs = [{ LANG: "C.UTF-8", TERM: "x" }, { LANG: "C", TERM: "x" }].map(env => inks({ fg: (_, s) => s, bold: s => s }, env, "linux"));
const long = "The subscription of the whole department for research", word = "x".repeat(130), wide = "名界".repeat(30);
const targets = [{ harness: "omp", profile: "a-profile-with-quite-a-long-name-of-its-own" }, { harness: "pi" }, { harness: "claude-code" }, { harness: "opencode" }].map(t => ({ ...t, environment: "qa", provider: "hep-qa-infra", server: "hepm-qa" }));

// One limit for each kind and reading there is, and one source for each state.
const window = more => ({ kind: "window", models: "all", window_seconds: 604800, reading: "read", left_percent: 62, reached: false, resets_at: iso(70), read_at: iso(-1), ...more });
const source = (name, limits, more) => ({ provider: "anthropic", name, plan: "Max", status: "active", read_at: iso(-1), limits, ...more });
const kinds = ["window", "key_limit", "account", "quota", "budget", "credits", "future"], readings = ["read", "never", "reset_passed", "not_reported", "available", "never_funded", "future"];
const every = kinds.flatMap(kind => readings.map(reading => window({ kind, reading, period: "month", name: long, unknown_charges: 2 })));
const limits = {
  none: undefined, empty: [], plain: [source("Claude", [window()]), source("ChatGPT", [window({ left_percent: 4 })], { provider: "openai" })],
  old: [source("Claude", [window({ read_at: iso(-80) })], { read_at: iso(-80) })], oldLong: [source("A provider of this company's own abcdefg", [window({ read_at: iso(-80) })], { read_at: iso(-80) })],
  used: [source(long, [window({ models: "opus", left_percent: 0, reached: true }), window({ models: "future", left_percent: undefined })])],
  bare: [{ provider: "x", name: word, status: "future", limits: [{ kind: "window" }] }, { provider: "y", name: wide, limits: [] }, null, { provider: "z" }],
  all: [source(long, every, { status: "failing" }), source("ChatGPT", every, { status: "reauthorization_required" }), { provider: "hepos", name: "hepos", status: "active", limits: every.map(l => ({ ...l, action: "fallback", reached: true })) }],
};
const amounts = (n, unknown = 0) => ({ requests: 9, input_tokens: { count: n, unknown }, output_tokens: { count: n, unknown }, charged: { micros: n, unknown }, own_connection_cost: { micros: n, unknown }, own_connection_estimate: { micros: n * 3, unknown }, workspace_key_cost: { micros: n, unknown }, workspace_key_estimate: { micros: n, unknown } });
const budget = more => ({ name: long, kind: "own", period: "month", used_percent: 45, limit_usd: "100", unpriced_requests: 2, resets_at: iso(150), ...more });
const spendings = {
  silent: { state: "unavailable" }, nothing: { state: "ok" }, month: { state: "ok", month_usd: "45.6" }, unpriced: { state: "ok", unpriced_requests: 3, today_unpriced_requests: 1 },
  small: { state: "ok", today_usd: "1.23", month_usd: "45.6", budgets: [budget()], usage: { today: amounts(1), month: amounts(0, 4), models: [{ ...amounts(3), model: "a", paid_by: "hepos" }] } },
  large: { state: "ok", today_usd: "123456789.12", month_usd: "9876543210.99", unpriced_requests: 9, budgets: [budget({ used_percent: 250 }), budget({ kind: "shared", used_percent: 100 }), budget({ used_percent: undefined, limit_usd: undefined, resets_at: "no date" })],
    usage: { since: iso(-90), today: amounts(9e15, 3), month: amounts(9e15, 3), models: [{ ...amounts(9e15, 1), model: word, paid_by: "own_connection" }, { ...amounts(1), model: wide, paid_by: "workspace_key" }, { model: "b" }], others: { ...amounts(9e14, 1), count: 12 } } },
};
const rich = { workspace: { id: "99999999-1111-2222-3333-aaaaaaaaaaaa", name: wide }, approvals: { state: "ok", waiting: 123456, more: true, items: [{ id: "a", title: word }] }, brain: { state: "ok", entries: 123456789, needs_attention: 99999, changed_7d: 99999, changed_7d_more: true, project: { slug: word, exists: true } },
  todo: { state: "ok", decisions: 99999, more: true, items: [{ id: "d", title: long }] }, registry: { state: "ok", skills: 99999, subagents: 99999, more: true }, mcp: { state: "ok", needs_you: 99999, more: true } };
const days = Array.from({ length: 230 }, (_, i) => ({ day: new Date(now - i * 24 * hour).toISOString().slice(0, 10), requests: i * 7 }));
const usage = limits => readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "qa", as_of: iso(0), limits, activity: { from: "2025-12-26", to: "2026-12-25", recorded_from: "2026-05-09", days } }), "qa", now);
// What the panel knows: only the spending, or everything there is, all of it long.
const state = (target, spending, left, some) => ({
  target, now, can: { mcp: true, gatewayRefresh: true }, since: now - 60_000,
  overview: readOverview(JSON.stringify({ schema: "hep.overview/v1", env: "qa", spending: spending && { ...spending, limits: left }, ...(some && rich) }), "qa", now),
  ...(some ? {
    notice: { words: [word, long], failed: true }, usage: usage(left), report: { status: "ok", checks: new Map() }, session: { input: 9e9, output: 9e9, cached: 9e9, cost: 99999.5, models: [{ id: word, ours: true }] },
    live: { mcp: { state: "connected", tools: 99999 }, gateway: { id: word, model: word, provider: long, ours: true, count: 99999, state: "ready", slugs: [] } },
  } : { live: { mcp: { state: "unknown" }, gateway: { ours: false, count: 0, state: "missing" } } }),
});

const step = () => {}, address = shown => ({ url: `https://id.qa.hep.dev/device?${word}`, words: "The address is in your clipboard: paste it in a browser.", copied: true, copy: step, shown });
const servers = [{ id: "a", label: long, tone: "ok", says: ["Connected · 99999 tools", "Connected"], about: `${long} ${word}`, does: "Open" }, { id: "b", label: wide, tone: "warn", says: [word], does: "Connect" }, { id: "c", label: "x", tone: "off", says: ["Not allowed here"], about: long, does: "Open" }];
const list = [{ id: "n", label: word, note: long }, { id: "m", label: "m", keep: true }, ...Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, label: `Model ${i}`, note: long }))];
const workspaces = [{ id: "99999999-1111-2222-3333-aaaaaaaaaaaa", name: wide, current: true }, { id: "99999999-1111-2222-3333-bbbbbbbbbbbb", name: word, current: false }];
const pages = [
  { title: word }, { title: "Workspace", head: long, tone: "ok", lines: [] }, { title: "Gateway", head: word, tone: "bad", lines: [long, "", word, `hep install --harness omp --env qa --omp-profile ${word}`, "", "For support:", `gateway.session: ${word}`], options: [{ id: "act", label: long }] },
  { title: "Set up hepos models?", lines: ["hep writes:", word, ""], index: 1, options: [{ id: "yes", label: "Set up" }, { id: "no", label: "Cancel" }] },
  { title: "Switch CLI workspace · QA?", lines: switchDetail("qa", workspaces[0], workspaces[1], "claude-code"), options: [{ id: "yes", label: "Switch" }, { id: "no", label: "Cancel" }], short: { lead: (room, cells) => switchQuestion("qa", workspaces, workspaces[1], room, cells), effect: switchEffect("omp") } },
  { title: "Choose a hepos model", filter: "", lines: [long], options: list }, { title: "Choose a hepos model", filter: word, options: list }, { title: "Choose", filter: "", options: [] },
  { title: "Workspace", busy: true, head: "Working…" }, ...[undefined, "below", "alone", "nowhere"].map(shown => ({ title: "Sign in to MCP", busy: true, head: long, lines: [long], address: address(shown) })),
  ...[{}, { behind: true }, { tail: "More did not load. ↓ tries again" }, { told: { words: `${long} ${word}`, tone: "warn", does: "Change workspace" } }, { told: { words: "x", tone: "note" } }].flatMap(more => [["", servers], [word, servers], ["", []]].map(([filter, options]) =>
    ({ title: "MCP servers", filter, options, index: 1, search: { from: wide, behind: false, enter: step, typed: step, moved: step, seen: step, ...more } }))),
];

test("no page throws at any width, and none is wider than the screen", () => {
  // Each reading of the limits with each kind of spending, the harnesses in turn. Then no answer yet, and an old hep.
  const states = [...Object.values(spendings).flatMap(spending => Object.values(limits).flatMap(left => [false, true].map(some => [spending, left, some]))).map(([spending, left, some], i) => state(targets[(i + Math.floor(i / 4)) % 4], spending, left, some)),
    ...targets.flatMap(target => [undefined, null].map(overview => ({ ...state(target), overview, notice: long })))];
  let drawn = 0;
  const check = (made, page, width, at) => {
    const hub = describe(made), height = [3, 7, 12, 26, 60][drawn % 5], model = { hub, focus: hub.items[drawn % hub.items.length].id, page: page && { ...page, done: step } }, draw = layout(cells, signs[drawn++ % 2]);
    let rows;
    try { rows = [...draw.pane(model, width, height), ...(page ? draw.step(model, model.page, width, height, drawn % 9).rows : draw.hub(model, width, height))]; }
    catch (error) { assert.fail(`${at} at ${width}x${height}: ${error.stack}`); }
    for (const { line, choices } of rows) {
      const shown = choices ? choices.map(({ label }) => `  ${label}`).join("  ") : line.map(([s]) => s).join("");
      assert.ok(cells(shown) <= width, `${at} at ${width}x${height}: ${shown}`);
    }
  };
  // SWEEP=all takes every state at every width, which takes about a minute.
  const all = process.env.SWEEP === "all";
  for (let width = 20; width <= 120; width++) {
    for (const [i, page] of pages.entries()) if (all || width <= 48 || (width + i) % 5 === 0) check(states[(width + i) % states.length], page, width, page.title.slice(0, 20));
    for (const [i, made] of states.entries()) {
      if (!all && (width + i) % (width > 48 ? 24 : 5)) continue;
      const { items } = describe(made), { spending, tone } = items[0], item = items[(width + i) % items.length];
      check(made, undefined, width, `main page, ${i}`);
      check(made, { title: item.label, head: item.value, tone: item.tone, lines: [item.detail, "", ...item.facts ?? []] }, width, `${item.label}, ${i}`);
      if (spending) check(made, { title: "Spend", tone, spending, options: i % 2 ? [{ id: "open", label: "Open in the browser" }] : [] }, width, `Spend, ${i}`);
    }
  }
});

test("the last thing that is left stays on a screen too narrow for it, and is cut like every other line", () => {
  const made = state(targets[0], spendings.month, limits.old), { spending, tone } = describe(made).items[0], text = "Claude 62%, read 3 days ago";
  const left = room => summary(spending, tone, undefined, room, cells, signs[0]).at(-1).map(([s]) => s).join("");
  assert.equal(left(80), "Left    Claude 62% of the week, read 3 days ago");
  for (let room = 12; room < 8 + text.length; room++) assert.equal(left(room), `Left    ${text}`);
  assert.match(layout(cells, signs[0]).hub({ hub: describe(made), focus: "spend" }, 32, 24).map(({ line }) => line.map(([s]) => s).join("")).join("\n"), /Left +Claude [^\n]*…[^\n]*ago/);
});
