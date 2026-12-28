#!/bin/bash
# Tries the downloaded kit on a clean system that has only Node 22: the example of its README, then every function.
#   scripts/kit-check.sh PDFBrick-kit.tar.gz     (kit/example/ of the repository is used for the second part)
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
tar xzf "$1" -C "$work"
for f in LICENSE NOTICE THIRD-PARTY-NOTICES.md THIRD-PARTY-LICENSES.txt README.md kit.js worker.js; do [ -s "$work/pdfbrick-kit/$f" ] || { echo "$f is missing" >&2; exit 1; }; done
cp "$here/tests/corpus/xelatex/kan.pdf" "$work/file.pdf"
# (the first ```js part of the README: others may follow it)
awk '/^```/ { if (on) exit; on = $0 == "```js"; next } on' "$work/pdfbrick-kit/README.md" > "$work/example.mjs"; [ -s "$work/example.mjs" ] || { echo "the README has no example" >&2; exit 1; }
(cd "$work" && timeout 120 node example.mjs && [ -s page-1.png ] && [ -s diagram.svg ])
mkdir -p "$work/kit" "$work/tests/fixtures"; mv "$work/pdfbrick-kit" "$work/kit/dist"; cp -r "$here/kit/example" "$work/kit/"; cp -r "$here/tests/fixtures/photos" "$work/tests/fixtures/"
timeout 300 node "$work/kit/example/check.mjs"
