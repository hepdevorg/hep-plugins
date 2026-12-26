// What a person has left, as hep passes it on from hepos: unknown is never zero or used up, an email goes nowhere, and
// the lines fit.
import assert from "node:assert/strict";
import test from "node:test";
import { inks } from "../src/scripts/ink.ts";
import { exhausted, least, limitLines, moment, moves, readSources, readUsage, yearLines, yearWidth } from "../src/scripts/limits.ts";

process.env.TZ = "America/Sao_Paulo";
const now = Date.parse("2026-12-24T18:00:00Z"), at = hours => new Date(now + hours * 3600e3).toISOString();
const limit = more => ({ id: "x", name: null, reached: false, window_seconds: null, models: null, period: null, action: null, left_percent: null, rounded: false, left_micros: null, limit_micros: null, unknown_charges: 0, resets_at: null, reading: "read", read_at: at(-.1), ...more });
const hours5 = more => limit({ kind: "window", window_seconds: 18000, models: "all", resets_at: at(3), ...more }), week = more => limit({ kind: "window", window_seconds: 604800, models: "all", resets_at: at(70), ...more });
const names = { anthropic: "Claude", openai: "ChatGPT", openrouter: "OpenRouter", huggingface: "Hugging Face", hepos: "hepos" };
const source = (provider, limits, more) => ({ provider, name: names[provider], status: "active", read_at: at(-.1), ...(provider !== "hepos" && { plan: "Max 20x" }), limits, ...more });
const read = (...sources) => readSources(sources), said = (sources, when = now) => least(sources, when).map(({ text, low }) => `${low ? "! " : ""}${text[0].join("")}`);
const cells = s => [...s].length, utf = inks({ fg: (_, s) => s, bold: s => s }, { LANG: "C.UTF-8", TERM: "x" }, "linux"), ascii = inks({ fg: (_, s) => s, bold: s => s }, { LANG: "C", TERM: "x" }, "linux");
const draw = (sources, room = 76, ink = utf) => limitLines(sources, now, room, cells, ink).map(line => line.map(([s]) => s).join("").trimEnd());

test("the first screen gets the least that is left on each subscription, the scarcest first", () => {
  const claude = source("anthropic", [hours5({ left_percent: 62 }), week({ left_percent: 71 })]), chat = source("openai", [hours5({ left_percent: 97 }), week({ left_percent: 88 })]);
  assert.deepEqual(said(read(claude, chat)), ["Claude 62% of 5 h", "ChatGPT 88% of the week"]);
  assert.deepEqual(said(read(claude, source("openai", [hours5({ left_percent: 9 })]))), ["! ChatGPT 9%, back at 18:00", "Claude 62% of 5 h"]);
  assert.deepEqual(said(read(source("openai", [hours5({ left_percent: 10 })]))), ["ChatGPT 10% of 5 h"]);
  assert.deepEqual(said(read(source("openai", [hours5({ left_percent: 3 }), week({ left_percent: 0, reached: true })]))), ["! ChatGPT used up, back Sun 13:00"]);
  assert.deepEqual(said(read(source("openai", [week({ left_percent: 0, reached: true, resets_at: null })]))), ["! ChatGPT used up"]);
  assert.deepEqual(said(read(source("openrouter", [limit({ kind: "key_limit", left_percent: 40 })]), source("custom-1", [limit({ kind: "key_limit", left_percent: 50 })], { name: "Our proxy" }))), ["OpenRouter 40% of the key's limit", "Our proxy 50% of the key's limit"]);
  assert.deepEqual(said(read(source("hepos", [limit({ kind: "quota", period: "week", left_percent: 1 })]))), [], "hepos has its own line");
});

