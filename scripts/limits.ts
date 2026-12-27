// What a person has left: on each subscription and at hepos, and the requests of their last year. The words are those of
// the Gateway console's "My usage". Unknown is never zero and never used up. No runtime import of its own: Claude Code
// loads this file into a mod, which has no Node.js.
import type { Ink, Line, Role } from "./ink.ts";
import { ago, fit, text, type Cells } from "./panel-state.ts";

const readings = ["read", "never", "reset_passed", "not_reported", "available", "never_funded", "unknown"] as const;
const kinds = ["window", "key_limit", "account", "quota", "budget", "credits", "other"] as const;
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
  // When the provider last said it.
  read?: number;
  // Used up, this quota moves requests to another model instead of refusing them.
  moves: boolean;
}
export interface Source { hepos: boolean; provider: string; name: string; plan?: string; signedOut: boolean; failing: boolean; read?: number; limits: Limit[] }
// Requests by UTC day, on those that had some. Before since nothing was recorded: that is not zero.
export interface Year { from: string; to: string; since: string; days: Map<string, number> }
// ahead is how far the clock of the Gateway is before this one, in milliseconds.
export interface Usage { limits?: Source[]; ahead: number; year?: Year }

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
    return [{ hepos, provider, name, plan: plan.includes("@") ? undefined : plan || undefined, signedOut: s.status === "reauthorization_required", failing: s.status === "failing", read: time(s.read_at),
      limits: list(s.limits).map((l): Limit => {
        // A kind or a reading of a newer Gateway has no words here yet. It is there, and not known.
        const kind = kinds.find(kind => kind === l.kind) ?? "other", reading = (kind !== "other" && readings.find(reading => reading === l.reading)) || "unknown", left = number(l.left_percent);
        return { kind, reading, left: reading === "read" && left !== undefined ? Math.min(100, Math.floor(left)) : undefined, rounded: l.rounded === true, reached: reading === "read" && l.reached === true, atMost: !!number(l.unknown_charges),
          seconds: number(l.window_seconds), models: words(l.models) || undefined, period: words(l.period) || undefined, name: words(l.name) || undefined, resets: time(l.resets_at), read: time(l.read_at), moves: l.action === "fallback" };
      }) }];
  });
}
// hep usage v1.
export function readUsage(stdout: string, env: string, now: number): Usage | undefined {
  let data: Wire | null;
  try { data = JSON.parse(stdout); } catch { return; }
  if (data?.schema !== "hep.usage/v1" || data.env !== env) return;
  const a = (data.activity ?? {}) as Wire, from = date(a.from), to = date(a.to), since = date(a.recorded_from);
  const days = new Map(list(a.days).flatMap(d => { const day = date(d.day), n = number(d.requests); return day && n ? [[day, n] as const] : []; }));
  return { limits: readSources(data.limits), ahead: (time(data.as_of) ?? now) - now, year: from && to && since && from <= to ? { from, to, since, days } : undefined };
}

// A figure from before a reset, or from a sign-in that ended, says nothing about now.
const now = (source: Source, limit: Limit, at: number): Limit => source.signedOut || (limit.reading === "read" && limit.resets !== undefined && limit.resets <= at)
  ? { ...limit, reading: "reset_passed", left: undefined, reached: false } : limit;

