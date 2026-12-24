---
name: hep
description: Your hepos at a glance · spending, approvals, Brain, models and connections.
disable-model-invocation: true
metadata: {"internal": "true"}
---

# hepos at a glance

The user typed `/hep`. Read only: change nothing, sign in to nothing, start no other work.

1. Run both, also when one fails. If `hep` is not on `PATH`, use `~/.local/bin/hep`; if that is missing too, say so
   and point to `/hep-setup`.

   ```sh
   hep overview --env prod
   hep doctor --harness grok --env prod
   ```

2. Show what `hep overview` printed, unchanged, in a code block. It is the user's own spending and work: do not
   store it, send it on or comment on it.
3. Below it, one line for each thing that needs the user, with what to do. Nothing needs them: say only that.
   - hepm needs a sign-in: run `/mcps` in Grok, press Enter on `Plugin: hep`, select `hepm` and press `i`, then open the address that Grok shows (`c` copies it).
   - hep is signed out: `hep login --env prod` in their own terminal.
   - Models are missing or broken: `/hep-setup`.
   - Anything else: `/hep-doctor`.

What could not be checked is unknown, not fine. End with: `hep overview --env prod` in another terminal shows the
same without a model turn.
