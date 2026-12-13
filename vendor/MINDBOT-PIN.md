# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `8ec10b4` (branch `claude/busy-gates-tsbq3w`, "Relations go the right way; forget by meaning; Node passes read only what changed; CI") |
| Package | `mindbot` 1.1.0 |
| Built | 12 December 2026, `npm ci` then `npm run build:lib` |
| Size | 362 files, 2,524 KB on disk (brotli 1,063 KB); `index.js` 18 KB loads first |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach 8ec10b4
npm ci
npm run build:lib
```

On Windows `npm run build:lib` fails at this commit (MINDBOT-BUGS.md, MB-1). The build here was made with the same
script run with its root folder given as a Windows path; nothing else was changed. On Linux or macOS the commands above
work as they are.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
