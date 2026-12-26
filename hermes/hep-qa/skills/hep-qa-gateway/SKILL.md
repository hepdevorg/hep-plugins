---
name: hep-qa-gateway
description: hepos Gateway models in coding harnesses through the hep command. Use when a hepos model is missing, fails or should be picked, a harness should run on the workspace's models, the person wants a Claude Code session on their own Anthropic login, or provider credentials (BYOK) need connecting.
metadata: {"internal": "true"}
---

In Hermes Agent (qa), use `hep-qa:hep-qa-setup` for connections and `hep-qa:hep-qa-doctor` for checks. Use `hep-qa-infra` from the plugin, `hepm-qa` via native OAuth, and approved skills and agents through hepm. Do not use `hep install` for this harness. Never expose local state or perform owner actions from shared chat.

# hepos Gateway

The Gateway serves the models the workspace enabled. `hep` writes every harness setting: run its
commands and leave the harness's configuration files to it. Production is hep's default; in QA (the
`hep-qa` plugin, or the person says so) pass `--env qa` to every `hep` command except `hep claude`,
which passes its arguments to `claude` and has no environment.

## Check

Use `hep doctor --harness <id> --env <env> --json` where supported. Otherwise check
`gateway.installs[]` in `hep status --json` for this harness and, in omp, its active profile.
For a missing install, name the command below. A harness's last sign-in report and model count are
historical, not proof of the current provider, workspace or a working turn. Check the selection
inside the harness. Codex 0.166+ owns its sign-in; check `/status` there.

A pending catalog or a network failure is not a sign-out. For a rejected credential, follow
`sign_in.how` for that connection. Check denied product access separately. For
`provider_subscription_extra_usage_required`, explain that the Claude subscription requires
extra usage for this request. Offer the account's usage settings or a workspace admin's help
selecting another authorized source. Do not change credentials, retry inference or switch models.

## Install or repair

Only the person runs this, in their own terminal; never run it yourself, not even with `--yes`. There it asks before
it changes anything. `--dry-run` only shows the changes.

```sh
hep install --harness <id>
```

In omp they add `--omp-profile <profile>`. In Claude Code the same yes also lets it read Brain without asking: say so
first. Exit 4 means the person changed a value hep manages: explain the message; only they decide on `--force`, which
overwrites their change. Restart the harness afterwards. `hep uninstall --harness <id>` takes out everything hep set up
there and restores what was there before.

## Pick and refresh models

| Harness | Where the models are | After the workspace changes its models |
|---|---|---|
| Claude Code | Opus, Sonnet and Haiku run on the workspace's newest model of each family; every other model is a row in `/model` | `hep gateway refresh --harness claude-code`, then restart (the hepos plugin also does it every 6 hours). Exit 3: not set up; 4: a model setting was changed by hand, and the person decides on `hep install --harness claude-code --force`; 5: sign in |
| omp, Pi | `<provider>/<model>` in the model picker, listed live; sign in with `/login <provider>` | The person runs the install again if a new model is missing or fails on its API |
| OpenCode | `<provider>/<model>`, listed live; sign in with `/connect` | Nothing |
| Codex | `codex --profile <provider>`, or plain `codex` after an install with `--make-default` | Nothing: Codex reads the Gateway's catalog |
| Hermes Agent | `/model <full-id> --provider <provider> --session`, or `--global` as the default; `hermes hep gateway models` lists them (QA: `hermes hep-qa …`) | Nothing: listed live |
| Copilot CLI | `/model <provider>/<id>`, or `/config model <provider>/<id>` as the default; Claude models are under `<provider>-messages/<id>` | `hep gateway refresh --harness copilot`, then restart (the hepos plugin also does it every 6 hours) |

Grok Build (not yet), Kiro, Cursor CLI and the Antigravity App and IDE keep their own models: hep sets up none there. Antigravity CLI can use the Gateway, but hep does not write that either: the person sets it up with a
workspace key, as the Antigravity plugin's Setup skill describes. That has been checked on QA only.

The provider is `hep`, in QA `hep-qa-infra`. A model the workspace has not enabled does not exist for
the person: an owner or admin enables it in the Gateway console, `https://app.llm.hep.dev` (QA:
`app.llm.qa.hep.dev`).

## Claude Code on the person's own Anthropic login

A Claude Code session has one endpoint, so a Gateway session cannot also reach Anthropic directly.
When the person asks to bypass the Gateway, they start a separate session:

```sh
hep claude --direct [claude arguments]
```

It runs on their claude.ai login and Anthropic's own models; the hepos plugin and hepm keep working.
Exit 4: the direct settings file was edited (the person restores it with `hep install --harness claude-code
--force`); exit 3: there is no user-scope Claude Code install.

## Provider credentials (BYOK)

The Gateway holds provider credentials; they never go into a harness file, an argument or the chat.

```sh
hep byok                                   # the person's own connections; --workspace for shared ones
hep byok openrouter connect                # browser sign-in on this machine (OpenRouter, Hugging Face)
hep byok anthropic set-api-key --workspace # hidden prompt; owner or admin
```

Ask the person to run `set-api-key` in their own terminal, where the prompt hides the key. Pasted keys
for built-in providers belong to the workspace: `--workspace`, an owner or admin, and a recent sign-in
(`hep login --replace` when the Gateway asks for one). Replace a key with `--connection <id>` from
`hep byok <provider>`. A workspace's custom provider may take a personal key, with any required
settings as `--parameter NAME=VALUE`.

## Headless and CI

The script sets the harness up with a scoped workspace key that has `gateway.read` and `gateway.execute`:
`hep install --auth key --harness <id> --yes --key-stdin < key-file` (OpenCode also needs
`--opencode-key-file`, which lets hep write a mode-0600 key file OpenCode reads). Keep `hep` in a directory only its user can write, such as
`~/.local/bin`, and re-run the install after moving or upgrading it (a Homebrew upgrade moves it).
