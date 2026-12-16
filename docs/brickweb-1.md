# The .brickweb file, version 1.0

One captured website in one file. VeraXfer writes it, PDFBrick opens, checks, edits and exports it. The apps share this
file and nothing else: no ports, no messages between them.

Reference reader and writer: `src/web/brickweb/` (`zip.ts`, `archive.ts`). Test files: `tests/fixtures/brickweb/`.

## Container

A ZIP file, ZIP64 when needed. Names are UTF-8. Each part is stored (0) or deflated (8), never encrypted or split.

| Part | What it is |
| --- | --- |
| `mimetype` | First, stored: `application/vnd.brickweb+zip` |
| `manifest.json` | Names the website, gives its index and that index's SHA-256. At most 1 MiB |
| `index.json` | Every file of the website by path, with its SHA-256. At most 64 MiB |
| `versions/<id>.json` | The index of an earlier version |
| `assets/sha256/<64 lowercase hex>` | File contents, pages included, named by their own SHA-256 |
| `integrity/ready.json` | What PDFBrick found when the website was last made ready (below) |
| `integrity/tests.json` | The website's own tests |
| `studio/content.json` | Its collections (news, products), as PDFBrick edits them |
| `snapshots/` `search/`, anything else in `integrity/` and `studio/` | Kept for later 1.x versions. A reader ignores them; a writer carries them over |

Each content is kept once, however many paths or versions use it.

Two differences from the blueprint:

- Pages are in `assets/` with everything else, not in a `pages/` folder, so an unchanged page costs nothing in the next version.
- There is no `sitemap.json`. The index already lists every page, its title and its address; a second list could disagree.

## manifest.json

```json
{
  "format": "brickweb",
  "version": "1.0",
  "name": "Sample shop",
  "start": "index.html",
  "created": "2026-12-15T12:00:00.000Z",
  "modified": "2026-12-15T12:00:00.000Z",
  "generator": "VeraXfer 1.0",
  "source": { "url": "https://shop.example/", "captured": "2026-12-15T12:00:00Z", "scope": "site", "quality": "original" },
  "index": { "path": "index.json", "sha256": "<hex>", "size": 1234 },
  "versions": []
}
```

`start` is a path in the index. `source` and `note` (a few words on this version) may be left out. A capture writes
`versions` empty. `version` is `1.x`: a reader accepts every 1.x and refuses any other first number.

Never write cookies, sign-in headers, tokens or anything typed into a form, here or anywhere in the file.

## index.json

```json
{
  "files": {
    "index.html": { "sha256": "<hex>", "size": 860, "type": "text/html", "title": "Home", "url": "https://shop.example/", "captured": "2026-12-15T12:00:00Z" },
    "img/logo.png": { "sha256": "<hex>", "size": 79, "type": "image/png" }
  },
  "missing": [
    { "url": "https://shop.example/shop/photo.jpg", "path": "shop/photo.jpg", "from": "shop/lamps.html", "reason": "HTTP 404" }
  ]
}
```

`sha256`, `size` and `type` are required. `missing` lists what could not be captured and why; it is shown to the person,
so leave nothing out.

**Addresses in pages.** The writer changes links to captured pages and files into paths inside the website, relative to
the page (`../css/site.css`). Links to anything not captured keep their full address. `/css/site.css` is read from the top
of the website.

**Paths.** NFC, `/` between folders, at most 400 characters and 16 parts. No part is empty, starts with `.`, ends with a
space or `.`, is a Windows device name (`con`, `nul`, `com1`…), or has `\ : * ? " < > |` or a control character. No two
paths are the same when case is ignored, and no file is also a folder. A `?query` in an address has to become part of a
file name that follows these rules. `pathFor` in `src/web/brickweb/warc.ts` does this for addresses, and `toSite` there
makes captured answers into a website (redirects, other hosts, what is missing). VeraXfer can use both as they are.

## Versions

A save that changes the website moves the old `index.json` to `versions/<id>.json`, lists it in `versions` with `id`, `at`,
`note` and `index`, and writes a new index. Contents still used are copied as packed. PDFBrick keeps the first version (as
captured) and the latest nine; contents no version uses are dropped.

Saving only tests, collections or the seal makes no new version: `index.json` stays to the letter. The person can also
have the earlier versions taken out, which is what makes a file smaller after its pictures were shrunk.

## Ready to go online

PDFBrick's "Check it all" reads every file, every link and every test. When nothing is wrong it writes
`integrity/ready.json`:

```json
{ "index": "<sha256 of index.json>", "rules": "<sha256 of integrity/tests.json, or an empty string>", "policy": 1, "at": "2026-12-15T22:27:00.000Z", "by": "PDFBrick 1.2.0", "pages": 6, "broken": 0, "trackers": 0, "tests": { "passed": 12, "failed": 0 } }
```

It stands only while all of these hold: `index` is the hash in `manifest.json`; `rules` is the SHA-256 of
`integrity/tests.json` as it is in the file (an empty string when the file has none); `policy` is 1, the set of checks
described here. Any change to the website or to its tests breaks it, so nobody has to remember to remove it. A seal
without `rules` or `policy` does not stand.

Before VeraXfer puts a website online it should:

1. refuse the file if its structure or hashes are wrong;
2. look for a seal that still stands (`index`, `rules` and `policy`, above), with `broken` and `tests.failed` at 0; without one, say so and ask the person to
   check the website in PDFBrick, or to go on anyway;
3. send only the files listed in `index.json`. Nothing from `integrity/`, `studio/` or `versions/` goes online.

The seal says what was found. It is not a signature: anyone can write one. It guards against forgetting, not against a
forger.

## What a reader refuses

Before anything is used: a broken or split directory, more than 200,000 parts or 64 MiB of directory, names that lead out
(`..`, `\`, a drive, a leading `/`), the same name twice, parts that overlap, encryption, another packing method, a part
that claims to unpack beyond what deflate can do, an index whose hash is not the manifest's, a path against the rules
above, a content that is absent or of another size.

Each content is hashed when it is read, and refused if the hash is not its name. `tests/fixtures/brickweb/refused/`
has one file for each case, with the reasons in `reasons.json`. VeraXfer should refuse them all too.

## Showing a page

A `.brickweb` is content from a stranger. PDFBrick shows a page with scripts off, in a frame that can load nothing but what
the file holds. Outside links are named, not opened.

## Checking a writer

A file from VeraXfer is right when PDFBrick opens it, "Check every file is undamaged" finds nothing, and every page shows
with the network off. `sample-shop.brickweb` is a correct one to compare with.
