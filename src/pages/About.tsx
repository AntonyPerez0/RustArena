import A from "../components/OutLink";
import { Link } from "../lib/router";
import { CONTACT_EMAIL, CONTACT_URL, NOTICES_URL, PACKAGE_LICENSES_URL, REPO_URL } from "../lib/site";
import { useTitle } from "../lib/title";

export default function About() {
  useTitle("About RustArena");
  return (
    <article className="narrow about md">
      <h1>About RustArena</h1>
      <p className="lead">
        RustArena is a free course, with open-source code, that takes you from never having programmed to writing the kind of Rust teams ship at work. You learn by writing code that has to
        compile and pass tests: lessons, endless Deathmatch drills, guided projects, and a Pro Track you complete on your own machine with the tools professionals use.
      </p>

      <h2>How your code runs</h2>
      <p>
        RustArena has no server of its own and no accounts. When you press <b>Check</b> or <b>Run</b>, the site sends your code (with the exercise's hidden tests) to the{" "}
        <A href="https://play.rust-lang.org">Rust Playground</A>, the official service run by the Rust project that also powers the "Run" buttons in{" "}
        <A href="https://doc.rust-lang.org/book/">The Rust Programming Language</A>. It compiles with the current stable <code>rustc</code> (edition 2024, debug build) and returns the
        output. You can switch to your own runner in <Link to="/settings#runner">Settings</Link>, including one on your computer (<code>npm run runner</code>), which works offline. That
        runner has no sandbox, so only use it with code you trust.
      </p>
      <p>
        Every reference solution, worked example and drill on the site was compiled and run with the real Rust compiler when the site was built, so the expected outputs are real, not
        typed by hand.
      </p>

      <h2>Your data</h2>
      <p>
        No account, no ads, no analytics. Your progress, settings and code are saved in this browser. Your code is sent to the runner when you press Check or Run, and your progress leaves the
        browser only when you share, export or sync it. The details, and the rules for using the site, are in <Link to="/terms">Terms and privacy</Link>.
      </p>

      <h2>Credits and trademarks</h2>
      <ul>
        <li>
          <b>Rust</b> and the Rust logo are trademarks of the <A href="https://rustfoundation.org/">Rust Foundation</A>. RustArena is an independent learning site; it is not
          affiliated with or endorsed by the Rust Foundation or the Rust Project. We refer to Rust by name to say what this site teaches, and we don't use the Rust logo: the crab in our
          logo is our own drawing. See the <A href="https://rustfoundation.org/policy/rust-trademark-policy/">Rust Foundation's trademark policy</A>.
        </li>
        <li>
          <b>Ferris the crab</b>, the Rust community's unofficial mascot, was created by Karen Rustad Tölva and dedicated to the public domain (CC0). The Ferris artwork comes from{" "}
          <A href="https://rustacean.net/">rustacean.net</A>.
        </li>
        <li>
          The course was first planned with the help of the community Rust roadmap at <A href="https://roadmap.sh/rust">roadmap.sh/rust</A>. RustArena isn't affiliated with it.
        </li>
        <li>
          Code runs on the <A href="https://github.com/rust-lang/rust-playground">Rust Playground</A>. Error explanations link to the official{" "}
          <A href="https://doc.rust-lang.org/error_codes/error-index.html">Rust error codes index</A>.
        </li>
        <li>
          Built with React, React Router, CodeMirror, Vite, marked, Lucide icons, and the Inter and JetBrains Mono fonts: see{" "}
          <a href={PACKAGE_LICENSES_URL}>their license texts</a> and the <A href={NOTICES_URL}>third-party notices</A>.
        </li>
        <li>
          RustArena is a sister site of <A href="https://cpparena.com">C/C++ Arena</A>, <A href="https://javaarena.com">Java Arena</A> and <A href="https://pythonarena.org">Python Arena</A>, and shares their design.
        </li>
      </ul>

      <h2>Help improve it</h2>
      <p>
        Found a mistake, a confusing hint, or a correct answer marked wrong? Every exercise has a <b>Report a problem</b> link, or open an issue on{" "}
        <A href={REPO_URL}>GitHub</A>. The lessons are YAML files; the repository's <code>docs/AUTHORING.md</code> explains how to write and check them.
      </p>
      <p>
        Contact: <a href={CONTACT_URL}>{CONTACT_EMAIL}</a>, for misuse, copyright and anything private.
      </p>
    </article>
  );
}
