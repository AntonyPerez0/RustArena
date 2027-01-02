// End-to-end test in headless Chromium.
// Serves dist/ under a sub-path (like GitHub Pages) and drives the real UI: lessons pass and
// fail, compiler errors and panics are explained, Deathmatch runs, projects check, the
// playground runs, plus accessibility (axe) and SEO checks.
//
// The site sends code to the Rust Playground. Here every request to play.rust-lang.org is
// answered by the local runner (scripts/local-runner.mjs, the same API on this machine's
// rustc), so the tests use the production code path without needing the network.
//
// Usage: npm run build && node scripts/e2e.mjs [--shots dir]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { loadContent } from "./load-content.mjs";
import { buildRoadmap } from "./roadmap.mjs";
import { parseTemplate } from "../src/grader/assemble.js";
import { withSlash } from "../src/lib/trailing-slash.js";
import { AGREEMENT_KEY, TERMS_VERSION } from "../src/lib/agreement.ts";
import { MAX_TITLE, stepTitle, titleLength } from "../src/lib/page-title.js";
import { renderSources } from "./render-sources.mjs";

const DIST = path.resolve("dist");
const PORT = Number(process.env.E2E_PORT ?? 4789);
const RUNNER_PORT = Number(process.env.E2E_RUNNER_PORT ?? 8799);
const RUNNER = `http://127.0.0.1:${RUNNER_PORT}`;
const KEY = "rustarena-v1";
const BASE_PATH = process.env.BASE_PATH ?? "/";
const BASE = `http://localhost:${PORT}${BASE_PATH}`;
const shotsIdx = process.argv.indexOf("--shots");
const SHOTS = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// ---------------------------------------------------------------- servers
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".gz": "application/gzip", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!p.startsWith(BASE_PATH)) {
    res.writeHead(404).end();
    return;
  }
  p = p.slice(BASE_PATH.length - 1);
  // Like GitHub Pages: a directory serves its index.html, and unknown paths get 404.html.
  let f = path.join(DIST, p);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  let status = 200;
  if (!f.startsWith(DIST) || !fs.existsSync(f)) {
    f = path.join(DIST, "404.html");
    status = 404;
  }
  res.writeHead(status, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
// Only on this computer (the name BASE uses), not on the network.
await new Promise((r) => server.listen(PORT, "localhost", r));

const runner = spawn(process.execPath, [path.resolve("scripts/local-runner.mjs")], { env: { ...process.env, PORT: String(RUNNER_PORT), PARALLEL: "3", ALLOW_ORIGIN: new URL(BASE).origin }, stdio: ["ignore", "pipe", "inherit"] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("local runner did not start")), 600000);
  runner.stdout.on("data", (d) => {
    if (String(d).includes("local runner on")) {
      clearTimeout(t);
      resolve();
    }
  });
  runner.on("exit", (c) => reject(new Error("local runner exited with " + c)));
});
let runnerCalls = 0;

/** Answer requests to the Rust Playground from the local runner, as the real one would (with CORS). */
async function routePlayground(ctx) {
  await ctx.route(/^https:\/\/play\.rust-lang\.org\/(execute|evaluate\.json)$/, async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "Content-Type", "access-control-allow-methods": "GET, POST" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    runnerCalls++;
    const res = await fetch(RUNNER + new URL(req.url()).pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: req.postData() });
    await route.fulfill({ status: res.status, headers: { ...cors, "content-type": "application/json" }, body: await res.text() });
  });
}

// ---------------------------------------------------------------- browser
const exe = process.env.CHROMIUM_PATH || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
const browser = await chromium.launch(exe ? { executablePath: exe } : { channel: "chromium" });
// Deathmatch, the daily pick and choice order use Math.random. Seed it in every page so a run is
// repeatable: the same seed gives the same drills in the same order. E2E_SEED picks another sequence.
const SEED = Number(process.env.E2E_SEED ?? 1);
const newContext = browser.newContext.bind(browser);
/** What the pages' Content-Security-Policy blocked, in every page of the run: nothing the site does should appear here. */
const cspReports = [];
/** `agreed: false` is a visitor who hasn't accepted the terms yet, so the first run of code asks. Everyone else has. */
browser.newContext = async ({ agreed = true, ...opts } = {}) => {
  const ctx = await newContext(opts);
  if (agreed) await saveAgreement(ctx, { version: TERMS_VERSION, date: "2026-12-27T00:00:00.000Z" });
  ctx.on("console", (m) => /Content Security Policy/i.test(m.text()) && cspReports.push(`${m.page()?.url()}: ${m.text()}`));
  await ctx.addInitScript((seed) => {
    let a = seed >>> 0;
    Math.random = () => {
      // mulberry32
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, SEED);
  await routePlayground(ctx);
  // Every page's HTML is the pre-rendered page (scripts/prerender.mjs), which looks like the app
  // but does nothing until the app replaces it. After loading a page, wait for that, so tests
  // never type into or click the pre-rendered copy.
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async () => {
    const pg = await newPage();
    for (const method of ["goto", "reload"]) {
      const orig = pg[method].bind(pg);
      pg[method] = async (...args) => {
        const res = await orig(...args);
        await appStarted(pg);
        return res;
      };
    }
    return pg;
  };
  return ctx;
};
/** Waits until the app has replaced the pre-rendered page (its <template data-prerendered> marker is gone). */
async function appStarted(pg) {
  await pg.waitForFunction(() => !document.querySelector("#root > template[data-prerendered]"), null, { timeout: 20000 }).catch(() => {});
}
/** Seed an answer to the question about the terms, unless the context has one. */
async function saveAgreement(ctx, answer) {
  await ctx.addInitScript(
    ([k, a]) => {
      try {
        if (!localStorage.getItem(k)) localStorage.setItem(k, a);
      } catch {
        /* about:blank has no storage */
      }
    },
    [AGREEMENT_KEY, typeof answer === "string" ? answer : JSON.stringify(answer)],
  );
}
/** Seed saved progress once, the first time a page in this context loads. */
async function seed(ctx, state) {
  await ctx.addInitScript(
    ([k, st]) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ version: 1, steps: {}, projects: {}, drills: {}, ...st }));
    },
    [KEY, state],
  );
}

// Service workers are tested on their own below; elsewhere they'd only add caching to reason about.
const mainCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, serviceWorkers: "block" });
const page = await mainCtx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
let failures = 0;
const ok = (name) => console.log("  ✓", name);
const bad = (name, e) => {
  failures++;
  console.log("  ✗", name, "\n   ", String(e?.message ?? e).split("\n").slice(0, 8).join("\n    "));
};
async function test(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (e) {
    bad(name, e);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "fail-" + name.replace(/\W+/g, "_") + ".png"), fullPage: true }).catch(() => {});
  }
}
const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true });
const go = async (route) => {
  await page.goto("about:blank");
  await page.goto(BASE + route.replace(/^\//, ""));
  await page.waitForLoadState("domcontentloaded");
};
const setEditor = async (code, pg = page) => {
  await pg.locator(".cm-content").first().waitFor();
  await pg.evaluate((c) => {
    const view = window.__cmView;
    if (!view) throw new Error("no editor view");
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: c } });
  }, code);
};
const check = async (label = /^Check/, pg = page) => {
  await pg.getByRole("button", { name: label }).first().click();
  await pg.waitForSelector(".results", { timeout: 240000 });
  await pg.waitForFunction(() => !document.querySelector(".actions .btn-primary")?.hasAttribute("disabled"), null, { timeout: 240000 });
};
const passed = (pg = page) => pg.locator(".banner", { hasText: "All tests passed" }).first().waitFor({ timeout: 10000 });

// ---------------------------------------------------------------- content to test with
const content = loadContent();
const stepPath = (m, s) => `/learn/${m.id}/${s.slug}`;
/** The address of a module's nth step (1-based). */
const L = (moduleId, n) => {
  const m = content.modules.find((x) => x.id === moduleId);
  if (!m?.steps[n - 1]) throw new Error(`no step ${n} in ${moduleId}`);
  return stepPath(m, m.steps[n - 1]);
};
/** The first lesson step matching a test, with its module. */
function findStep(pred) {
  for (const m of content.modules) for (const s of m.steps) if (pred(s, m)) return { m, s, path: stepPath(m, s) };
  return null;
}
const hello = content.modules[0];
const fillStep = findStep((s) => s.kind === "fill" && s.mode === "stdout");
const codeStep = findStep((s) => s.kind === "code" && s.mode === "stdout" && s.tests.every((t) => !t.stdin && !t.args && !t.files));
const harnessStep = findStep((s) => s.mode === "harness" && (s.checks ?? 0) >= 2);
const stdinStep = findStep((s) => s.mode === "stdout" && s.kind === "code" && s.tests.some((t) => t.hidden) && s.tests.some((t) => t.stdin));
const argsStep = findStep((s) => s.mode === "stdout" && s.kind === "code" && s.tests.some((t) => t.args?.length || t.exit != null));
const filesStep = findStep((s) => s.mode === "stdout" && s.kind === "code" && s.tests.some((t) => t.files));
const testStep = findStep((s) => s.mode === "test");
const compileFail = findStep((s, m) => m.id === hello.id && s.kind === "code" && /printn!/.test(s.seed));

console.log(`e2e against ${BASE} (random seed ${SEED}); code runs on the local runner at ${RUNNER}`);

await test("home renders with the course in numbers", async () => {
  await go("/");
  await page.getByText("writing real code").waitFor();
  await page.locator(".fact-n").first().waitFor();
  await page.locator(".hero-ferris").waitFor();
  await shot("home");
});

await test("fill step passes with the right answer", async () => {
  await go(fillStep.path);
  const answers = parseTemplate(fillStep.s.seed).blanks.map((b) => b.answer);
  const blanks = page.locator("input.blank");
  for (let i = 0; i < answers.length; i++) await blanks.nth(i).fill(answers[i]);
  await check();
  await passed();
  await shot("step-pass");
});

await test("fill step fails with a wrong answer and shows expected vs got", async () => {
  await go(L(hello.id, 2));
  await page.locator("input.blank").first().fill("I am learning rust");
  await check();
  await page.locator(".t-fail").first().waitFor();
  await page.getByText("you printed / returned").first().waitFor();
  await shot("step-fail");
});

await test("a step's extra challenges: tracker, task card, and the step completes after the last one", async () => {
  await go(L(hello.id, 1));
  await page.getByRole("button", { name: /Challenge 2/ }).click();
  await page.locator(".task-card").waitFor();
  const step = hello.steps[0];
  for (let k = 0; k < step.more.length; k++) {
    await page.getByRole("button", { name: new RegExp(`Challenge ${k + 2}`) }).click();
    const c = step.more[k];
    if (c.kind === "fill") {
      const answers = parseTemplate(c.seed).blanks.map((b) => b.answer);
      for (let i = 0; i < answers.length; i++) await page.locator("input.blank").nth(i).fill(answers[i]);
    } else await setEditor(c.solution);
    await check();
    await passed();
  }
  await page.getByText(/Step complete|All challenges complete|Module complete/).first().waitFor();
});

await test("compile error shows rustc's message, a plain-English note and the error index link", async () => {
  await go(compileFail.path);
  await check();
  await page.locator(".banner", { hasText: "It didn't compile" }).waitFor();
  await page.locator(".diag-friendly").first().waitFor();
  await page.locator(".cm-lint-marker-error, .cm-lintRange-error").first().waitFor();
  await shot("compile-error");
});

await test("borrow-checker error links to the official explanation", async () => {
  await go(codeStep.path);
  await setEditor('fn main() {\n    let s = String::from("hi");\n    let t = s;\n    println!("{} {}", s, t);\n}\n');
  await check();
  await page.getByText("error E0382").first().waitFor();
  const href = await page.getByRole("link", { name: /Explain E0382/ }).getAttribute("href");
  if (href !== "https://doc.rust-lang.org/error_codes/E0382.html") throw new Error("explain link is " + href);
  await page.getByText(/moved/).first().waitFor();
});

await test("code step passes after writing the solution in the editor", async () => {
  await go(codeStep.path);
  await setEditor(codeStep.s.solution);
  await check();
  await passed();
});

await test("function step (hidden #[test]s): wrong code shows expected vs got, the solution passes", async () => {
  await go(harnessStep.path);
  await page.locator(".task-checks li").first().waitFor();
  await setEditor(harnessStep.s.seed);
  await check();
  await page.locator(".t-fail").first().waitFor();
  await setEditor(harnessStep.s.solution);
  await check();
  await passed();
});

await test("a program that reads stdin passes its visible and hidden tests", async () => {
  await go(stdinStep.path);
  await setEditor(stdinStep.s.solution);
  await check();
  await passed();
  const n = await page.locator(".tests li").count();
  if (n !== stdinStep.s.tests.length) throw new Error(`${n} test results for ${stdinStep.s.tests.length} tests`);
});

if (argsStep)
  await test(`command-line arguments and exit codes are graded (${argsStep.s.id})`, async () => {
    await go(argsStep.path);
    await setEditor(argsStep.s.solution);
    await check();
    await passed();
  });

if (filesStep)
  await test(`a step that reads files from the working folder passes (${filesStep.s.id})`, async () => {
    await go(filesStep.path);
    await setEditor(filesStep.s.solution);
    await check();
    await passed();
  });

if (testStep)
  await test(`writing your own tests: run with cargo test and graded against planted bugs (${testStep.s.id})`, async () => {
    await go(testStep.path);
    await setEditor(testStep.s.seed);
    await check();
    await page.locator(".t-fail, .rules li").first().waitFor();
    await setEditor(testStep.s.solution);
    await check();
    await passed();
  });

await test("an endless loop is stopped with a time-limit message", async () => {
  await go(codeStep.path);
  await setEditor("fn main() {\n    let mut n: u64 = 0;\n    loop {\n        n = n.wrapping_add(1);\n    }\n}\n");
  await check();
  await page.getByText(/Time limit exceeded/).first().waitFor();
});

await test("a panic is explained, pointing at the learner's line", async () => {
  await go(codeStep.path);
  await setEditor("fn main() {\n    let v = vec![1, 2, 3];\n    let i = v.len() + 2;\n    println!(\"{}\", v[i]);\n}\n");
  await check();
  await page.getByText(/index out of bounds/).first().waitFor();
  await page.getByText(/at line 4/).first().waitFor();
});

