// The panel in Tern, drawn with Tern's own elements through omp. Only the drawing is here: hub.ts and the steps say
// what there is, and the rows of panel-view.ts keep what every key does. Loaded when the panel first opens, so that
// omp's start does not wait for it. Where omp or Tern cannot do this, the rows are drawn instead.
import type { Hub, Item, Notice, Tone } from "./hub.ts";
import { brandName, type Role } from "./ink.ts";
import { activity, limitRows, spell, type Source, type Year } from "./limits.ts";
import { asks, matching, move, picksModel, safely, support, wording, type Model, type Option, type Page, type Search } from "./panel-layout.ts";
import type { Native } from "./panel.ts";
import { budgetsOf, type Budget, type Costs, type Spending } from "./spend-view.ts";

type Node = unknown;
type Spans = { t: string; s?: string }[];
type Props = Record<string, unknown>;
export interface Omp {
  jsx(kind: string, props: Props, key?: string): Node;
  signal<T>(value: T): { (): T; peek(): T; set(value: T): void };
}
interface Key { id: string; raw: string; kind?: string }

// What Tern has to know. Its first release draws all of them.
export const kinds = ["overlay", "col", "row", "text", "icon", "button", "list", "item", "table", "meter", "chart", "input", "spinner", "spacer"];

export async function load(find: (name: string) => Promise<any> = name => import(name)): Promise<Native | undefined> {
  const tui = await find("@oh-my-pi/pi-tui");
  if (!tui.nativeRendering() || !tui.nativeFeature("styles") || !kinds.every(tui.nativeSupports)) return;
  const [{ jsx }, { installNativeStylesheet }] = await Promise.all([find("@oh-my-pi/pi-tui/jsx-runtime"), find("@oh-my-pi/pi-tui/native/stylesheets")]);
  installNativeStylesheet("hepos-panel", css);
  return (model, rows) => nativeView({ jsx, signal: tui.signal }, model, rows);
}

// Two names are omp's own and no promise: omp.overlay.* gives the sheet the looks of omp's own ones, and omp.actions
// keeps the buttons in sight while the page scrolls. Without them Tern draws its plain sheet, and the buttons end the page.
const roles = { sheet: "omp.overlay.hepos", actions: "omp.actions" };
const css = `
[data-role='${roles.sheet}'] { --sf-c-success: light-dark(#008e32, #86d489); }
[data-role='hepos.body'] { container-type: inline-size; flex: none; }
/* The buttons cover the last lines of a page that scrolls: a row that comes into view stays above them. */
[data-role='${roles.sheet}'] .sf-ov-body { scroll-padding-bottom: 56px; }
.sf-list[data-role='hepos.rows'].sf { --sf-row: 32px; }
/* The parts of a row without words. Tern gives them room too. */
[data-role='hepos.rows'] .sf-item > :empty { display: none; }
[data-role='hepos.line'] { width: 100%; padding: 6px 0; }
[data-role='hepos.line'] > .sf-icon { flex: none; margin-top: 2px; }
[data-role='hepos.name'], [data-role='hepos.server'], [data-role='hepos.says'] { font: 400 13px/20px var(--sans); }
[data-role='hepos.name'] { width: 84px; flex: none; }
[data-role='hepos.server'] { width: 170px; flex: none; }
[data-role='hepos.says'] { flex-basis: 0; }
[data-role='hepos.detail'] { font: 400 12px/17px var(--sans); }
[data-role='hepos.head'] { padding: 12px 10px 4px; font: 500 12px/16px var(--sans); }
[data-role='hepos.head']:first-child { padding-top: 0; }
[data-role='hepos.title'] { font: 500 13px/18px var(--sans); }
[data-role='hepos.calm'] { padding: 8px 10px 4px; }
[data-role='hepos.tiles'], [data-role='hepos.tiles.on'] { border-radius: 10px; box-shadow: inset 0 0 0 1px var(--l1); background: var(--fill-1); }
[data-role='hepos.tiles.on'] { background: var(--fill-2); box-shadow: inset 0 0 0 1px var(--l3); }
[data-role='hepos.tile'] { padding: 12px 16px; flex-basis: 170px; }
[data-role='hepos.tile.name'] { font: 500 12px/16px var(--sans); color: var(--t3); }
[data-role='hepos.tile.value'] { font: 550 20px/26px var(--sans); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
[data-role='hepos.left'] { font: 400 13px/22px var(--sans); }
[data-role='hepos.session'] { padding: 8px 16px 10px; font: 400 12px/17px var(--sans); box-shadow: inset 0 1px 0 var(--l1); }
[data-role='hepos.table'] { width: 100%; }
.sf-chart[data-role='hepos.year'] { --rls: 24px; }
.sf-chart[data-role='hepos.year'] .wk { flex: 1 1 0px; min-width: 0; }
.sf-chart[data-role='hepos.year'] .wk .c { width: 100%; }
.sf-chart[data-role='hepos.year'] .c[data-l='n'] { box-shadow: inset 0 0 0 1px var(--l1); }
/* Month offsets count weeks. The last of the 53 columns has no trailing gap. */
.sf-chart[data-role='hepos.year'] .ml { left: calc(var(--at) * (100% + var(--gap)) / 53); }
@container (min-width: 680px) { .sf-chart[data-role='hepos.year'][data-size='sm'] { --cell: 13px; } }
@container (max-width: 389px) { .sf-chart[data-role='hepos.year'] .ml:nth-child(even) { display: none; } }
[data-role='hepos.search'] .sf-input { font-family: var(--sans); }
/* A table leaves out the columns that do not fit. Who has a limit and what was paid must stay, so a narrow page has lines instead. */
.sf-col[data-role^='hepos.lines'].sf { display: none; }
@container (max-width: 409px) { .sf-col[data-role^='hepos.columns'].sf { display: none; } .sf-col[data-role^='hepos.lines'].sf { display: flex; } }
@container (max-width: 529px) { .sf-col[data-role='hepos.columns.long'].sf { display: none; } .sf-col[data-role='hepos.lines.long'].sf { display: flex; } }
`;

