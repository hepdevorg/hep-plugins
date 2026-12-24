// What a person has left, as hep passes it on from hepos: unknown is never zero or used up, an email goes nowhere, and
// the lines fit.
import assert from "node:assert/strict";
import test from "node:test";
import { inks } from "../src/scripts/ink.ts";
import { exhausted, least, limitLines, moment, readSources, readUsage, yearLines, yearWidth } from "../src/scripts/limits.ts";

process.env.TZ = "America/Sao_Paulo";
const now = Date.parse("2026-12-24T18:00:00Z"), at = hours => new Date(now + hours * 3600e3).toISOString();
const limit = more => ({ id: "x", name: null, reached: false, window_seconds: null, models: null, period: null, action: null, left_percent: null, rounded: false, left_micros: null, limit_micros: null, unknown_charges: 0, resets_at: null, reading: "read", read_at: at(-1), ...more });
const hours5 = more => limit({ kind: "window", window_seconds: 18000, models: "all", resets_at: at(3), ...more }), week = more => limit({ kind: "window", window_seconds: 604800, models: "all", resets_at: at(70), ...more });
const names = { anthropic: "Claude", openai: "ChatGPT", openrouter: "OpenRouter", huggingface: "Hugging Face", hepos: "hepos" };
const source = (provider, limits, more) => ({ provider, name: names[provider], status: "active", read_at: at(-1), ...(provider !== "hepos" && { plan: "Max 20x" }), limits, ...more });
const read = (...sources) => readSources(sources), said = (sources, when = now) => least(sources, when).map(({ text, low }) => `${low ? "! " : ""}${text[0]}`);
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

