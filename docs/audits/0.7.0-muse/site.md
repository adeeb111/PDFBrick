# PDFBrick — Website + release machinery (hunters2/site)

- Scope: `site/`, `index.html` (app shell meta), `public/sw.js`, `site/sw.js`, `.github/workflows/pages.yml` + `windows.yml` (release/download parts only), `README.md`, `CHANGELOG.md`, `RELEASE-NOTES-0.7.0.md`, `docs/handover-0.7.md`.
- Repo: `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified). Read-only; nothing pushed, fixed, or filed. No live runs, no network fetches; render items labelled GUESSING.
- Exclusion: synthesis `PDFBrick-0.6.0-bug-hunt.md` + `hunters1/site.md` read first; nothing in there is re-reported (incl. plan.md staleness, privacy page absence, L2 two-column wall, ML7 tooltip — all already filed or fixed).
- Method: read the new Download logic end to end, counted site bricks vs registry, compared version strings and release notes vs changelog.

## Count

**27 new findings — 0 Critical · 0 High · 15 Medium · 10 Medium-Low · 2 Low. The ~50 target was NOT reached; reported plainly, no padding.**

## Medium

### M1 — Download fallback can point at a version that was never released (404)
- `.github/workflows/pages.yml:43-47` — CHECKED. If no release has an installer, `v` falls back to `package.json`'s version with no check that tag `v$v` exists. Bump the version on main before the release is published (the documented flow bumps it first) and a publish in that window links a non-existent release.

### M2 — Download version can outrun the site and the app it ships with
- `.github/workflows/pages.yml:31,43` — CHECKED. The checkout is always `ref: main`, but the version comes from the releases API. Publish a tester pre-release from a dev branch before merging and Download advertises its installer while `/app/` and the changelog link still serve main's older build.

### M3 — A manual rebuild that re-attaches an installer never moves Download
- `.github/workflows/pages.yml:22` — CHECKED. The publish job runs on `workflow_run` only when `workflow_run.event == 'release'`. A `workflow_dispatch` rebuild with a tag (the documented refresh path in `windows.yml`) re-uploads the installer but triggers no republish, so Download keeps pointing at the old version.

### M4 — A transient `gh api` failure aborts the whole site publish
- `.github/workflows/pages.yml:43` — CHECKED. The fallback to `package.json` only covers an empty tag. If the API call itself fails (rate limit, token), the step fails and no site is published at all — there is no retry and no keep-the-previous-version path.

### M5 — Nothing verifies the version placeholder was actually replaced
- `.github/workflows/pages.yml:47` — CHECKED. `sed` runs with no check afterwards. If the placeholder spelling drifts, the published site ships literal `v__PDFBRICK_VERSION__` links (see M6) and the workflow still reports success.

### M6 — The repo copy of the site has broken Download links as committed
- `site/index.html:411,522` — CHECKED. Both Download links and the install-dialog version line contain literal `__PDFBRICK_VERSION__`, replaced only by `pages.yml` at publish time. Any preview, fork, or local serve of `site/` offers a 404 (`.../releases/download/v__PDFBRICK_VERSION__/PDFBrick-Setup.exe`).

### M7 — No hash anywhere for the installer, and nothing publishes one
- `RELEASE-NOTES-0.7.0.md:1-5`, `site/index.html:522` — CHECKED. Neither the release notes, the site, nor `windows.yml` gives a SHA-256 (or any checksum) for `PDFBrick-Setup.exe`. A user told to click past an unknown-publisher warning has no way to check the file they got.

### M8 — The installer is still unsigned, with no signed alternative
- `RELEASE-NOTES-0.7.0.md:3-5`, `site/index.html:522` — CHECKED. Both repeat "publisher is unknown … choose More info, then Run anyway". No signing step exists in `windows.yml` and no date or condition for signing is stated anywhere in scope.

### M9 — The app shell still advertises 74 tools; the app now has 79
- `index.html:11` — CHECKED. Meta description says "74 free PDF tools", while the registry and the site wall both have 79 (verified 79/79). Search/social previews of `pdfbrick.com/app/` understate the app by five tools.

### M10 — README still promises a portable zip the release no longer ships
- `README.md:13,34` — CHECKED. "Windows installer and portable zip" and "The build attaches the installer and the portable zip". `windows.yml` attaches the installer only, and `CHANGELOG.md:55` (0.6.1) says the zip was removed deliberately. The README was never updated.

### M11 — The app service worker deletes the landing page's offline cache
- `public/sw.js:31-34` — CHECKED. On activate it keeps only the newest `pdfbrick-app-v2*` cache and deletes every other cache, including `pdfbrick-site-v1` (the site worker's cache, `site/sw.js:3`). Visit `/app/` and the landing page's offline copy is gone until the next online visit. (The site worker only deletes `pdfbrick-site-*`, so the damage is one-way.)

### M12 — The compare table still omits the second desktop-only converter
- `site/index.html:513-520` — CHECKED. The "Windows app or web?" table now lists "Word and PowerPoint to PDF — No" for Web, but HTML to PDF (tile: "Windows app only") has no row, so a reader of the table alone still cannot learn it is desktop-only.

### M13 — The Download button itself never shows which version it fetches
- `site/index.html:411` — CHECKED. The version appears only inside the "How to install" dialog (`:522`). A user clicking Download gets a tester build of an unnamed version, and cannot tell from the button whether it moved since their last visit.

### M14 — A release tag without the `v` prefix silently builds a 404 URL
- `.github/workflows/pages.yml:44-47` — CHECKED. `v=${tag#v}` strips one leading `v`, then the URL is built as `.../download/v$v/...`. A manually created release tagged `0.7.0` (no `v`) produces `.../download/v0.7.0/...`, which does not exist; nothing validates tag shape here (the `^v…` check lives only in `windows.yml`).

### M15 — The release notes' Fixed list omits most of the changelog's fixes
- `RELEASE-NOTES-0.7.0.md:14-18` vs `CHANGELOG.md:44-50` — CHECKED. The notes list three fixes (questions waiting, close/reload, AdGuard save); the changelog's Fixed section has seven more (dark-mode readability, typing a name/note, no-op Remove comments / Fill a form, OCR "already had text", thumbnail rewrite on scroll, crash recovery). The notes say "The full list is in CHANGELOG.md", but a tester reading only the release page will not know the other fixes exist to test.

## Medium-Low

### ML1 — Only the first 30 releases are ever considered
- `.github/workflows/pages.yml:43` — CHECKED. `gh api "repos/$REPO/releases"` has no `--paginate`; it returns 30 per page, newest first. Once there are 30 newer installer-less releases, the newest release with an installer is invisible and Download falls back to `package.json` (M1).

### ML2 — A push publish can cancel a release publish mid-run
- `.github/workflows/pages.yml:26` — CHECKED. `cancel-in-progress: true` on the `pages` group. A push to main while the release-triggered publish is building cancels it; the comment claims the job-level setting avoids this, but cancellation still applies to any in-progress run in the group, whichever trigger started it.

### ML3 — The site worker serves the homepage as any failed asset
- `site/sw.js:20` — CHECKED. Offline (or a failed fetch), a cache miss falls back to `caches.match('index.html')` for every request — including `icon-512.png`, `sitemap.xml`, `robots.txt`, and any font/image. The browser gets HTML with a 200 where it expected an image, font, or XML file.

### ML4 — The site cache name is hardcoded and never bumped
- `site/sw.js:3` — CHECKED. `CACHE = 'pdfbrick-site-v1'` is a fixed string. The network-first fetch handler mostly self-heals, but precached screenshots/fonts that are never re-requested (dialog images load lazily) can stay stale indefinitely after a same-name file changes.

### ML5 — The site worker registers HTTPS-only and swallows install failure
- `site/assets/site.js:146-149` — CHECKED. Registration requires `location.protocol === 'https:'` with `.catch(() => {})`. Plain-HTTP serving and any registration failure silently get no offline site, with no user-visible state. (Same class as hunters1 ML1, which covered the app worker; this is the separate site worker.)

### ML6 — The app worker keeps the lexicographically last cache, not the newest build
- `public/sw.js:31-33` — CHECKED. `mine.sort()` then `keep = mine.at(-1)` orders cache names as strings (`pdfbrick-app-v2 0.7.0 <ref> <sha>`). Ref/branch names sort before recency, so an older build's cache can be kept while the actual newest one is deleted.

### ML7 — If the offline file list fails to load, the app caches only its shell under a bare name
- `public/sw.js:13-22` — CHECKED. `listed()` returns `{version:'', files:[]}` on failure, so `CACHE` stays bare `pdfbrick-app-v2` and only `SHELL` is cached. Tool chunks and wasm then fail offline with the 504 message, and the bare-named cache can be deleted by the next activate (ML6) before it is ever used.

### ML8 — The 0.7.0 handover is stale about the version and the pin
- `docs/handover-0.7.md:12` — CHECKED. "Version numbers still say 0.6.1" and "last commit `c4be3d7`" — both false at this HEAD: `package.json`, `tauri.conf.json` and `Cargo.toml` all say 0.7.0 and HEAD is `08b2c75`. The next person picking up the handover starts from wrong state.

### ML9 — "What's new" names no version and shows no changes on the page
- `site/index.html:523` — CHECKED. The dialog says only "Every version's changes are listed in the project's changelog" with a link to `blob/main/CHANGELOG.md`. A visitor cannot tell from the site which version is current or what changed in it without leaving the page.

### ML10 — The FAQ's Mac/Linux/phone answer omits the Web-only limits
- `site/index.html:447` — CHECKED. "Mac, Linux or phone? Use PDFBrick Web in the browser." No qualifier and no pointer to the compare table, although two advertised converters do not work in Web at all.

## Low

### L1 — The `download` attribute on the installer link does nothing
- `site/index.html:411` — CHECKED. `download` on a cross-origin GitHub URL is ignored by browsers; the link navigates to GitHub, which redirects to the file host. Harmless, but the attribute promises behaviour the browser will not do.

### L2 — The site worker's precache list omits the social-preview image
- `site/sw.js:4-5` — CHECKED. `FILES` precaches the screenshots and icons but not `assets/icon-512.png` (the `og:image`, `site/index.html:15`). Offline, a shared-link preview fetch falls through to the index.html fallback (ML3) instead of the image.

## Verified, not findings

- Tool wall 79/79 ids match the registry; formats table 36 rows; `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` all say 0.7.0; CNAME is `pdfbrick.com`, matching canonical/og URLs.
- Fixed since hunters1 (not re-counted): `robots.txt` + `sitemap.xml` exist, the site page now has a CSP and `twitter:card`, the `home.webp` orphan is gone, the PDF formats row no longer says "40 more tools", site search now matches keywords (`site/assets/site.js` filters on name + description + keywords), the office/html tiles now say "Windows app only", the tooltip is now hidden after dismissal, and the app worker's navigate branch no longer caches error pages (`public/sw.js` checks `r.ok`).
