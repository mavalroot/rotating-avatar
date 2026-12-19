import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { createCollection, serveImage } from "../netlify/functions/lib/collections.mjs";

const PASSWORD = "test-password-for-uploads-only";

function store() {
  const entries = new Map();
  return {
    entries,
    async setJSON(key, value) { entries.set(key, value); return { modified: true }; },
    async get(key) { return entries.get(key) ?? null; }
  };
}

function upload(files, password = PASSWORD) {
  const form = new FormData();
  for (const file of files) form.append("images", file);
  if (password !== null) form.append("password", password);
  return new Request("https://example.net/create", { method: "POST", body: form });
}

async function image(format, color) {
  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: color } }).toFormat(format).toBuffer();
  return new File([bytes], `image.${format}`, { type: `image/${format}` });
}

test("converts different image formats to PNG and returns a .png URL", async () => {
  const db = store();
  const created = await createCollection(upload([await image("jpeg", "red"), await image("webp", "blue"), await image("gif", "green")]), db, PASSWORD);
  assert.equal(created.status, 200);
  const html = await created.text();
  const url = html.match(/https:\/\/example\.net\/r\/[a-f0-9]{32}\.png/)?.[0];
  assert.ok(url);
  for (let index = 0; index < 3; index++) {
    const response = await serveImage(new Request(url), db, () => index);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format, "png");
  }
  const head = await serveImage(new Request(url, { method: "HEAD" }), db, () => 1);
  assert.equal(head.status, 200);
  assert.equal((await head.arrayBuffer()).byteLength, 0);
});

test("preserves old extensionless links without mislabeling mixed collections", async () => {
  const db = store();
  const id = "a".repeat(32);
  await db.setJSON(id, [{ type: "image/gif", data: Buffer.from("GIF89a").toString("base64") }]);
  const response = await serveImage(new Request(`https://example.net/r/${id}`), db, () => 0);
  assert.equal(response.headers.get("content-type"), "image/gif");
  assert.equal((await serveImage(new Request(`https://example.net/r/${id}.png`), db)).status, 404);
});

test("uses the first frame of an animated GIF", async () => {
  const gif = Buffer.from("R0lGODlhAQABAPAAAP8AAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAAAAAACwAAAAAAQABAAACAkQBACH5BAAAAAAALAAAAAABAAEAgAAA/wAAAAICRAEAOw==", "base64");
  const db = store();
  const created = await createCollection(upload([new File([gif], "animated.gif"), await image("png", "blue")]), db, PASSWORD);
  const url = (await created.text()).match(/https:\/\/example\.net\/r\/[a-f0-9]{32}\.png/)?.[0];
  assert.ok(url);
  const response = await serveImage(new Request(url), db, () => 0);
  const pixels = await sharp(Buffer.from(await response.arrayBuffer())).removeAlpha().raw().toBuffer();
  assert.deepEqual([...pixels], [255, 0, 0]);
});

test("rejects missing, excessive, oversized, and unsupported images", async () => {
  const db = store();
  const png = await image("png", "red");
  assert.equal((await createCollection(upload([png]), db, PASSWORD)).status, 400);
  assert.equal((await createCollection(upload(Array(11).fill(png)), db, PASSWORD)).status, 400);
  assert.equal((await createCollection(upload([png, new File([new Uint8Array(3 * 1024 * 1024)], "large.png")]), db, PASSWORD)).status, 413);
  assert.equal((await createCollection(upload([png, new File(["not an image"], "fake.png", { type: "image/png" })]), db, PASSWORD)).status, 400);
});

test("requires a configured password and rejects unauthorized uploads without writing", async () => {
  const db = store();
  const png = await image("png", "red");
  const files = [png, png];
  assert.equal((await createCollection(upload(files, null), db, PASSWORD)).status, 403);
  assert.equal((await createCollection(upload(files, "incorrect"), db, PASSWORD)).status, 403);
  assert.equal((await createCollection(upload(files), db, "")).status, 503);
  assert.equal((await createCollection(upload(files), db, "too-short")).status, 503);
  assert.equal(db.entries.size, 0);
});

test("returns 404 for invalid and unknown collection IDs", async () => {
  const db = store();
  assert.equal((await serveImage(new Request("https://example.net/r/nope.png"), db)).status, 404);
  assert.equal((await serveImage(new Request(`https://example.net/r/${"a".repeat(32)}.png`), db)).status, 404);
});
