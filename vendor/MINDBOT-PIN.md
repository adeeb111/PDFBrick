# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `31472da` (main, "Review 1 into main: 655 findings fixed, 231 partly fixed…"); it includes `1bd8187`, the trial's earlier pin |
| Package | `mindbot` 1.1.0 |
| Built | 13 December 2026, `npm ci` then `npm run build:lib`, on Windows, unchanged |
| Size | 1,014 files, 3,443 KB on disk (brotli 1,463 KB); `index.js` 25 KB loads first, the rest when a question needs it |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach 31472da
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MINDBOT-BUGS.md, MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
