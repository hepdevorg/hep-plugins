#!/bin/sh
# Everything of hepos once (README "Everything once"): scripts/twice on the generated packages, and the
# session start telling about copies that something else than the plugin put beside it.
# shellcheck source=tests/lib disable=SC2016,SC2329 # `npx skills` is text; helpers run through check
. "$(dirname -- "$0")/lib"

# --- The packages ---------------------------------------------------------------------

generated_tree
once() { "$tree/scripts/twice" "$tree" 2> "$work/twice"; }
finds() { # finds <text>: the check fails and says so
  ! once && contains "$(cat "$work/twice")" "$1"
}
check 'twice: the generated packages have everything once' once
with() { # with <path to change and restore>: keeps a copy
  rm -rf "$work/kept"
  cp -R "$tree/$1" "$work/kept"
}
restore() { rm -rf "${tree:?}/$1" && cp -R "$work/kept" "$tree/$1"; }

with kiro/hep/skills
cp -R "$tree/kiro/hep/skills/hep-brain" "$tree/kiro/hep/skills/hepos-brain"
check 'twice: a skill in two folders of a package' finds 'kiro/hep skills, name: hep-brain is there 2 times'
sed 's/^name: .*/name: hepos-brain/' "$tree/kiro/hep/skills/hep-brain/SKILL.md" > "$tree/kiro/hep/skills/hepos-brain/SKILL.md"
check 'twice: a skill under two names' finds 'kiro/hep skills, description: '
restore kiro/hep/skills
with omp/hep-qa/skills
sed 's/^name: .*/name: hep-setup/' "$work/kept/hep-qa-setup/SKILL.md" > "$tree/omp/hep-qa/skills/hep-qa-setup/SKILL.md"
check 'twice: hep and hep-qa with one name between them' finds 'omp, hep beside hep-qa: hep-setup is there 2 times'
restore omp/hep-qa/skills
cp "$tree/kiro/hep/mcp.json" "$tree/kiro/hep/.mcp.json"
check 'twice: hepm in two files' finds 'kiro/hep: hepm is added 2 times'
rm "$tree/kiro/hep/.mcp.json"
with pi/hep/hep.ts
printf 'host.registerMcpServer?.("hepm", {});\n' >> "$tree/pi/hep/hep.ts"
check 'twice: hepm registered twice by an extension' finds 'pi/hep: hepm is added 2 times'
restore pi/hep/hep.ts
with plugins/hep/hooks/hooks.json
"$python" - "$tree/plugins/hep/hooks/hooks.json" <<'PY'
import json, sys
hooks = json.load(open(sys.argv[1]))
hooks["hooks"]["SessionStart"] *= 2
json.dump(hooks, open(sys.argv[1], "w"))
PY
check 'twice: a hook that runs twice' finds 'plugins/hep hooks, SessionStart: '
restore plugins/hep/hooks/hooks.json
mkdir "$tree/skills"
check 'twice: skills in the root, which a tool can load beside a package' finds "the repository's root has skills"
rmdir "$tree/skills"
with codex/hep/skills/setup/SKILL.md
sed '/^metadata: /d' "$work/kept" > "$tree/codex/hep/skills/setup/SKILL.md"
check 'twice: a skill that npx skills would copy' finds 'codex/hep: `npx skills` would copy skills/setup/SKILL.md'
restore codex/hep/skills/setup/SKILL.md
check 'twice: once again after all that' once

# --- The session start ----------------------------------------------------------------

copy_skill() { mkdir -p "$1" && printf -- '---\nname: x\n---\n' > "$1/SKILL.md"; }
again='a second time'

new_case twice-kiro kiro/hep
signed_in prod
session=0
next_session() {
  session=$((session + 1))
  run_plugin_hook kiro "{\"hook_event_name\":\"SessionStart\",\"session_id\":\"s-$session\",\"cwd\":\"$case_dir/project\"}"
}
copy_skill "$case_dir/home/.agents/skills/team-notes"
copy_skill "$case_dir/home/.agents/skills/hepos-unknown"
next_session
check 'Kiro: other skills in ~/.agents/skills are nothing of the plugin' eq "$context" ''
copy_skill "$case_dir/home/.agents/skills/hepos-brain"
copy_skill "$case_dir/home/.agents/skills/hepos-todo-spec"
next_session
check 'Kiro: names the copies of its skills and their folder' \
  contains "$context" "$again: hepos-brain, hepos-todo-spec in $case_dir/home/.agents/skills. The person can delete those copies, or run \`hep install\`"
