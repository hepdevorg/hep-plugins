// What a person has left: on each subscription and at hepos, and the requests of their last year. The words are those of
// the Gateway console's "My usage". Unknown is never zero and never used up. No runtime import of its own: Claude Code
// loads this file into a mod, which has no Node.js.
import type { Ink, Line, Role } from "./ink.ts";
import { fit, text, type Cells } from "./panel-state.ts";

const readings = ["read", "never", "reset_passed", "not_reported", "available", "never_funded"] as const;
const kinds = ["window", "key_limit", "account", "quota", "budget", "credits"] as const;
export interface Limit {
  kind: (typeof kinds)[number];
  reading: (typeof readings)[number];
  // Percent. Absent where nobody can say. rounded is down to steps of 5, so 0 is then under 5.
  left?: number;
  rounded: boolean;
  // Used up now, which 0 alone does not say.
  reached: boolean;
  // Some charges are not known, so what is left is the most that can be.
  atMost: boolean;
  seconds?: number; models?: string; period?: string; name?: string;
  resets?: number;
}
export interface Source { hepos: boolean; provider: string; name: string; plan?: string; signedOut: boolean; failing: boolean; limits: Limit[] }
// Requests by UTC day, on those that had some. Before since nothing was recorded: that is not zero.
export interface Year { from: string; to: string; since: string; days: Map<string, number> }
export interface Usage { limits?: Source[]; year?: Year }

type Wire = Record<string, unknown>;
const list = (value: unknown): Wire[] => Array.isArray(value) ? value.filter(item => item && typeof item === "object") : [];
const words = (value: unknown, size = 60) => typeof value === "string" ? text(value).slice(0, size) : "";
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
const time = (value: unknown) => { const at = typeof value === "string" ? Date.parse(value) : NaN; return Number.isFinite(at) ? at : undefined; };
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;

export function readSources(value: unknown): Source[] | undefined {
  if (!Array.isArray(value)) return;
  return list(value).flatMap(s => {
    const provider = words(s.provider), hepos = provider === "hepos", name = words(s.name), plan = words(s.plan);
    // An account's email is private. hep does not give it, and nothing that could be one is taken.
    if (!name || name.includes("@")) return [];
    return [{ hepos, provider, name, plan: plan.includes("@") ? undefined : plan || undefined, signedOut: s.status === "reauthorization_required", failing: s.status === "failing",
      limits: list(s.limits).flatMap((l): Limit[] => {
        const kind = kinds.find(kind => kind === l.kind);
        // A newer kind has no words here yet, and a reading nobody knows is none.
        if (!kind) return [];
        const reading = readings.find(reading => reading === l.reading) ?? "not_reported", left = number(l.left_percent);
        return [{ kind, reading, left: reading === "read" && left !== undefined ? Math.min(100, Math.floor(left)) : undefined, rounded: l.rounded === true, reached: reading === "read" && l.reached === true, atMost: !!number(l.unknown_charges),
          seconds: number(l.window_seconds), models: words(l.models) || undefined, period: words(l.period) || undefined, name: words(l.name) || undefined, resets: time(l.resets_at) }];
      }) }];
  });
}
// hep usage v1.
export function readUsage(stdout: string, env: string): Usage | undefined {
  let data: Wire | null;
  try { data = JSON.parse(stdout); } catch { return; }
  if (data?.schema !== "hep.usage/v1" || data.env !== env) return;
  const a = (data.activity ?? {}) as Wire, from = date(a.from), to = date(a.to), since = date(a.recorded_from);
  const days = new Map(list(a.days).flatMap(d => { const day = date(d.day), n = number(d.requests); return day && n ? [[day, n] as const] : []; }));
  return { limits: readSources(data.limits), year: from && to && since && from <= to ? { from, to, since, days } : undefined };
}

// A figure from before a reset, or from a sign-in that ended, says nothing about now.
const now = (source: Source, limit: Limit, at: number): Limit => source.signedOut || (limit.reading === "read" && limit.resets !== undefined && limit.resets <= at)
  ? { ...limit, reading: "reset_passed", left: undefined, reached: false } : limit;

