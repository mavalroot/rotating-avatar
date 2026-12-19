import { getStore } from "@netlify/blobs";
import { serveImage } from "./lib/collections.mjs";

export default async (request) => {
  try {
    return await serveImage(request, getStore("rotate-images"));
  } catch (error) {
    console.error("Failed to serve image collection:", error);
    return new Response("Unable to load the image. Please try again later.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
};

export const config = { path: "/r/:id" };
