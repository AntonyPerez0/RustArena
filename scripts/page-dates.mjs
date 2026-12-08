// When each source file was first committed and last changed, from git history, for the
// sitemap's <lastmod> and articles' datePublished/dateModified (scripts/prerender.mjs).
//
// A file with uncommitted changes counts as changed now. Without git history (a download
// of the source, not a clone) the file's modification time is used instead. A shallow clone
// only knows its newest commit, so every file would get that commit's date: the deploy
// workflow checks out the full history (fetch-depth: 0).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/**
 * @param {string} root the repository root
 * @param {string[]} dirs folders (relative to root) whose files' dates are needed
 * @returns {{ created: (file: string) => string, modified: (...files: (string | string[])[]) => string, shallow: boolean }}
 *   ISO 8601 times (UTC) for files relative to root; `modified` of several files is the newest.
 */
export function pageDates(root, dirs) {
  const now = new Date().toISOString();
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
  /** @type {Map<string, { created: string, modified: string }>} */
  const known = new Map();
  let shallow = false;
  try {
    shallow = git("rev-parse", "--is-shallow-repository").trim() === "true";
    // Newest commit first; each commit is "\0<date>" then the files it touched.
    const log = git("log", "--format=%x00%cI", "--name-only", "--no-renames", "--", ...dirs);
    for (const chunk of log.split("\0").slice(1)) {
      const [when, ...files] = chunk.split("\n").map((l) => l.trim());
      const date = new Date(when).toISOString(); // UTC, so dates compare as strings
      for (const f of files.filter(Boolean)) {
        const k = known.get(f);
        if (k) k.created = date;
        else known.set(f, { created: date, modified: date });
      }
    }
    // Uncommitted edits (and new files) are newer than anything in the history.
    for (const line of git("status", "--porcelain", "--no-renames", "--untracked-files=all", "--", ...dirs).split("\n")) {
      const f = line.slice(3).trim();
      if (!f) continue;
      const k = known.get(f);
      if (k) k.modified = now;
      else known.set(f, { created: now, modified: now });
    }
  } catch {
    known.clear();
  }
  const fromDisk = (file) => {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) throw new Error(`page dates: ${file} doesn't exist`);
    return fs.statSync(full).mtime.toISOString();
  };
  const norm = (f) => f.split(path.sep).join("/");
  return {
    shallow,
    created: (file) => known.get(norm(file))?.created ?? fromDisk(file),
    modified: (...files) =>
      files
        .flat()
        .map((f) => known.get(norm(f))?.modified ?? fromDisk(f))
        .reduce((a, b) => (b > a ? b : a), ""),
  };
}
