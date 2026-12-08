// Renders a page of the app to HTML at build time (scripts/prerender.mjs), so every page's
// raw HTML has its full content, links, calls to action and footer before any JavaScript runs.
//
// It renders as a first-time visitor sees the page: no saved progress, the default theme. The
// browser doesn't hydrate this markup; src/main.tsx mounts the app with createRoot, which
// replaces it with the same page plus the learner's own progress and theme. So markup that
// depends on the learner (their next step, streaks, the theme icon) can never mismatch.
import { renderToReadableStream } from "react-dom/server.browser";
import { StaticRouter } from "react-router";
import { Site, preloadPage } from "./App";

const BASE = import.meta.env.BASE_URL;

/**
 * The HTML of the page at `route` (a path without the base, like "/learn/hello/x"), for
 * inside <div id="root">. Waits for everything the page loads; throws if any part of it
 * fails to render, so the build never ships a broken or half-loaded page.
 */
export async function render(route: string): Promise<string> {
  const pathname = BASE.replace(/\/$/, "") + route;
  await preloadPage(pathname);
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(
    <StaticRouter basename={BASE} location={pathname}>
      <Site />
    </StaticRouter>,
    { onError: (e) => void errors.push(e) },
  );
  await stream.allReady;
  const html = await new Response(stream).text();
  if (errors.length) throw new Error(`pre-rendering ${route}: ${String((errors[0] as Error)?.stack ?? errors[0])}`);
  return html;
}
