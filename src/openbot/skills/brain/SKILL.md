---
name: {{plugin}}-brain
description: Look something up in the person's hepos memory (Brain), remember something for them, or share a note with their team. Use when they ask what was decided or agreed, say "remember this", or correct something you got wrong.
metadata: {"internal": "true"}
---

# hepos Brain

Use the actions of the connector **{{connector}}**. If they are missing, follow `/{{plugin}}`.

## Look something up

1. `brain_recall` with a specific question. For more, `brain_search` with `within: "readable"`.
2. Read the entry with `brain_get` before you rely on it. Look at its state:
   - **accepted**: it holds.
   - **provisional**: someone's note, not yet confirmed. Check it, or say that you didn't.
   - **contested**: it still holds, and someone objected. Say both.
   - **suspended**: don't act on it. Tell the person.
3. Answer in your own words and name the entry. Two entries disagree? Show both and don't pick one yourself. Nothing
   found? Say so. It doesn't prove that nothing was decided.

## Remember something for this person

This is private: only they see it.

1. Say the one or two sentences you will keep. Leave out passwords, keys, codes and other people's private details.
2. Call `brain_remember` with them as `markdown`, a short `subject` and `seen: []`. OpenBot's card asks the person.
3. To change an entry, `brain_get` it, edit what it says now, and send its `head` in `seen`. If hepos answers that the
   entry changed, read it again and ask again.

To forget something, read the entry, say which one it is and use `brain_revise` with `action: "retire"`.

## Share it with the team

Only when the person asks, and after they saw the exact text and who will read it.

1. Write a short text: when it applies, what to do, the exception. A decision needs the person's own words: ask for them.
2. `brain_compare` with the path and the text. Show what is already there. If the same thing exists, link to it instead.
3. `brain_capture` with the unchanged text, what `brain_compare` returned, your judgment on each entry it listed, and
   **evidence**: a public link, or the person's own words. Use `openbot` as `harness`. No evidence, no shared note.
4. Say what happened: it is saved as **provisional**. It isn't accepted, and you didn't decide anything. People do, on
   the page behind `console_url`.

If hepos refuses it, say why in plain words. Don't reword it to get it through.
