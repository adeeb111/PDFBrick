// R5C-04: setup counted every pdfbrick.exe as "PDFBrick is open", including `pdfbrick mcp` (kept running by AI apps)
// and command-line runs, so Retry looped and silent or Store updates quit with 1618. The window now holds a named
// mutex; setup asks only about that, and ends the windowless helpers itself. It cannot be built here; this checks the
// three places agree.
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const hooks = readFileSync('src-tauri/windows/hooks.nsh', 'utf8');
const tray = readFileSync('src-tauri/src/tray.rs', 'utf8');
const main = readFileSync('src-tauri/src/main.rs', 'utf8');

it('the window holds the mark the installer looks for, and helpers make none', () => {
  const name = /pub const WINDOW_MARK: &str = "([^"]+)";/.exec(tray)![1].replace(/\\\\/g, '\\');
  expect(name).toBe('Local\\PDFBrick.Window');
  expect(hooks).toContain(`OpenMutexW(i 0x00100000, i 0, w "${name}")`);
  /* made only for the window: after `pdfbrick mcp` returns early and not for command-line runs */
  expect(main.indexOf('if !cli_run { tray::hold_window_mark(); }')).toBeGreaterThan(main.indexOf('mcp::serve('));
});

it('both setup checks use it, and fall back to any pdfbrick.exe for a copy that makes no mark', () => {
  const wait = hooks.slice(hooks.indexOf('!macro PDFBRICK_WAIT_FOR_APP'), hooks.indexOf('!macro NSIS_HOOK_PREINSTALL'));
  expect(wait.match(/!insertmacro PDFBRICK_FIND_APP/g)).toHaveLength(2);
  expect(wait).not.toContain('FindProcessCurrentUser');
  const find = hooks.slice(hooks.indexOf('!macro PDFBRICK_FIND_APP'), hooks.indexOf('!macro PDFBRICK_WAIT_FOR_APP'));
  expect(find).toContain('${AndIf} $0 == $1');
  expect(find).toContain('nsis_tauri_utils::KillProcessCurrentUser');
  expect(find).toContain('nsis_tauri_utils::FindProcessCurrentUser');
  expect(hooks).toContain('WriteRegStr SHCTX "${UNINSTKEY}" "WindowMark" "${VERSION}"');
});
