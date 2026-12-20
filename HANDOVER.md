# Handover: what is true now

Last rewritten 20 December 2026, evening. The only handover and the only list of what is next. Rewrite it at the end of your session.

## In one minute

- Branch `dev-1.2.1`. Live release: **1.2.0** (16 December 2026), on `main`.
- All 86 findings on 1.2.0 are fixed, and the Windows PC check of 19 December is done: the installed app, real Word, Excel and PowerPoint, and
  printing to PDF. What it found is fixed.
- Last full test run, on the PC: 6,190 passed. 5 files ran over their time limit on a busy PC and pass one at a time. The Windows build passes.
- **1.2.1 is ready to be released when Adeeb says so.** Nothing has to be built first.

## Branch `integration/mindbot-next` (the new MindBot SDK, pilot 2), 20 December 2026 evening

- SDK pinned in `vendor/MINDBOT-PIN.md` (68f7aeb). Work the run-once way: run the app once, list every bug, fix them together, check once.
- Agentic AI, run in the app: Settings, Intelligence, Agentic AI (Off/Look/Act, folders, config to copy). `pdfbrick mcp` is now a relay
  (`src-tauri/src/door.rs`) to the running app; MindBot's door answers in the page (`src/ai/door.ts`); the tools stay in `mcp.rs` (folders kept,
  never written over). The AI switch is Off or Ask; an older "mcp" reads as Ask with agents on Look. Checked live: read_text, a file outside the
  folder refused, the writing tool refused in Look. Not checked: an agent's question answered (Ask was still reading the folders).
- Ask swap, NOT run in the app: Ask is MindBot's own screen (`src/agent/ask-panel.ts`, models in `src/ai/models.ts`, answers by `askReply` in
  `chat-ui.ts`). Edit's Writing Assistant still opens the old panel. Failing: `ask-where-follows`, `backlog-r3-agentA-panel` (screen not drawn in
  tests; the worker start is fixed in source, not rechecked). Never released, never merged.
- Next, once: build, open Ask, ask pilot 2's 10 questions on made-up files and the 3 agent questions, list all bugs, fix together, rebuild once.

## Next

| # | What | State |
| --- | --- | --- |
| 1 | Release 1.2.1: version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (they still say 1.2.0); `RELEASE-NOTES-1.2.1.md`; `CHANGELOG.md`; `geo/products/pdfbrick.json`, then `npm run seo` and `npm run seo:check` | **wait for his go** |
| 2 | Merge to `main`, sign, publish. He signs himself | his step |
| 3 | One page on a real printer, measured with a ruler. The PC has no printer | open, small |

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- A website's only page can't be taken offline.
- The website never names or compares other products. No analytics in the app or the editor.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- Deleting a website's only page leaves an empty page.
- A project save that ends after a newer one replaces the file; the app says so and keeps the project unsaved.
- Write, Sheets and Slides on a phone don't have their own layouts like Draw does.
- The direction of a part of a Mermaid diagram is ignored (T1-20): a redesign.
- Page elements grow by about 14 for each file opened; the cause isn't known.
- With one file always open, the PDF engine keeps its highest memory. After closing it goes back (917 to about 400 MB with a 94 MB file).
- `docs/store-listing-1.1.md` is the Store text of 1.1, not updated for 1.2.
- Update requests from Dependabot are open on GitHub. Not part of 1.2.1.

## Finished, don't check again

The bug hunt of 1.1 (1,246 findings, closed 12 December) · the audit PB-A01 to A18 · the 86 findings on 1.2.0 · WebBrick (`.brickweb`,
`docs/brickweb-1.md`) · MindBot pilot bugs (fixed in MindBot) · the illustrated lessons for every tool.

## Traps that cost time before

- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for about 18 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