await test("when the runner can't be reached, the learner is told what to do", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.unroute(/^https:\/\/play\.rust-lang\.org\/(execute|evaluate\.json)$/);
  await ctx.route(/play\.rust-lang\.org/, (r) => r.abort("connectionrefused"));
  const pg = await ctx.newPage();
  await pg.goto(BASE + codeStep.path.slice(1));
  await setEditor(codeStep.s.solution, pg);
  await check(/^Check/, pg);
  await pg.locator(".runner-problem").waitFor();
  await pg.getByRole("link", { name: "use another runner" }).waitFor();
  await pg.locator(".pill-error").first().waitFor();
  await ctx.close();
});

await test("settings: switch to a runner on this computer and test the connection", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "settings");
  await pg.getByRole("textbox", { name: "Server address" }).fill(RUNNER);
  await pg.getByRole("button", { name: "Use this server" }).click();
  await pg.getByRole("button", { name: "Test the connection" }).click();
  await pg.getByText(/It works: compiled and ran/).waitFor({ timeout: 120000 });
  // Pages may only send code over https, or to this computer (their Content-Security-Policy).
  for (const [address, allowed] of [["https://playground.example.com", true], ["http://localhost:8787", true], ["http://192.168.1.5:8787", false], ["http://localhost.example.com", false]]) {
    await pg.getByRole("textbox", { name: "Server address" }).fill(address);
    if ((await pg.getByRole("button", { name: "Use this server" }).isEnabled()) !== allowed) throw new Error(`${address} should ${allowed ? "" : "not "}be accepted`);
  }
  await pg.getByText("It has no sandbox:").waitFor();
  await pg.getByLabel(/The Rust Playground/).check();
  await ctx.close();
});

// ---------------------------------------------------------------- Deathmatch
await test("deathmatch: play reps until death, respawn", async () => {
  await go("/deathmatch");
  const unlock = page.getByLabel("Unlock every topic");
  if (!(await unlock.isChecked())) await unlock.check();
  await page.getByRole("button", { name: /^Deathmatch/ }).click();
  let answered = 0;
  for (let k = 0; k < 12; k++) {
    await page.locator(".rep, .death").first().waitFor({ timeout: 10000 });
    if (await page.locator(".death").count()) break;
    // Answer every rep wrong on purpose, whatever its type, so the one life runs out.
    const id = await page.locator(".rep").first().getAttribute("data-drill");
    const d = content.drills.find((x) => x.id === id);
    if (!d) throw new Error("unknown drill id " + id);
    if (d.type === "compiles") await page.keyboard.press(d.answer === "yes" ? "n" : "y");
    else if (d.type === "predict") {
      await page.locator(".answer-input").fill("definitely wrong answer");
      await page.keyboard.press("Enter");
    } else if (d.type === "fill") {
      await page.locator("input.blank").fill("zzz");
      await page.keyboard.press("Enter");
    } else if (d.type === "bug") await page.locator("button.bugline").nth(+d.answer === 1 ? 1 : 0).click();
    else if (d.type === "choice") await page.locator(`.rep .choice[data-choice="${+d.answer === 1 ? 1 : 0}"]`).click();
    else if (d.type === "boss") await page.getByRole("button", { name: "Give up" }).click();
    else throw new Error("no wrong answer for drill type " + d.type);
    answered++;
    await page.waitForTimeout(150);
  }
  await page.locator(".death").waitFor({ timeout: 10000 });
  await page.getByText("ELIMINATED", { exact: true }).waitFor();
  await shot("deathmatch-dead");
  await page.keyboard.press("Enter");
  await page.locator(".rep").waitFor();
  console.log(`    answered ${answered} rep(s) before dying`);
});

/** Answer whatever rep is showing correctly. */
async function answerRep(pg, drillList = content.drills) {
  const rep = pg.locator(".rep").first();
  await rep.waitFor({ timeout: 15000 });
  const id = await rep.getAttribute("data-drill");
  const d = drillList.find((x) => x.id === id) ?? content.drills.find((x) => x.id === id);
  if (!d) throw new Error("unknown drill id " + id);
  if (d.type === "predict") {
    await pg.locator(".answer-input").fill(d.answer.replace(/\n/g, " "));
    await pg.keyboard.press("Enter");
  } else if (d.type === "fill") {
    await pg.locator(".rep input.blank").fill(d.answer);
    await pg.keyboard.press("Enter");
  } else if (d.type === "compiles") {
    await pg.getByRole("button", { name: d.answer === "yes" ? /^Compiles/ : /^Compile error/ }).click();
  } else if (d.type === "bug") {
    await pg.locator(".bugline").nth(+d.answer - 1).click();
  } else if (d.type === "choice") {
    await pg.locator(`.choice[data-choice="${+d.answer - 1}"]`).click();
  } else if (d.type === "boss") {
    await setEditor(d.exercise.solution, pg);
    await pg.getByRole("button", { name: /^Fire/ }).click();
    await pg.waitForFunction((prev) => document.querySelector(".rep")?.getAttribute("data-drill") !== prev, id, { timeout: 240000 });
  } else throw new Error("can't answer " + d.type);
  return d;
}

await test("deathmatch: every drill type answered correctly builds a streak (incl. boss reps)", async () => {
  await go("/deathmatch");
  const unlock = page.getByLabel("Unlock every topic");
  if (!(await unlock.isChecked())) await unlock.check();
  await page.getByRole("button", { name: /^Casual/ }).click();
  const seen = new Set();
  let kills = 0;
  for (let k = 0; k < 18; k++) {
    seen.add((await answerRep(page)).type);
    kills++;
    if (await page.locator(".death").count()) throw new Error("died on a correct answer");
    await page.waitForTimeout(80);
  }
  const n = await page.locator(".hud-n").innerText();
  if (+n !== kills) throw new Error(`streak shows ${n}, expected ${kills}`);
  if (!seen.has("boss")) throw new Error("no boss rep appeared");
  console.log(`    streak ${n}, types seen: ${[...seen].join(", ")}`);
  await shot("deathmatch-streak");
});

await test("interview prep: open to everyone, all question types answer correctly", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "deathmatch");
  await pg.getByRole("button", { name: "Try interview prep" }).click();
  const seen = new Set();
  for (let k = 0; k < 14; k++) {
    await pg.locator(".rep-topic", { hasText: "Interview prep" }).waitFor();
    seen.add((await answerRep(pg)).type);
    if (await pg.locator(".death").count()) throw new Error("a correct answer was marked wrong");
    await pg.waitForTimeout(80);
  }
  if (!seen.has("choice")) throw new Error("no pick-one questions appeared: " + [...seen]);
  const streak = await pg.locator(".hud-n").innerText();
  if (+streak !== 14) throw new Error("streak is " + streak);
  await ctx.close();
});

// ---------------------------------------------------------------- projects, pro track, playground
if (content.projects.length)
await test("project milestone passes, and the next one starts from your code", async () => {
  const p = content.projects[0];
  await go(`/projects/${p.id}`);
  await setEditor(p.milestones[0].solution);
  await check(/^Check milestone/);
  await passed();
  await page.getByRole("button", { name: /Next milestone/ }).click();
  await page.getByText(/Milestone 2:/).waitFor();
  await shot("project");
});

await test("pro track pages render, and the starter pack downloads", async () => {
  await go("/pro");
  await page.getByText("Set up once").waitFor();
  const cmd = await page.locator(".copybox pre").innerText();
  if (!/curl -fsSL .*pro\/rustarena-pro\.tar\.gz \| tar -xz/.test(cmd)) throw new Error("unexpected import command: " + cmd);
  const res = await page.request.get(BASE + "pro/rustarena-pro.tar.gz");
  if (res.status() !== 200 || (await res.body()).length < 10000) throw new Error("starter pack missing: HTTP " + res.status());
  await page.locator(".project-card").first().click();
  await page.getByRole("heading", { name: content.pro[0].title, level: 1 }).waitFor();
  await page.locator(".pro-done input").check();
  await page.waitForTimeout(500); // progress is saved to localStorage after a short debounce
  await go("/pro");
  await page.getByText(`1/${content.pro.length} projects passing`).waitFor();
  await shot("pro");
});

await test("playground: runs with input and arguments, explains errors and panics, and share links carry the code", async () => {
  await go("/playground");
  await page.getByRole("heading", { name: "Playground", level: 1 }).waitFor();
  await setEditor('use std::io::Read;\n\nfn main() {\n    let mut s = String::new();\n    std::io::stdin().read_to_string(&mut s).unwrap();\n    let sum: i64 = s.split_whitespace().map(|x| x.parse::<i64>().unwrap()).sum();\n    let args: Vec<String> = std::env::args().skip(1).collect();\n    println!("sum {sum} args {args:?}");\n}\n');
  await page.getByLabel(/^Input/).fill("20 22");
  await page.getByLabel("Command-line arguments").fill('--fast "two words"');
  await page.getByRole("button", { name: /^Run/ }).click();
  await page.locator(".playground .console", { hasText: 'sum 42 args ["--fast", "two words"]' }).waitFor({ timeout: 60000 });
  await setEditor("fn main() {\n    println!(\"{}\", x);\n}\n");
  await page.getByRole("button", { name: /^Run/ }).click();
  await page.locator(".playground .banner", { hasText: "It didn't compile" }).waitFor({ timeout: 60000 });
  await setEditor('fn main() {\n    let v: Vec<u8> = Vec::new();\n    println!("{}", v[0]);\n}\n');
  await page.getByRole("button", { name: /^Run/ }).click();
  await page.getByText(/index out of bounds/).first().waitFor({ timeout: 60000 });
  // Share, then open the link in a fresh browser: the program and input come along.
  await setEditor('fn main() {\n    let mut w = String::new();\n    std::io::stdin().read_line(&mut w).unwrap();\n    println!("shared {}", w.trim());\n}\n');
  await page.getByLabel(/^Input/).fill("hello");
  await page.getByRole("button", { name: "Share" }).click();
  const link = await page.getByLabel("Share link").inputValue();
  if (!/\/playground\/#code=/.test(link)) throw new Error("unexpected share link " + link);
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(link.replace(/^https?:\/\/[^/]+\//, `http://localhost:${PORT}/`));
  await pg.waitForFunction(() => document.querySelector("#pg-stdin")?.value === "hello", null, { timeout: 10000 });
  await pg.getByRole("button", { name: /^Run/ }).click();
  await pg.locator(".playground .console", { hasText: "shared hello" }).waitFor({ timeout: 120000 });
  await ctx.close();
});

/** The address of a Playground link holding this text, packed like src/lib/pack.ts does. */
const packed = (text) => deflateRawSync(text).toString("base64url");
const shareLink = (program) => `${BASE}playground/#code=${packed(JSON.stringify({ stdin: "", args: "", ...program }))}`;

await test("playground: a shared program shows a notice until its code changes", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  let pg = await ctx.newPage();
  const notice = () => pg.locator(".shared-notice");
  await pg.goto(BASE + "playground/");
  await pg.locator(".cm-content").waitFor();
  if (await notice().count()) throw new Error("the notice shows without a shared program");
  await setEditor('fn main() {\n    println!("my own program");\n}\n', pg);
  await pg.close();
  pg = await ctx.newPage();
  await pg.goto(shareLink({ code: 'fn main() {\n    println!("from a link");\n}\n', stdin: "a" }));
  await notice().getByText("You opened a shared program. RustArena didn't write or check it, so read it before you run it, and don't type passwords or personal details into it.").waitFor();
  const href = await notice().getByRole("link", { name: "Terms and privacy" }).getAttribute("href");
  if (href !== `${BASE_PATH}terms/`) throw new Error("the notice links to " + href);
  await notice().getByRole("link", { name: "Report this program" }).waitFor();
  for (const theme of ["dark", "light"]) {
    await pg.emulateMedia({ colorScheme: theme });
    await pg.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
    await pg.waitForTimeout(300); // colors fade
    await axe(`shared program notice, ${theme} theme`, pg);
  }
  // Editing the input, running it and reloading the link all keep it.
  await pg.getByLabel(/^Input/).fill("other input");
  await pg.getByRole("button", { name: /^Run/ }).click();
  await pg.locator(".playground .console", { hasText: "from a link" }).waitFor({ timeout: 120000 });
  if (!(await notice().isVisible())) throw new Error("the notice went away before the code changed");
  await pg.reload();
  await notice().waitFor();
  // The learner's own program is still there without the link.
  const own = await ctx.newPage();
  await own.goto(BASE + "playground/");
  await own.locator(".cm-content", { hasText: "my own program" }).waitFor();
  if (await own.locator(".shared-notice").count()) throw new Error("the shared program replaced the learner's own");
  await own.close();
  // Changing the code makes it the learner's: it's saved, and a reload doesn't bring the link's back.
  await setEditor('fn main() {\n    println!("mine now");\n}\n', pg);
  await notice().waitFor({ state: "detached" });
  await pg.reload();
  await pg.locator(".cm-content", { hasText: "mine now" }).waitFor();
  if (await notice().count()) throw new Error("the shared program came back after a reload");
  await ctx.close();
});

await test("playground: a shared program can be reported by email, with its link when that fits", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const report = async (link) => {
    const pg = await ctx.newPage();
    await pg.goto(link);
    const a = pg.locator(".shared-notice").getByRole("link", { name: "Report this program" });
    await a.waitFor();
    return { pg, a, href: await a.getAttribute("href") };
  };
  const body = (link) => `What does this program do that it shouldn't?\r\n\r\nWhere did you find the link?\r\n\r\nThe link:\r\n${link}`;
  const mail = (text) => `mailto:contact@rustarena.app?subject=${encodeURIComponent("Report a shared program on RustArena")}&body=${encodeURIComponent(body(text))}`;
  const short = shareLink({ code: 'fn main() {\n    println!("a & b = c?");\n}\n' });
  const { pg, a, href } = await report(short);
  if (href !== mail(short)) throw new Error("the report link is " + href);
  // Editing the input keeps the program's own link, and so does the menu's link to this page, which drops it from the address.
  await pg.getByLabel(/^Input/).fill("other input");
  await pg.locator("#main-nav").getByRole("link", { name: "Playground" }).click();
  await pg.waitForFunction(() => !location.hash);
  if ((await a.getAttribute("href")) !== mail(short)) throw new Error("the report link lost the program's link: " + (await a.getAttribute("href")));
  // Text that hardly packs, so its link is too long for an email link.
  const long = shareLink({ code: `// ${Array.from({ length: 80 }, (_, i) => createHash("sha256").update(String(i)).digest("hex")).join("")}\nfn main() {}\n` });
  if (long.length < 1900) throw new Error("the long link has only " + long.length + " characters");
  const tooLong = await report(long);
  if (tooLong.href !== mail("(please paste it here)")) throw new Error("a long program's report link is " + tooLong.href);
  await ctx.close();
});

await test("playground: a shared program asks before it first runs on a runner of the learner's own", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await seed(ctx, { settings: { runnerUrl: RUNNER } });
  const pg = await ctx.newPage();
  const asked = [];
  let answer = false;
  pg.on("dialog", (d) => (asked.push(d.message()), answer ? d.accept() : d.dismiss()));
  let sent = 0;
  pg.on("request", (r) => r.method() === "POST" && r.url().startsWith(RUNNER) && sent++);
  await pg.goto(shareLink({ code: 'fn main() {\n    println!("from a link");\n}\n' }));
  await pg.locator(".shared-notice").waitFor();
  const run = pg.getByRole("button", { name: /^Run/ });
  await run.click();
  // Changing a few characters of it isn't agreeing to run it.
  await setEditor('fn main() {\n    println!("from a link");\n}\n// edited\n', pg);
  await pg.locator(".shared-notice").waitFor({ state: "detached" });
  await run.click();
  await pg.waitForTimeout(500);
  if (asked.length !== 2 || sent !== 0) throw new Error(`asked ${asked.length} times, sent ${sent} programs after No`);
  if (!/came from a link.*will run on this computer.*no sandbox/s.test(asked[0])) throw new Error("the question is: " + asked[0]);
  answer = true;
  await run.click();
  await pg.locator(".playground .console", { hasText: "from a link" }).waitFor({ timeout: 120000 });
  await setEditor('fn main() {\n    println!("second run");\n}\n', pg);
  await run.click();
  await pg.locator(".playground .console", { hasText: "second run" }).waitFor({ timeout: 120000 });
  if (asked.length !== 3) throw new Error(`asked ${asked.length} times; one Yes should be enough`);
  await ctx.close();
});

