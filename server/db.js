// SQLite storage (node:sqlite, no native deps). One file: $QUAY_DB or ~/.local/share/quay/quay.db
import { mkdirSync, rmSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const BOARDS = {
	projects: ["backlog", "todo", "doing", "blocked", "done"],
	oncall: ["new", "triaged", "in_progress", "waiting", "done"],
};
export const PRIORITIES = ["low", "medium", "high", "urgent"];

export function filesDir() {
	return process.env.QUAY_FILES || join(dirname(dbPath()), "files");
}

export function dbPath() {
	return process.env.QUAY_DB || join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "quay", "quay.db");
}

export function openDb(path = dbPath()) {
	if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
	const db = new DatabaseSync(path);
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA foreign_keys = ON;
		CREATE TABLE IF NOT EXISTS projects (
			id INTEGER PRIMARY KEY,
			name TEXT NOT NULL UNIQUE,
			description TEXT NOT NULL DEFAULT '',
			color TEXT NOT NULL DEFAULT '#5b8def',
			archived INTEGER NOT NULL DEFAULT 0,
			created_at TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS tasks (
			id INTEGER PRIMARY KEY,
			board TEXT NOT NULL CHECK (board IN ('projects','oncall')),
			project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
			parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
			title TEXT NOT NULL,
			body TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL,
			priority TEXT NOT NULL DEFAULT 'medium',
			due TEXT,
			requester TEXT NOT NULL DEFAULT '',
			tags TEXT NOT NULL DEFAULT '[]',
			stream_name TEXT,
			stream_state TEXT,
			session_file TEXT,
			worktree TEXT,
			branch TEXT,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			done_at TEXT
		);
		CREATE INDEX IF NOT EXISTS tasks_board_status ON tasks(board, status);
		CREATE INDEX IF NOT EXISTS tasks_parent ON tasks(parent_id);
		CREATE TABLE IF NOT EXISTS comments (
			id INTEGER PRIMARY KEY,
			task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
			author TEXT NOT NULL DEFAULT 'me',
			body TEXT NOT NULL,
			created_at TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS attachments (
			id INTEGER PRIMARY KEY,
			task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
			project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
			name TEXT NOT NULL,
			path TEXT NOT NULL,
			mime TEXT NOT NULL DEFAULT 'application/octet-stream',
			size INTEGER NOT NULL DEFAULT 0,
			created_at TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS links (
			id INTEGER PRIMARY KEY,
			task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
			project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
			kind TEXT NOT NULL DEFAULT 'other',
			url TEXT NOT NULL,
			label TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL
		);
	`);
	migrate(db);
	return db;
}

/** Schema upgrades for databases created by earlier versions. */
function migrate(db) {
	const cols = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
	if (!cols("projects").includes("tags")) db.exec("ALTER TABLE projects ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'");
	for (const table of ["links", "attachments"]) {
		if (cols(table).includes("project_id")) continue;
		// task_id was NOT NULL; rebuild the table so links/files can belong to a project instead.
		const extra = table === "links" ? "kind TEXT NOT NULL DEFAULT 'other', url TEXT NOT NULL, label TEXT NOT NULL DEFAULT ''" : "name TEXT NOT NULL, path TEXT NOT NULL, mime TEXT NOT NULL DEFAULT 'application/octet-stream', size INTEGER NOT NULL DEFAULT 0";
		const fields = table === "links" ? "kind, url, label" : "name, path, mime, size";
		db.exec(`
			CREATE TABLE ${table}_new (
				id INTEGER PRIMARY KEY,
				task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
				project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
				${extra},
				created_at TEXT NOT NULL
			);
			INSERT INTO ${table}_new (id, task_id, ${fields}, created_at) SELECT id, task_id, ${fields}, created_at FROM ${table};
			DROP TABLE ${table};
			ALTER TABLE ${table}_new RENAME TO ${table};
		`);
	}
}

const now = () => new Date().toISOString();

class HttpError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}
export { HttpError };

function normTags(tags) {
	if (tags == null) return [];
	const list = Array.isArray(tags) ? tags : String(tags).split(",");
	return [...new Set(list.map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
}

function rowToTask(row) {
	if (!row) return undefined;
	const t = { ...row, tags: JSON.parse(row.tags || "[]") };
	if (typeof t.links === "string") t.links = JSON.parse(t.links);
	return t;
}

export function makeStore(db) {
	const q = (sql) => db.prepare(sql);

	// ---- projects
	const rowToProject = (row) => (row ? { ...row, tags: JSON.parse(row.tags || "[]") } : undefined);
	const projects = {
		list({ archived = false } = {}) {
			return q(`SELECT p.*, (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status != 'done') AS open_tasks
				FROM projects p ${archived ? "" : "WHERE archived = 0"} ORDER BY name`).all().map(rowToProject);
		},
		get(id) {
			return rowToProject(q("SELECT * FROM projects WHERE id = ?").get(id));
		},
		/** Project with its resources and open tasks. */
		full(id) {
			const p = projects.get(id);
			if (!p) return undefined;
			p.links = q("SELECT * FROM links WHERE project_id = ? ORDER BY created_at").all(id);
			p.attachments = q("SELECT id, project_id, name, mime, size, created_at FROM attachments WHERE project_id = ? ORDER BY created_at").all(id);
			p.tasks = tasks.list({ project: id, parent: "none" });
			p.done_tasks = q("SELECT COUNT(*) AS n FROM tasks WHERE project_id = ? AND status = 'done'").get(id).n;
			return p;
		},
		byName(name) {
			return q("SELECT * FROM projects WHERE lower(name) = lower(?)").get(name);
		},
		create({ name, description = "", color = "#5b8def" }) {
			if (!name?.trim()) throw new HttpError(400, "name required");
			if (projects.byName(name)) throw new HttpError(409, `project "${name}" exists`);
			const r = q("INSERT INTO projects (name, description, color, tags, created_at) VALUES (?, ?, ?, ?, ?)").run(
				name.trim(),
				description,
				color,
				JSON.stringify(normTags(arguments[0].tags)),
				now(),
			);
			return projects.get(r.lastInsertRowid);
		},
		update(id, patch) {
			const p = projects.get(id);
			if (!p) throw new HttpError(404, "project not found");
			const next = { ...p, ...patch, archived: patch.archived != null ? Number(!!patch.archived) : p.archived };
			if (!next.name?.trim()) throw new HttpError(400, "name required");
			q("UPDATE projects SET name = ?, description = ?, color = ?, archived = ?, tags = ? WHERE id = ?").run(
				next.name.trim(),
				next.description ?? "",
				next.color,
				next.archived,
				JSON.stringify(patch.tags !== undefined ? normTags(patch.tags) : p.tags),
				id,
			);
			return projects.get(id);
		},
		remove(id) {
			q("DELETE FROM projects WHERE id = ?").run(id);
			rmSync(join(filesDir(), `p${id}`), { recursive: true, force: true });
		},
	};

	// ---- tasks
	function resolveProject(ref) {
		if (ref == null || ref === "") return null;
		if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
			const p = projects.get(Number(ref));
			if (!p) throw new HttpError(400, `project ${ref} not found`);
			return p.id;
		}
		const p = projects.byName(String(ref)) ?? projects.create({ name: String(ref) });
		return p.id;
	}

	const tasks = {
		list({ board, status, project, tag, q: search, parent, includeDone = false, stream } = {}) {
			const where = [];
			const args = [];
			if (board) {
				where.push("t.board = ?");
				args.push(board);
			}
			if (status) {
				where.push("t.status = ?");
				args.push(status);
			} else if (!includeDone) {
				where.push("t.status != 'done'");
			}
			if (project != null && project !== "") {
				where.push("t.project_id = ?");
				args.push(resolveProject(project));
			}
			if (parent === null || parent === "none") where.push("t.parent_id IS NULL");
			else if (parent != null) {
				where.push("t.parent_id = ?");
				args.push(Number(parent));
			}
			if (tag) {
				where.push("(EXISTS (SELECT 1 FROM json_each(t.tags) j WHERE j.value = ?) OR EXISTS (SELECT 1 FROM json_each(COALESCE(p.tags, '[]')) j WHERE j.value = ?))");
				args.push(String(tag).toLowerCase(), String(tag).toLowerCase());
			}
			if (stream) {
				where.push("t.stream_name = ?");
				args.push(stream);
			}
			if (search) {
				where.push("(t.title LIKE ? OR t.body LIKE ? OR t.requester LIKE ?)");
				const s = `%${search}%`;
				args.push(s, s, s);
			}
			const sql = `SELECT t.*, p.name AS project_name, p.color AS project_color,
				(SELECT COUNT(*) FROM tasks c WHERE c.parent_id = t.id) AS subtask_count,
				(SELECT COUNT(*) FROM tasks c WHERE c.parent_id = t.id AND c.status = 'done') AS subtask_done,
				(SELECT json_group_array(json_object('kind', l.kind, 'url', l.url, 'label', l.label)) FROM links l WHERE l.task_id = t.id) AS links,
				(SELECT COUNT(*) FROM attachments a WHERE a.task_id = t.id) AS attachment_count
				FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
				${where.length ? `WHERE ${where.join(" AND ")}` : ""}
				ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.updated_at DESC`;
			return q(sql).all(...args).map(rowToTask);
		},
		get(id) {
			const t = rowToTask(
				q(`SELECT t.*, p.name AS project_name, p.color AS project_color FROM tasks t
					LEFT JOIN projects p ON p.id = t.project_id WHERE t.id = ?`).get(id),
			);
			if (!t) return undefined;
			t.subtasks = tasks.list({ parent: id, includeDone: true });
			t.comments = q("SELECT * FROM comments WHERE task_id = ? ORDER BY created_at").all(id);
			t.links = q("SELECT * FROM links WHERE task_id = ? ORDER BY created_at").all(id);
			t.attachments = q("SELECT id, task_id, name, mime, size, created_at FROM attachments WHERE task_id = ? ORDER BY created_at").all(id);
			if (t.parent_id) t.parent = q("SELECT id, title, board, status FROM tasks WHERE id = ?").get(t.parent_id);
			return t;
		},
		create(input) {
			const title = input.title?.trim();
			if (!title) throw new HttpError(400, "title required");
			let parent = null;
			if (input.parent_id != null) {
				parent = q("SELECT * FROM tasks WHERE id = ?").get(Number(input.parent_id));
				if (!parent) throw new HttpError(400, `parent task ${input.parent_id} not found`);
			}
			const board = input.board ?? parent?.board ?? "projects";
			if (!BOARDS[board]) throw new HttpError(400, `unknown board "${board}"`);
			const status = input.status ?? BOARDS[board][0];
			if (!BOARDS[board].includes(status)) throw new HttpError(400, `unknown status "${status}" for ${board}`);
			const priority = input.priority ?? "medium";
			if (!PRIORITIES.includes(priority)) throw new HttpError(400, `unknown priority "${priority}"`);
			const ts = now();
			const r = q(`INSERT INTO tasks (board, project_id, parent_id, title, body, status, priority, due, requester, tags,
				stream_name, stream_state, session_file, worktree, branch, created_at, updated_at, done_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
				board,
				input.project_id != null ? resolveProject(input.project_id) : input.project ? resolveProject(input.project) : (parent?.project_id ?? null),
				parent?.id ?? null,
				title,
				input.body ?? "",
				status,
				priority,
				input.due ?? null,
				input.requester ?? "",
				JSON.stringify(normTags(input.tags)),
				input.stream_name ?? null,
				input.stream_state ?? null,
				input.session_file ?? null,
				input.worktree ?? null,
				input.branch ?? null,
				ts,
				ts,
				status === "done" ? ts : null,
			);
			const id = r.lastInsertRowid;
			for (const l of input.links ?? []) links.add(id, l);
			return tasks.get(id);
		},
		update(id, patch, { author = "me" } = {}) {
			const t = q("SELECT * FROM tasks WHERE id = ?").get(id);
			if (!t) throw new HttpError(404, "task not found");
			const next = { ...t };
			const fields = [
				"title",
				"body",
				"priority",
				"due",
				"requester",
				"stream_name",
				"stream_state",
				"session_file",
				"worktree",
				"branch",
			];
			for (const f of fields) if (patch[f] !== undefined) next[f] = patch[f];
			if (patch.board !== undefined) {
				if (!BOARDS[patch.board]) throw new HttpError(400, `unknown board "${patch.board}"`);
				next.board = patch.board;
				if (!BOARDS[next.board].includes(next.status)) next.status = BOARDS[next.board][0];
			}
			if (patch.status !== undefined) {
				if (!BOARDS[next.board].includes(patch.status)) throw new HttpError(400, `unknown status "${patch.status}" for ${next.board}`);
				next.status = patch.status;
			}
			if (patch.tags !== undefined) next.tags = JSON.stringify(normTags(patch.tags));
			if (patch.project !== undefined) next.project_id = resolveProject(patch.project);
			if (patch.project_id !== undefined) next.project_id = resolveProject(patch.project_id);
			if (patch.parent_id !== undefined) next.parent_id = patch.parent_id == null ? null : Number(patch.parent_id);
			if (!PRIORITIES.includes(next.priority)) throw new HttpError(400, `unknown priority "${next.priority}"`);
			const ts = now();
			next.updated_at = ts;
			if (next.status === "done" && t.status !== "done") next.done_at = ts;
			if (next.status !== "done") next.done_at = null;
			q(`UPDATE tasks SET board=?, project_id=?, parent_id=?, title=?, body=?, status=?, priority=?, due=?, requester=?, tags=?,
				stream_name=?, stream_state=?, session_file=?, worktree=?, branch=?, updated_at=?, done_at=? WHERE id=?`).run(
				next.board,
				next.project_id,
				next.parent_id,
				next.title,
				next.body,
				next.status,
				next.priority,
				next.due,
				next.requester,
				next.tags,
				next.stream_name,
				next.stream_state,
				next.session_file,
				next.worktree,
				next.branch,
				next.updated_at,
				next.done_at,
				id,
			);
			if (next.status !== t.status) comments.add(id, { author, body: `moved ${t.status} → ${next.status}`, system: true });
			return tasks.get(id);
		},
		remove(id) {
			q("DELETE FROM tasks WHERE id = ?").run(id);
			rmSync(join(filesDir(), String(id)), { recursive: true, force: true });
		},
		tags() {
			return q(`SELECT tag, SUM(n) AS n FROM (
					SELECT j.value AS tag, COUNT(*) AS n FROM tasks t, json_each(t.tags) j WHERE t.status != 'done' GROUP BY j.value
					UNION ALL
					SELECT j.value AS tag, COUNT(*) AS n FROM projects p, json_each(p.tags) j WHERE p.archived = 0 GROUP BY j.value
				) GROUP BY tag ORDER BY n DESC, tag`).all();
		},
	};

	const comments = {
		add(taskId, { author = "me", body, system = false }) {
			if (!body?.trim()) throw new HttpError(400, "body required");
			if (!q("SELECT 1 FROM tasks WHERE id = ?").get(taskId)) throw new HttpError(404, "task not found");
			const r = q("INSERT INTO comments (task_id, author, body, created_at) VALUES (?, ?, ?, ?)").run(
				taskId,
				system ? `system:${author}` : author,
				body,
				now(),
			);
			if (!system) q("UPDATE tasks SET updated_at = ? WHERE id = ?").run(now(), taskId);
			return q("SELECT * FROM comments WHERE id = ?").get(r.lastInsertRowid);
		},
		remove(id) {
			q("DELETE FROM comments WHERE id = ?").run(id);
		},
	};

	/** owner: a task id (number) or { project: id } */
	const ownerCols = (owner) => {
		if (owner && typeof owner === "object" && owner.project != null) {
			if (!q("SELECT 1 FROM projects WHERE id = ?").get(owner.project)) throw new HttpError(404, "project not found");
			return { task_id: null, project_id: Number(owner.project) };
		}
		if (!q("SELECT 1 FROM tasks WHERE id = ?").get(owner)) throw new HttpError(404, "task not found");
		return { task_id: Number(owner), project_id: null };
	};

	const links = {
		add(owner, { url, kind, label = "" }) {
			if (!url?.trim()) throw new HttpError(400, "url required");
			const o = ownerCols(owner);
			const described = describeLink(url);
			kind ??= described.kind;
			if (!label) label = described.label;
			const r = q("INSERT INTO links (task_id, project_id, kind, url, label, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
				o.task_id,
				o.project_id,
				kind,
				url.trim(),
				label,
				now(),
			);
			return q("SELECT * FROM links WHERE id = ?").get(r.lastInsertRowid);
		},
		remove(id) {
			q("DELETE FROM links WHERE id = ?").run(id);
		},
	};

	const attachments = {
		/** Register a file already written to disk at `path` (absolute). */
		add(owner, { name, path, mime, size }) {
			const o = ownerCols(owner);
			const r = q("INSERT INTO attachments (task_id, project_id, name, path, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
				o.task_id,
				o.project_id,
				name,
				path,
				mime || "application/octet-stream",
				size,
				now(),
			);
			if (o.task_id) q("UPDATE tasks SET updated_at = ? WHERE id = ?").run(now(), o.task_id);
			return q("SELECT id, task_id, project_id, name, mime, size, created_at FROM attachments WHERE id = ?").get(r.lastInsertRowid);
		},
		get(id) {
			return q("SELECT * FROM attachments WHERE id = ?").get(id);
		},
		remove(id) {
			const a = attachments.get(id);
			if (!a) return;
			q("DELETE FROM attachments WHERE id = ?").run(id);
			try {
				unlinkSync(a.path);
			} catch {
				// already gone
			}
		},
	};

	/** Fill in labels for links we could not derive from the URL (public pages only). */
	async function enrichLinks(owner) {
		const o = typeof owner === "object" ? { col: "project_id", id: owner.project } : { col: "task_id", id: owner };
		const pending = q(`SELECT * FROM links WHERE ${o.col} = ? AND label = ''`).all(o.id);
		for (const l of pending) {
			const title = await fetchTitle(l.url);
			if (title) q("UPDATE links SET label = ? WHERE id = ?").run(title, l.id);
		}
	}

	/** Re-derive kind/label for links stored before URL-based labelling existed. */
	function relabelLinks() {
		for (const l of q("SELECT * FROM links WHERE kind = 'other'").all()) {
			const d = describeLink(l.url);
			if (d.kind !== "other") q("UPDATE links SET kind = ?, label = ? WHERE id = ?").run(d.kind, d.label, l.id);
		}
	}

	return { projects, tasks, comments, links, attachments, enrichLinks, relabelLinks, db };
}

export function guessKind(url) {
	return describeLink(url).kind;
}

/** Derive a kind and a human label from the URL alone (works for pages behind SSO like Notion). */
export function describeLink(url) {
	let u;
	try {
		u = new URL(url);
	} catch {
		return { kind: "other", label: "" };
	}
	const host = u.hostname.replace(/^www\./, "");
	const path = decodeURIComponent(u.pathname);
	const titleCase = (slug) => { const t = slug.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
	let m;
	if (/(^|\.)notion\.(so|site|com)$/.test(host)) {
		// /workspace/Page-Title-<32 hex> or /Page-Title-<32 hex>
		const last = path.split("/").filter(Boolean).pop() ?? "";
		const slug = last.replace(/-?[0-9a-f]{32}$/i, "");
		return { kind: "notion", label: slug ? titleCase(slug) : "Notion page" };
	}
	if (host === "github.com") {
		if ((m = path.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)/))) return { kind: "pr", label: `${m[1]}/${m[2]}#${m[3]}` };
		if ((m = path.match(/^\/([^/]+)\/([^/]+)\/issues\/(\d+)/))) return { kind: "issue", label: `${m[1]}/${m[2]}#${m[3]}` };
		if ((m = path.match(/^\/([^/]+)\/([^/]+)\/(?:blob|tree)\/[^/]+\/(.+)/))) return { kind: "github", label: `${m[2]}: ${m[3]}` };
		if ((m = path.match(/^\/([^/]+)\/([^/]+)/))) return { kind: "github", label: `${m[1]}/${m[2]}` };
		return { kind: "github", label: "GitHub" };
	}
	if (host.includes("slack.com") && /\/archives\//.test(path)) return { kind: "slack", label: "Slack message" };
	if (host.endsWith("atlassian.net") || host.includes("jira")) {
		if ((m = path.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/)) || (m = u.search.match(/selectedIssue=([A-Z][A-Z0-9]+-\d+)/))) return { kind: "jira", label: m[1] };
		return { kind: "jira", label: "Jira" };
	}
	if (host.includes("grafana")) {
		if ((m = path.match(/\/d\/[^/]+\/([^/?]+)/))) return { kind: "grafana", label: titleCase(m[1]) };
		if (path.startsWith("/explore")) return { kind: "grafana", label: "Grafana explore" };
		return { kind: "grafana", label: "Grafana" };
	}
	if (host.includes("buildkite.com")) {
		if ((m = path.match(/^\/([^/]+)\/([^/]+)\/builds\/(\d+)/))) return { kind: "buildkite", label: `${m[2]} #${m[3]}` };
		return { kind: "buildkite", label: "Buildkite" };
	}
	if (host.includes("docs.google.com")) {
		const kind = path.startsWith("/document") ? "Google Doc" : path.startsWith("/spreadsheets") ? "Google Sheet" : path.startsWith("/presentation") ? "Google Slides" : "Google Drive";
		return { kind: "gdoc", label: kind };
	}
	return { kind: "other", label: "" };
}

