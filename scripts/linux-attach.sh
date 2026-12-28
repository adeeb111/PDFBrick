#!/bin/bash
# Puts the Linux files that passed their checks on a release (.github/workflows/windows.yml, the job release-linux):
#   GH_TOKEN GH_REPO TAG GITHUB_EVENT_NAME GITHUB_SHA GITHUB_OUTPUT GITHUB_STEP_SUMMARY  linux-attach.sh
# in a folder with files/ (the builds), passed/ (a file for each check that passed) and wanted/checks.txt (the checks there
# should be). It leaves attached/ with what it put there and knows the commit of (state=true), and says whether the release
# now has every file (whole=true). Each kind is all or nothing up to the sending, and what goes wrong with one is told and
# does not stop the next. Run again for the same release, it leaves what is right and sends what is missing.
set -uo pipefail
mkdir -p files passed attached published
: "${TAG:?}" "${GH_REPO:?}"
table=() whole=true
say() { table+=("| $1 | $2 |"); echo "$1: $2"; }
bad() { say "$1" "**not attached**: $2"; echo "::warning title=Linux files of $TAG::$1 not attached: $2"; whole=false; }
# three tries: a hiccup of the network is no reason to leave a release without a file
tries() { local i; for i in 1 2 3; do "$@" && return 0; [ "$i" = 3 ] || sleep "${PAUSE:-15}"; done; return 1; }
assets() { gh release view "$TAG" --json assets --jq '.assets[].name'; }
if ! have=$(tries assets); then
  echo "::warning title=Linux files of $TAG::the release could not be read, so nothing was attached"
  echo "whole=false" >> "$GITHUB_OUTPUT"; echo "The release $TAG could not be read: no Linux file was attached. Press Re-run job beside release-linux on this run's page." >> "$GITHUB_STEP_SUMMARY"; exit 0
fi

# ready BUILD FILE...: why the files of a build cannot go out (nothing when they can)
ready() {
  local build=$1 wanted n f; shift
  wanted=$(grep -E "^$build-" wanted/checks.txt 2>/dev/null) || { echo "it is not known which checks it needs"; return; }
  n=$(while read -r c; do [ -s "passed/$c" ] || echo "$c"; done <<< "$wanted"); [ -z "$n" ] || { echo "did not pass on: $(echo $n)"; return; }
  [ -s "files/commit-$build.txt" ] || { echo "it is not known which commit it was built from"; return; }
  for f in "$@"; do (cd files && sha256sum -c --status "$f.sha256" 2>/dev/null) || { echo "$f is missing or not what its checksum says"; return; }; done
}
# there FILE: the release has it already. The same file (this job is run again), or on publishing the one that was built
# onto the draft: people may have that, so it stays if this workflow made it from this commit
there() {
  grep -qxF "$1" <<< "$have" && grep -qxF "$1.sha256" <<< "$have" \
    && gh release download "$TAG" --pattern "$1" --pattern "$1.sha256" --dir published --clobber && (cd published && sha256sum -c --status "$1.sha256") || return 1
  if cmp -s "published/$1" "files/$1"; then return 0; fi
  [ "${GITHUB_EVENT_NAME:-}" = release ] && gh attestation verify "published/$1" --repo "$GH_REPO" --signer-workflow "$GH_REPO/.github/workflows/windows.yml" --source-digest "$GITHUB_SHA"
}
# the file, then its checksum. With no checksum beside it the website does not offer a file, so a new file never stands
# beside the checksum of an older one
send() {
  local old; old=$(grep -xF "$1.sha256" <<< "$have")
  if [ -n "$old" ]; then tries gh release delete-asset "$TAG" "$1.sha256" --yes || { old=$(assets) && ! grep -qxF "$1.sha256" <<< "$old"; } || return 1; fi
  tries gh release upload "$TAG" "files/$1" --clobber && tries gh release upload "$TAG" "files/$1.sha256" --clobber
}
attach() {   # attach BUILD FILE...
  local build=$1 why f; shift
  why=$(ready "$build" "$@"); if [ -n "$why" ]; then for f in "$@"; do bad "$f" "$why"; done; return; fi
  for f in "$@"; do
    if there "$f"; then
      say "$f" "already there: left as it is"; cmp -s "published/$f" "files/$f" || continue
    elif send "$f"; then say "$f" "attached"
    else bad "$f" "GitHub did not take it, three times"; continue; fi
    if [ "$(cat "files/commit-$build.txt")" = "$GITHUB_SHA" ]; then cp "files/$f" attached/
    else echo "::warning::$f was not built from this run's own commit: no statement is made. Start the workflow from the tag itself."; fi
  done
}
attach x64 PDFBrick-linux-x64.deb PDFBrick-linux-x64.AppImage
attach arm64 PDFBrick-linux-arm64.deb PDFBrick-linux-arm64.AppImage
attach kit PDFBrick-kit.tar.gz

{
  echo "### Linux files of $TAG"; echo; echo "| File | |"; echo "| --- | --- |"; printf '%s\n' "${table[@]}"; echo
  if [ "$whole" = true ]; then echo "The release has every Linux file."
  else echo "The release has **not** every Linux file, so the website goes on offering the one before. The Windows files are not touched by this. To finish it: on this run's page, press Re-run job beside the Linux job that failed, or beside release-linux when only the sending did. What is already there stays. (Do not start the whole Windows build again for a release whose installer was signed by hand: it would put an unsigned one over it.)"; fi
} >> "$GITHUB_STEP_SUMMARY"
if [ -n "$(ls attached)" ]; then echo "state=true" >> "$GITHUB_OUTPUT"; fi
echo "whole=$whole" >> "$GITHUB_OUTPUT"
