// Tests of the plain-English notes on compiler messages (src/grader/friendly.ts): text the
// compiler quotes from a program is shown as code, never read as Markdown or HTML.
// Run: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { marked } from "marked";
import { explain, parseDiagnostics } from "../src/grader/friendly.ts";

/** What the page shows: src/components/Markdown.tsx's InlineMd. */
const shown = (message) => marked.parseInline(explain(message), { async: false });

test("names from the program are shown as code", () => {
  assert.match(shown("unused variable: `total`"), /^<code>total<\/code> is never used\./);
  assert.match(shown("function `helper` is never used"), /^<code>helper<\/code> is defined but never called\./);
  assert.match(shown("value assigned to `x` is never read"), /stored in <code>x<\/code> is overwritten/);
  assert.match(shown("cannot find macro `printn` in this scope"), /called <code>printn!<\/code>\. Check the spelling/);
  assert.match(shown("literal out of range for `u8`"), /fit in a <code>u8<\/code>\. Use/);
});

test("markup in a compiler message stays text", () => {
  for (const name of ["a`<b title=x>bold</b>`c", "`<b title=x>", "a``<b title=x>``c", "a`[link](https://other.example)`c", "a`**<b title=x>**`"]) {
    for (const message of [`function \`${name}\` is never used`, `unused variable: \`${name}\``, `value assigned to \`${name}\` is never read`]) {
      const html = shown(message);
      const tags = [...html.replace(/<code>[^<]*<\/code>/g, "").matchAll(/<[^>]*>/g)].map((m) => m[0]);
      assert.deepEqual(tags, [], `${message} became ${html}`);
    }
  }
});

test("a message written by the program itself goes through the same path", () => {
  // compile_error! lets a program choose the words of a compiler message.
  const [d] = parseDiagnostics("error: function `a`<b title=x>`c` is never used\n --> src/main.rs:1:1\n", 5);
  assert.ok(d.friendly.includes("<b title=x>"));
  assert.ok(!/<b /.test(marked.parseInline(d.friendly, { async: false })));
});
