---
name: {{plugin}}-publish
description: Turn a text, report or page into a hepos page with its own link, change or find one, or change who can open it. Use when the person wants to share something by link.
metadata: {"internal": "true"}
---

# hepos Publish

Use the actions of the connector **{{connector}}**. If they are missing, follow `/{{plugin}}`.

## A new page

1. **Ask who may open it.** There is no default, and you never choose for them:
   - **public**: anyone with the link.
   - **workspace**: everyone in their hepos workspace.
   - **restricted**: only the people they name by email, who must be in the workspace.
2. Read the text for passwords, private details and names that shouldn't be there. For **public**, say what strangers will
   see and ask once more.
3. `publish_document` with a short `slug`, a `title`, the `files` (one `index.md` is enough) and the `access` they chose.
4. Give them the address from the answer.

## Change or find a page

- `publish_search` or `publish_list_documents` finds it. `publish_read_source` reads its text and its revision.
- `publish_document` with the same `slug` and `expected_revision` replaces it. If hepos says that there is a newer one, read
  that first. Someone else may have changed it.
- `publish_restore` brings an earlier version back.
- `publish_set_document_access` replaces the whole list of people, so read it with `publish_get_document_access` and name
  everyone who keeps access.
- `publish_unpublish` takes the page off the web: its link stops working. Say that before you ask.
