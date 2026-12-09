# H5 — UI / phone / studio integration — PDFBrick 1.1 round 3

- **Repo:** `~/workspace/pdfbrick-review/repo`, detached at dev-1.1 @ **26b671a** (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified with `git rev-parse HEAD` before starting).
- **Scope:** `src/app/*`, `src/workspaces/*` (home, edit), `src/ui/*`, `src/phone/*`, `src/mobile/*`, `src/styles.css`, `src/ui/workspaces.css`, `src/workflow/studio.ts`, `bricks-ui.ts`, `steps.ts`, `watch.ts` (integration only), `src/capture/studio.ts`, `src/forms/studio.ts`.
- **Method:** code reading only (no node_modules, no Windows box, no live runs). Every finding is labelled "checked in code" or "guessing"; nothing here was run.
- **Dedup:** checked against all prior rounds (reports 0.6.0, 0.7.0, 0.7.1, 0.8.0, 1.1 round 1, 1.1 round 2, workflow-studio review; tables hunters1–hunters7 and workflow-studio/). In particular `hunters7/h4-ui-phone.md` (H4-1…H4-48) was read in full. Related prior findings are named where they border a new one.
- **Count: 25 new distinct — 0 C, 0 H, 1 M, 14 ML, 10 L.**

## Findings

### H5-1 — ML — One Escape closes both Print Studio and its print-queue dialog — `src/app/print.ts:746,880` — checked in code

Print Studio's Escape handler (capture-phase window listener, registered first) closes the studio on Escape unless the event target is inside `.pqueue`. The queue dialog's own Escape handler (also capture-phase on window, registered later) closes the queue with `preventDefault` + `stopPropagation`. After clicking the Queue button, focus stays on that button — inside the print dialog, not the queue — so one Escape runs the studio handler first (`done()`, studio closes) and, because it does not stop propagation, then the queue handler (queue closes too). The user only meant to dismiss the queue and must reopen Print Studio. Settings survive (`done()` calls `remember(o)`), so this is rework, not data loss. Only when focus is actually inside the queue does Escape close the queue alone.

### H5-2 — ML — File-tab strip resets its scroll on every render and never scrolls the active tab into view — `src/app/shell.ts:479-487`, `src/styles.css:87` — checked in code

`.filetabs` is `overflow: hidden` with no scroll affordance and no overflow menu, and `renderChrome` rebuilds the strip with `strip.innerHTML = …` on every chrome refresh — which resets `scrollLeft` to 0 — and never calls `scrollIntoView` on the active tab (no such call for file tabs anywhere in `src/app/shell.ts`). With enough files open that tabs run past the strip's edge, switching documents by Ctrl+Tab, Home, search or a menu while focus is in the document leaves the active tab clipped off-screen with no visible selected tab and no way to reach it with the mouse; only arrow-key focus inside the strip scrolls a tab into view. A dirty-dot appearing (or any chrome refresh) while focus is elsewhere also snaps the strip back to the start, hiding later tabs again.

### H5-3 — M — Closing Form Studio (Cancel or Escape) silently discards all unsaved field edits — `src/forms/studio.ts:247-252` — checked in code

`close()` just removes the wrapper (`wrap.remove()`); the Escape path calls it whenever there is no selection, and the Cancel button (`[data-x]`) calls it directly. There is no dirty check even though the studio already tracks exactly what would be lost — `f.dirty` on edited fields, `isNew` fields, and the `removed` set — and no "Discard changes?" ask anywhere on the path (contrast `src/app/form.ts:140`, which asks Save / Don't save / Cancel before discarding unsaved work, and Workflow Studio's `close()`, which asks before stopping a running workflow). Added fields, moved/resized fields, renames and rule edits are all lost with one keypress. The PDF itself is untouched, so this is lost work, not file damage.

### H5-4 — ML — Escape closes Screenshot Studio and discards every screenshot, including while typing a caption or during the capture delay — `src/capture/studio.ts:151-152,158-168` — checked in code

`keys` is a capture-phase window handler that closes the studio on any Escape while no `.capregion` is present. It never checks the event target, so Escape with focus in the caption input closes the studio and throws away all shots, marks and captions. It also fires during the delay countdown (`grab(delay)` toasts once a second while it waits): the studio closes, but the in-flight `grab`/`pickRegion` is never cancelled, so the region picker can still open over the now-closed studio and the captured shot is added (`add(part)`) to the detached, removed wrapper — silently lost. `close()` itself has no unsaved-work check either (contrast the "Make PDF" path, which at least asks first via `askForm`).