test("what nobody knows is no figure, no zero and not used up", () => {
  for (const [what, provider, limits, more, words] of [
    ["never read", "anthropic", [hours5({ reading: "never", read_at: null, resets_at: null })], {}, /No answer yet: it shows after your next request with it$/],
    ["reset since", "anthropic", [hours5({ left_percent: 3, reached: true, resets_at: at(-1) })], {}, /Reset, not read since$/],
    ["reset, as hepos says", "anthropic", [hours5({ reading: "reset_passed", resets_at: at(-1) })], {}, /Reset, not read since$/],
    ["not reported", "huggingface", [limit({ kind: "account", reading: "not_reported" })], {}, /Hugging Face does not say$/],
    ["read, without a figure", "openai", [hours5({})], {}, /ChatGPT did not say$/],
    ["signed out", "openai", [hours5({ left_percent: 0, reached: true })], { status: "reauthorization_required" }, /Signed out, so not known$/],
    ["a reading of a newer Gateway", "openai", [hours5({ reading: "future", left_percent: 0, reached: true })], {}, /ChatGPT does not say$/],
  ]) {
    const sources = read(source(provider, limits, more));
    assert.deepEqual(said(sources), [], what);
    const lines = draw(sources).slice(1);
    assert.equal(lines.length, 1, what); assert.match(lines[0], words, what); assert.doesNotMatch(lines[0], /\d%|Used up|▰|▱/, what);
    assert.equal(exhausted(sources, provider === "openai" ? "gpt-5.6" : "claude-opus-5.5", now), undefined, what);
  }
  assert.deepEqual(readSources(undefined), undefined); assert.deepEqual(readSources({}), undefined);
  assert.deepEqual(read(null, "x", source("anthropic", [{ kind: "future", left_percent: 1 }]))[0].limits, [], "a kind of a newer Gateway");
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

test("the page names every limit in the console's words, and hepos counts in UTC days", () => {
  const sources = read(source("anthropic", [hours5({ left_percent: 62 }), week({ left_percent: 9, models: "opus" }), week({ left_percent: 0, reached: true, models: "sonnet" })], { status: "failing" }),
    source("hepos", [limit({ kind: "quota", period: "week", name: "Mine", left_percent: 45, unknown_charges: 2, resets_at: at(90) }), limit({ kind: "budget", period: "month", left_percent: 0, rounded: true, resets_at: "2027-01-01T00:00:00Z" }), limit({ kind: "credits", reading: "available" })], { plan: undefined }));
  assert.deepEqual(draw(sources), [
    "Claude  Max 20x plan · its last answers had no limits",
    "  5 hours                   ▰▰▰▰▰▰▱▱▱▱  62% left          resets 18:00",
    "  7 days, Opus              ▰▱▱▱▱▱▱▱▱▱  9% left           resets Sun 13:00",
    "  7 days, Sonnet            ▱▱▱▱▱▱▱▱▱▱  Used up           resets Sun 13:00",
    "hepos",
    "  Your weekly quota         ▰▰▰▰▰▱▱▱▱▱  At most 45% left  resets Mon 09:00",
    "  Workspace monthly budget  ▱▱▱▱▱▱▱▱▱▱  Under 5% left     resets Jan 1",
    "  hepos credits             Available"]);
  assert.deepEqual(draw(sources, 44).slice(5), ["  Weekly quota    ▰▰▱▱  Max 45%   Mon 09:00", "  Monthly budget  ▱▱▱▱  Under 5%  Jan 1", "  Credits         Available"]);
  assert.match(draw(sources, 76, ascii)[1], /^ {2}5 hours +######---- {2}62% left/);
  for (const [more, words] of [[{ reading: "never_funded" }, "None added"], [{ left_percent: 0, reached: true }, "None left"], [{}, "Some charges are not known"]]) assert.match(draw(read(source("hepos", [limit({ kind: "credits", ...more })])))[1], new RegExp(`${words}$`));
  const two = draw(read(source("hepos", [limit({ kind: "quota", period: "day", name: "A", left_percent: 5 }), limit({ kind: "quota", period: "day", name: "B", left_percent: 6 })])));
  assert.match(two[1], /Your daily quota: A/); assert.match(two[2], /Your daily quota: B/);
  for (let room = 20; room <= 92; room++) for (const ink of [utf, ascii]) for (const line of draw(sources, room, ink)) if (room >= 40) assert.ok(cells(line) <= room, `${room}: ${line}`);
});

test("no email leaves the reader, wherever it stands", () => {
  const sources = read(source("anthropic", [hours5({ left_percent: 5 })], { plan: "team of private@example.com", account: { email: "private@example.com" } }), source("custom-1", [hours5({ left_percent: 5 })], { name: "private@example.com" }));
  assert.doesNotMatch(JSON.stringify(sources), /private|@/);
  assert.equal(sources[0].plan, undefined);
});

test("a reset is told in the person's own time, as short as it can be", () => {
  assert.deepEqual([moment(Date.parse(at(3)), now), moment(Date.parse(at(12)), now), moment(Date.parse(at(24 * 9)), now), moment(Date.parse("2027-01-01T00:00:00Z"), now), moment(Date.parse("2027-01-01T00:00:00Z"), now, true)], ["18:00", "Fri 03:00", "Jan 2", "Dec 31", "Jan 1"]);
});

test("the last year is a quiet block: a day without a record has no mark, and one without requests is no unknown", () => {
  const days = [{ day: "2026-12-14", requests: 1 }, { day: "2026-12-15", requests: 20 }, { day: "2026-12-16", requests: 90 }, { day: "2026-12-17", requests: 400 }, { day: "2026-12-18", requests: 2 }];
  const activity = { from: "2025-12-25", to: "2026-12-24", recorded_from: "2026-12-10", days };
  const usage = readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "qa", limits: [], activity }), "qa");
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
  assert.equal(readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "prod", limits: [], activity }), "qa"), undefined);
  assert.equal(readUsage("no JSON", "qa"), undefined);
  assert.equal(readUsage(JSON.stringify({ schema: "hep.usage/v1", env: "qa" }), "qa").year, undefined);
});
