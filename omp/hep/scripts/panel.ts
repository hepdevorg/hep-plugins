// The panel in a Node.js harness, omp or Pi: hep as a child process, files and Git on this computer, and the
// harness's own overlay to draw in.
import { execFile, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { checkout } from "./checkout.ts";
import { asksTmux, clipboardTools, remote, type Copied } from "./clipboard.ts";
import { askHep, brainWorkspace, brainWorkspaceId, diagnose, guardsWorkspace, runHep, startHep } from "./diagnostics.ts";
import { createPanel, type Actions, type Extras, type PanelContext as Context, type PanelHost } from "./panel-steps.ts";
import type { Target } from "./panel-state.ts";
import type { Model } from "./panel-layout.ts";
import { view, type Custom } from "./panel-view.ts";

export type { Actions, Control, Extras, Lesson, PanelHost, Saved } from "./panel-steps.ts";
export interface PanelContext extends Context { ui: Context["ui"] & { custom?: Custom } }

// A long wait only ends "Checking…". It must not keep the harness from quitting.
export const delay = (ms: number) => sleep(ms, undefined, { ref: ms < 10_000 });

export async function copy(text: string, signal: AbortSignal, terminalCopy?: (text: string) => Promise<boolean>): Promise<Copied | undefined> {
  const { env, platform, stdout } = process;
  const says = env.TMUX ? await new Promise<string>(resolve => { execFile(asksTmux[0]!, asksTmux.slice(1), { timeout: 1000 }, (_, stdout) => resolve(stdout)); }) : undefined;
  const tools = clipboardTools({ platform: platform === "darwin" ? "macos" : platform === "win32" ? "windows" : "linux", ssh: remote({ ssh: env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY, tmux: env.TMUX, other: env.STY || env.ZELLIJ }, says),
    wsl: Boolean(env.WSL_DISTRO_NAME), wayland: Boolean(env.WAYLAND_DISPLAY), x11: Boolean(env.DISPLAY) });
  for (const [file, ...args] of tools) {
    if (signal.aborted) return;
    const took = await new Promise<boolean>(resolve => {
      // xclip and wl-copy stay behind to hand the text out. They must not hold a pipe of ours.
      const child = spawn(file!, args, { stdio: ["pipe", "ignore", "ignore"] });
      // One that hangs, even on a signal, must not keep the panel from saying so.
      const timer = setTimeout(() => { child.kill("SIGKILL"); child.unref(); resolve(false); }, 3000);
      child.on("error", () => resolve(false)).on("exit", code => resolve(code === 0)).on("close", () => clearTimeout(timer));
      child.stdin.on("error", () => {}).end(text);
    });
    if (took) return "copied";
  }
  if (!stdout.isTTY || signal.aborted) return;
  if (terminalCopy) return await terminalCopy(text) ? "sent" : undefined;
  stdout.write(`\x1b]52;c;${Buffer.from(text).toString("base64")}\x07`);
  return "sent";
}

// What the panel does on this computer.
export const local = { hep: { askHep, brainWorkspace, brainWorkspaceId, guardsWorkspace, runHep, startHep }, diagnose, checkout, delay };

// The cells of a line that fit Tern's sheet. omp tells the panel the width of the whole terminal, and Tern cuts what is
// longer. The sheet is 684px wide inside, times the interface's font size / 13; a cell is about 0.6 of the terminal's.
// So with one font size for both it holds 87 cells, and 68 while the terminal's is up to a quarter larger, even where
// Tern rounds a cell up.
const sheet = 66;
// What the sheet's margins take of a narrow window, in cells: more the larger the interface's font is beside the terminal's.
const margins = 6;
type Rows = ReturnType<typeof view>;
const sheeted = (rows: Rows): Rows => (...host) => { const drawn = rows(...host); return { ...drawn, render: width => drawn.render(width - margins) }; };
// Draws the panel with the terminal's own elements. The rows keep what a key does.
export type Native = (model: Model, rows: Rows) => Rows;

export function registerPanel<C extends PanelContext>(host: PanelHost<C>, name: string, target: Target, actions: Actions<C>,
  measure: () => Promise<(s: string) => number>, extras: Extras<C> & { native?(): Promise<Native | undefined> }) {
  return createPanel(host, name, target, actions, {
    ...local, copy: (text, signal) => copy(text, signal, actions.terminalCopy),
    async show({ ui }) {
      const [cells, tern, native] = await Promise.all([measure(), extras.inTern?.(), extras.native?.()]);
      if (!ui.custom) return;
      if (target.harness === "pi") return (model, signal) => ui.custom!(view(model, cells, signal), { signal, overlay: true, overlayOptions: { width: "100%", anchor: "bottom-center" } });
      // Tern draws an overlay as a sheet of its own over the chat. omp's plain rows would leave the transcript above
      // the panel, so there it takes the screen.
      return (model, signal) => {
        if (!tern) return ui.custom!(view(model, cells, signal), { signal, overlay: true, fullscreen: true });
        const rows = sheeted(view(model, cells, signal, sheet));
        return ui.custom!(native?.(model, rows) ?? rows, { signal, overlay: true });
      };
    },
  }, extras);
}
