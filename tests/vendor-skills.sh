#!/bin/sh
# scripts/vendor-skills.
# shellcheck source=tests/lib disable=SC2329 # helpers run through check
. "$(dirname -- "$0")/lib"

# --- vendor-skills -------------------------------------------------------------------

vendor=$work/vendor
mkdir -p "$vendor/tree/scripts"
cp -R "$repo_root/src" "$vendor/tree/src"
cp "$repo_root/scripts/vendor-skills" "$vendor/tree/scripts/"
git init -q "$vendor/skills"
add_skill "$vendor/skills" alpha 'alpha one'
add_skill "$vendor/skills" beta 'beta one'
git -C "$vendor/skills" add -A && git -C "$vendor/skills" commit -q -m one
first=$(git -C "$vendor/skills" rev-parse HEAD)
git -C "$vendor/skills" rm -q -r skills/beta
add_skill "$vendor/skills" gamma 'gamma one'
git -C "$vendor/skills" add -A && git -C "$vendor/skills" commit -q -m two
second=$(git -C "$vendor/skills" rev-parse HEAD)
add_skill "$vendor/skills" setup 'not the plugin'"'"'s setup'
git -C "$vendor/skills" add -A && git -C "$vendor/skills" commit -q -m clash
clash=$(git -C "$vendor/skills" rev-parse HEAD)
lock=$vendor/tree/src/skills.lock
mkdir "$work/own" && cp -R "$vendor/tree/src/skills/setup" "$work/own/"
rm -rf "$vendor/tree/src/skills" && mv "$work/own" "$vendor/tree/src/skills"
printf 'repository file://%s\ncommit %s\n' "$vendor/skills" "$first" > "$lock"
own_setup=$(cat "$vendor/tree/src/skills/setup/SKILL.md")

"$vendor/tree/scripts/vendor-skills" > /dev/null
check 'vendor-skills: copies the pinned commit'"'"'s skills, each marked so that npx skills skips it' \
  eq "$(cat "$vendor/tree/src/skills/beta/SKILL.md")" "$(printf -- '---\nname: beta\nmetadata: {"internal": "true"}\n---\nbeta one')"
check 'vendor-skills: the lock lists the Built-in skills' eq "$(sed -n 's/^skill //p' "$lock" | tr '\n' ' ')" 'alpha beta '

"$vendor/tree/scripts/vendor-skills" "$(printf '%s' "$second" | cut -c 1-12)" > /dev/null
check 'vendor-skills <commit>: pins the full commit' eq "$(sed -n 's/^commit //p' "$lock")" "$second"
check 'vendor-skills <commit>: removes a skill the new commit dropped' [ ! -e "$vendor/tree/src/skills/beta" ]
check 'vendor-skills <commit>: adds the new commit'"'"'s skills' [ -f "$vendor/tree/src/skills/gamma/SKILL.md" ]
check 'vendor-skills: leaves the plugin'"'"'s own skills alone' eq "$(cat "$vendor/tree/src/skills/setup/SKILL.md")" "$own_setup"

lock_before=$(cat "$lock")
if "$vendor/tree/scripts/vendor-skills" "$clash" > /dev/null 2>&1; then clash_status=0; else clash_status=1; fi
check 'vendor-skills: refuses a Built-in skill named like an own skill' eq "$clash_status" 1
check 'vendor-skills: a refusal keeps the own skill' eq "$(cat "$vendor/tree/src/skills/setup/SKILL.md")" "$own_setup"
check 'vendor-skills: a refusal keeps the lock' eq "$(cat "$lock")" "$lock_before"

# --- templates and --check -----------------------------------------------------------

vendored() { "$vendor/tree/scripts/vendor-skills" "$@" > "$work/vendor.out" 2>&1; }
refused_for() { # refused_for <text>: --check fails and says why
  ! vendored --check && grep -Fq -- "$1" "$work/vendor.out"
}
check 'vendor-skills --check: refuses a skill that is only in the plugin' refused_for 'src/skills/setup is only here'
rm -rf "$vendor/tree/src/skills/setup"
mkdir "$vendor/skills/templates"
git -C "$vendor/skills" mv skills/setup templates/setup
git -C "$vendor/skills" commit -q -m template
vendored "$(git -C "$vendor/skills" rev-parse HEAD)"
check 'vendor-skills: the lock tells templates from skills' \
  eq "$(sed -n '/^skill /p; /^template /p' "$lock" | tr '\n' ' ')" 'skill alpha skill gamma template setup '
check 'vendor-skills: copies a template' grep -q "not the plugin's setup" "$vendor/tree/src/skills/setup/SKILL.md"
touch "$vendor/tree/src/skills/.DS_Store"
check 'vendor-skills --check: accepts what was vendored, also after Finder has shown it' vendored --check
echo 'changed here' >> "$vendor/tree/src/skills/alpha/SKILL.md"
check 'vendor-skills --check: refuses a changed copy' refused_for 'is not what was vendored'
vendored
check 'vendor-skills: vendoring again undoes the change' vendored --check
touch "$vendor/tree/src/skills/alpha/more.md"
check 'vendor-skills --check: refuses a file that was added here' refused_for 'is not what was vendored'
add_skill "$vendor/skills" setup 'twice'
git -C "$vendor/skills" add -A && git -C "$vendor/skills" commit -q -m twice
twice=$(git -C "$vendor/skills" rev-parse HEAD)
if vendored "$twice"; then twice_status=0; else twice_status=1; fi
check 'vendor-skills: refuses a name that is a skill and a template' \
  eq "$twice_status:$(grep -o 'both skills/ and templates/' "$work/vendor.out")" '1:both skills/ and templates/'

exit "$failed"
