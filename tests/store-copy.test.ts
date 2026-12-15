// @vitest-environment happy-dom
// The Microsoft Store copy (msix/): the Store brings its updates and its right-click menu is part of its package, so
// Settings offers neither Check for updates nor the menu switch there; the installed copy keeps both. The package
// declares the same file types and right-click entries the installed copy writes for itself.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const w = window as unknown as Record<string, unknown>;

test('Settings in the Store copy leaves out Check for updates and the right-click menu switch', { timeout: 30_000 }, async () => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  w.__TAURI_INTERNALS__ = { invoke: async () => null, transformCallback: () => 0 };
  const el = document.createElement('div'); document.body.append(el);
  const S = await import('../src/workspaces/settings');
  S.mountSettings(el);
  expect(el.querySelector('[data-update]')).not.toBeNull();
  expect(el.textContent).toContain('Right-click menu in File Explorer');
  w.__PDFBRICK_STORE__ = true;
  S.renderSettings();
  expect(el.querySelector('[data-update]')).toBeNull();
  expect(el.textContent).not.toContain('Right-click menu in File Explorer');
  /* making PDFBrick the PDF reader still goes to Windows' Default apps */
  expect(el.querySelector('[data-reader]')).not.toBeNull();
  delete w.__PDFBRICK_STORE__; delete w.__TAURI_INTERNALS__;
});

test('the package takes its file types and right-click entries from files.rs, and starts in the tray from Windows', () => {
  const pack = readFileSync('msix/pack.ps1', 'utf8');
  for (const list of ['OPENS', 'COMBINES', 'CONVERTS', 'STUDIO', 'BACKUP_OPENS']) expect(pack).toMatch(new RegExp(`\\b${list}\\b`));
  const rs = readFileSync('src-tauri/src/files.rs', 'utf8');
  for (const verb of ['Open with PDFBrick', 'Combine into one PDF with PDFBrick', 'Convert to PDF with PDFBrick', 'Edit with PDFBrick Web Studio']) {
    expect(rs).toContain(`"${verb}"`);
    expect(pack).toContain(`"${verb}"`);
  }
  const man = readFileSync('msix/AppxManifest.xml', 'utf8');
  expect(man).toMatch(/TaskId="PDFBrickTray"/);
  expect(readFileSync('src-tauri/src/store.rs', 'utf8')).toContain('const STARTUP_TASK: &str = "PDFBrickTray"');
  expect(man).toMatch(/uap10:Parameters="--tray"/);
  expect(man).toMatch(/Alias="pdfbrick\.exe"/);
  /* an XML comment may not hold a double dash: the package would not build */
  for (const c of man.match(/<!--[\s\S]*?-->/g) ?? []) expect(c.slice(4, -3)).not.toContain('--');
});