const tones: Record<Tone, string> = { ok: "success", wait: "accent", warn: "warning", bad: "error", note: "neutral", off: "muted", busy: "pending" };
const words: Partial<Record<Role, string>> = { focus: "accent", quiet: "muted", faint: "dim", ok: "success", warn: "warning", bad: "error", byok: "info", hepos: "success" };
// The shape says the same as the color.
const shapes: Record<Tone, string> = { ok: "check", wait: "info", warn: "warn", bad: "x-circle", note: "info", off: "minus", busy: "clock" };
const icons: Record<string, string> = { spend: "chart", approvals: "inbox", todo: "message", brain: "brain", lesson: "lightbulb", workspace: "users", gateway: "cpu", hepm: "plug", registry: "box" };
const groups = { needs: "", glance: "At a glance", connections: "Connections" };
// The keys that the buttons press, as a terminal sends them.
const keys = { enter: "\r", esc: "\x1b", right: "\x1b[C", r: "r", m: "m", j: "j", a: "a", c: "c" };
type Press = keyof typeof keys;
// A second press this soon belongs to a double click on what was there before.
const settled = 500;
const day = 86_400_000;

export function nativeView({ jsx, signal }: Omp, model: Model, rows: Parameters<Native>[1]): ReturnType<Native> {
  const h = (kind: string, { key, ...props }: Props = {}, ...children: Node[]) => jsx(kind, { ...props, children: children.flat(9).filter(Boolean) }, key as string | undefined);
  const strong = (t: string): Spans => [{ t, s: "strong" }];
  // The os of hepos is green wherever the name stands, as heavy as the words around it.
  const brand = (words: string, s = ""): Spans => words.split(brandName).map((t, i) => ({ t, s: i % 3 === 2 ? !s || s.includes("strong") ? "success strong" : "success" : i % 3 === 1 && !s ? "strong" : s })).filter(({ t }) => t);
  const quiet = (t: string) => brand(t, "muted");
  const paid = (amount: string | undefined, by: "hepos" | "byok"): Spans => !amount?.trim() ? [] : /not known/.test(amount) ? quiet(amount.trim()) : [{ t: amount.trim(), s: by === "hepos" ? "success" : "info" }];
  const text = (role: string | undefined, spans: Spans, more: Props = {}) => h("text", { role: role && `hepos.${role}`, spans, wrap: "word", ...more });
  const button = (label: string, press: string, on: boolean, key?: string) => h("button", { key: press, text: label, keys: key ? [key] : undefined, variant: on ? "primary" : key === "esc" || key === "r" || key === "m" || key === "j" ? "quiet" : "default", actions: { click: press }, title: key ? `${label} · ${key}` : undefined });
  const bar = (left: Node[], right: Node[]) => h("row", { key: "actions", role: roles.actions, align: "center", gap: "sm", wrap: true }, left, h("spacer", { grow: 1 }), right);
  const heading = (words: string, more = "") => h("row", { role: "hepos.title", gap: "sm", align: "baseline" }, text(undefined, strong(words)), more && text(undefined, quiet(more)));
  const note = (notice?: Notice) => notice ? text("notice", brand(wording(notice)[0]!, typeof notice === "object" && notice.failed ? "warning" : "muted"), { key: "notice" }) : null;
  const meter = (percent: number, tone: string, title: string) => ({ value: Math.min(1, percent / 100), tone, title });

  // ------------------------------------------------------------------ the first page
  // Each part takes the click: Tern makes a column that does no wider than its words.
  const tile = (key: string, ...inside: Node[]) => h("col", { key, role: "hepos.tile", gap: "xs", grow: 1, actions: { click: "act:spend" } }, inside);
  const amounts = (name: string, costs: Costs | undefined, who: string) => !costs?.hepos && !costs?.byok ? null : tile(name,
    text("tile.name", quiet(name)),
    h("row", { gap: "lg", align: "end" }, ([[costs.hepos, "hepos", brand(who)], [costs.byok, "byok", quiet("BYOK")]] as const).map(([amount, by, payer]) => amount &&
      h("col", {}, text("tile.value", paid(amount, by), { wrap: "none" }), text("tile.name", payer)))));
  const budget = ({ label, percent, text: said }: Budget, tone: Tone) => tile("budget", text("tile.name", quiet(label)),
    percent === undefined ? null : h("meter", meter(percent, tone === "ok" ? "success" : tones[tone], "used")), text("left", [{ t: said[0]!, s: tone === "ok" ? "" : tones[tone] }]));
  const spend = (item: Item) => {
    const { spending, session } = item, on = model.focus === "spend";
    const card = (...inside: Node[]) => h("col", { key: "spend", role: on ? "hepos.tiles.on" : "hepos.tiles", gap: "none", ...revealed(on) }, inside,
      session ? text("session", quiet(`Session  ${session[0]}`)) : null);
    if (!spending) return card(tile("value", text("tile.name", quiet(item.label)), text("left", [{ t: item.value }])));
    const { today, total, budgets: [first], left, calm, partial, month } = spending, who = partial ? "charged by hepos" : "hepos";
    // Without the day, the month is all there is to say.
    const both = !first || (!today?.hepos && !today?.byok && total?.hepos);
    return card(h("row", { gap: "none", align: "stretch", wrap: true }, amounts("Today", today, who), both ? amounts(month || "Month", total, who) : null, first ? budget(first, calm ? "ok" : item.tone) : null,
      left?.length ? tile("left", text("tile.name", quiet("Left")),
        left.slice(0, 3).map(({ text: [[name, says]], low }) => text("left", [{ t: name, s: low ? "warning strong" : "strong" }, { t: says, s: low ? "warning" : "muted" }]))) : null));
  };
  const row = (item: Item) => {
    const on = item.id === model.focus, needs = item.group === "needs", alarm = item.tone === "warn" || item.tone === "bad";
    return h("item", { key: item.id, label: item.label, value: !on && needs && item.action ? quiet(item.action) : undefined, ...revealed(on) },
      h("row", { role: "hepos.line", gap: "md", align: "start" }, h("icon", { name: icons[item.id] ?? "info", tone: tones[item.tone] }), text("name", on || needs ? strong(item.label) : [{ t: item.label }]),
        h("col", { role: "hepos.says", grow: 1 }, text(undefined, brand(item.value, alarm ? tones[item.tone] : needs ? "" : "muted")), on && item.detail ? text("detail", quiet(item.detail)) : null)));
  };
  const home = (hub: Hub) => {
    const active = hub.items.find(i => i.id === model.focus), needs = hub.items.some(i => i.group === "needs");
    const listed = (Object.keys(groups) as (keyof typeof groups)[]).flatMap(group => {
      const items = hub.items.filter(i => i.group === group);
      return items.length ? [h("row", { key: `head-${group}`, role: "hepos.head" }, text(undefined, group === "needs" ? [{ t: hub.headline, s: `${tones[hub.tone]} strong` }] : quiet(groups[group]))), ...items.map(row)] : [];
    });
    return [spend(hub.items[0]!),
      needs ? null : h("row", { key: "calm", role: "hepos.calm", gap: "md", align: "center" }, h("icon", { name: shapes[hub.tone], tone: tones[hub.tone] }), text(undefined, brand(hub.headline, "strong"))),
      h("list", { key: "rows", role: "hepos.rows", selected: model.focus === "spend" ? null : model.focus, onSelect: safe(focus), onActivate: safe(id => press(`act:${id}`)) }, listed),
      note(hub.notice),
      bar([button("Refresh", "key:r", false, "r"), picksModel(hub) ? button("Model", "key:m", false, "m") : null,
        model.arena ? button(model.arena.label, "key:j", false, "j") : null],
        [active?.action && active.id !== "spend" ? button("Details", "key:right", false, "right") : null, button(active?.action ?? "Details", "key:enter", true, "enter")])];
  };

  // ------------------------------------------------------------------ what is left and spent
  // The same facts in columns and in lines: Tern shows the one that fits. chars is what the columns that must stay take
  // at their widest, of which Tern counts 24 at most for the one that can shrink.
  const forms = (key: string, chars: number, columns: Props, ...lines: Node[]) => {
    const size = chars <= 45 ? "" : ".long", table = h("table", { role: "hepos.table", ...columns });
    return chars > 60 ? h("col", { key, gap: "md" }, lines) : [h("col", { key, role: `hepos.columns${size}` }, table), h("col", { key: `${key}-lines`, role: `hepos.lines${size}`, gap: "md" }, lines)];
  };
  const widest = (list: (string | undefined)[]) => Math.max(0, ...list.map(s => s?.length ?? 0));
  const limits = (sources: Source[], at: number) => {
    const all = limitRows(sources, at);
    type Row = (typeof all)[number]["limits"][number];
    // Without a figure there is a reason, and it stands with the name.
    const named = ({ name, said, bar, role }: Row): Spans => bar !== undefined ? quiet(name[0]) : /^Shows/.test(said[1] ?? "") ? brand(said[1]!, words.faint) : [...quiet(`${name[0]} · `), { t: (said.length > 2 ? said.at(-1)! : said[0]!).replace(/^[A-Z](?=[a-z])/, s => s.toLowerCase()), s: role ? words[role] : "muted" }];
    const figure = ({ said, bar, role }: Row): Spans => bar === undefined ? [] : [{ t: said.at(-1)!, s: role ? words[role] : "" }];
    const lines = all.flatMap(({ source, limits, about, none }, i) => {
      const who = { text: source.hepos ? brand(source.name) : strong(source.name), icon: source.hepos ? undefined : `provider:${source.provider}` }, plan = quiet(source.plan ?? "");
      if (!limits.length) return [{ id: `${i}`, cells: { who, plan, limit: quiet(none) } }];
      return limits.flatMap((l, j) => [{ id: `${i}-${j}`, title: [l.bar === undefined ? `${l.name[0]}: ${l.said[0]}` : "", j ? "" : about].filter(Boolean).join(" · ") || undefined, cells: { ...(j ? {} : { who, plan }),
        limit: [...named(l), ...quiet(!j && about && !source.signedOut ? ` · ${about}` : "")], bar: l.bar === undefined ? "" : { meter: meter(l.bar, l.role ? words[l.role]! : source.hepos ? "success" : "info", "left") },
        left: figure(l), reset: quiet(l.resets[0] ?? "") } }, ...l.notes.map((said, k) => ({ id: `${i}-${j}-${k}`, cells: { limit: quiet(said) } }))]);
    });
    const cols = [{ id: "who", priority: 5 }, { id: "plan" }, { id: "limit", grow: 1, priority: 7 }, { id: "bar", grow: 1, priority: 2 }, { id: "left", align: "end", priority: 6 }, { id: "reset", align: "end", priority: 1 }];
    return [heading("What you have left"), forms("limits", widest(sources.map(s => s.name)) + 2 + 24 + widest(all.flatMap(({ limits }) => limits.map(l => l.bar === undefined ? "" : l.said.at(-1)))), { cols, rows: lines },
      all.map(({ source, limits, about, none }) => h("col", { gap: "xs" },
        text(undefined, [...(source.hepos ? brand(source.name) : strong(source.name)), { t: [source.plan, about].filter(Boolean).map(s => ` · ${s}`).join(""), s: "muted" }]),
        limits.length ? limits.flatMap(l => [h("row", { gap: "md" }, h("col", { grow: 1 }, text(undefined, named(l))), l.bar === undefined ? null : text(undefined, [...figure(l), ...quiet(l.resets[0] ? ` · ${l.resets[0]}` : "")])), ...l.notes.map(s => text(undefined, quiet(s)))]) : text(undefined, quiet(none)))))];
  };
  const spent = (spending: Spending, tone: Tone) => {
    const { today, total, models, month, partial } = spending, most = Math.max(...models.map(m => m.tokens), 1), byok = [today, total, ...models].some(c => c?.byok), all = [
      ...[{ id: "today", name: strong("Today"), c: today }, { id: "month", name: strong("Month"), c: total }].flatMap(({ c, ...row }) => c ? [{ ...row, c, load: c.load?.[0] ?? "", share: undefined }] : []),
      ...models.map((c, i) => ({ id: `${i}`, name: [{ t: c.name }], c, load: c.amount, share: c.tokens / most }))];
    const cost = (c: Costs) => [...(c.workspace && c.byok ? quiet("workspace key ") : []), ...paid(c.byok, "byok")], who = brand(partial ? "charged by hepos" : "hepos");
    const cols = [{ id: "name", head: month, truncate: "middle", grow: 1, priority: 7 }, { id: "share", grow: 1, priority: 1 }, ...(all.some(({ load }) => load) ? [{ id: "tokens", head: "Tokens", align: "end", priority: 2 }] : []), { id: "hepos", head: who, align: "end", priority: 5 }, ...(byok ? [{ id: "byok", head: "BYOK", align: "end", priority: 4 }] : [])];
    const budgets = budgetsOf(spending);
    const chars = Math.min(24, widest(all.map(({ name }) => name[0]!.t))) + widest([partial ? "charged by hepos" : "hepos", ...all.map(({ c }) => c.hepos)]) + widest(all.map(({ c }) => c.byok && `${c.workspace ? "workspace key " : ""}${c.byok}`));
    return [all.length ? [heading("Spent"), forms("spent", chars, { cols, rows: all.map(({ id, name, c, load, share }) => ({ id, cells: { name, tokens: quiet(load), hepos: paid(c.hepos, "hepos"), byok: cost(c),
        // hepos and BYOK can share only the last row, the sum of the rest.
        share: share === undefined ? "" : { meter: meter(share * 100, c.byok && c.hepos ? "neutral" : c.byok ? "info" : "success", "tokens, against the most used model") } } })) },
      all.map(({ name, c, load }) => h("col", {}, text(undefined, [...name, ...quiet(load && ` · ${load}`)]),
        c.hepos ? text(undefined, [...who, { t: " " }, ...paid(c.hepos, "hepos")]) : null, c.byok ? text(undefined, [...quiet("BYOK "), ...cost(c)]) : null)))] : null,
      budgets.length ? [heading("Budgets"), ...budgets.map((b, i) => {
        const own = i || spending.calm ? "ok" : tone;
        return h("col", { key: `budget-${i}`, gap: "xs" }, h("row", { gap: "md", align: "center" }, text(undefined, quiet(b.label)), b.percent === undefined ? null : h("meter", { ...meter(b.percent, own === "ok" ? "success" : tones[own], "used"), grow: 1 })),
          text(undefined, [{ t: b.text[0]!, s: own === "ok" ? "" : tones[own] }]));
      })] : null,
      spending.notes.length ? text(undefined, quiet(spending.notes.join(" · ")), { key: "notes" }) : null];
  };
  // Keep the full calendar even when recording began recently. A null cell means unknown, not zero.
  const year = (year: Year) => {
    const { level, about: [about] } = activity(year), start = Date.parse(year.from), offset = (new Date(start).getUTCDay() + 6) % 7;
    const total = Math.round((Date.parse(year.to) - start) / day) + 1, weeks = Math.ceil((total + offset) / 7), month = (at: Date) => at.toLocaleDateString("en", { month: "short", timeZone: "UTC" });
    const empty = () => Array.from({ length: 7 }, () => Array<unknown>(weeks).fill(null)), cells = empty(), tips = empty(), cols = [];
    for (let i = 0; i < total; i++) {
      const at = new Date(start + i * day), date = at.toISOString().slice(0, 10), n = year.days.get(date) ?? 0, week = Math.floor((i + offset) / 7), weekday = (i + offset) % 7;
      if ((at.getUTCDate() === 1 || (!i && at.getUTCDate() <= 7)) && week < weeks - 2) cols.push({ at: week, label: month(at) });
      if (date < year.since) continue;
      cells[weekday]![week] = level(n) / 4;
      tips[weekday]![week] = `${spell(date)} · ${n.toLocaleString("en")} request${n === 1 ? "" : "s"}`;
    }
    return h("col", { key: "year", gap: "sm" }, heading("Your last year", about), h("chart", { role: "hepos.year", kind: "heatmap", cells, tips, cols, rows: ["Mon", "", "Wed", "", "Fri", "", ""], token: "muted", size: "sm" }));
  };
  const spendPage = (page: Page, spending: Spending) => [spending.limits?.sources.length ? limits(spending.limits.sources, spending.limits.at) : null, spent(spending, page.tone ?? "ok"),
    spending.year?.days.size ? year(spending.year) : null, note(model.hub.notice), bar([button("Back", "key:esc", false, "esc")], (page.options ?? []).map(o => button(o.label, `choose:${o.id}`, true, "enter")))];

  // ------------------------------------------------------------------ questions, lists, facts and work under way
  const line = (words: string) => !words ? h("spacer", { size: "sm" }) : words === support ? text(undefined, quiet(words.slice(0, -1))) : /^(?:hep|claude) [a-z].* --/.test(words) ? text(undefined, [{ t: words, s: "code" }])
    // An identifier is there to compare. The name before it is what a person reads.
    : text(undefined, words.split(/( \([\da-f-]{36}\))/).flatMap((t, i) => i % 2 ? quiet(t) : brand(t)));
  const options = (page: Page, list: Option[], on: Option | undefined) => h("list", { key: "options", role: "hepos.rows", selected: on?.id === undefined ? null : `o:${on.id}`, max: { lines: 10 }, empty: quiet("No match"), onSelect: safe(choose), onActivate: safe(id => press(`choose:${id.slice(2)}`)) },
    list.map(o => h("item", { key: `o:${o.id}`, label: o.label }, h("row", { role: "hepos.line", gap: "md", align: "start" }, h("col", { role: "hepos.says", grow: 1 }, text(undefined, o === on ? strong(o.label) : [{ t: o.label }]), o.note ? text("detail", quiet(o.note)) : null)))));
  const field = (page: Page, placeholder: string, more?: Node) => h("row", { key: "field", role: "hepos.search", align: "center", gap: "md" },
    // The keys stay with the panel: Tern asks for a field that was clicked, and gets nothing.
    h("input", { key: "search", grow: 1, placeholder, text: page.filter, cursor: page.filter!.length, sendable: false, onFocus: () => {} }), more);
  const plain = (page: Page) => {
    const list = matching(page), on = list[page.index ?? 0], { address, busy } = page;
    const few = page.filter === undefined && list.length <= 4 && list.reduce((n, o) => n + o.label.length, 0) <= 60 && (asks(page) || !list.some(o => o.note));
    return [page.head ? h("row", { key: "head", gap: "sm", align: "center" }, busy ? h("spinner", { style: "dots" }) : h("icon", { name: shapes[page.tone ?? "note"], tone: tones[page.tone ?? "note"] }), h("col", { grow: 1 }, text(undefined, brand(page.head, "strong")))) : null,
      page.lines?.length ? h("col", { key: "lines", gap: page.lines.includes("") ? "sm" : "md" }, page.lines.map(line)) : null,
      few ? list.filter(o => o.note).map(o => text(undefined, quiet(`${o.label}: ${o.note}`))) : null,
      address ? text(undefined, quiet(address.words), { key: "address" }) : null,
      page.filter !== undefined ? field(page, page.suggestion ?? (page.complete ? "Search channels · Tab to complete" : "Search")) : null,
      page.suggestion ? on ? null : text("detail", quiet("Start with a letter. Use up to 64 letters, numbers, hyphens or underscores.")) : few || busy ? null : options(page, list, on),
      note(model.hub.notice),
      bar([asks(page) ? null : button(busy ? "Cancel" : "Back", "key:esc", false, "esc"), address ? button("Show address", "key:a", false, "a") : null, address?.copied ? button("Copy again", "key:c", false, "c") : null],
        // Back on the left and on to the right, as the arrows go.
        busy ? [] : few ? (asks(page) ? [...list.filter(o => o.id === "no"), ...list.filter(o => o.id !== "no")] : list).map(o => button(o.label, `choose:${o.id}`, o === on, o === on ? "enter" : o.id === "no" ? "esc" : undefined)) : on ? [button(page.suggestion ? on.label : "Choose", "key:enter", true, "enter")] : [])];
  };

  // ------------------------------------------------------------------ the search for MCP servers
  const found = (page: Page, search: Search) => {
    const list = page.options ?? [], on = list[page.index ?? 0], { told, behind, tail } = search, does = told ? told.does : behind ? undefined : on?.does;
    const says = (o: Option): Spans => [{ t: o.says?.[0] ?? "", s: o.tone === "wait" || o.tone === "warn" ? tones[o.tone] : "muted" }];
    return [field(page, "Search every server", behind ? h("spinner", { style: "dots" }) : null),
      told ? h("row", { key: "told", gap: "sm", align: "center" }, h("icon", { name: shapes[told.tone], tone: tones[told.tone] }), h("col", { grow: 1 }, text(undefined, brand(told.words, "strong"))))
        : h("list", { key: "options", role: "hepos.rows", selected: on ? `o:${on.id}` : null, max: { lines: 12 }, empty: quiet(`Reading the servers${search.from ? ` of ${search.from}` : ""}…`), onSelect: safe(choose), onActivate: safe(id => press(`choose:${id.slice(2)}`)) },
          list.map(o => h("item", { key: `o:${o.id}`, label: o.label }, h("row", { role: "hepos.line", gap: "md", align: "start" }, h("icon", { name: "plug", tone: tones[o.tone ?? "note"] }), text("server", o === on ? strong(o.label) : [{ t: o.label, s: o.tone === "off" ? "muted" : "" }]),
            h("col", { role: "hepos.says", grow: 1 }, text(undefined, says(o)), o === on && o.about ? text("detail", quiet(o.about)) : null))))),
      tail && !told ? text(undefined, quiet(tail), { key: "tail" }) : null, note(model.hub.notice),
      bar([button("Back", "key:esc", false, "esc")], does ? [button(does, "key:enter", true, "enter")] : [])];
  };

  // ------------------------------------------------------------------ the sheet, its keys and its clicks
  const drawn = signal(0), scrolled = signal<{ by: string; n: number } | undefined>(undefined);
  let shown: Page | undefined, turn = 0, since = Date.now(), seen = "", moves = 0, type = (_: string) => {};
  // Another page has names of its own, so that a late click on the page before it finds nothing.
  const current = () => {
    if (model.page !== shown) { shown = model.page; turn++; since = Date.now(); }
    return shown;
  };
  // The row that the keys chose comes into view.
  const revealed = (on: boolean) => {
    if (on && seen !== model.focus) { seen = model.focus; moves++; }
    return on ? { reveal: { at: "nearest", n: moves } } : {};
  };
  const paint = () => drawn.set(drawn.peek() + 1);
  const focus = (id: string) => { if (!model.page && model.hub.items.some(i => i.id === id)) { model.focus = id; paint(); } };
  const choose = (id: string) => {
    const { page } = model, at = page ? matching(page).findIndex(o => `o:${o.id}` === id) : -1;
    if (!page || at < 0) return;
    page.search?.seen();
    move(page, at - (page.index ?? 0));
    paint();
  };
  // A click only does what a key does: it goes to its row, or its choice, and presses Enter there.
  const press = (what: string) => {
    current();
    if (Date.now() - since < settled) return;
    const [does, id] = what.split(/:(.*)/s) as [string, string];
    if (does === "key") return type(keys[id as Press]);
    if (does === "act") focus(id);
    else choose(`o:${id}`);
    type(keys.enter);
  };
  const safe = (work: (id: string) => void) => (id: string) => safely(model, () => work(id), undefined);
  const guarded = <T>(work: () => T, instead: T) => () => { drawn(); return safely(model, work, instead); };
  const scroll = (key: Key): boolean => {
    const by = { pageup: "page-up", pagedown: "page-down", up: "line-up", down: "line-down" }[key.id.toLowerCase()], { page } = model;
    if (!by || page?.search || (/^line/.test(by) && (!page || matching(page).length > 1 || page.busy))) return false;
    scrolled.set({ by, n: (scrolled.peek()?.n ?? 0) + 1 });
    return true;
  };
  return (terminal, theme, names, done) => {
    const own = rows({ ...terminal, requestRender: paint }, theme, names, result => { own.dispose(); done(result); });
    type = own.handleInput;
    try {
      return h("overlay", { key: "hepos", role: roles.sheet, anchor: "center", modal: true,
        size: guarded(() => model.page && !model.page.spending && !model.page.search ? "md" : "lg", "lg"),
        icon: guarded(() => model.page && asks(model.page) ? "help" : "chart", "chart"),
        head: guarded(() => { const { page } = model; return !page ? brand("hepos") : asks(page) ? brand(page.title) : [...brand("hepos"), { t: "  ›  " }, ...brand(page.title)]; }, []),
        meta: guarded(() => { const { page, hub } = model; return quiet(page?.spending?.month ?? (page?.search ? page.search.from : `${hub.env} · ${hub.scope}`)); }, []),
        onKey: (key: Key) => { if (key.kind === "release") return false; safely(model, () => { if (!scroll(key)) type(key.raw); }, undefined); return true; },
        onPaste: ({ text }: { text: string }) => { type(`\x1b[200~${text}\x1b[201~`); return true; },
        onAction: safe(press),
      }, guarded(() => {
        const page = current(), list = page ? matching(page) : [];
        if (page) page.index = Math.max(0, Math.min(page.index ?? 0, list.length - 1));
        return h("col", { key: `page-${turn}`, role: "hepos.body", gap: "md", scroll: () => scrolled() },
          !page ? home(model.hub) : page.search ? found(page, page.search) : page.spending ? spendPage(page, page.spending) : plain(page));
      }, null)) as ReturnType<ReturnType<Native>>;
    } catch {
      return own;
    }
  };
}
