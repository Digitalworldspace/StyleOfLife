# Style Of Life website

Static site for https://styleoflife.co, hosted on GitHub Pages. Branch `main` is the live site.

## Folder map
- `index.html`, `jewelry.html`, `about.html`, `404.html`, `cart.html`, `contact.html`, `privacy.html`, `terms.html`: hand-written pages.
- `css/style.css`, `js/main.js`, `js/render.js`, `js/motion.js`, `js/scratch.js`: styles and scripts.
- `data/`: `products.json` (fallback copy of the product data), `banners.json`, `reviews.json`. Live product data comes from the database.
- `tools/build-seo.mjs`, `tools/guides-data.mjs`: the page generator and the guide texts.
- `admin.html`: owner admin page, set to noindex.

## Generated files (edit the script, not the output)
Product pages (`products/`), category pages, gift pages, `guides/`, `sitemap.xml`, `llms.txt`, `google-feed.xml` and `shipping-returns.html` are made by `node tools/build-seo.mjs`.

## Build and deploy
`.github/workflows/pages.yml` runs the build on every push to `main` and nightly at 21:30 UTC (3:00 AM India time), then publishes the site. `README.md`, `tools/` and `.github/` are not published.
