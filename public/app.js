/* quay frontend: no framework, no build step */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = {
	board: localStorage.getItem("quay.board") || "projects",
	meta: null,
	projects: [],
	tags: [],
	tasks: [],
	open: null, // task id in drawer
	filters: { project: "", tag: "", q: "", done: localStorage.getItem("quay.done") === "1" },
	doneCount: 0,
};


// ---- icons (lucide-style, inline) ---------------------------------------------
const ICONS = {
	anchor: '<circle cx="12" cy="5" r="3"/><path d="M12 22V8M5 12H2a10 10 0 0 0 20 0h-3"/>',
	kanban: '<path d="M6 5v11M12 5v6M18 5v14"/>',
	siren: '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1H5zM21 12h1M2 12h1M12 2v1M4.9 4.9l.7.7M19.1 4.9l-.7.7"/>',
	plus: '<path d="M5 12h14M12 5v14"/>',
	folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
	trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
	x: '<path d="M18 6 6 18M6 6l12 12"/>',
	columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18M15 3v18"/>',
	flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.3 2 1.5 0 2.5-.3 3.7-1v10.3c-1.2.7-2.2 1-3.7 1C13 14.3 11 12.3 8 12.3a6 6 0 0 0-4 1.2"/>',
	tag: '<path d="M12.6 2.6a2 2 0 0 0-1.4-.6H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l9 9a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
	calendar: '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
	user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
	text: '<path d="M17 6.1H3M21 12.1H3M15.1 18H3"/>',
	bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
	list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
	link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5"/>',
	activity: '<path d="M22 12h-2.5a1 1 0 0 0-.9.6l-3.1 7.4a.6.6 0 0 1-1.1 0L9.6 4a.6.6 0 0 0-1.1 0L5.4 11.4a1 1 0 0 1-.9.6H2"/>',
	clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
	inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.8 1.1z"/>',
	circle: '<circle cx="12" cy="12" r="9"/>',
	play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 5 4-5 4z" fill="currentColor" stroke="none"/>',
	ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
	check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
	bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
	search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
	hourglass: '<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/>',
	copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
	git: '<circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9M12 12v3"/>',
	terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
	notion: '<path d="M4 4.5 14.5 3.8c1 0 1.3.1 2 .6l3 2.1c.5.4.6.5.6 1v11.6c0 .9-.3 1.4-1.4 1.5L7.1 21.3c-.9 0-1.3-.1-1.8-.7L3.1 17.7c-.5-.7-.7-1.2-.7-1.8V6c0-.8.3-1.4 1.6-1.5Z"/><path d="M8 8.5v8l1.6-.1v-5.4l5.2 6.2 1.8-.1V8.6L15 8.7v5.5L9.8 8.4Z"/>',
	github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.1-1.3-.3-2.6-1-3.7 .3-1.2.3-2.4 0-3.5 0 0-1 0-3 1.5-2.6-.5-5.4-.5-8 0C6 2 5 2 5 2c-.3 1.1-.3 2.3 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.4.4-.7.8-.8 1.3S9 16.9 9 17.5V22"/><path d="M9 18c-4.5 2-5-2-7-2"/>',
	slack: '<rect width="3" height="8" x="13" y="2" rx="1.5"/><path d="M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5"/><rect width="3" height="8" x="8" y="14" rx="1.5"/><path d="M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5"/><rect width="8" height="3" x="14" y="13" rx="1.5"/><path d="M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5"/><rect width="8" height="3" x="2" y="8" rx="1.5"/><path d="M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5"/>',
	jira: '<path d="m12 2 5 5-5 5-5-5z"/><path d="m12 12 5 5-5 5-5-5z"/>',
	chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
	doc: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>',
	paperclip: '<path d="m21.4 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
	upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
	file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
	rocket: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2 0-2.8a2 2 0 0 0-3-.2Z"/><path d="m12 15-3-3a22 22 0 0 1 2-4c3-4 7-6 11-6 0 4-2 8-6 11a22 22 0 0 1-4 2Z"/><path d="M9 12H4s.5-3 2-4 4 0 4 0M12 15v5s3-.5 4-2 0-4 0-4"/>',
};
const LINK_ICON = { notion: "notion", pr: "github", issue: "github", github: "github", slack: "slack", jira: "jira", grafana: "chart", gdoc: "doc", buildkite: "rocket", other: "link" };
const linkLabel = (l) => l.label || l.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 60);
const linkHtml = (l) => `<a href="${esc(l.url)}" target="_blank" title="${esc(l.url)}" class="lnk ${esc(l.kind)}">${icon(LINK_ICON[l.kind] ?? "link", "sm")}${esc(linkLabel(l))}</a>`;
const icon = (name, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24">${ICONS[name] ?? ""}</svg>`;
const COLS = {
	backlog: { icon: "inbox", color: "#8b93a7" },
	todo: { icon: "circle", color: "#a78bfa" },
	doing: { icon: "play", color: "#6c9cff" },
	blocked: { icon: "ban", color: "#f87171" },
	done: { icon: "check", color: "#34d399" },
	new: { icon: "bell", color: "#c084fc" },
	triaged: { icon: "search", color: "#22d3ee" },
	in_progress: { icon: "play", color: "#6c9cff" },
	waiting: { icon: "hourglass", color: "#fbbf24" },
};
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const avatar = (name) => `<span class="av" style="--h:${hue(name)}">${esc(name.trim()[0]?.toUpperCase() ?? "?")}</span>`;

// ---- api -------------------------------------------------------------------
async function api(method, path, body, file) {
	const res = await fetch(path, {
		method,
		headers: file ? { "content-type": file.type || "application/octet-stream" } : body ? { "content-type": "application/json" } : {},
		body: file ? file : body ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		toast(data.error || res.statusText, true);
		throw new Error(data.error || res.statusText);
	}
	return data;
}

function toast(msg, err = false) {
	const t = $("#toast");
	t.textContent = msg;
	t.className = `toast${err ? " err" : ""}`;
	clearTimeout(toast.timer);
	toast.timer = setTimeout(() => t.classList.add("hidden"), 2500);
}

// ---- helpers ---------------------------------------------------------------
function ago(iso) {
	const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
	if (s < 60) return "now";
	if (s < 3600) return `${Math.floor(s / 60)}m`;
	if (s < 86400) return `${Math.floor(s / 3600)}h`;
	return `${Math.floor(s / 86400)}d`;
}
function ageClass(task) {
	if (task.board !== "oncall" || !["new", "triaged"].includes(task.status)) return "";
	const h = (Date.now() - new Date(task.updated_at).getTime()) / 36e5;
	return h > 24 ? "err" : h > 4 ? "warn" : "";
}
function md(src) {
	let s = esc(src);
	s = s.replace(/```([\s\S]*?)```/g, (_, c) => `<pre>${c.trim()}</pre>`);
	s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
	s = s.replace(/^### (.*)$/gm, "<h3>$1</h3>").replace(/^## (.*)$/gm, "<h2>$1</h2>").replace(/^# (.*)$/gm, "<h1>$1</h1>");
	s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|\s)_([^_]+)_/g, "$1<i>$2</i>");
	s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
	s = s.replace(/(^|[^"(>])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank">$2</a>');
	s = s.replace(/^(?:[-*] .*(?:\n|$))+/gm, (block) => `<ul>${block.trim().split("\n").map((l) => `<li>${l.replace(/^[-*] /, "")}</li>`).join("")}</ul>`);
	s = s.replace(/^(?:- \[( |x)\] .*(?:\n|$))+/gm, (block) => block); // keep checklists as-is inside ul
	return s;
}
const sessionId = (file) => (file ? file.split("/").pop().replace(/\.jsonl$/, "").split("_").pop() : "");

// ---- board -----------------------------------------------------------------
async function loadAll() {
	[state.meta, state.projects, state.tags] = await Promise.all([api("GET", "/api/meta"), api("GET", "/api/projects"), api("GET", "/api/tags")]);
	renderFilters();
	await loadTasks();
}

async function loadTasks() {
	const f = state.filters;
	const qs = new URLSearchParams({ board: state.board, parent: "none" });
	if (f.project) qs.set("project", f.project);
	if (f.tag) qs.set("tag", f.tag);
	if (f.q) qs.set("q", f.q);
	if (f.done) qs.set("include_done", "1");
	const [tasks, doneList] = await Promise.all([
		api("GET", `/api/tasks?${qs}`),
		f.done ? [] : api("GET", `/api/tasks?board=${state.board}&status=done&parent=none`),
	]);
	state.doneCount = f.done ? tasks.filter((t) => t.status === "done").length : doneList.length;
	const fingerprint = JSON.stringify([state.doneCount, f.done, tasks.map((t) => [t.id, t.status, t.updated_at, t.subtask_done, t.stream_state])]);
	const changed = fingerprint !== loadTasks.last || state.board !== loadTasks.lastBoard;
	loadTasks.last = fingerprint;
	loadTasks.lastBoard = state.board;
	state.tasks = tasks;
	if (changed) renderBoard();
	const other = state.board === "projects" ? "oncall" : "projects";
	$(`#n-${state.board}`).textContent = state.tasks.filter((t) => t.status !== "done").length;
	api("GET", `/api/tasks?board=${other}&parent=none`).then((list) => ($(`#n-${other}`).textContent = list.length));
}

function renderFilters() {
	$$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.board === state.board));
	const ps = $("#f-project");
	ps.innerHTML = `<option value="">all projects</option>${state.projects.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.open_tasks})</option>`).join("")}`;
	ps.value = state.filters.project;
	const ts = $("#f-tag");
	ts.innerHTML = `<option value="">all tags</option>${state.tags.map((t) => `<option value="${esc(t.tag)}">#${esc(t.tag)} (${t.n})</option>`).join("")}`;
	ts.value = state.filters.tag;
	const dp = $("#d-project");
	dp.innerHTML = `<option value="">no project</option>${state.projects.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}`;
	$("#quick-input").placeholder =
		state.board === "oncall"
			? "add request…  title ^requester #tag !high https://slack.com/archives/…    n"
			: "add task…  title #tag @project !high    n";
}

const seenCards = new Set();
function cardHtml(t) {
	const tags = t.tags.map((x) => `<span class="tag" style="--h:${hue(x)}">#${esc(x)}</span>`).join("");
	const pri = t.priority !== "medium" ? `<span class="pri ${t.priority}" title="${t.priority}">${icon("flag", "sm")}${t.priority}</span>` : "";
	const proj = t.project_name ? `<span class="proj" data-project="${t.project_id}" title="open project">${esc(t.project_name)}</span>` : "";
	const sub = t.subtask_count ? `<span class="sub ${t.subtask_done === t.subtask_count ? "all" : ""}">${icon("list", "sm")}${t.subtask_done}/${t.subtask_count}</span>` : "";
	const stream = t.stream_name ? `<span class="stream ${esc(t.stream_state || "stopped")}" title="stream ${esc(t.stream_name)}: ${esc(t.stream_state || "stopped")}"><span class="dot"></span>${esc(t.stream_name)}</span>` : "";
	const req = t.requester ? `<span class="who" style="--h:${hue(t.requester)}">${avatar(t.requester)}${esc(t.requester)}</span>` : "";
	const late = t.due && new Date(t.due) < new Date() && t.status !== "done";
	const due = t.due ? `<span class="due ${late ? "late" : ""}">${icon("calendar", "sm")}${esc(t.due.slice(5))}</span>` : "";
	const links = (t.links ?? []).slice(0, 3).map((l) => `<span class="lchip ${esc(l.kind)}" title="${esc(l.url)}">${icon(LINK_ICON[l.kind] ?? "link", "sm")}${esc(linkLabel(l)).slice(0, 28)}</span>`).join("");
	const files = t.attachment_count ? `<span class="sub" title="attachments">${icon("paperclip", "sm")}${t.attachment_count}</span>` : "";
	const ac = ageClass(t);
	const progress = t.subtask_count ? `<div class="progress"><i style="width:${Math.round((100 * t.subtask_done) / t.subtask_count)}%"></i></div>` : "";
	const fresh = !seenCards.has(t.id);
	seenCards.add(t.id);
	return `<div class="card pri-${t.priority} ${t.status === "done" ? "done" : ""} ${fresh ? "" : "settled"}" draggable="true" data-id="${t.id}" style="--pc:${esc(t.project_color || "")}">
		<div class="top"><div class="t">${esc(t.title)}</div><span class="id">#${t.id}</span></div>
		<div class="meta">${pri}${proj}${req}${tags}${sub}${files}${stream}${links}${due}<span class="age ${ac}" title="last activity">${icon("clock", "sm")}${ago(t.updated_at)}</span></div>${progress}
	</div>`;
}

