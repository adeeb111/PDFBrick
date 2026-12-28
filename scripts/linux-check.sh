#!/bin/bash
# Tries the Linux files on a clean system, as root in a container of it (.github/workflows/linux.yml):
#   docker run --rm -v "$PWD:/w" -w /w debian:trixie bash scripts/linux-check.sh FILES-FOLDER x64|arm64 PICTURES-FOLDER
# Each one is started and must open a PDF: its window has the PDF's name, its page process runs, nothing crashed.
# The .deb is also installed over itself and removed, and must leave nothing behind.
set -euo pipefail
files=$1 arch=$2 pictures=$3 pdf=/tmp/Hello.pdf
export DEBIAN_FRONTEND=noninteractive LIBGL_ALWAYS_SOFTWARE=1
fail() { echo "FAILED: $*" >&2; exit 1; }
mkdir -p "$pictures"
cp tests/corpus/xelatex/kan.pdf "$pdf"

# opened PROGRAM NAME: starts it with the PDF as an ordinary person, and looks at it
opened() {
  local log=/tmp/$2.log
  runuser -u someone -- env HOME=/home/someone LIBGL_ALWAYS_SOFTWARE=1 dbus-run-session -- xvfb-run -a -s "-screen 0 1400x900x24" bash -c '
    "$1" "$2" > "$3" 2>&1 & app=$!
    for i in $(seq 90); do
      sleep 1
      kill -0 $app 2>/dev/null || { echo "it ended by itself" >&2; exit 1; }
      win=$(xdotool search --onlyvisible --name "Hello.pdf" 2>/dev/null | head -n1) && [ -n "$win" ] && break
    done
    sleep 6
    import -window root "$4" || true
    [ -n "${win:-}" ] || { echo "no window with Hello.pdf in its title" >&2; exit 1; }
    kill -0 $app 2>/dev/null || { echo "it ended after the PDF was open" >&2; exit 1; }
    pgrep -f WebKitWebProcess >/dev/null || { echo "its page process is gone" >&2; exit 1; }
    xprop -id "$win" WM_CLASS
    kill $app; wait $app 2>/dev/null || true
  ' _ "$1" "$pdf" "$log" "/tmp/$2.png" || { cp "/tmp/$2.png" "$pictures/" 2>/dev/null || true; cat "$log" >&2; fail "$2 did not open the PDF"; }
  cp "/tmp/$2.png" "$pictures/"
  if grep -iE "panicked|segmentation|core dumped|error while loading" "$log"; then fail "$2 reported a crash"; fi
  echo "$2: opened the PDF"
}

apt-get update -qq
apt-get install -y -qq --no-install-recommends xvfb xauth dbus dbus-x11 xdotool imagemagick x11-utils procps ca-certificates >/dev/null
id someone >/dev/null 2>&1 || useradd -m someone

# from here on, what a person does: sudo apt install ./PDFBrick-linux-x64.deb
find / -xdev -iname '*pdfbrick*' -not -path "$PWD/*" -not -path '/proc/*' 2>/dev/null | sort > /tmp/before
apt-get install -y -qq --no-install-recommends "$(realpath "$files")/PDFBrick-linux-$arch.deb" >/dev/null
dpkg -s pdfbrick | grep -E '^(Status|Version)'
[ -z "$(ldd /usr/bin/pdfbrick | grep 'not found')" ] || { ldd /usr/bin/pdfbrick; fail "a library is missing"; }
if command -v update-mime-database >/dev/null; then grep -q '\*\.brick$' /usr/share/mime/globs2 || fail "the system does not know .brick files"; fi
opened pdfbrick deb
# over itself, as an update does
apt-get install -y -qq --reinstall "$(realpath "$files")/PDFBrick-linux-$arch.deb" >/dev/null
[ "$(dpkg-query -W -f='${db:Status-Abbrev}' pdfbrick)" = "ii " ] || fail "the update did not finish"

# the AppImage brings its own libraries (a container cannot mount one, so it unpacks itself)
image=/tmp/PDFBrick.AppImage; cp "$files/PDFBrick-linux-$arch.AppImage" $image; chmod 755 $image
APPIMAGE_EXTRACT_AND_RUN=1 opened $image appimage; rm $image

apt-get purge -y -qq pdfbrick >/dev/null
find / -xdev -iname '*pdfbrick*' -not -path "$PWD/*" -not -path '/proc/*' -not -path '/home/someone/*' -not -path '/tmp/*' -not -path '/var/cache/apt/*' 2>/dev/null | sort > /tmp/after
left=$(comm -13 /tmp/before /tmp/after); [ -z "$left" ] || { echo "$left"; fail "removing it left files behind"; }
if grep -rqs 'pdfbrick' /usr/share/mime/globs2 /usr/share/applications/mimeinfo.cache; then fail "removing it left its file types behind"; fi
echo "installed, updated and removed cleanly on $(. /etc/os-release; echo "$PRETTY_NAME")"
