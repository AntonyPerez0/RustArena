// Writes a real HTML page for every route into dist/ (after `vite build` and the server
// build of the app in dist-ssr/), so search engines, link previews and other crawlers see
// each page's full content without running JavaScript: its own title, description,
// canonical link and structured data, and the page itself, rendered by the app's own React
// components (src/entry-server.tsx) with the header, calls to action, links and footer.
// The app replaces the pre-rendered page when it starts (src/main.tsx).
// Also writes sitemap.xml (each page's <lastmod> from git history), robots.txt and 404.html.
//
// Env: SITE_URL (default https://antonyperez0.github.io/RustArena), BASE_PATH (default /).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { loadContent } from "./load-content.mjs";
import { pageDates } from "./page-dates.mjs";
import { renderSources } from "./render-sources.mjs";
import { HOME_TITLE, SITE as NAME, MAX_TITLE, titleLength, siteTitle, stepTitle, projectTitle, proTitle, topicTitle } from "../src/lib/page-title.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIST = path.join(ROOT, "dist");
// Host names are case-insensitive, but canonical links should match exactly what
// GitHub Pages serves (a lowercase host), even when the owner name has capitals.
const siteUrl = new URL(process.env.SITE_URL ?? "https://antonyperez0.github.io/RustArena");
const SITE = `${siteUrl.protocol}//${siteUrl.host.toLowerCase()}${siteUrl.pathname}`.replace(/\/$/, "");
const BASE = process.env.BASE_PATH ?? "/";
const content = loadContent();
const template = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
// React's production build renders the pages (the development one warns about things that only matter in a browser).
process.env.NODE_ENV ??= "production";
const SSR = path.join(ROOT, "dist-ssr", "entry-server.js");
if (!fs.existsSync(SSR)) throw new Error("dist-ssr/entry-server.js is missing: run `vite build --ssr src/entry-server.tsx --outDir dist-ssr` first (npm run build does)");
const { render: renderApp } = await import(pathToFileURL(SSR).href);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Plain-text summary of Markdown, cut at a word boundary. */
function summary(text, max = 155) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*|__|\*|_|#+ /g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

const stepPath = (m, s) => `/learn/${m.id}/${s.slug}`;
const moduleCount = content.modules.length;
const stepCount = content.modules.reduce((n, m) => n + m.steps.length, 0);

// ---------------------------------------------------------------- where each page's content comes from
// Dates come from git, never the build clock.
//
// An article's datePublished/dateModified is when the files its content comes from were
// first committed and last changed: only the words count, not the code that lays them out.
//
// A page's sitemap <lastmod> is when its HTML last changed: the later of its content's date
// and the date of the code that renders it, which is this script, index.html, the app's shell
// (src/entry-server.tsx and what it imports: header, footer, router...) and the page's own
// component and what that imports (`template`). Detail and index pages' content is the files
// they show (an index, everything it lists); pages whose words are in their component (home,
// about, playground...) follow that file.
const PAGES_DIR = "src/pages";
const dates = pageDates(ROOT, ["content", "pro-track", "src", "scripts", "index.html"]);
const codeOf = renderSources(ROOT);
const SHELL = ["scripts/prerender.mjs", "index.html", "src/entry-server.tsx"];
if (dates.shallow) console.warn("prerender: this is a shallow git clone, so pages' dates are only as old as its oldest commit (check out with fetch-depth: 0)");
/** The YAML files in a content folder, parsed. */
function yamlFiles(dir) {
  const full = path.join(ROOT, dir);
  return fs
    .readdirSync(full)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => ({ file: `${dir}/${f}`, data: YAML.parse(fs.readFileSync(path.join(full, f), "utf8")) }));
}
const lessonFile = new Map(yamlFiles("content/lessons").map(({ file, data }) => [data.id, file]));
const projectFile = new Map(yamlFiles("content/projects").map(({ file, data }) => [data.id, file]));
const topicFile = new Map(yamlFiles("content/topics").flatMap(({ file, data }) => (data.topics ?? []).map((t) => [t.slug, file])));
const proReadme = (p) => `pro-track/starter/projects/${p.dir}/README.md`;
const proFiles = (p) => ["content/pro.yaml", proReadme(p)];
const tsx = (name) => `${PAGES_DIR}/${name}.tsx`;
const LESSONS = [...lessonFile.values()];
const PROJECTS = [...projectFile.values()];
const TOPICS = [...new Set(topicFile.values())];
const PRO = ["content/pro.yaml", ...content.pro.map(proReadme)];
const DRILLS = fs.readdirSync(path.join(ROOT, "content/drills")).map((f) => `content/drills/${f}`);

