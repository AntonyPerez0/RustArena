// A stand-in for the Rust Playground that compiles and runs code on this machine with your own
// Rust toolchain. Use it to work offline, in a classroom with its own server, or in the browser
// tests. In the site, open Settings and set "Where code runs" to http://localhost:8787.
//
//   npm run runner                  # listens on 127.0.0.1:8787
//   PORT=9000 npm run runner
//
// There is no sandbox: programs run with your own account's permissions. So it only listens on
// this computer (127.0.0.1) unless HOST is set, and it only answers RustArena's own pages:
// otherwise any web page open in your browser could run programs here. Don't expose it to a
// network you don't trust.
//
// For a school with its own copy of the site or its own server (comma-separated lists):
//
//   ALLOW_ORIGIN=https://rust.school.example npm run runner              # also answer pages of this site
//   HOST=0.0.0.0 ALLOW_HOST=runner.school.example npm run runner         # also answer to this name
import http from "node:http";
import { pathToFileURL } from "node:url";
import { execute as runRust, depsFlags } from "./rust-exec.mjs";

const MAX_BODY = 512 * 1024;

/** The pages that may run code here: the site, `npm run dev` and `npm run preview`. */
export const SITE_ORIGINS = ["https://rustarena.app", ...["localhost", "127.0.0.1"].flatMap((h) => [5173, 4173].map((port) => `http://${h}:${port}`))];
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** A comma-separated setting as a list, without the trailing slash people paste with an address. */
const list = (v) => (v ?? "").split(",").map((x) => x.trim().toLowerCase().replace(/\/+$/, "")).filter(Boolean);

/** At most `parallel` jobs at once; the rest wait their turn. */
function limiter(parallel) {
  let active = 0;
  const waiting = [];
  return (fn) =>
    new Promise((resolve, reject) => {
      const go = () => {
        active++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            waiting.shift()?.();
          });
      };
      if (active < parallel) go();
      else waiting.push(go);
    });
}

/**
 * The runner's HTTP server (not listening yet).
 * `allowOrigin`, `allowHost`: more origins and host names to answer, as in ALLOW_ORIGIN and ALLOW_HOST.
 * `execute`: compiles and runs a program (scripts/rust-exec.mjs).
 */
export function createRunner({ allowOrigin = "", allowHost = "", parallel = 2, execute = runRust } = {}) {
  const origins = new Set([...SITE_ORIGINS, ...list(allowOrigin)]);
  const hosts = new Set([...LOCAL_HOSTS, ...list(allowHost)]);
  const limit = limiter(parallel);

  /** Why a request is refused, or null. Browsers name the page's site in Origin; other tools send none. */
  const refusal = (req) => {
    // A page's own domain name can be pointed at 127.0.0.1, so the name the request asked for counts too.
    const host = (req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
    if (!hosts.has(host)) return [403, "this host name isn't allowed (see ALLOW_HOST in scripts/local-runner.mjs)"];
    const { origin } = req.headers;
    if (origin !== undefined && !origins.has(origin.toLowerCase())) return [403, "this site isn't allowed to run code here (see ALLOW_ORIGIN in scripts/local-runner.mjs)"];
    // Browsers send plain-text and form posts without asking first; JSON needs the OPTIONS answer below.
    if (req.method === "POST" && !/^application\/json\s*(;|$)/i.test(req.headers["content-type"] ?? "")) return [415, "send the code as application/json"];
    return null;
  };

  const send = (req, res, status, body) => {
    const { origin } = req.headers;
    const allowed = origin !== undefined && origins.has(origin.toLowerCase());
    res.writeHead(status, {
      "Content-Type": "application/json",
      Vary: "Origin, Access-Control-Request-Private-Network",
      ...(allowed && {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "3600",
      }),
      // Chrome can ask whether a public site may reach a server on this computer or network.
      ...(allowed && req.headers["access-control-request-private-network"] === "true" && { "Access-Control-Allow-Private-Network": "true" }),
    });
    res.end(status === 204 ? undefined : JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    const refused = refusal(req);
    if (refused) return send(req, res, refused[0], { error: refused[1] });
    if (req.method === "OPTIONS") return send(req, res, 204);
    if (req.method === "GET" && req.url === "/") return send(req, res, 200, { ok: true, name: "RustArena local runner" });
    if (req.method !== "POST" || !["/execute", "/evaluate.json"].includes(req.url ?? "")) return send(req, res, 404, { error: "not found" });
    let body = "";
    req.on("data", (d) => {
      body += d;
      if (body.length > MAX_BODY) req.destroy();
    });
    req.on("end", async () => {
      let j;
      try {
        j = JSON.parse(body);
      } catch {
        return send(req, res, 400, { error: "bad JSON" });
      }
      if (typeof j?.code !== "string") return send(req, res, 400, { error: "code missing" });
      try {
        const out = await limit(() => execute({ code: j.code, tests: !!j.tests, edition: String(j.edition ?? "2024") }));
        if (req.url === "/evaluate.json") return send(req, res, 200, out.success ? { result: out.stdout, error: null } : { result: out.stderr + out.stdout, error: out.stderr + out.stdout });
        send(req, res, 200, out);
      } catch (e) {
        send(req, res, 500, { error: String(e?.message ?? e) });
      }
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ALLOW_ORIGIN, ALLOW_HOST } = process.env;
  const PORT = Number(process.env.PORT ?? 8787);
  const HOST = process.env.HOST ?? "127.0.0.1";
  const server = createRunner({ allowOrigin: ALLOW_ORIGIN, allowHost: ALLOW_HOST, parallel: Number(process.env.PARALLEL ?? 2) });
  console.log("Building the crates lessons can use (first time only)...");
  depsFlags();
  server.listen(PORT, HOST, () => console.log(`RustArena local runner on http://${HOST}:${PORT} (set it under Settings in the site)`));
}
