#!/bin/bash
# Tries the Linux files on a clean system, as root in a container of it (.github/workflows/linux.yml):
#   docker run --rm -v "$PWD:/w" -w /w debian:trixie bash scripts/linux-check.sh FILES-FOLDER x64|arm64 PICTURES-FOLDER
# Each one is started and must show a PDF: its window has the PDF's name, the page's own colour is on the screen, and
# nothing crashed. The .deb is installed over an older version, with only what it depends on; it is removed, leaves
# nothing behind but the person's own settings; and it is installed once more the way a person does it.
set -euo pipefail
files=$1 arch=$2 pictures=$3 pdf=/tmp/Hello.pdf
export DEBIAN_FRONTEND=noninteractive LIBGL_ALWAYS_SOFTWARE=1
fail() { echo "FAILED: $*" >&2; exit 1; }
mkdir -p "$pictures"
deb=$(realpath "$files")/PDFBrick-linux-$arch.deb
version=$(sed -nE '0,/"version"/s/^ *"version": *"([^"]+)".*/\1/p' package.json); version=${version/-/\~}

# a PDF of one page, all in one colour that PDFBrick's own window does not have
: > "$pdf"; at=()
part() { at+=("$(stat -c %s "$pdf")"); printf '%s 0 obj\n%b\nendobj\n' "${#at[@]}" "$1" >> "$pdf"; }
printf '%%PDF-1.4\n' >> "$pdf"; draw='0.8 0.1 0.5 rg 0 0 600 800 re f'
part '<</Type/Catalog/Pages 2 0 R>>'; part '<</Type/Pages/Kids[3 0 R]/Count 1>>'; part '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<<>>/Contents 4 0 R>>'; part "<</Length ${#draw}>>\nstream\n$draw\nendstream"
xref=$(stat -c %s "$pdf"); { printf 'xref\n0 5\n0000000000 65535 f \n'; printf '%010d 00000 n \n' "${at[@]}"; printf 'trailer<</Size 5/Root 1 0 R>>\nstartxref\n%s\n%%%%EOF\n' "$xref"; } >> "$pdf"; chmod 644 "$pdf"

# opened PROGRAM NAME: starts it with the PDF as an ordinary person, and looks at it
opened() {
  local log=/tmp/$2.log
  if pgrep -u someone -f WebKitWebProcess >/dev/null; then fail "a page process of an earlier start is still there"; fi
  runuser -u someone -- env HOME=/home/someone LIBGL_ALWAYS_SOFTWARE=1 dbus-run-session -- xvfb-run -a -s "-screen 0 1400x900x24" bash -c '
    "$1" "$2" > "$3" 2>&1 & app=$!
    for i in $(seq 90); do
      sleep 1
      kill -0 $app 2>/dev/null || { echo "it ended by itself" >&2; exit 1; }
      win=$(xdotool search --onlyvisible --name "Hello.pdf" 2>/dev/null | head -n1) && [ -n "$win" ] && break
    done
    # how much of the screen has the colour of the page (in hundredths)
    for i in $(seq 30); do
      sleep 1
      import -window root "$4"
      page=$(convert "$4" -fuzz 8% -fill black +opaque "rgb(204,26,128)" -fill white -opaque "rgb(204,26,128)" -format "%[fx:round(100*mean)]" info:)
      [ "$page" -ge 5 ] && break
    done
    [ -n "${win:-}" ] || { echo "no window with Hello.pdf in its title" >&2; exit 1; }
    [ "$page" -ge 5 ] || { echo "the page of the PDF is not on the screen" >&2; exit 1; }
    sleep 5
    kill -0 $app 2>/dev/null || { echo "it ended after the PDF was open" >&2; exit 1; }
    pgrep -u someone -f WebKitWebProcess >/dev/null || { echo "its page process is gone" >&2; exit 1; }
    xprop -id "$win" WM_CLASS
    kill $app; wait $app 2>/dev/null || true
  ' _ "$1" "$pdf" "$log" "/tmp/$2.png" || { cp "/tmp/$2.png" "$pictures/" 2>/dev/null || true; cat "$log" >&2; fail "$2 did not open the PDF"; }
  cp "/tmp/$2.png" "$pictures/"
  if grep -iE "panicked|segmentation|core dumped|error while loading" "$log"; then fail "$2 reported a crash"; fi
  for i in $(seq 15); do pgrep -u someone -f WebKitWebProcess >/dev/null || break; sleep 1; done
  pkill -u someone || true
  echo "$2: opened the PDF"
}
# inside FOLDER: Ask's meaning model and Linux pack are in the package, the very ones scripts/fetch-*.mjs name
inside() {
  local name sum
  while read -r name sum; do [ "$(sha256sum < "$1/$name" | cut -d' ' -f1)" = "$sum" ] || fail "$1/$name is not the one that was tested"; done < <(
    sed -nE "s/^ *'(tokenizer\.json|model\.safetensors)': '([0-9a-f]{64})'.*/meaning\/\1 \2/p" scripts/fetch-meaning.mjs
    sed -nE "s/^export const SHA256 = '([0-9a-f]{64})'.*/packs\/linux.json \1/p" scripts/fetch-packs.mjs)
  [ -n "${name+x}" ] && [ -s "$1/packs/linux.json" ] && [ -s "$1/meaning/model.safetensors" ] || fail "$1 has no meaning model or Linux pack"
}

