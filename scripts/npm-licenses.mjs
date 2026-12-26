// Writes dist/licenses/npm-packages.txt: the name, version, license and license text of every npm
// package the published site is built from (the production dependencies, including the two
// fonts), as their licenses ask copies to carry. The last step of `npm run build`; the About
// and Terms pages link to the file.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/** The license texts as one document, and the packages that ship without a license file. */
export function npmLicenses(root = ROOT) {
  const tree = JSON.parse(execFileSync("npm", ["ls", "--omit=dev", "--all", "--json", "--long"], { cwd: root, encoding: "utf8", maxBuffer: 32 << 20 }));
  const seen = new Map();
  const walk = (deps) => {
    for (const d of Object.values(deps ?? {})) {
      if (d.path && !seen.has(d.path)) seen.set(d.path, d);
      walk(d.dependencies);
    }
  };
  walk(tree.dependencies);
  const packages = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  const missing = [];
  const rule = "=".repeat(78);
  const parts = packages.map((p) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(p.path, "package.json"), "utf8"));
    const file = fs.readdirSync(p.path).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
    if (!file) missing.push(pkg.name);
    const author = typeof pkg.author === "string" ? pkg.author : pkg.author?.name;
    const home = pkg.homepage ?? pkg.repository?.url ?? "";
    const text = file
      ? fs.readFileSync(path.join(p.path, file), "utf8").trim()
      : `License: ${pkg.license}${author ? `, by ${author}` : ""} (the package has no separate license file${home ? `; see ${home}` : ""}).`;
    return `${rule}\n${pkg.name} ${pkg.version} (${typeof pkg.license === "string" ? pkg.license : JSON.stringify(pkg.license)})\n${home}\n${rule}\n\n${text}\n`;
  });
  const text = `Third-party npm packages in RustArena's published pages (including the Inter and JetBrains Mono fonts).\n\n${parts.join("\n")}`;
  return { text, count: packages.length, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { text, count, missing } = npmLicenses();
  const out = path.join(ROOT, "dist", "licenses", "npm-packages.txt");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text);
  console.log(`licenses: ${count} packages in ${path.relative(ROOT, out)}; without a license file: ${missing.join(", ") || "none"}`);
}
