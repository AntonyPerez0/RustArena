// Service worker: lets the site open without a connection once it has been visited
// (lessons stay readable; running code needs the runner, which is online unless you
// run your own). Requests to the runner are never cached here.
//
// scripts/prerender.mjs fills in BUILD when the site is built: the app's built files, saved
// when this installs so that one visit is enough, and a version that changes whenever they
// or the home page do, so the browser installs the new service worker and drops the old copies.
const BUILD = {"version":"6e42ece712ae","files":["assets/About-6H6P8gy8.js","assets/Certificate-DCgKsYJh.js","assets/CodeMirrorEditor-CEivup-G.js","assets/Daily-atkCcXkI.js","assets/Deathmatch-CU7UB-pM.js","assets/Home-D2cbhi5F.js","assets/Learn-vf5LCWPD.js","assets/Markdown-cO9220Q_.js","assets/Next-Bmm4LEJW.js","assets/NotFound-CtpLLldA.js","assets/Placement-SaUqtro-.js","assets/Playground-C5NgSUTE.js","assets/Pro-BVa2ix46.js","assets/ProPage-D8jrg5iL.js","assets/Profile-C4idWdZl.js","assets/ProjectPage-DFYbEq97.js","assets/Projects-BwmMT2_G.js","assets/ReportLink-C4FXkR_G.js","assets/Reps-7XxzeGBk.js","assets/Roadmap-DAxuXD8o.js","assets/Settings-K370oZfy.js","assets/ShareButton-Wff9hdYo.js","assets/StepPage-DE95Ml4z.js","assets/Topics-Ba7uyDde.js","assets/Workbench-MbzCcYhs.js","assets/advanced-traits-3ZC2RC1t.js","assets/algorithms-Cpvq42Az.js","assets/app-errors-Cl9PQAYK.js","assets/arrow-right-CXQqZ23s.js","assets/async-BMYDjCpG.js","assets/borrowing-E0oaOVPr.js","assets/briefcase--qWrNiC6.js","assets/capstone-DjE_McVy.js","assets/challenges-CgP0ywX8.js","assets/check-BEYe3FAs.js","assets/chevron-right-BA8GYsjW.js","assets/circle-check-DknC1iFB.js","assets/cli-CjctbUOy.js","assets/closures-C_nMidR5.js","assets/collections-more-tfCuhvat.js","assets/compound-CeZ6wZBK.js","assets/control-rKOkf-45.js","assets/crosshair-C-xjU4IZ.js","assets/custom-errors-BUOuFK5G.js","assets/derived-CyNVLX-8.js","assets/drills-CEEwNd1G.js","assets/enums-BA456SVU.js","assets/errors-CfWYyoI8.js","assets/external-link-CA6igAIy.js","assets/functions-C_7ryEKg.js","assets/generics-USNpw_qL.js","assets/grade-Bqa2RYJj.js","assets/graphs-DFGmXBH4.js","assets/hashmaps-CbnSwU_e.js","assets/hello-Cbi0XXhV.js","assets/highlight-Bdmoe8Cp.js","assets/index-CRem29Py.css","assets/index-CSpbJ-Ng.js","assets/input-C04nUGm_.js","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/iterators-E8xT8RRd.js","assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2","assets/lifetimes-B4hTr-0U.js","assets/lock-CDHcrhLX.js","assets/macros-Y8--sdjQ.js","assets/methods-DobXRXl7.js","assets/modules-DwkbjWg0.js","assets/ownership-DqKlaQ_D.js","assets/patterns-2Y5CG83B.js","assets/patterns-idioms-DpWl4RR5.js","assets/performance-DVoGcA3Q.js","assets/play-kbYAuoCL.js","assets/pro-Bsvmphqi.js","assets/projects-CqydLotB.js","assets/qrcode-Bfn5iqAc.js","assets/recursion-dp-MW5UVfx3.js","assets/serde-DsuIjciP.js","assets/slices-CLvPGmpD.js","assets/smart-pointers-CQXEfLu0.js","assets/square-terminal-CKKJmJqJ.js","assets/std-traits-CYmwG9zb.js","assets/strings-C6MreutY.js","assets/strings-intro-D8B18yo6.js","assets/structs-BGDCb-KC.js","assets/sync-DarijbhW.js","assets/testing-BzpMUb4d.js","assets/threads-D7etkPTO.js","assets/title-6NuZhiUL.js","assets/tooling-Dwqc1ODh.js","assets/topics-KAw3LMn1.js","assets/trait-objects-BOCc5Uu4.js","assets/traits-CK3VeqDD.js","assets/types-CW-lG1TK.js","assets/unsafe-DVV140RL.js","assets/variables-DfR2q2Wg.js","assets/vectors-BFk3v4aw.js","assets/web-CpbWDvXD.js"]};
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
