# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `59b6757` (main on GitHub, 14 December 2026, review 1 merged and simplified); it includes `935577b` (PDFBrick pilot MB-36, MB-37) and `d77814d`, `8f87aac`, `bf293a0`, `31472da`, the earlier pins |
| Package | `mindbot` 1.1.0 |
| Built | 14 December 2026, `npm ci` then `npm run build:lib`, on Windows, unchanged |
| Size | 1,061 files, 3,584 KB; `index.js` 27 KB loads first, the rest when a question needs it; `folder.js` (MindBot's facts of a file, 154 KB with what it loads) only while files are read |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach 59b6757
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MINDBOT-BUGS.md, MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
