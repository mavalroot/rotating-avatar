# Rotate Img

Create a link that serves a random uploaded image. The image URL returns image bytes directly, so embeds need no JavaScript and no account.

## Deploy to Netlify

Connect this project to Netlify. In the Netlify project's environment variables, set `UPLOAD_PASSWORD` to a unique, randomly generated secret of at least 20 characters, with the **Functions** scope enabled. For example, generate one locally with `openssl rand -hex 32` and enter it directly in Netlify; never commit it. Deploy or redeploy after setting or changing the variable. Uploads fail closed until it is configured.

Netlify detects `netlify.toml`, installs the dependency, and provides site-wide Netlify Blobs storage to the functions. Use the resulting HTTPS domain when uploading or embedding the image. Collections persist across deploys to the same Netlify site.

The `/create` function is configured for Netlify's per-IP rate limit of 5 requests per 60 seconds. Check the deploy log's post-processing stage to confirm that Netlify accepted the rule: invalid rules do not fail a deploy. Netlify's enforcement may take up to 10 seconds after the limit is exceeded, and distributed attempts are not covered by a single per-IP limit. Rate limiting does not work when running the function outside Netlify's edge.

For local development, install dependencies with `npm install`, link the project to a Netlify site with the environment variable configured, and use `netlify dev` via the [Netlify CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/). Run the focused tests with `npm test`.

## How it works

Upload 2–10 JPG, PNG, GIF, or WebP images, up to 3 MiB in total and 16 megapixels per image. Images are converted to PNG; animations use only their first frame. Converted PNGs must be at most 4 MiB each and 12 MiB total. The returned URL ends in `.png` and randomly selects an image for each request. Random selection can repeat an image, and third-party caches or image proxies can prevent a new request despite the no-cache headers. A forum may impose additional restrictions even on a `.png` URL.

Save the returned URL: there is no account, recovery, editing, or deletion interface. Anyone with the URL can view the collection's images. Do not upload private or sensitive images.

This is a minimal personal service, not a hardened public upload service. The password restricts creation, not image viewing. Uploads and image requests consume your Netlify resources and may incur costs; add storage quotas and a deletion process as needed.
# personal-randimg