next_session
check 'Kiro: the same copies are not told again' eq "$context" ''
mkdir -p "$case_dir/home/.kiro/settings"
printf '{"mcpServers":{"hepm":{"url":"https://gw.mcp.qa.hep.dev/"}}}\n' > "$case_dir/home/.kiro/settings/mcp.json"
next_session
check 'Kiro: a server for the other environment is no second one' eq "$context" ''
printf '{"mcpServers":{"hepm":{"url":"https://gw.mcp.hep.dev/"}}}\n' > "$case_dir/home/.kiro/settings/mcp.json"
next_session
check 'Kiro: a hepm that the person added is news' contains "$context" "; hepm in $case_dir/home/.kiro/settings/mcp.json"
rm -r "$case_dir/home/.agents" "$case_dir/home/.kiro"
next_session
check 'Kiro: nothing twice, nothing to say' eq "$context" ''
copy_skill "$case_dir/home/.agents/skills/hepos-brain"
next_session
check 'Kiro: a copy that comes back is news' contains "$context" "$again: hepos-brain in"

new_case twice-antigravity antigravity/hep-qa
signed_in qa
mkdir -p "$case_dir/home/.gemini/config" "$case_dir/home/.gemini/antigravity-cli/mcp/hep-qa_hepm"
printf '{"mcpServers":{"hepm":{"serverUrl":"https://gw.mcp.qa.hep.dev/"}}}\n' > "$case_dir/home/.gemini/config/mcp_config.json"
run_plugin_hook antigravity
check 'Antigravity: a hepm that the person added' contains "$context" "$again: hepm in $case_dir/home/.gemini/config/mcp_config.json"

new_case twice-both kiro/hep-qa
signed_in qa
copy_skill "$case_dir/home/.agents/skills/hepos-brain"
mkdir -p "$case_dir/state/hep-plugin/kiro-hep"
run_plugin_hook kiro
check 'Kiro with hep and hep-qa: hep tells about the skills, so hep-qa does not' eq "$context" ''
rmdir "$case_dir/state/hep-plugin/kiro-hep"
session=1
next_session
check 'Kiro with hep-qa alone: hep-qa tells' contains "$context" "$again: hepos-brain in"

new_case twice-claude
set_up prod
copy_skill "$case_dir/home/.agents/skills/hepos-brain"
printf '{"mcpServers":{"hepm":{"type":"http","url":"https://gw.mcp.hep.dev/"}}}\n' > "$case_dir/home/.claude.json"
run_hook
check 'Claude Code: does not read ~/.agents/skills, and lists a server with the same address once' lacks "$context" "$again"
copy_skill "$case_dir/home/.claude/skills/hepos-mcp"
printf '{\n  "mcpServers": {\n    "hepm": {\n      "command": "/x/hep",\n      "args": ["mcp", "serve", "--env", "prod", "--server", "hepm"]\n    }\n  }\n}\n' > "$case_dir/home/.claude.json"
run_hook
check "Claude Code: a copied skill and hep's own server, which it lists beside the plugin's" \
  contains "$context" "$again: hepos-mcp in $case_dir/home/.claude/skills; hepm in $case_dir/home/.claude.json"

# Only the servers that this session has: the user's, and this project's.
claude_servers() { # claude_servers <.claude.json>: whether a new session is told about a second hepm in it
  printf '%s' "$1" > "$case_dir/home/.claude.json"
  rm -f "$case_dir/data"/told-twice
  run_hook
  case $context in *"$again"*) echo told ;; *) echo quiet ;; esac
}
new_case twice-claude-servers
set_up prod
old='{"command":"/x/hep","args":["mcp","serve","--server","hepm"]}'
direct='{"type":"http","url":"https://gw.mcp.hep.dev/"}'
check "Claude Code: hep's server in this project" eq "$(claude_servers '{"projects":{"'"$case_dir"'/project":{"mcpServers":{"hepm":'"$old"'}}}}')" told
check "Claude Code: another project's servers are not in this session" \
  eq "$(claude_servers '{"projects":{"/other":{"mcpServers":{"hepm":'"$old"'}},"'"$case_dir"'/project":{"mcpServers":{}}}}')" quiet