function renderBoard() {
	const cols = state.meta.boards[state.board];
	$("#board").innerHTML = cols
		.map((s) => {
			const items = state.tasks.filter((t) => t.status === s);
			const c = COLS[s] ?? { icon: "circle", color: "#8b93a7" };
			if (s === "done" && !state.filters.done) {
				return `<div class="col collapsed" data-status="done" data-toggle-done style="--c:${c.color}" title="show done tasks">
					<div class="col-head"><span class="ic">${icon(c.icon)}</span><span class="n">${state.doneCount}</span><span class="vlabel">done</span></div>
					<div class="col-body"></div>
				</div>`;
			}
			const collapse = s === "done" ? `<button class="ghost small" data-toggle-done title="hide done tasks">${icon("x", "sm")}</button>` : "";
			return `<div class="col" data-status="${s}" style="--c:${c.color}">
				<div class="col-head"><span class="ic">${icon(c.icon)}</span><span>${s.replace("_", " ")}</span><span class="n">${items.length}</span>${collapse}</div>
				<div class="col-body">${items.map(cardHtml).join("") || `<div class="empty">${icon(c.icon)}<span>no tasks</span><span class="dbl">double-click to add</span><span class="hint">drag a card here to mark it ${s.replace("_", " ")}</span></div>`}</div>
			</div>`;
		})
		.join("");
	$$("[data-toggle-done]").forEach((el) =>
		el.addEventListener("click", (e) => {
			e.stopPropagation();
			state.filters.done = !state.filters.done;
			localStorage.setItem("quay.done", state.filters.done ? "1" : "0");
			loadTasks();
		}),
	);
	// drag & drop
	$$(".card").forEach((c) => {
		c.addEventListener("dragstart", (e) => {
			e.dataTransfer.setData("text/plain", c.dataset.id);
			c.classList.add("dragging");
		});
		c.addEventListener("dragend", () => c.classList.remove("dragging"));
		c.addEventListener("click", (e) => {
			const pj = e.target.closest("[data-project]");
			if (pj) return openProject(Number(pj.dataset.project));
			openTask(Number(c.dataset.id));
		});
	});
	// double-click on empty space in a column → inline "add task" input for that status
	$$(".col:not(.collapsed) .col-body").forEach((body) => {
		body.addEventListener("dblclick", (e) => {
			if (e.target.closest(".card, .inline-add")) return;
			const status = body.closest(".col").dataset.status;
			let form = $(".inline-add", body);
			if (!form) {
				form = document.createElement("form");
				form.className = "inline-add";
				form.innerHTML = `<input placeholder="new ${status.replace("_", " ")} task…  #tag @project !high ^who" /><span class="dim small">enter to add · esc to cancel</span>`;
				$(".empty", body)?.remove();
				body.appendChild(form);
				form.addEventListener("submit", async (ev) => {
					ev.preventDefault();
					const input = $("input", form);
					if (!input.value.trim()) return form.remove();
					const t = await api("POST", "/api/quick", {
						text: input.value,
						board: state.board,
						defaults: { status, ...(state.filters.project ? { project_id: Number(state.filters.project) } : {}) },
					});
					toast(`added #${t.id} ${t.title}`);
					state.tags = await api("GET", "/api/tags");
					renderFilters();
					await loadTasks();
				});
				$("input", form).addEventListener("keydown", (ev) => {
					if (ev.key === "Escape") {
						ev.stopPropagation();
						form.remove();
						loadTasks.last = null; // restore the empty placeholder on next render
						loadTasks();
					}
				});
				$("input", form).addEventListener("blur", () => {
					if (!$("input", form).value.trim()) {
						form.remove();
						loadTasks.last = null;
						loadTasks();
					}
				});
			}
			$("input", form).focus();
		});
	});
	$$(".col").forEach((col) => {
		col.addEventListener("dragover", (e) => {
			e.preventDefault();
			col.classList.add("dragover");
		});
		col.addEventListener("dragleave", () => col.classList.remove("dragover"));
		col.addEventListener("drop", async (e) => {
			e.preventDefault();
			col.classList.remove("dragover");
			const id = Number(e.dataTransfer.getData("text/plain"));
			await api("PATCH", `/api/tasks/${id}`, { status: col.dataset.status });
			await loadTasks();
			if (state.open === id) openTask(id);
		});
	});
}