### H5-5 — ML — Scan Studio's Cancel and Escape discard all corner/split/turn work with no confirm — `src/phone/scan.ts:178,285` — checked in code

`close()` removes the studio element and closes every shot's `ImageBitmap`; the header Cancel button and the Escape handler (`e.preventDefault(); close();`) both call it unconditionally. A user who has dragged corners on several pages, split one picture into several pages, or turned pages loses all of that with one keypress or tap. The source pictures still exist on disk/camera, so this is rework rather than data loss, but there is no "Discard changes?" ask on either path.

### H5-6 — ML — Workflow Studio's run log auto-scrolls to the bottom on every line, even when the user scrolled up to read — `src/workflow/studio.ts:40,49` — checked in code

`log()` sets `l.scrollTop = l.scrollHeight` after appending each line, and `draw()` does the same on every redraw. There is no check for whether the user has scrolled up, so during a long run the log yanks away from whatever line was being read on every new line. Grep of `workflow-studio/*.md` and hunters5–hunters7 found no prior finding on log auto-scroll.

### H5-7 — ML — Escape while typing in Workflow Studio's Ask bar closes the whole studio and discards the typed question — `src/workflow/studio.ts:139-143` — checked in code

`onKey` closes the studio on Escape unless a `.dialog-wrap` is open. The Ask bar is an input inside the studio, not a dialog, so Escape with focus in it closes the studio; the typed text lives only in `askEl` and is discarded (contrast `close()`, which deliberately blurs the active element first so a half-typed workflow *name* is saved by its change handler — the Ask input has no such save). A user who starts typing a question, then hits Escape expecting to clear the field, loses both the question and their place in the studio.

### H5-8 — ML — The Save As menu has no keyboard support at all — `src/workspaces/home.ts:450-466` — checked in code

