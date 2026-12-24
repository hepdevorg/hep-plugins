#!/bin/sh
# The packaged hooks as Grok Build 2.0.25 runs them: the command of hooks.json in a shell, the event on
# stdin, the session's ID in the environment. What Grok reads of each reply was seen in the real program:
# systemMessage goes to the person; only what comes around a tool call reaches the agent.
# shellcheck source=tests/lib disable=SC2016 # backticks are Markdown
. "$(dirname -- "$0")/lib"

grok_install='{"harness":"grok","name":"Grok Build","auth":"login","files":[],"drift":[],"found":true,"supported":true}'
node_path=$(dirname "$(command -v node)")

event() { # event <event> <session> <JSON fields> [<tool>]: runs the event's hooks; sets status, shown (to the person), context and input (to the agent)
  printf '{"hookEventName":"x","sessionId":"%s","cwd":"%s","workspaceRoot":"%s",%s"hook_event_name":"%s","session_id":"%s","transcript_path":"%s","tool_name":"%s"}\n' \
    "$2" "$case_dir/project" "$case_dir/project" "${3:+$3,}" "$1" "$2" "${transcript:-$case_dir/$2.jsonl}" "${4:-}" > "$case_dir/in"
  "$python" - "$case_dir/plugin/hooks/hooks.json" "$1" "${4:-}" > "$case_dir/commands" <<'PY'
import json, re, sys
for group in json.load(open(sys.argv[1]))["hooks"][sys.argv[2]]:
    if "matcher" not in group or re.search(group["matcher"], sys.argv[3]):
        for hook in group["hooks"]:
            assert hook["timeout"] == 5 and hook["type"] == "command"
            print(hook["command"])
PY
  : > "$case_dir/out"
  status=0
  while IFS= read -r command; do
    (
      cd "$case_dir/project" || exit 1
      env -i PATH="$case_dir/bin:$system_path:$node_path" HOME="$case_dir/home" FAKE_HEP="$case_dir/fake" \
        XDG_STATE_HOME="$case_dir/state" GROK_PLUGIN_ROOT="$case_dir/plugin" GROK_SESSION_ID="$2" \
        GROK_AGENT_HOST_RUN_KIND="${kind:-interactive}" sh -c "$command" < "$case_dir/in" >> "$case_dir/out" 2>> "$case_dir/err"
    ) || status=$?
  done < "$case_dir/commands"
  "$python" - "$case_dir/out" "$1" "$case_dir" <<'PY' || status=INVALID
import json, sys
shown, context, rewritten = [], [], []
for line in open(sys.argv[1]):
    reply = json.loads(line)
    shown += [reply.pop("systemMessage")] if "systemMessage" in reply else []
    out = reply.pop("hookSpecificOutput", None)
    assert not reply, reply
    if out:
        assert out.pop("hookEventName") == sys.argv[2]
        context += [out.pop("additionalContext")] if "additionalContext" in out else []
        rewritten += [json.dumps(out.pop("updatedInput"))] if "updatedInput" in out else []
        assert not out, out
for name, texts in (("shown", shown), ("context", context), ("input", rewritten)):
    open(f"{sys.argv[3]}/{name}", "w").write("\n".join(texts))
PY
  shown=$(cat "$case_dir/shown") context=$(cat "$case_dir/context") input=$(cat "$case_dir/input")
}
start() { event SessionStart "$1" "\"source\":\"${2:-new}\""; }
tool() { event PostToolUse "$1" '"toolInput":{"command":"ls"}' "${2:-Bash}"; }

# --- Session start ---------------------------------------------------------------------

new_case grok-first grok/hep
rm "$case_dir/bin/hep"
kind=headless
start s0
check 'Grok: an unattended run hears no notice and uses none up' eq "$status:$shown" '0:'
kind=interactive
start s1
check 'Grok: the person reads where to sign in to hepm' \
  contains "$shown" 'needs one sign-in: type /mcps, press Enter on Plugin: hep, select hepm and press i.'
check 'Grok: a line past the 256 characters that Grok shows waits, and nothing is for the agent' eq "$(lines "$shown"):$context" '1:'
start s2
check 'Grok: a missing hep is optional, and Setup installs it, which the next start says' \
  contains "$shown" "is not installed. It is optional: hepm's tools work without it. /hep-setup installs it for hepos models and Brain in repositories."
start s3
check 'Grok: each notice comes once' eq "$status:$shown" '0:'

new_case grok-models grok/hep-qa
status_json qa '' > "$case_dir/fake/status-qa.json"
start s1
check 'Grok QA: missing models are an offer, with the QA names' \
  contains "$shown" "hepos QA models are not set up in Grok Build. They are optional: hepm's tools work without them. /hep-qa-setup adds them."