await test("playground: a damaged share link, or one that unpacks to far too much, says so and changes nothing", async () => {
  for (const code of ["AAAA", packed("{}"), packed(Buffer.alloc(60_000_000, 32)), packed(JSON.stringify({ code: "x".repeat(1_000_001) }))]) {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const pg = await ctx.newPage();
    await pg.goto(`${BASE}playground/#code=${code}`);
    await pg.locator(".banner", { hasText: "That share link is damaged, so the program couldn't be loaded." }).waitFor();
    if (await pg.locator(".shared-notice").count()) throw new Error("a damaged link shows the shared program notice");
    if (!/What's your name/.test(await pg.locator(".cm-content").innerText())) throw new Error("the learner's own program is gone");
    await ctx.close();
  }
});

await test("playground: words a program puts into a compiler message are shown as text, not markup", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(shareLink({ code: 'compile_error!("function `a`<b class=injected>bold</b>`c` is never used");\nfn main() {}\n' }));
  await pg.locator(".shared-notice").waitFor();
  await pg.getByRole("button", { name: /^Run/ }).click();
  await pg.locator(".diag-friendly", { hasText: "is defined but never called" }).waitFor({ timeout: 120000 });
  if (await pg.locator(".injected").count()) throw new Error("the compiler message's markup became part of the page");
  await ctx.close();
});

await test("a runner that never answers isn't sent the program a second time", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.unroute(/^https:\/\/play\.rust-lang\.org\/(execute|evaluate\.json)$/);
  const asked = [];
  await ctx.route(/play\.rust-lang\.org/, (r) => void asked.push(new URL(r.request().url()).pathname)); // no answer
  const pg = await ctx.newPage();
  await pg.clock.install();
  await pg.goto(BASE + "playground/");
  await pg.getByRole("button", { name: /^Run/ }).click();
  for (let i = 0; i < 50 && !asked.length; i++) await new Promise((r) => setTimeout(r, 100));
  await pg.clock.fastForward(46000);
  await pg.locator(".runner-problem", { hasText: "the request timed out" }).waitFor();
  if (asked.join() !== "/execute") throw new Error("requests: " + asked.join(", "));
  await ctx.close();
});

await test("mobile layout renders the step page", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(codeStep.path);
  await page.locator(".cm-content").waitFor();
  await shot("mobile-step");
  await go("/roadmap");
  await shot("mobile-roadmap");
  await page.setViewportSize({ width: 1360, height: 900 });
});

await test("home page: its text fits on phone screens", async () => {
  try {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await go("/");
      // The top section hides what doesn't fit, so the page's own width wouldn't show it.
      const cut = await page.evaluate(() => [...document.querySelectorAll(".hero h1, .hero p, .hero li, .hero .btn")].filter((el) => el.getBoundingClientRect().right > innerWidth).map((el) => el.textContent.slice(0, 40)));
      if (cut.length) throw new Error(`cut off at ${width}px: ${cut.join(" | ")}`);
    }
  } finally {
    await page.setViewportSize({ width: 1360, height: 900 });
  }
});

await test("progress persisted in localStorage", async () => {
  const s = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  if (!s.steps[hello.steps[0].id]?.done) throw new Error("the first step was not saved as done");
});

await test("roadmap: every module and project in the course's order, with links and progress", async () => {
  await go("/roadmap");
  await page.getByRole("heading", { name: "Rust roadmap", level: 1 }).waitFor();
  const want = buildRoadmap(content);
  const sections = await page.locator(".rm-section h2").allTextContents();
  if (sections.join("|") !== want.map((s) => s.title).join("|")) throw new Error("sections: " + sections.join(", "));
  const titles = await page.locator(".rm-topic-title").allTextContents();
  if (titles.join("|") !== want.flatMap((s) => s.items.map((it) => it.title)).join("|")) throw new Error("entries: " + titles.join(", "));
  const linked = await page.locator(".rm-topic").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const p of content.projects) if (!linked.includes(`${BASE_PATH}projects/${p.id}/`)) throw new Error("no link to the project " + p.id);
  for (const p of content.pro) if (!linked.includes(`${BASE_PATH}pro/${p.id}/`)) throw new Error("no link to the Pro Track project " + p.id);
  // The lessons and the project milestone finished above.
  await page.locator(".rm-item", { hasText: hello.title }).locator(".rm-part, .rm-done").first().waitFor();
  await page.locator(".rm-item", { hasText: content.projects[0].title }).locator(".rm-part").waitFor();
  await page.locator(".rm-topic").first().click();
  await page.waitForURL(/\/learn\//);
  await shot("roadmap");
});

// ---------------------------------------------------------------- features
await test("theme: the toggle switches theme and the choice is remembered", async () => {
  await go("/");
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  const after = before === "dark" ? "light" : "dark";
  await page.getByRole("button", { name: `Switch to ${after} theme` }).click();
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== after) throw new Error("theme did not change");
  await page.waitForTimeout(400);
  await go("/learn");
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== after) throw new Error("theme not remembered");
  await go("/settings");
  await page.getByLabel("Larger").check();
  const size = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  if (size < 17) throw new Error("text size did not grow: " + size);
  await page.getByLabel("Default").check();
  await page.getByLabel("Match my device").check();
  await page.waitForTimeout(400);
});

await test("symbol bar types into the editor and into blanks on a phone", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const ph = await ctx.newPage();
  await ph.goto(BASE + codeStep.path.slice(1));
  await ph.locator(".cm-content").click();
  await ph.keyboard.press("Control+End");
  await ph.getByRole("button", { name: "braces" }).tap();
  await ph.getByRole("button", { name: "semicolon" }).tap();
  const text = await ph.locator(".cm-content").innerText();
  if (!text.includes("{;}")) throw new Error("editor text doesn't end with {;}: " + JSON.stringify(text.slice(-20)));
  await ph.goto(BASE + fillStep.path.slice(1));
  await ph.locator("input.blank").first().fill("x");
  await ph.getByRole("button", { name: "double colon" }).tap();
  const v = await ph.locator("input.blank").first().inputValue();
  if (v !== "x::") throw new Error("blank holds " + v);
  await ctx.close();
});

await test("report a problem opens a pre-filled GitHub issue", async () => {
  await go(codeStep.path);
  const link = page.locator(".report-row").getByRole("link", { name: /Report a problem/ }).first();
  // The link is filled in when it's used (so it carries the latest code): focusing it does that.
  await link.focus();
  const href = await link.evaluate((a) => a.href);
  const u = new URL(href);
  if (!/github\.com\/.+\/issues\/new$/.test(u.origin + u.pathname)) throw new Error("not an issue link: " + href);
  if (!u.searchParams.get("body").includes(codeStep.s.id) || !u.searchParams.get("title").includes("Lesson step")) throw new Error("issue is not pre-filled");
});

if (content.placement.length)
  await test("placement quiz: all right skips every tested module", async () => {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const pg = await ctx.newPage();
    await pg.goto(BASE + "placement");
    await pg.getByRole("button", { name: "Start the quiz" }).click();
    for (let i = 0; i < content.placement.length; i++) {
      await pg.getByRole("heading", { name: `Question ${i + 1} of ${content.placement.length}` }).waitFor();
      await answerRep(pg, content.placement);
    }
    await pg.getByRole("heading", { name: "Your starting point" }).waitFor();
    const last = content.modules.findIndex((m) => m.id === content.placement.at(-1).module);
    await pg.getByText(`You got ${content.placement.length} of ${content.placement.length}`).waitFor();
    await pg.getByRole("button", { name: /^Skip \d+ modules/ }).click();
    if (last + 1 < content.modules.length) {
      await pg.getByRole("link", { name: `Go to ${content.modules[last + 1].title}` }).click();
      await pg.waitForURL(new RegExp(`${L(content.modules[last + 1].id, 1)}/$`));
    }
    await pg.waitForTimeout(300);
    const placed = await pg.evaluate((k) => JSON.parse(localStorage.getItem(k)).placed.length, KEY);
    if (placed !== last + 1) throw new Error(`placed ${placed} modules, expected ${last + 1}`);
    await pg.goto(BASE + "learn");
    await pg.getByText("skipped by placement").first().waitFor();
    await ctx.close();
  });

await test("daily challenge: answer it, see the streak, and it stays done", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "daily");
  await answerRep(pg);
  await pg.getByText("Solved", { exact: true }).waitFor();
  await pg.waitForTimeout(300);
  await pg.reload();
  await pg.getByText("Solved", { exact: true }).waitFor();
  await ctx.close();
});

await test("daily challenge: long code never makes a phone page scroll sideways", async () => {
  // The code is put into the page, so this doesn't depend on which drills exist.
  const long = "HashMap::<String,Vec<u32>>::new().".repeat(6);
  const cases = [
    { type: "choice", done: false, into: [".rep-prompt", ".choice > span:last-child"] },
    { type: "bug", done: false, into: [".bugline code"] },
    { type: "choice", done: true, into: [".answer-cmp > div > span:last-child", ".why p"] },
    { type: "predict", done: true, into: [".answer-cmp code.good"] },
  ];
  for (const { type, done, into } of cases) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const pg = await ctx.newPage();
    await pg.clock.install();
    // The first day from a fixed date whose drill is of this type.
    const day = new Date(2027, 0, 1, 12);
    for (let i = 0; ; i++, day.setDate(day.getDate() + 1)) {
      if (i === 200) throw new Error("no day with a " + type + " drill");
      await pg.clock.setFixedTime(day);
      await pg.goto(BASE + "daily");
      await pg.locator(".rep").waitFor();
      if (await pg.locator(".rep-" + type).count()) break;
    }
    if (done) {
      const key = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
      await pg.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify({ version: 1, steps: {}, projects: {}, drills: {}, daily: { [d]: false } })), [KEY, key]);
      await pg.reload();
      await pg.locator(".death").waitFor();
    }
    for (const selector of into) {
      await pg.locator(selector).first().evaluate((el, text) => {
        // Code lines of "spot the bug" are already code; everywhere else, add an inline code span.
        const code = el.tagName === "CODE" ? el : el.appendChild(document.createElement("code"));
        code.textContent = text;
      }, long);
      const extra = (await pg.evaluate(() => document.documentElement.scrollWidth)) - pg.viewportSize().width;
      if (extra > 1) throw new Error(`${type}${done ? ", answered" : ""}, ${selector}: page scrolls sideways by ${extra}px`);
    }
    // A code listing isn't broken into pieces: it scrolls inside its own box.
    if (type === "bug" && !(await pg.locator(".buglines").evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === "auto")))
      throw new Error("the code lines don't scroll inside their box");
    await ctx.close();
  }
});

if (content.topics.length)
  await test("topic pages render with their tested example output", async () => {
    const t = content.topics[0];
    await go("/topics");
    await page.getByRole("link", { name: t.title }).click();
    await page.getByRole("heading", { name: t.title, level: 1 }).waitFor();
    await page.locator("pre.console", { hasText: t.output.trim().split("\n")[0] }).first().waitFor();
    await page.getByRole("button", { name: /Edit and run it in the playground/ }).click();
    await page.waitForURL(/\/playground\/$/);
    await page.getByRole("button", { name: /^Run/ }).click();
    await page.locator(".playground .console", { hasText: t.output.trim().split("\n")[0] }).waitFor({ timeout: 120000 });
  });

await test("sync: a transfer link moves progress to a fresh browser", async () => {
  await go("/profile");
  await page.getByRole("button", { name: "Make a transfer link" }).click();
  const link = await page.getByRole("textbox", { name: "Transfer link" }).inputValue();
  if (!link.includes("/profile/#transfer=")) throw new Error("bad link " + link);
  await page.locator(".qr svg").waitFor();
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(link);
  await pg.getByRole("button", { name: "Merge into this device" }).click();
  await pg.getByText(/Merged/).waitFor();
  await pg.waitForTimeout(300);
  const done = await pg.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).steps[id]?.done, [KEY, hello.steps[0].id]);
  if (!done) throw new Error("progress did not arrive");
  await ctx.close();
});

