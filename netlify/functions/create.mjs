import { getStore } from "@netlify/blobs";
import { createCollection } from "./lib/collections.mjs";

export default async (request) => {
  try {
    return await createCollection(request, getStore("rotate-images"));
  } catch (error) {
    console.error("Failed to create image collection:", error);
    return new Response("Unable to create the image link. Please try again later.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
};

export const config = {
  path: "/create",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
