# Cardflow Pages hosts

Create two public repositories under `siva-sub`. In each, select **Settings → Pages → GitHub Actions**, set the custom domain below, and copy only the indicated template to `.github/workflows/pages.yml`.

- **cardflow.work** — `web.yml`. Replace `SOURCE_SHA_HERE` with the full 40-character commit SHA from `siva-sub/cardflow` containing the desired `site/`.
- **app.cardflow.work** — `scanner.yml`. Publishes the verified v1.7.1 release. Update the version, URL and SHA-256 together for a new release.

Push to `main` or run the workflow manually. Enable HTTPS once DNS and certificates are ready.

The website build includes a fresh [IndexNow ownership proof](https://www.indexnow.org/documentation) in the published root. For a manual notification, get the 32-character hex filename from the live deployment artifact, verify the response on the canonical host, and submit only changed public URLs. Use the current proof until the next release. No scanner data, automatic submissions or search-service credentials are involved.

To update the guides, edit `scripts/guides/` and run `npm run guides` (add `-- --art` to redraw the artwork). Run `npm run test:guides` before publishing. The bilingual art uses a local Chinese and Korean font such as WenQuanYi Zen Hei.

Leave https://siva-sub.github.io/cardflow/ unchanged for existing installs. The scanner is publicly served, but local data stays on its original browser origin and does not transfer to the new host.
