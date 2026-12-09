// The source files whose code goes into a pre-rendered page's HTML, for its <lastmod>
// (scripts/prerender.mjs): a start file and every file it imports, followed through relative
// `import ... from "./x"` and `export ... from "./x"`. Dynamic `import("./x")` isn't followed:
// App.tsx loads each page that way, so the shell's files don't pull in every page.
//
// Only code is followed: packages (react, ...), Vite's virtual modules (the content, dated by
// its own files), CSS (it doesn't change the HTML) and src/generated (built from content/)
// are left out.
import fs from "node:fs";
import path from "node:path";

const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.js"];
const CODE = /\.(tsx?|jsx?|mjs)$/;
const STATIC_IMPORT = /^\s*(?:import|export)\b[^;'"`]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;

/**
 * @param {string} root the repository root
 * @returns {(...starts: string[]) => string[]} the files (relative to root, sorted) that the
 *   start files (relative to root) are made of, start files included
 */
export function renderSources(root) {
  /** @type {Map<string, string[]>} */
  const cache = new Map();
  const resolve = (from, spec) => {
    const base = path.join(path.dirname(path.join(root, from)), spec);
    for (const ext of EXTS) {
      const full = base + ext;
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return path.relative(root, full).split(path.sep).join("/");
    }
    throw new Error(`render sources: ${from} imports ${spec}, which doesn't exist`);
  };
  const imports = (file) => {
    let out = cache.get(file);
    if (out) return out;
    const text = fs.readFileSync(path.join(root, file), "utf8");
    out = [...text.matchAll(STATIC_IMPORT)]
      .map((m) => m[1] ?? m[2])
      .filter((spec) => spec.startsWith(".") && !/\.(css|json)$|\?/.test(spec))
      .map((spec) => resolve(file, spec))
      .filter((f) => CODE.test(f) && !f.startsWith("src/generated/"));
    cache.set(file, out);
    return out;
  };
  return (...starts) => {
    const seen = new Set();
    const visit = (f) => {
      if (seen.has(f)) return;
      seen.add(f);
      if (CODE.test(f)) imports(f).forEach(visit);
    };
    starts.forEach(visit);
    return [...seen].sort();
  };
}