const day = 86_400, hour = 3600;
const low = 10;
// "18:40", "Mon 18:40" or "Jan 3", in the person's own time.
export function moment(at: number, from: number): string {
  const when = new Date(at), today = new Date(from);
  const clock = when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (when.toDateString() === today.toDateString()) return clock;
  return at - from < 6 * day * 1000 ? `${when.toLocaleDateString("en", { weekday: "short" })} ${clock}` : when.toLocaleDateString("en", { month: "short", day: "numeric" });
}
const families: Record<string, string | undefined> = { opus: "Opus", sonnet: "Sonnet", fable: "Fable", other: "other models" };
// The models that a limit is for, when it is not for all of them.
const family = ({ models }: Limit) => !models || models === "all" ? undefined : (Object.hasOwn(families, models) && families[models]) || "some models";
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
// More than a day old, a figure may be far off. Used up stays true until the reset.
const stale = (source: Source, limit: Limit, at: number) => at - (limit.read ?? source.read ?? at) > day * 1000 && !(limit.reached && limit.resets !== undefined);
// One entry for each subscription or key of the person's own that has a figure, the least left first, in words from the
// longest to the shortest. An old figure is only there when there is no other, and says how old it is.
// The name comes apart from what is said of it: only a name can be cut.
export interface Left { text: [[name: string, says: string], ...[name: string, says: string][]]; low: boolean }
export function least(sources: readonly Source[] | undefined, at: number): Left[] {
  const find = (old: boolean) => (sources ?? []).filter(source => !source.hepos).flatMap(source => {
    const counts = (limit: Limit) => stale(source, limit, at) === old;
    // Used up for every model says more than used up for some, whichever is back first.
    const limit = tightest(source, at, limit => counts(limit) && limit.reached && !family(limit)) ?? tightest(source, at, counts);
    return limit ? [{ source, limit }] : [];
  });
  const fresh = find(false), found = fresh.length ? fresh : find(true);
  const left = ({ limit }: (typeof found)[number]) => limit.reached ? -1 : limit.left!;
  return found.sort((a, b) => left(a) - left(b)).slice(0, fresh.length || 1).map(({ source, limit }) => {
    const { name } = source, age = fresh.length ? "" : `, read ${ago((limit.read ?? source.read)!, at)}`;
    const scarce = limit.reached || limit.left! < low, back = scarce && limit.resets !== undefined ? `, back ${/^\d/.test(moment(limit.resets, at)) ? "at " : ""}${moment(limit.resets, at)}` : "";
    const figure = limit.reached ? "used up" : `${limit.left}%`, of = span(limit), models = family(limit);
    const own = `${name}${models ? ` ${models}` : ""}`;
    return { text: [[name, ` ${figure}${back || limit.reached || !of ? "" : ` of ${of}`}${models ? ` for ${models}` : ""}${back}${age}`], ...(models && back ? [[own, ` ${figure}${back}${age}`] as [string, string]] : []), [own, ` ${figure}${age}`],
      ...(age ? [[own, ` ${figure}, ${ago((limit.read ?? source.read)!, at).replace(/ days?/, " d")}`] as [string, string]] : [])], low: scarce };
  });
}
// The subscription that answers this model through hepos, when it is used up for it: its name, and when it is back.
export function exhausted(sources: readonly Source[] | undefined, model: string, at: number): string | undefined {
  const provider = /claude/i.test(model) ? "anthropic" : /\bgpt|codex|\bo\d/i.test(model) ? "openai" : undefined;
  const source = provider && sources?.find(source => !source.hepos && source.provider === provider);
  if (!source) return;
  const limit = tightest(source, at, limit => limit.reached && !stale(source, limit, at)
    && (!limit.models || limit.models === "all" || (Object.hasOwn(families, limit.models) && limit.models !== "other" && model.toLowerCase().includes(limit.models))));
  if (!limit) return;
  return `${source.name}${family(limit) ? ` ${family(limit)}` : ""} is used up${limit.resets === undefined ? "" : ` until ${moment(limit.resets, at)}`}`;
}

// The person's quotas that are used up move their requests to another model, all of them.
export function moves(sources: readonly Source[] | undefined): boolean {
  const used = (sources ?? []).filter(source => source.hepos).flatMap(({ limits }) => limits.filter(({ kind, reached }) => kind === "quota" && reached));
  return used.length > 0 && used.every(limit => limit.moves);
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
  case "other": return ["Another limit"];
  }
}
const signedOut = ["Signed out, so not known", "Signed out"];
// What a limit says, the longest first, and in which color. Without a figure it says why.
function state(source: Source, limit: Limit): { said: string[]; role?: Role } {
  if (source.signedOut) return { said: signedOut, role: "faint" };
  switch (limit.reading) {
  case "available": return { said: ["Available"] };
  case "never_funded": return { said: ["None added"], role: "quiet" };
  // hepos asks OpenRouter itself what is left on a key. The others say it with an answer.
  case "never": return { said: source.provider === "openrouter" ? ["Not read yet: it shows after hepos next checks the key", "Shows after hepos next checks the key", "Not read yet"] : ["No answer yet: it shows after your next request with it", "No answer yet: shows after your next request", "No answer yet"], role: "faint" };
  case "reset_passed": return { said: ["Reset, not read since"], role: "faint" };
  case "not_reported": return { said: [`${source.name} does not say`, "Not reported"], role: "faint" };
  case "unknown": return { said: ["Not known"], role: "faint" };
  }
  if (limit.reached) return { said: [limit.kind === "credits" ? "None left" : "Used up"], role: limit.moves ? "warn" : "bad" };
  if (limit.left === undefined) return { said: source.hepos ? ["Some charges are not known", "Not known"] : [`${source.name} did not say`, "Not known"], role: "faint" };
  const said = limit.rounded && !limit.left ? ["Under 5% left", "Under 5%"] : [`${limit.atMost ? "At most " : ""}${limit.left}% left`, `${limit.atMost ? "Max " : ""}${limit.left}%`];
  return { said, role: limit.left < low ? "warn" : undefined };
}