`saveAsMenu` (opened from the File toolbar's Save as button) builds a `.menu` with six format buttons and registers only an outside-pointerdown closer. It never moves focus into the menu, has no arrow/Home/End handling, and no Escape handler — the only way to close it is clicking outside or picking a format. A keyboard user who opens it must Tab through the whole page to reach its items (they are appended at the end of `body`) and cannot dismiss it with Escape at all. Contrast `src/app/menu.ts`, `src/app/sendto.ts` and `src/app/contextmenu.ts`, which all have arrow-key navigation and Escape.

### H5-9 — ML — The selected-text popup has no Escape and no focus moved into it; its More submenu likewise — `src/workspaces/home.ts:819-860,861-895` — checked in code

`selectionPop()` (shown after a keyboard Shift+arrow selection as well as a mouse selection) appends the `.selpop` toolbar to `body` without moving focus into it and registers only an outside-pointerdown closer — no Escape handler, no arrow-key navigation between its Highlight / Note / Copy / Listen / Card / Collect / More buttons. A keyboard user who selected text with Shift+arrows gets the popup with focus still in the page text and must Tab through the document to reach it; Escape does nothing. `moreMenu()` (`.selmore`, the Quote / Spreadsheet / Find submenu) has the same shape: click-only, no Escape, no arrows, no focus-in.

### H5-10 — ML — The readbar View menu never receives focus: it is filled in after the focus attempt — `src/workspaces/home.ts:732-758,760-786` — checked in code

`popMenu` focuses the first button (`button[aria-checked="true"], button`) at open time, but `viewMenu` calls `popMenu(anchor, '', …)` with an empty body and fills the menu afterwards in `draw()` (async `Promise.all` plus a 60 ms `setTimeout`). At open time there is no button to focus, and nothing moves focus in after the fill. A keyboard user who opens View (zoom, layout, tint, reading aids) leaves focus on the anchor button and must Tab through the page to reach controls that are visually open. Contrast `sideMenu` in the same file, whose HTML is present at `popMenu` time so its focus move works.

### H5-11 — ML — Form Studio's Answers menu has no outside-click / Escape / arrow close, and Escape with it open closes the whole studio — `src/forms/studio.ts:222-223,248-252` — checked in code

The `[data-data]` button only toggles `menu.hidden`; there is no outside-pointerdown closer, no Escape handler and no arrow-key navigation on the `.fdmenu` (Import answers / Export JSON / CSV / FDF / XFDF). Worse, the studio's `keys` handler treats Escape with focus on the Answers button (not an input) as "deselect, else close the studio" — so pressing Escape to dismiss the menu instead closes Form Studio, discarding any unsaved field edits (see H5-3). Contrast `src/app/menu.ts`, whose menus close on Escape without touching anything else.

### H5-12 — ML — The phone Mark/Sign editor (`.mb-ed`) has no Escape handling at all — `src/mobile/pageedit.ts` (no keydown handler in the file), `src/mobile/shell.ts:119` — checked in code

There is no `keydown` listener anywhere in `src/mobile/pageedit.ts`. The mobile shell's own shortcut handler bails out whenever `topLayer()` is `.mb-ed` (its LAYERS list includes `.mb-ed`), so Escape is a dead key inside the editor: a keyboard user cannot cancel/close it with Esc and must reach the on-screen Cancel button (`data-e="cancel"`, `pageedit.ts:72`). Every other phone sheet closes on Escape (`src/mobile/shell.ts:316`, with focus starting inside the sheet).

### H5-13 — ML — The screenshot region picker (`.capregion`) is not a layer: the app behind it stays live and shortcuts fire through it — `src/capture/studio.ts:31-35`, `src/app/layers.ts:9` — checked in code

`pickRegion` appends a full-screen fixed div (`z-index: 200`, `tabIndex = -1`) that is not in `LAYERS` (`.sheetapp, .noteapp, .storyapp, .scanapp, .studio, .webstudio, .redact, .present, .dialog-wrap`), so `wireLayers` never makes the app underneath inert and never manages focus into/out of it — and the shell's global shortcut handler (`src/app/shell.ts:262`, `if (e.defaultPrevented || topLayer()) return;`) sees no top layer, so Ctrl+S, Ctrl+Z and friends act on the document behind the picker while the user is dragging a region. The picker also has no `role="dialog"`, no `aria-modal` and no label, so a screen-reader user gets nothing at all (contrast the Screenshot Studio dialog itself, which is a labelled `role="dialog"`). The same gap applies on mobile: `.capregion` is absent from `src/mobile/shell.ts:119`'s LAYERS list too.

### H5-14 — ML — The Add-password brick's Settings dialog always shows an empty password box; saving with it empty silently keeps the old session password, with no way to clear it — `src/workflow/steps.ts:78`, `src/workflow/studio.ts:303` — checked in code

The `protect` step's fields always render the password as `value: ''`, and `settings()` only calls `sessionPasswords.set(f.id, v.pw)` when `v.pw` is truthy. So (a) reopening Settings gives no indication a password is already set for this workflow this session — the box looks unset either way; (b) saving with the box left empty silently keeps the old session password, so the user cannot tell from the dialog whether the workflow is still password-protected; (c) there is no way to clear a session password short of restarting PDFBrick. Related to, but distinct from, workflow-studio H6-15 (the Terminal `flow` command reusing `sessionPasswords` without asking); this one is the Settings dialog itself misrepresenting the state.

### H5-15 — ML — One Escape dismisses the newest toast (and the result card) as well as the menu/popup it was meant for — `src/app/dom.ts:63-68`, `src/app/pins.ts:69`, `src/app/contextmenu.ts:145-147`, `src/workspaces/home.ts:745`, `src/ui/hint.ts:77`, `src/ui/result.ts:18-20` — checked in code

The global toast Escape handler closes the newest toast on any Escape that is not `defaultPrevented` and whose target is outside `input, textarea, select, .dialog-wrap, .mb-sheetwrap`. These Escape handlers close without `preventDefault` (or `stopPropagation`), so the toast handler fires on the same keypress: the tab menu (`pins.ts:69`, capture-phase window listener), the right-click context menu (`contextmenu.ts:145-147`, which does have arrow keys but not this guard), the readbar `popMenu` (`home.ts:745`), and the hint tip (`hint.ts:77`). The result card is worse: its handler (`result.ts:18-20`) closes on *any* Escape with no `defaultPrevented` check at all, so even dialogs that correctly preventDefault (e.g. Scan Studio, `src/phone/scan.ts:285`) still kill a result card that happens to be on screen. Contrast `src/app/sendto.ts:118-121` and the view menu (`src/app/shell.ts:57-59`), which both `preventDefault` on Escape and are safe.

### H5-16 — L — The tab (pin) menu has no arrow-key navigation — `src/app/pins.ts:69-70,76` — checked in code

`tabMenu`'s key handler handles only Escape; there is no ArrowUp/Down, Home or End handling, so a keyboard user must Tab through Pin / Show in folder / Close. Contrast the context menu (`contextmenu.ts:145-151`), `menu.ts` and `sendto.ts`, which all move between items with the arrows. (The focus move itself is fine: the disabled Pin / Show-in-folder buttons carry no `data-k`, so `m.querySelector('[data-k]')?.focus()` lands on Close when the file has no path on disk.)

### H5-17 — L — The phone editors' Save list (`.phsave`) has no arrow-key navigation and no focus moved into it on open — `src/ui/phonetop.ts:58,97` — checked in code

Opening the Save list (`showSave`, toggling `hidden`) never moves focus into it, and there is no keydown handler for arrows on `.phsave` anywhere in `phonetop.ts` — the only key handling is `closePopupsOnOutside`'s Escape (which does correctly close just the list and refocus the Save button). The items are plain buttons, so Tab reaches them eventually, but a keyboard user gets no arrow navigation the way every desktop menu has. Related to H4-30 (the Save button never said whether its list was open): the `aria-expanded` part of that is now fixed (`showSave` sets it, `phonetop.ts:58`); the navigation part is new here.

### H5-18 — L — Draw: Delete/Backspace deletes the selection even while a Draw menu is open — `src/workspaces/draw.ts:1126,1148` — checked in code

In `onKey`, the Delete/Backspace branch (`if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel.size) { … deleteSelected(); return; }`) runs at line 1126, before the menu-open guard at line 1148 (`if (document.querySelector('.drawapp .menu:not([hidden]), .menu.open, [role="menu"]:not([hidden])')) return;`). With keyboard focus inside an open Draw menu (e.g. on a menu item) and items selected on the canvas, Delete removes canvas items behind the menu — the comment at line 1148 ("a letter typed while a Draw menu is open is for the menu, not a tool change") shows the intent, but the destructive key is ordered above the guard. Ctrl+Z / Ctrl+A / Ctrl+F share the same ordering (lines 1087–1105, also above the guard); Delete is the one that destroys work. Undo (Ctrl+Z) does recover it.

### H5-19 — L — Form Studio: Delete has no undo — a removed field can only be recovered by discarding every edit — `src/forms/studio.ts:141-145,247-252` — checked in code

`removeSel()` drops the field from `fields`, deletes its rule, and (for an existing field) records the original in `removed`; there is no restore path for that field inside the studio. The only recovery is closing without saving — which, per H5-3, also discards every other edit made in the session. A single Delete keypress (or the Remove field button) on the wrong field costs either the field or the whole session's edits.

### H5-20 — L — Screenshot Studio: Remove deletes the current screenshot immediately with no undo — `src/capture/studio.ts:169` — checked in code

`[data-del]` runs `shots.splice(cur, 1)[0].img.close()` — the `ImageBitmap` is closed on the spot, so the shot is unrecoverable (the studio's "Undo mark" only undoes markup, not shot removal). There is no confirmation and no trash. The shot has to be retaken or re-pasted; if it was a one-off screen state, it is gone.

### H5-21 — L — Screenshot Studio: "Copy its text" (OCR) failing rejects silently — no error toast — `src/capture/studio.ts:170-176` — checked in code

The click handler has no `try/catch` around `await ocrText(s)` (nor around the Save-as-pictures / Make-how-to paths). If OCR throws, the async handler's promise rejects unhandled — there is no global `unhandledrejection`/`window.onerror` handler anywhere in `src/` — and the user is left with only the earlier "Reading the text…" toast, which times out with no explanation. Contrast the Make-PDF path in Scan Studio, which wraps its work in `try/catch` and toasts the reason.

### H5-22 — L — Readbar side/view menus (`popMenu`) have no arrow-key navigation — `src/workspaces/home.ts:732-758` — checked in code

`popMenu` handles Escape (with focus back to the anchor) and outside-pointerdown, but no ArrowUp/Down, Home or End — so the sidebar menu (Pages / Contents / No sidebar / Library / Study cards / Collected passages) and the View menu (zoom, layout, tint, reading aids) are Tab-only. Contrast `src/app/menu.ts` and `src/app/sendto.ts`, which move between items with the arrows.

### H5-23 — L — Form Studio's "All fields" list shows only the current page's fields — `src/forms/studio.ts:95-98` — checked in code

`drawList` renders the heading "All fields" but the `<ul>` is built from `fields.filter(f => f.page === page)` — only the page currently shown. Fields on other pages are reachable only through the per-page bar above the list (whose buttons do show counts). The heading promises the whole form; the list shows one page of it.

### H5-24 — L — The phone signature resize grip is ~9 px radius — an ~18 px touch target — `src/mobile/pageedit.ts:97` — checked in code

The drag grip on a placed signature/photo is drawn with `r="${Math.max(9, dispW / 40)}"` — on a ~390 px-wide phone that is a 9 px radius, an 18 px diameter target, far below the ~44 px touch target the rest of the phone UI uses (e.g. the 40 px toast close button, `src/styles.css:174`). The grip is the only way to resize a placed mark by touch, and it is hard to land a finger on. The drag detection itself (`pageedit.ts` pointer handling) has no enlarged hit area to compensate.

### H5-25 — L — Screenshot Studio's tray rebuild drops focus after every tray click — `src/capture/studio.ts:112-116` — checked in code

`draw()` rebuilds the `.captray` buttons with `innerHTML = …` on every draw, including after clicking a tray button to switch screenshots. The clicked button is destroyed, so focus falls to `body` and a keyboard user must Tab from the top of the page to get back to the tray. Contrast the file-tab strip (`src/app/shell.ts:479-487`), which re-focuses the previously focused tab after its rebuild. (Focus *into* the studio is fine: `add()` focuses the caption input after a new shot.)

## Checked and not findings (for the orchestrator, not counted)

- **H4-3 (linked-undo duplicate) looks like a false positive, not a bug.** `applySpans` (`src/app/fusion.ts:64-83`) pushes `docId` into `steps` once per (docId, page) group, and calls `drawings.change` once per group; `drawings.change` (`src/draw/store.ts:96-99`) pushes exactly one undo entry per call. `undoAll` (`src/app/linked-undo.ts`) calls `drawings.undo(id)` once per step entry, so the counts match 1:1 — a two-page linked edit legitimately needs two undos (one page snapshot each). No change needed; flagging so H4-3 can be struck.
- **H4-2, H4-27, H4-48, H4-6 still present** (verified in code: `sendToPc` ICS `DTSTART` still uses `toISOString()` with no `Z`; `startMake` still only records draw/write/slides in `madeIn`; "All tools" link still `href="../#tools"` with no `target="_blank"` when no docs are open; `cleanPrefs` still drops the `'brick'` accent). Already reported in round 2 — not re-counted.
- **H4-1, H4-36, H4-31, H4-32, H4-25, H4-5 fixed** (verified in code; details in the working notes, not repeated here).
- **H4-3's neighbour check:** `drawings.changeMany` (`src/draw/store.ts:109-110`) exists for multi-page changes as one undo step — `applySpans` uses per-page `change` instead, which is consistent with the per-page snapshots `undo` expects.
- **Workflow-studio H3-2/H3-3 appear fixed** (run lock, close-asks-before-stopping a run); **H3-5 appears fixed** (≤760 px media query, `src/ui/workspaces.css:517-522`).
- **Shell Ctrl+Z vs contenteditable is not a bug:** Edit's capture-phase `onKey` (`src/workspaces/edit.ts:2147+`) intercepts Ctrl+Z/Y first with `stopImmediatePropagation`, and Draw's text editing uses a textarea.
- **No finding:** `mountShell` always runs (even in mobile mode), so `.hometab` exists; `.mb-pad` has `touch-action: none`; `useOpenFiles` is wired in `src/main.ts:90`, so `watch.ts` `heldHere` works; the toast's "Esc" close-button title is accurate (global handler exists, `src/app/dom.ts:63-68`).
