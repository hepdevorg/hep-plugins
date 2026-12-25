// Which programs open an address in this computer's browser, in the order to try them. No runtime import: Claude Code
// loads this file into a mod.
export interface Screen { platform: "macos" | "windows" | "linux"; ssh: boolean; wsl: boolean; screen: boolean }

const rundll = "url.dll,FileProtocolHandler";
export function browsers({ platform, ssh, wsl, screen }: Screen, address: string): string[][] {
  // Over SSH it would open where nobody sees it, and Linux needs a screen. WSL has the one of Windows.
  if (ssh || (platform === "linux" && !wsl && !screen)) return [];
  if (platform === "macos") return [["open", address]];
  if (platform === "windows") return [["rundll32", rundll, address]];
  // Not explorer.exe, which opens a folder for a long address, and not cmd.exe, which ends one at an &.
  return [["xdg-open", address], ...(wsl ? [["wslview", address], ...["rundll32.exe", "/mnt/c/Windows/System32/rundll32.exe"].map(program => [program, rundll, address])] : [["gio", "open", address]])];
}

// Stops at the first that did not refuse, so that there is never a second tab.
export async function firstOpen(list: string[][], open: (argv: string[]) => Promise<boolean>): Promise<boolean> {
  for (const argv of list) if (await open(argv)) return true;
  return false;
}