await test("sync: code in a transfer link is dropped, and one that unpacks to far too much is refused", async () => {
  const id = hello.steps[0].id;
  const project = content.projects[0].id;
  const state = { version: 1, steps: { [id]: { done: true, hintsUsed: 0, code: "NOT MINE", parts: { 1: { done: true, hintsUsed: 0, code: "NOT MINE" } } } }, projects: { [project]: { milestone: 1, completed: [0], code: "NOT MINE" } } };
  const open = async (text) => {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const pg = await ctx.newPage();
    await pg.goto(`${BASE}profile/#transfer=${packed(text)}`);
    return { ctx, pg };
  };
  const { ctx, pg } = await open(JSON.stringify(state));
  await pg.getByRole("button", { name: "Merge into this device" }).click();
  await pg.getByText(/Merged/).waitFor();
  await pg.waitForTimeout(300);
  const saved = await pg.evaluate((k) => localStorage.getItem(k), KEY);
  if (!JSON.parse(saved).steps[id].done || !JSON.parse(saved).projects[project].completed.length) throw new Error("progress did not arrive");
  if (saved.includes("NOT MINE")) throw new Error("code from the link was saved");
  await ctx.close();
  const big = await open(JSON.stringify({ ...state, pad: " ".repeat(6_000_000) }));
  await big.pg.getByText(/That transfer link is damaged or incomplete/).waitFor();
  await big.ctx.close();
});

await test("sync: a secret gist saves and merges progress, and the token goes only to GitHub", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const api = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await ctx.route(/^https:\/\/api\.github\.com\//, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    api.push({ call: `${req.method()} ${new URL(req.url()).pathname}`, body: req.postDataJSON() });
    await route.fulfill({ status: 200, headers: cors, json: req.method() === "GET" ? [] : { id: "g1" } });
  });
  const pg = await ctx.newPage();
  const leaked = [];
  pg.on("request", (r) => {
    if (!r.url().startsWith("https://api.github.com/") && (r.url() + JSON.stringify(r.headers()) + (r.postData() ?? "")).includes("ghp_test")) leaked.push(r.url());
  });
  await pg.goto(BASE + "profile/");
  const token = pg.getByRole("textbox", { name: "GitHub token with the gist permission" });
  const advice = await token.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent ?? "");
  if (!advice.includes("Don't turn on sync on a shared or public computer")) throw new Error("the token field has no advice about shared computers: " + advice);
  await token.fill("ghp_test");
  await pg.getByRole("button", { name: "Connect" }).click();
  await pg.locator(".toast", { hasText: "Saved to your secret gist." }).waitFor();
  const made = api.find((a) => a.call === "POST /gists");
  if (made?.body.public !== false) throw new Error("the gist isn't secret: " + JSON.stringify(api.map((a) => a.call)));
  if (JSON.stringify(made.body).includes("ghp_test") || leaked.length) throw new Error("the token was sent elsewhere: " + leaked.join(", "));
  await ctx.close();
});

await test("certificate: appears when every step is done and its share link opens", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
  const steps = Object.fromEntries(content.modules.flatMap((m) => m.steps.map((s) => [s.id, { done: true, hintsUsed: 0, clean: true, doneAt: Date.UTC(2026, 8, 1) }])));
  await seed(ctx, { steps, settings: { certName: "Ferris Crab" } });
  // Keeps the text drawn on the share image.
  await ctx.addInitScript(() => {
    window.drawn = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.drawn.push(text);
      return fillText.call(this, text, ...rest);
    };
  });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "certificate");
  await pg.locator(".cert-name", { hasText: "Ferris Crab" }).waitFor();
  // The card says what it is, in its text and in its label for screen readers.
  const made = "Made in the learner's own browser. Not verified, and not an accredited qualification.";
  await pg.locator(".cert", { hasText: made }).waitFor();
  if (!(await pg.locator(".cert").getAttribute("aria-label")).endsWith(made)) throw new Error("the certificate's label doesn't say it isn't verified");
  await pg.getByRole("button", { name: "Print or save as PDF" }).waitFor();
  const download = pg.waitForEvent("download");
  await pg.getByRole("button", { name: /Share image/ }).click();
  const file = await download;
  if (file.suggestedFilename() !== "rustarena-certificate-course.png") throw new Error("share image is " + file.suggestedFilename());
  const size = fs.statSync(await file.path()).size;
  if (size < 10000) throw new Error("share image is only " + size + " bytes");
  const drawn = (await pg.evaluate(() => window.drawn)).join(" ");
  if (!drawn.includes(made)) throw new Error("the share image doesn't say it isn't verified: " + drawn);
  await pg.getByRole("button", { name: "Copy link" }).click();
  const url = await pg.evaluate(() => navigator.clipboard.readText());
  if (!url.includes("/certificate/#view=")) throw new Error("bad share link " + url);
  const viewer = await browser.newContext({ serviceWorkers: "block" });
  const vp = await viewer.newPage();
  await vp.goto(url);
  await vp.locator(".cert-name", { hasText: "Ferris Crab" }).waitFor();
  await vp.locator(".cert", { hasText: made }).waitFor();
  await vp.getByText(/can't be independently verified/).waitFor();
  await viewer.close();
  await ctx.close();
});

await test("offline: after one visit, lessons open without a connection, and running code says why it can't", async () => {
  // A fresh browser with the service worker on, and a single visit (no reload), like a learner's first.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "playground");
  await pg.evaluate(() => navigator.serviceWorker.ready);
  await pg.waitForTimeout(1000);
  await ctx.setOffline(true);
  // The test's stand-in for the Playground runs outside the browser, so cut it off too.
  await ctx.route(/play\.rust-lang\.org/, (r) => r.abort("internetdisconnected"));
  // Pages this browser never opened: the saved app shows them.
  await pg.goto(BASE + L(hello.id, 1).slice(1));
  await pg.getByRole("heading", { name: hello.steps[0].title }).waitFor();
  await pg.goto(BASE + "roadmap");
  await pg.getByRole("heading", { name: "Rust roadmap", level: 1 }).waitFor();
  await pg.goto(BASE + "playground");
  await pg.getByRole("button", { name: /^Run/ }).click();
  await pg.locator(".runner-problem").waitFor({ timeout: 60000 });
  await ctx.close();
});

// ---------------------------------------------------------------- accessibility
// axe-core checks WCAG 2.2 A/AA rules (plus best practices) on every kind of page,
// including interactive states: results shown, a drill in progress, the death screen.
const a11yCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, serviceWorkers: "block", colorScheme: "dark" });
await seed(a11yCtx, { settings: { sound: false, unlockAll: true, topics: null, boss: false, keys: true } });
const ap = await a11yCtx.newPage();
async function axe(label, pg = ap) {
  const r = await new AxeBuilder({ page: pg }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  if (r.violations.length) {
    throw new Error(
      `${label}: ` +
        r.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}x) at ${v.nodes[0].target.join(" ")}: ${v.nodes[0].failureSummary?.split("\n")[1] ?? ""}`).join("\n"),
    );
  }
}
const apGo = async (route) => {
  await ap.goto(BASE + route.replace(/^\//, ""));
  await ap.locator("#main h1, #main .hero h1").first().waitFor({ timeout: 15000 });
};
const someRoutes = () => {
  const mid = content.modules[Math.floor(content.modules.length / 2)];
  const last = content.modules.at(-1);
  return [
    "/",
    "/roadmap",
    "/learn",
    fillStep.path,
    harnessStep.path,
    L(mid.id, 1),
    L(last.id, 1),
    "/deathmatch",
    "/projects",
    ...(content.projects[0] ? [`/projects/${content.projects[0].id}`] : []),
    "/pro",
    ...(content.pro[0] ? [`/pro/${content.pro[0].id}`, `/pro/${content.pro.at(-1).id}`] : []),
    "/profile",
    "/settings",
    "/about",
    "/terms",
    "/no-such-page",
    "/topics",
    ...(content.topics[0] ? [`/topics/${content.topics[0].slug}`] : []),
    "/daily",
    "/placement",
    "/certificate",
    "/next",
    "/playground",
  ];
};

await test("accessibility: every page type passes axe (WCAG 2.2 AA)", async () => {
  const problems = [];
  for (const r of someRoutes()) {
    await apGo(r);
    await ap.waitForTimeout(300);
    try {
      await axe(r);
    } catch (e) {
      problems.push(e.message);
    }
  }
  if (problems.length) throw new Error(problems.join("\n"));
});

await test("accessibility: results, compile errors and hints pass axe", async () => {
  await apGo(L(hello.id, 2));
  await ap.locator("input.blank").first().fill("wrong");
  await ap.getByRole("button", { name: /^Check/ }).click();
  await ap.locator(".t-fail").first().waitFor({ timeout: 240000 });
  await ap.getByRole("button", { name: /Hint/ }).click();
  await axe("failed fill step");
  const status = await ap.locator('[role="status"]').first().textContent();
  if (!/tests? failed/.test(status ?? "")) throw new Error("results were not announced: " + status);
  await apGo(compileFail.path);
  await ap.getByRole("button", { name: /^Check/ }).click();
  await ap.locator(".banner", { hasText: "It didn't compile" }).waitFor({ timeout: 60000 });
  await ap.locator(".diag-rendered summary").first().click();
  await axe("compile error");
});

await test("accessibility: deathmatch reps and the death screen pass axe", async () => {
  await apGo("/deathmatch");
  await axe("lobby");
  await ap.getByRole("button", { name: /^Casual/ }).click();
  const seen = new Set();
  for (let k = 0; k < 30 && seen.size < 4; k++) {
    await ap.locator(".rep, .death").first().waitFor({ timeout: 10000 });
    if (await ap.locator(".death").count()) {
      await ap.waitForTimeout(400);
      await axe("review screen");
      await ap.getByRole("button", { name: /Continue|Respawn/ }).click();
      continue;
    }
    const type = (await ap.locator(".rep").getAttribute("class")).match(/rep-(\w+)/)[1];
    if (!seen.has(type)) {
      seen.add(type);
      await ap.waitForTimeout(400); // let the rep's fade-in finish so contrast is measured at full opacity
      await axe("rep " + type);
    }
    if (type === "compiles") await ap.getByRole("button", { name: /Compiles/ }).click();
    else if (type === "predict") {
      await ap.getByRole("textbox", { name: /What does it print/ }).fill("x");
      await ap.keyboard.press("Enter");
    } else if (type === "fill") {
      await ap.locator("input.blank").fill("zzz");
      await ap.keyboard.press("Enter");
    } else if (type === "bug") await ap.getByRole("button", { name: /^Line \d+:/ }).first().click();
    else if (type === "choice") await ap.locator(".rep .choice").first().click();
    else break;
    await ap.waitForTimeout(150);
  }
  if (seen.size < 3) throw new Error("only saw rep types: " + [...seen].join(", "));
});

await test("phone width: pages fit the screen and pass axe", async () => {
  // At 360px wide, tables and code blocks scroll inside the page, never the page itself,
  // and whatever scrolls must be reachable with the keyboard.
  const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: "dark" });
  await seed(phone, { settings: { sound: false, unlockAll: true, topics: null, boss: false, keys: true } });
  const pp = await phone.newPage();
  const problems = [];
  for (const r of someRoutes().filter((x) => x !== "/no-such-page")) {
    await pp.goto(BASE + r.replace(/^\//, ""));
    const h1 = pp.locator("#main h1").first();
    await h1.waitFor({ timeout: 15000 });
    if (!(await h1.textContent())?.trim()) problems.push(`${r}: empty h1`);
    await pp.waitForTimeout(300);
    // Against the phone's own width: a page that's too wide makes innerWidth grow with it.
    const extra = (await pp.evaluate(() => document.documentElement.scrollWidth)) - pp.viewportSize().width;
    if (extra > 1) problems.push(`${r}: page scrolls sideways by ${extra}px`);
    const res = await new AxeBuilder({ page: pp }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    for (const v of res.violations) problems.push(`${r}: ${v.id} (${v.nodes.length}x) at ${v.nodes[0].target.join(" ")}`);
  }
  await phone.close();
  if (problems.length) throw new Error(problems.join("\n"));
});

await test("accessibility: the light theme passes axe", async () => {
  await ap.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.settings.theme = "light";
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  const problems = [];
  for (const r of someRoutes()) {
    await apGo(r);
    await ap.waitForTimeout(400);
    if ((await ap.evaluate(() => document.documentElement.dataset.theme)) !== "light") problems.push(r + ": not in the light theme");
    try {
      await axe("light " + r);
    } catch (e) {
      problems.push(e.message);
    }
  }
  await apGo(L(hello.id, 2));
  await ap.locator("input.blank").first().fill("wrong");
  await ap.getByRole("button", { name: /^Check/ }).click();
  await ap.locator(".t-fail").first().waitFor({ timeout: 240000 });
  await ap.waitForTimeout(400);
  try {
    await axe("light failed step");
  } catch (e) {
    problems.push(e.message);
  }
  await apGo("/deathmatch");
  await ap.getByRole("button", { name: /^Interview prep/ }).click();
  await ap.locator(".rep").waitFor();
  await ap.waitForTimeout(400);
  try {
    await axe("light interview rep");
  } catch (e) {
    problems.push(e.message);
  }
  await ap.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.settings.theme = "dark";
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  if (problems.length) throw new Error(problems.join("\n"));
});

await test("keyboard: skip link, focus moves to the new page, editor can be left", async () => {
  await apGo("/learn");
  await ap.keyboard.press("Tab");
  const first = await ap.evaluate(() => document.activeElement?.textContent?.trim());
  if (first !== "Skip to content") throw new Error("first Tab stop is " + first);
  await ap.keyboard.press("Enter");
  const inMain = await ap.evaluate(() => !!document.activeElement?.closest("#main") || document.activeElement?.id === "main");
  if (!inMain) throw new Error("skip link did not move focus to the content");
  await ap.getByRole("link", { name: "Projects" }).first().click();
  await ap.getByRole("heading", { name: "Projects", level: 1 }).waitFor();
  const focused = await ap.evaluate(() => document.activeElement?.tagName + ":" + document.activeElement?.textContent);
  if (!/^H1:Projects/.test(focused)) throw new Error("after navigation focus is on " + focused);
  const title = await ap.title();
  if (!/^Projects \| RustArena/.test(title)) throw new Error("page title is " + title);
  await apGo(codeStep.path);
  await ap.locator(".cm-content").click();
  await ap.keyboard.press("Escape");
  await ap.keyboard.press("Tab");
  const left = await ap.evaluate(() => !document.activeElement?.closest(".cm-editor"));
  if (!left) throw new Error("Escape then Tab did not leave the code editor");
});

// The other Arena sites (C/C++, Java, Python and Embedded) are linked from the header, the phone menu and the footer.
// Only the links are checked: the tests never leave this site.
const ARENA_NAMES = ["C/C++ Arena", "Java Arena", "RustArena", "Python Arena", "Embedded Arena"];
const SISTERS = [
  ["C/C++ Arena", "https://cpparena.com/"],
  ["Java Arena", "https://javaarena.com/"],
  ["Python Arena", "https://pythonarena.org/"],
  ["Embedded Arena", "https://embeddedarena.com/"],
];
/** A list of all the Arenas: in order, this one marked as here (not a link), the others linked. */
async function arenaList(list, where) {
  const names = await list.locator(".arena-name").allTextContents();
  if (names.join(" | ") !== ARENA_NAMES.join(" | ")) throw new Error(`${where} lists ${names.join(" | ")}`);
  const here = list.locator("li").nth(2);
  if (!(await here.textContent())?.includes("You're here") || (await here.locator("a").count())) throw new Error(`${where}: RustArena isn't marked "You're here", or is a link`);
  await arenaLinks(list, where);
}
/** Exactly the sister sites' links, opening in a new tab. */
async function arenaLinks(scope, where) {
  const links = await scope.locator("a").evaluateAll((as) => as.map((a) => ({ text: a.textContent, href: a.getAttribute("href"), target: a.target, rel: a.rel })));
  if (links.length !== SISTERS.length) throw new Error(`${where} has ${links.length} links`);
  SISTERS.forEach(([name, url], i) => {
    const l = links[i];
    if (!l.text.includes(name) || l.href !== url) throw new Error(`${where}: link ${i + 1} is ${l.text} -> ${l.href}`);
    if (l.target !== "_blank" || !/\bnoopener\b/.test(l.rel) || !l.text.includes("(opens in a new tab)")) throw new Error(`${where}: ${name} doesn't open in a new tab (target ${l.target}, rel ${l.rel})`);
  });
}

await test("arena sites: the header button lists all five, the footer row links the others, and phones get them in the menu", async () => {
  await apGo("/learn");
  const btn = ap.getByRole("button", { name: "Other Arena sites" });
  if (!(await btn.isVisible()) || (await btn.getAttribute("aria-expanded")) !== "false") throw new Error("the header button isn't shown closed");
  await btn.click();
  const pop = ap.locator(".arena-pop");
  await pop.waitFor();
  if ((await btn.getAttribute("aria-expanded")) !== "true") throw new Error("the button doesn't say it's open");
  await arenaList(pop, "the header list");
  for (const part of [".arena-pop-title", ".arena-here"]) {
    await pop.locator(part).click();
    if (!(await pop.isVisible()) || (await btn.getAttribute("aria-expanded")) !== "true") throw new Error(`clicking the list's text (${part}) closed it`);
  }
  await axe("Arena list open");
  await ap.keyboard.press("Escape");
  await pop.waitFor({ state: "hidden" });
  if (!(await btn.evaluate((b) => b === document.activeElement))) throw new Error("Escape didn't return focus to the button");
  await btn.click();
  await pop.waitFor();
  await ap.locator("#main h1").first().click({ position: { x: 5, y: 5 } });
  await pop.waitFor({ state: "hidden" });
  // Choosing a site (it opens in a new tab; not followed here) closes the list and gives the focus back to the button.
  await btn.click();
  const sister = pop.getByRole("link", { name: /^C\/C\+\+ Arena/ });
  await sister.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault(), { once: true }));
  await sister.click();
  await pop.waitFor({ state: "hidden" });
  if (!(await btn.evaluate((b) => b === document.activeElement))) throw new Error("choosing a site didn't give the focus back to the button");
  const scale = await ap.evaluate(() => document.documentElement.style.getPropertyValue("--scale"));
  const setScale = (s) => ap.evaluate((v) => document.documentElement.style.setProperty("--scale", v), s);
  // A short tablet screen with the Largest text: opening the list closes the menu, and the list scrolls
  // within the screen, keeping its focused link in view.
  await ap.setViewportSize({ width: 740, height: 360 });
  await setScale("1.4");
  try {
    await ap.getByRole("button", { name: "Open menu" }).click();
    await ap.locator("#main-nav.nav-open").waitFor();
    await btn.click();
    await pop.waitFor();
    if (await ap.locator("#main-nav.nav-open").count()) throw new Error("opening the Arena list left the menu open");
    // Tab to the list's last link.
    for (let i = 0; i < SISTERS.length; i++) await ap.keyboard.press("Tab");
    const fit = await pop.evaluate((l) => {
      const box = l.getBoundingClientRect();
      const link = document.activeElement.getBoundingClientRect();
      return { focused: l.contains(document.activeElement), below: Math.ceil(box.bottom - innerHeight), link: [Math.floor(link.top - box.top), Math.floor(box.bottom - link.bottom)] };
    });
    if (!fit.focused || fit.below > 0 || fit.link.some((d) => d < 0)) throw new Error(`at 740 x 360 with the Largest text the list or its last link runs off the screen: ${JSON.stringify(fit)}`);
    const sideways = await ap.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sideways > 0) throw new Error(`with the list open at 740px and the Largest text the page scrolls sideways by ${sideways}px`);
    await ap.keyboard.press("Escape");
    await pop.waitFor({ state: "hidden" });
  } finally {
    await setScale(scale);
    await ap.setViewportSize({ width: 1360, height: 900 });
  }
  // The header's room follows the text size setting: with Large text the navigation needs it all at 1360px,
  // so the button hides instead of pushing the page sideways.
  await setScale("1.125");
  try {
    if (await btn.isVisible()) throw new Error("with Large text the header button still shows at 1360px");
    const sideways = await ap.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sideways > 0) throw new Error(`with Large text at 1360px the page scrolls sideways by ${sideways}px`);
  } finally {
    await setScale(scale);
  }

  const family = ap.locator(".arena-family");
  await family.getByRole("heading", { name: "Arena sites" }).waitFor();
  if ((await family.locator("li").count()) !== ARENA_NAMES.length) throw new Error("the footer row doesn't have all five Arenas");
  await arenaList(family, "the footer row");

  const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: "dark" });
  const pp = await phone.newPage();
  await pp.goto(BASE + "learn");
  await pp.locator("#main h1").first().waitFor();
  const phoneBtn = pp.getByRole("button", { name: "Other Arena sites", includeHidden: true });
  if ((await phoneBtn.count()) !== 1 || (await phoneBtn.isVisible())) throw new Error("the header button shows on a phone");
  await pp.getByRole("button", { name: "Open menu" }).tap();
  const group = pp.locator("#main-nav .nav-arenas");
  await group.getByText("Other Arena sites").waitFor();
  await arenaLinks(group, "the phone menu");
  for (const [name] of SISTERS) await group.getByRole("link", { name }).waitFor();
  // The Theme row after the group gets its own dividing line, so it doesn't read as part of the group.
  if ((await pp.locator("#main-nav .nav-arenas + .nav-theme").evaluate((t) => getComputedStyle(t).borderTopStyle)) !== "solid") throw new Error("no line between the menu's Arena sites and its Theme row");
  const extra = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (extra > 1) throw new Error(`with the menu open the page scrolls sideways by ${extra}px`);
  await axe("the phone menu with the Arena sites", pp);
  await phone.close();
});