test("a limit for some models never speaks for the whole subscription", () => {
  const out = { left_percent: 0, reached: true }, both = limits => least(read(source("anthropic", limits)), now).map(({ text }) => text.map(part => part.join("")))[0];
  assert.deepEqual(both([hours5({ left_percent: 62 }), week({ ...out, models: "opus" }), week({ left_percent: 9, models: "sonnet" })]), ["Claude used up for Opus, back Sun 13:00", "Claude Opus used up, back Sun 13:00", "Claude Opus used up"]);
  assert.deepEqual(both([hours5({ left_percent: 62 }), week({ left_percent: 9, models: "sonnet" })]), ["Claude 9% for Sonnet, back Sun 13:00", "Claude Sonnet 9%, back Sun 13:00", "Claude Sonnet 9%"]);
  assert.deepEqual(both([hours5({ left_percent: 62 }), week({ left_percent: 41, models: "opus" })]), ["Claude 41% of the week for Opus", "Claude Opus 41%"]);
  assert.deepEqual(both([week({ ...out, models: "other" })]), ["Claude used up for other models, back Sun 13:00", "Claude other models used up, back Sun 13:00", "Claude other models used up"]);
  assert.deepEqual(both([week({ ...out, models: "future" })]), ["Claude used up for some models, back Sun 13:00", "Claude some models used up, back Sun 13:00", "Claude some models used up"]);
  // For every model until this afternoon, and for Opus until Sunday.
  const used = [hours5(out), week({ ...out, models: "opus" })];
  assert.deepEqual(both(used), ["Claude used up, back at 18:00", "Claude used up"]);
  // The headline is about the model of this session alone.
  const news = (limits, model) => exhausted(read(source("anthropic", limits)), model, now);
  assert.equal(news(used, "claude-opus-5.5"), "Claude Opus is used up until Sun 13:00"); assert.equal(news(used, "claude-sonnet-5.5"), "Claude is used up until 18:00");
  assert.equal(news([hours5({ left_percent: 62 }), week({ ...out, models: "opus" })], "claude-sonnet-5.5"), undefined);
  assert.equal(news([week({ ...out, models: "future" })], "claude-future-1"), undefined);
});

test("what nobody knows is no figure, no zero and not used up", () => {
  for (const [what, provider, limits, more, words] of [
    ["never read", "anthropic", [hours5({ reading: "never", read_at: null, resets_at: null })], {}, /No answer yet: it shows after your next request with it$/],
    ["reset since", "anthropic", [hours5({ left_percent: 3, reached: true, resets_at: at(-1) })], {}, /Reset, not read since$/],
    ["reset, as hepos says", "anthropic", [hours5({ reading: "reset_passed", resets_at: at(-1) })], {}, /Reset, not read since$/],
    ["not reported", "huggingface", [limit({ kind: "account", reading: "not_reported" })], {}, /Hugging Face does not say$/],
    ["read, without a figure", "openai", [hours5({})], {}, /ChatGPT did not say$/],
    ["signed out", "openai", [hours5({ left_percent: 0, reached: true })], { status: "reauthorization_required" }, /Signed out, so not known$/],
    ["a reading of a newer Gateway", "openai", [hours5({ reading: "future", left_percent: 0, reached: true })], {}, /Not known$/],
    ["a kind of a newer Gateway", "openai", [limit({ kind: "future", left_percent: 0, reached: true })], {}, /^ {2}Another limit +Not known$/],
    ["never read, a key", "openrouter", [limit({ kind: "key_limit", reading: "never" })], {}, /shows after hepos next checks the key$/],
    ["signed out, as hep passes it on", "anthropic", [hours5({ reading: "reset_passed" })], { status: "reauthorization_required" }, /Signed out, so not known$/],
    ["signed out, without limits", "openrouter", [], { status: "reauthorization_required" }, /Signed out, so not known$/],
  ]) {
    const sources = read(source(provider, limits, more));
    assert.deepEqual(said(sources), [], what);
    const lines = draw(sources).slice(1);
    assert.equal(lines.length, 1, what); assert.match(lines[0], words, what); assert.doesNotMatch(lines[0], /\d%|Used up|▰|▱/, what);
    assert.equal(exhausted(sources, provider === "openai" ? "gpt-5.6" : "claude-opus-5.5", now), undefined, what);
  }
  assert.deepEqual(readSources(undefined), undefined); assert.deepEqual(readSources({}), undefined);
  assert.equal(read(null, "x", source("anthropic", [])).length, 1);
  assert.deepEqual(draw(read(source("openrouter", [], { plan: undefined }))), ["OpenRouter", "  No limit"]);
});

