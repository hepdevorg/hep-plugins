/** @jsxImportSource @oh-my-pi/pi-tui */
// THROWAWAY PROTOTYPE of a design. Draws the panel's own model with Tern's elements instead of ANSI rows. What a key
// does stays where it is today: screen() in panel-view.ts. Data here is example data.
import { signal, untrack } from "@oh-my-pi/pi-tui";
import type { Hub, Item, Tone } from "./hub.ts";
import { choose, matching, type Model, type Option, type Page } from "./panel-layout.ts";
import { screen } from "./panel-view.ts";
import { ago } from "./panel-state.ts";
import type { Costs, Spending } from "./spend-view.ts";
import type { Limit, Source } from "./limits.ts";

type Spans = { t: string; s?: string }[];
export type Look = "sheet" | "panes";
const tones: Record<Tone, string> = { ok: "success", wait: "accent", warn: "warning", bad: "error", note: "neutral", off: "muted", busy: "pending" };
const icons: Record<string, string> = { spend: "chart", approvals: "inbox", todo: "message", brain: "brain", lesson: "lightbulb", workspace: "users", gateway: "cpu", hepm: "plug", registry: "box" };
const wordOf: Record<string, string> = { needs: "Needs you", glance: "At a glance", connections: "Connections" };
const quiet = (t: string): Spans => [{ t, s: "muted" }], dim = (t: string): Spans => [{ t, s: "dim" }];

