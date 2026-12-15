# PDFBrick SEO and AI discovery: handover

*What was built on 2 December 2026 (branch `seo-geo`), how to keep it true, and what to do next.*

## Rules (do not break)

- Every claim must be true of the **released** app (1.0.0, stable release). Facts live in
  `geo/products/pdfbrick.json`; review them on every release.
- The website never names or compares other products.
- Owner authorized cookie-free Cloudflare Web Analytics on public website pages on 3 December 2026. Keep it out of the document editor and Windows app. No other analytics, cookies, advertising pixels or identity collection.
- No invented reviews, ratings, users, backlinks or endorsements.
- FAQ markup only for questions visible on the page.
- `site/robots.txt` stays "allow all" unless the owner decides otherwise.
- Nothing is submitted, posted or merged to `main` without the owner.

## How the site is built

```
geo/products/pdfbrick.json ─┐
src/tools/registry.ts       │
src/tools/about.ts, learn.ts├─► npm run seo (scripts/seo.ts) ─► site/tools/*.html   (a page for each tool + index)
content/blog/*.md           │                                ─► site/blog/*.html    (10 posts + index)
HOW-TO-USE.md               │                                ─► site/how-to-use.html
docs/THEORY-OF-EVERYTHING.md│                                ─► site/theory-of-everything.html
site/index.html (Questions) ┘                                ─► site/product-facts.html, .json, site/llms.txt
                                                             ─► home JSON-LD, site/sitemap.xml (98 addresses)
```

- `npm run seo` writes everything; `npm run seo:check` writes nothing and fails if a generated file is stale, a link
  is broken, JSON-LD does not parse, a canonical is missing or robots changed. The website workflow runs the check.
- Shared look for these pages: `site/assets/page.css` (same tokens as the home page, light and dark).
- Share card: `site/assets/og.png` (1200 × 630).

## Pages and what they aim at

| Page | Searches it answers |
|---|---|
| `/tools/compress-pdf.html` and 78 more | "compress pdf", "merge pdf", "ocr pdf", "sign pdf" … one task each |
| `/blog/compress-pdf-for-email.html` | PDF too big to email |
| `/blog/keep-a-private-pdf-private.html` | Keeping a private PDF private |
| `/blog/sign-pdf-on-phone.html` | Sign a PDF on a phone |
| `/blog/make-scanned-pdf-searchable.html` | Make a scan searchable / OCR |
| `/blog/remove-password-from-pdf.html` | Remove a PDF password |
| `/how-to-use.html` | How to use PDFBrick |
| `/theory-of-everything.html` | How PDFBrick works (also good for AI answers) |
| `/product-facts.html` + `/llms.txt` | A plain fact sheet for search engines and AI |

Each page has its own title, description, canonical, share card and structured data (SoftwareApplication, WebSite,
FAQPage, BreadcrumbList, ItemList, BlogPosting, TechArticle).

## Next steps (owner)

1. Merge `seo-geo` to `main` when happy; the website publishes from `main`.
2. **Google Search Console**: add `pdfbrick.com` (DNS check), submit `https://pdfbrick.com/sitemap.xml`, request
   indexing for the home page, `/tools/` and `/blog/`.
3. **Bing Webmaster Tools**: import from Search Console or submit the same sitemap.
4. Run the first AI discovery tests from `geo/discovery-questions.csv` (protocol in `geo/README.md`) and log them in
   `geo/observations.csv`.
5. After a few weeks, fill in `geo/weekly-report-template.md` with Search Console data and grow the pages the
   real queries point to.
6. WinGet: wait for a stable release; notes in `geo/submissions/winget-readiness-2026-12-02.md`.

## Fixed while writing

- The OCR "how it works" text in `src/tools/learn.ts` said it "works with no internet at all", which is true only for
  the Windows app. It now says PDFBrick Web downloads a language once, then keeps it (the app and the tool page share
  this text).

## On each release

Update `geo/products/pdfbrick.json` (version, status, release URL, reviewed date, any changed limits), then
`npm run seo` and `npm run seo:check`, and commit the generated files with the release.

## Illustrated lessons connected to SEO — 3 December 2026

All 79 `content/how-it-works/*.md` lessons now feed the existing tool-page URLs through `scripts/tool-lessons.mjs`. Pictures and the main question appear first; While it runs, If it fails and Read more use native expandable HTML. The text is present in the initial HTML, without app execution or a bot-only version. No duplicate lesson URL set is created.

Author changes in `tools/how-it-works/` and run `python -X utf8 tools/how-it-works/build.py` to regenerate the app/Markdown lessons. Review claims against the public release, update `geo/lesson-review.json`, then run `npm run seo` and `npm run seo:check`. Commit the Markdown, generated pages and date ledger together. Release-version mismatches fail rather than publishing unreviewed new features. New tool lessons require real tool IDs, source paths and the expected sections; Node checks enforce this.

The lesson integration adds TechArticle data with citations pinned to the reviewed public tag, matches existing reading-page colours, and links to relevant blog guides. Only materially changed tool pages get the lesson review date; the other sitemap dates stay unchanged. FAQ data still describes the visible questions. The OCR offline answer explicitly explains the browser's first language download.

## Public website analytics connection — 3 December 2026

`geo/web-analytics.json` contains the public Cloudflare beacon token for pdfbrick.com (not a secret API credential). `scripts/site-analytics.mjs` injects the approved snippet and narrow script/connect CSP entries into the publish artifact after SEO consistency checks. It covers nested tools/blog pages, skips /app and exact ownership-verification files, and refuses an already instrumented editor. Source pages remain uninstrumented so app packaging and generated-source consistency stay separate. PR checks test idempotence, invalid configuration, CSP, duplicates, nested coverage and editor exclusion.

Cloudflare's property alone does not collect views: this deployment step must run. After owner merge, verify the live snippet/CSP, open a real public page and leave it, and check the dashboard after processing. Do not call zero counts proof of zero visitors before connection is verified. Historical visits cannot be recovered; blocking extensions may exclude some visits. Keep test visits separate when reporting growth.