test("only the subscription that pays this model, and only for this model, is used up for the session", () => {
  const used = (limits, provider = "anthropic") => read(source(provider, limits)), out = { left_percent: 0, reached: true };
  assert.equal(exhausted(used([hours5(out)]), "claude-opus-5.5", now), "Claude is used up until 18:00");
  assert.equal(exhausted(used([week({ ...out, models: "opus" })]), "anthropic/claude-opus-5.5", now), "Claude Opus is used up until Sun 13:00");
  assert.equal(exhausted(used([week({ ...out, models: "opus" })]), "claude-sonnet-5.5", now), undefined);
  assert.equal(exhausted(used([week({ ...out, models: "other" })]), "claude-opus-5.5", now), undefined);
  assert.equal(exhausted(used([hours5(out)]), "gpt-5.6", now), undefined);
  assert.equal(exhausted(used([hours5(out)], "openai"), "openai/gpt-5.6-codex", now), "ChatGPT is used up until 18:00");
  assert.equal(exhausted(used([hours5(out)]), "kimi-k3", now), undefined);
  assert.equal(exhausted(used([hours5({ left_percent: 0 })]), "claude-opus-5.5", now), undefined, "0 alone is not used up");
});

test("the page names every limit in the console's words, and every reset in the person's own time", () => {
  const sources = read(source("anthropic", [hours5({ left_percent: 62 }), week({ left_percent: 9, models: "opus" }), week({ left_percent: 0, reached: true, models: "sonnet" })], { status: "failing", read_at: at(-1) }),
    source("hepos", [limit({ kind: "quota", period: "week", name: "Mine", left_percent: 45, unknown_charges: 2, resets_at: at(90) }), limit({ kind: "budget", period: "month", left_percent: 0, rounded: true, resets_at: "2027-01-01T00:00:00Z" }), limit({ kind: "credits", reading: "available" })], { plan: undefined }));
  assert.deepEqual(draw(sources), [
    "Claude  Max 20x plan · read 1 h ago, its last answers had no limits",
    "  5 hours                   ▰▰▰▰▰▰▱▱▱▱  62% left          resets 18:00",
    "  7 days, Opus              ▰▱▱▱▱▱▱▱▱▱  9% left           resets Sun 13:00",
    "  7 days, Sonnet            ▱▱▱▱▱▱▱▱▱▱  Used up           resets Sun 13:00",
    "hepos",
    "  Your weekly quota         ▰▰▰▰▰▱▱▱▱▱  At most 45% left  resets Mon 09:00",
    "  Workspace monthly budget  ▱▱▱▱▱▱▱▱▱▱  Under 5% left     resets Dec 31",
    "  hepos credits             Available"]);
  assert.deepEqual(draw(sources, 44).slice(5), ["  Weekly quota    ▰▰▱▱  Max 45%   Mon 09:00", "  Monthly budget  ▱▱▱▱  Under 5%  Dec 31", "  Credits         Available"]);
  assert.match(draw(sources, 76, ascii)[1], /^ {2}5 hours +######---- {2}62% left/);
  for (const [more, words] of [[{ reading: "never_funded" }, "None added"], [{ left_percent: 0, reached: true }, "None left"], [{ left_percent: 0 }, "0% left"], [{}, "Some charges are not known"]]) assert.match(draw(read(source("hepos", [limit({ kind: "credits", ...more })])))[1], new RegExp(`${words}$`));
  const two = draw(read(source("hepos", [limit({ kind: "quota", period: "day", name: "A", left_percent: 5 }), limit({ kind: "quota", period: "day", name: "B", left_percent: 6 })])));
  assert.match(two[1], /Your daily quota: A/); assert.match(two[2], /Your daily quota: B/);
  for (let room = 20; room <= 92; room++) for (const ink of [utf, ascii]) for (const line of draw(sources, room, ink)) if (room >= 40) assert.ok(cells(line) <= room, `${room}: ${line}`);
});

// The examples of hep's own contract for these two commands, as they stand there.
const contract = [
  { provider: "anthropic", name: "Claude", plan: "Max", status: "active", read_at: "2026-12-24T11:56:00Z", limits: [
    { kind: "window", models: "all", window_seconds: 18000, reading: "read", left_percent: 62, rounded: false, reached: false, unknown_charges: 0, resets_at: "2026-12-24T13:12:00Z", read_at: "2026-12-24T11:56:00Z" },
    { kind: "window", models: "opus", window_seconds: 604800, reading: "never", rounded: false, reached: false, unknown_charges: 0 }] },
  { provider: "openrouter", name: "OpenRouter", status: "active", read_at: "2026-12-24T09:00:00Z", limits: [
    { kind: "key_limit", reading: "read", left_percent: 74, rounded: false, reached: false, left_micros: 18520000, limit_micros: 25000000, unknown_charges: 0, read_at: "2026-12-24T09:00:00Z" }] },
  { provider: "hepos", name: "hepos", status: "active", limits: [
    { kind: "quota", name: "Team default", period: "month", action: "hard", reading: "read", left_percent: 68, rounded: false, reached: false, left_micros: 6800000, limit_micros: 10000000, unknown_charges: 2, resets_at: "2027-01-01T00:00:00Z" },
    { kind: "budget", period: "day", reading: "read", left_percent: 45, rounded: true, reached: false, unknown_charges: 0, resets_at: "2026-12-25T00:00:00Z" },
    { kind: "credits", reading: "available", rounded: false, reached: false, unknown_charges: 0 }] }];
const answered = Date.parse("2026-12-24T12:00:00Z");
const report = more => JSON.stringify({ schema: "hep.usage/v1", env: "qa", checked_at: "2026-12-24T12:00:01Z", workspace: { id: "0", name: "Acme" }, state: "ok", as_of: "2026-12-24T12:00:00Z", limits: contract,
  activity: { from: "2025-12-25", to: "2026-12-24", recorded_from: "2026-10-01", days: [{ day: "2026-12-22", requests: 1200, charged: { micros: 120000, unknown: 0 }, byok: { micros: 4100000, unknown: 3 } }] }, url: "https://gateway.hep.dev", ...more });

test("the examples of hep's contract read as it says, by the clock of the Gateway", () => {
  // This computer is two hours fast. The window that resets at 13:12 has not reset.
  const usage = readUsage(report(), "qa", answered + 2 * 3600e3);
  assert.equal(usage.ahead, -2 * 3600e3);
  assert.deepEqual(limitLines(usage.limits, answered + 2 * 3600e3 + usage.ahead, 76, cells, utf).map(line => line.map(([s]) => s).join("").trimEnd()), [
    "Claude  Max plan",
    "  5 hours                 ▰▰▰▰▰▰▱▱▱▱  62% left          resets 10:12",
    "  7 days, Opus            No answer yet: shows after your next request",
    "OpenRouter  read 3 h ago",
    "  Key credit limit        ▰▰▰▰▰▰▰▱▱▱  74% left",
    "hepos",
    "  Your monthly quota      ▰▰▰▰▰▰▰▱▱▱  At most 68% left  resets Dec 31",
    "  Workspace daily budget  ▰▰▰▰▰▱▱▱▱▱  45% left          resets 21:00",
    "  hepos credits           Available"]);
  assert.deepEqual(said(usage.limits, answered), ["Claude 62% of 5 h", "OpenRouter 74% of the key's limit"]);
  assert.deepEqual([usage.year.since, [...usage.year.days]], ["2026-10-01", [["2026-12-22", 1200]]]);
  const silent = readUsage(report({ state: "unavailable", as_of: undefined, limits: undefined, activity: undefined }), "qa", answered);
  assert.deepEqual([silent.limits, silent.year, silent.ahead], [undefined, undefined, 0], "nothing known");
});

test("a used-up quota that moves requests to another model does not say that it stops them", () => {
  const quota = (action, more) => limit({ kind: "quota", period: "month", left_percent: 0, reached: true, action, resets_at: "2027-01-01T00:00:00Z", ...more }), hepos = (...limits) => read(source("hepos", limits));
  assert.deepEqual(draw(hepos(quota("fallback"))), ["hepos", "  Your monthly quota  ▱▱▱▱▱▱▱▱▱▱  Used up  resets Dec 31", "                      Another model answers if one fits"]);
  assert.deepEqual(draw(hepos(quota("hard"))).length, 2);
  const roles = action => limitLines(hepos(quota(action)), now, 76, cells, utf).flat().map(([, role]) => role);
  assert.ok(roles("hard").includes("bad") && !roles("fallback").includes("bad"));
  assert.deepEqual([[quota("fallback")], [quota("hard")], [quota("fallback"), quota("hard")], [quota("fallback", { reached: false, left_percent: 4 })], []].map(limits => moves(hepos(...limits))), [true, false, false, false, false]);
  assert.equal(moves(undefined), false);
  assert.match(draw(hepos(quota("fallback", { left_percent: 4, reached: false })))[1], /4% left/); assert.equal(draw(hepos(quota("fallback", { left_percent: 4, reached: false }))).length, 2);
  for (let room = 40; room <= 92; room++) for (const line of draw(hepos(quota("fallback")), room)) assert.ok(cells(line) <= room, `${room}: ${line}`);
});

test("a window without a reset says so, and a figure older than the others says when it was read", () => {
  assert.deepEqual(draw(read(source("anthropic", [hours5({ left_percent: 62 }), week({ left_percent: 40, resets_at: null, read_at: at(-6) })]))), [
    "Claude  Max 20x plan", "  5 hours  ▰▰▰▰▰▰▱▱▱▱  62% left  resets 18:00", "  7 days   ▰▰▰▰▱▱▱▱▱▱  40% left  reset not known", "           Read 6 h ago"]);
  assert.doesNotMatch(draw(read(source("openrouter", [limit({ kind: "key_limit", left_percent: 40 })])))[1], /reset/, "a key does not reset");
});

test("the page says how old the figures of a subscription are, from an hour on", () => {
  const head = (hours, more, ...limits) => draw(read(source("anthropic", limits.length ? limits : [hours5({ left_percent: 62, read_at: at(hours) })], { read_at: at(hours), ...more })))[0];
  assert.deepEqual([head(-.9), head(-1), head(-3), head(-72), head(-3, { plan: undefined })], ["Claude  Max 20x plan", "Claude  Max 20x plan · read 1 h ago", "Claude  Max 20x plan · read 3 h ago", "Claude  Max 20x plan · read 3 days ago", "Claude  read 3 h ago"]);
  assert.equal(head(-3, {}, hours5({ left_percent: 62, resets_at: at(-1) })), "Claude  Max 20x plan", "no figure, so no age");
  assert.equal(head(-3, { status: "reauthorization_required" }), "Claude  Max 20x plan · signed out");
  const [, about] = limitLines(read(source("anthropic", [hours5({ left_percent: 62 })], { read_at: at(-3) })), now, 76, cells, utf)[0];
  assert.equal(about[1], "quiet");
});

test("a long name is cut before the age of its figures", () => {
  const old = more => read(source("custom-1", [week({ left_percent: 62, read_at: at(-72) })], { name: "A provider of this company's own abcdefg", read_at: at(-72), ...more }));
  assert.equal(draw(old(), 76)[0], "A provider of this company's own abcdefg  Max 20x plan · read 3 days ago");
  assert.equal(draw(old(), 60)[0], "A provider of this company's own abcdefg  read 3 days ago");
  assert.equal(draw(old(), 42)[0], "A provider of t…n abcdefg  read 3 days ago");
  assert.equal(draw(old(), 26)[0], "A prov…fg  read 3 days ago");
  assert.equal(draw(old({ status: "failing" }), 42)[0], "A provider of t…n abcdefg  read 3 days ago");
});

test("the first screen shows a figure older than a day only when there is no other, with its age", () => {
  const old = (provider, left_percent, hours, more) => source(provider, [week({ left_percent, read_at: at(hours), ...more })], { read_at: at(hours) }), chat = source("openai", [week({ left_percent: 88 })]);
  assert.deepEqual(said(read(old("anthropic", 5, -25), chat)), ["ChatGPT 88% of the week"]);
  assert.deepEqual(said(read(old("anthropic", 62, -24), chat)), ["Claude 62% of the week", "ChatGPT 88% of the week"], "a day is not old yet");
  assert.deepEqual(said(read(source("anthropic", [week({ left_percent: 5, read_at: at(-72) }), hours5({ left_percent: 62 })]))), ["Claude 62% of 5 h"], "the newer figure of the same subscription");
  assert.deepEqual(least(read(old("anthropic", 62, -72)), now), [{ text: [["Claude", " 62% of the week, read 3 days ago"], ["Claude", " 62%, read 3 days ago"], ["Claude", " 62%, 3 d ago"]], low: false }]);
  assert.deepEqual(said(read(old("anthropic", 62, -72), old("openai", 40, -30))), ["ChatGPT 40% of the week, read 1 day ago"], "one is enough");
  // Until its reset, used up stays used up. Without one, nobody knows.
  const used = { reached: true }, out = old("anthropic", 0, -72, used), open = old("anthropic", 0, -72, { ...used, resets_at: null });
  assert.deepEqual(said(read(out, chat)), ["! Claude used up, back Sun 13:00", "ChatGPT 88% of the week"]);
  assert.equal(exhausted(read(out), "claude-opus-5.5", now), "Claude is used up until Sun 13:00");
  assert.deepEqual(said(read(open, chat)), ["ChatGPT 88% of the week"]); assert.equal(exhausted(read(open), "claude-opus-5.5", now), undefined);
});

test("no email leaves the reader, wherever it stands", () => {
  const sources = read(source("anthropic", [hours5({ left_percent: 5 })], { plan: "team of private@example.com", account: { email: "private@example.com" } }), source("custom-1", [hours5({ left_percent: 5 })], { name: "private@example.com" }));
  assert.doesNotMatch(JSON.stringify(sources), /private|@/);
  assert.equal(sources[0].plan, undefined);
});

test("a reset is told in the person's own time, as short as it can be", () => {
  assert.deepEqual([moment(Date.parse(at(3)), now), moment(Date.parse(at(12)), now), moment(Date.parse(at(24 * 9)), now), moment(Date.parse("2027-01-01T00:00:00Z"), now)], ["18:00", "Fri 03:00", "Jan 2", "Dec 31"]);
});

test("the last year is a quiet block: a day without a record has no mark, and one without requests is no unknown", () => {
  const days = [{ day: "2026-12-14", requests: 1 }, { day: "2026-12-15", requests: 20 }, { day: "2026-12-16", requests: 90 }, { day: "2026-12-17", requests: 400 }, { day: "2026-12-18", requests: 2 }];
  const activity = { from: "2025-12-25", to: "2026-12-24", recorded_from: "2026-12-10", days };
  const usage = readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "qa", limits: [], activity }), "qa", now);
  const lines = yearLines(usage.year, yearWidth, utf), text = lines.map(line => line.map(([s]) => s).join(""));
  assert.equal(text[0], "Your last year  513 requests on 5 days · since Dec 10");
  assert.equal(text[1].trim(), "", "no month without a record");
  assert.deepEqual(text.slice(2, 9).map(row => row.slice(-3).trim()), ["⠒·", "⠶·", "⠿·", "·⣿·", "·⠒", "··", "··"]);
  assert.ok(text.slice(2, 9).every(row => /^.{4} {40}/.test(row.padEnd(60))), "nothing before the record began");
  assert.deepEqual([...new Set(lines.slice(1).flat().map(([, role]) => role))].sort(), ["faint", "quiet"], "no color of a status");
  assert.ok(text.every(line => cells(line) <= yearWidth));
  assert.deepEqual(yearLines(usage.year, yearWidth - 1, utf), []);
  assert.deepEqual(yearLines({ ...usage.year, days: new Map() }, 80, utf), []);
  assert.match(yearLines(usage.year, 80, ascii).flat().map(([s]) => s).join(""), /less -\+\*# more/);
  assert.equal(readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "prod", limits: [], activity }), "qa", now), undefined);
  assert.equal(readUsage("no JSON", "qa", now), undefined);
  assert.equal(readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "qa" }), "qa", now).year, undefined);
});
