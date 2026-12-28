#!/bin/bash
# The kit (npm run kit) as the one file people download, for every kind of processor, with its checksum.
#   scripts/kit-files.sh OUT-FOLDER
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: scripts/kit-files.sh OUT-FOLDER   (after npm run kit)" >&2; exit 2; }
out=$(realpath -m "$1"); cd "$(dirname "$0")/.."
stop() { echo "$*" >&2; exit 1; }
[ -f kit/dist/kit.js ] || stop "run npm run kit first"
version() { sed -nE '0,/"version"/s/^ *"version": *"([^"]+)".*/\1/p' "$1"; }
[ "$(version kit/dist/package.json)" = "$(version package.json)" ] || stop "kit/dist is of version $(version kit/dist/package.json), not $(version package.json): run npm run kit again"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r kit/dist "$work/pdfbrick-kit"; cp NOTICE kit/README.md "$work/pdfbrick-kit/"
# only code and data that every processor reads the same way: plain files of the kinds listed here, and none that begins
# as a program made for one of them does (Linux, Windows, Mac), whatever it is called
odd=$(find "$work/pdfbrick-kit" ! -type d ! -type f -printf '%P\n'); [ -z "$odd" ] || stop "not a plain file: $odd"
while IFS= read -r -d '' f; do
  case ${f##*/} in LICENSE | NOTICE | *.js | *.mjs | *.wasm | *.ttf | *.json | *.md | *.txt | *.d.ts) ;; *) stop "${f##*/} is not a kind of file the kit has: if it runs on every processor, add its kind in scripts/kit-files.sh" ;; esac
  case $(head -c4 "$f" | od -An -tx1 | tr -d ' ') in 7f454c46 | 4d5a* | cffaedfe | cefaedfe | feedfacf | feedface | cafebabe) stop "${f##*/} is made for one kind of processor" ;; esac
done < <(find "$work/pdfbrick-kit" -type f -print0)
chmod -R u=rwX,go=rX "$work/pdfbrick-kit"
mkdir -p "$out"
tar -C "$work" --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$(stat -c %Y package.json)" -cf - pdfbrick-kit | gzip -9n > "$out/PDFBrick-kit.tar.gz"
cd "$out"; sha256sum PDFBrick-kit.tar.gz > PDFBrick-kit.tar.gz.sha256; ls -l PDFBrick-kit*
