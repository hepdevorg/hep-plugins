// Turns keys into choices, and draws the omp and Pi panel in the harness's own theme.
import { inks, type Ink, type Theme } from "./ink.ts";
import { forward, insert, layout, matching, move, picksModel, retype, safely, type Model, type Page, type Row } from "./panel-layout.ts";
import { fit, graphemes, text, type Cells } from "./panel-state.ts";

export { matching };
export type { Model, Option, Page } from "./panel-layout.ts";
type Keys = { keysFor?(action: string): string[]; getKeys?(action: string): string[] };
// omp lends the terminal to a program with suspend. Pi stops and starts.
export type Terminal = { requestRender(force?: boolean): void; size?(): { rows: number }; terminal?: { rows: number }; suspend?<T>(work: () => Promise<T>): Promise<T>; stop?(): void; start?(): void };
type Factory = (terminal: Terminal, theme: Theme, keys: Keys, done: (result: "close") => void) => {
  render(width: number): string[]; handleInput(data: string): void; invalidate(): void; dispose(): void;
};
export type Custom = (factory: Factory, options: { overlay: boolean; fullscreen?: boolean; signal: AbortSignal }) => Promise<"close" | undefined>;

// omp hands rows raw input, not the parsed KeyEvent expected by its keybindings manager.
function chord(data: string): string {
  const arrow = /^\x1b(?:\[|O)([ABCD])$/.exec(data);
  if (arrow) return { A: "up", B: "down", C: "right", D: "left" }[arrow[1]]!;
  if (data === "\r" || data === "\n") return "enter";
  if (data === "\x1b") return "escape";
  if (data === "\t") return "tab";
  if (data === "\x7f" || data === "\b") return "backspace";
  if (data.length === 1 && data.charCodeAt(0) < 27) return `ctrl+${String.fromCharCode(data.charCodeAt(0) + 96)}`;
  const m = /^\x1b\[(\d+)(?:;(\d+)(?::[12])?)?u$/.exec(data);
  if (!m || +m[1] > 0x10ffff) return data;
  const name = String.fromCodePoint(+m[1]);
  return m[2] === "5" ? `ctrl+${name}` : !m[2] || m[2] === "1" ? chord(name) : data;
}

// The address on a screen of its own, which the terminal wraps by itself: only then is a selection over several lines
// one address again. Nothing of it stays on the screen or in the scrollback.
async function alone(terminal: Terminal, model: Model, page: Page, signal: AbortSignal) {
  const { stdin, stdout } = process, render = model.render;
  const show = async () => {
    const { promise, resolve } = Promise.withResolvers<void>(), end = () => resolve();
    model.render = () => { if (model.page !== page) end(); };
    signal.addEventListener("abort", end, { once: true });
    stdout.write(`\x1b[?1049h\x1b[2J\x1b[H${page.busy && page.head ? `${text(page.head)}\r\n\r\n` : ""}Open the address below.\r\n\r\n${text(page.address!.url)}\r\n\r\nEsc Back`);
    stdin.setRawMode?.(true);
    stdin.once("data", end);
    stdin.resume();
    try { await promise; } finally {
      stdin.off("data", end);
      stdin.pause();
      stdin.setRawMode?.(false);
      signal.removeEventListener("abort", end);
      stdout.write("\x1b[?1049l");
      model.render = render;
    }
  };
  if (terminal.suspend) await terminal.suspend(show);
  else {
    try { terminal.stop?.(); await show(); } finally { terminal.start?.(); }
  }
  terminal.requestRender(true);
}

// The panel's rows and what a key does to them, for every harness that draws in a terminal by itself.
export function screen(model: Model, cells: Cells, ink: Pick<Ink, "sign">, terminal: Terminal, close: () => void, signal: AbortSignal, binding = (_: string, fallback: string) => [fallback]) {
  const { hub, step } = layout(cells, ink);
  const up = binding("up", "up"), down = binding("down", "down");
  const enter = binding("confirm", "enter"), esc = binding("cancel", "escape");
  let scroll = 0, maxScroll = 0, shown: Page | undefined;
  return {
    // raw is what the terminal sent, where key can be only a name for it.
    key(key: string, raw = key) {
      if (key === "ctrl+c") return close();
      const { page, hub } = model;
      if (page) {
        // In a search with words in it an arrow is more likely meant for them.
        const arrows = !page.filter || page.complete || page.suggestion;
        if (esc.includes(key) || (key === "left" && arrows)) return page.done();
        if (page.address && key === "c") return page.address.copy();
        if (page.address && key === "a") return void alone(terminal, model, page, signal).catch(() => {
          if (page.address) page.address.words = "The address cannot be shown here. Press c to copy it.";
          terminal.requestRender(true);
        });
        if (page.busy) return;
        page.search?.seen();
        if (down.includes(key) || up.includes(key)) {
          const by = down.includes(key) ? 1 : -1;
          if (page.search || matching(page).length > 1) move(page, by);
          else scroll = Math.max(0, Math.min(maxScroll, scroll + by));
        } else if (key === "\x1b[6~" || key === "\x1b[5~") scroll = Math.max(0, Math.min(maxScroll, scroll + (key === "\x1b[6~" ? 5 : -5)));
        else if (enter.includes(key) || (key === "right" && arrows)) return forward(page);
        else if (page.complete && key === "tab") {
          const option = matching(page)[page.index ?? 0];
          if (option) retype(page, option.label);
        } else if (page.filter !== undefined) {
          const typed = graphemes(key).length === 1 ? key : raw;
          if (key === "backspace") retype(page, graphemes(page.filter).slice(0, -1).join(""));
          // A paste comes after a mark. Any other control sequence is a key without a use here.
          else if (/^\x1b(?!\[200~)|^\p{Cc}$/u.test(typed) || !insert(page, typed)) return;
        } else return;
      } else if (esc.includes(key) || key === "left") return close();
      else if (down.includes(key) || up.includes(key)) {
        const at = hub.items.findIndex(item => item.id === model.focus);
        model.focus = hub.items[(at + (down.includes(key) ? 1 : -1) + hub.items.length) % hub.items.length].id;
      } else if (enter.includes(key)) return model.act(model.focus);
      else if (key === "right" || key === "d") return model.more(model.focus);
      else if (key === "r") return model.refresh();
      else if (key === "m" && picksModel(hub)) return model.act("gateway");
      else if (key === "j" && model.arena) return model.arena.toggle();
      else return;
      terminal.requestRender();
    },
    paste(words: string) {
      if (insert(model.page, words)) terminal.requestRender();
    },
    rows(width: number, height: number): Row[] {
      if (model.page !== shown) { shown = model.page; scroll = 0; }
      const drawn = model.page ? step(model, model.page, width, height, scroll) : { rows: hub(model, width, height), scroll: 0, maxScroll: 0 };
      ({ scroll, maxScroll } = drawn);
      return drawn.rows;
    },
  };
}

export function view(model: Model, cells: Cells, signal: AbortSignal, most = 96): Factory {
  return (terminal, theme, keys, done) => {
    const ink = inks(theme);
    const close = () => done("close");
    const { key, rows } = screen(model, cells, ink, terminal, close, signal, (action, fallback) => {
      const name = `tui.select.${action}`;
      return [...(keys.keysFor?.(name) ?? keys.getKeys?.(name) ?? []), fallback];
    });
    signal.addEventListener("abort", close, { once: true });
    model.render = () => terminal.requestRender();
    model.close = close;

    return {
      invalidate() {},
      dispose() { signal.removeEventListener("abort", close); model.render = () => {}; },
      handleInput: data => safely(model, () => key(chord(data), data), undefined),
      render(cols) {
        if (cols < 28) return [fit("Widen the panel · Esc Close", cols, cells)];
        return safely(model, () => {
          const tall = terminal.size?.().rows ?? terminal.terminal?.rows ?? 24;
          return rows(Math.min(cols - 2, most), Math.max(5, tall - 3, Math.min(tall, 8))).map(({ line, on }) => ` ${on ? ink.selected(ink.line(line)) : ink.line(line)}`);
        }, [""]);
      },
    };
  };
}
