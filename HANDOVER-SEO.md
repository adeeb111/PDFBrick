# PDFBrick SEO and AI discovery: handover

*What was built on 2 December 2026 (branch `seo-geo`), how to keep it true, and what to do next.*

## Rules (do not break)

- Every claim must be true of the **released** app (1.0.0, stable release). Facts live in
  `geo/products/pdfbrick.json`; review them on every release.
- The website never names or compares other products.
- No analytics, cookies or tracking on the website.
- No invented reviews, ratings, users, backlinks or endorsements.
- FAQ markup only for questions visible on the page.
- `site/robots.txt` stays "allow all" unless the owner decides otherwise.
- Nothing is submitted, posted or merged to `main` without the owner.

## How the site is built

```
geo/products/pdfbrick.json ─┐
src/tools/registry.ts       │
src/tools/about.ts, learn.ts├─► npm run seo (scripts/seo.ts) ─► site/tools/*.html   (a page for each tool + index)
content/blog/*.md           │                                ─► site/blog/*.html    (5 posts + index)
HOW-TO-USE.md               │                                ─► site/how-to-use.html
docs/THEORY-OF-EVERYTHING.md│                                ─► site/theory-of-everything.html
site/index.html (Questions) ┘                                ─► site/product-facts.html, .json, site/llms.txt
                                                             ─► home JSON-LD, site/sitemap.xml (93 addresses)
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
