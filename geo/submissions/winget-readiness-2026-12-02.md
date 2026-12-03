# WinGet readiness — 2 December 2026

Status: notes for a later package, NOT a tested manifest and NOT submitted. No installer was run in this pass.

## Release metadata (from the GitHub API)

- Version: 1.0.0, marked **stable**
- Release: https://github.com/adeeb111/PDFBrick/releases/tag/v1.0.0
- Installer: https://github.com/adeeb111/PDFBrick/releases/download/v1.0.0/PDFBrick-Setup.exe (63,582,440 bytes)
- SHA-256 (API digest): 8091d8d36c06d5651270c4ec12ca1e08666a896f95a2907ccbc9895230699a29
  Not recomputed locally; check against the `.sha256` asset before use.
- Licence: Apache-2.0
- Installer type: NSIS, per-user (currentUser), WebView2 bootstrapper embedded
- Proposed short description: Free, open-source PDF editor and office workspace for Windows. 79 PDF tools plus
  documents, sheets, slides and drawings, done on your own device. Installs without admin rights.

## Blockers before submitting

1. **Stable release available**: v1.0.0 is published; verify the exact downloadable asset before submission.
2. **Signing verification**: v1.0.0 release notes state the installer is code signed. Inspect Authenticode on the downloaded installer before submission; no local signature verification was performed here.
3. **Silent install**: NSIS installers normally take `/S`, but this was not tested here. Test install, upgrade and
   uninstall unattended in Windows Sandbox and record exit codes before writing `InstallerSwitches`.
4. **Scope**: confirm the manifest declares `Scope: user` and that no admin prompt appears.
5. Search winget-pkgs for an existing identifier before choosing `Adeeb.PDFBrick` (suggested, not reserved).

## Primary requirements

- https://learn.microsoft.com/en-us/windows/package-manager/package/manifest
- https://learn.microsoft.com/en-us/windows/package-manager/package/repository

Prepare the upstream microsoft/winget-pkgs pull request only after the owner approves.