// ---- drawer ----------------------------------------------------------------
let current = null;
async function openTask(id) {
	if (currentProject) closeProject();
	closeNew();
	current = await api("GET", `/api/tasks/${id}`);
	state.open = id;
	if (location.hash !== `#task-${id}`) history.replaceState(null, "", `#task-${id}`);
	const t = current;
	const d = $("#drawer");
	d.classList.remove("hidden");
	$("#d-id").textContent = `#${t.id}`;
	$("#d-title").value = t.title;
	$("#d-board").value = t.board;
	$("#d-status").innerHTML = state.meta.boards[t.board].map((s) => `<option value="${s}">${s.replace("_", " ")}</option>`).join("");
	$("#d-status").value = t.status;
	$("#d-priority").innerHTML = state.meta.priorities.map((p) => `<option value="${p}">${p}</option>`).join("");
	$("#d-priority").value = t.priority;
	$("#d-project").value = t.project_id ?? "";
	$("#d-project-open").classList.toggle("hidden", !t.project_id);
	$("#d-project-open").dataset.project = t.project_id ?? "";
	$("#d-tags").value = t.tags.join(", ");
	$("#d-due").value = t.due ?? "";
	$("#d-requester").value = t.requester ?? "";
	const parent = $("#d-parent");
	parent.classList.toggle("hidden", !t.parent);
	if (t.parent) parent.innerHTML = `subtask of <a href="#" data-open="${t.parent.id}">#${t.parent.id} ${esc(t.parent.title)}</a>`;
	$("#d-body-view").innerHTML = md(t.body) || `<span class="dim">no description</span>`;
	$("#d-body").value = t.body;
	$("#d-body").classList.add("hidden");
	$("#d-body-view").classList.remove("hidden");
	$("#d-body-edit").textContent = "edit";

	const ss = $("#d-stream-sec");
	ss.classList.toggle("hidden", !t.stream_name && !t.session_file);
	if (t.stream_name || t.session_file) {
		const sid = sessionId(t.session_file);
		$("#d-stream").innerHTML = `
			<div class="stream-box">
				<span class="stream ${esc(t.stream_state || "stopped")}"><span class="dot"></span>${esc(t.stream_name || "")} · ${esc(t.stream_state || "stopped")}</span>
				${t.worktree ? `<div class="cmd">${icon("git", "sm")}<code>${esc(t.worktree)}</code>${t.branch ? `<span class="dim">${esc(t.branch)}</span>` : ""}</div>` : ""}
				${sid ? `<div class="cmd">${icon("terminal", "sm")}<code>pi --resume ${esc(sid)}</code><button class="small" data-copy="pi --resume ${esc(sid)}">${icon("copy", "sm")}copy</button></div>` : ""}
			</div>`;
	}

	$("#d-sub-count").textContent = t.subtasks.length ? `${t.subtasks.filter((x) => x.status === "done").length}/${t.subtasks.length}` : "";
	$("#d-subtasks").innerHTML =
		t.subtasks
			.map(
				(s) => `<li class="${s.status === "done" ? "done" : ""}"><input type="checkbox" data-sub="${s.id}" ${s.status === "done" ? "checked" : ""}/>
				<a href="#" data-open="${s.id}" class="t">${esc(s.title)}</a><span class="dim small" style="color:${COLS[s.status]?.color}">${icon(COLS[s.status]?.icon ?? "circle", "sm")} ${s.status.replace("_", " ")}</span>${s.stream_name ? `<span class="stream ${esc(s.stream_state || "stopped")}"><span class="dot"></span>${esc(s.stream_name)}</span>` : ""}</li>`,
			)
			.join("") || `<li class="dim small">none</li>`;
	const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
	$("#d-files").innerHTML =
		t.attachments
			.map((a) =>
				a.mime.startsWith("image/")
					? `<figure class="thumb"><a href="/files/${a.id}" target="_blank"><img src="/files/${a.id}" alt="${esc(a.name)}" loading="lazy" /></a><figcaption title="${esc(a.name)}">${esc(a.name)}</figcaption><span class="x" data-delfile="${a.id}" title="delete">✕</span></figure>`
					: `<div class="filechip"><a href="/files/${a.id}?download" title="${esc(a.name)}">${icon("file", "sm")}${esc(a.name)}</a><span class="dim small">${fmtSize(a.size)}</span><span class="x" data-delfile="${a.id}" title="delete">✕</span></div>`,
			)
			.join("") || `<div class="dim small" style="padding:0 8px">none — paste a screenshot or drop files here</div>`;
	$("#d-links").innerHTML =
		t.links.map((l) => `<li>${linkHtml(l)}<span class="x" data-dellink="${l.id}">✕</span></li>`).join("") ||
		`<li class="dim small">none</li>`;
	$("#d-comments").innerHTML =
		t.comments
			.map((c) => {
				const sys = c.author.startsWith("system:");
				const who = c.author.replace(/^system:/, "");
				const agent = who.startsWith("stream:") || who === "hub";
				if (sys) return `<li class="sys">${icon("activity", "sm")}<span>${esc(who)} ${esc(c.body)}</span><span class="spacer"></span><span>${ago(c.created_at)}</span></li>`;
				return `<li><span class="whoami ${agent ? "agent" : ""}">${agent ? icon("bot", "sm") : avatar(who)}${esc(who)} · ${ago(c.created_at)}</span><div class="md">${md(c.body)}</div></li>`;
			})
			.join("") || `<li class="dim small">no activity</li>`;
	$("#d-times").textContent = `created ${new Date(t.created_at).toLocaleString()} · updated ${ago(t.updated_at)} ago${t.done_at ? ` · done ${new Date(t.done_at).toLocaleString()}` : ""}`;
}

