import { BrowserRouter, Route, Routes, matchRoutes, useLocation, useNavigate as useRouterNavigate } from "react-router";
import { NavLink, Link, withSlash } from "./lib/router";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import AgreementDialog from "./components/AgreementDialog";
import { ArenaFamily, ArenaMenuLinks, ArenaSwitcher } from "./components/Arenas";
import { BrandMark } from "./components/Brand";
import RunnerBadge from "./components/RunnerBadge";
import { lazyPage } from "./lib/lazyPage";
import { patchSettings, useStore } from "./state/store";
import { need, needModule } from "./content";
import { useAppearance, useResolvedTheme } from "./lib/appearance";
import { CONTACT_URL, NEW_ISSUE_URL, REPO_URL } from "./lib/site";

// Each page's code (and the editor, for pages that have one) loads when the page is first
// opened, with the content it needs, so no page downloads the whole site.
const routes = [
  { path: "/", page: lazyPage(() => import("./pages/Home")) },
  { path: "/learn", page: lazyPage(() => import("./pages/Learn")) },
  { path: "/learn/:moduleId/:stepKey", page: lazyPage(() => import("./pages/StepPage"), (p) => needModule(p.moduleId ?? "")) },
  { path: "/deathmatch", page: lazyPage(() => import("./pages/Deathmatch"), () => need("drills")) },
  { path: "/projects", page: lazyPage(() => import("./pages/Projects"), () => need("projects")) },
  { path: "/projects/:projectId", page: lazyPage(() => import("./pages/ProjectPage"), () => need("projects")) },
  { path: "/pro", page: lazyPage(() => import("./pages/Pro"), () => need("pro")) },
  { path: "/pro/:projectId", page: lazyPage(() => import("./pages/ProPage"), () => need("pro")) },
  { path: "/profile", page: lazyPage(() => import("./pages/Profile"), () => need("drills")) },
  { path: "/placement", page: lazyPage(() => import("./pages/Placement")) },
  { path: "/daily", page: lazyPage(() => import("./pages/Daily"), () => need("drills")) },
  { path: "/certificate", page: lazyPage(() => import("./pages/Certificate"), () => need("pro")) },
  { path: "/next", page: lazyPage(() => import("./pages/Next")) },
  { path: "/playground", page: lazyPage(() => import("./pages/Playground")) },
  { path: "/topics", page: lazyPage(() => import("./pages/Topics").then((m) => ({ default: m.TopicIndex })), () => need("topics")) },
  { path: "/topics/:slug", page: lazyPage(() => import("./pages/Topics").then((m) => ({ default: m.TopicPage })), () => need("topics")) },
  { path: "/roadmap", page: lazyPage(() => import("./pages/Roadmap"), () => need("roadmap")) },
  { path: "/settings", page: lazyPage(() => import("./pages/Settings")) },
  { path: "/about", page: lazyPage(() => import("./pages/About")) },
  { path: "/terms", page: lazyPage(() => import("./pages/Terms")) },
  { path: "*", page: lazyPage(() => import("./pages/NotFound")) },
];

/** Load the page at this address (a path including the site's base) before the app first renders. */
export function preloadPage(pathname: string): Promise<void> {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const path = pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;
  const match = matchRoutes(routes, path)?.[0];
  return match ? match.route.page.preload(match.params) : Promise.resolve();
}

/**
 * A page's address always ends in a slash, like its canonical link (/learn/, not /learn).
 * Fixes the address bar in place if one is opened without it (the dev server, an old link).
 */
function TrailingSlash() {
  const { pathname, search, hash } = useLocation();
  const navigate = useRouterNavigate();
  const fixed = withSlash(pathname);
  useEffect(() => {
    if (fixed !== pathname) navigate(fixed + search + hash, { replace: true });
  }, [fixed, pathname, search, hash, navigate]);
  return null;
}

/** On navigation: scroll to the top and move keyboard/screen-reader focus to the new page's content. */
function RouteChange() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (first.current) {
      first.current = false;
      return;
    }
    const main = document.getElementById("main");
    const heading = main?.querySelector("h1");
    const target = heading instanceof HTMLElement ? heading : main;
    if (target && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}

function ThemeToggle() {
  const theme = useResolvedTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button className="theme-toggle" onClick={() => patchSettings({ theme: next })} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {theme === "dark" ? <Sun className="icon" aria-hidden="true" /> : <Moon className="icon" aria-hidden="true" />}
    </button>
  );
}

const ext = (label: string) => <span className="visually-hidden"> ({label})</span>;

function FooterCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="footer-col">
      <h2>{title}</h2>
      <ul>{children}</ul>
    </div>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="brand" aria-label="RustArena home">
              <BrandMark />
              <span className="brand-name">
                Rust<b>Arena</b>
              </span>
            </Link>
            <p>Learn Rust from your first program to real projects, with every exercise checked by the real Rust compiler.</p>
          </div>
          <FooterCol title="Learn">
            <li><Link to="/roadmap">Roadmap</Link></li>
            <li><Link to="/learn">Curriculum</Link></li>
            <li><Link to="/projects">Projects</Link></li>
            <li><Link to="/pro">Pro Track</Link></li>
            <li><Link to="/topics">Rust topics</Link></li>
          </FooterCol>
          <FooterCol title="Practice">
            <li><Link to="/deathmatch">Deathmatch</Link></li>
            <li><Link to="/daily">Daily challenge</Link></li>
            <li><Link to="/deathmatch">Interview prep</Link></li>
            <li><Link to="/placement">Placement quiz</Link></li>
          </FooterCol>
          <FooterCol title="Tools">
            <li><Link to="/playground">Playground</Link></li>
            <li><Link to="/certificate">Certificates</Link></li>
            <li><Link to="/next">Where to go next</Link></li>
            <li><Link to="/settings">Settings</Link></li>
          </FooterCol>
          <FooterCol title="Project">
            <li>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                Source on GitHub{ext("opens in a new tab")}
              </a>
            </li>
            <li>
              <a href={NEW_ISSUE_URL} target="_blank" rel="noopener noreferrer">
                Report a problem{ext("opens GitHub in a new tab")}
              </a>
            </li>
            <li><a href={CONTACT_URL}>Contact</a></li>
            <li><Link to="/profile">Your progress</Link></li>
            <li><Link to="/about">About and credits</Link></li>
            <li><Link to="/terms">Terms and privacy</Link></li>
          </FooterCol>
        </div>
        <ArenaFamily />
        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} RustArena. Free, with open-source code. Not affiliated with or endorsed by the Rust Foundation or the Rust Project.</p>
          <p>Your progress stays in your browser unless you choose to sync it.</p>
        </div>
      </div>
    </footer>
  );
}

const NAV: [string, string][] = [
  ["/roadmap", "Roadmap"],
  ["/learn", "Learn"],
  ["/deathmatch", "Deathmatch"],
  ["/daily", "Daily"],
  ["/projects", "Projects"],
  ["/playground", "Playground"],
  ["/pro", "Pro"],
  ["/profile", "Profile"],
];

/** The site header: the full navigation on wide screens, a menu button on phones and tablets. */
function Header() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const menuRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="RustArena home">
        <BrandMark />
        <span className="brand-name">
          Rust<b>Arena</b>
        </span>
      </Link>
      <nav id="main-nav" className={open ? "nav nav-open" : "nav"} aria-label="Main">
        {NAV.map(([to, label]) => (
          <NavLink key={to} to={to}>
            {label}
          </NavLink>
        ))}
        <div className="nav-extra">
          <Link to="/topics">Rust topics</Link>
          <Link to="/placement">Placement quiz</Link>
          <Link to="/settings">Settings</Link>
          <ArenaMenuLinks />
          <div className="nav-theme">
            <span>Theme</span>
            <ThemeToggle />
          </div>
        </div>
      </nav>
      <div className="topbar-right">
        <RunnerBadge compact />
        <ArenaSwitcher onOpen={() => setOpen(false)} />
        <ThemeToggle />
        <Link to="/learn" className="btn btn-primary btn-sm topbar-cta">
          Start learning
        </Link>
        <button
          ref={menuRef}
          className="icon-btn menu-btn"
          aria-expanded={open}
          aria-controls="main-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="icon" aria-hidden="true" /> : <Menu className="icon" aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}

/** Full-width pages (the landing page) lay out their own sections. */
function Main({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <main className={pathname === "/" ? "main main-full" : "main"} id="main" tabIndex={-1}>
      {children}
    </main>
  );
}

/** The whole site inside a router: BrowserRouter in the browser, StaticRouter when pre-rendering (src/entry-server.tsx). */
export function Site() {
  useAppearance();
  useStore((s) => s.settings.theme);
  return (
    <>
      <TrailingSlash />
      <RouteChange />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <Main>
        {/* Navigation waits for the next page in a transition, so this shows only if a page is opened before it has loaded. */}
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Routes>
            {routes.map(({ path, page: Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
          </Routes>
        </Suspense>
      </Main>
      <Footer />
      <AgreementDialog />
    </>
  );
}

export default function App() {
  return (
    // The base keeps its slash, so the home link is /RustArena/ (not /RustArena) on a project page.
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Site />
    </BrowserRouter>
  );
}
