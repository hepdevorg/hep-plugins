// /{{plugin}} in Claude Code: the panel omp and Pi have, drawn in a pane of Claude Code's own. Optional: where mods
// are off, Claude Code skips this file and the rest of the plugin works. Claude Code reads $ calls from the source,
// so $ is never stored or renamed.
import type { EngineInterface, EventOf, On, RenderSurface } from "claude-code";
import { after, brainProject, claudeActions, claudeCheckout, claudeExtra, claudeRoom, copy, startHep, unfinished, type Session } from "../scripts/claude-host.ts";
import { deferred, hepTools } from "../scripts/hep-tools.ts";
import { brandName, inks, type Role, type Span } from "../scripts/ink.ts";
import { choose, forward, insert, layout, matching, move, picksModel, retype, safely, wording, type Address, type Layout, type Model, type Page, type Row } from "../scripts/panel-layout.ts";
import { graphemes, sections } from "../scripts/panel-state.ts";
import { createPanel, type PanelContext } from "../scripts/panel-steps.ts";

const PANE = "{{plugin}}", FIELD = "text";
const pane = { id: PANE, title: "hepos", focus: true, closeOnEscape: true, rows: 28, columns: 72 } as const;
const target = { harness: "claude-code" as const, environment: "{{env}}" as const, provider: "{{provider}}", server: "{{hepm}}", plugin: "{{plugin}}" };
const gateways = { prod: "{{gateway_prod}}", qa: "{{gateway_qa}}" };
{{#if versioned}}
const loaded: string | undefined = "{{version}}";
{{else}}
const loaded: string | undefined = undefined;
{{/if}}
// The first Claude Code this was tested on. The one before it gives the facts as text. Older ones cannot start hep.
const drawable = "2.1.337", readable = "2.1.336";

// Claude Code gives no width, so this follows Unicode: wide letters and emoji take two cells.
const wide = /^(?:\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}])|\ufe0f/u;
const cells = (s: string) => /^[ -~]*$/.test(s) ? s.length : graphemes(s).reduce((n, g) => n + (wide.test(g) ? 2 : 1), 0);

// What the panel's colors are called in Claude Code's themes. The brand's green is not one of them.
const colors: Record<Exclude<Role, "hepos">, string> = { focus: "suggestion", quiet: "inactive", faint: "subtle", rule: "subtle", ok: "success", warn: "warning", bad: "error", byok: "ide" };
const green: Record<string, string> = { dark: "#86d489", "dark-daltonized": "#86d489", light: "#008e32", "light-daltonized": "#008e32" };

interface Shown { model: Model; screen: Layout; brand: string; page?: Page; scrolled: string; surface: RenderSurface; low: boolean; settled: boolean; below: number; columns: number; alone: boolean; field: boolean; typed: string; opened: number; keyed: boolean; terminal: boolean; refused?: string; command?: string; close(): void }
let shown: Shown | undefined;
// What stood in the prompt when the panel took the keys. $.state has it too, for a reload while the panel is open.
let draft = "", restoring = false;
let drawn = deferred<void>();
let interactive = false;
// From the command until the panel is there: Claude Code already sends what comes with an Enter.
let opening = false;