// ---------------------------------------------------------------- SEO
await test("SEO: real URLs, per-page metadata and a sitemap", async () => {
  const get = async (p) => (await page.request.get(BASE + p)).text();
  const s = codeStep.s;
  const html = await get(codeStep.path.slice(1) + "/");
  // The lesson's title, shortened to fit a search result when it's long (src/lib/page-title.js).
  const title = stepTitle(codeStep.s.title, codeStep.m.title);
  if (!title.startsWith(s.title) || titleLength(title) > MAX_TITLE) throw new Error(`step title doesn't start with the lesson's or is over ${MAX_TITLE} characters: ${title}`);
  const escTitle = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [re, what] of [
    [new RegExp(`<title>${escTitle}</title>`), "title"],
    [/<meta name="description" content="[^"]{20,}/, "description"],
    [new RegExp(`<link rel="canonical" href="https://[^"]+${codeStep.path}/"`), "canonical"],
    [/<meta property="og:image"/, "og:image"],
    [/"@type":"LearningResource"/, "structured data"],
    [/"programmingLanguage":"Rust"/, "programming language"],
  ])
    if (!re.test(html)) throw new Error("step page is missing its " + what);
  // The running app gives the page the same title.
  await page.goto(BASE + codeStep.path.slice(1) + "/");
  await page.getByRole("heading", { name: s.title, level: 1 }).waitFor();
  await page.waitForFunction((t) => document.title === t, title, { timeout: 5000 }).catch(async () => {
    throw new Error(`the app titles the step page "${await page.title()}", not "${title}"`);
  });
  const home = await get("");
  if (!/"@type":"Course"/.test(home)) throw new Error("home page has no Course structured data");
  const sitemap = await get("sitemap.xml");
  const urls = (sitemap.match(/<loc>/g) ?? []).length;
  const steps = content.modules.reduce((n, m) => n + m.steps.length, 0);
  if (urls < steps) throw new Error(`sitemap has only ${urls} URLs for ${steps} steps`);
  for (const p of ["/roadmap/", "/daily/", "/placement/", "/next/", "/playground/", "/about/", "/terms/"]) if (!sitemap.includes(p)) throw new Error("sitemap is missing " + p);
  if (content.topics[0]) {
    const t = content.topics[0];
    const topicHtml = await get(`topics/${t.slug}/`);
    if (!/"@type":"TechArticle"/.test(topicHtml)) throw new Error("topic page is not pre-rendered");
  }
  const manifest = await page.request.get(BASE + "manifest.webmanifest");
  if (manifest.status() !== 200 || !(await manifest.json()).icons?.length) throw new Error("web app manifest missing");
  if (/\/(profile|settings|certificate)\/<\/loc>/.test(sitemap)) throw new Error("a private page is in the sitemap");
  const titles = new Set();
  for (const m of content.modules.slice(0, 6)) titles.add((await get(L(m.id, 1).slice(1) + "/")).match(/<title>(.*?)<\/title>/)[1]);
  if (titles.size !== Math.min(6, content.modules.length)) throw new Error("pages share titles");
  // Old hash links (#/learn/...) land on the real address.
  await page.goto(BASE + "#" + L(hello.id, 2));
  await page.waitForURL(new RegExp(`${L(hello.id, 2)}/$`));
  await page.getByRole("heading", { name: hello.steps[1].title }).waitFor();
  const res = await page.request.get(BASE + "no-such-page");
  if (res.status() !== 404) throw new Error("unknown pages should return 404, got " + res.status());
  await page.goto(BASE + "no-such-page");
  await page.getByRole("heading", { name: "Page not found" }).waitFor();
});

// ---------------------------------------------------------------- trailing slashes
// Pages live at /learn/, /learn/<module>/<step>/ (their canonical address and the sitemap's);
// a link to /learn costs a redirect on GitHub Pages, so every internal link has the slash.
/** Links in this HTML to site pages (not files, not outside links) that lack the trailing slash. */
function unslashed(hrefs) {
  return hrefs.filter((h) => h.startsWith(BASE_PATH) && withSlash(h) !== h);
}

await test("trailing slashes: withSlash keeps files, outside links, queries and hashes", async () => {
  for (const [input, want] of [
    ["/learn", "/learn/"],
    ["/learn/", "/learn/"],
    ["/", "/"],
    ["/learn/x?y=1#z", "/learn/x/?y=1#z"],
    ["/learn/x#z", "/learn/x/#z"],
    ["/settings#runner", "/settings/#runner"],
    ["/learn/x/?y=1", "/learn/x/?y=1"],
    ["/sitemap.xml", "/sitemap.xml"],
    ["/assets/index-abc.js", "/assets/index-abc.js"],
    ["/icon-192.png", "/icon-192.png"],
    ["/pro/rustarena-pro.tar.gz", "/pro/rustarena-pro.tar.gz"],
    ["/CNAME", "/CNAME"],
    ["https://rustarena.app/learn", "https://rustarena.app/learn"],
    ["mailto:someone@example.com", "mailto:someone@example.com"],
    ["//cdn.example.com/x", "//cdn.example.com/x"],
    ["#main", "#main"],
    ["?q=1", "?q=1"],
  ]) {
    if (withSlash(input) !== want) throw new Error(`withSlash(${input}) is ${withSlash(input)}, expected ${want}`);
  }
});

await test("trailing slashes: every pre-rendered page links to site pages with the slash", async () => {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith(".html")) files.push(f);
    }
  };
  walk(DIST);
  if (files.length < 50) throw new Error(`only ${files.length} pre-rendered pages in dist/`);
  const bad = [];
  let pageLinks = 0;
  for (const f of files) {
    const html = fs.readFileSync(f, "utf8");
    const hrefs = [...html.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    pageLinks += hrefs.filter((h) => h.startsWith(BASE_PATH)).length;
    for (const h of unslashed(hrefs)) bad.push(`${path.relative(DIST, f)}: ${h}`);
    // Canonical links already end in a slash; links must point at exactly those addresses.
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
    if (canonical && !canonical.endsWith("/")) bad.push(`${path.relative(DIST, f)}: canonical ${canonical}`);
  }
  if (bad.length) throw new Error(`${bad.length} links without the trailing slash, e.g.\n  ${bad.slice(0, 10).join("\n  ")}`);
  if (pageLinks < files.length * 5) throw new Error(`only ${pageLinks} internal links found in ${files.length} pages`);
  // The links the nav, breadcrumbs and lesson lists have, exactly.
  const learn = fs.readFileSync(path.join(DIST, "learn", "index.html"), "utf8");
  for (const want of ["learn/", "daily/", "roadmap/", L(hello.id, 1).slice(1) + "/"]) if (!learn.includes(`href="${BASE_PATH}${want}"`)) throw new Error(`/learn/ has no link to ${BASE_PATH}${want}`);
  const step = fs.readFileSync(path.join(DIST, L(hello.id, 2).slice(1), "index.html"), "utf8");
  if (!new RegExp(`<nav [^>]*aria-label="Breadcrumb"[^>]*><a href="${BASE_PATH}learn/"`).test(step)) throw new Error("the step page's breadcrumb doesn't link to /learn/");
  if (!step.includes(`href="${BASE_PATH}${L(hello.id, 1).slice(1)}/"`)) throw new Error("the step page's previous link has no trailing slash");
  // Files keep their names.
  if (!learn.includes(`href="${BASE_PATH}favicon.svg"`)) throw new Error("the favicon link changed");
});

