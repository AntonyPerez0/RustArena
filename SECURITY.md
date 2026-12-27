# Security

RustArena has no server of its own that runs code, and no accounts: programs are sent to the [Rust Playground](https://play.rust-lang.org), or to the runner a visitor chose in Settings. A bug that lets a shared link run code by itself, reach another site, or read or change what a visitor saved (such as their GitHub token for sync) is a security problem. So is anything that lets another website run programs through the local runner, or lets someone change what rustarena.app serves.

The local runner has no sandbox, on purpose: it's only for code you trust.

**Please report it privately.** On this repository's **Security** tab, choose **Report a vulnerability**, or email contact@rustarena.app.

The [terms](https://rustarena.app/terms/) say what the site and its links may not be used for. To report a shared link that breaks them, such as one used to deceive people, email contact@rustarena.app. Say what it does and where you found it, and include the link.