function closeDrawer() {
	$("#drawer").classList.add("hidden");
	state.open = null;
	current = null;
	if (location.hash) history.replaceState(null, "", location.pathname + location.search);
}

async function patchCurrent(patch) {
	if (!current) return;
	await api("PATCH", `/api/tasks/${current.id}`, patch);
	await Promise.all([loadTasks(), openTask(current.id)]);
	state.tags = await api("GET", "/api/tags");
	renderFilters();
}

// ---- projects dialog -------------------------------------------------------
async function openProjects() {
	const all = await api("GET", "/api/projects?archived=1");
	$("#p-list").innerHTML =
		all
			.map(
				(p) => `<li><span class="swatch" style="background:${esc(p.color)}"></span>
				<a href="#" data-openproject="${p.id}" style="flex:1">${esc(p.name)}</a>
				${p.tags.map((x) => `<span class="tag" style="--h:${hue(x)}">#${esc(x)}</span>`).join("")}
				<span class="dim small">${p.open_tasks} open</span>
				<button class="ghost small" data-parch="${p.id}">${p.archived ? "unarchive" : "archive"}</button>
				<span class="x" data-pdel="${p.id}" title="delete (tasks keep existing without a project)">✕</span></li>`,
			)
			.join("") || `<li class="dim small">none</li>`;
	$("#projects-dlg").showModal();
}

// ---- new-task pane -----------------------------------------------------------
function openNew(preset = {}) {
	closeDrawer();
	closeProject();
	const f = $("#n-form");
	f.reset();
	$("#n-board").value = preset.board ?? state.board;
	$("#n-priority").innerHTML = state.meta.priorities.map((p) => `<option value="${p}" ${p === "medium" ? "selected" : ""}>${p}</option>`).join("");
	$("#n-project").innerHTML = `<option value="">no project</option>${state.projects.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}`;
	$("#n-project").value = preset.project_id ?? state.filters.project ?? "";
	fillNewStatus(preset.status);
	$("#ndrawer").classList.remove("hidden");
	$("#n-title").focus();
}
function fillNewStatus(status) {
	const board = $("#n-board").value;
	$("#n-status").innerHTML = state.meta.boards[board].map((s) => `<option value="${s}">${s.replace("_", " ")}</option>`).join("");
	if (status && state.meta.boards[board].includes(status)) $("#n-status").value = status;
}
function closeNew() {
	$("#ndrawer").classList.add("hidden");
}
async function submitNew() {
	const fd = new FormData($("#n-form"));
	const body = Object.fromEntries(fd.entries());
	if (!body.title.trim()) return;
	body.project_id = body.project_id ? Number(body.project_id) : null;
	body.due = body.due || null;
	body.links = body.links.split("\n").map((u) => u.trim()).filter(Boolean).map((url) => ({ url }));
	const t = await api("POST", "/api/tasks", body);
	toast(`added #${t.id} ${t.title}`);
	state.tags = await api("GET", "/api/tags");
	renderFilters();
	if (t.board !== state.board) {
		state.board = t.board;
		localStorage.setItem("quay.board", state.board);
		renderFilters();
	}
	await loadTasks();
	if ($("#n-another").checked) {
		const keep = { board: body.board, status: body.status, project_id: body.project_id ?? "" };
		openNew(keep);
		$("#n-another").checked = true;
	} else {
		closeNew();
		openTask(t.id);
	}
}

// ---- project panel -----------------------------------------------------------
let currentProject = null;
async function openProject(id) {
	closeDrawer();
	closeNew();
	currentProject = await api("GET", `/api/projects/${id}`);
	const p = currentProject;
	$("#pdrawer").classList.remove("hidden");
	history.replaceState(null, "", `#project-${id}`);
	$("#p-name").value = p.name;
	$("#p-color").value = p.color;
	$("#p-tags").value = p.tags.join(", ");
	$("#p-archive").innerHTML = p.archived ? `${icon("inbox", "sm")}unarchive` : `${icon("inbox", "sm")}archive`;
	$("#p-desc-view").innerHTML = md(p.description) || `<span class="dim">no description</span>`;
	$("#p-desc").value = p.description;
	$("#p-desc").classList.add("hidden");
	$("#p-desc-view").classList.remove("hidden");
	$("#p-desc-edit").textContent = "edit";
	$("#p-links").innerHTML = p.links.map((l) => `<li>${linkHtml(l)}<span class="x" data-dellink="${l.id}">✕</span></li>`).join("") || `<li class="dim small">no links yet</li>`;
	$("#p-files").innerHTML = filesHtml(p.attachments);
	$("#p-task-count").textContent = `${p.tasks.length} open · ${p.done_tasks} done`;
	$("#p-tasks").innerHTML =
		p.tasks
			.map((t) => {
				const c = COLS[t.status] ?? { icon: "circle", color: "#8b93a7" };
				return `<li><span style="color:${c.color}">${icon(c.icon, "sm")}</span><a href="#" data-open="${t.id}" class="t">${esc(t.title)}</a><span class="dim small">${t.status.replace("_", " ")}</span>${t.tags.map((x) => `<span class="tag" style="--h:${hue(x)}">#${esc(x)}</span>`).join("")}</li>`;
			})
			.join("") || `<li class="dim small">none</li>`;
}
function closeProject() {
	$("#pdrawer").classList.add("hidden");
	currentProject = null;
	if (location.hash.startsWith("#project-")) history.replaceState(null, "", location.pathname + location.search);
}
async function patchProject(patch) {
	if (!currentProject) return;
	await api("PATCH", `/api/projects/${currentProject.id}`, patch);
	[state.projects, state.tags] = await Promise.all([api("GET", "/api/projects"), api("GET", "/api/tags")]);
	renderFilters();
	await Promise.all([loadTasks(), openProject(currentProject.id)]);
}
function filesHtml(list) {
	const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
	return (
		list
			.map((a) =>
				a.mime.startsWith("image/")
					? `<figure class="thumb"><a href="/files/${a.id}" target="_blank"><img src="/files/${a.id}" alt="${esc(a.name)}" loading="lazy" /></a><figcaption title="${esc(a.name)}">${esc(a.name)}</figcaption><span class="x" data-delfile="${a.id}" title="delete">✕</span></figure>`
					: `<div class="filechip"><a href="/files/${a.id}?download" title="${esc(a.name)}">${icon("file", "sm")}${esc(a.name)}</a><span class="dim small">${fmtSize(a.size)}</span><span class="x" data-delfile="${a.id}" title="delete">✕</span></div>`,
			)
			.join("") || ""
	);
}
async function uploadTo(base, files, after) {
	let n = 0;
	for (const f of files) {
		const name = f.name || `screenshot-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`;
		await api("PUT", `${base}/files?name=${encodeURIComponent(name)}`, undefined, f);
		n++;
	}
	toast(`attached ${n} file${n > 1 ? "s" : ""}`);
	await after();
}
function wireDropzone(panel, zone, getBase, after) {
	let depth = 0;
	panel.addEventListener("dragenter", (e) => {
		if (!e.dataTransfer?.types.includes("Files")) return;
		depth++;
		zone.classList.remove("hidden");
	});
	panel.addEventListener("dragleave", () => {
		if (--depth <= 0) {
			depth = 0;
			zone.classList.add("hidden");
		}
	});
	panel.addEventListener("dragover", (e) => {
		if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
	});
	panel.addEventListener("drop", (e) => {
		if (!e.dataTransfer?.files.length) return;
		e.preventDefault();
		depth = 0;
		zone.classList.add("hidden");
		const base = getBase();
		if (base) uploadTo(base, [...e.dataTransfer.files], after);
	});
}

// ---- wiring ----------------------------------------------------------------
function wire() {
	$$(".tab").forEach((b) =>
		b.addEventListener("click", () => {
			state.board = b.dataset.board;
			localStorage.setItem("quay.board", state.board);
			renderFilters();
			loadTasks();
		}),
	);
	$("#quick").addEventListener("submit", async (e) => {
		e.preventDefault();
		const input = $("#quick-input");
		if (!input.value.trim()) return;
		const t = await api("POST", "/api/quick", { text: input.value, board: state.board, defaults: state.filters.project ? { project_id: Number(state.filters.project) } : {} });
		input.value = "";
		toast(`added #${t.id} ${t.title}`);
		state.tags = await api("GET", "/api/tags");
		renderFilters();
		await loadTasks();
	});
	$("#f-project").addEventListener("change", (e) => ((state.filters.project = e.target.value), loadTasks()));
	$("#f-tag").addEventListener("change", (e) => ((state.filters.tag = e.target.value), loadTasks()));
	let searchTimer;
	$("#f-search").addEventListener("input", (e) => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => ((state.filters.q = e.target.value.trim()), loadTasks()), 200);
	});
	$("#btn-projects").addEventListener("click", openProjects);
	$("#p-close").addEventListener("click", () => $("#projects-dlg").close());
	$("#p-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const fd = new FormData(e.target);
		await api("POST", "/api/projects", { name: fd.get("name"), color: fd.get("color") });
		e.target.reset();
		state.projects = await api("GET", "/api/projects");
		renderFilters();
		openProjects();
	});
	$("#p-list").addEventListener("click", async (e) => {
		const op = e.target.closest("[data-openproject]");
		if (op) {
			e.preventDefault();
			$("#projects-dlg").close();
			return openProject(Number(op.dataset.openproject));
		}
		const arch = e.target.closest("[data-parch]");
		const del = e.target.closest("[data-pdel]");
		if (arch) {
			const p = (await api("GET", "/api/projects?archived=1")).find((x) => x.id === Number(arch.dataset.parch));
			await api("PATCH", `/api/projects/${p.id}`, { archived: !p.archived });
		} else if (del && confirm("Delete project? Tasks are kept.")) {
			await api("DELETE", `/api/projects/${del.dataset.pdel}`);
		} else return;
		state.projects = await api("GET", "/api/projects");
		renderFilters();
		openProjects();
		loadTasks();
	});

	// drawer
	$("#d-close").addEventListener("click", closeDrawer);
	$("#d-project-open").addEventListener("click", (e) => {
		e.preventDefault();
		if (e.currentTarget.dataset.project) openProject(Number(e.currentTarget.dataset.project));
	});
	$("#d-delete").addEventListener("click", async () => {
		if (!current || !confirm(`Delete #${current.id} "${current.title}"?`)) return;
		await api("DELETE", `/api/tasks/${current.id}`);
		closeDrawer();
		loadTasks();
	});
	$("#d-title").addEventListener("change", (e) => patchCurrent({ title: e.target.value }));
	$("#d-status").addEventListener("change", (e) => patchCurrent({ status: e.target.value }));
	$("#d-priority").addEventListener("change", (e) => patchCurrent({ priority: e.target.value }));
	$("#d-board").addEventListener("change", (e) => patchCurrent({ board: e.target.value }));
	$("#d-project").addEventListener("change", (e) => patchCurrent({ project_id: e.target.value ? Number(e.target.value) : null }));
	$("#d-tags").addEventListener("change", (e) => patchCurrent({ tags: e.target.value }));
	$("#d-due").addEventListener("change", (e) => patchCurrent({ due: e.target.value || null }));
	$("#d-requester").addEventListener("change", (e) => patchCurrent({ requester: e.target.value }));
	$("#d-body-edit").addEventListener("click", async () => {
		const ta = $("#d-body");
		const editing = !ta.classList.contains("hidden");
		if (editing) {
			await patchCurrent({ body: ta.value });
		} else {
			ta.classList.remove("hidden");
			$("#d-body-view").classList.add("hidden");
			$("#d-body-edit").textContent = "save";
			ta.focus();
		}
	});
	$("#d-subtask-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const input = $("input", e.target);
		if (!input.value.trim() || !current) return;
		await api("POST", "/api/tasks", { title: input.value, parent_id: current.id });
		input.value = "";
		patchCurrent({});
	});
	const refreshTask = async () => {
		if (current) await Promise.all([openTask(current.id), loadTasks()]);
	};
	$("#d-file").addEventListener("change", (e) => {
		if (current) uploadTo(`/api/tasks/${current.id}`, [...e.target.files], refreshTask);
		e.target.value = "";
	});
	wireDropzone($("#drawer"), $("#d-drop"), () => current && `/api/tasks/${current.id}`, refreshTask);
	document.addEventListener("paste", (e) => {
		const files = [...(e.clipboardData?.files ?? [])];
		if (!files.length) return;
		if (currentProject) {
			e.preventDefault();
			uploadTo(`/api/projects/${currentProject.id}`, files, () => openProject(currentProject.id));
		} else if (current) {
			e.preventDefault();
			uploadTo(`/api/tasks/${current.id}`, files, refreshTask);
		}
	});
	$("#d-link-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const input = $("input", e.target);
		if (!input.value.trim() || !current) return;
		await api("POST", `/api/tasks/${current.id}/links`, { url: input.value });
		input.value = "";
		openTask(current.id);
	});
	const commentTa = $("#d-comment-form textarea");
	commentTa.addEventListener("keydown", async (e) => {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && commentTa.value.trim() && current) {
			e.preventDefault();
			await api("POST", `/api/tasks/${current.id}/comments`, { body: commentTa.value });
			commentTa.value = "";
			patchCurrent({});
		}
	});
	$("#drawer").addEventListener("click", async (e) => {
		const open = e.target.closest("[data-open]");
		const dellink = e.target.closest("[data-dellink]");
		const delfile = e.target.closest("[data-delfile]");
		if (delfile) {
			await api("DELETE", `/api/files/${delfile.dataset.delfile}`);
			openTask(current.id);
			loadTasks();
			return;
		}
		const sub = e.target.closest("[data-sub]");
		const copy = e.target.closest("[data-copy]");
		if (open) {
			e.preventDefault();
			openTask(Number(open.dataset.open));
		} else if (dellink) {
			await api("DELETE", `/api/links/${dellink.dataset.dellink}`);
			openTask(current.id);
		} else if (sub) {
			const s = current.subtasks.find((x) => x.id === Number(sub.dataset.sub));
			await api("PATCH", `/api/tasks/${s.id}`, { status: sub.checked ? "done" : state.meta.boards[s.board][0] });
			patchCurrent({});
		} else if (copy) {
			navigator.clipboard.writeText(copy.dataset.copy);
			toast("copied");
		}
	});

	// click outside the drawer closes it (ignore clicks on cards: they open another task)
	document.addEventListener("mousedown", (e) => {
		if (!state.open || $("#projects-dlg").open) return;
		if (e.target.closest("#drawer, .card, #toast")) return;
		closeDrawer();
	});

	// new-task pane
	$("#btn-new").addEventListener("click", () => openNew());
	$("#n-close").addEventListener("click", closeNew);
	$("#n-board").addEventListener("change", () => fillNewStatus());
	$("#n-form").addEventListener("submit", (e) => {
		e.preventDefault();
		submitNew();
	});
	$("#n-form").addEventListener("keydown", (e) => {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			submitNew();
		}
	});
	document.addEventListener("mousedown", (e) => {
		if ($("#ndrawer").classList.contains("hidden")) return;
		if (e.target.closest("#ndrawer, #btn-new, #toast")) return;
		closeNew();
	});

	// project panel
	$("#p-close-drawer").addEventListener("click", closeProject);
	$("#p-name").addEventListener("change", (e) => patchProject({ name: e.target.value }));
	$("#p-color").addEventListener("change", (e) => patchProject({ color: e.target.value }));
	$("#p-tags").addEventListener("change", (e) => patchProject({ tags: e.target.value }));
	$("#p-archive").addEventListener("click", () => patchProject({ archived: !currentProject.archived }));
	$("#p-delete").addEventListener("click", async () => {
		if (!currentProject || !confirm(`Delete project "${currentProject.name}"? Its tasks are kept.`)) return;
		await api("DELETE", `/api/projects/${currentProject.id}`);
		closeProject();
		state.projects = await api("GET", "/api/projects");
		renderFilters();
		loadTasks();
	});
	$("#p-desc-edit").addEventListener("click", async () => {
		const ta = $("#p-desc");
		if (!ta.classList.contains("hidden")) return patchProject({ description: ta.value });
		ta.classList.remove("hidden");
		$("#p-desc-view").classList.add("hidden");
		$("#p-desc-edit").textContent = "save";
		ta.focus();
	});
	$("#p-link-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const input = $("input", e.target);
		if (!input.value.trim() || !currentProject) return;
		await api("POST", `/api/projects/${currentProject.id}/links`, { url: input.value });
		input.value = "";
		openProject(currentProject.id);
	});
	$("#p-task-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const input = $("input", e.target);
		if (!input.value.trim() || !currentProject) return;
		await api("POST", "/api/quick", { text: input.value, board: "projects", defaults: { project_id: currentProject.id } });
		input.value = "";
		await Promise.all([loadTasks(), openProject(currentProject.id)]);
	});
	$("#p-file").addEventListener("change", (e) => {
		if (currentProject) uploadTo(`/api/projects/${currentProject.id}`, [...e.target.files], () => openProject(currentProject.id));
		e.target.value = "";
	});
	wireDropzone($("#pdrawer"), $("#p-drop"), () => currentProject && `/api/projects/${currentProject.id}`, () => openProject(currentProject.id));
	$("#pdrawer").addEventListener("click", async (e) => {
		const open = e.target.closest("[data-open]");
		const dellink = e.target.closest("[data-dellink]");
		const delfile = e.target.closest("[data-delfile]");
		if (open) {
			e.preventDefault();
			closeProject();
			openTask(Number(open.dataset.open));
		} else if (dellink) {
			await api("DELETE", `/api/links/${dellink.dataset.dellink}`);
			openProject(currentProject.id);
		} else if (delfile) {
			await api("DELETE", `/api/files/${delfile.dataset.delfile}`);
			openProject(currentProject.id);
		}
	});
	document.addEventListener("mousedown", (e) => {
		if (!currentProject || $("#projects-dlg").open) return;
		if (e.target.closest("#pdrawer, .card, #toast, [data-project]")) return;
		closeProject();
	});

	// keyboard
	document.addEventListener("keydown", (e) => {
		const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName);
		if (e.key === "Escape") {
			if ($("#projects-dlg").open) $("#projects-dlg").close();
			else if (!$("#ndrawer").classList.contains("hidden")) closeNew();
			else if (typing) e.target.blur();
			else if (currentProject) closeProject();
			else closeDrawer();
		} else if (!typing && e.key === "N") {
			e.preventDefault();
			openNew();
		} else if (!typing && e.key === "n") {
			e.preventDefault();
			$("#quick-input").focus();
		} else if (!typing && e.key === "/") {
			e.preventDefault();
			$("#f-search").focus();
		} else if (!typing && (e.key === "1" || e.key === "2")) {
			$$(".tab")[Number(e.key) - 1].click();
		}
	});

	// live-ish refresh so stream updates show up
	setInterval(async () => {
		if (document.hidden) return;
		await loadTasks();
		const editing = $("#drawer").contains(document.activeElement) || !$("#d-body").classList.contains("hidden");
		if (state.open && !editing) openTask(state.open).catch(() => closeDrawer());
	}, 10_000);
}

$$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
wire();
const boardParam = new URLSearchParams(location.search).get("board");
if (boardParam && ["projects", "oncall"].includes(boardParam)) state.board = boardParam;
loadAll()
	.then(() => {
		const m = location.hash.match(/^#task-(\d+)$/);
		if (m) openTask(Number(m[1]));
		const pm = location.hash.match(/^#project-(\d+)$/);
		if (pm) openProject(Number(pm[1]));
		if (location.hash === "#new") {
			history.replaceState(null, "", location.pathname + location.search);
			openNew();
		}
	})
	.catch((e) => toast(e.message, true));
