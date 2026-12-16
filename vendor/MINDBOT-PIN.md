# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `b801800` (main on GitHub, 15 December 2026); it includes `b4296d0`, the pin of 1.1.0, with `2338f26` (small talk loads less), `d8aa6c5`, `9f1e20d` and `87adc12` (PDFBrick pilot MB-38, MB-39 grammar check, MB-40), the plan layer, and `59b6757`, `d77814d`, `8f87aac`, `bf293a0`, `31472da`, the earlier pins |
| Package | `mindbot` 1.1.0 |
| Built | 15 December 2026, `npm ci` then `npm run build:lib`, on Windows, unchanged |
| Size | 1,175 files, 3,833 KB; `index.js` 27 KB loads first, the rest when a question needs it; `folder.js` (MindBot's facts of a file, 154 KB with what it loads) only while files are read |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach b801800
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MINDBOT-BUGS.md, MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