const pages = [];
/**
 * `sources`: the files (relative to the repository root) this page's content comes from.
 * `template`: the component in src/pages that renders it, by name.
 */
function page(route, { title, description, sources = [], template = null, index = true, type = "website", jsonld = null }) {
  if (template && !fs.existsSync(path.join(ROOT, tsx(template)))) throw new Error(`prerender: ${route}'s template ${tsx(template)} doesn't exist`);
  pages.push({ route, title, description, sources, template, index, type, jsonld });
}

// ---------------------------------------------------------------- structured data
const pageUrl = (route) => (route === "/" ? SITE + "/" : `${SITE}${route}/`);
const ORG = { "@type": "Organization", name: NAME, url: SITE + "/" };
/** BreadcrumbList from [name, route] pairs; the last one is the page itself. */
const breadcrumbs = (...trail) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"], ...trail].map(([name, route], i) => ({ "@type": "ListItem", position: i + 1, name, item: pageUrl(route) })),
});
/** An index page (CollectionPage) listing its items, each [name, route]. */
const collection = (route, name, description, items) => ({
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name,
  description,
  url: pageUrl(route),
  inLanguage: "en",
  isPartOf: { "@type": "WebSite", name: NAME, url: SITE + "/" },
  mainEntity: {
    "@type": "ItemList",
    numberOfItems: items.length,
    itemListElement: items.map(([n, r], i) => ({ "@type": "ListItem", position: i + 1, name: n, url: pageUrl(r) })),
  },
});

// ---------------------------------------------------------------- pages
const courseLd = {
  "@context": "https://schema.org",
  "@type": "Course",
  name: "Learn Rust: from your first program to real projects",
  description: `A free interactive Rust course with ${moduleCount} modules and ${stepCount} lessons whose exercises are compiled and tested by the real Rust compiler, plus drills, projects and a professional track.`,
  url: SITE + "/",
  isAccessibleForFree: true,
  inLanguage: "en",
  educationalLevel: "Beginner to advanced",
  teaches: ["Rust programming", "Ownership and borrowing", "Traits and generics", "Error handling", "Concurrency and async with Tokio", "Testing, Cargo and professional Rust tooling", "Web services with axum"],
  provider: ORG,
  hasCourseInstance: { "@type": "CourseInstance", courseMode: "online", courseWorkload: "PT120H" },
  offers: { "@type": "Offer", price: 0, priceCurrency: "USD", category: "Free" },
};

page("/", {
  template: "Home",
  title: HOME_TITLE,
  description: `Free Rust course: ${stepCount} lessons checked by the real Rust compiler, from println! to ownership, traits, async, testing, web services, projects and a Pro Track.`,
  sources: [tsx("Home"), LESSONS, DRILLS, PROJECTS, PRO],
  jsonld: [courseLd, { "@context": "https://schema.org", "@type": "WebSite", name: NAME, url: SITE + "/" }],
});

page("/learn", {
  template: "Learn",
  title: `Rust course: all ${moduleCount} modules | ${NAME}`,
  description: `All ${moduleCount} modules and ${stepCount} interactive Rust lessons, from basics through ownership, traits, error handling, concurrency, async, testing and production Rust.`,
  sources: [LESSONS],
  jsonld: [
    collection("/learn", "Rust course: all modules", `${moduleCount} modules and ${stepCount} interactive Rust lessons.`, content.modules.map((m) => [m.title, stepPath(m, m.steps[0])])),
    breadcrumbs(["Learn", "/learn"]),
  ],
});

