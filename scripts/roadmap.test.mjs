// Tests of the roadmap page's list (scripts/roadmap.mjs): the whole course is on it, once, in order.
// Run: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { loadContent } from "./load-content.mjs";
import { buildRoadmap } from "./roadmap.mjs";

const content = loadContent();
const sections = buildRoadmap(content);
const items = sections.flatMap((s) => s.items);
const ids = (kind) => items.filter((it) => it.kind === kind).map((it) => it.id);

test("every module, guided project and Pro Track project is on the roadmap once", () => {
  assert.deepEqual(ids("module"), content.modules.map((m) => m.id));
  assert.deepEqual(ids("project").sort(), content.projects.map((p) => p.id).sort());
  assert.deepEqual(ids("pro"), content.pro.map((p) => p.id));
  assert.equal(items.length, content.modules.length + content.projects.length + content.pro.length);
});

test("the sections are the course's phases, then the Pro Track", () => {
  assert.deepEqual(sections.map((s) => s.title), [...new Set(content.modules.map((m) => m.phase)), "Pro Track"]);
});

test("a guided project comes after its module, before the next one", () => {
  for (const p of content.projects) {
    const before = items.slice(0, items.findIndex((it) => it.kind === "project" && it.id === p.id));
    assert.equal(before.findLast((it) => it.kind === "module").id, p.after);
  }
});

test("a project with no module to follow comes after the course", () => {
  const some = buildRoadmap({ ...content, projects: content.projects.map((p, i) => (i ? p : { ...p, after: null })) });
  assert.deepEqual(some.at(-2).items.map((it) => it.id), [content.projects[0].id]);
});
