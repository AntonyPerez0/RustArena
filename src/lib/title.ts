import { useEffect } from "react";
import { HOME_TITLE, siteTitle } from "./page-title.js";

/** Sets the browser tab title (read first by screen readers on navigation) to exactly `title`. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** Sets the browser tab title to "<name> | RustArena" (the name alone if that's too long), or the home page's with null. */
export function useTitle(name: string | null) {
  useDocumentTitle(name ? siteTitle(name) : HOME_TITLE);
}
