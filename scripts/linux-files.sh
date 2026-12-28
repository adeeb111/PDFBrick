#!/bin/bash
# The Linux files people download, from what `npx tauri build` made: always the same names, each with its checksum.
#   scripts/linux-files.sh BUNDLE-FOLDER OUT-FOLDER      (BUNDLE-FOLDER: src-tauri/target/release/bundle)
# The .deb is packed again for two reasons. Debian reads 1.4.0-beta.1 as newer than 1.4.0, so the final version would be
# refused as a step back: 1.4.0~beta.1 is what it calls a version before 1.4.0. And its changelog has to be in Debian's
# form, made here from this version's part of CHANGELOG.md.
set -euo pipefail
[ $# -eq 2 ] || { echo "usage: scripts/linux-files.sh src-tauri/target/release/bundle OUT-FOLDER   (after npx tauri build)" >&2; exit 2; }
bundle=$1 out=$2 here=$(cd "$(dirname "$0")/.." && pwd)
stop() { echo "$*" >&2; exit 1; }
one() { local found=("$bundle"/$1); [ ${#found[@]} -eq 1 ] && [ -f "${found[0]}" ] || stop "expected one $1 in $bundle"; printf '%s' "${found[0]}"; }
deb=$(one 'deb/*.deb') image=$(one 'appimage/*.AppImage')
version=$(sed -nE '0,/"version"/s/^ *"version": *"([^"]+)".*/\1/p' "$here/package.json")
# both are of this version, and for one kind of computer: an older build left in the folder is not packed as a new one
[ "$(dpkg-deb -f "$deb" Version)" = "$version" ] || stop "$deb is version $(dpkg-deb -f "$deb" Version), not $version: build it again"
[[ ${image##*/} == *"_${version}_"* ]] || stop "$image is not of version $version: build it again"
case $(dpkg-deb -f "$deb" Architecture) in amd64) arch=x64 machine=3e00 ;; arm64) arch=arm64 machine=b700 ;; *) stop "not a kind of computer PDFBrick is made for" ;; esac
[ "$(od -An -tx1 -j18 -N2 "$image" | tr -d ' ')" = "$machine" ] || stop "$image is not for $arch, as the .deb is"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
dpkg-deb -R "$deb" "$work/deb"
sed -i -E '/^Version: /s/-/~/' "$work/deb/DEBIAN/control"
{
  echo "pdfbrick (${version/-/\~}) unstable; urgency=medium"; echo
  # "- a line" and what goes on under it; the part's own headings are in [brackets], as Debian does
  awk -v want="## ${version/-beta./ beta }" '{ sub(/\r$/, "") } /^## / { on = $0 == want; next } !on || /^$/ { next } /^### / { print "  [ " substr($0, 5) " ]"; next } /^- / { print "  * " substr($0, 3); next } { sub(/^ */, ""); print "    " $0 }' "$here/CHANGELOG.md" > "$work/changes"
  [ -s "$work/changes" ] && cat "$work/changes" || echo "  * See https://github.com/adeeb111/PDFBrick/releases/tag/v$version"
  echo; echo " -- $(dpkg-deb -f "$deb" Maintainer)  $(LC_ALL=C date -uR -r "$here/CHANGELOG.md")"
} | gzip -9n > "$work/deb/usr/share/doc/pdfbrick/changelog.gz"
(cd "$work/deb" && find . -type f -not -path './DEBIAN/*' -printf '%P\0' | sort -z | xargs -0 md5sum > DEBIAN/md5sums)
find "$work/deb" -type d -exec chmod 755 {} +
mkdir -p "$out"
dpkg-deb --root-owner-group -Zxz -b "$work/deb" "$out/PDFBrick-linux-$arch.deb" >/dev/null
cp "$image" "$out/PDFBrick-linux-$arch.AppImage"; chmod 755 "$out/PDFBrick-linux-$arch.AppImage"
cd "$out"
for f in "PDFBrick-linux-$arch.deb" "PDFBrick-linux-$arch.AppImage"; do sha256sum "$f" > "$f.sha256"; done
ls -l
