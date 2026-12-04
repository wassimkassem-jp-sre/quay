import assert from "node:assert/strict";
import { test } from "node:test";
import { makeStore, openDb, parseQuickAdd } from "../server/db.js";

const fresh = () => makeStore(openDb(":memory:"));

test("quick-add parsing", () => {
	const p = parseQuickAdd("fix flaky lint #ci #bazel @wayve !high ^bob https://wayve.slack.com/archives/C1/p2");
	assert.equal(p.title, "fix flaky lint");
	assert.deepEqual(p.tags, ["ci", "bazel"]);
	assert.equal(p.project, "wayve");
	assert.equal(p.priority, "high");
	assert.equal(p.requester, "bob");
	assert.equal(p.board, "oncall");
	assert.equal(p.links[0].kind, "slack");
	assert.equal(parseQuickAdd("https://wayve.slack.com/archives/C1/p2").title, "Slack request");
});

test("tasks: create, subtasks, status validation, done_at", () => {
	const s = fresh();
	const t = s.tasks.create({ title: "parent", project: "proj", tags: "A, b,b" });
	assert.equal(t.project_name, "proj");
	assert.deepEqual(t.tags, ["a", "b"]);
	const sub = s.tasks.create({ title: "child", parent_id: t.id });
	assert.equal(sub.project_id, t.project_id);
	assert.equal(s.tasks.get(t.id).subtasks.length, 1);
	assert.throws(() => s.tasks.update(t.id, { status: "new" }), /unknown status/);
	const done = s.tasks.update(t.id, { status: "done" });
	assert.ok(done.done_at);
	assert.equal(done.comments.at(-1).body, "moved backlog → done");
	assert.equal(s.tasks.list({ board: "projects" }).length, 1); // child still open; parent hidden
	assert.equal(s.tasks.list({ board: "projects", includeDone: true, parent: "none" }).length, 1);
});

test("tasks: filters by tag, project, stream and search", () => {
	const s = fresh();
	s.tasks.create({ title: "alpha", tags: ["x"], project: "p1", stream_name: "s1" });
	s.tasks.create({ title: "beta", tags: ["y"], board: "oncall", requester: "carol" });
	assert.equal(s.tasks.list({ tag: "x" })[0].title, "alpha");
	assert.equal(s.tasks.list({ project: "p1" }).length, 1);
	assert.equal(s.tasks.list({ stream: "s1" }).length, 1);
	assert.equal(s.tasks.list({ q: "carol" })[0].title, "beta");
	assert.deepEqual(
		s.tasks.tags().map((t) => t.tag),
		["x", "y"],
	);
});

test("board change resets invalid status; links guess kind", () => {
	const s = fresh();
	const t = s.tasks.create({ title: "t", status: "doing" });
	const moved = s.tasks.update(t.id, { board: "oncall" });
	assert.equal(moved.status, "new");
	const l = s.links.add(t.id, { url: "https://github.com/a/b/pull/1" });
	assert.equal(l.kind, "pr");
	s.projects.create({ name: "dup" });
	assert.throws(() => s.projects.create({ name: "DUP" }), /exists/);
});

test("describeLink derives labels from URLs", async () => {
	const { describeLink } = await import("../server/db.js");
	assert.deepEqual(describeLink("https://www.notion.so/wayve/Wayve-Skills-Database-35803da5d69a80889cc1e7559b2652d6?v=1"), { kind: "notion", label: "Wayve Skills Database" });
	assert.deepEqual(describeLink("https://github.com/wayveai/WayveCode/pull/123"), { kind: "pr", label: "wayveai/WayveCode#123" });
	assert.deepEqual(describeLink("https://wayve.atlassian.net/browse/FM-12"), { kind: "jira", label: "FM-12" });
	assert.equal(describeLink("https://wayve.slack.com/archives/C1/p2").kind, "slack");
	assert.equal(describeLink("https://grafana.wayve.ai/d/abc/fleet-health?x=1").label, "Fleet health");
	assert.deepEqual(describeLink("https://example.com/x"), { kind: "other", label: "" });
});

test("describeLink handles app.notion.com", async () => {
	const { describeLink } = await import("../server/db.js");
	assert.deepEqual(describeLink("https://app.notion.com/p/wayve/SRE-On-Call-Handbook-2b003da5d69a80fcb35df28f6a031dc5?source=copy_link#39603da5"), { kind: "notion", label: "SRE On Call Handbook" });
});

test("attachments: add, list on task, remove deletes file", async () => {
	const fs = await import("node:fs");
	const os = await import("node:os");
	const { join } = await import("node:path");
	const s = fresh();
	const t = s.tasks.create({ title: "with file" });
	const path = join(fs.mkdtempSync(join(os.tmpdir(), "quay-")), "a.txt");
	fs.writeFileSync(path, "hi");
	const a = s.attachments.add(t.id, { name: "a.txt", path, mime: "text/plain", size: 2 });
	assert.equal(s.tasks.get(t.id).attachments[0].name, "a.txt");
	assert.equal(s.tasks.list({})[0].attachment_count, 1);
	s.attachments.remove(a.id);
	assert.equal(fs.existsSync(path), false);
	assert.equal(s.tasks.get(t.id).attachments.length, 0);
});

test("projects: tags, resources, tag filter includes project tags", () => {
	const s = fresh();
	const p = s.projects.create({ name: "infra", tags: ["Platform", "platform"] });
	assert.deepEqual(p.tags, ["platform"]);
	const t = s.tasks.create({ title: "t", project: "infra" });
	assert.equal(s.tasks.list({ tag: "platform" })[0].id, t.id);
	assert.ok(s.tasks.tags().some((x) => x.tag === "platform"));
	s.links.add({ project: p.id }, { url: "https://github.com/a/b" });
	const full = s.projects.full(p.id);
	assert.equal(full.links[0].label, "a/b");
	assert.equal(full.tasks.length, 1);
	assert.throws(() => s.links.add({ project: 999 }, { url: "https://x.y" }), /project not found/);
	s.projects.update(p.id, { tags: [] });
	assert.equal(s.tasks.list({ tag: "platform" }).length, 0);
});
