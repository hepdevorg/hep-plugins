# What the plugin needs from hep

The plugin never writes a harness's configuration. `hep` owns the settings it manages
([hep-cli ADR 0006](https://github.com/hepdevorg/hep-cli/blob/main/docs/adr/0006-hep-cli-owns-harness-configuration.md)).
The person uses native commands for the harness's own plugin, provider and OAuth settings.
`<env>` comes from the invoking plugin: `prod` for `hep`, `qa` for `hep-qa`. `<other>` is the
opposite environment. `<provider>` is `hep` or `hep-qa-infra` respectively. Pass `--env <env>`
on every environment-specific call. Version checks have no environment.

## Doctor v1

`hep doctor --harness <id> --env <env> [--omp-profile <profile>] [--probe] [--json]` accepts
`claude-code`, `omp`, `pi`, `opencode`, `codex`, `copilot`, `cursor`, `grok`, `kiro`, `antigravity`, `hermes` and `openclaw`. Only omp takes a profile:
one name, never `all`. Resolve `OMP_PROFILE` when set, otherwise `PI_PROFILE`; trim and use
`default` when empty. Use the same profile through install, sign-in and verification.

The default read is offline. The human and JSON formats describe the same checks. Exit 0 means
the report was produced, **not** that setup passed. On usage error (2) hep needs an update.
If hep is missing, native hepm can still work. Cancellation (130) is not a failed check.

Accept `schema_version: 1`, matching `environment`, `harness`, `profile` (omp), RFC 3339
`observed_at` and `checks[]`. Each check has `id`, `state`, `reason`, `source` and optionally
`age_seconds`, `workspace_id` and `action`. An action is a local identifier, never a shell command.
Treat an unknown schema, missing evidence, bad shape or mismatched scope as inconclusive.
Within v1 hep may add checks, and reasons to a check: ignore an `id` you do not know, treat a check with a
`reason` you do not know as one without an answer, with what rests on it, and use the rest. Only a known
reason with a `state`, `source` or value it cannot come with voids the report. `openclaw hep doctor`, and the
panels of a plugin up to 0.8.0, still drop the whole report for a new reason.
`brain.config` says `skipped`/`turned_off` where `.brain.yaml` has `enabled: false`.
Do not print raw subprocess output, credentials, private paths or sign-in links.

- `cli.session` can indicate a credential is present, not that it works. `--probe` requests
  bounded authenticated checks with existing CLI credentials, without inference or sign-in.
  Only fresh `ok` results for `cli.workspace` and `gateway.workspace` can prove a match.
  `gateway.comparison` is unknown without both. A cached harness catalog's `models.workspace_id`
  comes from the Gateway's `Hep-Workspace-ID` response header, never a decoded token. It is history.
- Provider configuration, authentication, catalog, selection and a successful turn are separate.
  Check the active provider and model in the harness. Never open another client's credential store.
- `hepm.stdio` is not native hepm authentication. Read `hepm://workspace/identity` through the
  intended connected server with MCP `resources/read` if available. Expect `workspace_id` in
  the matching JSON resource's text. Compare IDs within one environment, not workspace names.
  Pause conflicting writes. Recheck after a switch and discard late responses from the old scope.
- `brain.access` (Claude Code; `not_applicable` elsewhere) reads user settings
  only: `ok`/`preapproved`, `skipped`/`approval_required`, `skipped`/`restricted_by_rule` (the person's own
  deny or ask rule), `failed`/`configuration_changed` (rules hep added are gone), `pending`/`install_incomplete`
  or `unavailable`. It does not prove that the plugin is loaded or that project and managed rules agree.
- Registry receipts and Brain configuration do not prove that the harness loaded their content.
  Kiro and Antigravity have diagnostics but no hepos models from hep; Cursor CLI has no
  Gateway installer.

The panel (`/hep` in Claude Code, omp, Pi and OpenCode) runs `hep doctor`, `hep overview` and `hep usage` when it opens, and the
commands marked "panel" below when the person chooses them. `src/scripts/report.ts` lists the checks they read, with every
state, reason and source of each. They ignore a check that is not listed and refuse a report that gives a
listed one an unlisted value, so a new value needs a plugin release first. In OpenCode with a server on another
computer the panel runs no hep at all.

The panel stops hep with one SIGTERM and never SIGKILL. It does not read a workspace
again while a `workspaces use` it stopped is still running. Claude Code ends what a plugin started, and all
below it, with SIGTERM and then SIGKILL within a second, on a reload and when it quits. So there hep runs in a
session of its own (`src/scripts/apart`), which passes on only the first signal. While `workspaces use` runs, the
plugin's data directory has a file `switching-<its process ID>`, for the panel after a reload.

### GitHub Copilot CLI

`hep install --harness copilot --env <env>` owns the elements named `<provider>` and
`<provider>-messages` in the arrays `providers` and `models` of Copilot CLI's `providers.json`, and
nothing else there. The entries run `hep gateway token --harness copilot` per request. Copilot CLI
reads the file only at start and refuses to start on a duplicate entry or a model without its
provider, so neither the plugin nor the agent edits it. The model refresh works as in Claude Code.

### Grok Build

hep sets up no hepos models in Grok Build yet. It writes no provider, model or default there, and `hep gateway token` and
`hep gateway refresh` refuse `grok`. In `hep doctor`,
`gateway.config`, `gateway.session` and `gateway.selection` say `not_applicable`/`models_later`, which is no fault.
`hep skills` installs the shared copy in `~/.agents/skills`; there are no agents.
hep installs the plugin with `grok plugin install hepdevorg/hep-plugins#grok/<plugin> --trust`. It never runs
`grok plugin marketplace remove hepos`: Grok shares Claude Code's marketplaces, and Claude Code then loads the plugin no more.

### Hermes Agent and OpenClaw

The plugin supplies the native provider. No `hep install` record is expected. Only on explicit
local opt-in, the provider pipes `hep gateway token --auth login --harness <id> --env <env> --realm <realm>`
directly into its credential resolver (`prod` or `qa.hep.dev`). This requires a CLI that lists that
ID in `hep gateway token --help`. Never print, persist or place the token on argv. A scoped key
can instead be supplied to the harness. Use the matching Gateway's `/v1/models?view=harness`,
`X-Harness-ID: hermes` or `openclaw` and the complete model ID for Chat Completions.
Do not infer model selection or a workspace from the helper or model list.

The person adds `hepm` (`hepm-qa` in QA) with the native `mcp add` command and authorizes the
HTTP endpoint with OAuth. `mcp` alone can list zero tools; first-party tools require `mcp.read`
or `mcp.write`. No automatic client registration, sign-in, CLI stdio replacement or scope change
at plugin load.

Give `hep` 60 s, above its own bound on a refresh, and stop it with SIGTERM only: it may be storing
a sign-in Accounts has already rotated, and a killed hep loses the person's hepos session. The same
holds for every plugin; a caller that cannot wait goes on without the answer.

The plugin uses no `hep install` for Hermes, OpenClaw or Cursor CLI. `hep skills` installs skills
there: for OpenClaw and Cursor CLI the shared copy in `~/.agents/skills`, for Hermes a copy of its own in `skills` under
`HERMES_HOME` (default `~/.hermes`), unless its `config.yaml` lists `~/.agents/skills` in `skills.external_dirs`.
`hep uninstall --harness <harness>` removes them.

## Finding hep

| What | Used by | Status |
|---|---|---|
| `hep` on `PATH`, else `~/.local/bin/hep`, where `install.sh` puts it | hook, skills, Hermes and OpenClaw providers and commands | exists |
| `https://github.com/hepdevorg/hep-cli/releases/latest/download/install.sh`, downloaded with `curl -q --proto '=https' --proto-redir '=https' -fsSL` and run with `sh` (hep-cli `docs/install.md`) | `setup` | exists |

## Commands

| Command | Used by | Status |
|---|---|---|
| `hep status --json --env <env>` | hook (Setup, Brain offer, Model refresh), `doctor` | exists. Cursor, Grok Build, Kiro and Antigravity read only `gateway.session.signed_in` from it |
| `hep --env <env> brain api GET /v1/resolve?project=<slug> --json` | hook (task recall): each typed prompt; in Claude Code also each subagent, except in auto mode (the interactive default), where it gets only the fixed Brain line; in omp a burst of subagents shares one successful read for 30 s. `git config --local hep.brainRecallSubagents false` leaves subagents out in both | exists. The request carries the project only, never task text; the hook reads `chain`, `items` (`scope.id`, `rendered_body`, `next_action`) and, when present, `under_evaluation` |
| `hep --env <env> brain scope show /company --json` | `brain-init` (task recall) | exists. `id` is the company scope the recall setting pins |
| `hep status --json --env <other>` | Claude Code only: hook (environment conflict), `doctor` | exists |
| `hep version --json --check` | hook (Update notice), `doctor`, Claude Code panel on open and refresh | exists |
| `hep login --env <env>` | `setup`, `brain-init` (every harness, Kiro and Antigravity included) | exists. Device grant: prints the address and code on stderr, waits, then prints `Signed in to …` |
| `hep workspaces list --json --env <env>` | `setup`, `doctor`, `hermes hep workspace`, `openclaw hep workspace` | exists. `env` (Hermes and OpenClaw refuse another environment's answer); `workspaces[]`: `id`, `name`, `role`, `personal`, `products` (hep's product IDs: `gateway`, `hepm`, `registry`, `brain`, `approvals`, `publish`, `todo`, `flows`, `chat`), `current` (the workspace hep's sign-in uses) |
| `hep workspaces use <name-or-id> --env <env>` | `setup` | exists. Selects the workspace for every terminal of the environment |
| `hep install --harness <harness> --env <env> [--omp-profile <profile>]` | named by `setup` and `doctor`, for the person's own terminal; never run by an agent | It asks before it changes anything. For omp, with `--yes` and no `--omp-profile`, hep installs into the profile omp runs: `OMP_PROFILE` when set (even empty), else `PI_PROFILE`, trimmed, else the default profile. For Pi, into `$PI_CODING_AGENT_DIR` or `~/.pi/agent`. For OpenCode (2.1.0 or later, login mode), hep's Gateway plugin into `${OPENCODE_CONFIG_DIR:-${XDG_CONFIG_HOME:-~/.config}/opencode}/plugins/hepos-gateway-<provider>/`, signed in with `/connect`. For Codex (0.164 or later), the provider `[model_providers.<provider>]` in `$CODEX_HOME/config.toml` with `model_catalog_url` `<gateway>/v1/codex/models`, selected in `$CODEX_HOME/<provider>.config.toml`, which `codex --profile <provider>` runs; Codex 0.166 and later sign in themselves (`gateway_oauth`, in the browser), 0.164 and 0.165 through `hep gateway token` on hep's sign-in |
| the same with `--make-default` (Codex), `--auth key` or `--force` | named by `setup` and the panel, for the person | exists. `--make-default` writes the selection (`model_provider`) into `config.toml` itself instead of the profile |
| `hep todo --env <env>` with `prime`, `ready`, `list`, `claim`, `heartbeat`, `done`, `release`, `show`, `create`, `update`, `link`, `comment`, `reply`, `feedback`, `ask`, `wait`, `search` | `hepos-todo` | hepdevorg/hep-cli#158, #159 and #160 for `prime`, `list`, `--plan`, `--body`, `--status` on `create`, and the handoff and text file flags; hepdevorg/hep-cli#175 for `--board`, `--kind board` and `board` in new items; v0.1.51 for `reply`, `comment --notes` and `show --comments-after`; hepdevorg/hep-cli#300, in the first release after v0.1.52, for `feedback`. A hep without it exits 2, and the skill then reads the plan with `show` |
| `hep approvals answers --wait --session <id> --while <pid> --env <env>` | `scripts/answers approvals`: Claude Code's Stop and SessionStart hooks, omp's extension when the agent stops and when a session opens | hepdevorg/planning#489. Prints a note that says who answered which proposal, and exits 0. Any other status says nothing. Run only when `~/.local/state/hep/approvals/sessions` (or under `$XDG_STATE_HOME`) has a file `*-<session>.json`, which `hep approvals propose` writes. The plugin removes `process-<pid>-<store>` there (`prod`, `qa.hep.dev`), or `process-<pid>-<env>-*` of overridden hosts, when the session has no such file or when the file name it holds is another session's. That ends the listener of the session that process showed before |
| `hep todo feedback --wait --session <id> --while <pid> --env <env>` | `scripts/answers todo`: the same hooks and moments, in a process of its own | hepdevorg/hep-cli#300, in the first release after v0.1.52. Prints a note that says who did what on which plan, and exits 0. Any other status says nothing, also the 2 of a hep without the command. Run only when `~/.local/state/hep/todo/sessions` (or under `$XDG_STATE_HOME`) has a file `*-<session>.json`, which hep writes when the session publishes a plan. `process-<pid>-…` there is removed as for `hep approvals answers`. Neither listener ends, replaces or waits for the other |
| `hep todo feedback --sending --env <env>` | `scripts/sending`, before each call of hepos MCP's `todo_comment`: Claude Code's PreToolUse hook, and omp's extension on `tool_call` | hepdevorg/hep-cli#303, in the first release after v0.1.54. Reads `{"tool_input": …}` from stdin and takes that comment for the session's own, so the listener does not start the session again with it. Names the session by `CLAUDE_CODE_SESSION_ID`, or `PI_SESSION_ID` and `PI_SESSION_FILE`. Its output and status are ignored, also the 2 of a hep without it: the call always goes on |
| `hep brain init --project <slug> --env <env>` | `brain-init` | exists |
| `hep brain sync --dry-run --env <env>` | `brain-init` | previews changes without writing |
| `hep brain sync --env <env>` | `brain-init` | exists |
| `hep brain sync --check --env <env>` | `hepos-brain` | exists. Exit 4: the committed output is out of date |
| `hep brain context`, `recall`, `scope show /projects/<slug> --json` | `hepos-brain` | exists |
| `hep overview --env <env> [--project <slug>] --json` | panel, on open and refresh | needs a hep that has it; exit 2 leaves the rows out. One line of `hep.overview/v1`: `spending`, `approvals`, `brain`, `todo` and `registry`, each with its own `state`. `spending.limits` is what the Gateway says is left on each of the person's subscriptions, keys and hepos limits. `registry` has `skills` and `subagents`, the approved ones (`more`: at least that many), and `url`. Only `https` addresses under `hep.dev` are opened |
| `hep overview --env <env>` and `hep doctor --harness grok --env <env>`; `hep usage --env <env>`; `hep mcp list --env <env> [-- <search>]` | `/hep`, `/hep usage` and `/hep mcp` in Grok Build, a skill. The last two also `setup` and `doctor` there | exists. The agent shows their text, and what doctor says needs the person |
| `hep mcp list --env <env> --json --limit <n> [--cursor <cursor>] [-- <search>]` | panel, when the person searches MCP servers | needs a hep that has it, and `mcp` in `hep overview` (`needs_you`, `more`). One line of `hep.mcp.list/v1`; a failure is JSON on the last line of stderr. The panel stops the older one when the search changes. Only `https` addresses under `hep.dev` are opened |
| `hep usage --env <env> --json` | panel, on open and refresh | needs a hep that has it; without it the Spend page has no year. One line of `hep.usage/v1`: `limits` as in `spending.limits` of the overview, and `activity` with `from`, `to`, `recorded_from` and the `days` that had requests. A source has its `plan`, never an account's email. `status` tells a sign-in at the provider that ended from a limit that was never read, `action: "fallback"` a used-up quota that moves requests instead of refusing them, and `as_of` is the clock that resets are compared with. A `kind`, `reading` or `status` that the panel does not know is "not known" |
| `hep login --env <env>` | panel, after a question | exists. The panel reads the address and code from stderr (`open … and confirm the code …`) |
| `hep brain scope tree --json --env <env>` | panel (Brain setup), `brain-init` | exists. `scopes[].path` under `/projects/` are the projects to choose from; exit 5 no access |
| `hep brain init --env <env>` | printed by `brain-init`, for the person's own terminal | asks there for the project and the scopes, writes the files and syncs. Skipping writes nothing and exits 0 |
| `hep brain init --project <slug> --env <env>`, then `hep brain sync --env <env>` | panel (Brain setup), after one question | exists. The panel lists what changed from `git status` |
| `hep brain sync --check --env <env>` | panel (Brain) | exists. Exit 4 offers `hep brain sync` |
| `hep brain capture --help`, then `hep brain scope show /projects/<slug> --json --env <env>` | omp panel (Lesson) | exists. Before the model turn: exit 5 no Brain access, 3 no such project |
| `hep brain compare --stdin --json --env <env>`, then `hep brain capture --stdin --compare --json --env <env>` | omp panel (Lesson), after the person confirms | exists. Comparing first gives the proof, so a retry after a lost answer is the same request with the same `operation_id`. Exit 4 with `comparison`, `items` and `considered` asks for new classifications; 2, 3 and 5 saved nothing; any other failure is unconfirmed |
| `hep brain api GET /v1/workspace --json --env <env>` | omp panel (Lesson), before the send question and before every compare, capture and write | exists. `id` is the workspace of the credential those commands use, a stored Brain key included; `hep workspaces list` gives its name. hep has no flag to require a workspace, so a switch between this read and the next command is not noticed |
| `hep brain write /me/learnings/lesson-<id>.md --idempotency-key <uuid> --json --env <env>` | omp panel (Lesson), private memory | exists. A write without `--if-match` replaces the entry at its path, so the path is unique. It is an argument, so it leaves out the title |
| `hep alpha arena connect --env <env> --harness <omp or pi> --session=<id> [--room=<room>] [--name=<name>]` | omp and Pi: `/hep-arena join` and `j` in the panel, for as long as the session is in the room | needs a hep that has it; exit 2 asks for an update. Alpha, so any release may change it. It holds Arena's credentials, which the plugin never sees. JSON lines on stdout: `joined`, `online`, `offline`, `messages`, `result`, `left`; unknown ones are skipped. JSON lines on stdin: `{id, op, args}` with `decide`, `send`, `send-files`, `read`, `tasks`, `claim`, `update`, `new-task` or `activity`, and the attachment cancellation command described below. Closing stdin leaves the room and revokes the credentials; SIGTERM follows after 8 s |
| `hep alpha arena open --env <env> --harness <harness> [--while <pid>] [--room <room>] [--name <name>]`, `open --again --session <id>`, `wait --session <id>`, `call <operation> [JSON]`, `leave [--return]` | the `arena` skill, `scripts/room` (Claude Code's Stop and SessionStart hooks) and `scripts/opencode-room.ts` | needs a hep that has them. Alpha. `open` starts a background process that stays in the room until process `<pid>` ends (without `--while`: `HEP_PLUGIN_PID` in OpenCode, otherwise the nearest parent that is no shell) and writes `~/.local/state/hep/arena/<env>-<id>.seat` (or under `$XDG_STATE_HOME`); without that file the plugin runs nothing. `wait` prints what arrived and exits 0, prints nothing when another `wait` took over, and exits 3 when the session is in no room. `open --again` returns to the room before, or does nothing |
| `hep brain search` (with `--state`, `--history` and the other filters), `related`, `compare`, `capture`, `promote`, `attest`, `challenge`, `findings`, `resolve-objection`, `activity`, `revert-preview`, `dream-history` | `hepos-brain` | hepdevorg/hep-cli#145, which merges at the Brain open-memory cutover; this plugin release ships with it |

`send-files` takes the same message arguments as `send`, plus `args.files`, a list of
absolute local paths. The plugin prefixes relative paths with the session's working directory
without normalizing components such as `symlink/..`. An older bridge returns
`UNKNOWN_OPERATION` for `send-files`; the plugin asks the person to update hep rather than
posting without the attachments.

When the caller stops waiting for a submitted `send-files`, the plugin writes
`{"op":"cancel","args":{"id":"<original request id>"}}`. An already canceled caller submits
neither command. Canceling an upload does not send a new message request, but a publication
already dispatched may still reach the room.

### One install

`hep install` is one command per tool, without products. The plugin's own calls:

| The plugin does | Command |
|---|---|
| refresh the models: hook (every 6 h), Claude Code panel on open and refresh, `reload-models` | `hep gateway refresh --harness claude-code\|copilot --env <env> [--json]` |
| set hepos models up from the panel, `--yes` after a question that lists `files` | `hep install --harness <harness> --env <env> [--omp-profile <profile>] --no-plugin --json --dry-run`, then `--yes`. `state` `up_to_date` without `files`: already set up |
| allow Brain reads: Claude Code panel, after a question | `hep brain reads allow --harness claude-code --env <env> --yes [--json]`; `ask` takes hep's rules out. JSON on stdout, an error as JSON on stderr. Exit 4: the person changed hep's rules |

- **Brain reads in Claude Code** are the person's decision: in a terminal, where `hep install --harness claude-code`
  asks once for everything, or in the Claude Code panel. An agent never turns them on. The rules are
  `mcp__plugin_<plugin>_hepm__` + `brain_recall`, `brain_search`, `brain_related` and `brain_get`, and
  `Bash(hep brain recall --env <env> *)`, in `permissions.allow` of the user's settings.
- **Approved Registry skills and agents** are the person's choice, outside `hep install`: `hep skills` and
  `hep subagent` (a list to tick in a terminal), each with `list`, `add <name>`, `update` and `remove <name>`,
  `--harness` and `--env`. Skills go into every tool but Kiro and Antigravity, agents into Claude Code, omp, Codex,
  OpenCode and Copilot CLI. An agent searches with hepm's `registry_skill_search` and `registry_agent_search`. Only after
  the person chose and said yes it runs `add <name> --harness <harness> --env <env> --yes` (`setup`), or loads the one for
  the session with `registry_skill_load` or `registry_agent_load`.
- **`hep uninstall --harness <harness> --env <env>`** takes out everything hep set up there, the plugin only when hep
  installed it.

### hepm

In Hermes and OpenClaw the plugin ships no server: the person adds
hepm ([above](#hermes-agent-and-openclaw)). Elsewhere it ships hepm itself as the HTTP MCP server `hepm`,
in Claude Code, omp and Codex in the plugin's `.mcp.json`, in Grok Build in its `.mcp.json`, in Copilot CLI and Cursor CLI in its `mcp.json`
(`https://gw.mcp.hep.dev/` for prod, `https://gw.mcp.qa.hep.dev/` for QA),
which the harness signs in to with OAuth (`/mcp` in Claude Code, `/mcp reauth <plugin>:hepm` in omp). Pi
reads no plugin `.mcp.json`: the Pi extension registers `hepm` (`hepm-qa` for QA, the names
hep's own stdio server had) at the same URLs, signed in with `/mcp login`. Neither does
OpenCode: its plugin adds the remote server `hepm` (`hepm-qa`) at the same URLs, signed in in `/mcps` or
with `opencode mcp auth`, and preserves any existing same-name server. Codex reads the
plugin's `.mcp.json` without prefixing its servers, so there it is named `hepm` (`hepm-qa`), signed in
with `/mcp login` (`codex mcp login` on older versions); a same-name server in `config.toml` takes its place. Kiro reads the
power's Agent Plugins `mcp.json` (`hepm`, `streamable-http`) as `power-<plugin>-hepm`, and Antigravity
the plugin's `mcp_config.json` (`hepm`) as `<plugin>_hepm`; both sign in with OAuth themselves.

Kiro prints the sign-in address instead of opening a browser, and Antigravity shows only in `/plugin` and
`/mcp` that a sign-in is needed.

Kiro and Antigravity can use the native hepm path without a CLI sign-in. CLI status does not
establish hepm's workspace or whether the harness authenticated successfully.

## Exit codes

From hep-cli `docs/commands.md`, "Exit codes" (exists):

| Code | The plugin reads it as |
|---|---|
| 0 | done |
| 2 | usage, also when hep does not know a command or flag the plugin passes |
| 3 | model refresh: no Gateway install of that harness for the environment |
| 4 | conflict: preserve manual settings; `brain init` when `.brain.yaml` exists |
| 5 | missing or refused credentials: check the affected connection before suggesting sign-in |
| 6 | blocked by a precondition: report what hep says to change |

The model refresh prints its result on stdout and exits 0 whether or not the models changed. When the Gateway does
not answer within 3 s it changes nothing and still exits 0. With `--json` the result then has `skipped`, the reason.

## `hep status --json --env <env>`

One compact JSON object keyed by product (`gateway`, `hepm`, `registry`). The keys come in no
fixed order, so the hook reads the `gateway` member by matching braces, not by position.

| Field | Used by | Meaning to the plugin | Status |
|---|---|---|---|
| `gateway.installs[].harness` | hook, `doctor` | an install record, not proof of a working connection. In `<other>`'s status, `"claude-code"` means an environment conflict (Claude Code only) | exists |
| `gateway.installs[].profile` | hook, `doctor` (omp) | the omp profile of an omp entry (`default` for the default profile); Setup in omp needs the entry of the profile omp runs (`OMP_PROFILE`, which omp sets for a named profile only, else `default`). The hook relies on Go printing an entry's `harness`, `name` and `profile` in that order | exists |
| omp, Pi and OpenCode entry: `sign_in.signed_in`, `sign_in.how`, `sign_in.models.ok`, `sign_in.models.error`, `sign_in.error` | `doctor` (omp, Pi, OpenCode) | the Gateway extension's own sign-in (as it last reported it), what to run to sign in (`/login <provider> inside omp …`), and its `/v1/models` check | exists |
| Codex entry: `sign_in.by`, `sign_in.how`, `sign_in.signed_in`, `sign_in.models.ok`, `sign_in.models.error`, `sign_in.error` | `setup`, `doctor` (Codex) | `by` is `codex` for Codex 0.166 and later, which keep their own sign-in: then `how` is "Codex signs in itself in the browser when it starts" and hep reports neither `signed_in: true` nor a model check. `by` is `hep` for Codex 0.164 and 0.165: hep's sign-in and its `/v1/models` check, with `how` `hep login --env <env>` when signed out | exists |
| `hepm.installs[]`: `harness`, `profile` | `doctor` (omp, Pi, OpenCode, Codex) | an omp entry for the running profile, or a Pi, OpenCode or Codex entry, is a stdio hepm hep added | exists |
| `gateway.session.signed_in`, `gateway.session.error` | hook (Claude Code, Copilot CLI and Codex before 0.166 in login mode: sign-in ended; Cursor, Grok Build, Kiro and Antigravity: Setup), `setup`, `doctor` | hep's sign-in. One that has ended is `signed_in: false` with an `error`, which the hook never repeats. It is the sign-in which Claude Code's `apiKeyHelper` (`hep gateway token`) and every `hep` command use; present without any Gateway install | exists |
| `gateway.session.models.ok`, `.error` | `doctor` | the Gateway answers `/v1/models` | exists |
| `gateway.installs[].sign_in.models.ok` | `doctor` | the same, for the Claude Code entry | exists |
| `registry.packages[]`: `kind`, `name`, `harness`, `pending` | `doctor` | Registry skills and agents installed for Claude Code | exists |
| Claude Code entry: `scope` (`user` or `project`) | `doctor` | where the settings were written | exists |
| Claude Code entry: `api_key_helper` | `doctor` | absolute path of the executable in `apiKeyHelper`, as Claude Code's settings have it now; `""` when missing. The doctor checks it exists and has no `/Cellar/` | exists |
| Claude Code entry: `mapped_models[]`: `alias` (`opus`, `sonnet`, `haiku`, `default`), `variable` (`ANTHROPIC_DEFAULT_OPUS_MODEL` …, `ANTHROPIC_DEFAULT_MODEL`), `model`, `served` | `doctor` | each Mapped model and whether the Gateway still serves it; `served` is absent when `/v1/models` could not be read | exists |
| Claude Code entry: `plugin`: `id` (`hep@hepos` or `hep-qa@hepos`), `marketplace`, `registered`, `enabled` | `doctor` | whether Setup registered the `hepos` marketplace and enabled this environment's plugin; absent for `--scope project` installs | exists |

The hook matches only the harness's entry inside the `gateway` member: a hepm or Registry entry for
the harness does not count as Setup.

## `hep version --json --check`

It adds to the `hep version --json` object (`version`, `commit`, `go`, `platform`):

| Field | Used by | Meaning |
|---|---|---|
| `latest` | hook, `doctor` | the newest release tag, or `null` when unknown |
| `update_available` | hook, `doctor` | `true` when `latest` is newer than this hep |
| `upgrade_command` | hook, `doctor` | `brew upgrade hepdevorg/hep/hep` for a Homebrew install, else the `install.sh` one-liner |

hep caches the check for a day, bounds it at 3 s and answers `latest: null, update_available: false`
with exit 0 when offline. The hook also runs it at most once a day.

## Gaps

- **Codex's own Gateway sign-in**: Codex 0.166 and later keep their Gateway sign-in themselves, and
  `hep status` cannot see it or check `/v1/models` with it, so the doctor reports both checks as not
  run and asks the user.
- **Grok Build**: it lets no plugin draw a panel, answer a slash command without the model, or ask how a server is
  connected. What a hook says at SessionStart, UserPromptSubmit and SubagentStart does not reach the model in 2.0.25,
  so the Brain line and task recall come with a tool result (`scripts/notes`) or in a subagent's task (`scripts/subagent`).
- **Cursor CLI**: the older `cursor-agent`; its successor is Grok Build. It has no setting for another model provider, so no hepos models. It runs a prompt hook only when the user's or
  project's own `hooks.json` declares one, so no automatic task recall.
- **Hermes Agent and OpenClaw**: no automatic task recall or session notices. Hermes 1.0.8 and OpenClaw
  2026.12.17 store the context a hook adds with the conversation and send it again when the
  conversation continues on another surface, such as a Telegram group or a Gateway chat, and their
  session events do not reliably tell a private session of the owner from others. Instead, once
  `hepm` is configured, both plugins add fixed text to the system prompt that tells the agent to recall
  from Brain by default in a private session with the owner, and only when the owner asks where
  others can read. That is an instruction to the model, not an access control.
- **Update checks in Hermes**: Hermes 1.0.8 keeps no Git data for a plugin from a repository's subdirectory, so
  `hermes plugins check-updates` reports "provenance drift" for both of ours. `hermes plugins update` works.
- **Kiro**: it documents no custom model endpoint, so no hepos models.
- **hepos models in Antigravity CLI**: the CLI takes them in Gemini API key mode (`modelProvider`,
  `customModelsConfig`, `GEMINI_API_KEY` and `GOOGLE_GEMINI_BASE_URL`), and the Gateway serves the Gemini
  API since hepdevorg/planning#421. That was run with the CLI 1.6.1 on QA, not on production. The App and
  IDE take no endpoint. hep has no installer for it and `hep doctor --harness antigravity` calls the
  Gateway unsupported, so `setup` and `doctor` guide the person through the settings instead.
- **Brain scopes**: Brain scopes are `/company`, `/divisions/<slug>`, `/teams/<slug>`,
  `/projects/<slug>`, `/people/<slug>` and `/me`; there is no repository scope since a checkout binds
  to one project (hep-cli #118). `hep brain init` writes the project and `/company` to `.brain.yaml`;
  `brain-init` writes division, team and person scopes to the personal `.brain.local.yaml`.
- **Brain turned off**: `enabled: false` in `.brain.yaml` (hep-cli #198). `hep brain init` and `sync` then exit 6 and
  write nothing, and `hep doctor` reports `turned_off`. The plugin reads the setting itself: only a row of its own that is not indented (the key may be quoted),
  in a file of up to 16 KB. It also follows a link, which hep refuses (exit 2, nothing written). hep also accepts the
  other YAML spellings, but writes only that row.
