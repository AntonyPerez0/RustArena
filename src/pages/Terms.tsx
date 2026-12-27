import A from "../components/OutLink";
import { Link } from "../lib/router";
import { CONTACT_EMAIL, CONTACT_URL, LICENSE_URL, NEW_ADVISORY_URL, NEW_ISSUE_URL, NOTICES_URL, PACKAGE_LICENSES_URL } from "../lib/site";
import { useTitle } from "../lib/title";

// Every sentence here must stay true of the code. If the site starts to store, send or count
// anything new (for example with CF_BEACON_TOKEN, see vite.config.ts), change this page and its
// date first.
export default function Terms() {
  useTitle("Terms and privacy");
  return (
    <article className="narrow about md">
      <h1>Terms and privacy</h1>
      <p className="lead">The rules for using RustArena, and what happens to your data.</p>
      <p className="muted">Last updated: 27 December 2026.</p>
      <p>
        RustArena is a free learning site run by one person, Antony Perez. By using it you agree to these terms. Before your first run of code here, the site also asks you to accept them. If you
        don't agree with them, please don't use the site.
      </p>

      <h2 id="rules">Use it lawfully</h2>
      <p>RustArena is for learning to program. Don't use it, or links to it, to:</p>
      <ul>
        <li>attack, damage, overload or break into any computer, account, network or website;</li>
        <li>make or spread malware;</li>
        <li>deceive, threaten or harass anyone, or collect passwords or personal details;</li>
        <li>break the law, or someone's copyright or other rights.</li>
      </ul>
      <p>Only test security on systems you own or have clear permission to test.</p>

      <h2 id="your-code">You are responsible for your code</h2>
      <p>You are responsible for the code you write, run, copy or share, and for what it does, here or anywhere else.</p>
      <p>
        When you press <b>Check</b> or <b>Run</b>, your browser sends your code to the <A href="https://play.rust-lang.org">Rust Playground</A> (play.rust-lang.org), or to the runner you
        chose in <Link to="/settings#runner">Settings</Link>, which compiles and runs it. RustArena has no server of its own that runs code, so it doesn't receive your code, and nobody at
        RustArena reviews it, unless you send it in a report.
      </p>
      <p>The local runner runs programs directly on your computer with no sandbox: only use it with code you trust.</p>

      <h2 id="shared-programs">Programs other people share</h2>
      <p>
        A Playground link carries its program inside the link itself. RustArena doesn't receive, store or check the programs people share, unless someone reports one, and it
        doesn't endorse them. Whoever makes a link is responsible for what is in it. Read a shared program before you run it, and don't type passwords or personal details into it.
      </p>

      <h2 id="warranty">No warranty</h2>
      <p>
        RustArena is provided as is, without warranty of any kind. Lessons, checks and explanations can contain mistakes, and the site can change or stop at any time. It isn't professional
        advice, and certificates made here are not a recognized qualification and are not verified by anyone.
      </p>

      <h2 id="liability">Limits of liability</h2>
      <p>
        As far as the law allows, the author of RustArena isn't liable for any loss or damage that comes from using the site, from not being able to use it, or from code that you or other
        people write, run or share. Nothing here limits liability that the law doesn't allow to be limited. If part of these terms doesn't apply where you live, the rest still does.
      </p>

      <h2 id="report">Report misuse</h2>
      <p>
        If you see a link or program that breaks these rules, or something here that you believe infringes your copyright, please email <a href={CONTACT_URL}>{CONTACT_EMAIL}</a>. Say what it
        does and where you found it, and include the link. Your email is private, unlike a GitHub issue. RustArena can't delete a shared program, because it lives inside its link, so please
        also report it wherever the link was posted.
      </p>
      <p>
        For a mistake in a lesson, use <A href={NEW_ISSUE_URL}>Report a problem</A>. Those reports are public.
      </p>
      <p>
        Found a security problem in the site itself? Report it privately <A href={NEW_ADVISORY_URL}>on GitHub</A> or by email.
      </p>

      <h2 id="licenses">Licenses</h2>
      <p>
        The site's own code is under the <A href={LICENSE_URL}>MIT license</A>. The lessons are not: they are © 2026 Antony Perez, all rights reserved. You are free to learn from them here, and the
        code you write yourself is yours.
      </p>
      <p>
        The site is built with open-source packages, fonts and artwork that keep their own licenses: see the <A href={NOTICES_URL}>third-party notices</A> and{" "}
        <a href={PACKAGE_LICENSES_URL}>the packages' license texts</a>. These terms don't take away any rights that those licenses give you.
      </p>

      <h2 id="privacy">Privacy</h2>
      <p>No account, no ads, no analytics.</p>
      <p>
        <b>In your browser.</b> Your progress, settings and code are saved in this browser's storage, along with whether you accepted the terms, and when, and a copy of the site's pages
        so they work offline. Your progress leaves the browser only when you share, export or sync it. Clearing the browser's data for this site deletes all of it.
      </p>
      <p>
        <b>When you run code.</b> Check and Run send your code, its input and the exercise's tests to the runner. The Rust Playground is run by the Rust project, not by RustArena, and it
        receives your IP address like any site you contact. If you choose another runner in Settings, that runner receives them instead. The Rust Playground is a free, shared service with its
        own limits. If it's busy or stops answering, you can choose another runner in <Link to="/settings#runner">Settings</Link>. Don't put passwords, personal details or private code in
        programs you run.
      </p>
      <p>
        <b>What you choose to share.</b> Playground links, transfer links, QR codes and certificate links carry their data inside the link, after the # sign. Browsers don't send that part to
        the site, but anyone who has the link can read it. A certificate link has the name on the certificate in it, and a Pro Track one also has your repository's address if you gave it.
        Transfer links and progress files include both, and a progress file also has the code saved in your lessons and projects.
      </p>
      <p>
        <b>GitHub sync.</b> If you turn on GitHub sync, your GitHub token is kept in this browser's storage and sent only to GitHub, and your progress and saved code are kept in a secret gist
        in your own GitHub account. Secret means unlisted, not encrypted: anyone who has the gist's address can read it. Use a token with only the gist
        permission and an expiry date, and don't turn on sync on a shared or public computer.
      </p>
      <p>
        <b>Hosting.</b> The site is hosted on GitHub Pages and delivered through Cloudflare. As with any website, they receive your IP address and your browser's name and version when it
        loads a page, and use them to deliver and protect the site: see{" "}
        <A href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub's</A> and <A href="https://www.cloudflare.com/privacypolicy/">Cloudflare's</A>{" "}
        privacy statements.
      </p>
      <p>
        <b>Report a problem.</b> On an exercise, this link opens GitHub with a report filled in: the exercise's name and ID, its page if it has one, the code, your last result or answer, and your
        browser's name, version and operating system. GitHub receives these when you open the link, and what you submit there is public. The link at the bottom of each page fills in nothing.
      </p>
      <p>
        <b>Children and names.</b> RustArena isn't aimed at children under 13 and doesn't need personal details from anyone. A name you type for a{" "}
        <Link to="/certificate">certificate</Link> stays in this browser unless you share the certificate, or export or sync your progress.
      </p>
      <p>
        <b>Email.</b> If you email <a href={CONTACT_URL}>{CONTACT_EMAIL}</a>, the author receives your address and what you write. Cloudflare forwards the message to the author's inbox. What
        you send is used only to answer you and deal with your report. The legal basis is the author's legitimate interest in running the site safely and answering people. Emails are deleted
        within 12 months after the matter is closed, unless the law or an ongoing dispute requires keeping them longer. You can ask to see or delete your emails at any time. If you live in
        the EU, the EEA or the UK, you can also complain to your data protection authority.
      </p>
      <p>
        Questions about privacy: email <a href={CONTACT_URL}>{CONTACT_EMAIL}</a>.
      </p>

      <h2 id="changes">Changes to these terms</h2>
      <p>
        These terms can change. Changes apply from the "Last updated" date at the top, not to anything before it. The laws of the State of California, United States, apply to these terms,
        except where consumer protection laws of the place you live must apply instead.
      </p>
    </article>
  );
}
