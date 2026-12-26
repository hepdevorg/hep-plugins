#!/bin/sh
# What somebody hands to a CopilotKit OpenBot (README "OpenBot"): the skills it takes, the actions of hepos that must
# ask, and setup.py against fake-openbot.py, which answers like OpenBot 1.3.3 on 127.0.0.1.
# shellcheck source=tests/lib disable=SC2016,SC2329 # backticks are Markdown; helpers run through check
. "$(dirname -- "$0")/lib"
trap 'stop; rm -rf "$work"' EXIT

generated_tree
packages=$tree/openbot

# --- The skills -----------------------------------------------------------------------

skills_fit() { # OpenBot's rules for an upload (api/openapi/skills.yaml, uploadSkills), and what a chat can use
  "$python" - "$packages" <<'PY'
import glob, json, os, re, sys, zipfile
bad = []
for plugin in ("hep", "hep-qa"):
    package = f"{sys.argv[1]}/{plugin}"
    setup = json.load(open(f"{package}/setup.json"))
    actions = set(setup["asks"]) | set(setup["reads"])
    if set(setup["asks"]) & set(setup["reads"]):
        bad.append(f"{plugin}: an action both asks and reads")
    files = sorted(glob.glob(f"{package}/skills/*/SKILL.md"))
    commands = [os.path.basename(os.path.dirname(file)) for file in files]
    if plugin not in commands:
        bad.append(f"{plugin}: no /{plugin}")
    for command, file in zip(commands, files):
        text = open(file, encoding="utf-8").read()
        name = re.search(r"\A---\nname: (.*)\ndescription: \S.*\n", text)
        if not name or name[1] != command or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,38}[a-z0-9]", command):
            bad.append(f"{command}: OpenBot refuses its name")
        if "```" in text or re.search(r"`hep ", text):
            bad.append(f"{command}: has a command for a terminal")
        for used in re.findall(r"`((?:brain|todo|approvals|publish|registry|content|flows)_[a-z_]+[a-z])`", text):
            if used not in actions:
                bad.append(f"{command}: {used} is no action in setup.json")
        for linked in re.findall(r"`/([a-z-]+)`", text):
            if linked not in commands:
                bad.append(f"{command}: /{linked} is no skill here")
    packed = zipfile.ZipFile(f"{package}/{plugin}-skills.zip")
    if {entry: packed.read(entry).decode() for entry in packed.namelist()} != \
            {f"{command}/SKILL.md": open(file, encoding="utf-8").read() for command, file in zip(commands, files)}:
        bad.append(f"{plugin}: the zip is not the skills")
print("\n".join(f"#   {line}" for line in bad), file=sys.stderr)
sys.exit(bool(bad))
PY
}
check 'openbot: skills that OpenBot takes and a chat can use, the same in the zip' skills_fit
check 'openbot: the zip is the same in another time zone' env TZ=Asia/Tokyo "$tree/scripts/generate" --check
check 'openbot: hep-qa has its own connector' eq \
  "$("$python" -c 'import json, sys; print(*(json.load(open(f"{sys.argv[1]}/{p}/setup.json"))[k] for p in ("hep", "hep-qa") for k in ("title", "url")))' "$packages")" \
  'hepos https://gw.mcp.hep.dev/ hepos QA https://gw.mcp.qa.hep.dev/'

# --- setup.py --------------------------------------------------------------------------

server=
stop() { [ -z "$server" ] || kill "$server" 2>/dev/null; server=; }
openbot() { # openbot <name> [<setting>...]: a fresh fake
  stop
  bot=$work/$1
  mkdir "$bot"
  shift
  "$python" "$repo_root/tests/fake-openbot.py" "$bot" "$@" &
  server=$!
  n=0
  while [ ! -f "$bot/port" ] && [ "$n" -lt 50 ]; do sleep 0.1; n=$((n + 1)); done
  address=http://127.0.0.1:$(cat "$bot/port")
}
setup() { # setup [<argument>...]: its output, both streams, with the key on standard input
  : > "$bot/calls"
  printf 'obk_test\n' | env -i PATH="$system_path" HOME="$bot" "$python" "$packages/hep/setup.py" "$@" 2>&1
}
writes() { grep -v '^GET ' "$bot/calls"; }
asks=$("$python" -c 'import json, sys; print(len(json.load(open(sys.argv[1]))["asks"]))' "$packages/hep/setup.json")

