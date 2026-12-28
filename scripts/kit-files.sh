#!/bin/bash
# The kit (npm run kit) as the one file people download, for every kind of processor, with its checksum.
#   scripts/kit-files.sh OUT-FOLDER
set -euo pipefail
cd "$(dirname "$0")/.."; out=$(realpath -m "$1")
[ -f kit/dist/kit.js ] || { echo "run npm run kit first" >&2; exit 1; }
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r kit/dist "$work/pdfbrick-kit"; cp NOTICE kit/README.md "$work/pdfbrick-kit/"
# only code and data that every processor reads the same way: a program made for one of them stops here
while IFS= read -r f; do [ "$(head -c4 "$f" | od -An -tx1 | tr -d ' ')" != 7f454c46 ] && [[ $f != *.node ]] || { echo "$f is made for one kind of processor" >&2; exit 1; }; done < <(find "$work" -type f)
chmod -R u=rwX,go=rX "$work/pdfbrick-kit"
mkdir -p "$out"
tar -C "$work" --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$(stat -c %Y package.json)" -cf - pdfbrick-kit | gzip -9n > "$out/PDFBrick-kit.tar.gz"
cd "$out"; sha256sum PDFBrick-kit.tar.gz > PDFBrick-kit.tar.gz.sha256; ls -l PDFBrick-kit*
