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
	filters: { project: "", tag: "", q: "", done: false },
};

// ---- api -------------------------------------------------------------------
async function api(method, path, body) {
	const res = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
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
	return h > 24 ? "age-err" : h > 4 ? "age-warn" : "";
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
	state.tasks = await api("GET", `/api/tasks?${qs}`);
	renderBoard();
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
			? "quick add request…  title ^requester #tag !high https://slack.com/archives/…   (n)"
			: "quick add…  title #tag @project !high   (n)";
}

function cardHtml(t) {
	const tags = t.tags.map((x) => `<span class="tag">#${esc(x)}</span>`).join("");
	const pri = t.priority !== "medium" ? `<span class="pill pri-${t.priority}">${t.priority}</span>` : "";
	const proj = t.project_name ? `<span><span class="swatch" style="background:${esc(t.project_color)}"></span> ${esc(t.project_name)}</span>` : "";
	const sub = t.subtask_count ? `<span>☰ ${t.subtask_done}/${t.subtask_count}</span>` : "";
	const stream = t.stream_name ? `<span class="stream-dot stream-${esc(t.stream_state || "stopped")}" title="stream ${esc(t.stream_name)}: ${esc(t.stream_state || "stopped")}">${esc(t.stream_name)}</span>` : "";
	const req = t.requester ? `<span>^${esc(t.requester)}</span>` : "";
	const due = t.due ? `<span class="${new Date(t.due) < new Date() && t.status !== "done" ? "age-err" : ""}">due ${esc(t.due)}</span>` : "";
	return `<div class="card ${t.status === "done" ? "done" : ""}" draggable="true" data-id="${t.id}" style="border-left-color:${esc(t.project_color || "var(--border)")}">
		<div class="t">${esc(t.title)}</div>
		<div class="meta">${pri}${proj}${req}${tags}${sub}${stream}${due}<span class="spacer"></span><span class="${ageClass(t)}">${ago(t.updated_at)}</span></div>
	</div>`;
}

function renderBoard() {
	const cols = state.meta.boards[state.board];
	$("#board").innerHTML = cols
		.map((s) => {
			const items = state.tasks.filter((t) => t.status === s);
			return `<div class="col" data-status="${s}">
				<div class="col-head"><span>${s.replace("_", " ")}</span><span>${items.length}</span></div>
				<div class="col-body">${items.map(cardHtml).join("") || `<div class="empty">—</div>`}</div>
			</div>`;
		})
		.join("");
	// drag & drop
	$$(".card").forEach((c) => {
		c.addEventListener("dragstart", (e) => {
			e.dataTransfer.setData("text/plain", c.dataset.id);
			c.classList.add("dragging");
		});
		c.addEventListener("dragend", () => c.classList.remove("dragging"));
		c.addEventListener("click", () => openTask(Number(c.dataset.id)));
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
	current = await api("GET", `/api/tasks/${id}`);
	state.open = id;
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
				<span class="stream-dot stream-${esc(t.stream_state || "stopped")}">${esc(t.stream_name || "")} · ${esc(t.stream_state || "stopped")}</span><br/>
				${t.worktree ? `cd ${esc(t.worktree)}${t.branch ? `  <span class="dim"># ${esc(t.branch)}</span>` : ""}<br/>` : ""}
				${sid ? `<button class="small copy" data-copy="pi --resume ${esc(sid)}">copy</button>pi --resume ${esc(sid)}` : ""}
			</div>`;
	}

	$("#d-subtasks").innerHTML =
		t.subtasks
			.map(
				(s) => `<li class="${s.status === "done" ? "done" : ""}"><input type="checkbox" data-sub="${s.id}" ${s.status === "done" ? "checked" : ""}/>
				<a href="#" data-open="${s.id}" class="t">${esc(s.title)}</a><span class="dim small">${s.status}</span>${s.stream_name ? `<span class="stream-dot stream-${esc(s.stream_state || "stopped")} small">${esc(s.stream_name)}</span>` : ""}</li>`,
			)
			.join("") || `<li class="dim small">none</li>`;
	$("#d-links").innerHTML =
		t.links.map((l) => `<li><span class="tag">${esc(l.kind)}</span><a href="${esc(l.url)}" target="_blank">${esc(l.label || l.url)}</a><span class="x" data-dellink="${l.id}">✕</span></li>`).join("") ||
		`<li class="dim small">none</li>`;
	$("#d-comments").innerHTML =
		t.comments
			.map((c) => {
				const sys = c.author.startsWith("system:");
				const who = c.author.replace(/^system:/, "");
				return `<li class="${sys ? "sys" : ""}"><span class="who ${who.startsWith("stream:") || who === "hub" ? "stream" : ""}">${esc(who)} · ${ago(c.created_at)}</span>${sys ? `<span>${esc(c.body)}</span>` : `<div class="md">${md(c.body)}</div>`}</li>`;
			})
			.join("") || `<li class="dim small">no activity</li>`;
	$("#d-times").textContent = `created ${new Date(t.created_at).toLocaleString()} · updated ${ago(t.updated_at)} ago${t.done_at ? ` · done ${new Date(t.done_at).toLocaleString()}` : ""}`;
}

function closeDrawer() {
	$("#drawer").classList.add("hidden");
	state.open = null;
	current = null;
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
				<input value="${esc(p.name)}" data-pname="${p.id}" style="flex:1" />
				<span class="dim small">${p.open_tasks} open</span>
				<button class="ghost small" data-parch="${p.id}">${p.archived ? "unarchive" : "archive"}</button>
				<span class="x" data-pdel="${p.id}" title="delete (tasks keep existing without a project)">✕</span></li>`,
			)
			.join("") || `<li class="dim small">none</li>`;
	$("#projects-dlg").showModal();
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
	$("#f-done").addEventListener("change", (e) => ((state.filters.done = e.target.checked), loadTasks()));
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
	$("#p-list").addEventListener("change", async (e) => {
		const inp = e.target.closest("[data-pname]");
		if (!inp) return;
		await api("PATCH", `/api/projects/${inp.dataset.pname}`, { name: inp.value });
		state.projects = await api("GET", "/api/projects");
		renderFilters();
		loadTasks();
	});

	// drawer
	$("#d-close").addEventListener("click", closeDrawer);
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

	// keyboard
	document.addEventListener("keydown", (e) => {
		const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName);
		if (e.key === "Escape") {
			if ($("#projects-dlg").open) $("#projects-dlg").close();
			else if (typing) e.target.blur();
			else closeDrawer();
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

wire();
loadAll().catch((e) => toast(e.message, true));