// Under a figure: what being used up does, when it does not stop anything, and that it is older than the others.
const notes = (source: Source, limit: Limit, at: number) => [
  ...(limit.reached && limit.moves ? ["Another model answers if one fits"] : []),
  ...(limit.read !== undefined && source.read !== undefined && source.read - limit.read >= hour * 1000 ? [`Read ${ago(limit.read, at)}`] : [])];

// What there is to say about each source and its limits: words from the longest to the shortest, and a bar of what is
// left where there is a figure. about is how old the figures are, or why there are none.
export const limitRows = (sources: readonly Source[], at: number) => sources.map(source => {
  const limits = source.limits.map(old => {
    const limit = now(source, old, at), { said, role } = state(source, limit), figure = limit.reading === "read" && (limit.reached || limit.left !== undefined);
    const resets = !figure ? [] : limit.resets !== undefined ? [`resets ${moment(limit.resets, at)}`, moment(limit.resets, at)]
      // Only a window always resets.
      : limit.kind === "window" ? ["reset not known", "not known"] : [];
    return { name: title(source, limit), said, role, resets, notes: figure ? notes(source, limit, at) : [], bar: figure ? limit.reached ? 0 : limit.left! : undefined };
  });
  const read = source.read === undefined ? "" : `read ${ago(source.read, at)}`;
  const about = source.signedOut ? "signed out" : source.failing ? `${read && `${read}, `}its last answers had no limits`
    : at - (source.read ?? at) >= hour * 1000 && limits.some(row => row.bar !== undefined) ? read : "";
  return { source, limits, read, about, none: source.signedOut ? signedOut[0]! : "No limit" };
});

const start = (s: string, width: number, cells: Cells) => s + " ".repeat(Math.max(0, width - cells(s)));
export function limitLines(sources: readonly Source[], at: number, room: number, cells: Cells, ink: Pick<Ink, "sign">): Line[] {
  // Without UTF-8 or color, characters that every terminal has.
  const plain = !ink.sign("▰"), full = plain ? "#" : "▰", empty = plain ? "-" : "▱";
  const rows = limitRows(sources, at);
  const all = rows.flatMap(({ limits }) => limits), widest = (list: string[]) => Math.max(0, ...list.map(cells)), figures = all.filter(row => row.bar !== undefined);
  // The longest words that still fit in one column, with a bar as long as it can be. The bar goes last.
  const plan = (() => {
    for (const bar of [10, 6, 4, 0]) for (const name of [0, 1]) for (const resets of [0, 1]) for (const said of [0, 1]) {
      const names = widest(all.map(row => row.name[name] ?? row.name[0])), words = widest(figures.map(row => row.said[said] ?? row.said.at(-1)!)), back = widest(figures.map(row => row.resets[resets] ?? ""));
      if (names + 2 + (bar && bar + 2) + words + (back && back + 2) <= room - 2) return { name, names, bar, said, resets, words };
    }
    // Then the names are cut, and at last nothing says when it resets.
    const names = widest(all.map(row => row.name[1] ?? row.name[0])), words = widest(figures.map(row => row.said.at(-1)!)), back = widest(figures.map(row => row.resets.at(-1) ?? "")), left = room - 4 - words;
    return { name: 1, names: Math.max(4, Math.min(names, left - back - 2 >= 8 ? left - back - 2 : left)), bar: 0, said: 1, resets: left - back - 2 >= 8 ? 1 : 2, words };
  })();
  return rows.flatMap(({ source, limits, read, about: note, none }): Line[] => {
    const bought = source.plan ? `${source.plan} plan` : "";
    // How old the figures are says more than the plan, and than all of a long name.
    const beside = (words: string) => cells(source.name) + 2 + cells(words) <= room, brief = source.failing && read ? read : note;
    const about = [bought && note ? `${bought} · ${note}` : "", note].find(s => s && beside(s)) ?? (brief || (bought && beside(bought) ? bought : ""));
    const title = fit(source.name, room - (about ? cells(about) + 2 : 0), cells);
    const head: Line = [[title, undefined, true], ...(about ? [[`  ${about}`, "quiet"]] as Line : [])];
    if (!limits.length) return [head, [[`  ${none}`, "quiet"]]];
    return [head, ...limits.flatMap((row): Line[] => {
      const name: Line = [["  "], [start(fit(row.name[plan.name] ?? row.name[0], plan.names, cells), plan.names + 2, cells), "quiet"]], rest = room - 4 - plan.names;
      // A reason has no figure to stand in line with, so it takes the row, or one of its own.
      if (row.bar === undefined) return [[...name, [row.said.find(s => cells(s) <= rest) ?? fit(row.said.at(-1)!, rest, cells), row.role]]];
      const filled = row.bar ? Math.max(1, Math.round(row.bar / 100 * plan.bar)) : 0, words = row.said[plan.said] ?? row.said.at(-1)!;
      return [[...name, ...(plan.bar ? [[full.repeat(filled), row.role ?? (source.hepos ? "hepos" : "byok")], [`${empty.repeat(plan.bar - filled)}  `, "faint"]] as Line : []),
        [start(words, row.resets[plan.resets] ? plan.words + 2 : 0, cells), row.role, row.role !== undefined], ...(row.resets[plan.resets] ? [[row.resets[plan.resets]!, "quiet"]] as Line : [])],
        ...row.notes.map((note): Line => [[" ".repeat(4 + (cells(note) <= rest ? plan.names : 0))], [note, "faint"]])];
    })];
  });
}