apt-get update -qq
apt-get install -y -qq --no-install-recommends xvfb xauth dbus dbus-x11 xdotool imagemagick x11-utils procps ca-certificates desktop-file-utils libglib2.0-bin >/dev/null
id someone >/dev/null 2>&1 || useradd -m someone

# from here on, what a person does: sudo apt install ./PDFBrick-linux-x64.deb. An older version is there first: the same
# files under a lower number, and one that the new version no longer has
find / -xdev -iname '*pdfbrick*' -not -path "$PWD/*" -not -path '/proc/*' 2>/dev/null | sort > /tmp/before
older=$(mktemp -d); dpkg-deb -R "$deb" "$older/deb"; sed -i 's/^Version: .*/Version: 0~older/' "$older/deb/DEBIAN/control"; touch "$older/deb/usr/lib/pdfbrick/older"
dpkg-deb --root-owner-group -Znone -b "$older/deb" "$older/pdfbrick.deb" >/dev/null; chmod 755 "$older"
apt-get install -y -qq --no-install-recommends "$older/pdfbrick.deb" >/dev/null; rm -rf "$older"
apt-get install -y -qq --no-install-recommends "$deb" >/dev/null
has=$(dpkg-query -W -f='${db:Status-Abbrev}|${Version}|${Architecture}' pdfbrick); echo "$has"
[ "$has" = "ii |$version|$(dpkg --print-architecture)" ] || fail "the update did not put version $version in place"
[ ! -e /usr/lib/pdfbrick/older ] || fail "the update left a file of the older version"
[[ $version != *~* ]] || dpkg --compare-versions "${version%%~*}" gt "$version" || fail "the finished version would not count as newer"
libs=$(ldd /usr/bin/pdfbrick) || fail "/usr/bin/pdfbrick is not a program this system can read"
if grep 'not found' <<< "$libs"; then fail "a library is missing"; fi
inside /usr/lib/pdfbrick
# (a container's system leaves out what goes in /usr/share/doc)
if dpkg -V pdfbrick | grep -v ' /usr/share/doc/'; then fail "its files are not what the package says"; fi
desktop-file-validate /usr/share/applications/pdfbrick.desktop
# a double-click: the system knows each kind of file, and PDFBrick is among the programs for it
for name in a.pdf a.brick a.brickweb a.docx a.md a.heic a.drawio; do
  echo x > "/tmp/$name"; kind=$(gio info -a standard::content-type "/tmp/$name" | sed -n 's/^ *standard::content-type: //p'); rm "/tmp/$name"
  [[ $(gio mime "$kind") == *pdfbrick.desktop* ]] || fail "PDFBrick is not offered for $name ($kind)"
done
opened pdfbrick deb

# removed: nothing of it is left, and nothing of the person's own is touched
find /home/someone | sort > /tmp/home; grep -qi pdfbrick /tmp/home || fail "the app kept no settings, so this cannot tell whether they stay"
apt-get purge -y -qq pdfbrick >/dev/null
find / -xdev -iname '*pdfbrick*' -not -path "$PWD/*" -not -path '/proc/*' -not -path '/home/someone/*' -not -path '/tmp/*' -not -path '/var/cache/apt/*' 2>/dev/null | sort > /tmp/after
left=$(comm -13 /tmp/before /tmp/after); [ -z "$left" ] || { echo "$left"; fail "removing it left files behind"; }
find /home/someone | sort | cmp -s - /tmp/home || fail "removing it changed the person's own folder"
for f in /usr/share/mime/globs2 /usr/share/applications/mimeinfo.cache; do [ -s "$f" ] || fail "$f is not there, so this cannot tell"; done
if grep -qs 'pdfbrick' /usr/share/mime/globs2 /usr/share/applications/mimeinfo.cache; then fail "removing it left its file types behind"; fi

# the AppImage brings its own libraries (a container cannot mount one, so it unpacks itself)
image=/tmp/PDFBrick.AppImage; cp "$files/PDFBrick-linux-$arch.AppImage" $image; chmod 755 $image
(cd /tmp && $image --appimage-extract 'usr/lib/pdfbrick/*' >/dev/null); inside /tmp/squashfs-root/usr/lib/pdfbrick; rm -rf /tmp/squashfs-root
APPIMAGE_EXTRACT_AND_RUN=1 opened $image appimage; rm $image

# once more, with what the package recommends, as apt does when a person installs it
apt-get install -y -qq "$deb" >/dev/null
for p in $(dpkg-query -W -f='${Recommends}' pdfbrick | sed 's/([^)]*)//g; s/|[^,]*//g; s/,/ /g'); do [ "$(dpkg-query -W -f='${db:Status-Abbrev}' "$p" 2>/dev/null)" = "ii " ] || fail "$p, which it recommends, was not installed"; done
opened pdfbrick deb-recommended
echo "installed, updated and removed cleanly on $(. /etc/os-release; echo "$PRETTY_NAME")"
