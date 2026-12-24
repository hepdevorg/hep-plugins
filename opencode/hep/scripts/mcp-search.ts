// What hep says about the MCP servers of a workspace, in the panel's words. Nothing here runs or draws anything.
import { link, type Tone } from "./hub.ts";
import { text } from "./panel-state.ts";
import type { Option } from "./panel-layout.ts";
import type { Result } from "./report.ts";

export interface Listing { workspace: string; name: string; options: Server[]; cursor?: string; url?: string }
export interface Server extends Option { url: string }
// Why there is no list. cursor: the list has to begin again. search: hep takes no such search, or does not know the command.
export type Refusal = { why: "cursor" | "search" | "signed_out" | "unsure" | "access" | "mcp_old" | "missing" | "silent"; said: string };

type Says = [tone: Tone, words: string[], does: string, reason?: string];
const refused = "Not allowed here";
// By "state next", then by the state alone.
const states = new Map<string, Says>(Object.entries({
  connected: ["ok", ["Connected"], "Open"],
  "needs_connecting connect": ["wait", ["Needs your account"], "Connect"],
  "needs_connecting reconnect": ["warn", ["Needs connecting again"], "Connect again"],
  "needs_setup set_up": ["wait", ["Needs your setup"], "Set it up"],
  "needs_setup turn_on": ["note", ["Not on; you can turn it on", "Not on"], "Turn it on"],
  "needs_setup ask": ["note", ["Needs an admin's setup"], "Ask an admin"],
  "needs_setup wait": ["busy", ["Waiting for an admin"], "Open"],
  "can_request request": ["note", ["Not on in this workspace", "Not on here"], "Ask for it"],
  requested: ["busy", ["You asked; waiting for an admin", "You asked"], "Open"],
  "not_allowed review_rules": ["off", [refused], "Open", "Your workspace's rules refuse it. Its page leads to them."],
  not_allowed: ["off", [refused], "Open", "Your workspace's rules refuse it. Its page says more."],
  "unavailable try_again": ["warn", ["Not responding"], "Open"],
}));
const unknown: Says = ["off", ["Not available"], "Open"];

export function readServers(stdout: string, env: string): Listing | undefined {
  let data;
  try { data = JSON.parse(stdout); } catch { return; }
  if (data?.schema !== "hep.mcp.list/v1" || data.env !== env || !Array.isArray(data.servers)) return;
  const string = (value: unknown, size: number) => typeof value === "string" ? text(value).slice(0, size) : "";
  const options = data.servers.flatMap((s: Record<string, unknown> | null): Server[] => {
    const id = string(s?.id, 200), url = link(s?.url), label = string(s?.name, 100) || id;
    if (!s || !id || !url) return [];
    const [tone, words, does, reason] = states.get(`${s.state} ${s.next}`) ?? states.get(String(s.state)) ?? unknown;
    const tools = s.state === "connected" && Number.isSafeInteger(s.tools) && Number(s.tools) >= 0 ? ` · ${s.tools} tool${s.tools === 1 ? "" : "s"}` : "";
    return [{ id, label, url, tone, does, about: reason ?? string(s.description, 200), says: words.map(w => w + tools) }];
  });
  return { workspace: string(data.workspace?.id, 100), name: string(data.workspace?.name, 60), options, url: link(data.url),
    cursor: data.more === true && typeof data.next_cursor === "string" ? data.next_cursor : undefined };
}

// The last line of stderr says why.
export function readRefusal({ code }: Result, stderr: string): Refusal {
  let error: Record<string, unknown> | undefined;
  try { error = JSON.parse(stderr.trimEnd().split("\n").at(-1) ?? "")?.error; } catch { /* not hep's own words */ }
  const { problem } = error ?? {}, said = typeof error?.message === "string" ? text(error.message).slice(0, 300) : "";
  return { said, why: code === -1 ? "missing" : code === 2 ? problem === "cursor_invalid" ? "cursor" : "search"
    : code === 5 ? problem === "access_denied" ? "access" : problem === "signed_out" ? "signed_out" : "unsure" : code === 6 && problem === "unsupported" ? "mcp_old" : "silent" };
}

// What is connected comes first, then what waits for the person. hep's own order stays within each.
const first = (o: Server) => o.tone === "ok" ? 0 : o.tone === "wait" || (o.tone === "warn" && o.does !== "Open") ? 1 : 2;
export const ranked = (options: Server[]) => [...options].sort((a, b) => first(a) - first(b));