// Draws in the open pane until the panel or the person closes it.
async function show($: EngineInterface): Promise<(model: Model, signal: AbortSignal) => Promise<void>> {
  const [themes, all, type, lang, none, term, { platform }, surfaces] = await Promise.all([$.config.list(), $.env.get("LC_ALL"), $.env.get("LC_CTYPE"), $.env.get("LANG"), $.env.get("NO_COLOR"), $.env.get("TERM"), $.session.info(), $.session.surfaces()]);
  const theme = themes.find(row => row.key === "theme")?.value;
  const plain = { fg: (_: string, s: string) => s, bold: (s: string) => s };
  const ink = inks(plain, { LC_ALL: all, LC_CTYPE: type, LANG: lang, NO_COLOR: none, TERM: term }, platform === "linux" || platform === "wsl" ? "linux" : platform);
  return (model, signal) => new Promise<void>(resolve => {
    const close = () => {
      if (shown?.model === model) shown = undefined;
      model.render = () => {};
      resolve();
      void $.ui.close({ id: PANE }).catch(() => {});
      void restore($);
    };
    model.render = () => {
      // An address below the panel needs the lines that the panel has.
      const low = model.page?.address?.shown === "below";
      if (shown?.model === model && shown.low !== low) {
        shown.low = low;
        shown.settled = false;
        void back($, shown);
      }
      $.ui.invalidate("ui.render");
    };
    model.close = close;
    signal.addEventListener("abort", close, { once: true });
    // A theme that follows the terminal tells neither light nor dark. Its own green is readable on both.
    shown = { model, screen: layout(cells, ink), brand: green[String(theme)] ?? "success", scrolled: "", surface: "terminal", low: false, settled: false, below: 0, columns: 80, alone: false, field: false, typed: "", opened: Date.now(), keyed: false, terminal: surfaces.includes("terminal"), close };
    opening = false;
    drawn.resolve();
    model.render();
    const now = shown;
    void $.prompt.read().then(({ text }) => setAside($, now, text)).catch(() => {});
  });
}

function draw($: EngineInterface, e: EventOf["ui.render"] & { component: "Pane" }, now: Shown) {
  const { Box, Button, Input, Link, Text } = $.ui.resolve(e);
  const { bodyColumns: width, scroll: { bodyRows: height } } = e.props;
  const { model, screen, brand } = now, { page } = model, terminal = e.surface === "terminal", address = page?.address;
  now.surface = e.surface;
  // The lines below a pane above the prompt are known once that pane is low.
  if (now.low && !now.settled && (height <= 3 || !terminal || e.props.placement === "dock")) {
    now.settled = true;
    model.render();
  }
  // What Claude Code can spare below the panel once that is low: half of the window, less the prompt and the
  // low panel. The band below says it exactly, once it is drawn.
  now.below = e.viewport?.isFullscreen ? Math.floor(e.viewport.rows / 2) - (e.props.placement === "dock" ? 7 : 14) : Infinity;
  now.columns = e.viewport?.columns ?? 80;
  if (e.props.placement === "full") {
    now.alone = true;
    // Here only Esc works, and no key reaches the panel.
    return Box({ flexDirection: "column", children: (address?.shown === "alone" ? [page?.head ?? "", " ", "Open the address below.", " "] : [page?.head ?? wording(model.hub.notice)[0] ?? model.hub.headline, " ", "Esc Back"])
      .map(s => Text({ children: [s] })).concat(address?.shown === "alone" ? [Text({ children: [Link({ href: address.url })] })] : []) });
  }
  if (now.alone) {
    // Back from there, and the keys are in the prompt.
    now.alone = false;
    if (address) address.shown = undefined;
    void back($, now);
    model.render();
  }
  // A pane keeps its scroll across pages and sizes: each has to open on its first line.
  const size = `${width}x${height}`;
  if (now.page !== page || now.scrolled !== size) {
    now.page = page;
    now.scrolled = size;
    void $.ui.scroll({ in: PANE, to: "start" }).catch(() => {});
  }
  // A paste, and keys that arrive together, are never a key of the pane. Without a field they go to Claude's prompt, and
  // an Enter among them sends them. This one is not drawn, and what it gets goes into the panel's search, or nowhere.
  // Over an address there is none: a has to stay a key.
  const field = terminal && !address;
  if (terminal) {
    if (field && !now.field) void after($, 1).then(() => $.ui.focus({ requestId: PANE, key: FIELD })).catch(() => {});
    now.field = field;
  }
  const onInput = (typed: string) => {
    let at = 0;
    while (at < now.typed.length && typed[at] === now.typed[at]) at++;
    insert(model.page, typed.slice(at, at + Math.max(0, typed.length - now.typed.length)));
    now.typed = typed;
    model.render();
  };
  const spans = (line: Span[]) => line.flatMap(([text, role, strong]) => text.split(brandName).flatMap((s, i) => s ? [Text({
    ...(strong && { bold: true }), ...(i % 3 === 2 || role === "hepos" ? { color: brand } : role ? { color: colors[role] } : {}), children: [s],
  })] : []));
  const press = (id: string) => () => {
    if (!page) { model.focus = id; return model.act(id); }
    choose(page, id);
  };
  const button = (key: string, label: string, onPress: () => void, children = [Text({ children: [label] })]) => Button({ key, label, plain: true, onPress, children });
  const line = (row: Row, i: number) => {
    if (row.choices) return Box({ flexDirection: "row", columnGap: 2, children: row.choices.map(({ id, label, on }) =>
      button(`choice-${id}`, label, press(id), [Text({ ...(on && { bold: true, color: colors.focus }), children: [`${on ? "›" : " "} ${label}`] })])) });
    if (row.search && !terminal && page) return Input({ key: "search", label: "Search", value: "", onInput: value => { retype(page, value); model.render(); }, onSubmit: () => choose(page) });
    const label = row.line.map(([s]) => s).join("").trim();
    return Box({ key: `line-${i}`, children: row.id !== undefined ? [button(`row-${row.id}`, label || "Choose", press(row.id), spans(row.line))] : row.line.length ? spans(row.line) : [Text({ children: [" "] })] });
  };
  // Another app has no keys for these. In the terminal the last line names the keys.
  const extra = terminal ? [] : page ? [...(page.spending ? page.options ?? [] : []).map(o => button(`choice-${o.id}`, o.label, press(o.id))), ...(address ? [button("show", address.shown ? "Hide address" : "Show address", () => void reveal($, now, address)), ...(address.copied ? [button("copy", "Copy again", () => address.copy())] : [])] : []),
    button("back", page.busy ? "Cancel" : "Back", () => page.done())]
    : [button("details", "Details", () => model.more(model.focus)), button("refresh", "Refresh", () => model.refresh())];
  return Box({ flexDirection: "column", children: [...screen.pane(model, width, height).map(line),
    // Only a press may ask for the whole window. A key that the panel takes itself is none, so a hidden button has it.
    ...(terminal && address ? [Box({ display: "none", children: [Button({ key: "show", label: "Show address", plain: true, hotkey: "a", onPress: () => reveal($, now, address) })] })] : []),
    ...(field ? [Box({ display: "none", children: [Input({ key: FIELD, label: "Search", value: now.typed, autoFocus: true, onInput, onSubmit() {} })] })] : []),
    ...(extra.length ? [Box({ flexDirection: "row", columnGap: 2, children: extra })] : [])] });
}

