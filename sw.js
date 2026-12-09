// Service worker: lets the site open without a connection once it has been visited
// (lessons stay readable; running code needs the runner, which is online unless you
// run your own). Requests to the runner are never cached here.
//
// scripts/prerender.mjs fills in BUILD when the site is built: the app's built files, saved
// when this installs so that one visit is enough, and a version that changes whenever they
// or the home page do, so the browser installs the new service worker and drops the old copies.
const BUILD = {"version":"e5d5a671518f","files":["assets/About-CH6y3olR.js","assets/Certificate-C8TnvYx_.js","assets/CodeMirrorEditor-BEAqSjKq.js","assets/Daily-swgyNRtj.js","assets/Deathmatch-BWXua80B.js","assets/Home-DUvKCygY.js","assets/Learn-COQHI88T.js","assets/Markdown-qxtOR1Cf.js","assets/Next-BHbTldeh.js","assets/NotFound-C6WIcsUi.js","assets/Placement-ov0q_-1d.js","assets/Playground-CLQvyizo.js","assets/Pro-6uiyc1g4.js","assets/ProPage-Crt0X7Gx.js","assets/Profile-CQ8mAJE4.js","assets/ProjectPage-sQ-7oMW1.js","assets/Projects-tS7Uc9-Q.js","assets/ReportLink-Dbz8p_S_.js","assets/Reps-BtXKTJ4L.js","assets/Roadmap-Bj-lNf4W.js","assets/Settings-DSALOxOT.js","assets/ShareButton-CMUcIUG6.js","assets/StepPage-BkvBQm0m.js","assets/Topics-C9Q_BTA8.js","assets/Workbench-CdKFlWAN.js","assets/advanced-traits-BWZ6ipiF.js","assets/algorithms-Cpvq42Az.js","assets/app-errors-Cl9PQAYK.js","assets/arrow-right-CCdtLaKg.js","assets/async-BMYDjCpG.js","assets/borrowing-E0oaOVPr.js","assets/briefcase-Y6Kvi09u.js","assets/capstone-DjE_McVy.js","assets/challenges-iO0k65_j.js","assets/check-B6cb_Gl4.js","assets/chevron-right-CaETAKUO.js","assets/circle-check-WDzqODKr.js","assets/cli-CjctbUOy.js","assets/closures-C_nMidR5.js","assets/collections-more-tfCuhvat.js","assets/compound-CeZ6wZBK.js","assets/control-rKOkf-45.js","assets/crosshair-BRSzewrn.js","assets/custom-errors-BUOuFK5G.js","assets/derived-C6t8I6FL.js","assets/drills-CEEwNd1G.js","assets/enums-BA456SVU.js","assets/errors-CfWYyoI8.js","assets/external-link-BQIBJddD.js","assets/functions-C_7ryEKg.js","assets/generics-USNpw_qL.js","assets/grade-CqhqyrXv.js","assets/graphs-DFGmXBH4.js","assets/hashmaps-CbnSwU_e.js","assets/hello-Cbi0XXhV.js","assets/highlight-D0FIJL-R.js","assets/index-CRem29Py.css","assets/index-Dizik28J.js","assets/input-C04nUGm_.js","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/iterators-E8xT8RRd.js","assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2","assets/lifetimes-B4hTr-0U.js","assets/lock-BqJ__zCH.js","assets/macros-Y8--sdjQ.js","assets/methods-DobXRXl7.js","assets/modules-DwkbjWg0.js","assets/ownership-DqKlaQ_D.js","assets/patterns-2Y5CG83B.js","assets/patterns-idioms-CMtrZ4pt.js","assets/performance-DVoGcA3Q.js","assets/play-28gquGGi.js","assets/pro-Bsvmphqi.js","assets/projects-CqydLotB.js","assets/qrcode-Bg5B1yv0.js","assets/recursion-dp-MW5UVfx3.js","assets/serde-DsuIjciP.js","assets/slices-CLvPGmpD.js","assets/smart-pointers-CQXEfLu0.js","assets/square-terminal-DwT8siqO.js","assets/std-traits-CYmwG9zb.js","assets/strings-C6MreutY.js","assets/strings-intro-D8B18yo6.js","assets/structs-BGDCb-KC.js","assets/sync-DarijbhW.js","assets/testing-BzpMUb4d.js","assets/threads-D7etkPTO.js","assets/title-DPwxj39W.js","assets/tooling-Dwqc1ODh.js","assets/topics-KAw3LMn1.js","assets/trait-objects-BOCc5Uu4.js","assets/traits-CK3VeqDD.js","assets/types-CW-lG1TK.js","assets/unsafe-DVV140RL.js","assets/variables-DfR2q2Wg.js","assets/vectors-BFk3v4aw.js","assets/web-CpbWDvXD.js"]};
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