openbot fresh slow
out=$(setup --dry-run "$address")
check 'openbot setup: --dry-run changes nothing' eq "$(writes)" ''
check 'openbot setup: --dry-run says what it would do' contains "$out" 'would add the connector hepos (https://gw.mcp.hep.dev/)'
out=$(setup "$address/some/page")
check 'openbot setup: the connector comes first, for everyone' eq "$(writes | head -1)" \
  'POST apps {"from": "address", "title": "hepos", "url": "https://gw.mcp.hep.dev/", "visibility": "public"}'
check 'openbot setup: each action that changes something always asks, also after a 429' eq \
  "$(grep -c '^PUT tool-permissions/hepos/[a-z_]* {"level": "always_ask"}$' "$bot/calls")" "$((asks + 1))"
check 'openbot setup: reading does not' lacks "$(cat "$bot/calls")" 'brain_recall'
check 'openbot setup: Bots get it last' eq "$(tail -1 "$bot/calls")" 'PATCH apps/hepos {"everyBot": true}'
check 'openbot setup: says where a person signs in' contains "$out" "$address/connections/hepos"
check 'openbot setup: does not show the key' lacks "$out" obk_test
check 'openbot setup: keeps the key nowhere' eq "$(grep -rl obk_test "$bot" "$packages")" ''
setup "$address" > /dev/null
check 'openbot setup: a second run changes nothing' eq "$(writes)" ''
curl -q -s -o /dev/null -X PUT -H 'Authorization: Bearer obk_test' -H 'Idempotency-Key: 1' -d '{"level": "blocked"}' \
  "$address/api/v2/organizations/default/tool-permissions/hepos/brain_revert"
setup "$address" > /dev/null
check 'openbot setup: leaves an action that the admin blocked' eq "$(writes)" ''
setup --remove "$address" > /dev/null
check 'openbot setup: --remove takes the connector out before its rules' eq "$(writes | head -1)" 'DELETE apps/hepos'
check 'openbot setup: --remove takes every rule out' eq "$(grep -c '{"level": "members_choose"}' "$bot/calls")" "$asks"
check 'openbot setup: --remove a second time' contains "$(setup --remove "$address")" 'hepos is not a connector here'

openbot known connected private
setup "$address" > /dev/null
check 'openbot setup: an action it does not know asks, whatever OpenBot takes it for' eq \
  "$(grep -c -e '/brain_new {"level": "always_ask"}' -e '/todo_look {"level": "always_ask"}' "$bot/calls")" 2
check 'openbot setup: a connector that is there is used, and opened to everyone after its rules' eq "$(grep -v '^PUT ' "$bot/calls" | grep -v '^GET ')" \
  'PATCH apps/hepos {"visibility": "public"}
PATCH apps/hepos {"everyBot": true}'

openbot nobody alone
check 'openbot setup: an API key is nothing where nobody signs in' contains "$(setup "$address")" 'see --install-token'
check 'openbot setup: the install token is' contains "$(setup --install-token "$address")" 'hepos is ready'

openbot personal personal
out=$(setup "$address")
check 'openbot setup: the personal edition has only the person'"'"'s own rules' eq "$(writes | sed '1d; s|/hepos.*||' | sort -u)" \
  'PUT people/me/tool-permissions'

openbot member member
check 'openbot setup: needs an admin' contains "$(setup "$address")" 'not an admin of this OpenBot'
check 'openbot setup: and changes nothing otherwise' eq "$(writes)" ''

openbot moved moved
setup "$address" > /dev/null
check 'openbot setup: the key does not follow a redirect' eq "$(cat "$bot/calls")" 'GET people/me'
check 'openbot setup: no key over plain http' contains "$(setup http://bot.example.com)" 'must start with https://'
stop

exit "$failed"
