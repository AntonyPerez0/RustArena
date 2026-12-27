import core from "virtual:content";
import stepLoaders from "virtual:content/steps";
import type { Drill, Module, ProProject, Project, RoadmapSection, Step, Topic } from "./types";

// The course is too big to send to every page, so it comes in pieces (scripts/vite-content-chunks.mjs):
// the outline below loads with the app, and the rest loads when a page needs it. Pages say what
// they need in App.tsx and don't render until it's here, so they can read these synchronously.
// The arrays and maps are filled in place, so every import sees the loaded data. Read them while
// rendering, not at a module's top level: a page's module can run before its data has arrived.

/** Modules with each step's id, title and address; the rest of a module's steps arrive with loadModule. */
export const modules = core.modules as Module[];
export const placement = core.placement as (Drill & { module: string })[];
export const nextPage = core.next as { title: string; description: string; body: string };
/** Sizes of the parts that load on demand, for pages that only show how much there is. */
export const counts = core.counts;

/** Loaded by loadPart("drills"). */
export const drills: Drill[] = [];
/** Loaded by loadPart("projects"). */
export const projects: Project[] = [];
export const projectById = new Map<string, Project>();
/** Loaded by loadPart("pro"). */
export const pro: ProProject[] = [];
export const proById = new Map<string, ProProject>();
/** Loaded by loadPart("topics"). */
export const topics: Topic[] = [];
export const topicBySlug = new Map<string, Topic>();
/** Loaded by loadPart("roadmap"). */
export const roadmap: RoadmapSection[] = [];

const parts = {
  drills: () => import("virtual:content/drills").then((m) => void drills.push(...(m.default as Drill[]))),
  projects: () =>
    import("virtual:content/projects").then((m) => {
      projects.push(...(m.default as Project[]));
      for (const p of projects) projectById.set(p.id, p);
    }),
  pro: () =>
    import("virtual:content/pro").then((m) => {
      pro.push(...(m.default as ProProject[]));
      for (const p of pro) proById.set(p.id, p);
    }),
  topics: () =>
    import("virtual:content/topics").then((m) => {
      topics.push(...(m.default as Topic[]));
      for (const t of topics) topicBySlug.set(t.slug, t);
    }),
  roadmap: () => import("virtual:content/roadmap").then((m) => void roadmap.push(...(m.default as RoadmapSection[]))),
};
export type Part = keyof typeof parts;

const done = new Set<string>();
const pending = new Map<string, Promise<void>>();
/** Run a load once; a failed one (say, offline) can be tried again. */
function once(key: string, load: () => Promise<void>): Promise<void> {
  let p = pending.get(key);
  if (!p) {
    p = load().then(
      () => void done.add(key),
      (e) => {
        pending.delete(key);
        throw e;
      },
    );
    pending.set(key, p);
  }
  return p;
}

export const loadPart = (part: Part) => once(part, parts[part]);

/** Null when every part is loaded; otherwise a promise that settles when they are. */
export function need(...ps: Part[]): Promise<unknown> | null {
  const missing = ps.filter((p) => !done.has(p));
  return missing.length ? Promise.all(missing.map(loadPart)) : null;
}

/** Load the full steps (text, exercise, tests) of a module. Unknown modules resolve at once. */
export function loadModule(id: string): Promise<void> {
  const m = moduleById.get(id);
  const loader = (stepLoaders as Record<string, (() => Promise<{ default: Partial<Step>[] }>) | undefined>)[id];
  if (!m || !loader) return Promise.resolve();
  return once("module:" + id, () => loader().then((r) => r.default.forEach((rest, i) => Object.assign(m.steps[i], rest))));
}

/** Null when the module's steps are loaded (or there's no such module); otherwise a promise. */
export function needModule(id: string): Promise<void> | null {
  return !moduleById.has(id) || done.has("module:" + id) ? null : loadModule(id);
}

export const moduleById = new Map(modules.map((m) => [m.id, m]));
/** A module's number in the course (1-based), as shown on badges. */
export const moduleNumber = (id: string) => modules.findIndex((m) => m.id === id) + 1;

/** A step's address. */
export function stepPath(m: Module, step: Step) {
  return `/learn/${m.id}/${step.slug}`;
}

/** A module's first step, where "start this lesson" links go. */
export function firstStepPath(moduleId: string) {
  const m = moduleById.get(moduleId);
  return m ? stepPath(m, m.steps[0]) : "/learn";
}

/** The step an address names (its slug). */
export function findStep(m: Module, key: string): Step | null {
  return m.steps.find((s) => s.slug === key) ?? null;
}

export const allSteps: { module: Module; step: Step; index: number }[] = modules.flatMap((m) =>
  m.steps.map((step, index) => ({ module: m, step, index })),
);

export const phases: { name: string; modules: Module[] }[] = [];
for (const m of modules) {
  let p = phases.find((x) => x.name === m.phase);
  if (!p) phases.push((p = { name: m.phase, modules: [] }));
  p.modules.push(m);
}

export const drillsByTopic = new Map<string, number>(Object.entries(counts.drillsByTopic));