check "Claude Code: another server's --server is not hepm's" \
  eq "$(claude_servers '{"mcpServers":{"hepm":'"$direct"',"db":{"command":"db","args":["--server","x"]}}}')" quiet
check 'Claude Code: what somebody typed about it is no server' \
  eq "$(claude_servers '{"history":["\\\"mcpServers\\\": {\\\"hepm\\\": {\\\"--server\\\"}}","\\\\"],"tips":{"mcpServers":{"hepm":["--server"]}},"mcpServers":{"hepm":'"$direct"'}}')" quiet
check 'Claude Code: and does not hide one that follows' \
  eq "$(claude_servers '{"history":["a \\\"{[ quote","\\\\"],"mcpServers":{"db":{"args":[]},"hepm":'"$old"'}}')" told
"$python" - "$case_dir/home/.claude.json" "$case_dir/project" <<'EOF'
import json, sys
old = {"command": "/x/hep", "args": ["mcp", "serve", "--server", "hepm"]}
history = [{"display": 'a "quoted" \\ line {[ ' * 20, "pastedContents": {}} for _ in range(20)]
projects = {f"/p/{i}": {"history": history, "mcpServers": {"hepm": old}} for i in range(1000)}
json.dump({"projects": {**projects, sys.argv[2]: {"history": history, "mcpServers": {}}}}, open(sys.argv[1], "w"), indent=2)
EOF
rm -f "$case_dir/data"/told-twice
run_hook
check 'Claude Code: 10 MB of other projects are quiet too' lacks "$context" "$again"
large=$elapsed_ms
printf '{}' > "$case_dir/home/.claude.json"
run_hook
# About 0.4 s on an idle machine.
check 'Claude Code: and do not hold the start up' [ $((large - elapsed_ms)) -lt 4000 ]

new_case twice-omp omp/hep
omp_status() { status_json prod "$omp_install,$omp_work_install" > "$case_dir/fake/status-prod.json"; }
omp_status
mkdir -p "$case_dir/home/.omp/profiles/work/agent"
printf '{"mcpServers":{"hepm":{"type":"stdio","command":"/x/hep","args":["mcp","serve","--server","hepm"]}}}\n' > "$case_dir/home/.omp/profiles/work/agent/mcp.json"
run_omp_hook
check "omp: another profile's server is not this one's" eq "$context" ''
run_omp_hook OMP_PROFILE=work
told=$context
printf '{"mcpServers":{"hepm":{"type":"http","url":"https://gw.mcp.hep.dev/"},"db":{"command":"db","args":["--server","x"]}}}\n' > "$case_dir/home/.omp/profiles/work/agent/mcp.json"
run_omp_hook OMP_PROFILE=work
check "omp: another server's --server is not hepm's" eq "$context" ''
context=$told
check 'omp: tells the person, with the command that removes it' \
  contains "$context" "Some of hepos is here twice, also from $case_dir/home/.omp/profiles/work/agent/mcp.json. Run \`hep install\`"

new_case twice-repository codex/hep
status_json prod "$codex_install" > "$case_dir/fake/status-prod.json"
git -C "$case_dir/project" init -q
copy_skill "$case_dir/project/.agents/skills/hepos-registry"
run_codex_hook
check 'Codex: a copy in the repository' contains "$context" "$again: hepos-registry in $case_dir/project/.agents/skills"


new_case twice-home codex/hep
status_json prod "$codex_install" > "$case_dir/fake/status-prod.json"
git -C "$case_dir/home" init -q
copy_skill "$case_dir/home/.agents/skills/hepos-brain"
rmdir "$case_dir/project" && ln -s home "$case_dir/project"
run_codex_hook
check 'Codex: the home folder as the repository is one folder, named once' \
  eq "$(printf '%s' "$context" | grep -o 'hepos-brain in' | wc -l | tr -d ' ')" 1

new_case twice-opencode opencode/hep
signed_in prod
copy_skill "$case_dir/home/.config/opencode/skills/hepos-todo"
run_harness_hook opencode
check "OpenCode: a copy in its own configuration folder" contains "$context" "$again: hepos-todo in $case_dir/home/.config/opencode/skills"
copy_skill "$case_dir/config/opencode/skills/hepos-mcp"
run_harness_hook opencode XDG_CONFIG_HOME="$case_dir/config"
check 'OpenCode: and where XDG_CONFIG_HOME puts it' contains "$context" "$again: hepos-mcp in $case_dir/config/opencode/skills"

exit "$failed"
