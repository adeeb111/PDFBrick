# MindBot in PDFBrick: the pinned build

`vendor/mindbot/` is MindBot's library build (`dist/mindbot/`), not its sources. It is replaced only as a whole, from
one MindBot commit, and that commit is written here.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot |
| Commit | `2e6cbed` (main, 21 December 2026: AppDoor's redrawn yes card with the app's brand; the planner plans by each part's doing word and fills files named by their words; Ask reads a file named with spaces); the pin before it was `2dff827` |
| Package | `mindbot` 1.1.0 |
| Built | 20 December 2026, `npm run build:lib`, on Windows, unchanged |
| Size | 2,089 files (2,062 at 2dff827), 10,157 KB (with the 3.9 MB meaning model `c/meaning-table/table.bin`, copied beside the built chunks by vite.config.ts); `index.js` 1 KB loads first, the rest when a question needs it; `folder.js` only while files are read |

## How it was built

```
git clone https://github.com/adeeb111/MindBot.git
cd MindBot
git checkout --detach 2e6cbed
npm ci
npm run build:lib
```

The commands work as they are on Windows too since MindBot 3e65c9a (MindBot pilot MB-1, fixed). The first pin,
`8ec10b4`, needed a copy of the build script with a Windows path.

## To replace it

Build the new commit the same way, replace `vendor/mindbot/` with its `dist/mindbot/`, and change the commit above.
