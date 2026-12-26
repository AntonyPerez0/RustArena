// Tests of links that carry data (src/lib/pack.ts): text comes back as it was, and a link that
// unpacks to far more than the site ever puts in one is refused before it fills the page.
// Run: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { MAX_SHARED_BYTES, MAX_TRANSFER_BYTES, packText, unpackText } from "../src/lib/pack.ts";

const link = (text) => deflateRawSync(text).toString("base64url");

test("text comes back as it was", async () => {
  const text = 'fn main() {\r\n    println!("\u00e4 \u{1f980}");\n}\n';
  assert.equal(await unpackText(await packText(text, MAX_SHARED_BYTES), MAX_SHARED_BYTES), text);
  await assert.rejects(unpackText("AAAA", MAX_SHARED_BYTES));
  await assert.rejects(unpackText("not a link!", MAX_SHARED_BYTES));
});

test("more than the limit is refused, and never made", async () => {
  for (const limit of [MAX_SHARED_BYTES, MAX_TRANSFER_BYTES]) {
    assert.equal((await unpackText(link(Buffer.alloc(limit, 32)), limit)).length, limit);
    await assert.rejects(unpackText(link(Buffer.alloc(limit + 1, 32)), limit), /too big/);
    await assert.rejects(unpackText(link(Buffer.alloc(60_000_000, 32)), limit), /too big/);
    await assert.rejects(packText(" ".repeat(limit + 1), limit), /too big/);
  }
});
