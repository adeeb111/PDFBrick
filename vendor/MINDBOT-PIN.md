# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `bf293a0` (main on GitHub, "Pilot reports into main: … PDFBrick MB-14, MB-15, MB-17, MB-20"); it includes `31472da`, the pilot's first pin |
| Package | `mindbot` 1.1.0 |
| Built | 13 December 2026, `npm ci` then `npm run build:lib`, on Windows, unchanged |
| Size | 1,020 files, 3,459 KB; `index.js` 24 KB loads first, the rest when a question needs it; `folder.js` (MindBot's facts of a file, 154 KB with what it loads) only while files are read |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach bf293a0
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MINDBOT-BUGS.md, MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
