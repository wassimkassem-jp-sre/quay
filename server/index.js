// Quay: a tiny local kanban. `node server/index.js` → http://127.0.0.1:7777
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { BOARDS, dbPath, filesDir, HttpError, makeStore, openDb, parseQuickAdd, PRIORITIES } from "./db.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const PORT = Number(process.env.QUAY_PORT || 7777);
const HOST = process.env.QUAY_HOST || "127.0.0.1";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const MAX_UPLOAD = 100 * 1024 * 1024;

const store = makeStore(openDb());
store.relabelLinks();

// ---- tiny router -----------------------------------------------------------
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), handler });
const num = (s) => {
	const n = Number(s);
	if (!Number.isInteger(n)) throw new HttpError(400, `bad id "${s}"`);
	return n;
};

route("GET", "/api/meta", () => ({ boards: BOARDS, priorities: PRIORITIES, db: dbPath() }));

route("GET", "/api/projects", (ctx) => store.projects.list({ archived: ctx.query.get("archived") === "1" }));
route("POST", "/api/projects", (ctx) => store.projects.create(ctx.body));
route("GET", "/api/projects/:id", (ctx) => {
	const p = store.projects.full(num(ctx.params.id));
	if (!p) throw new HttpError(404, "project not found");
	return p;
});
route("PATCH", "/api/projects/:id", (ctx) => store.projects.update(num(ctx.params.id), ctx.body));
route("POST", "/api/projects/:id/links", async (ctx) => {
	const link = store.links.add({ project: num(ctx.params.id) }, ctx.body);
	if (!link.label) await store.enrichLinks({ project: link.project_id });
	return store.db.prepare("SELECT * FROM links WHERE id = ?").get(link.id);
});
route("PUT", "/api/projects/:id/files", (ctx) => upload(ctx, { project: num(ctx.params.id) }, `p${ctx.params.id}`));
route("DELETE", "/api/projects/:id", (ctx) => (store.projects.remove(num(ctx.params.id)), { ok: true }));

route("GET", "/api/tags", () => store.tasks.tags());

route("GET", "/api/tasks", (ctx) => {
	const g = (k) => ctx.query.get(k) ?? undefined;
	return store.tasks.list({
		board: g("board"),
		status: g("status"),
		project: g("project"),
		tag: g("tag"),
		q: g("q"),
		parent: g("parent"),
		stream: g("stream"),
		includeDone: g("include_done") === "1",
	});
});
const withTitles = async (task) => {
	await store.enrichLinks(task.id);
	return store.tasks.get(task.id);
};
route("POST", "/api/tasks", (ctx) => withTitles(store.tasks.create(ctx.body)));
route("POST", "/api/quick", (ctx) => {
	const parsed = parseQuickAdd(String(ctx.body.text ?? ""));
	return withTitles(store.tasks.create({ ...parsed, ...ctx.body.defaults, board: ctx.body.board ?? parsed.board ?? "projects" }));
});
route("GET", "/api/tasks/:id", (ctx) => {
	const t = store.tasks.get(num(ctx.params.id));
	if (!t) throw new HttpError(404, "task not found");
	return t;
});
route("PATCH", "/api/tasks/:id", (ctx) => store.tasks.update(num(ctx.params.id), ctx.body, { author: ctx.body.author ?? "me" }));
route("DELETE", "/api/tasks/:id", (ctx) => (store.tasks.remove(num(ctx.params.id)), { ok: true }));
route("POST", "/api/tasks/:id/comments", (ctx) => store.comments.add(num(ctx.params.id), ctx.body));
// Upload: raw request body is the file; ?name=<filename>, content-type header is the mime.
async function upload(ctx, owner, subdir) {
	const rawName = (ctx.query.get("name") || "file").replace(/[/\\\0]/g, "_").slice(0, 150);
	const mime = (ctx.req.headers["content-type"] || "application/octet-stream").split(";")[0];
	const dir = join(filesDir(), subdir);
	mkdirSync(dir, { recursive: true });
	const path = join(dir, `${Date.now().toString(36)}-${rawName}`);
	let size = 0;
	ctx.req.on("data", (c) => {
		size += c.length;
		if (size > MAX_UPLOAD) ctx.req.destroy(new HttpError(413, "file too large"));
	});
	await pipeline(ctx.req, createWriteStream(path));
	return store.attachments.add(owner, { name: rawName, path, mime, size });
}
route("PUT", "/api/tasks/:id/files", (ctx) => upload(ctx, num(ctx.params.id), ctx.params.id));
route("DELETE", "/api/files/:id", (ctx) => (store.attachments.remove(num(ctx.params.id)), { ok: true }));
route("DELETE", "/api/comments/:id", (ctx) => (store.comments.remove(num(ctx.params.id)), { ok: true }));
route("POST", "/api/tasks/:id/links", async (ctx) => {
	const link = store.links.add(num(ctx.params.id), ctx.body);
	if (!link.label) await store.enrichLinks(link.task_id);
	return store.db.prepare("SELECT * FROM links WHERE id = ?").get(link.id);
});
route("DELETE", "/api/links/:id", (ctx) => (store.links.remove(num(ctx.params.id)), { ok: true }));

// ---- server ----------------------------------------------------------------
function readBody(req) {
	return new Promise((resolve, reject) => {
		let data = "";
		req.on("data", (c) => {
			data += c;
			if (data.length > 1e6) reject(new HttpError(413, "body too large"));
		});
		req.on("end", () => {
			if (!data) return resolve({});
			try {
				resolve(JSON.parse(data));
			} catch {
				reject(new HttpError(400, "invalid JSON body"));
			}
		});
		req.on("error", reject);
	});
}

function sendJson(res, status, value) {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" });
	res.end(JSON.stringify(value));
}

function serveStatic(req, res, pathname) {
	const rel = pathname === "/" ? "/index.html" : pathname;
	const file = normalize(join(PUBLIC, rel));
	if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) {
		res.writeHead(404);
		res.end("not found");
		return;
	}
	res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
	createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
	try {
		if (req.method === "OPTIONS") {
			res.writeHead(204, {
				"access-control-allow-origin": "*",
				"access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
				"access-control-allow-headers": "content-type",
			});
			return res.end();
		}
		if (req.method === "GET" && url.pathname.startsWith("/files/")) {
			const a = store.attachments.get(Number(url.pathname.split("/")[2]));
			if (!a || !existsSync(a.path)) throw new HttpError(404, "file not found");
			res.writeHead(200, {
				"content-type": a.mime,
				"content-length": statSync(a.path).size,
				"content-disposition": `${url.searchParams.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
				"cache-control": "private, max-age=86400",
			});
			return createReadStream(a.path).pipe(res);
		}
		if (!url.pathname.startsWith("/api/")) return serveStatic(req, res, url.pathname);
		for (const r of routes) {
			if (r.method !== req.method) continue;
			const m = url.pathname.match(r.re);
			if (!m) continue;
			const body = ["POST", "PATCH"].includes(req.method) ? await readBody(req) : {};
			const result = await r.handler({ params: m.groups ?? {}, query: url.searchParams, body, req });
			return sendJson(res, req.method === "POST" || req.method === "PUT" ? 201 : 200, result);
		}
		throw new HttpError(404, `no route ${req.method} ${url.pathname}`);
	} catch (error) {
		const status = error instanceof HttpError ? error.status : 500;
		if (status === 500) console.error(error);
		sendJson(res, status, { error: error.message });
	}
});

server.listen(PORT, HOST, () => {
	console.log(`quay listening on http://${HOST}:${PORT}  (db: ${dbPath()})`);
});