export function nativeView(model: Model, look: Look, close: () => void, signalOf: AbortSignal, profile: string) {
  const rev = signal(0), scrolled = signal<{ by: "page-up" | "page-down"; n: number } | undefined>(undefined);
  const paint = () => rev.set(untrack(rev) + 1);
  model.render = paint;
  model.close = close;
  // The keys are today's. Only what a page says about its own scrolling is Tern's here.
  const { key, paste } = screen(model, s => s.length, { sign: s => s }, { requestRender: paint }, close, signalOf);
  const brand = (t: string): Spans => { const [a, , , b] = t.split(/(hep)(os)/); return t.includes("hepos") ? [{ t: `${a}hep`, s: "strong" }, { t: "os", s: "success strong" }, { t: b ?? "" }] : [{ t }]; };
  const money = (s: string | undefined, by: "hepos" | "byok"): Spans => !s?.trim() ? [] : /not known/.test(s) ? dim(s.trim()) : [{ t: s.trim(), s: by === "hepos" ? "success" : "info" }];
  const press = (act: string) => {
    const [what, id] = act.split(/:(.*)/s);
    const { page } = model;
    if (what === "close") return page ? page.done() : close();
    if (what === "choose" && page) return choose(page, id);
    if (what === "row") { model.focus = id!; return paint(); }
    if (what === "act") { model.focus = id!; return model.act(id!); }
    if (what === "more") return model.more(model.focus);
    if (what === "refresh") return model.refresh();
    if (what === "model") return model.act("gateway");
    if (what === "copy") return page?.address?.copy();
  };
  const Button = (p: { act: string; text: string; keys?: string[]; primary?: boolean; variant?: string }) =>
    <button key={p.act} text={p.text} keys={p.keys} variant={p.primary ? "primary" : p.variant ?? "default"} actions={{ click: p.act }} title={p.keys ? `${p.text} · ${p.keys.join(" ")}` : undefined} />;
  const Bar = (p: { left?: unknown[]; right: unknown[] }) => <row key="actions" role="omp.actions" align="center" gap="sm">{p.left as never}<spacer grow={1} />{p.right as never}</row>;

  // ---------------------------------------------------------------- the first page
  const Amount = (p: { name: string; costs: Costs | undefined }) => !p.costs ? null :
    <col key={p.name} role="hepos.tile" gap="xs" grow={1} actions={{ click: "act:spend" }}>
      <text role="hepos.tile.name" spans={quiet(p.name)} />
      <row gap="lg" align="end">
        {p.costs.hepos && <col><text role="hepos.tile.value" spans={money(p.costs.hepos, "hepos")} wrap="none" /><text role="hepos.tile.name" spans={brand("hepos")} /></col>}
        {p.costs.byok && <col><text role="hepos.tile.value" spans={money(p.costs.byok, "byok")} wrap="none" /><text role="hepos.tile.name" spans={quiet("BYOK")} /></col>}
      </row>
    </col>;
  const Left = (p: { spending: Spending }) => !p.spending.left?.length ? null :
    <col key="left" role="hepos.tile" gap="xs" grow={1} actions={{ click: "act:spend" }}>
      <text role="hepos.tile.name" spans={quiet("Left")} />
      {p.spending.left.slice(0, 3).map(({ text: [[name, says]], low }) => <text role="hepos.left" spans={[{ t: name, s: low ? "warning strong" : "strong" }, { t: says, s: low ? "warning" : "muted" }]} truncate="end" />)}
    </col>;
  const stats = (spend: Item) => {
    const { spending } = spend;
    if (!spending) return <text key="spend" spans={quiet(spend.value)} />;
    return <col key="spend" role={model.focus === "spend" ? "hepos.tiles.on" : "hepos.tiles"} gap="none">
      <row gap="none" align="stretch" wrap><Amount name="Today" costs={spending.today} /><Amount name={spending.month || "Month"} costs={spending.total} /><Left spending={spending} /></row>
      {spend.session ? <text role="hepos.session" spans={[{ t: "Session  ", s: "muted" }, { t: spend.session[0]!, s: "muted" }]} wrap="word" /> : null}
    </col>;
  };
  const row = (item: Item) => {
    const on = item.id === model.focus;
    return <item key={item.id} label={item.label}
      value={!on && item.group === "needs" && item.action ? quiet(item.action) : undefined}>
      <row role="hepos.line" gap="md" align="start">
        <icon name={icons[item.id] ?? "info"} tone={tones[item.tone] as never} />
        <text role="hepos.name" spans={[{ t: item.label, s: on || item.group === "needs" ? "strong" : "" }]} />
        <col role="hepos.says" grow={1}>
          <text spans={[{ t: item.value, s: item.tone === "warn" || item.tone === "bad" ? tones[item.tone] : item.group === "needs" ? "" : "muted" }]} wrap="word" />
          {on && item.detail ? <text role="hepos.detail" spans={quiet(item.detail)} wrap="word" /> : null}
        </col>
      </row>
    </item>;
  };
  const list = (hub: Hub) => {
    const groups = ["needs", "glance", "connections"].map(group => [group, hub.items.filter(i => i.group === group)] as const).filter(([, items]) => items.length);
    return <list key="rows" role="hepos.rows" selected={model.focus} onSelect={id => press(`row:${id}`)} onActivate={id => press(`act:${id}`)}>
      {groups.flatMap(([group, items]) => [
        <row key={`head-${group}`} role="hepos.head" gap="sm" align="center"><text spans={group === "needs" ? [{ t: hub.headline, s: `${tones[hub.tone]} strong` }] : quiet(wordOf[group]!)} /></row>,
        ...items.map(row),
      ])}
    </list>;
  };
  const notice = (hub: Hub) => { const n = hub.notice; return !n ? null : <text key="notice" spans={typeof n === "string" ? quiet(n) : [{ t: n.words[0]!, s: n.failed ? "warning" : "muted" }]} truncate="end" />; };
  const home = () => {
    const { hub } = model, active = hub.items.find(i => i.id === model.focus);
    return [stats(hub.items[0]!), hub.items.some(i => i.group === "needs") ? null : <row key="calm" role="hepos.calm" gap="md" align="center"><icon name={hub.tone === "ok" ? "check" : "info"} tone={tones[hub.tone] as never} /><text spans={[{ t: hub.headline, s: "strong" }]} wrap="word" /></row>, list(hub),
      <Bar left={[<Button act="refresh" text="Refresh" keys={["r"]} variant="quiet" />, <Button act="model" text="Model" keys={["m"]} variant="quiet" />, notice(hub)]}
        right={[active?.action && active.id !== "spend" ? <Button act="more" text="Details" keys={["right"]} /> : null, <Button act={`act:${model.focus}`} text={active?.action ?? "Details"} keys={["enter"]} primary />]} />];
  };

  // ---------------------------------------------------------------- what is spent and left
  const windowName = (l: Limit) => { const day = 86_400, s = l.seconds ?? 0, of = { opus: "Opus", sonnet: "Sonnet", fable: "Fable", other: "other models" }[l.models ?? ""];
    const base = { window: !s ? "Usage window" : s % day === 0 ? `${s / day} days` : `${s / 3600} hours`, key_limit: "Key credit limit", account: "Its limits", quota: `Your ${{ day: "daily ", week: "weekly ", month: "monthly " }[l.period ?? ""] ?? ""}quota`, budget: `Workspace ${{ day: "daily ", week: "weekly ", month: "monthly " }[l.period ?? ""] ?? ""}budget`, credits: "hepos credits", other: "Another limit" }[l.kind];
    return of ? `${base}, ${of}` : base; };
  const when = (at: number, now: number) => { const d = new Date(at), clock = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date(now).toDateString() ? clock : at - now < 6 * 864e5 ? `${d.toLocaleDateString("en", { weekday: "short" })} ${clock}` : d.toLocaleDateString("en", { month: "short", day: "numeric" }); };
  const said = (s: Source, l: Limit): Spans => l.reading === "available" ? quiet("Available") : l.reading === "never_funded" ? quiet("None added") : l.reading === "never" ? dim(s.provider === "openrouter" ? "Shows after hepos next checks the key" : "Shows after your next request") : l.reading === "reset_passed" ? dim("Reset, not read since") : l.reading === "not_reported" ? dim("Not reported")
    : l.reached ? [{ t: "Used up", s: l.moves ? "warning" : "error" }] : l.left === undefined ? dim("Not known") : [{ t: `${l.left}%`, s: l.left < 10 ? "warning" : "" }];
  // A sentence stands in place of the name, which is then the tooltip: beside the figures it would take the room of the bars.
  const long = (s: Source, l: Limit) => l.reading !== "read" || !l.reached && l.left === undefined;
  const limits = ({ sources, at }: NonNullable<Spending["limits"]>) => <table key="limits" role="hepos.table"
    cols={[{ id: "who", priority: 5 }, { id: "plan", priority: 0 }, { id: "limit", grow: 1, priority: 7 }, { id: "bar", grow: 1, priority: 2 }, { id: "left", align: "end", priority: 6 }, { id: "reset", align: "end", priority: 1 }] as never}
    rows={sources.flatMap((s, i) => (s.limits.length ? s.limits : [undefined]).map((l, j) => {
      const old = s.read !== undefined && at - s.read >= 36e5 ? ` · read ${ago(s.read, at)}` : "", figure = l && l.reading === "read" && (l.reached || l.left !== undefined);
      return { id: `${i}-${j}`, title: [l && long(s, l) ? windowName(l) : "", old.slice(3)].filter(Boolean).join(" · ") || undefined, cells: {
        who: j ? "" : { text: [...(s.hepos ? brand("hepos") : [{ t: s.name, s: "strong" }])], icon: s.hepos ? undefined : `provider:${s.provider}` },
        plan: j ? "" : quiet(s.plan ?? ""), limit: !l ? quiet("No limit") : long(s, l) ? [...quiet(/^Shows|^Reset/.test(said(s, l)[0]!.t) ? "" : `${windowName(l)} · `), ...said(s, l).map(w => ({ ...w, t: /^Shows|^Reset/.test(w.t) ? w.t : w.t.toLowerCase() }))] : quiet(windowName(l) + (j ? "" : old)), bar: figure ? { meter: { value: l!.reached ? 0 : l!.left! / 100, tone: l!.reached ? "error" : l!.left! < 10 ? "warning" : s.hepos ? "success" : "info", title: "left" } } : "",
        left: l && !long(s, l) ? said(s, l) : "", reset: figure && l!.resets ? quiet(`resets ${when(l!.resets, at)}`) : "" } };
    })) as never} />;
  const spent = (s: Spending) => {
    const most = Math.max(...s.models.map(m => m.tokens), 1), byok = [s.today, s.total, ...s.models].some(c => c?.byok);
    const line = (id: string, name: Spans, c: Costs & { load?: string[] } | undefined, share?: number, amount?: string) => c ? [{ id, cells: { name: { text: name }, share: share === undefined ? "" : { meter: { value: share, tone: c.byok && c.hepos ? "neutral" : c.byok ? "info" : "success", title: "tokens, against the most used model" } }, tokens: quiet(amount ?? c.load?.[0] ?? ""), hepos: money(c.hepos, "hepos"), byok: [...(c.workspace && c.byok ? quiet("workspace key ") : []), ...money(c.byok, "byok")] } }] : [];
    return <table key="spent" role="hepos.table" cols={[{ id: "name", head: s.month, truncate: "middle", grow: 1, priority: 7 }, { id: "share", grow: 1, priority: 1 }, { id: "tokens", head: "Tokens", align: "end", priority: 2 }, { id: "hepos", head: brand("hepos"), align: "end", priority: 5 }, ...(byok ? [{ id: "byok", head: "BYOK", align: "end", priority: 4 }] : [])] as never}
      rows={[...line("today", [{ t: "Today", s: "strong" }], s.today), ...line("month", [{ t: "Month", s: "strong" }], s.total), ...s.models.flatMap(m => line(`m-${m.name}`, [{ t: m.name }], m, m.tokens / most, m.amount))] as never} />;
  };
  const year = (y: NonNullable<Spending["year"]>) => {
    const day = 864e5, first = Math.max(Date.parse(y.from), Date.parse(y.since)), offset = (new Date(first).getUTCDay() + 6) % 7, total = Math.round((Date.parse(y.to) - first) / day) + 1, weeks = Math.ceil((total + offset) / 7);
    const sorted = [...y.days.values()].filter(Boolean).sort((a, b) => a - b), cut = (q: number) => sorted[Math.floor(sorted.length * q)] ?? 0, cells: (number | null)[][] = Array.from({ length: 7 }, () => Array(weeks).fill(null)), tips: (string | null)[][] = cells.map(r => [...r]), cols: { at: number; label: string }[] = [{ at: 0, label: new Date(first).toLocaleDateString("en", { month: "short", timeZone: "UTC" }) }];
    for (let i = 0; i < total; i++) { const at = new Date(first + i * day), key = at.toISOString().slice(0, 10), n = y.days.get(key) ?? 0, w = Math.floor((i + offset) / 7); if (at.getUTCDate() === 1 && w > 2 && w < weeks - 2) cols.push({ at: w, label: at.toLocaleDateString("en", { month: "short", timeZone: "UTC" }) }); if (key < y.since) continue;
      cells[(i + offset) % 7]![w] = !n ? 0 : n <= cut(.25) ? .25 : n <= cut(.5) ? .5 : n <= cut(.75) ? .75 : 1; tips[(i + offset) % 7]![w] = `${at.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" })} · ${n.toLocaleString("en")} requests`; }
    const all = sorted.reduce((a, b) => a + b, 0), since = new Date(y.since).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
    return <col key="year" gap="sm"><Head t="Your last year" meta={`${all.toLocaleString("en")} requests on ${sorted.length} days · since ${since}`} /><chart kind="heatmap" cells={cells} tips={tips} cols={cols} rows={["Mon", "", "Wed", "", "Fri", "", ""]} token="muted" size="sm" /></col>;
  };
  const Head = (p: { t: string; meta?: string }) => <row key={`h-${p.t}`} role="hepos.title" gap="sm" align="baseline"><text spans={[{ t: p.t, s: "strong" }]} />{p.meta && <text spans={quiet(p.meta)} truncate="end" />}</row>;
  const money_ = (page: Page) => { const s = page.spending!;
    return [s.limits?.sources.length ? [<Head t="What you have left" />, limits(s.limits)] : null, <Head t="Spent" />, spent(s), s.notes.length ? <text key="notes" spans={quiet(s.notes.join(" · "))} wrap="word" /> : null, s.year ? year(s.year) : null,
      <Bar left={[<Button act="close" text="Back" keys={["esc"]} variant="quiet" />]} right={(page.options ?? []).map(o => <Button act={`choose:${o.id}`} text={o.label} keys={["enter"]} primary />)} />]; };

  // ---------------------------------------------------------------- every other page
  const plain = (page: Page) => {
    const options = matching(page), at = options[page.index ?? 0]?.id, few = page.filter === undefined && options.length <= 4, { address } = page;
    return [page.head ? <row key="head" gap="sm" align="center">{page.busy ? <spinner style="dots" /> : <text spans={[{ t: "●", s: tones[page.tone ?? "note"] }]} />}<text spans={[{ t: page.head, s: "strong" }]} wrap="word" grow={1} /></row> : null,
      ...(page.lines ?? []).filter(Boolean).map((l, i) => <text key={`l${i}`} spans={/^(hep|claude) .* --/.test(l) ? [{ t: l, s: "code" }] : l === "For support:" ? quiet("For support") : l.includes("hepos") ? brand(l) : l.split(/( \([0-9a-f-]{36}\))/).map(t => ({ t, s: /^ \([0-9a-f-]{36}\)$/.test(t) ? "muted" : "" }))} wrap="word" />),
      address ? <text key="address" spans={dim(address.words)} wrap="word" /> : null,
      page.filter !== undefined ? <input key="search" placeholder="Search" text={page.filter} cursor={page.filter.length} sendable={false} /> : null,
      few ? null : <list key="options" role="hepos.rows" selected={at ?? null} filter={page.filter || undefined} max={{ lines: 10 }} empty={dim("No match")} onSelect={id => { page.index = options.findIndex(o => o.id === id); paint(); }} onActivate={id => press(`choose:${id}`)}>{options.map(o => <item key={o.id} label={o.label} detail={o.note} />)}</list>,
      <Bar left={page.options?.some(o => o.id === "no") ? [] : [<Button act="close" text={page.busy ? "Cancel" : "Back"} keys={["esc"]} variant="quiet" />, address?.copied ? <Button act="copy" text="Copy the address" keys={["c"]} /> : null]}
        right={few ? options.map(o => <Button act={`choose:${o.id}`} text={o.label} keys={o.id === at ? ["enter"] : undefined} primary={o.id === at} />) : [<Button act={`choose:${at}`} text="Choose" keys={["enter"]} primary />]} />];
  };

  // ---------------------------------------------------------------- the search
  const search = (page: Page) => {
    const s = page.search!, options = page.options ?? [], on = options[page.index ?? 0], does = s.told ? s.told.does : s.behind ? undefined : on?.does;
    const said = (o: Option): Spans => [{ t: o.says?.[0] ?? "", s: o.tone === "wait" || o.tone === "warn" ? tones[o.tone] : "muted" }];
    return [<row key="field" role="hepos.search" align="center" gap="md"><input key="search" grow={1} placeholder="Search every server" text={page.filter ?? ""} cursor={(page.filter ?? "").length} sendable={false} />{s.behind ? <spinner style="dots" /> : null}</row>,
      s.told ? <row key="told" gap="sm" align="center"><text spans={[{ t: "●", s: tones[s.told.tone] }]} /><text spans={[{ t: s.told.words, s: "strong" }]} wrap="word" grow={1} /></row>
        : <list key="options" role="hepos.rows" selected={on?.id ?? null} max={{ lines: 12 }} empty={quiet(`Reading the servers${s.from ? ` of ${s.from}` : ""}…`)} onSelect={id => { page.index = options.findIndex(o => o.id === id); page.search?.moved(); paint(); }} onActivate={id => press(`choose:${id}`)}>
          {options.flatMap(o => [<item key={o.id} label={o.label}>
            <row role="hepos.line" gap="md" align="start"><icon name="plug" tone={tones[o.tone ?? "note"] as never} /><text role="hepos.server" spans={[{ t: o.label, s: o === on ? "strong" : o.tone === "off" ? "muted" : "" }]} truncate="end" />
              <col role="hepos.says" grow={1}><text spans={said(o)} wrap="word" />{o === on && o.about ? <text role="hepos.detail" spans={quiet(o.about)} wrap="word" /> : null}</col></row>
          </item>])}
        </list>,
      s.tail && !s.told ? <text key="tail" spans={dim(s.tail)} /> : null,
      <Bar left={[<Button act="close" text="Back" keys={["esc"]} variant="quiet" />, notice(model.hub)]} right={[does ? <Button act={`choose:${on?.id ?? ""}`} text={does} keys={["enter"]} primary /> : null]} />];
  };

  // ---------------------------------------------------------------- the alternative: two panes, details beside the list
  const panes = () => {
    const { hub } = model, active = hub.items.find(i => i.id === model.focus)!, { spending } = hub.items[0]!;
    const groups = ["spend", "needs", "glance", "connections"].map(group => [group, hub.items.filter(i => i.group === group)] as const).filter(([, items]) => items.length);
    return [<row key="panes" align="stretch" gap="none">
      <list key="rows" role="hepos.side" selected={model.focus} onSelect={id => press(`row:${id}`)} onActivate={id => press(`act:${id}`)}>
        {groups.flatMap(([group, items]) => [group === "spend" ? null : <row key={`head-${group}`} role="hepos.head"><text spans={group === "needs" ? [{ t: hub.headline, s: `${tones[hub.tone]} strong` }] : quiet(wordOf[group]!)} /></row>,
          ...items.map(i => <item key={i.id} icon={icons[i.id]} tone={tones[i.tone] as never} label={i.label} value={i.id === "spend" ? money(i.spending?.today?.hepos, "hepos") : undefined} />)])}
      </list>
      <col key={`p-${active.id}`} role="hepos.preview" gap="md" grow={1}>
        {active.id === "spend" && spending ? [stats(active), spending.limits ? limits(spending.limits) : null, spent(spending)] : [<text role="hepos.preview.name" spans={[{ t: active.label, s: "strong" }]} />, <row gap="sm" align="center"><text spans={[{ t: "●", s: tones[active.tone] }]} /><text spans={[{ t: active.value }]} wrap="word" grow={1} /></row>, active.detail ? <text spans={quiet(active.detail)} wrap="word" /> : null]}
      </col>
    </row>, <Bar left={[<Button act="refresh" text="Refresh" keys={["r"]} variant="quiet" />, <Button act="model" text="Model" keys={["m"]} variant="quiet" />, notice(hub)]} right={[<Button act={`act:${model.focus}`} text={active.action ?? "Details"} keys={["enter"]} primary />]} />];
  };

  const title = () => { rev(); const { page } = model; return !page ? brand("hepos") : page.spending ? [...brand("hepos"), { t: "  ›  Spend", s: "" }] : page.options?.some(o => o.id === "no") ? [{ t: page.title }] : [...brand("hepos"), { t: `  ›  ${page.title}` }]; };
  return (
    <overlay key="hepos" role="omp.overlay.hepos" icon={() => { rev(); return model.page?.options?.some(o => o.id === "no") ? "help" : "chart"; }} anchor="center" size={() => { rev(); const { page } = model; return page && !page.spending && !page.search ? "md" : "lg"; }} modal
      head={title} meta={() => { rev(); const { page } = model; return quiet(page?.spending ? page.spending.month : page?.search ? page.search.from : profile); }} scroll={() => scrolled()}
      onKey={k => {
        if (k.kind === "release") return false;
        if ((k.id === "pageUp" || k.id === "pageDown") && model.page) { scrolled.set({ by: k.id === "pageUp" ? "page-up" : "page-down", n: (untrack(scrolled)?.n ?? 0) + 1 }); return true; }
        key(k.id === "space" ? " " : k.text && k.text.length === 1 ? k.text : k.id, k.raw);
        return true;
      }}
      onPaste={p => { paste(p.text); return true; }} onAction={act => press(act)}>
      {() => { rev(); return untrack(() => { const { page } = model; return <col key="body" gap="md">{page?.search ? search(page) : page?.spending ? money_(page) : page ? plain(page) : look === "panes" ? panes() : home()}</col>; }); }}
    </overlay>
  );
}
