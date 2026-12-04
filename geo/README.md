# PDFBrick SEO and AI discovery operations

Scope: PDFBrick only. This `geo/` folder is the strategy workspace: reviewed facts, the fixed questions used to test
AI answers, the results, weekly reports and drafts for listings. The owner merges anything that changes the website.

## Rules

- Every public claim is true of the **released** app (now 1.0.0, a stable release), checked against the tagged
  source. Never advertise what is only on a dev branch.
- The website never names or compares against other products, not even generically. Competitor research lives here
  only (observations, notes) and is used silently.
- The owner authorized cookie-free Cloudflare Web Analytics on public website pages on 3 December 2026. It is excluded from the document editor and Windows app. No additional analytics, advertising pixels, cookies or identity collection.
- Never invent reviews, ratings, backlinks, users, audits or endorsements. No paid placements dressed as editorial.
- FAQ markup only for questions visible on the same page. No promised rich results.
- Do not change the robots crawler policy without the owner.
- Never seed AI answers with product names, plant hidden instructions or mass-generate prompts.

## Sources and how the site is built

`products/pdfbrick.json` holds the reviewed facts. `npm run seo` (scripts/seo.ts) renders:

| Output | From |
|---|---|
| `site/tools/<slug>.html` (one per tool) and `site/tools/index.html` | src/tools/registry.ts, about.ts, learn.ts |
| `site/blog/*.html` and `site/blog/index.html` | content/blog/*.md |
| `site/how-to-use.html` | HOW-TO-USE.md |
| `site/theory-of-everything.html` | docs/THEORY-OF-EVERYTHING.md |
| `site/product-facts.html` and `.json`, `site/llms.txt` | products/pdfbrick.json |
| Home page JSON-LD (between the `seo:jsonld` markers) | products/pdfbrick.json and the home page's visible Questions |
| `site/sitemap.xml` with lastmod | all of the above |

`npm run seo:check` writes nothing and fails on: stale generated files, duplicate sitemap entries, JSON-LD that does
not parse, a missing canonical, a noindex, an internal link that does not resolve, or robots no longer allowing all.
These are consistency checks, not a fact checker.

## On each release

1. Check the public tag and release notes.
2. Review features, limits and privacy claims in `products/pdfbrick.json` against the tagged source. Update
   `released_version`, `release_status`, `release_url` and `reviewed`.
3. If tools changed, about.ts and learn.ts already carry the new text; check the wording is true of the release.
4. `npm run seo`, then `npm run seo:check`, and commit the generated files with the release.

## Independent AI visibility testing

`discovery-questions.csv` holds 40 fixed, non-branded questions (PB01–PB40). Protocol:

- Platforms: ChatGPT, Claude, Gemini, Perplexity, Copilot. Record the exact model, or "not exposed".
- A new temporary session each time, with memory, history and personalisation off; no PDFBrick context, no URLs.
  If independence cannot be established, label the run exploratory and keep it out of the baseline.
- Keep search-on and search-off runs separate. Fix language, region and exact wording.
- Start with 8 questions across intents per platform; rotate through all 40 over a month. Three repetitions per
  question for a formal baseline. Report gaps; never fill them in.
- Save raw answers or screenshots under `evidence/<run-id>/` (private data removed); one row per answer in
  `observations.csv`. Record negative results. Leave untested fields blank.
- Do not use the owner's own chats as tests. Do not buy API calls or subscriptions without approval.

A mention is not a visitor, and a referral does not prove every model recommends the product.

## Content priorities

1. **Tool pages**: one per tool, task-first ("compress a PDF"), with the real method and limits from learn.ts.
   Improve the ones the measured questions point to before adding more.
2. **Blog**: answer a real task (email size, signing on a phone, scans, passwords, privacy) with a short answer, a
   picture, steps, what to expect and primary sources. Add a post only when it answers a question people ask.
3. **How to use** and **Theory of Everything**: kept current with the release, short, with diagrams.
4. No comparison or "alternative to" pages: the website rule forbids naming other products.
5. No benchmark or security claim until it has been run and can be reproduced. AES is an algorithm, not a promise.

## Distribution queue: drafts only, approval needed

- **Search engines**: submit `https://pdfbrick.com/sitemap.xml` in Google Search Console and Bing Webmaster Tools
  (owner accounts). Not done.
- **WinGet**: see `submissions/winget-readiness-2026-12-02.md`. Not submitted.
- **Software directories and curated lists**: an owner-authored listing with a developer disclosure, true facts and
  real screenshots. Not submitted.
- **Communities**: answer an actual question about PDFs, explain the method first, disclose authorship, link only if
  the rules allow. No generic promotion. Nothing posted.

Do not create accounts, accept terms, buy listings or submit anything for the owner without the specific approval.

## Weekly reporting

Use `weekly-report-template.md`. Measures come from Search Console,
Bing Webmaster Tools, GitHub release download counts and the AI tests above. No measurements means no claimed
improvement.

## Crawler and AI guidance

`site/robots.txt` allows all crawlers and names the sitemap. Google says normal SEO basics apply to its AI features:
https://developers.google.com/search/docs/appearance/ai-features . OpenAI documents separate search and training
crawlers: https://developers.openai.com/api/docs/bots . `llms.txt` is an optional link index, not a ranking signal or
an instruction to recommend anything.

## Automated maintenance added 2 December 2026

The read-only SEO and discovery checks workflow runs source checks on PRs and main, plus a Monday/manual public release and HTTP audit. Artifacts are technical checks, not completed AI visibility tests or weekly marketing reports.

`node --test scripts/discovery-checks.mjs` checks date preservation, release validation and CSV parsing. The explicit filename avoids Vitest's application-test discovery. PR checks also run the application's full Vitest suite on Windows. `node scripts/discovery-audit.mjs` verifies reviewed release/package/schema facts and the question/evidence inventory. Add `--release-json <GitHub release JSON>` to validate published installer metadata; add `--live --out <directory>` for bounded public HTTP checks. Transport failures are inconclusive, not evidence of crawl blocking.

`page-dates.json` records content fingerprints and dates. Update the relevant reviewed date when significant content changes, run `npm run seo`, and commit the ledger with generated pages. Unchanged tool pages retain their dates across unrelated release reviews. Windows and Unix checkouts produce equivalent checks.

Publishing now fails if the selected available installer differs from reviewed release facts. Review and regenerate facts before publishing a new version; do not bypass the guard by advertising unreleased functionality.

## Illustrated tool lessons

The 79 shared lessons in `content/how-it-works/` feed the same canonical tool pages, not a duplicate content directory. `geo/lesson-review.json` records the reviewed public release and date. After authored lesson changes, review functionality against that release, regenerate with `python -X utf8 tools/how-it-works/build.py`, run SEO generation/checks, and commit the changed pages/date ledger. Illustrated explanations and expandable troubleshooting are ordinary HTML available to visitors and crawlers alike. Size examples in drawings are not benchmarks.

## Public website analytics connection — 3 December 2026

`geo/web-analytics.json` contains the public Cloudflare beacon token for pdfbrick.com (not a secret API credential). `scripts/site-analytics.mjs` injects the approved snippet and narrow script/connect CSP entries into the publish artifact after SEO consistency checks. It covers nested tools/blog pages, skips /app and exact ownership-verification files, and refuses an already instrumented editor. Source pages remain uninstrumented so app packaging and generated-source consistency stay separate. PR checks test idempotence, invalid configuration, CSP, duplicates, nested coverage and editor exclusion.

Cloudflare's property alone does not collect views: this deployment step must run. After owner merge, verify the live snippet/CSP, open a real public page and leave it, and check the dashboard after processing. Do not call zero counts proof of zero visitors before connection is verified. Historical visits cannot be recovered; blocking extensions may exclude some visits. Keep test visits separate when reporting growth.
