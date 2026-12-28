#!/bin/bash
# Tries the downloaded kit on a clean system that has only Node 22: the example of its README, then every function.
#   scripts/kit-check.sh PDFBrick-kit.tar.gz     (kit/example/ of the repository is used for the second part)
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
tar xzf "$1" -C "$work"
for f in LICENSE NOTICE THIRD-PARTY-NOTICES.md README.md kit.js worker.js; do [ -s "$work/pdfbrick-kit/$f" ] || { echo "$f is missing" >&2; exit 1; }; done
cp "$here/tests/corpus/xelatex/kan.pdf" "$work/file.pdf"
sed -n '/^```js$/,/^```$/p' "$work/pdfbrick-kit/README.md" | sed '1d;$d' > "$work/example.mjs"
(cd "$work" && timeout 120 node example.mjs && [ -s page-1.png ] && [ -s diagram.svg ])
mkdir -p "$work/kit" "$work/tests/fixtures"; mv "$work/pdfbrick-kit" "$work/kit/dist"; cp -r "$here/kit/example" "$work/kit/"; cp -r "$here/tests/fixtures/photos" "$work/tests/fixtures/"
timeout 300 node "$work/kit/example/check.mjs"
