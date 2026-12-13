# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `1bd8187` (main, "Files that disagree are never verified; no app's name in the core; a circumstance said first is a lesson"); it includes `8ec10b4`, the AdeeboMeter pilot's pin |
| Package | `mindbot` 1.1.0 |
| Built | 13 December 2026, `npm ci` then `npm run build:lib`, on Windows |
| Size | 367 files, 2,559 KB on disk (brotli 1,073 KB); `index.js` 18 KB loads first |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach 1bd8187
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MINDBOT-BUGS.md, MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
