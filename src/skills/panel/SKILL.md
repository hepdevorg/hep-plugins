---
name: panel
harnesses: grok
description: Your hepos at a glance · spending, limits, approvals, Brain and MCP servers. Add usage, or mcp and a few words.
disable-model-invocation: true
metadata: {"internal": "true"}
---

# hepos at a glance

The user typed `/{{plugin}} $ARGUMENTS`. Read only: change nothing, sign in to nothing, start no other work.

**With `usage`** run only `hep usage --env {{env}}` and show it as in step 2: what is left on their subscriptions and limits,
and their last year. **With `mcp`** run only `hep mcp list --env {{env}} -- '<the words after it>'`, with letters, digits and
spaces only, or without `--` and words when there are none. Show each server with what it needs and its page. There the user connects
it; never do that for them. **Otherwise:**

1. Run both, also when one fails. If `hep` is not on `PATH`, use `~/.local/bin/hep`; if that is missing too, say so
   and point to `{{skill:setup}}`.

   ```sh
   hep overview --env {{env}}
   hep doctor --harness {{harness}} --env {{env}}
   ```

2. Show what `hep overview` printed, unchanged, in a code block. It is the user's own spending and work: do not
   store it, send it on or comment on it.
3. Below it, one line for each thing that needs the user, with what to do. Nothing needs them: say only that.
   - hepm needs a sign-in: {{hepm_sign_in}}.
   - hep is signed out: `hep login --env {{env}}` in their own terminal.
   - Models are missing or broken: `{{skill:setup}}`.
   - MCP servers wait for their account or setup: `/{{plugin}} mcp` names them.
   - A limit is used up or nearly: `/{{plugin}} usage` shows all of them.
   - Anything else: `{{skill:doctor}}`.

What could not be checked is unknown, not fine. End with: `hep overview --env {{env}}` in another terminal shows the
same without a model turn.
