// Opens an address in the person's browser from a Node.js harness.
import { spawn } from "node:child_process";
import { browsers, firstOpen } from "./openers.ts";

// The harnesses' own openers do not tell when they failed, and hep's extension and hep itself open nothing where
// nobody would see it. So this follows hep's rules: not over SSH, on Linux only with a screen, and a
// browser that did not refuse within two seconds counts as open. windows is the harness's own way there.
export async function openBrowser(address: string, windows: () => Promise<boolean>): Promise<boolean> {
  const { env, platform } = process;
  const list = browsers({ platform: platform === "darwin" ? "macos" : platform === "win32" ? "windows" : "linux", ssh: Boolean(env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY),
    wsl: Boolean(env.WSL_DISTRO_NAME || env.WSL_INTEROP), screen: Boolean(env.DISPLAY || env.WAYLAND_DISPLAY) }, address);
  return firstOpen(list, argv => platform === "win32" ? windows().catch(() => false) : started(...argv as [string, ...string[]]));
}

// Never throws: nobody waits for the browser of a sign-in, and an error that nobody catches ends the whole harness.
export function started(command: string, ...args: string[]): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let child;
  // Some failures come at once: any in Bun, and in Node.js those that are not about a missing program.
  try { child = spawn(command, args, { stdio: "ignore", detached: true }); } catch { return Promise.resolve(false); }
  const timer = setTimeout(() => resolve(true), 2000);
  child.on("error", () => resolve(false)).on("exit", code => resolve(code === 0)).unref();
  return promise.finally(() => clearTimeout(timer));
}
