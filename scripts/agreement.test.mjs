// Tests of the one-time question before code first runs (src/lib/agreement.ts): when it's asked,
// what is saved, that nothing is sent to the runner without a yes (src/runner/client.ts), and that
// the answer never leaves the browser with the learner's progress (src/lib/sync.ts).
// Run: npm run test:unit
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { AGREEMENT_KEY, TERMS_VERSION, accepts } from "../src/lib/agreement.ts";
import { MAX_TRANSFER_BYTES, unpackText } from "../src/lib/pack.ts";

const DATE = "2026-12-27T10:00:00.000Z";
const yes = (version = TERMS_VERSION) => JSON.stringify({ version, date: DATE });

/** A browser's storage. `blocked`: every use throws, as when the visitor blocks site data. */
function storage(saved = {}, blocked = false) {
  const items = new Map(Object.entries(saved));
  const use = (fn) => (...args) => {
    if (blocked) throw new Error("storage is blocked");
    return fn(...args);
  };
  return { items, getItem: use((k) => items.get(k) ?? null), setItem: use((k, v) => void items.set(k, String(v))), removeItem: use((k) => void items.delete(k)) };
}

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

/** The site's modules as a newly opened page has them. `version`: with TERMS_VERSION raised to this. */
async function openPage(store, { version } = {}) {
  globalThis.localStorage = store;
  globalThis.location = new URL("https://rustarena.app/profile/");
  const raise = {
    name: "raise-terms-version",
    transform(code, id) {
      if (!version || !id.endsWith("/src/lib/agreement.ts")) return;
      const raised = code.replace(/TERMS_VERSION = \d+/, `TERMS_VERSION = ${version}`);
      assert.notEqual(raised, code);
      return raised;
    },
  };
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [raise],
  });
  servers.push(server);
  const load = (file) => server.ssrLoadModule(file);
  return { agreement: await load("/src/lib/agreement.ts"), client: await load("/src/runner/client.ts"), store: await load("/src/state/store.ts"), sync: await load("/src/lib/sync.ts") };
}

/** Lets everything that is ready to happen happen. */
const settled = () => new Promise((r) => setTimeout(r, 20));

/** Answers every request like the runner would, and keeps what was sent. */
function fakeRunner(t) {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url: String(url), body: String(init?.body ?? "") });
    return Response.json({ success: true, stdout: "running 0 tests", stderr: "" });
  });
  return sent;
}

test("a saved answer counts for its version of the terms and older ones", () => {
  assert.equal(accepts(yes()), true);
  assert.equal(accepts(yes(TERMS_VERSION + 1)), true);
  assert.equal(accepts(yes(TERMS_VERSION - 1)), false);
  assert.equal(accepts(yes(), TERMS_VERSION + 1), false);
});

test("anything damaged is no answer", () => {
  const damaged = [
    null, "", "yes", "true", "1", "null", "[]", "{}", "{", '"1"',
    JSON.stringify({ version: TERMS_VERSION }),
    JSON.stringify({ date: DATE }),
    JSON.stringify({ version: String(TERMS_VERSION), date: DATE }),
    JSON.stringify({ version: TERMS_VERSION + 0.5, date: DATE }),
    JSON.stringify({ version: true, date: DATE }),
    JSON.stringify({ version: TERMS_VERSION, date: "someday" }),
    JSON.stringify({ version: TERMS_VERSION, date: 5 }),
    `{"version":1e999,"date":"${DATE}"}`,
  ];
  for (const saved of damaged) assert.equal(accepts(saved), false, String(saved));
});

test("asks once: a yes is saved with its version and date, and the next page doesn't ask", async () => {
  const store = storage();
  const { agreement } = await openPage(store);
  const answer = agreement.askToAgree();
  assert.equal(agreement.isAsking(), true);
  const before = Date.now();
  agreement.answerAgreement(true);
  assert.equal(await answer, true);
  assert.equal(agreement.isAsking(), false);
  const saved = JSON.parse(store.items.get(AGREEMENT_KEY));
  assert.deepEqual(Object.keys(saved), ["version", "date"]);
  assert.equal(saved.version, TERMS_VERSION);
  assert.ok(Date.parse(saved.date) >= before && Date.parse(saved.date) <= Date.now());
  const next = await openPage(store);
  assert.equal(await next.agreement.askToAgree(), true);
  assert.equal(next.agreement.isAsking(), false);
});

