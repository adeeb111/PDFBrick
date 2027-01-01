# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `e814abab` (branch `design/one-door` on GitHub, 31 December 2026). **On trial, not for a release.** The pin before it, and the one in `dev-1.5`: `d17e378f` |
| Package | `mindbot` 1.1.0, the short one (`dist/mindbot`), not `mindbot-plus` |
| Built | 31 December 2026, `npm ci` then `npm run build:lib`, on Windows, unchanged |
| Size | 1,224 files, 14,548 KB; the word list and the meaning table (`c/wordnet/words.bin`, `c/meaning-table/table.bin`) are most of it. `vite.config.ts` puts those two beside the code that reads them |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach e814abab
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MindBot pilot MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
