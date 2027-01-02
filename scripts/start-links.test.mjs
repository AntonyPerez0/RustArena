// Tests of the links that start a lesson (firstStepPath in src/content/index.ts): an id that no
// module has falls back to /learn, so a stale id would go unnoticed.
// Run: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { loadContent } from "./load-content.mjs";

const content = loadContent();
const ids = new Set(content.modules.map((m) => m.id));

test("the start from lesson 1 buttons open the first step of the first module", async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    base: "/",
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { render } = await vite.ssrLoadModule("/src/entry-server.tsx");
  const [first] = content.modules;
  for (const [route, label] of [
    ["/deathmatch", "Start lesson 1"],
    ["/placement", "start from lesson 1"],
  ]) {
    const link = [...(await render(route)).matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>(.*?)<\/a>/gs)].find((m) => m[2].includes(label));
    assert.ok(link, `${route} has no "${label}" link`);
    assert.equal(link[1].replace(/\/$/, ""), `/learn/${first.id}/${first.steps[0].slug}`, route);
  }
});

test("every module id the pages pass to firstStepPath exists", () => {
  const dir = new URL("../src/pages/", import.meta.url);
  const calls = fs.readdirSync(dir).flatMap((file) => [...fs.readFileSync(new URL(file, dir), "utf8").matchAll(/\bfirstStepPath\(\s*([^)]*)/g)].map((m) => ({ file, arg: m[1] })));
  assert.ok(calls.length, "found no firstStepPath calls in src/pages");
  for (const { file, arg } of calls) {
    const literal = arg.match(/^["'`]([^"'`]*)["'`]/);
    if (literal) assert.ok(ids.has(literal[1]), `${file}: no module "${literal[1]}"`);
  }
  // Ids that come from the content: the topic pages' lesson links.
  for (const topic of content.topics) for (const id of topic.modules) assert.ok(ids.has(id), `topic ${topic.slug}: no module "${id}"`);
});
