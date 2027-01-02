// Service worker: lets the site open without a connection once it has been visited
// (lessons stay readable; running code needs the runner, which is online unless you
// run your own). Requests to the runner are never cached here.
//
// scripts/prerender.mjs fills in BUILD when the site is built: the app's built files, saved
// when this installs so that one visit is enough, and a version that changes whenever they
// or the home page do, so the browser installs the new service worker and drops the old copies.
const BUILD = {"version":"5d31ecdbe8b7","files":["assets/About-DnV4elzg.js","assets/Certificate-CaJSbvS_.js","assets/CodeMirrorEditor-BUfIzg-t.js","assets/Daily-CRZyOviT.js","assets/Deathmatch-ejjQw1Go.js","assets/Home-CABtPawz.js","assets/Learn-BEG6VChd.js","assets/Markdown-BJk0bpbO.js","assets/Next-B4UCBSz5.js","assets/NotFound-BU9-VV8n.js","assets/OutLink-BFoPn8lW.js","assets/Placement-Ch845pWd.js","assets/Playground-Cht2HoNR.js","assets/Pro-BjSaBseG.js","assets/ProPage-DDfwvv6K.js","assets/Profile-CMIdnS5G.js","assets/ProjectPage-BOOzL6V8.js","assets/Projects-B3HM7Llx.js","assets/ReportLink-DeVX2GG1.js","assets/Reps-B5qivPEC.js","assets/Roadmap-Cu6k8Sm5.js","assets/Settings-CA7DpCOe.js","assets/ShareButton-BV7r0h6R.js","assets/StepPage-CW0z5pHX.js","assets/Terms-r__wUVc0.js","assets/Topics-DSRzbtcJ.js","assets/Workbench-CVLru98I.js","assets/advanced-traits-3ZC2RC1t.js","assets/algorithms-Cpvq42Az.js","assets/app-errors-Cl9PQAYK.js","assets/arrow-right-CKOvbE-E.js","assets/async-BMYDjCpG.js","assets/borrowing-E0oaOVPr.js","assets/capstone-DjE_McVy.js","assets/challenges-CgP0ywX8.js","assets/check-GZsCS9La.js","assets/chevron-right-Do1Qp8E2.js","assets/circle-check-CSGI_SAS.js","assets/cli-CjctbUOy.js","assets/closures-C_nMidR5.js","assets/collections-more-tfCuhvat.js","assets/compound-CeZ6wZBK.js","assets/control-rKOkf-45.js","assets/crosshair-DHqOz2mN.js","assets/custom-errors-BUOuFK5G.js","assets/derived-DlUhy_qJ.js","assets/drills-CEEwNd1G.js","assets/enums-BA456SVU.js","assets/errors-CfWYyoI8.js","assets/functions-C_7ryEKg.js","assets/generics-USNpw_qL.js","assets/grade-i_Ccs8yO.js","assets/graphs-DFGmXBH4.js","assets/hammer-BwBIaQd-.js","assets/hashmaps-CbnSwU_e.js","assets/hello-Cbi0XXhV.js","assets/highlight-B6o2LtwJ.js","assets/index-CM_aVtla.css","assets/index-DWHiEf4_.js","assets/input-C04nUGm_.js","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/iterators-E8xT8RRd.js","assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2","assets/lifetimes-B4hTr-0U.js","assets/lock-BQWU8t19.js","assets/macros-Y8--sdjQ.js","assets/methods-DobXRXl7.js","assets/modules-DwkbjWg0.js","assets/ownership-DqKlaQ_D.js","assets/patterns-2Y5CG83B.js","assets/patterns-idioms-DpWl4RR5.js","assets/performance-DVoGcA3Q.js","assets/play-DDguxD_x.js","assets/pro-Bsvmphqi.js","assets/projects-CqydLotB.js","assets/qrcode-CYXQGA-R.js","assets/recursion-dp-MW5UVfx3.js","assets/roadmap-DcTcAb5C.js","assets/serde-DsuIjciP.js","assets/slices-CLvPGmpD.js","assets/smart-pointers-CQXEfLu0.js","assets/square-terminal-C3Y7TvKy.js","assets/std-traits-CYmwG9zb.js","assets/strings-C6MreutY.js","assets/strings-intro-D8B18yo6.js","assets/structs-BGDCb-KC.js","assets/sync-DarijbhW.js","assets/testing-BzpMUb4d.js","assets/threads-D7etkPTO.js","assets/title-D7CMpBYe.js","assets/tooling-Dwqc1ODh.js","assets/topics-KAw3LMn1.js","assets/trait-objects-BOCc5Uu4.js","assets/traits-CK3VeqDD.js","assets/types-CW-lG1TK.js","assets/unsafe-DVV140RL.js","assets/variables-DfR2q2Wg.js","assets/vectors-BFk3v4aw.js","assets/web-CpbWDvXD.js"]};
const CACHE = "rustarena-app-" + BUILD.version;
const scope = new URL(self.registration.scope);
const SHELL = new URL("./", scope).href;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll([SHELL, new URL("manifest.webmanifest", scope).href, ...BUILD.files.map((f) => new URL(f, scope).href)]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("rustarena-app-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    // Offline: the saved copy of this page, or the app shell (the app routes it).
    return (await cache.match(req, { ignoreSearch: true })) ?? (await cache.match(SHELL)) ?? Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit ?? Response.error());
  return hit ?? fresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  // The Pro Track starter download always comes fresh from the network. (Only the file: the
  // Pro Track's pages, /pro/ and /pro/<project>/, are cached like any other page.)
  if (path.startsWith("pro/") && path.endsWith(".tar.gz")) return;
  if (req.mode === "navigate") return e.respondWith(networkFirst(req));
  // Built files have a content hash in their name, so a cached copy never goes stale.
  if (path.startsWith("assets/")) return e.respondWith(cacheFirst(req));
  e.respondWith(staleWhileRevalidate(req));
});