// Below the panel's frame, or alone in the window where there is no room for all of it: never a part, never the frame.
async function reveal($: EngineInterface, now: Shown, address: Address) {
  const { model } = now, at = () => model.page?.address === address ? address.shown : undefined;
  if (address.shown === "below") address.shown = undefined;
  else if (!address.shown && now.below > Math.ceil(address.url.length / (now.columns - 5))) address.shown = "below";
  else address.shown = "alone";
  model.render();
  if (address.shown === "below") await after($, 300);
  // The band can have refused meanwhile.
  if (!at() || at() === "below") return;
  address.shown = "alone";
  await $.ui.open({ id: PANE, title: pane.title, focus: true, placement: "full" }).catch(() => {});
  await after($, 300);
  if (at() !== "alone" || now.alone) return;
  address.shown = "nowhere";
  model.render();
}

// The keys omp's panel has. Those not named here are Claude Code's, such as the pane's own scrolling.
function key(now: Shown, name: string, shift = false): boolean {
  const { model } = now, { page, hub } = model;
  const step = name === "down" || (name === "tab" && !shift) ? 1 : name === "up" || name === "tab" ? -1 : 0;
  if (page) {
    // In a search with words in it an arrow is more likely meant for them.
    if (name === "escape" || (name === "left" && !page.filter)) { page.done(); return true; }
    if (page.address && name === "c") { page.address.copy(); return true; }
    if (page.address && name === "a") return false;
    // Tab never leaves the choices: Claude Code would highlight one that Enter does not choose.
    if (page.busy) return name === "tab";
    page.search?.seen();
    if (step && (page.search || matching(page).length > 1)) move(page, step);
    else if (name === "return" || (name === "right" && !page.filter)) forward(page);
    else if (page.filter === undefined || step) return name === "tab";
    else {
      if (name === "backspace") retype(page, graphemes(page.filter).slice(0, -1).join(""));
      else if (name === "space") retype(page, `${page.filter} `);
      else if (graphemes(name).length === 1) retype(page, page.filter + name);
      else return false;
    }
  } else if (step) model.focus = hub.items[(hub.items.findIndex(item => item.id === model.focus) + step + hub.items.length) % hub.items.length]!.id;
  else if (name === "return") model.act(model.focus);
  else if (name === "left") { now.close(); return true; }
  else if (name === "right" || name === "d") model.more(model.focus);
  else if (name === "r") model.refresh();
  else if (name === "m" && picksModel(hub)) model.act("gateway");
  else if (name === "j" && model.arena) model.arena.toggle();
  else return false;
  model.render();
  return true;
}