await test("trailing slashes: the running app links with the slash and fixes addresses without it", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  const appLinks = async () =>
    unslashed(await pg.locator("a[href]").evaluateAll((as, base) => as.map((a) => a.getAttribute("href")).filter((h) => h.startsWith(base)), BASE_PATH));
  for (const route of ["", "learn/", L(hello.id, 2).slice(1) + "/", "roadmap/", "topics/", "projects/", "pro/", "profile/", "about/", "next/"]) {
    await pg.goto(BASE + route);
    await pg.locator("footer .footer-grid").waitFor();
    await pg.locator("#main h1").first().waitFor();
    await pg.waitForTimeout(200);
    const bad = await appLinks();
    if (bad.length) throw new Error(`/${route} links without the trailing slash: ${[...new Set(bad)].slice(0, 10).join(", ")}`);
  }
  // NavLink still marks the current section.
  await pg.goto(BASE + L(hello.id, 2).slice(1) + "/");
  const active = await pg.locator('#main-nav a[aria-current="page"], #main-nav a.active').first().getAttribute("href");
  if (active !== `${BASE_PATH}learn/`) throw new Error("the Learn nav link isn't marked current on a lesson, got " + active);
  // Following a link in the app lands on the slashed address.
  await pg.locator(".crumbs a, nav a", { hasText: /^Learn$/ }).first().click();
  await pg.waitForURL(new RegExp(`${BASE_PATH}learn/$`));
  // An address without the slash is fixed in place, keeping the query and hash.
  await pg.goto(BASE + "learn?x=1#top");
  await pg.waitForURL((u) => u.pathname === `${BASE_PATH}learn/` && u.search === "?x=1" && u.hash === "#top");
  await pg.goto(BASE + L(hello.id, 2).slice(1));
  await pg.waitForURL(new RegExp(`${L(hello.id, 2)}/$`));
  await pg.getByRole("heading", { name: hello.steps[1].title }).waitFor();
  await ctx.close();
});

// ---------------------------------------------------------------- pre-rendered pages
// Crawlers, link previews and readers without JavaScript get each page's full content: the
// page as the app renders it for a first visit, with its calls to action, links and footer.
const distPage = (route) => fs.readFileSync(path.join(DIST, route.replace(/^\//, ""), "index.html"), "utf8");
/** The words in a page's <body> (scripts and tags removed). */
const bodyWords = (html) =>
  html
    .slice(html.indexOf("<body"))
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

await test("pre-rendered: the home page and a lesson have their full content without JavaScript", async () => {
  const first = L(hello.id, 1);
  const home = distPage("/");
  for (const [want, what] of [
    [new RegExp(`<a class="btn btn-brand btn-lg" href="${BASE_PATH}${first.slice(1)}/"[^>]*>Start learning free`), "the Start learning free button"],
    [new RegExp(`href="${BASE_PATH}roadmap/"[^>]*>(?:<svg[\\s\\S]*?</svg>)?\\s*See the roadmap`), "the See the roadmap button"],
    [/<footer class="footer">/, "footer"],
    [/<main [^>]*id="main"/, "main content"],
    [/Learn Rust by <span class="hero-accent">writing real code/, "hero heading"],
    [/class="hero-lead"/, "hero text"],
  ])
    if (!want.test(home)) throw new Error("the pre-rendered home page has no " + what);
  if (bodyWords(home) < 800) throw new Error(`the pre-rendered home page has only ${bodyWords(home)} words`);
  // A lesson: its text, task, every step of its module, previous/next, breadcrumb and footer.
  const s = hello.steps[1];
  const lesson = distPage(L(hello.id, 2));
  if (!lesson.includes(`<h1>${s.title}</h1>`) && !lesson.includes(s.title.replace(/&/g, "&amp;"))) throw new Error("the lesson's title is missing");
  if (!/<footer class="footer">/.test(lesson)) throw new Error("the pre-rendered lesson has no footer");
  if (!/class="task|Your task/i.test(lesson)) throw new Error("the pre-rendered lesson has no task");
  for (const st of hello.steps) if (!lesson.includes(`href="${BASE_PATH}${stepPath(hello, st).slice(1)}/"`)) throw new Error(`the lesson doesn't link to its sibling step ${st.slug}`);
  const internal = new Set([...lesson.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]).filter((h) => h.startsWith(BASE_PATH)));
  if (internal.size < 15) throw new Error(`the pre-rendered lesson has only ${internal.size} internal links`);
  if (bodyWords(lesson) < 300) throw new Error(`the pre-rendered lesson has only ${bodyWords(lesson)} words`);
  // A project page links to the projects list and has its milestones.
  const p = content.projects[0];
  const project = distPage(`/projects/${p.id}`);
  if (!project.includes(`<nav class="crumbs" aria-label="Breadcrumb"><a href="${BASE_PATH}projects/"`)) throw new Error("the pre-rendered project page doesn't link back to the projects");
  if (!/<footer class="footer">/.test(project) || bodyWords(project) < 300) throw new Error(`the pre-rendered project page has only ${bodyWords(project)} words or no footer`);
  // Without JavaScript the page still shows them.
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  await pg.getByRole("link", { name: /Start learning free/ }).first().waitFor();
  await pg.locator("footer .footer-grid").waitFor();
  await pg.goto(BASE + L(hello.id, 2).slice(1) + "/");
  await pg.getByRole("heading", { level: 1, name: s.title }).waitFor();
  await ctx.close();
});

/** Every page in dist/, as [path, HTML]. */
const everyPage = () =>
  fs
    .readdirSync(DIST, { recursive: true })
    .filter((f) => f.endsWith(".html"))
    .map((f) => [f, fs.readFileSync(path.join(DIST, f), "utf8")]);

await test("pre-rendered: every page links to the terms, and About and the terms link to the license texts", async () => {
  const missing = everyPage().filter(([, html]) => !new RegExp(`<footer[\\s\\S]*<a href="${BASE_PATH}terms/"[^>]*>Terms and privacy</a>[\\s\\S]*</footer>`).test(html));
  if (missing.length) throw new Error(`${missing.length} pages without the link, e.g. ${missing[0][0]}`);
  const file = "licenses/npm-packages.txt";
  for (const route of ["/about", "/terms"]) if (!distPage(route).includes(`href="${BASE_PATH}${file}"`)) throw new Error(`${route} doesn't link to the license texts`);
  const text = fs.readFileSync(path.join(DIST, file), "utf8");
  for (const name of ["react", "react-router", "marked", "@codemirror/view", "lucide-react", "@fontsource-variable/inter"]) if (!text.includes(`\n${name} `)) throw new Error(`${file} has no ${name}`);
  if (!/WITHOUT WARRANTY OF ANY KIND/.test(text)) throw new Error(`${file} has no license texts`);
  // The governing law and when a change counts, which refers to the date at the top.
  if (!/Last updated: \d{1,2} \w+ \d{4}\./.test(distPage("/terms").replace(/<!-- -->/g, ""))) throw new Error("the terms have no date");
  for (const said of ["Changes apply from the &quot;Last updated&quot; date at the top, not to anything before it.", "The laws of the State of California, United States, apply to these terms"])
    if (!distPage("/terms").includes(said)) throw new Error(`the terms don't say "${said}"`);
});

await test("pre-rendered: every page has the contact address, and Cloudflare is told to leave it alone", async () => {
  const link = '<a href="mailto:contact@rustarena.app">';
  for (const [file, html] of everyPage()) {
    if (!html.slice(html.indexOf('<footer class="footer">')).includes(`${link}Contact</a>`)) throw new Error(`${file} has no Contact link in its footer`);
    // Outside the <!--email_off--> pairs, and with no pair inside another or cut short, no address is left.
    const outside = html.replace(/<!--email_off-->((?:(?!<!--\/?email_off-->)[\s\S])*)<!--\/email_off-->/g, (_, inside) => {
      if (!/^<a [^>]*>[^<]*<\/a>$/.test(inside)) throw new Error(`${file} has something other than a link between the comments: ${inside}`);
      return "";
    });
    if (/contact@|mailto:|email_off/.test(outside)) throw new Error(`${file} has an email address Cloudflare would rewrite`);
  }
  for (const [route, times] of [["/terms", 3], ["/about", 1]]) {
    const shown = distPage(route).split(`${link}contact@rustarena.app</a>`).length - 1;
    if (shown !== times) throw new Error(`${route} shows the address ${shown} times, expected ${times}`);
  }
  if (!distPage("/terms").includes('href="https://github.com/AntonyPerez0/RustArena/security/advisories/new"')) throw new Error("the terms don't link to private security reports");
  for (const said of ["Emails are deleted within 12 months after the matter is closed", "You can ask to see or delete your emails at any time."])
    if (!distPage("/terms").includes(said)) throw new Error(`the terms don't say "${said}"`);
});

await test("security policy: every page has it, and it allows exactly the page's own inline script", async () => {
  for (const [file, html] of everyPage()) {
    const [head, policy] = /<meta charset="UTF-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/.exec(html) ?? [];
    if (!policy) throw new Error(`${file} has no policy right after its charset`);
    if (/<script/.test(html.slice(0, html.indexOf(head)))) throw new Error(`${file} has a script before its policy`);
    const scripts = /script-src ([^;]*)/.exec(policy)[1].split(" ");
    const inline = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter(([, attrs = ""]) => !/\bsrc=|application\/ld\+json/.test(attrs));
    const hashes = inline.map((m) => `'sha256-${createHash("sha256").update(m[2]).digest("base64")}'`);
    const want = ["'self'", ...hashes, ...(html.includes("cloudflareinsights") ? ["https://static.cloudflareinsights.com"] : [])];
    if (scripts.join() !== want.join()) throw new Error(`${file}: script-src is ${scripts.join(" ")}, expected ${want.join(" ")}`);
    if (/\son\w+="/.test(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/>[^<]*</g, "><"))) throw new Error(`${file} has an inline event handler, which the policy blocks`);
  }
});

await test("security policy: injected handlers, inline scripts and other sites' scripts don't run", async () => {
  const before = cspReports.length;
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  let foreign = 0;
  await ctx.route("https://other.example/**", (r) => (foreign++, r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "window.__ran = 'foreign script'" })));
  const pg = await ctx.newPage();
  for (const route of ["", "playground/", L(hello.id, 1).slice(1) + "/"]) {
    await pg.goto(BASE + route);
    await pg.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = `<img src="data:," onerror="window.__ran = 'handler'">`;
      document.body.append(box);
      const inline = document.createElement("script");
      inline.textContent = "window.__ran = 'inline script'";
      const other = document.createElement("script");
      other.src = "https://other.example/x.js";
      document.body.append(inline, other);
    });
    await pg.waitForTimeout(500);
    const ran = await pg.evaluate(() => window.__ran);
    if (ran || foreign) throw new Error(`/${route}: ${ran ?? "a foreign script was fetched"}`);
  }
  const blocked = cspReports.splice(before).length;
  if (blocked < 9) throw new Error(`only ${blocked} of 9 were blocked by the policy`);
  await ctx.close();
});

await test("pre-rendered: the app replaces the page in place, with nothing doubled", async () => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  const logged = [];
  pg.on("console", (m) => m.type() === "error" && logged.push(m.text()));
  for (const route of ["", L(hello.id, 2).slice(1) + "/", "topics/", "pro/"]) {
    await pg.goto(BASE + route);
    const counts = await pg.evaluate(() => ({
      marker: document.querySelectorAll("template[data-prerendered]").length,
      header: document.querySelectorAll("header.topbar").length,
      main: document.querySelectorAll("main#main").length,
      footer: document.querySelectorAll("footer.footer").length,
      h1: document.querySelectorAll("#main h1").length,
    }));
    if (counts.marker || counts.header !== 1 || counts.main !== 1 || counts.footer !== 1 || counts.h1 !== 1) throw new Error(`/${route} after the app started: ${JSON.stringify(counts)}`);
  }
  // The app still works on the page it replaced: the header's theme button responds.
  await pg.goto(BASE);
  const before = await pg.evaluate(() => document.documentElement.dataset.theme);
  await pg.locator(".topbar-right .theme-toggle").click();
  await pg.waitForFunction((t) => document.documentElement.dataset.theme !== t, before);
  const bad = logged.filter((e) => /hydrat|did not match|Minified React error/i.test(e));
  if (bad.length) throw new Error("React errors: " + bad.join("; "));
  await ctx.close();
});

await test("pre-rendered: breadcrumbs, index pages and topic articles have structured data", async () => {
  // Hubs: a CollectionPage of what they list, and breadcrumbs.
  for (const [route, n] of [["/learn", content.modules.length], ["/topics", content.topics.length], ["/projects", content.projects.length], ["/pro", content.pro.length]]) {
    const ld = jsonLd(distPage(route));
    const coll = ld.find((j) => j["@type"] === "CollectionPage");
    if (coll?.mainEntity?.itemListElement?.length !== n) throw new Error(`${route} has no CollectionPage listing its ${n} items`);
    if (!coll.mainEntity.itemListElement.every((it) => it.url.endsWith("/"))) throw new Error(`${route}: list items without the trailing slash`);
    if (!ld.some((j) => j["@type"] === "BreadcrumbList")) throw new Error(`${route} has no BreadcrumbList`);
  }
  // A lesson: breadcrumbs Home > Learn > module > step, ending at the page itself.
  const crumbs = jsonLd(distPage(L(hello.id, 2))).find((j) => j["@type"] === "BreadcrumbList");
  const names = crumbs?.itemListElement.map((i) => i.name);
  if (JSON.stringify(names) !== JSON.stringify(["Home", "Learn", hello.title, hello.steps[1].title])) throw new Error("lesson breadcrumbs are " + JSON.stringify(names));
  if (!crumbs.itemListElement.at(-1).item.endsWith(`${L(hello.id, 2)}/`)) throw new Error("the lesson's last breadcrumb isn't the lesson");
  // A topic: TechArticle with its author and real dates.
  const t = content.topics[0];
  const art = jsonLd(distPage(`/topics/${t.slug}`)).find((j) => j["@type"] === "TechArticle");
  if (art?.author?.name !== "RustArena") throw new Error("the topic's TechArticle has no author");
  for (const k of ["datePublished", "dateModified"]) if (Number.isNaN(Date.parse(art[k] ?? ""))) throw new Error(`the topic's ${k} is ${art[k]}`);
  if (art.datePublished > art.dateModified) throw new Error("the topic was modified before it was published");
});

