# rotating-avatar

rotating-avatar creates one image URL that serves a randomly selected image from your collection. Use it in a forum signature, avatar, post, or anywhere else that accepts an image URL. The image is served directly: the forum does not need JavaScript, and you do not need an account in the app.

Uploads require your password. Viewing the resulting image does not, so anyone with its URL can view the images.

## How it works

1. Upload 2–10 images and enter your upload password.
2. The app converts the images to PNG and saves the collection in Netlify Blobs.
3. Copy the generated URL, which ends in `.png`, and paste it into your forum's image field. The result page also provides an HTML embed.
4. Each request to the URL randomly selects an image and returns its PNG data.

Random selection can return the same image more than once in a row. The app sends no-cache headers, but forums and image proxies may cache images anyway, so a change on every visit cannot be guaranteed. A forum may impose other restrictions even on a `.png` URL.

## Deploy to Netlify

1. Connect the project repository to Netlify and create a site. The included `netlify.toml` sets `public` as the publish directory and `netlify/functions` as the functions directory.
2. In **Project configuration → Environment variables**, add `UPLOAD_PASSWORD` with a unique, randomly generated secret of at least 20 characters. On the free plan, variables use all scopes; on plans that support choosing scopes, include **Functions**. Ensure the value is available in the deploy context you use.
3. Deploy or redeploy the site after setting or changing the password. Environment variable changes do not affect an existing deploy.
4. Open the site's HTTPS URL, upload images with your password, and save the generated link.
5. Check the deploy log's **post-processing** stage to confirm that Netlify accepted the rate-limit rule. Invalid rules do not fail a deploy.

You can generate a password locally with `openssl rand -hex 32`. Enter the result directly in Netlify; do not commit it, put it in `netlify.toml`, or share it. A variable in `netlify.toml` is not available to the functions at runtime. Uploads fail closed if `UPLOAD_PASSWORD` is missing or shorter than 20 characters.

Netlify's free tier supports the code-based rate-limit rule used here; an upgrade is not required for it. Netlify's free-tier usage limits still apply, and storage, function calls, and bandwidth may incur costs depending on your plan and usage.

## Image limits

- Uploads must contain 2–10 non-empty JPG, PNG, GIF, or WebP images, with a combined upload size of at most 3 MiB.
- Each image can have at most 16 megapixels.
- Images are converted to PNG; animated GIFs and WebP files use only the first frame.
- After conversion, each PNG must be at most 4 MiB, and the collection must total at most 12 MiB. Try smaller images if conversion exceeds those limits.

## Privacy and security

- The password protects collection creation, not image viewing. Anyone with a collection URL can request its images. Do not upload private or sensitive images.
- Save the generated URL somewhere safe. The app has no account, recovery, collection editing, or deletion interface.
- Collections are stored in the site's Netlify Blobs store and persist across deploys to the same site. The site-wide store is shared across deploy contexts.
- `/create` is configured for 5 requests per 60 seconds per IP and domain. Netlify may take up to 10 seconds to enforce the limit after it is exceeded; distributed attempts are not covered by a single per-IP limit. Rate limiting only applies at Netlify's edge, not when running the function locally.
- This is a minimal personal service, not a hardened public upload platform. Image requests also consume Netlify resources. Consider storage quotas and a deletion process for your needs.

## Find or delete a collection

The app stores each collection as one object in the `rotate-images` store. The store keeps its original name so existing collections remain accessible. Install the [Netlify CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/), then run these commands from the project directory and select the correct site:

```sh
netlify login
netlify link
netlify blobs:list rotate-images
```

Each listed key is a collection ID. If you have its image URL, the ID is the part between `/r/` and `.png`. If you lost the URL, substitute your site domain and a listed ID into:

```text
https://YOUR-SITE.netlify.app/r/COLLECTION_ID.png
```

Open the link and refresh it to help identify the collection. Random selection can repeat an image, so several refreshes do not guarantee you have seen every image. For collections created before PNG URLs were introduced, try the URL without `.png`.

Once you have identified a collection you no longer need, delete it with:

```sh
netlify blobs:delete rotate-images COLLECTION_ID
```

**This deletes the entire collection and breaks its link.** Confirm the site and ID before deleting. The app cannot delete individual images from a collection; create a new collection without them instead. A forum or image proxy may continue showing a cached copy after deletion.

## Local development

Install dependencies, link the project to a Netlify site with `UPLOAD_PASSWORD` configured, and run it using the [Netlify CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/):

```sh
npm install
netlify dev
```

Run the tests with:

```sh
npm test
```

## Troubleshooting

- **“Uploads are not configured”**: Check that `UPLOAD_PASSWORD` is set in Netlify's project environment variables, is at least 20 characters, and applies to the current deploy context. Redeploy after changing it.
- **“Incorrect upload password”**: Enter the exact configured value. If you changed it, redeploy and use the new value.
- **Too many requests**: Wait before trying again. The creation endpoint is rate-limited per IP.
- **The forum always shows the same image**: Try opening and refreshing the URL directly. Repeats are possible by chance; if it changes directly but not in the forum, the forum or an image proxy may be caching it.
- **The forum rejects the URL**: New links end in `.png` and serve PNG data, but the forum may have additional rules or block external images.
