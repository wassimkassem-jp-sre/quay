# ⚓ quay

A tiny local kanban: one board for long-running **projects**, one for **oncall** requests, tags on everything,
and an HTTP API so pi agents (the `streams` extension) can pick up tasks, create subtasks and report back.

Zero dependencies: Node ≥ 22.13 (`node:sqlite`), plain HTML/JS, no build step.

```bash
npm start                # http://127.0.0.1:7777   (db: ~/.local/share/quay/quay.db)
./bin/quay ls            # CLI, see below
npm test
```

## Boards

| Board | Columns | For |
|---|---|---|
| `projects` | backlog → todo → doing → blocked → done | my own work, grouped by project |
| `oncall` | new → triaged → in_progress → waiting → done | requests that come in while oncall (Slack mentions) |

Oncall cards in `new`/`triaged` turn orange after 4h untouched and red after 24h.

**Projects** have a colour, markdown description, **tags** (filtering by a tag also matches every task in a project
carrying it) and **resources**: links and files, same as tasks. Open a project from the `projects` dialog, by clicking
a card's project chip, or via `↗` next to a task's project field; `#project-3` deep-links to it.

Tasks have: title, markdown body, status, priority (`low|medium|high|urgent`), project, tags, due date, requester,
attachments (screenshots and files stored under `~/.local/share/quay/files/<task>/`; paste with ⌘V, drop onto the panel, or the add button), links (labelled from the URL alone — Notion page title from the slug, `owner/repo#123`, Jira key, Grafana dashboard, Slack, Google Docs, Buildkite — else the page `<title>` for public pages), subtasks (`parent_id`), comments, and an
optional pi stream (`stream_name`, `stream_state`, `session_file`, `worktree`, `branch`). The drawer shows the
`pi --resume <id>` command for a task's session.

## Quick add

The input at the top (or `quay add …`) parses one line:

```
fix flaky lint in //foo #ci #bazel @wayve !high ^bob https://wayve.slack.com/archives/C…/p…
```

| Token | Meaning |
|---|---|
| `#tag` | add tag |
| `@project` | project (created if missing) |
| `!low` `!high` `!urgent` | priority |
| `^name` | requester |
| URL | attached as link; a Slack permalink puts the task on the **oncall** board |

Slack flow without an app: in Slack, `⋯ → Copy link` on the message, then paste it (plus a few words) into quick add.

The `done` column is collapsed to a strip (still a drop target, shows the count); click it to expand, `✕` in its header to collapse.

`+ new` (or `shift+n`) opens a full new-task pane; double-click empty space in a column to add a task there. Keys: `n` quick add · `/` search · `1`/`2` switch board · `esc` close · `⌘/ctrl+enter` post comment · drag cards between columns.

## CLI

```
quay add "title #tag @project !high" [--board oncall]
quay ls [--board oncall] [--project X] [--tag t] [--q text] [--done]
quay get 42 · quay mv 42 doing · quay comment 42 "…" · quay link 42 <url> · quay attach 42 <file>… · quay projects · quay serve
```

`QUAY_URL` points the CLI at another server (e.g. through an SSH tunnel from a VM:
`ssh -L 7777:127.0.0.1:7777 mac` then `QUAY_URL=http://127.0.0.1:7777`).

## API

All JSON. `POST` returns 201.

| Method & path | Notes |
|---|---|
| `GET /api/meta` | boards, columns, priorities |
| `GET /api/projects[?archived=1]` · `POST /api/projects` · `PATCH /api/projects/:id` · `DELETE …` | `{name, description, color, tags, archived}` |
| `GET /api/projects/:id` | with `links`, `attachments`, open `tasks`, `done_tasks` |
| `POST /api/projects/:id/links` · `PUT /api/projects/:id/files?name=` | project resources (same shapes as for tasks) |
| `GET /api/tags` | `[{tag, n}]` over open tasks |
| `GET /api/tasks?board=&status=&project=&tag=&q=&parent=none|:id&stream=&include_done=1` | list (open by default) |
| `POST /api/tasks` | any task field; `project` accepts a name; `parent_id` makes a subtask; `links: [{url}]` |
| `POST /api/quick` | `{text, board?, defaults?}` quick-add syntax |
| `GET /api/tasks/:id` | with `subtasks`, `comments`, `links`, `parent` |
| `PATCH /api/tasks/:id` | partial update; status changes are logged as system comments; `author` names who moved it |
| `DELETE /api/tasks/:id` | cascades to subtasks, comments, links |
| `POST /api/tasks/:id/comments` | `{body, author?}` — agents use `author: "stream:<name>"` |
| `POST /api/tasks/:id/links` | `{url, kind?, label?}` |
| `PUT /api/tasks/:id/files?name=<filename>` | raw body is the file, `content-type` is its mime (≤100 MB) |
| `GET /files/:id[?download]` · `DELETE /api/files/:id` | serve / remove an attachment |
| `DELETE /api/comments/:id` · `DELETE /api/links/:id` | |

## Run at login (macOS)

```bash
cp launchd/com.wassim.quay.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.wassim.quay.plist     # logs in /tmp/quay.log
```

## Env

`QUAY_PORT` (7777) · `QUAY_HOST` (127.0.0.1) · `QUAY_DB` (`~/.local/share/quay/quay.db`) · `QUAY_FILES` (`<db dir>/files`) · `QUAY_URL` (CLI only)

## pi integration

See the `quay` and `streams` extensions in my dotfiles (`~/.pi/agent/extensions/`). The hub gets a `quay` tool
(list / get / create / update / comment); "work on task 42 in a stream" starts a stream that reads the task, creates
subtasks if needed, comments progress as `stream:<name>` and moves the task when done.
