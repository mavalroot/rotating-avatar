import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import sharp from "sharp";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_IMAGES = 10;
const MAX_PNG_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_PNG_BYTES = 12 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

function imageType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) return "image/gif";
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function page(title, content, status = 200) {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} — rotating-avatar</title><link rel="stylesheet" href="/style.css"></head>
<body><header class="site-header"><a class="brand" href="/">rotating<span>-avatar</span></a><span class="header-note">A little variety, everywhere.</span></header>
<main><section class="result">${content}</section></main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

function errorPage(message, status) {
  return page("Could not create link", `<h1>That didn’t work.</h1><p>${escapeHtml(message)}</p><p><a class="button" href="/">Try again</a></p>`, status);
}

export async function createCollection(request, store, password = process.env.UPLOAD_PASSWORD) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  if (!password || password.length < 20) {
    console.error("UPLOAD_PASSWORD must be configured with at least 20 characters.");
    return errorPage("Uploads are not configured. The site owner must set a strong upload password.", 503);
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    return errorPage("Please choose images using the upload form.", 400);
  }
  const length = Number(request.headers.get("content-length"));
  if (length > MAX_BYTES + 128 * 1024) return errorPage("Your images must be 3 MB total or less.", 413);

  let form;
  try {
    form = await request.formData();
  } catch (error) {
    console.error("Could not read the upload form:", error);
    return errorPage("We couldn’t read that upload. Please try again.", 400);
  }
  const submittedPasswords = form.getAll("password");
  const submittedPassword = submittedPasswords[0];
  if (submittedPasswords.length !== 1 || typeof submittedPassword !== "string" ||
      !timingSafeEqual(createHash("sha256").update(submittedPassword).digest(), createHash("sha256").update(password).digest())) {
    return errorPage("Incorrect upload password. Please try again.", 403);
  }
  const files = form.getAll("images");
  if (files.length < 2 || files.length > MAX_IMAGES || files.some((file) => typeof file === "string" || file.size === 0)) {
    return errorPage("Choose between 2 and 10 non-empty images.", 400);
  }
  if (files.reduce((total, file) => total + file.size, 0) > MAX_BYTES) {
    return errorPage("Your images must be 3 MB total or less.", 413);
  }

  const images = [];
  let totalPngBytes = 0;
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!imageType(bytes)) return errorPage("Only JPG, PNG, GIF, and WebP images are supported.", 400);
    let png;
    try {
      png = await sharp(bytes, { pages: 1, limitInputPixels: MAX_PIXELS, autoOrient: true }).png().toBuffer();
    } catch (error) {
      console.error("Could not convert uploaded image to PNG:", error);
      return errorPage("An image could not be converted. Check that it is valid and no larger than 16 megapixels.", 400);
    }
    totalPngBytes += png.length;
    if (png.length > MAX_PNG_BYTES || totalPngBytes > MAX_TOTAL_PNG_BYTES) {
      return errorPage("Converted PNGs must be at most 4 MiB each and 12 MiB total. Try smaller images.", 413);
    }
    images.push({ type: "image/png", data: png.toString("base64") });
  }

  const id = randomBytes(16).toString("hex");
  const result = await store.setJSON(id, images, { onlyIfNew: true });
  if (!result.modified) throw new Error("Could not allocate a unique collection ID");
  const url = new URL(`/r/${id}.png`, request.url).href;
  const safeUrl = escapeHtml(url);
  const embed = escapeHtml(`<img src="${url}" alt="Rotating image">`);
  return page("Your image link is ready", `<h1>Your link is ready.</h1>
    <p>Use this link anywhere that accepts an image URL. Save it somewhere safe; there’s no account to find it again.</p>
    <div class="result-box"><label for="link">Your image link</label><input id="link" value="${safeUrl}" readonly><p>Open the link to see an image. Refresh to request another.</p></div>
    <div class="result-box"><label for="embed">HTML embed</label><input id="embed" value="${embed}" readonly><p>Copy this into a page that accepts HTML.</p></div>
    <div class="result-actions"><a class="button" href="${safeUrl}">Open image <span aria-hidden="true">→</span></a><a href="/">Create another</a></div>
    <p>Some sites cache images. Random selection can also show the same image more than once.</p>`);
}

export async function serveImage(request, store, choose = randomInt) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const name = new URL(request.url).pathname.split("/").pop();
  const match = /^([a-f0-9]{32})(\.png)?$/.exec(name);
  if (!match) return new Response("Image collection not found", { status: 404 });
  const images = await store.get(match[1], { type: "json", consistency: "strong" });
  if (!images) return new Response("Image collection not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (match[2] && images.some((image) => image.type !== "image/png")) {
    return new Response("Image collection not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const image = images[choose(images.length)];
  const bytes = Buffer.from(image.data, "base64");
  return new Response(request.method === "HEAD" ? null : bytes, {
    headers: {
      "Content-Type": image.type,
      "Content-Length": String(bytes.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Netlify-CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox"
    }
  });
}
