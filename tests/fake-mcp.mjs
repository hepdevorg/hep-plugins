// A fake `hep mcp list` for the panel tests: its case in the fake hep, and what it answers. The answer to a search is
// the file list-<search>-<cursor>. Beside it, .hold keeps hep busy while it is there, and .fail is its exit code and stderr.
export const mcpCase = `"mcp list") shift 2; cursor=; search=; while [ $# -gt 0 ]; do case "$1" in --cursor) cursor=$2; shift;; --) search=$2; shift;; esac; shift; done
 list="$d/list-$search-$cursor"; trap 'echo "$search" >> $d/stopped; exit 1' TERM; while [ -f "$list.hold" ]; do sleep .02; done
 [ -f "$list.fail" ] && { sed 1d "$list.fail" >&2; exit $(head -1 "$list.fail"); }
 [ -f "$list" ] || { echo 'unknown command "mcp"' >&2; exit 2; }; cat "$list";;`;
export const workspace = { id: "99999999-1111-2222-3333-aaaaaaaaaaaa", name: "Acme" };
export const server = (id, state = "connected", next = "none", more = {}) => ({ id, name: id[0].toUpperCase() + id.slice(1), description: `About ${id}`, state, next, tools: null, url: `https://app.mcp.qa.hep.dev/catalog/${id}`, official: false, ...more });
export const listing = (servers, next_cursor = null, more = {}) => JSON.stringify({ schema: "hep.mcp.list/v1", env: "qa", workspace, servers, next_cursor, more: next_cursor !== null, url: "https://app.mcp.qa.hep.dev/connections", ...more }) + "\n";
export const failure = (exit, code, problem, message = "Something went wrong.") => `${exit}\nhep: warning: HEP_URL is replaced\n${JSON.stringify({ error: { code, message, problem } })}\n`;