for (const m of content.modules) {
  m.steps.forEach((s, i) => {
    page(stepPath(m, s), {
      template: "StepPage",
      title: stepTitle(s.title, m.title),
      description: summary(s.text),
      type: "article",
      sources: [lessonFile.get(m.id)],
      jsonld: [
        {
          "@context": "https://schema.org",
          "@type": "LearningResource",
          name: s.title,
          description: summary(s.text),
          learningResourceType: "Exercise",
          interactivityType: "active",
          isAccessibleForFree: true,
          inLanguage: "en",
          programmingLanguage: "Rust",
          isPartOf: { "@type": "Course", name: courseLd.name, url: SITE + "/" },
          url: pageUrl(stepPath(m, s)),
        },
        // A module has no page of its own; its crumb is its first step.
        breadcrumbs(["Learn", "/learn"], ...(i > 0 ? [[m.title, stepPath(m, m.steps[0])]] : []), [s.title, stepPath(m, s)]),
      ],
    });
  });
}

page("/deathmatch", {
  template: "Deathmatch",
  title: `Deathmatch: endless Rust drills | ${NAME}`,
  description: `${content.drills.length} quick drills: predict the output, fill the token, spot the bug, will it compile. One life, ranked from Silver I to The Global Elite.`,
  sources: [tsx("Deathmatch"), DRILLS],
});

page("/projects", {
  template: "Projects",
  title: `Rust projects for beginners to advanced | ${NAME}`,
  description: `${content.projects.length} Rust projects built milestone by milestone, each checked by the real Rust compiler.`,
  sources: [PROJECTS],
  jsonld: [
    collection("/projects", "Rust projects", `${content.projects.length} Rust projects built milestone by milestone.`, content.projects.map((p) => [p.title, `/projects/${p.id}`])),
    breadcrumbs(["Projects", "/projects"]),
  ],
});
for (const p of content.projects) {
  page(`/projects/${p.id}`, {
    template: "ProjectPage",
    title: projectTitle(p.title),
    description: summary(p.summary),
    sources: [projectFile.get(p.id)],
    jsonld: breadcrumbs(["Projects", "/projects"], [p.title, `/projects/${p.id}`]),
  });
}

page("/pro", {
  template: "Pro",
  title: `Pro Track: professional Rust projects | ${NAME}`,
  description: `${content.pro.length} projects on a real machine with Cargo, Git, clippy, tests, clap, Tokio, axum, SQLx, tracing and criterion, graded by GitHub Actions.`,
  sources: [PRO],
  jsonld: [
    collection("/pro", "Pro Track: professional Rust projects", `${content.pro.length} Rust projects on a real machine, graded by GitHub Actions.`, content.pro.map((p) => [p.title, `/pro/${p.id}`])),
    breadcrumbs(["Pro Track", "/pro"]),
  ],
});
for (const p of content.pro) {
  page(`/pro/${p.id}`, {
    template: "ProPage",
    title: proTitle(p.title),
    description: summary(p.summary),
    type: "article",
    sources: proFiles(p),
    jsonld: breadcrumbs(["Pro Track", "/pro"], [p.title, `/pro/${p.id}`]),
  });
}

