import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { contentChunks } from "./scripts/vite-content-chunks.mjs";

// Cloudflare Web Analytics: privacy-friendly visit counts with no cookies. Only
// added when CF_BEACON_TOKEN is set (the deploy workflow reads it from a
// repository variable), so local builds and forks send nothing. The site says it has no
// analytics (src/pages/Terms.tsx, src/pages/About.tsx): change that text before setting it.
function cloudflareAnalytics(): Plugin {
  const token = process.env.CF_BEACON_TOKEN?.trim();
  return {
    name: "cloudflare-analytics",
    transformIndexHtml(html) {
      if (!token) return html;
      if (!/^[0-9a-f]{32}$/i.test(token)) throw new Error("CF_BEACON_TOKEN should be the 32-character token from Cloudflare Web Analytics");
      const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}","spa":true}'></script>`;
      return html.replace("</head>", `  ${tag}\n  </head>`);
    },
  };
}

// Fetch the body font (src/styles.css) with the page instead of when text first needs it, so
// text doesn't reflow once it arrives. Every pre-rendered page gets the tag too. The code font
// is left to load on demand: preloading it too competes with the app's own code for bandwidth.
function preloadFonts(): Plugin {
  return {
    name: "preload-fonts",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        if (!ctx.bundle) return [];
        const base = process.env.BASE_PATH ?? "/";
        return Object.keys(ctx.bundle)
          .filter((f) => /^assets\/inter-.*\.woff2$/.test(f))
          .map((f) => ({ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: base + f, crossorigin: "" }, injectTo: "head" as const }));
      },
    },
  };
}

// A Content-Security-Policy in every built page (scripts/prerender.mjs copies it into each one):
// scripts run only from this site's own files, so markup or a script that gets into a page some
// other way, or is added on the way to the reader (such as a CDN's analytics), does nothing. A
// meta tag, because GitHub Pages sets no headers. Not on the dev server, whose pages have scripts
// of their own.
//
// connect-src is wide on purpose: in Settings a learner can choose any server to run code on (a
// school's own Playground, or the local runner on this computer), and a built page can't know
// its address. So this policy doesn't limit where the site's own code sends requests.
function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // The inline script in index.html (the saved theme) is allowed by its hash.
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
        // Only when cloudflareAnalytics() adds its script (its reports go over https:, allowed below).
        // Then the site's "no analytics" text is no longer true and must change with it.
        const analytics = process.env.CF_BEACON_TOKEN?.trim() ? ["https://static.cloudflareinsights.com"] : [];
        const policy = [
          "default-src 'self'",
          ["script-src 'self'", ...inline, ...analytics].join(" "),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; ");
        const charset = '<meta charset="UTF-8" />';
        if (!html.includes(charset)) throw new Error("content-security-policy: index.html has lost its charset tag");
        return html.replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

// Pages live at real paths (/learn/hello/your-first-program) so search engines can index each
// one, which needs an absolute base. The site is served from the root of its own
// domain; CI sets BASE_PATH to /<repo>/ when publishing to a github.io project page.
//
// `vite build --ssr src/entry-server.tsx` builds the same app for Node into dist-ssr/, which
// scripts/prerender.mjs uses to write every page's full HTML. That build skips public/.
export default defineConfig(({ isSsrBuild }) => ({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), contentChunks(fileURLToPath(new URL(".", import.meta.url))), cloudflareAnalytics(), preloadFonts(), contentSecurityPolicy()],
  // The site's public address (the deploy workflow sets SITE_URL), used in report links and certificates.
  define: { "import.meta.env.VITE_SITE_URL": JSON.stringify(process.env.SITE_URL ?? "") },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1500,
    copyPublicDir: !isSsrBuild,
  },
}));
