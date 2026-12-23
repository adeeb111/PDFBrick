// @vitest-environment happy-dom
// Round 3 fixes: closing with unsaved work offers Save, Don't save and Cancel (PDFCORE-1); Cancel has the focus.
// Rotate pages says what it did (PDFCORE-4); the page box shows the page again after a refused value (PDFCORE-2);
// the status bar says Searching while a new search runs (PDFCORE-3); Office files keep their own name (OFFICE-3, SAFETY-5).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { askUnsaved } from '../src/app/form';

const src = (p: string) => readFileSync(p, 'utf8');

describe('unsaved work on close', () => {
  it('offers Save, Don\'t save and Cancel, with Cancel focused', async () => {
    const tick = () => new Promise(r => setTimeout(r, 0));
    let p = askUnsaved('a.pdf has unsaved changes. Save before closing?');
    await tick();
    const labels = [...document.querySelectorAll('.dialog .row button')].map(b => b.textContent);
    expect(labels).toEqual(["Don't save", 'Cancel', 'Save']);
    expect((document.activeElement as HTMLElement).hasAttribute('data-x')).toBe(true);
    (document.querySelector('[data-x]') as HTMLElement).click();
    expect(await p).toBe(null);
    p = askUnsaved('a.pdf has unsaved changes. Save before closing?'); await tick();
    document.querySelector('.dialog-wrap')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await p).toBe(null);
    p = askUnsaved('a.pdf has unsaved changes. Save before closing?'); await tick();
    (document.querySelector('[data-also]') as HTMLElement).click();
    expect(await p).toBe('discard');
    p = askUnsaved('a.pdf has unsaved changes. Save before closing?'); await tick();
    (document.querySelector('.dialog .primary') as HTMLElement).click();
    expect(await p).toBe('save');
  });

  it('closing a tab saves first when asked, and closes only after a save that went through', () => {
    const a = src('src/app/actions.ts');
    expect(a).toContain("if (!await saveActive() || controller.isDirty(id) || drawings.isDirty(id)) return;");
    expect(a).not.toContain('Close it anyway?');
  });
});

describe('round 3 small fixes', () => {
  it('Rotate pages says how many pages turned', () => {
    expect(src('src/tools/organize/rotate.ts')).toContain("tn(pages.length, 'Rotated {n} page.', 'Rotated {n} pages.')");
  });
  it('a refused page number gives way to the page on screen', () => {
    expect(src('src/workspaces/home.ts')).toContain("page.value = String(state.currentPage + 1); page.select(); toast(t('This file has pages 1 to {n}.'");
  });
  it('the status bar says Searching while a search runs', () => {
    expect(src('src/app/shell.ts')).toContain("state.search.open && state.search.running ? `<span>${esc(t('Searching…'))}</span>`");
    expect(src('src/search/search.ts')).toContain("s.running = true; refresh('search', 'status');");
  });
  it('an Office file keeps its own name on the tab and in messages', () => {
    expect(src('src/app/state.ts')).toContain('export const shownName = (d: { id: string; name: string }) => shownNames.get(d.id) ?? (fresh.has(d.id) ? d.name.replace(/\\.pdf$/i, \'\') : d.name);');
    expect(src('src/app/shell.ts')).toContain('<span>${esc(shownName(d))}</span>');
    expect(src('src/app/actions.ts')).toContain('shown: f.name };');
    expect(src('src/office/newfile.ts')).toContain('lossNote(shown, lost)');
  });
});