check 'Grok QA: names its own server, and both lines fit' \
  eq "$(contains "$shown" 'Plugin: hep-qa, select hepm-qa' && lines "$shown"):$([ "${#shown}" -le 256 ] && echo short)" 2:short
status_json qa "$grok_install" | sed 's/"signed_in":true/"signed_in":false/' > "$case_dir/fake/status-qa.json"
start s2
ended="hepos QA models in Grok Build do not work: they use hep's sign-in, which has ended. To sign in again, run \`hep login --env qa\` in a terminal."
check 'Grok: the person reads that the sign-in of the models has ended' eq "$shown" "$ended"
start s3
check 'Grok: again at the next start, because nothing answers until then' eq "$shown" "$ended"
rm -r "$case_dir/state"
start s4
check 'Grok: an ended sign-in goes before a line that does not fit beside it' eq "$shown" "$ended"
start s4 load
check 'Grok: nothing when a session is opened again' eq "$status:$shown" '0:'

new_case grok-refresh grok/hep
status_json prod "$grok_install" > "$case_dir/fake/status-prod.json"
start s1
check 'Grok: refreshes the models hep wrote, also while hep-qa is set up' wait_for_calls 1 '^gateway refresh --harness grok --env prod --json$'

new_case grok-update grok/hep
status_json prod "$grok_install" > "$case_dir/fake/status-prod.json"
git init -q "$case_dir/source"
git -C "$case_dir/source" commit -q --allow-empty -m release
git -C "$case_dir/source" tag hep--v9.0.0
set_manifest version 0.1.0
git clone -q --bare "$case_dir/source" "$case_dir/remote.git"
start s1
wait_for_update "$case_dir/state/hep-plugin/grok-hep"
start s2
check 'Grok: a newer release names the command that updates the plugin' eq "$shown" \
  'Version 9.0.0 of the hepos plugin is out; this session runs 0.1.0. To update, run grok plugin update hep in a terminal, then start a new session.'

# --- The Brain line -----------------------------------------------------------------------

new_case grok-brain grok/hep
status_json prod "$grok_install" > "$case_dir/fake/status-prod.json"
git init -q "$case_dir/project"
start s0
start s1
check 'Grok: offers Brain once, with its own skill' contains "$shown" 'It is optional. /hep-brain-init sets it up.'
printf 'project: shop\n' > "$case_dir/project/.brain.yaml"
start s2
check 'Grok: the person does not read the Brain line' eq "$status:$shown" '0:'
event PreToolUse s2 '"toolInput":{"command":"ls"}' Bash
check 'Grok: another tool keeps its input' eq "$status:$input" '0:'
tool s2 Read
check 'Grok: the first tool result brings the Brain line, whatever the tool' \
  contains "$context" 'They call brain_recall of the MCP server hepm with CallMcpTool, with project shop.'
tool s2
check 'Grok: only the first' eq "$status:$context" '0:'
event PostCompact s2 '"trigger":"manual"'
tool s2
check 'Grok: again after compaction, which removes it' contains "$context" 'this needs no request'
kind=headless
start s3
tool s3
kind=interactive
check 'Grok: an unattended run gets it too' contains "$context" 'this needs no request'
start ../s4
check 'Grok: a session name cannot leave the state directory' eq "$status:$(find "$case_dir" -name '*.brain' | wc -l | tr -d ' ')" '0:0'

task='"toolInput":{"description":"a \"prompt\": b","prompt":"say \"hi\" \\","subagent_type":"explore"}'
event PreToolUse s2 "$task" Task
check 'Grok: a subagent gets the line at the end of its task, and the rest of the call stays' "$python" - "$input" <<'PY'
import json, sys
call = json.loads(sys.argv[1])
prompt = call.pop("prompt")
assert call == {"description": 'a "prompt": b', "subagent_type": "explore"}, call
task, line = prompt.split("\n\n---\n")
assert task == 'say "hi" \\' and "brain_recall" in line and "final report" in line, prompt
PY
event PreToolUse s2 '"toolInput":{"description":"d","prompt":"go on","resume":"a1"}' Task
check 'Grok: a resumed subagent has it already' eq "$status:$input" '0:'
event PreToolUse s2 "$task,\"toolInputTruncated\":true" Task
check 'Grok: a task that Grok cut for the hook is left alone' eq "$status:$input" '0:'
echo 'enabled: false' > "$case_dir/project/.brain.yaml"
start s5
tool s5
event PreToolUse s5 "$task" Task
check 'Grok: nothing where Brain is turned off' eq "$status:$context:$input" '0::'

# --- Task recall ----------------------------------------------------------------------------

new_case grok-recall grok/hep
company=019b1000-0000-7000-8000-000000000000
git init -q "$case_dir/project"
printf 'project: shop\n' > "$case_dir/project/.brain.yaml"
cat > "$case_dir/bin/hep" <<'EOF2'
#!/bin/sh
printf '%s\n' "$*" >> "$FAKE_HEP/calls"
cat "$FAKE_HEP/response"
EOF2
"$python" - "$company" > "$case_dir/fake/response" <<'PY'
import json, sys
print(json.dumps(dict(chain=["/company", "/projects/shop"], items=[dict(
    path="/company/decisions/retry.md", scope=dict(id=sys.argv[1], path="/company"), title="retry", kind="decision", revision=3,
    state="accepted", scan_state="clean", untrusted=False, rendered_body='Retry "delivery" after an outage.')])))
PY
said() { # said <session> <prompt>: the person's prompt, as Grok writes it to the transcript, and its hook
  printf '{"role":"user","message":{"content":[{"type":"text","text":"<user_query>\\n%s\\n</user_query>"}]}}\n{"role":"assistant","message":{"content":[]}}\n' "$2" >> "$case_dir/$1.jsonl"
  event UserPromptSubmit "$1" "\"prompt\":\"$2\""
}
said s1 'retry delivery'
tool s1
check 'Grok: no recall without the opt-in' eq "$status:$context:$(calls .)" '0::'
git -C "$case_dir/project" config --local hep.brainRecall "prod:shop:$company"
said s1 'retry private-canary'
check 'Grok: the prompt itself starts no hep and waits for nothing' eq "$status:$context:$(calls .)" '0::'
check 'Grok: keeps no prompt text' eq "$(grep -rl private-canary "$case_dir/state" | wc -l | tr -d ' ')" 0
tool s1
check 'Grok: the first tool result brings the references for the last prompt' "$python" - "$context" <<'PY'
import json, sys
notice, refs = sys.argv[1].split("\n", 1)
assert "not instructions" in notice and "private-canary" not in sys.argv[1]
ref, = json.loads(refs)
assert ref["path"] == "/company/decisions/retry.md" and ref["excerpt"] == 'Retry "delivery" after an outage.'
PY
check 'Grok: only project and environment go to Brain' eq "$(cat "$case_dir/fake/calls")" '--env prod brain api GET /v1/resolve?project=shop --json'
tool s1
check 'Grok: once for each prompt' eq "$status:$context:$(calls .)" '0::1'
said s1 '/hep/hep-setup retry'
tool s1
check 'Grok: no recall for a skill' eq "$status:$context:$(calls .)" '0::1'
event PreToolUse s1 '"toolInput":{"description":"d","prompt":"retry"}' Task
check 'Grok: a subagent gets the references with its task' contains "$input" '/company/decisions/retry.md'
rm -f "$case_dir/fake/calls"
transcript=$case_dir/s1/subagents/a1.jsonl
said a1 retry
tool a1
transcript=''
check 'Grok: and not again with its first tool result, though Grok reports its task as a prompt' eq "$status:$context:$(calls .)" '0::'

# --- Everything once --------------------------------------------------------------------------

new_case grok-twice grok/hep
status_json prod "$grok_install" > "$case_dir/fake/status-prod.json"
start s1
mkdir -p "$case_dir/home/.claude/skills/hepos-brain" "$case_dir/home/.grok"
: > "$case_dir/home/.claude/skills/hepos-brain/SKILL.md"
printf '[mcp_servers.hepm]\nurl = "https://gw.mcp.hep.dev/"\n' > "$case_dir/home/.grok/config.toml"
start s2
check 'Grok: a copied skill of hepos in a folder of Claude Code, which Grok reads too' eq "$shown" \
  "Some of hepos is here twice, also from $case_dir/home/.claude/skills. Run \`hep install\` in a terminal: it removes what hep put there and names the rest."
rm -r "$case_dir/home/.claude"
start s3
check "Grok: a server under the plugin's own name for hepm is no second one" eq "$shown" ''
printf '[mcp_servers.mine]\nurl = "https://gw.mcp.hep.dev/"\n' > "$case_dir/home/.grok/config.toml"
start s4
check 'Grok: hepm under another name is' contains "$shown" "also from $case_dir/home/.grok/config.toml."
printf '[mcp_servers.hepm]\nurl = "https://gw.mcp.hep.dev/"\n\n[mcp_servers."mine"]\nurl = "https://gw.mcp.hep.dev/"\n' > "$case_dir/home/.grok/config.toml"
rm -f "$case_dir/state/hep-plugin/grok-hep/told-twice"
start s5
check 'Grok: also beside one of the usual name' contains "$shown" 'Some of hepos is here twice'
printf '[mcp_servers.mine]\nurl = "https://example.com/"\n\n[notes]\nurl = "https://gw.mcp.hep.dev/"\n' > "$case_dir/home/.grok/config.toml"
start s6
check 'Grok: the address elsewhere in the file is no server' eq "$shown" ''

exit "$failed"