test("a no saves nothing and asks again next time", async () => {
  const store = storage();
  const { agreement } = await openPage(store);
  for (let i = 0; i < 2; i++) {
    const answer = agreement.askToAgree();
    assert.equal(agreement.isAsking(), true);
    agreement.answerAgreement(false);
    assert.equal(await answer, false);
  }
  assert.equal(store.items.size, 0);
  // An answer when nothing was asked changes nothing.
  agreement.answerAgreement(true);
  assert.equal(store.items.size, 0);
  assert.equal(agreement.hasAgreed(), false);
});

test("a second caller while the question is open doesn't get the answer to the first", async () => {
  const { agreement } = await openPage(storage());
  let shown = 0;
  agreement.subscribeAsking(() => agreement.isAsking() && shown++);
  const first = agreement.askToAgree();
  assert.equal(await agreement.askToAgree(), false);
  agreement.answerAgreement(true);
  assert.equal(await first, true);
  assert.equal(shown, 1);
});

test("with storage blocked, a yes counts until the page closes", async () => {
  const store = storage({}, true);
  const { agreement } = await openPage(store);
  const answer = agreement.askToAgree();
  assert.equal(agreement.isAsking(), true);
  agreement.answerAgreement(true);
  assert.equal(await answer, true);
  assert.equal(await agreement.askToAgree(), true);
  const next = await openPage(store);
  assert.equal(next.agreement.hasAgreed(), false);
});

test("raising the version of the terms asks again, and saves the new one", async () => {
  const store = storage({ [AGREEMENT_KEY]: yes() });
  const { agreement } = await openPage(store, { version: TERMS_VERSION + 1 });
  const answer = agreement.askToAgree();
  assert.equal(agreement.isAsking(), true);
  agreement.answerAgreement(true);
  assert.equal(await answer, true);
  assert.equal(JSON.parse(store.items.get(AGREEMENT_KEY)).version, TERMS_VERSION + 1);
});

test("nothing is sent to the runner before a yes, whoever calls it", async (t) => {
  const { agreement, client } = await openPage(storage());
  const sent = fakeRunner(t);
  for (const run of [() => client.compileAndRun("fn main() {}"), () => client.cargoTest("#[test] fn a() {}")]) {
    const no = run();
    await settled();
    assert.equal(agreement.isAsking(), true);
    assert.deepEqual(client.getRunnerStatus(), { state: "idle" });
    agreement.answerAgreement(false);
    const r = await no;
    assert.deepEqual(r, { cancelled: true });
    assert.equal(client.isCancelled(r), true);
    assert.deepEqual(client.getRunnerStatus(), { state: "idle" });
    assert.equal(sent.length, 0);
  }
  const first = client.compileAndRun("fn main() {}");
  await settled();
  assert.equal(sent.length, 0);
  agreement.answerAgreement(true);
  assert.equal(client.isCancelled(await first), false);
  assert.equal(sent.length, 1);
  assert.equal(client.isCancelled(await client.cargoTest("#[test] fn a() {}")), false);
  assert.equal(sent.length, 2);
});

test("the answer is never in a transfer link, a progress file or the gist, and doesn't come in with them", async (t) => {
  const store = storage({ [AGREEMENT_KEY]: yes() });
  const { agreement, store: progress, sync } = await openPage(store);
  assert.equal(agreement.hasAgreed(), true);
  progress.patchStep("hello-1", { done: true });
  const clean = (text, what) => {
    assert.match(text, /hello-1/, `${what} has the progress`);
    for (const word of ["agree", "terms", DATE]) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `${what} has "${word}"`);
  };
  clean(progress.exportProgress(), "the progress file");
  clean(await unpackText((await sync.makeTransferLink()).split("#transfer=")[1], MAX_TRANSFER_BYTES), "the transfer link");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(String(init?.body ?? ""));
    return Response.json(init?.method === "POST" ? { id: "g1" } : []);
  });
  sync.setGistToken("a-token", false);
  await sync.saveToGist();
  clean(calls.join("\n"), "the gist");
  // Someone else's progress file can't accept the terms for this visitor.
  const fresh = storage();
  const other = await openPage(fresh);
  other.store.importProgress(JSON.stringify({ version: 1, [AGREEMENT_KEY]: { version: TERMS_VERSION, date: DATE }, agreement: { version: TERMS_VERSION, date: DATE } }));
  await new Promise((r) => setTimeout(r, 200)); // progress is saved after a short wait
  assert.equal(other.agreement.hasAgreed(), false);
  assert.ok(!fresh.items.has(AGREEMENT_KEY));
});
