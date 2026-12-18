# Cardflow Pages hosts

Create two public repositories under `siva-sub`. In each, select **Settings → Pages → GitHub Actions**, set the custom domain below, and copy only the indicated template to `.github/workflows/pages.yml`.

- **cardflow.work** — `web.yml`. Replace `SOURCE_SHA_HERE` with the full 40-character commit SHA from `siva-sub/cardflow` containing the desired `site/`.
- **app.cardflow.work** — `scanner.yml`. Publishes the verified v1.6.1 release. Update the version, URL and SHA-256 together for a new release.

Push to `main` or run the workflow manually. Enable HTTPS once DNS and certificates are ready.

Leave https://siva-sub.github.io/cardflow/ unchanged for existing installs. The scanner is publicly served, but local data stays on its original browser origin and does not transfer to the new host.
