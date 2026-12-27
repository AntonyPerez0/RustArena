// Page titles, shared by the app (src/lib/title.ts sets the browser tab title) and the
// pre-renderer (scripts/prerender.mjs writes <title> and og:title), so a page has one title
// whether it was loaded or navigated to.
//
// Search results show about 60 characters of a title, so each kind of page lists its titles
// from most to least detailed and gets the first one that fits.

export const SITE = "RustArena";
export const MAX_TITLE = 60;
export const HOME_TITLE = `${SITE}: learn Rust from first program to real projects`;

/** Length as a reader counts it (code points, so "·" or "’" counts once). */
export const titleLength = (s) => [...s].length;

/**
 * The first title that fits in MAX_TITLE characters; if none does, the shortest.
 * @param {...string} titles most detailed first
 * @returns {string}
 */
export function fitTitle(...titles) {
  return titles.find((t) => titleLength(t) <= MAX_TITLE) ?? titles.reduce((a, b) => (titleLength(b) < titleLength(a) ? b : a));
}

/** "<name> | RustArena", or the name alone when that's too long. */
export const siteTitle = (name) => fitTitle(`${name} | ${SITE}`, name);

/** A lesson step in a module. Step titles are unique, so the module is the first thing to go. */
export const stepTitle = (step, module) =>
  fitTitle(`${step} · ${module} (Rust) | ${SITE}`, `${step} · ${module} | ${SITE}`, `${step} (Rust) | ${SITE}`, `${step} | ${SITE}`, step);

/** A guided project. */
export const projectTitle = (title) => fitTitle(`${title}: a Rust project | ${SITE}`, `${title} in Rust | ${SITE}`, siteTitle(title));

/** A Pro Track project. */
export const proTitle = (title) => fitTitle(`${title} | Pro Track | ${SITE}`, siteTitle(title));

/** A topic page: its `pageTitle` (a shorter title for search results) if it has one. */
export const topicTitle = (topic) => siteTitle(topic.pageTitle ?? topic.title);
