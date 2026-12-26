// The /roadmap page's list, made from the course itself so the two can't drift apart: a section
// for each phase with its modules in order, each guided project right after the module it's meant
// to follow (`after` in content/projects), and then the Pro Track's projects. Titles and summaries
// are the modules' and projects' own.
// Used by the app's build (scripts/vite-content-chunks.mjs) and the tests.

/**
 * @param {Pick<import("../src/content/types").Content, "modules" | "projects" | "pro">} content
 * @returns {import("../src/content/types").RoadmapSection[]}
 */
export function buildRoadmap({ modules, projects, pro }) {
  const sections = [];
  const project = (p) => ({ kind: "project", id: p.id, title: p.title, summary: p.summary, size: p.milestones.length });
  for (const m of modules) {
    if (sections.at(-1)?.title !== m.phase) sections.push({ title: m.phase, items: [] });
    sections.at(-1).items.push({ kind: "module", id: m.id, title: m.title, summary: m.summary, size: m.steps.length }, ...projects.filter((p) => p.after === m.id).map(project));
  }
  // A project that doesn't say which module it follows still gets its place: after the course.
  const loose = projects.filter((p) => !modules.some((m) => m.id === p.after));
  if (loose.length) sections.push({ title: "Projects", items: loose.map(project) });
  sections.push({ title: "Pro Track", items: pro.map((p) => ({ kind: "pro", id: p.id, title: p.title, summary: p.summary, size: p.hours })) });
  return sections;
}