// While the panel is open in the terminal, the prompt under it takes nothing from the person. Another app has a prompt
// of its own beside the panel, and Claude Code does not say in which of the two somebody types. So with one attached
// the text goes where it was typed, and only sending it from the terminal is refused.
const guarded = (origin: string) => shown?.terminal && origin === "composer" ? shown : undefined;
const alone = async ($: EngineInterface) => (await $.session.surfaces()).every(surface => surface === "terminal");
// Gives the panel the keys. One that Claude Code does not show goes away, and the prompt is the person's again.
async function back($: EngineInterface, now: Shown): Promise<boolean> {
  const { isPlaced } = await $.ui.open({ ...pane, rows: now.low ? 3 : pane.rows }).catch(() => ({ isPlaced: false }));
  if (!isPlaced) now.close();
  return isPlaced;
}
// Claude Code gives no keys while it waits for the answer about a paste, although it says that the panel is placed. So
// the panel asks again after its answer, until the keys are there.
async function regain($: EngineInterface, now: Shown) {
  now.keyed = false;
  for (const ms of [1, 50, 200, 500]) {
    await after($, ms);
    if (shown !== now || now.keyed || now.model.page?.address?.shown === "alone" || !await back($, now)) return;
  }
}
const keep = async ($: EngineInterface, text: string) => {
  draft = text;
  await $.state.set({ plugin: "{{plugin}}", key: "draft" }, text).catch(() => {});
};
// Claude Code gives the panel the keys only over an empty prompt. What stands there comes back when the panel closes,
// except for what the panel itself refused and what the history still has.
async function setAside($: EngineInterface, now: Shown, text: string, old = false) {
  if (!text || !now.terminal || !await alone($) || shown !== now) return;
  const before = draft;
  // A long paste stands there as one word of Claude Code's, and nobody typed that. Until a moment after the panel opened
  // it can be part of a draft.
  if (text === now.refused || (Date.now() - now.opened > 1000 && /^(?:\[(?:Pasted text|Image) #\d+[^\]]*\]\s*)+$/.test(text))) now.refused = undefined;
  else if (!old) await keep($, before ? `${before}\n${text}` : text);
  const { isFilled } = await $.prompt.fill({ text: "" }).catch(() => ({ isFilled: false }));
  if (!isFilled) await keep($, before);
  else if (shown === now) await back($, now);
}
// A dialog can be in the way, so this goes on until the prompt takes it, after what was typed there meanwhile.
async function restore($: EngineInterface) {
  if (restoring) return;
  restoring = true;
  while (draft && !shown) {
    const text = draft;
    draft = "";
    const { isFilled, refusal } = await $.prompt.read().then(box => $.prompt.fill({ text: box.text ? `\n${text}` : text, mode: "append" })).catch(() => ({ isFilled: false, refusal: undefined }));
    await keep($, isFilled ? draft : draft ? `${text}\n${draft}` : text);
    if (refusal === "no_composer") break;
    if (!isFilled) await after($, 500);
  }
  restoring = false;
}

// Claude Code has a highlight of its own, and presses what it is on. In the terminal the panel's choice is the only
// one, so that highlight stays off. In another app it is the only one, so the choice follows it.
function follows(now: Shown, element: string | undefined): boolean {
  if (now.surface === "terminal") return element === FIELD;
  const { model } = now, { page } = model, id = element?.replace(/^(?:row|choice)-/, "");
  if (id === undefined || id === element) return true;
  if (!page) model.focus = id;
  else {
    page.index = Math.max(0, matching(page).findIndex(option => option.id === id));
    page.search?.moved();
  }
  model.render();
  return true;
}

type Context = PanelContext & { placed: boolean };
const session: Session = { refocus: async () => {} };
let open: ((args: string, ctx: Context) => Promise<void>) | undefined;
let room: ReturnType<typeof claudeRoom> | undefined;

export function register(on: On) {
  on("session.start", async ($, e, next) => {
    interactive = e.isInteractive;
    // A reload keeps the old module's panel open with nothing to draw it.
    await $.ui.close({ id: PANE });
    draft ||= await $.state.get({ plugin: "{{plugin}}", key: "draft" }).then(({ value }) => value ?? "", () => "");
    if (interactive) void restore($);
    session.refocus = () => $.ui.open(pane);
    const run = (...args: Parameters<ReturnType<typeof hepTools>["startHep"]>) => startHep($, args);
    const hep = hepTools(run);
    room = claudeRoom($, target);
    // One panel for the whole session: it remembers a switch that hep has not finished.
    ({ open } = createPanel<Context>({ registerCommand() {} }, "{{plugin}}", target, claudeActions<Context>($, target, gateways, session), {
      hep, diagnose: hep.diagnose, checkout: claudeCheckout($), delay: ms => after($, ms), copy: (text, signal) => copy($, text, signal, shown?.surface ?? "terminal"), unfinished: () => unfinished($), show: async ({ placed }) => placed ? show($) : undefined,
    }, { arena: room, project: cwd => brainProject($, cwd), extra: claudeExtra<Context>($, target, loaded, run) }));
    // Taken by a command of the person's own: theirs stays.
    await $.command.register({
      name: "{{plugin}}", description: "Your hepos at a glance · " + target.environment.toUpperCase(),
      argumentHint: `[${sections.join(" | ")}]`, ...(interactive && { immediate: true }),
    }).catch(error => $.ui.log(String(error), { to: "debug" }));
    return next(e);
  });

  on("command.run", { command: "{{plugin}}" }, async ($, e) => {
    if (shown) {
      // Asked again while it is open: the keys go back to it.
      await $.ui.open(pane);
      return {};
    }
    const told: string[] = [];
    // A transcript line of a mod is never sent to the model.
    const say = (text: string) => { told.push(text); if (interactive) for (const line of text.split("\n")) $.ui.log(line); };
    // Only what the person's own command opens is drawn at any width.
    opening = interactive;
    // Should the panel never come, the prompt is the person's again.
    const late = $.clock.after(2000, () => { opening = false; }), free = () => { opening = false; late.cancel(); };
    const { version } = await $.session.version(), since = (other: string) => version.localeCompare(other, "en", { numeric: true }) >= 0;
    if (!since(readable)) say(`/{{plugin}} needs Claude Code ${drawable} or later. This is ${version}. To update it, run in a terminal: claude update`);
    const placed = since(drawable) && (await $.ui.open(pane)).isPlaced;
    if (!since(readable)) { free(); return told.length && !interactive ? { text: told.join("\n"), isTextDisplayOnly: true as const } : {}; }
    if (!placed) { free(); await $.ui.close({ id: PANE }); }
    drawn = deferred<void>();
    await room!.look().catch(() => {});
    const done = open!(e.args, {
      placed, cwd: await $.session.cwd(), mode: "tui", hasUI: true, isIdle: () => true,
      ui: { notify: say, setStatus() {}, getEditorText: () => "", setEditorText() {} },
    });
    if (interactive) return {};
    // Without a pane it ends by itself, with the facts as text. In another app the pane can be open all the while.
    await Promise.race([done, drawn.promise]);
    return told.length ? { text: told.join("\n"), isTextDisplayOnly: true as const } : {};
  });

  // Esc goes back one level. On the panel's first screen it is Claude Code's, which closes the pane, as the pane's
  // own mark and key do from every page.
  on("ui.key", { component: "Pane" }, ($, e, next) => {
    if (e.requestId !== PANE || !shown || e.ctrl || e.meta || (e.key === "escape" && !shown.model.page)) return next(e);
    shown.keyed = true;
    return key(shown, e.key, e.shift) ? {} : next(e);
  });

  // Where the panel's own field has not got the keys: the text goes the same way.
  on("prompt.edit", async ($, e, next) => {
    const now = guarded(e.origin.kind);
    if (!now) return next(e);
    const line = e.text + e.inputText;
    if (line.startsWith("/")) {
      now.command = line;
      void after($, 500).then(() => { now.command = undefined; });
    }
    if (!await alone($) || !await back($, now)) return next(e);
    if (insert(now.model.page, e.inputText)) now.model.render();
    void regain($, now);
    return { text: e.text, cursor: e.cursor };
  });
  // With an Enter among them Claude Code sends them at once, and puts them back into its prompt when that is refused.
  on("prompt.submit", async ($, e, next) => {
    const now = guarded(e.origin.kind);
    if (!now && (!opening || e.origin.kind !== "composer")) return next(e);
    if (now && !await alone($)) {
      now.close();
      return { drop: "the hepos panel was open, so nothing was sent. It is closed now, and Enter sends it" };
    }
    if (now) now.refused = e.text;
    return { drop: "the hepos panel is open, so nothing was sent" };
  });
  // The same for a command. One without its text just before was typed earlier and waited for Claude to finish: it runs.
  on("command.run", ($, e, next) => {
    const now = guarded(e.origin.kind), typed = now?.command;
    if (!now || !typed || e.command === PANE) return next(e);
    now.command = undefined;
    return { text: `${typed} was not run, because the hepos panel is open.`, isTextDisplayOnly: true };
  });
  on("prompt.change", ($, e, next) => {
    if (shown) void setAside($, shown, e.text, e.origin.kind === "history").catch(() => {});
    return next(e);
  });

  on("ui.focus", { component: "Pane" }, ($, e, next) => {
    if (e.requestId !== PANE || !shown) return next(e);
    if (e.element === FIELD) shown.keyed = true;
    return follows(shown, e.element) ? next(e) : {};
  });

  // How a sign-in to a server went is only told in the conversation.
  on("session.append", { door: "notice" }, ($, e, next) => {
    session.heard?.(e.message.content.map(part => part.type === "text" ? part.text : "").join(" "));
    return next(e);
  });

  on("ui.close", ($, e, next) => {
    if (e.id === PANE) shown?.close();
    return next(e);
  });

  // Below the panel's frame, and one text: a selection over its lines is then one address again.
  on("ui.render", { component: "AbovePrompt" }, ($, e, next) => {
    const address = shown?.model.page?.address;
    if (!shown || !address?.shown) return next(e);
    // Where it does not fit after all, or the person folded this place away, reveal goes elsewhere.
    const fits = !e.props.isCollapsed && 1 + Math.ceil(address.url.length / e.props.bodyColumns) <= e.props.maxRows;
    if (address.shown === "below" && shown.settled && !fits) {
      address.shown = "nowhere";
      shown.model.render();
    }
    if (address.shown !== "below") return next(e);
    const { Box, Link, Text } = $.ui.resolve(e);
    return Box({ flexDirection: "column", children: [
      // Claude Code puts its own mark on the first row.
      Text({ children: [" "] }), Text({ children: [Link({ href: address.url })] }),
    ] });
  });

  on("ui.render", { component: "Pane" }, ($, e, next) => {
    const now = e.requestId === PANE ? shown : undefined;
    return (now && safely(now.model, () => draw($, e, now), undefined)) ?? next(e);
  });
}