/** Fetch <title> for public pages (3s cap). Returns "" when not available. */
export async function fetchTitle(url) {
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "follow", headers: { accept: "text/html" } });
		if (!res.ok || !(res.headers.get("content-type") || "").includes("html")) return "";
		const html = (await res.text()).slice(0, 200_000);
		const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1];
		const t = og || html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "";
		return t.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim().slice(0, 120);
	} catch {
		return "";
	}
}

/** Parse a quick-add line: "title text #tag #tag2 @project !high https://slack.com/archives/C.../p..." */
export function parseQuickAdd(text) {
	const out = { tags: [], links: [] };
	let title = text.trim();
	title = title.replace(/https?:\/\/\S+/g, (url) => {
		out.links.push({ url, kind: guessKind(url) });
		return "";
	});
	title = title.replace(/(?:^|\s)#([\w./-]+)/g, (_, tag) => {
		out.tags.push(tag);
		return " ";
	});
	title = title.replace(/(?:^|\s)@([\w.-]+)/g, (_, project) => {
		out.project = project;
		return " ";
	});
	title = title.replace(/(?:^|\s)!(low|medium|high|urgent)\b/gi, (_, p) => {
		out.priority = p.toLowerCase();
		return " ";
	});
	title = title.replace(/(?:^|\s)\^(\S+)/g, (_, who) => {
		out.requester = who;
		return " ";
	});
	out.title = title.replace(/\s+/g, " ").trim();
	if (!out.title && out.links[0]) out.title = out.links[0].kind === "slack" ? "Slack request" : out.links[0].url;
	if (out.links.some((l) => l.kind === "slack") && !out.board) out.board = "oncall";
	return out;
}