const day = 86_400, hour = 3600;
const low = 10;
// "18:40", "Mon 18:40" or "Jan 3", in the person's own time. hepos counts in UTC days, and its dates are those everywhere.
export function moment(at: number, from: number, utc = false): string {
  const when = new Date(at), today = new Date(from);
  const clock = when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (when.toDateString() === today.toDateString()) return clock;
  return at - from < 6 * day * 1000 ? `${when.toLocaleDateString("en", { weekday: "short" })} ${clock}` : when.toLocaleDateString("en", { month: "short", day: "numeric", ...(utc && { timeZone: "UTC" }) });
}
const families: Record<string, string | undefined> = { opus: "Opus", sonnet: "Sonnet", fable: "Fable", other: "other models" };
const family = ({ models }: Limit) => models && Object.hasOwn(families, models) ? families[models] : undefined;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// What the least that is left is a share of: "5 h", "the week".
function span({ kind, seconds }: Limit): string {
  if (kind === "key_limit") return "the key's limit";
  if (kind !== "window" || !seconds) return "";
  if (seconds === 7 * day) return "the week";
  if (seconds === day) return "the day";
  return seconds % day === 0 ? count(seconds / day, "day") : seconds % hour === 0 ? `${seconds / hour} h` : `${Math.round(seconds / 60)} min`;
}
// The limit with the least left, of those with a figure. Of equals the one that takes longest to come back.
function tightest(source: Source, at: number, counts = (_: Limit) => true): Limit | undefined {
  const known = source.limits.map(limit => now(source, limit, at)).filter(limit => limit.reading === "read" && (limit.reached || limit.left !== undefined) && counts(limit));
  const left = (limit: Limit) => limit.reached ? -1 : limit.left!;
  return known.sort((a, b) => left(a) - left(b) || (b.resets ?? Infinity) - (a.resets ?? Infinity))[0];
}
// One entry for each subscription or key of the person's own that has a figure, the least left first. Each has a
// shorter way to say it.
export interface Left { text: [string, string]; low: boolean }
export function least(sources: readonly Source[] | undefined, at: number): Left[] {
  const found = (sources ?? []).filter(source => !source.hepos).flatMap(source => { const limit = tightest(source, at); return limit ? [{ source, limit }] : []; });
  const left = ({ limit }: (typeof found)[number]) => limit.reached ? -1 : limit.left!;
  return found.sort((a, b) => left(a) - left(b)).map(({ source: { name }, limit }) => {
    const scarce = limit.reached || limit.left! < low, back = scarce && limit.resets !== undefined ? `, back ${/^\d/.test(moment(limit.resets, at)) ? "at " : ""}${moment(limit.resets, at)}` : "";
    const figure = limit.reached ? "used up" : `${limit.left}%`, of = span(limit);
    return { text: [`${name} ${figure}${back || (of && !limit.reached ? ` of ${of}` : "")}`, `${name} ${figure}`], low: scarce };
  });
}
// The subscription that answers this model through hepos, when it is used up for it: its name, and when it is back.
export function exhausted(sources: readonly Source[] | undefined, model: string, at: number): string | undefined {
  const provider = /claude/i.test(model) ? "anthropic" : /\bgpt|codex|\bo\d/i.test(model) ? "openai" : undefined;
  const source = provider && sources?.find(source => !source.hepos && source.provider === provider);
  if (!source) return;
  const limit = tightest(source, at, ({ models, reached }) => reached && (!models || models === "all" || (models !== "other" && model.toLowerCase().includes(models))));
  if (!limit) return;
  return `${source.name}${family(limit) ? ` ${family(limit)}` : ""} is used up${limit.resets === undefined ? "" : ` until ${moment(limit.resets, at)}`}`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const periods: Record<string, string | undefined> = { day: "daily ", week: "weekly ", month: "monthly ", lifetime: "total " };
// The name of a limit, and a shorter one.
function title(source: Source, limit: Limit): [string, string?] {
  const period = (limit.period && Object.hasOwn(periods, limit.period) && periods[limit.period]) || "", { seconds, kind } = limit;
  switch (kind) {
  case "window": return [`${!seconds ? "Usage window" : seconds % day === 0 ? count(seconds / day, "day") : seconds % hour === 0 ? count(seconds / hour, "hour") : count(Math.round(seconds / 60), "minute")}${family(limit) ? `, ${family(limit)}` : ""}`];
  case "key_limit": return ["Key credit limit", "Key limit"];
  case "account": return ["Its limits"];
  // Several can share a period. Their own names then tell them apart.
  case "quota": {
    const own = limit.name && source.limits.filter(other => other.kind === "quota" && other.period === limit.period).length > 1 ? `: ${limit.name}` : "";
    return [`Your ${period}quota${own}`, `${capital(`${period}quota`)}${own}`];
  }
  case "budget": return [`Workspace ${period}budget`, capital(`${period}budget`)];
  case "credits": return ["hepos credits", "Credits"];
  }
}
// What a limit says, the longest first, and in which color. Without a figure it says why.
function state(source: Source, limit: Limit): { said: string[]; role?: Role } {
  if (source.signedOut) return { said: ["Signed out, so not known", "Signed out"], role: "faint" };
  switch (limit.reading) {
  case "available": return { said: ["Available"] };
  case "never_funded": return { said: ["None added"], role: "quiet" };
  case "never": return { said: ["No answer yet: it shows after your next request with it", "No answer yet: shows after your next request", "No answer yet"], role: "faint" };
  case "reset_passed": return { said: ["Reset, not read since"], role: "faint" };
  case "not_reported": return { said: [`${source.name} does not say`, "Not reported"], role: "faint" };
  }
  if (limit.reached) return { said: [limit.kind === "credits" ? "None left" : "Used up"], role: "bad" };
  if (limit.left === undefined) return { said: source.hepos ? ["Some charges are not known", "Not known"] : [`${source.name} did not say`, "Not known"], role: "faint" };
  if (limit.kind === "credits" && !limit.left) return { said: ["None left"], role: "bad" };
  const said = limit.rounded && !limit.left ? ["Under 5% left", "Under 5%"] : [`${limit.atMost ? "At most " : ""}${limit.left}% left`, `${limit.atMost ? "Max " : ""}${limit.left}%`];
  return { said, role: limit.left < low ? "warn" : undefined };
}

const start = (s: string, width: number, cells: Cells) => s + " ".repeat(Math.max(0, width - cells(s)));
export function limitLines(sources: readonly Source[], at: number, room: number, cells: Cells, ink: Pick<Ink, "sign">): Line[] {
  // Without UTF-8 or color, characters that every terminal has.
  const plain = !ink.sign("▰"), full = plain ? "#" : "▰", empty = plain ? "-" : "▱";
  const rows = sources.map(source => ({ source, limits: source.limits.map(old => {
    const limit = now(source, old, at), { said, role } = state(source, limit), figure = limit.reading === "read" && (limit.reached || limit.left !== undefined);
    const resets = figure && limit.resets !== undefined ? [`resets ${moment(limit.resets, at, source.hepos)}`, moment(limit.resets, at, source.hepos)] : [];
    return { name: title(source, limit), said, role, resets, bar: figure ? limit.reached ? 0 : limit.left! : undefined };
  }) }));
  const all = rows.flatMap(({ limits }) => limits), widest = (list: string[]) => Math.max(0, ...list.map(cells)), figures = all.filter(row => row.bar !== undefined);
  // The longest words that still fit in one column, with a bar as long as it can be. The bar goes last.
  const plan = (() => {
    for (const bar of [10, 6, 4, 0]) for (const name of [0, 1]) for (const resets of [0, 1]) for (const said of [0, 1]) {
      const names = widest(all.map(row => row.name[name] ?? row.name[0])), words = widest(figures.map(row => row.said[said] ?? row.said.at(-1)!)), back = widest(figures.map(row => row.resets[resets] ?? ""));
      if (names + 2 + (bar && bar + 2) + words + (back && back + 2) <= room - 2) return { name, names, bar, said, resets, words };
    }
    return { name: 1, names: Math.max(8, Math.min(room - 24, widest(all.map(row => row.name[1] ?? row.name[0])))), bar: 0, said: 1, resets: 1, words: widest(figures.map(row => row.said.at(-1)!)) };
  })();
  return rows.flatMap(({ source, limits }): Line[] => {
    const note = source.signedOut ? "signed out" : source.failing ? "its last answers had no limits" : "", about = [source.plan && `${source.plan} plan`, note].filter(Boolean).join(" · ");
    const head: Line = [[source.name, undefined, true], ...(about ? [[`  ${fit(about, Math.max(0, room - cells(source.name) - 2), cells)}`, "quiet"]] as Line : [])];
    if (!limits.length) return [head, [["  No limit", "quiet"]]];
    return [head, ...limits.flatMap((row): Line[] => {
      const name: Line = [["  "], [start(fit(row.name[plan.name] ?? row.name[0], plan.names, cells), plan.names + 2, cells), "quiet"]], rest = room - 4 - plan.names;
      // A reason has no figure to stand in line with, so it takes the row, or one of its own.
      if (row.bar === undefined) return [[...name, [row.said.find(s => cells(s) <= rest) ?? fit(row.said.at(-1)!, rest, cells), row.role]]];
      const filled = row.bar ? Math.max(1, Math.round(row.bar / 100 * plan.bar)) : 0, words = row.said[plan.said] ?? row.said.at(-1)!;
      return [[...name, ...(plan.bar ? [[full.repeat(filled), row.role ?? (source.hepos ? "hepos" : "byok")], [`${empty.repeat(plan.bar - filled)}  `, "faint"]] as Line : []),
        [start(words, row.resets.length ? plan.words + 2 : 0, cells), row.role, row.role !== undefined], ...(row.resets.length ? [[row.resets[plan.resets]!, "quiet"]] as Line : [])]];
    })];
  });
}

// Four steps of requests per day, at the quarters of the person's own days with some. All alike have one step.
function steps(days: readonly number[]): number[] {
  const active = [...days].sort((a, b) => a - b), nice = (n: number) => { const unit = n >= 200 ? 50 : n >= 50 ? 10 : n >= 10 ? 5 : 1; return Math.max(1, Math.round(n / unit) * unit); };
  const cuts = active.length < 4 ? [] : [.25, .5, .75].map(share => nice(active[Math.floor(active.length * share)]!));
  return cuts.every((cut, i) => !i || cut > cuts[i - 1]!) ? cuts : [];
}
const spell = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
export const yearWidth = 4 + 53;
// The last year: a column for each week from Monday, one cell for each day. Its color says nothing, its density does.
export function yearLines({ from, to, since, days }: Year, room: number, ink: Pick<Ink, "sign">): Line[] {
  if (room < yearWidth || !days.size) return [];
  const shades = ink.sign("⣿") ? ["·", "⠒", "⠶", "⠿", "⣿"] : [".", "-", "+", "*", "#"], cuts = steps([...days.values()]);
  const first = Date.parse(from), offset = (new Date(first).getUTCDay() + 6) % 7, total = Math.round((Date.parse(to) - first) / 86_400_000) + 1;
  const weeks = Math.min(53, Math.ceil((total + offset) / 7)), rows = Array.from({ length: 7 }, () => Array.from({ length: weeks }, () => " "));
  let months = "", last = -1;
  for (let i = 0; i < total; i++) {
    const at = new Date(first + i * 86_400_000), key = at.toISOString().slice(0, 10), week = Math.floor((i + offset) / 7), n = days.get(key) ?? 0;
    if (week >= weeks) break;
    // A day before the record began has no mark at all.
    if (key >= since) rows[(i + offset) % 7]![week] = shades[!n ? 0 : cuts.length ? cuts.filter(cut => n > cut).length + 1 : 4]!;
    // Each month at its first day, and the first one where the record begins, unless the next follows at once.
    const begins = key === (since > from ? since : from) && at.getUTCDate() <= 9;
    if ((begins || (at.getUTCDate() === 1 && key >= since)) && week >= months.length + (months ? 1 : 0) && week <= weeks - 3 && at.getUTCMonth() !== last) { last = at.getUTCMonth(); months = months.padEnd(week) + at.toLocaleDateString("en", { month: "short", timeZone: "UTC" }); }
  }
  const active = [...days.values()].filter(n => n > 0), requests = active.reduce((sum, n) => sum + n, 0);
  const about = `${requests.toLocaleString("en")} request${requests === 1 ? "" : "s"} on ${count(active.length, "day")}${since > from ? ` · since ${spell(since)}` : ""}`;
  return [[["Your last year", undefined, true], [`  ${about}`, "quiet"]], [[`    ${months}`, "quiet"]],
    ...rows.map((row, i): Line => [[["Mon ", "    ", "Wed ", "    ", "Fri ", "    ", "    "][i]!, "quiet"], [row.join("").trimEnd(), "quiet"]]),
    [[`    less ${shades.slice(1).join("")} more, by UTC day`, "faint"]]];
}