await test("pre-rendered: sitemap dates are when each page's HTML last changed", async () => {
  // The sitemap's <lastmod> is a git date, not the build date: the later of when a page's
  // content last changed (a lesson's module file) and when the code that renders it did (the
  // pre-renderer, index.html, the app's shell and the page's component, with what they import).
  // A file with uncommitted changes counts as changed today.
  const sitemap = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  const mods = sitemap.match(/<lastmod>[^<]+<\/lastmod>/g) ?? [];
  if (mods.length !== (sitemap.match(/<loc>/g) ?? []).length) throw new Error("some sitemap URLs have no <lastmod>");
  const file = fs.readdirSync("content/lessons").find((f) => fs.readFileSync(path.join("content/lessons", f), "utf8").match(/^id: (.+)$/m)?.[1].trim() === hello.id);
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", env: { ...process.env, TZ: "UTC" } }).trim();
  const today = new Date().toISOString().slice(0, 10);
  const dated = (files) => (git("status", "--porcelain", "--", ...files) !== "" ? today : git("log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d", "--", ...files));
  const lessonOf = (route) => new RegExp(`<loc>[^<]*${route}/</loc><lastmod>([^<]+)</lastmod>`).exec(sitemap)?.[1];
  const contentDate = dated([`content/lessons/${file}`]);
  const code = renderSources(".")("scripts/prerender.mjs", "index.html", "src/entry-server.tsx", "src/pages/StepPage.tsx");
  if (!code.includes("src/App.tsx") || !code.includes("src/components/Markdown.tsx")) throw new Error("the lesson's render code misses App.tsx or Markdown.tsx: " + code.join(", "));
  const codeDate = dated(code);
  const want = contentDate > codeDate ? contentDate : codeDate;
  const got = lessonOf(L(hello.id, 2));
  if (got !== want) throw new Error(`the lesson's <lastmod> is ${got}; its content last changed on ${contentDate} and its render code on ${codeDate}`);
  // Never later than the newest commit (or today, for uncommitted changes): not the build clock.
  const newest = git("status", "--porcelain") !== "" ? today : git("log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d");
  const late = mods.map((m) => m.slice(9, -10)).filter((d) => d > newest);
  if (late.length) throw new Error(`sitemap dates after the newest commit (${newest}): ${late[0]}`);
});

await test("pre-rendered: the curriculum links every module's lessons, closed modules too", async () => {
  // Crawlers find every lesson from /learn/: each module's list is real links in the HTML, even
  // the modules a first visit sees closed (hidden, not left out).
  const html = distPage("/learn");
  for (const m of content.modules) {
    const body = new RegExp(`<div class="module-body" id="module-${m.id}"( hidden="")?>([\\s\\S]*?)</ol>`).exec(html);
    if (!body) throw new Error(`/learn/ has no lesson list for ${m.id}`);
    for (const st of m.steps) if (!body[2].includes(`href="${BASE_PATH}${stepPath(m, st).slice(1)}/"`)) throw new Error(`/learn/ doesn't link ${m.id}'s step ${st.slug}`);
    if (m !== hello && !body[1]) throw new Error(`${m.id} isn't closed on a first visit`);
  }
  // For people it's still an accordion: closed modules show only their heading; one opens on click.
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "learn/");
  const later = content.modules[2];
  const head = pg.locator(`button[aria-controls="module-${later.id}"]`);
  const firstLink = pg.locator(`#module-${later.id} a`).first();
  await head.waitFor();
  if ((await head.getAttribute("aria-expanded")) !== "false" || (await firstLink.isVisible())) throw new Error(`${later.id} isn't shown closed`);
  await head.click();
  await firstLink.waitFor({ state: "visible" });
  if ((await head.getAttribute("aria-expanded")) !== "true") throw new Error(`${later.id} opened but doesn't say so`);
  if (await pg.locator(`#module-${hello.id} a`).first().isVisible()) throw new Error("opening a module didn't close the other");
  await head.click();
  await firstLink.waitFor({ state: "hidden" });
  await ctx.close();
});

await test("symbol bar buttons are named by what they show", async () => {
  const lesson = distPage(L(hello.id, 1));
  const keys = [...lesson.matchAll(/<button type="button" class="symkey" aria-label="([^"]*)">([^<]*)<\/button>/g)];
  if (keys.length < 10) throw new Error(`only ${keys.length} symbol keys in the pre-rendered lesson`);
  const unescape = (x) => x.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const [, label, text] of keys) if (!unescape(label).startsWith(unescape(text))) throw new Error(`the "${unescape(text)}" key is named "${unescape(label)}"`);
});

// ---------------------------------------------------------------- the terms, before a first run
// Visitors who haven't accepted the terms (`agreed: false`): nothing may be sent to a runner, look
// like it's running or be counted before they choose "I agree".

/** A page of a visitor who hasn't answered yet, with the programs its browser sent to a runner in `sent`. */
async function firstVisit({ state, answer, ...opts } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: "block", ...opts, agreed: false });
  if (state) await seed(ctx, state);
  if (answer) await saveAgreement(ctx, answer);
  const sent = [];
  ctx.on("request", (r) => r.method() === "POST" && sent.push(r.url()));
  return { ctx, sent, pg: await ctx.newPage() };
}
const question = (pg) => pg.getByRole("dialog", { name: "Before you run code" });
const agree = (pg) => question(pg).getByRole("button", { name: "I agree" }).click();
/** Everything this browser saved: progress, tries, streaks, stats, settings and code. */
const marks = async (pg) => {
  await pg.waitForTimeout(400); // progress is saved after a short wait
  return pg.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
};
/** The question is open once, and nothing has been sent or says it's running. */
async function nothingYet(pg, sent, where) {
  await question(pg).waitFor();
  if ((await pg.locator("dialog").count()) !== 1) throw new Error(`${where}: more than one question`);
  if (sent.length) throw new Error(`${where}: sent before "I agree": ${sent.join(", ")}`);
  const busy = await pg.evaluate(() => /Running|Compiling|Checking/.exec([...document.querySelectorAll('.pill, .actions button, [role="status"]')].map((s) => s.textContent).join(" "))?.[0]);
  if (busy) throw new Error(`${where}: the page says "${busy}" before "I agree"`);
}
/**
 * One kind of run, for a visitor who hasn't answered: `run` starts it, `ran` waits for its result.
 * "Not now" and Escape leave no mark and say nothing, and it asks again; one "I agree" runs it
 * without a second click; after a reload it runs without asking.
 */
async function asksOnce(where, { pg, sent }, { run, ran, unchanged = async () => {}, again = run }) {
  const before = await marks(pg);
  for (const no of [() => question(pg).getByRole("button", { name: "Not now" }).click(), () => pg.keyboard.press("Escape"), () => question(pg).getByRole("button", { name: "Not now" }).click()]) {
    await run();
    await nothingYet(pg, sent, where);
    await no();
    await question(pg).waitFor({ state: "detached" });
    const after = await marks(pg);
    if (after !== before) throw new Error(`${where}: saying no changed what is saved:\n${before}\n${after}`);
    if (sent.length) throw new Error(`${where}: sent after saying no: ${sent.join(", ")}`);
    if (await pg.locator(".results, .runner-problem, .banner, .pill-error, .pill-loading").count()) throw new Error(`${where}: saying no shows a result or an error`);
    await unchanged();
  }
  await run();
  await nothingYet(pg, sent, where);
  await agree(pg);
  await question(pg).waitFor({ state: "detached" });
  await ran();
  if (!sent.length) throw new Error(`${where}: it ran, but the test saw no request`);
  const saved = JSON.parse(await pg.evaluate((k) => localStorage.getItem(k), AGREEMENT_KEY));
  if (saved.version !== TERMS_VERSION || Number.isNaN(Date.parse(saved.date))) throw new Error(`${where}: saved ${JSON.stringify(saved)}`);
  if (!again) return;
  await pg.waitForTimeout(300);
  await pg.reload();
  await again();
  await ran();
  if (await question(pg).count()) throw new Error(`${where}: asked again after a reload`);
}
/** A solved step opens at its next challenge, so go back to the first one to check it again. */
const checkFirst = (pg) => async () => {
  const tab = pg.getByRole("button", { name: /^Challenge 1/ });
  if (await tab.count()) await tab.click();
  await pg.getByRole("button", { name: /^Check/ }).click();
};
/** The solution can be shown after three tries. */
const hiddenSolution = (pg) => async () => {
  if (await pg.getByRole("button", { name: "Show solution" }).count()) throw new Error("saying no counted as a try");
};

await test("the terms: no page asks by itself, and answers checked in the page need no question", async () => {
  const { ctx, pg, sent } = await firstVisit();
  for (const r of ["/", codeStep.path, "/deathmatch", "/playground", "/settings"]) {
    await pg.goto(BASE + r.slice(1));
    await pg.locator("#main h1").first().waitFor();
    await pg.waitForTimeout(200);
    if (await pg.locator("dialog").count()) throw new Error(`${r} asks when it opens`);
  }
  await pg.goto(BASE + "daily");
  await answerRep(pg);
  await pg.getByText("Solved", { exact: true }).waitFor();
  await pg.goto(BASE + "placement");
  await pg.getByRole("button", { name: "Start the quiz" }).click();
  await answerRep(pg, content.placement);
  await pg.getByRole("heading", { name: "Question 2 of" }).waitFor();
  if ((await pg.locator("dialog").count()) || sent.length) throw new Error("a quiz answer asked or sent something");
  await ctx.close();
  const asked = everyPage().filter(([, html]) => html.includes("Before you run code"));
  if (asked.length) throw new Error("pre-rendered into " + asked[0][0]);
});

await test("the terms: asked before a lesson's first check, by its button and in its blanks", async () => {
  const v = await firstVisit();
  const { pg } = v;
  await pg.goto(BASE + codeStep.path.slice(1));
  await setEditor(codeStep.s.solution, pg);
  const run = () => pg.getByRole("button", { name: /^Check/ }).click();
  await asksOnce("a lesson", v, { run, ran: () => passed(pg), unchanged: hiddenSolution(pg), again: checkFirst(pg) });
  await v.ctx.close();
  const f = await firstVisit();
  await f.pg.goto(BASE + fillStep.path.slice(1));
  const answers = parseTemplate(fillStep.s.seed).blanks.map((b) => b.answer);
  for (let i = 0; i < answers.length; i++) await f.pg.locator("input.blank").nth(i).fill(answers[i]);
  await asksOnce("a fill-in lesson", f, { run: () => f.pg.locator("input.blank").last().press("Enter"), ran: () => passed(f.pg), unchanged: hiddenSolution(f.pg), again: checkFirst(f.pg) });
  await f.ctx.close();
});

await test("the terms: asked before running a lesson's program with your own input", async () => {
  const v = await firstVisit();
  const { pg } = v;
  await pg.goto(BASE + stdinStep.path.slice(1));
  await setEditor(stdinStep.s.solution, pg);
  const run = async () => {
    if (!(await pg.locator("#stdin").count())) await pg.getByRole("button", { name: "Run with my input" }).click();
    await pg.getByRole("button", { name: "Run", exact: true }).click();
  };
  await asksOnce("own input", v, { run, ran: () => pg.locator(".freerun .console").waitFor({ timeout: 120000 }) });
  await v.ctx.close();
});

if (testStep)
  await test("the terms: asked before cargo test runs the learner's own tests", async () => {
    const v = await firstVisit();
    await v.pg.goto(BASE + testStep.path.slice(1));
    await setEditor(testStep.s.solution, v.pg);
    await asksOnce("own tests", v, { run: () => v.pg.getByRole("button", { name: /^Check/ }).click(), ran: () => passed(v.pg), unchanged: hiddenSolution(v.pg), again: checkFirst(v.pg) });
    await v.ctx.close();
  });

await test("the terms: asked before a project milestone's first check", async () => {
  const v = await firstVisit();
  const p = content.projects[0];
  await v.pg.goto(`${BASE}projects/${p.id}`);
  await setEditor(p.milestones[0].solution, v.pg);
  await asksOnce("a project", v, { run: () => v.pg.getByRole("button", { name: /^Check milestone/ }).click(), ran: () => passed(v.pg), unchanged: hiddenSolution(v.pg) });
  await v.ctx.close();
});

await test("the terms: a Deathmatch boss rep asks without costing a shot, the run or time on the clock", async () => {
  const v = await firstVisit({ state: { settings: { sound: false, unlockAll: true, topics: null, boss: true, keys: true } } });
  const { pg } = v;
  await pg.goto(BASE + "deathmatch");
  await pg.getByRole("button", { name: /^Casual/ }).click();
  // Quick reps are checked in the page: they don't ask.
  while (!(await pg.locator(".rep-boss").count())) {
    await answerRep(pg);
    if (await question(pg).count()) throw new Error("a quick rep asked");
    await pg.waitForTimeout(80);
  }
  const shown = Date.now();
  const id = await pg.locator(".rep-boss").getAttribute("data-drill");
  await setEditor(content.drills.find((d) => d.id === id).exercise.solution, pg);
  let asking = 0;
  await asksOnce("a boss rep", v, {
    run: async () => {
      await pg.getByRole("button", { name: /^Fire/ }).click();
      await question(pg).waitFor();
      const from = Date.now();
      await pg.waitForTimeout(1500);
      asking += Date.now() - from;
    },
    unchanged: async () => {
      await pg.locator(".boss-banner", { hasText: "3 shots left" }).waitFor();
      if ((await pg.locator(".hud-n").innerText()) !== "7") throw new Error("the streak changed");
    },
    ran: () => pg.locator(".kf").nth(5).waitFor().then(() => pg.waitForFunction(() => document.querySelector(".hud-n")?.textContent === "8", null, { timeout: 240000 })),
    again: null,
  });
  const clock = parseFloat(await pg.locator(".kf-time").first().innerText()) * 1000;
  const most = Date.now() - shown - asking + 200;
  if (clock > most) throw new Error(`the rep took ${clock} ms on the clock; without the question it was at most ${most}`);
  await v.ctx.close();
});

