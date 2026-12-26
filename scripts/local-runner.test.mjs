// Tests of who the local runner (scripts/local-runner.mjs) answers: RustArena's own pages and
// tools that aren't browsers, never another site. The compiler is replaced by a stand-in.
// Run: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRunner } from "./local-runner.mjs";

const JSON_TYPE = { "Content-Type": "application/json" };

/** Starts a runner, sends it requests with `ask`, and says how many programs it ran. */
async function withRunner(options, fn) {
  let ran = 0;
  const server = createRunner({ ...options, execute: async ({ code }) => (ran++, { success: true, exitDetail: "", stdout: `ran ${code}`, stderr: "" }) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  // http.request, not fetch: fetch doesn't let a test choose Host or Origin.
  const ask = (headers, { method = "POST", path = "/execute", body = JSON.stringify({ code: "x" }) } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port: server.address().port, method, path, headers }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on("error", reject);
      req.end(method === "POST" ? body : undefined);
    });
  try {
    await fn(ask, () => ran);
  } finally {
    server.close();
  }
}

test("runs code for the site, the dev and preview servers, and tools that send no Origin", async () => {
  await withRunner({}, async (ask, ran) => {
    for (const origin of ["https://rustarena.app", "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173"]) {
      const res = await ask({ ...JSON_TYPE, Origin: origin });
      assert.equal(res.status, 200, origin);
      assert.equal(JSON.parse(res.text).stdout, "ran x");
      assert.equal(res.headers["access-control-allow-origin"], origin);
      assert.match(res.headers.vary, /\bOrigin\b/);
    }
    const tool = await ask({ "Content-Type": "application/json; charset=utf-8" });
    assert.equal(tool.status, 200);
    assert.equal(tool.headers["access-control-allow-origin"], undefined);
    assert.equal((await ask({ ...JSON_TYPE, Host: "localhost:8787" }, { path: "/evaluate.json" })).status, 200);
    assert.equal(ran(), 7);
  });
});

test("refuses other sites, before and after a preflight, and runs nothing", async () => {
  await withRunner({}, async (ask, ran) => {
    for (const origin of ["https://other.example", "null", "http://rustarena.app", "https://rustarena.app.other.example", "https://rustarena.app:8443", "http://localhost:3000"]) {
      for (const method of ["POST", "OPTIONS", "GET"]) {
        const res = await ask({ ...JSON_TYPE, Origin: origin }, { method, path: method === "GET" ? "/" : "/execute" });
        assert.equal(res.status, 403, `${method} from ${origin}`);
        assert.equal(res.headers["access-control-allow-origin"], undefined);
      }
    }
    assert.equal(ran(), 0);
  });
});

test("refuses other host names, and code that isn't sent as JSON", async () => {
  await withRunner({}, async (ask, ran) => {
    for (const host of ["other.example", "other.example:8787", "localhost.other.example"]) assert.equal((await ask({ ...JSON_TYPE, Host: host })).status, 403, host);
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "text/plain; application/json", "application/jsonx"])
      assert.equal((await ask({ "Content-Type": type, Origin: "https://rustarena.app" })).status, 415, type);
    assert.equal((await ask({})).status, 415);
    assert.equal(ran(), 0);
  });
});

test("answers the browser's preflight for the site, private network access included", async () => {
  await withRunner({}, async (ask) => {
    const preflight = { Origin: "https://rustarena.app", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" };
    const plain = await ask(preflight, { method: "OPTIONS" });
    assert.equal(plain.status, 204);
    assert.equal(plain.headers["access-control-allow-origin"], "https://rustarena.app");
    assert.match(plain.headers["access-control-allow-headers"], /content-type/i);
    assert.equal(plain.headers["access-control-allow-private-network"], undefined);
    const ask2 = { ...preflight, "Access-Control-Request-Private-Network": "true" };
    assert.equal((await ask(ask2, { method: "OPTIONS" })).headers["access-control-allow-private-network"], "true");
    const other = await ask({ ...ask2, Origin: "https://other.example" }, { method: "OPTIONS" });
    assert.equal(other.headers["access-control-allow-private-network"], undefined);
  });
});

test("ALLOW_ORIGIN and ALLOW_HOST add a school's own site and server", async () => {
  await withRunner({ allowOrigin: "https://rust.school.example/, http://localhost:4789", allowHost: "runner.school.example" }, async (ask) => {
    for (const origin of ["https://rust.school.example", "http://localhost:4789", "https://rustarena.app"])
      assert.equal((await ask({ ...JSON_TYPE, Origin: origin, Host: "runner.school.example:8787" })).status, 200, origin);
    assert.equal((await ask({ ...JSON_TYPE, Origin: "https://other.example", Host: "runner.school.example" })).status, 403);
  });
});
