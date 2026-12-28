#!/bin/bash
# The Linux files people download, from what `npx tauri build` made: always the same names, each with its checksum.
#   scripts/linux-files.sh BUNDLE-FOLDER OUT-FOLDER      (BUNDLE-FOLDER: src-tauri/target/release/bundle)
# The .deb is packed again for one reason: Debian reads 1.4.0-beta.1 as newer than 1.4.0, so the final version would be
# refused as a step back. 1.4.0~beta.1 is what it calls a version before 1.4.0.
set -euo pipefail
bundle=$1 out=$2
one() { local found=("$bundle"/$1); [ ${#found[@]} -eq 1 ] && [ -f "${found[0]}" ] || { echo "expected one $1 in $bundle" >&2; exit 1; }; printf '%s' "${found[0]}"; }
deb=$(one 'deb/*.deb') image=$(one 'appimage/*.AppImage')
case $(dpkg-deb -f "$deb" Architecture) in amd64) arch=x64 ;; arm64) arch=arm64 ;; *) echo "not a kind of computer PDFBrick is made for" >&2; exit 1 ;; esac
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
dpkg-deb -R "$deb" "$work/deb"
sed -i -E '/^Version: /s/-/~/' "$work/deb/DEBIAN/control"
find "$work/deb" -type d -exec chmod 755 {} +
mkdir -p "$out"
dpkg-deb --root-owner-group -Zxz -b "$work/deb" "$out/PDFBrick-linux-$arch.deb" >/dev/null
cp "$image" "$out/PDFBrick-linux-$arch.AppImage"; chmod 755 "$out/PDFBrick-linux-$arch.AppImage"
cd "$out"
for f in "PDFBrick-linux-$arch.deb" "PDFBrick-linux-$arch.AppImage"; do sha256sum "$f" > "$f.sha256"; done
ls -l
