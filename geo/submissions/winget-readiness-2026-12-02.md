# WinGet readiness — 2 December 2026

Status: notes for a later package, NOT a tested manifest and NOT submitted. No installer was run in this pass.

## Release metadata (from the GitHub API)

- Version: 0.8.0, marked **pre-release** (tester build)
- Release: https://github.com/adeeb111/PDFBrick/releases/tag/v0.8.0
- Installer: https://github.com/adeeb111/PDFBrick/releases/download/v0.8.0/PDFBrick-Setup.exe (56,865,012 bytes)
- SHA-256 (API digest): 7235d034d117843f0b2c41e0847487d1502c5b4df763fcd5d9a15e82efcc8b09
  Not recomputed locally; check against the `.sha256` asset before use.
- Licence: Apache-2.0
- Installer type: NSIS, per-user (currentUser), WebView2 bootstrapper embedded
- Proposed short description: Free, open-source PDF editor and office workspace for Windows. 79 PDF tools plus
  documents, sheets, slides and drawings, done on your own device. Installs without admin rights.

## Blockers before submitting

1. **Pre-release**: wait for a stable release; a tester build should not be offered as the default package.
2. **Unsigned installer**: Windows SmartScreen warns. Signing is not required by WinGet but affects trust and review.
3. **Silent install**: NSIS installers normally take `/S`, but this was not tested here. Test install, upgrade and
   uninstall unattended in Windows Sandbox and record exit codes before writing `InstallerSwitches`.
4. **Scope**: confirm the manifest declares `Scope: user` and that no admin prompt appears.
5. Search winget-pkgs for an existing identifier before choosing `Adeeb.PDFBrick` (suggested, not reserved).

## Primary requirements

- https://learn.microsoft.com/en-us/windows/package-manager/package/manifest
- https://learn.microsoft.com/en-us/windows/package-manager/package/repository

Prepare the upstream microsoft/winget-pkgs pull request only after the owner approves.