// Four steps of requests per day, at the quarters of the person's own days with some. All alike have one step.
function steps(days: readonly number[]): number[] {
  const active = [...days].sort((a, b) => a - b), nice = (n: number) => { const unit = n >= 200 ? 50 : n >= 50 ? 10 : n >= 10 ? 5 : 1; return Math.max(1, Math.round(n / unit) * unit); };
  const cuts = active.length < 4 ? [] : [.25, .5, .75].map(share => nice(active[Math.floor(active.length * share)]!));
  return cuts.every((cut, i) => !i || cut > cuts[i - 1]!) ? cuts : [];
}
export const spell = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
export const yearWidth = 4 + 53;
// How busy a day of the year was, from 0 to 4, and the whole year in words. The shorter ones leave out how many.
export function activity({ from, since, days }: Year) {
  const active = [...days.values()].filter(n => n > 0), cuts = steps(active), requests = active.reduce((sum, n) => sum + n, 0);
  const often = `on ${count(active.length, "day")}${since > from ? ` · since ${spell(since)}` : ""}`;
  return { level: (n: number) => !n ? 0 : cuts.length ? cuts.filter(cut => n > cut).length + 1 : 4,
    about: [`${requests.toLocaleString("en")} request${requests === 1 ? "" : "s"} ${often}`, `requests ${often}`] };
}
// The last year: a column for each week from Monday, one cell for each day. Its color says nothing, its density does.
export function yearLines(year: Year, room: number, ink: Pick<Ink, "sign">): Line[] {
  const { from, to, since, days } = year;
  if (room < yearWidth || !days.size) return [];
  const shades = ink.sign("⣿") ? ["·", "⠒", "⠶", "⠿", "⣿"] : [".", "-", "+", "*", "#"], { level, about } = activity(year);
  const first = Date.parse(from), offset = (new Date(first).getUTCDay() + 6) % 7, total = Math.round((Date.parse(to) - first) / 86_400_000) + 1;
  const weeks = Math.min(53, Math.ceil((total + offset) / 7)), rows = Array.from({ length: 7 }, () => Array.from({ length: weeks }, () => " "));
  let months = "", last = -1;
  for (let i = 0; i < total; i++) {
    const at = new Date(first + i * 86_400_000), key = at.toISOString().slice(0, 10), week = Math.floor((i + offset) / 7), n = days.get(key) ?? 0;
    if (week >= weeks) break;
    // A day before the record began has no mark at all.
    if (key >= since) rows[(i + offset) % 7]![week] = shades[level(n)]!;
    // Each month at its first day, and the first one where the record begins, unless the next follows at once.
    const begins = key === (since > from ? since : from) && at.getUTCDate() <= 9;
    if ((begins || (at.getUTCDate() === 1 && key >= since)) && week >= months.length + (months ? 1 : 0) && week <= weeks - 3 && at.getUTCMonth() !== last) { last = at.getUTCMonth(); months = months.padEnd(week) + at.toLocaleDateString("en", { month: "short", timeZone: "UTC" }); }
  }
  return [[["Your last year", undefined, true], [`  ${about.find(s => 16 + s.length <= room) ?? about[1]}`, "quiet"]], [[`    ${months}`, "quiet"]],
    ...rows.map((row, i): Line => [[["Mon ", "    ", "Wed ", "    ", "Fri ", "    ", "    "][i]!, "quiet"], [row.join("").trimEnd(), "quiet"]]),
    [[`    less ${shades.slice(1).join("")} more, by UTC day`, "faint"]]];
}
