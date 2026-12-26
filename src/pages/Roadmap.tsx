import { Link } from "../lib/router";
import { Briefcase, Check, CircleDashed, Hammer } from "lucide-react";
import { InlineMd } from "../components/Markdown";
import { firstStepPath, moduleById, moduleNumber, roadmap, stepPath } from "../content";
import type { RoadmapItem, RoadmapSection } from "../content/types";
import { useStore, type State } from "../state/store";
import { moduleProgress } from "../state/derived";
import { useTitle } from "../lib/title";

type Progress = { done: number; total: number; unit: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function progressOf(s: State, it: RoadmapItem): Progress {
  if (it.kind === "module") return { ...moduleProgress(s, it.id), unit: "lessons" };
  if (it.kind === "project") return { done: s.projects[it.id]?.completed.length ?? 0, total: it.size, unit: "milestones" };
  return { done: s.pro[it.id] ? 1 : 0, total: 1, unit: "projects" };
}
const complete = (p: Progress) => p.done >= p.total;

/** Where an entry's link goes: a module's first unfinished lesson (or its start), or the project's page. */
function targetOf(s: State, it: RoadmapItem): string {
  if (it.kind !== "module") return `/${it.kind === "pro" ? "pro" : "projects"}/${it.id}`;
  const m = moduleById.get(it.id);
  const next = m?.steps.find((st) => !s.steps[st.id]?.done);
  return m && next ? stepPath(m, next) : firstStepPath(it.id);
}

/** What a section holds, like "Modules 1 to 8, 1 guided project". */
function contents({ items }: RoadmapSection): string {
  const nums = items.filter((it) => it.kind === "module").map((it) => moduleNumber(it.id));
  const guided = items.filter((it) => it.kind === "project").length;
  const pro = items.filter((it) => it.kind === "pro").length;
  return [
    nums.length > 1 ? `Modules ${nums[0]} to ${nums.at(-1)}` : nums.length ? `Module ${nums[0]}` : "",
    guided ? plural(guided, "guided project") : "",
    pro ? `${plural(pro, "project")} on a real machine` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

function Status({ p }: { p: Progress }) {
  if (complete(p))
    return (
      <span className="rm-status rm-done" title="Done">
        <Check className="icon" aria-hidden="true" />
        <span className="visually-hidden">(done)</span>
      </span>
    );
  if (p.done > 0)
    return (
      <span className="rm-status rm-part" title={`${p.done} of ${p.total} ${p.unit} done`}>
        <span className="rm-pie" style={{ ["--p" as string]: `${Math.round((p.done / p.total) * 100)}%` }} aria-hidden="true" />
        <span className="visually-hidden">
          ({p.done} of {p.total} {p.unit} done)
        </span>
      </span>
    );
  return (
    <span className="rm-status rm-todo" title="Not started">
      <CircleDashed className="icon" aria-hidden="true" />
      <span className="visually-hidden">(not started)</span>
    </span>
  );
}

function Size({ it }: { it: RoadmapItem }) {
  if (it.kind === "module") return <>{plural(it.size, "lesson")}</>;
  if (it.kind === "project")
    return (
      <>
        <Hammer className="icon" aria-hidden="true" /> Guided project, {plural(it.size, "milestone")}
      </>
    );
  return (
    <>
      <Briefcase className="icon" aria-hidden="true" /> Pro Track, about {plural(it.size, "hour")}
    </>
  );
}

export default function Roadmap() {
  useTitle("Rust roadmap: every module and project");
  const s = useStore((x) => x);
  const all = roadmap.flatMap((sec) => sec.items).map((it) => ({ it, p: progressOf(s, it) }));
  const lessons = all.filter(({ it }) => it.kind === "module").reduce((sum, { p }) => ({ done: sum.done + p.done, total: sum.total + p.total }), { done: 0, total: 0 });
  const projects = all.filter(({ it }) => it.kind !== "module");
  return (
    <div className="roadmap">
      <div className="page-head">
        <h1>Rust roadmap</h1>
        <p className="muted">Every module and project of this course, in order, with your progress. Pick any of them to start there.</p>
        <div className="rm-overall">
          <div className="bar" aria-hidden="true">
            <div style={{ width: `${(lessons.done / Math.max(lessons.total, 1)) * 100}%` }} />
          </div>
          <span className="small muted">
            {lessons.done} of {lessons.total} lessons and {projects.filter(({ p }) => complete(p)).length} of {projects.length} projects done
          </span>
        </div>
      </div>
      <ol className="rm">
        {roadmap.map((sec, i) => {
          const done = sec.items.every((it) => complete(progressOf(s, it)));
          return (
            <li key={sec.title} className={"rm-section" + (done ? " rm-section-done" : "")}>
              <div className="rm-node" aria-hidden="true">
                {done ? <Check className="icon" /> : String(i + 1).padStart(2, "0")}
              </div>
              <section className="rm-card" aria-labelledby={`rm-${i}`}>
                <h2 id={`rm-${i}`} className="h3">
                  {sec.title}
                </h2>
                <p className="muted small">{contents(sec)}</p>
                <ul className="rm-items">
                  {sec.items.map((it) => (
                    <li key={`${it.kind}-${it.id}`} className="rm-item">
                      <Link to={targetOf(s, it)} className="rm-topic">
                        <Status p={progressOf(s, it)} />
                        <span className="rm-topic-title">{it.title}</span>
                      </Link>
                      {/* Only the projects' summaries are Markdown, as on their own pages. */}
                      <p className="rm-summary small">{it.kind === "project" ? <InlineMd text={it.summary} /> : it.summary}</p>
                      <p className="rm-meta small muted">
                        <Size it={it} />
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </li>
          );
        })}
      </ol>
      <p className="muted small">
        For what this course doesn't teach, and how to keep going after it, see <Link to="/next">Where to go next</Link>.
      </p>
    </div>
  );
}