// ---------------------------------------------------------------- topics, visualizations, quizzes
const topics = content.topics ?? [];
page("/topics", {
  template: "Topics",
  title: `Rust topics explained (${topics.length} guides) | ${NAME}`,
  description: "Short, tested explanations of Rust: ownership, borrowing, lifetimes, traits, generics, Option and Result, iterators, smart pointers, async and more.",
  sources: [TOPICS],
  jsonld: [
    collection("/topics", "Rust topics explained", `${topics.length} short, tested explanations of Rust.`, topics.map((t) => [t.title, `/topics/${t.slug}`])),
    breadcrumbs(["Topics", "/topics"]),
  ],
});
for (const t of topics) {
  const file = topicFile.get(t.slug);
  page(`/topics/${t.slug}`, {
    template: "Topics",
    title: topicTitle(t),
    description: t.description,
    type: "article",
    sources: [file],
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "TechArticle",
        headline: t.title,
        description: t.description,
        proficiencyLevel: "Beginner",
        programmingLanguage: "Rust",
        inLanguage: "en",
        isAccessibleForFree: true,
        url: pageUrl(`/topics/${t.slug}`),
        // Written and maintained by the RustArena project; the dates are the topic file's
        // first commit and its latest change.
        author: ORG,
        publisher: ORG,
        datePublished: dates.created(file),
        dateModified: dates.modified(file),
        isPartOf: { "@type": "Course", name: courseLd.name, url: SITE + "/" },
      },
      breadcrumbs(["Topics", "/topics"], [t.title, `/topics/${t.slug}`]),
    ],
  });
}

page("/daily", {
  template: "Daily",
  title: `Daily Rust challenge | ${NAME}`,
  description: "One quick Rust problem a day, the same for everyone. Keep your streak going.",
  sources: [tsx("Daily")],
});
page("/placement", {
  template: "Placement",
  title: `Rust placement quiz: where should you start? | ${NAME}`,
  description: `${(content.placement ?? []).length} quick questions from variables to traits and async that show which Rust lessons you can skip.`,
  sources: [tsx("Placement"), "content/placement.yaml"],
});
page("/playground", {
  template: "Playground",
  title: `Rust Playground: write and run Rust online | ${NAME}`,
  description: "Write, compile and run Rust programs online with the real Rust compiler. Input, command-line arguments, popular crates like serde and tokio, and share links.",
  sources: [tsx("Playground")],
});
page("/roadmap", {
  template: "Roadmap",
  title: `Rust roadmap: every module and project | ${NAME}`,
  description: `The whole RustArena course in order: ${moduleCount} modules, ${content.projects.length} guided projects and the ${content.pro.length} projects of the Pro Track, with your progress.`,
  sources: ["scripts/roadmap.mjs", LESSONS, PROJECTS, "content/pro.yaml"],
  jsonld: breadcrumbs(["Roadmap", "/roadmap"]),
});
page("/about", {
  template: "About",
  title: `About RustArena | ${NAME}`,
  description: "What RustArena is, how code runs, your data, and credits, such as the Rust Playground and Ferris the crab (public domain).",
  sources: [tsx("About")],
});
page("/terms", {
  template: "Terms",
  title: `Terms and privacy | ${NAME}`,
  description: "The rules for using RustArena, who is responsible for the code people run and share, and what happens to your data.",
  sources: [tsx("Terms")],
});
page("/settings", { title: `Settings | ${NAME}`, description: "Theme, text size and where your code runs.", index: false });
page("/next", {
  template: "Next",
  title: siteTitle(content.next.page_title ?? content.next.title),
  description: content.next.description,
  type: "article",
  sources: ["content/next.yaml"],
});
page("/certificate", { title: `Certificates | ${NAME}`, description: "Certificates for finishing the RustArena course and the Pro Track.", index: false });

page("/profile", { title: `Your progress | ${NAME}`, description: "Your saved progress, ranks and settings.", index: false });

// ---------------------------------------------------------------- render
// The empty <template data-prerendered> marks pre-rendered markup: when the app starts it
// replaces everything in #root, marker included, so tests can tell the two apart.
const ROOT_DIV = '<div id="root"></div>';
if (!template.includes(ROOT_DIV)) throw new Error(`dist/index.html has no ${ROOT_DIV} to fill in`);
/**
 * Cloudflare, which delivers the site, replaces email addresses in a page's HTML with a link to a
 * script of its own ("Email Address Obfuscation"), so they don't work without JavaScript. It leaves
 * alone what is between these comments; each goes around a whole mailto: link.
 */
