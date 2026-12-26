// Packs text into a short, URL-safe string (deflate + base64url), for links that carry data
// in the address: progress transfer links and shared playground code.
export const toB64url = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** The most a shared program's link holds, unpacked. A short link can unpack to far more, which would freeze the page. */
export const MAX_SHARED_BYTES = 1_000_000;
/** The same for a progress transfer link: many times what finishing everything on the site takes. */
export const MAX_TRANSFER_BYTES = 5_000_000;

/** Unpacks deflate-raw bytes; throws as soon as there are more than `limit`. */
async function inflate(bytes: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new Error("too big");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Throws when the text is over `limit` bytes, so a link that couldn't be opened is never made. */
export async function packText(text: string, limit: number): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > limit) throw new Error("too big");
  const packed = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw")));
  return toB64url(new Uint8Array(await packed.arrayBuffer()));
}

/** Throws when the link is damaged or unpacks to more than `limit` bytes. */
export async function unpackText(packed: string, limit: number): Promise<string> {
  return new TextDecoder().decode(await inflate(fromB64url(packed), limit));
}
