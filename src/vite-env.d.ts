/// <reference types="vite/client" />

// The course content, split into pieces by scripts/vite-content-chunks.mjs (see src/content/index.ts).
declare module "virtual:content" {
  // Typed in src/content/index.ts (an ambient module can't import the app's types).
  const core: {
    modules: unknown[];
    roadmap: unknown[];
    placement: unknown[];
    next: unknown;
    counts: {
      drills: number;
      interviewDrills: number;
      drillsByTopic: Record<string, number>;
      /** The ids of the drills each step unlocks (they belong to the step's module). */
      drillsByStep: Record<string, string[]>;
      projects: number;
      projectMilestones: Record<string, number>;
      pro: number;
      topics: number;
    };
  };
  export default core;
}
declare module "virtual:content/steps" {
  const loaders: Record<string, () => Promise<{ default: unknown[] }>>;
  export default loaders;
}
declare module "virtual:content/*" {
  const data: unknown[];
  export default data;
}

// React's web-streams renderer (src/entry-server.tsx). Node's "react-dom/server" is the Node
// streams build, which React 18 ships without renderToReadableStream; Node has web streams too.
declare module "react-dom/server.browser" {
  export { renderToReadableStream } from "react-dom/server";
}
