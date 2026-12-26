import { withSlash } from "./trailing-slash.js";

// Where the project lives. Reports and the footer link here.
export const REPO = "AntonyPerez0/RustArena";
export const REPO_URL = `https://github.com/${REPO}`;
/** An empty public report: anything not tied to an exercise. */
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new`;
/** A private report of a security problem in the site. */
export const NEW_ADVISORY_URL = `${REPO_URL}/security/advisories/new`;
/** For what shouldn't be public: misuse, copyright, privacy. Forwarded to the author's inbox. */
export const CONTACT_EMAIL = "contact@rustarena.app";
export const CONTACT_URL = `mailto:${CONTACT_EMAIL}`;
/** The MIT license of the site's code. The lessons aren't covered by it. */
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
export const NOTICES_URL = `${REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md`;
/** The license texts of the packages the site is built from (scripts/npm-licenses.mjs writes the file). */
export const PACKAGE_LICENSES_URL = `${import.meta.env.BASE_URL}licenses/npm-packages.txt`;
/** The public address, set by the deploy workflow (SITE_URL); the GitHub Pages address otherwise. */
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, "") || "https://antonyperez0.github.io/RustArena";

export type ReportInfo = {
  /** What the learner was on, for example "Lesson step" or "Deathmatch drill". */
  kind: string;
  /** Short name for the issue title. */
  title: string;
  /** Stable id (step id, drill id, project and milestone). */
  id: string;
  /** Page address, if there is one. */
  path?: string;
  code?: string;
  /** Latest result, for example "2 of 3 tests failed". */
  result?: string;
};

/** A link that opens a pre-filled GitHub issue. Long code is cut so the address stays within browser limits. */
export function reportUrl(r: ReportInfo): string {
  const code = r.code ? (r.code.length > 3500 ? r.code.slice(0, 3500) + "\n/* ...cut... */" : r.code) : "";
  const body = [
    `**${r.kind}:** ${r.title}`,
    `**ID:** \`${r.id}\``,
    r.path ? `**Page:** ${SITE_URL}${withSlash(r.path)}` : "",
    "",
    "**What went wrong?**",
    "<!-- For example: the hint is confusing, my correct answer was marked wrong, a typo, the explanation is unclear. -->",
    "",
    "",
    r.result ? `**Last result:** ${r.result}` : "",
    code ? "**My code:**\n```" + "\n" + code + "\n```" : "",
    "",
    `<sub>Browser: ${typeof navigator !== "undefined" ? navigator.userAgent : "unknown"}</sub>`,
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  const q = new URLSearchParams({ title: `[${r.kind}] ${r.title}`, body, labels: "content" });
  return `${REPO_URL}/issues/new?${q.toString()}`;
}

/** Some email apps and browsers cut or refuse a longer mailto: address. */
const MAX_MAILTO = 1900;

/** A link that opens an email reporting a shared program. `link` is its share link, left out when it's too long. */
export function reportProgramUrl(link: string): string {
  const mail = (shown: string) => {
    const body = ["What does this program do that it shouldn't?", "", "Where did you find the link?", "", "The link:", shown].join("\r\n");
    return `${CONTACT_URL}?subject=${encodeURIComponent("Report a shared program on RustArena")}&body=${encodeURIComponent(body)}`;
  };
  const url = mail(link);
  return url.length < MAX_MAILTO ? url : mail("(please paste it here)");
}