const emailOff = (html) => html.replace(/<a [^>]*href="mailto:[^>]*>[\s\S]*?<\/a>/g, "<!--email_off-->$&<!--/email_off-->");
async function render(p) {
  const url = pageUrl(p.route);
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    p.index ? `<link rel="canonical" href="${url}" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:site_name" content="${NAME}" />`,
    `<meta property="og:type" content="${p.type}" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/og-image.png" />`,
    `<meta property="og:image:alt" content="RustArena: learn Rust by writing real code" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...(p.jsonld ? [].concat(p.jsonld).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`) : []),
  ].join("\n    ");
  const app = emailOff(await renderApp(p.route));
  return template
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/<meta name="description"[^>]*>/, "")
    .replace("</head>", `  ${head}\n  </head>`)
    .replace(ROOT_DIV, () => `<div id="root"><template data-prerendered></template>${app}</div>`);
}

// Search results cut titles at about 60 characters and descriptions at about 160.
const MAX_DESCRIPTION = 160;
const tooLong = [
  ...pages.filter((p) => titleLength(p.title) > MAX_TITLE).map((p) => `${p.route}: title is ${titleLength(p.title)} characters (max ${MAX_TITLE}): ${p.title}`),
  ...pages.filter((p) => titleLength(p.description) > MAX_DESCRIPTION).map((p) => `${p.route}: description is ${titleLength(p.description)} characters (max ${MAX_DESCRIPTION}): ${p.description}`),
];
if (tooLong.length) throw new Error(`prerender: shorten these (a topic can set page_title):\n${tooLong.join("\n")}`);

const lastmod = new Map();
let written = 0;
for (const p of pages) {
  const dir = p.route === "/" ? DIST : path.join(DIST, p.route);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), await render(p));
  if (p.index) {
    const files = p.sources.flat();
    if (!files.length || files.some((f) => !f)) throw new Error(`prerender: ${p.route} has no content files for its <lastmod>`);
    if (!p.template) throw new Error(`prerender: ${p.route} has no template for its <lastmod>`);
    lastmod.set(p.route, dates.modified(files, codeOf(...SHELL, tsx(p.template))).slice(0, 10));
  }
  written++;
}

// GitHub Pages serves 404.html for unknown paths; the app then shows its "not found" page.
fs.writeFileSync(
  path.join(DIST, "404.html"),
  await render({ route: "/404", title: `Page not found | ${NAME}`, description: "This page doesn't exist.", index: false, type: "website" }),
);

const indexed = pages.filter((p) => p.index);
fs.writeFileSync(
  path.join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    indexed.map((p) => `  <url><loc>${pageUrl(p.route)}</loc><lastmod>${lastmod.get(p.route)}</lastmod></url>`).join("\n") +
    `\n</urlset>\n`,
);
// Search engines only read robots.txt at the domain root, so this one only counts when
// the site has its own domain; on a github.io project page, submit the sitemap in
// Google Search Console instead.
fs.writeFileSync(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

// The service worker saves the app's built files when it installs (public/sw.js), so the
// site works offline after one visit. Its version follows the files and the home page.
const built = fs.readdirSync(path.join(DIST, "assets")).sort().map((f) => "assets/" + f);
const buildInfo = {
  version: crypto.createHash("sha256").update(built.join("\n")).update(fs.readFileSync(path.join(DIST, "index.html"))).digest("hex").slice(0, 12),
  files: built,
};
const swFile = path.join(DIST, "sw.js");
const placeholder = 'const BUILD = { version: "dev", files: [] };';
const sw = fs.readFileSync(swFile, "utf8");
if (!sw.includes(placeholder)) throw new Error("dist/sw.js has no BUILD placeholder to fill in");
fs.writeFileSync(swFile, sw.replace(placeholder, `const BUILD = ${JSON.stringify(buildInfo)};`));
console.log(`prerender: ${written} pages, ${indexed.length} in sitemap.xml, 404.html, robots.txt, ${built.length} files for offline use`);