await test("the terms: asked before the Playground's first run, with Run and with Ctrl+Enter", async () => {
  const v = await firstVisit();
  const { pg } = v;
  await pg.goto(BASE + "playground");
  await setEditor('fn main() {\n    println!("first run");\n}\n', pg);
  let n = 0;
  await asksOnce("the Playground", v, {
    run: async () => (n++ % 2 ? pg.getByRole("button", { name: /^Run/ }).click() : pg.locator(".cm-content").press("Control+Enter")),
    ran: () => pg.locator(".playground .console", { hasText: "first run" }).waitFor({ timeout: 120000 }),
  });
  await v.ctx.close();
});

await test("the terms: asked before a shared program runs, and before the question about the learner's own runner", async () => {
  const link = shareLink({ code: 'fn main() {\n    println!("from a link");\n}\n' });
  const ran = (pg) => () => pg.locator(".playground .console", { hasText: "from a link" }).waitFor({ timeout: 120000 });
  const v = await firstVisit();
  await v.pg.goto(link);
  await v.pg.locator(".shared-notice").waitFor();
  await asksOnce("a shared program", v, { run: () => v.pg.getByRole("button", { name: /^Run/ }).click(), ran: ran(v.pg) });
  await v.ctx.close();
  const own = await firstVisit({ state: { settings: { runnerUrl: RUNNER } } });
  const asked = [];
  own.pg.on("dialog", (d) => (asked.push(d.message()), d.accept()));
  await own.pg.goto(link);
  await own.pg.locator(".shared-notice").waitFor();
  const run = () => own.pg.getByRole("button", { name: /^Run/ }).click();
  await run();
  await question(own.pg).getByText(`Your code is sent to ${new URL(RUNNER).host}, the runner you chose in Settings, to be compiled and run.`).waitFor();
  await question(own.pg).getByRole("button", { name: "Not now" }).click();
  await own.pg.waitForTimeout(300);
  if (asked.length || own.sent.length) throw new Error("after Not now it went on to the next question, or ran");
  await run();
  await agree(own.pg);
  await ran(own.pg)();
  if (asked.length !== 1 || !/came from a link/.test(asked[0])) throw new Error("the own runner's questions: " + JSON.stringify(asked));
  await own.ctx.close();
});

await test("the terms: asked before Settings sends its test program to the runner", async () => {
  const v = await firstVisit();
  await v.pg.goto(BASE + "settings");
  await asksOnce("the connection test", v, {
    run: () => v.pg.getByRole("button", { name: "Test the connection" }).click(),
    unchanged: async () => {
      const said = (await v.pg.locator('#runner [role="status"]').textContent())?.trim();
      if (said) throw new Error("Not now left the message: " + said);
    },
    ran: () => v.pg.getByText(/It works: compiled and ran/).waitFor({ timeout: 120000 }),
  });
  await v.ctx.close();
});

await test("the terms: what the question says, its link and its keys", async () => {
  const { ctx, pg, sent } = await firstVisit();
  await pg.goto(BASE + "playground");
  const editor = pg.locator(".cm-content");
  await editor.press("Control+Enter");
  const q = question(pg);
  await q.waitFor();
  const said = (await q.innerText()).replace(/\s+/g, " ");
  for (const line of [
    "You are responsible for the code you run and for what it does.",
    "Don't use RustArena to attack, harm or deceive anyone, or to break the law.",
    "RustArena comes without warranty, and its author's liability is limited as far as the law allows.",
    "Your code is sent to the Rust Playground to be compiled and run.",
    'By choosing "I agree", you accept the Terms',
  ])
    if (!said.includes(line)) throw new Error(`the question doesn't say "${line}": ${said}`);
  // The focus is in the dialog but on no button, so a held Ctrl+Enter answers nothing.
  const focus = () => pg.evaluate(() => (document.activeElement?.matches("dialog") ? "dialog" : document.activeElement?.closest("dialog") ? document.activeElement.textContent.trim() : "outside"));
  if ((await focus()) !== "dialog") throw new Error("the focus is on " + (await focus()));
  for (const key of ["Control+Enter", "Enter", "Space"]) await pg.keyboard.press(key);
  if (!(await q.isVisible()) || sent.length) throw new Error("a key pressed on the dialog itself answered");
  // The terms open in a new tab, so the program here stays.
  await pg.keyboard.press("Tab");
  if (!/^Terms/.test(await focus())) throw new Error("the first Tab stop is " + (await focus()));
  const [terms] = await Promise.all([ctx.waitForEvent("page"), pg.keyboard.press("Enter")]);
  await terms.getByRole("heading", { name: "Terms and privacy", level: 1 }).waitFor();
  if (new URL(terms.url()).pathname !== `${BASE_PATH}terms/`) throw new Error("the link opens " + terms.url());
  await terms.close();
  if (!(await q.isVisible())) throw new Error("opening the terms closed the question");
  // Escape gives the focus back to the editor, and the keyboard alone can accept and run.
  await pg.keyboard.press("Escape");
  await q.waitFor({ state: "detached" });
  if (!(await editor.evaluate((e) => e === document.activeElement))) throw new Error("Escape didn't give the focus back to the editor");
  await pg.keyboard.press("Control+Enter");
  await q.waitFor();
  await pg.keyboard.press("Tab");
  await pg.keyboard.press("Tab");
  if ((await focus()) !== "I agree") throw new Error("the second Tab stop is " + (await focus()));
  await pg.keyboard.press("Enter");
  await pg.locator(".playground .console", { hasText: "Hello, Ferris!" }).waitFor({ timeout: 120000 });
  if (!(await editor.evaluate((e) => e === document.activeElement))) throw new Error("accepting didn't give the focus back to the editor");
  if (sent.length !== 1) throw new Error(`one answer sent ${sent.length} programs`);
  await ctx.close();
});

await test("the terms: quick clicks and two tabs give one question and one run", async () => {
  const { ctx, pg } = await firstVisit();
  // A runner that fails, so no answer is kept and every run is a request.
  await ctx.unroute(/^https:\/\/play\.rust-lang\.org\/(execute|evaluate\.json)$/);
  let runs = 0;
  await ctx.route(/play\.rust-lang\.org/, (r) => (runs++, r.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, body: "" })));
  await ctx.route(/play\.rust-lang\.org/, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }) : r.fallback()));
  await pg.goto(BASE + "playground");
  const run = pg.getByRole("button", { name: /^Run/ });
  await run.waitFor();
  await run.evaluate((b) => (b.click(), b.click(), b.click()));
  await question(pg).waitFor();
  if ((await pg.locator("dialog").count()) !== 1) throw new Error("clicks stacked the question");
  // A double-click on Run whose second click lands on "I agree" isn't an answer.
  const at = await question(pg).getByRole("button", { name: "I agree" }).boundingBox();
  await pg.keyboard.press("Escape");
  await question(pg).waitFor({ state: "detached" });
  await pg.evaluate(({ x, y, width, height }) => {
    const b = [...document.querySelectorAll("button")].find((x) => /^Run/.test(x.textContent.trim()));
    b.dataset.style = b.style.cssText;
    b.style.cssText = `position:fixed;z-index:99;left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  }, at);
  await pg.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
  await question(pg).waitFor();
  await pg.waitForTimeout(300);
  if (!(await question(pg).isVisible()) || (await pg.evaluate((k) => localStorage.getItem(k), AGREEMENT_KEY)) || runs) throw new Error("a double-click on Run accepted the terms");
  // Another tab accepts while this one still asks: this one runs nothing by itself, and doesn't ask again.
  const other = await ctx.newPage();
  await other.goto(BASE + "playground");
  await other.getByRole("button", { name: /^Run/ }).click();
  await agree(other);
  await other.locator(".runner-problem").waitFor();
  if (runs !== 1) throw new Error(`the other tab's answer started ${runs} runs`);
  if ((await pg.locator("dialog").count()) !== 1) throw new Error("this tab doesn't show one question");
  await question(pg).getByRole("button", { name: "Not now" }).click();
  await question(pg).waitFor({ state: "detached" });
  await run.click();
  await pg.locator(".runner-problem").waitFor();
  if (await question(pg).count()) throw new Error("this tab asks although the other one accepted");
  if (runs !== 2) throw new Error(`expected one run in each tab, got ${runs}`);
  await other.close();
  await ctx.close();
  // And a real double-click on "I agree" itself starts one run.
  const twice = await firstVisit();
  await twice.ctx.unroute(/^https:\/\/play\.rust-lang\.org\/(execute|evaluate\.json)$/);
  let n = 0;
  await twice.ctx.route(/play\.rust-lang\.org/, (r) => (n += r.request().method() === "POST", r.fulfill({ status: r.request().method() === "POST" ? 500 : 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: "" })));
  await twice.pg.goto(BASE + "playground");
  await twice.pg.getByRole("button", { name: /^Run/ }).click();
  const b = await question(twice.pg).getByRole("button", { name: "I agree" }).boundingBox();
  await twice.pg.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
  await twice.pg.locator(".runner-problem").waitFor();
  if (n !== 1) throw new Error(`a double-click on I agree started ${n} runs`);
  await twice.ctx.close();
});

await test("the terms: an older version or a damaged answer asks again, and going back to another page is Not now", async () => {
  for (const answer of [{ version: TERMS_VERSION - 1, date: "2026-12-27T00:00:00.000Z" }, "{damaged"]) {
    const { ctx, pg, sent } = await firstVisit({ answer });
    await pg.goto(BASE + "about/");
    await pg.locator("#main-nav").getByRole("link", { name: "Playground" }).click();
    await pg.getByRole("button", { name: /^Run/ }).click();
    await nothingYet(pg, sent, "an answer that doesn't count");
    await pg.goBack();
    await pg.getByRole("heading", { name: "About RustArena", level: 1 }).waitFor();
    await question(pg).waitFor({ state: "detached" });
    const focused = await pg.evaluate(() => document.activeElement?.tagName);
    if (focused !== "H1") throw new Error("after going back the focus is on " + focused);
    await pg.waitForTimeout(300);
    if (sent.length) throw new Error("going back ran the program");
    await ctx.close();
  }
});

await test("the terms: with storage blocked, the answer counts until the page closes", async () => {
  const { ctx, pg, sent } = await firstVisit();
  await ctx.addInitScript(() => {
    Storage.prototype.setItem = Storage.prototype.getItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await pg.goto(BASE + "playground");
  const run = () => pg.getByRole("button", { name: /^Run/ }).click();
  await run();
  await agree(pg);
  await pg.locator(".playground .console", { hasText: "Hello, Ferris!" }).waitFor({ timeout: 120000 });
  await setEditor('fn main() {\n    println!("second run");\n}\n', pg);
  await run();
  await pg.locator(".playground .console", { hasText: "second run" }).waitFor({ timeout: 120000 });
  if (sent.length !== 2) throw new Error(`sent ${sent.length} programs`);
  await pg.reload();
  await run();
  await question(pg).waitFor();
  await ctx.close();
});

await test("the terms: the question passes axe and fits a 320px screen, in both themes and with the largest text", async () => {
  for (const colorScheme of ["dark", "light"])
    for (const [width, height, textScale] of [[1360, 900, 1], [320, 640, 1], [320, 480, 1.4]]) {
      const where = `${colorScheme}, ${width}px, text ${textScale}`;
      const { ctx, pg } = await firstVisit({ viewport: { width, height }, colorScheme, state: { settings: { textScale } } });
      await pg.goto(BASE + codeStep.path.slice(1));
      await pg.getByRole("button", { name: /^Check/ }).click();
      await question(pg).waitFor();
      if ((await pg.evaluate(() => document.documentElement.dataset.theme)) !== colorScheme) throw new Error(where + ": wrong theme");
      if (await question(pg).evaluate((d) => d.scrollTop)) throw new Error(where + ": it doesn't open at its top");
      await axe(`the question about the terms, ${where}`, pg);
      const fit = await question(pg).evaluate((d) => {
        const box = d.getBoundingClientRect();
        const targets = [...d.querySelectorAll("a, button")].map((t) => t.getBoundingClientRect());
        return {
          inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
          sideways: d.scrollWidth - d.clientWidth,
          small: targets.filter((t) => t.height < 24 || t.width < 24).length,
        };
      });
      if (!fit.inside || fit.sideways > 0 || fit.small) throw new Error(`${where}: ${JSON.stringify(fit)}`);
      if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `terms-question-${colorScheme}-${width}-${textScale}.png`) });
      await agree(pg); // reachable by scrolling when the text is long
      await question(pg).waitFor({ state: "detached" });
      await ctx.close();
    }
});

await test("the terms: asked offline too, and accepting them still says why the code can't run", async () => {
  const { ctx, pg } = await firstVisit({ serviceWorkers: "allow", viewport: { width: 390, height: 844 } });
  await pg.goto(BASE + "playground");
  await pg.evaluate(() => navigator.serviceWorker.ready);
  await pg.waitForTimeout(1000);
  await ctx.setOffline(true);
  await ctx.route(/play\.rust-lang\.org/, (r) => r.abort("internetdisconnected"));
  await pg.reload();
  await pg.getByRole("button", { name: /^Run/ }).click();
  await agree(pg);
  await pg.locator(".runner-problem").waitFor({ timeout: 60000 });
  await pg.reload();
  await pg.getByRole("button", { name: /^Run/ }).click();
  await pg.locator(".runner-problem").waitFor({ timeout: 60000 });
  if (await question(pg).count()) throw new Error("asked again");
  await ctx.close();
});

await test("the terms: the page says a first run asks, and that the answer is saved here", async () => {
  const text = distPage("/terms").replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
  for (const said of ["Last updated: 27 December 2026.", "By using it you agree to these terms. Before your first run of code here, the site also asks you to accept them. If you don't agree with them, please don't use the site.", "along with whether you accepted the terms, and when"])
    if (!text.includes(said)) throw new Error(`the terms don't say "${said}"`);
});

await a11yCtx.close();

// Last: every page and feature the tests above used (theme, editor, runs, sync, QR code, share image...).
await test("security policy: nothing the site does itself is blocked", async () => {
  if (cspReports.length) throw new Error(`${cspReports.length} blocked, e.g. ${cspReports[0]}`);
});

const realErrors = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
if (realErrors.length) {
  console.log("\nBrowser errors:\n  " + realErrors.join("\n  "));
}
console.log(`\n${runnerCalls} programs compiled and run by the local runner`);
await browser.close();
server.close();
runner.kill();
console.log(failures ? `\n${failures} e2e failure(s)` : "\nall e2e checks passed");
process.exit(failures ? 1 : 0);
