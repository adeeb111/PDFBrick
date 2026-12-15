// @vitest-environment happy-dom
// Small fixes from the black-box test of 2026-12-14: Esc closes the search results, Ctrl+0 resets the zoom, Split shows
// only the box for the way chosen, Settings keeps its place and says small sizes in KB, closing the last tab shows the
// start screen, the start screen's status bar shows no other tab's page, and "Opened" follows the language.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { askForm } from '../src/app/form';
import { state } from '../src/app/state';
import { closeSearch } from '../src/search/search';

const src = (p: string) => readFileSync(p, 'utf8');
const tick = () => new Promise(r => setTimeout(r, 0));

describe('search results', () => {
  it('close with Escape: the results go, and a search still running is stopped', () => {
    Object.assign(state.search, { open: true, running: true, hits: [{ docId: 'd', page: 0, before: '', match: 'x', after: '', rects: [] }], active: 0 });
    closeSearch();
    expect([state.search.open, state.search.running, state.search.hits.length, state.search.active]).toEqual([false, false, 0, -1]);
  });

  it('Escape closes them wherever the focus is, and the boxes use the same close', () => {
    const shell = src('src/app/shell.ts'), home = src('src/workspaces/home.ts');
    expect(shell).toContain("else if (e.key === 'Escape' && state.search.open && state.workspace === 'home' && !state.atStart) closeSearch();");
    expect(shell).toContain("if (e.key === 'Escape') { closeSearch(); q.blur(); }");
    expect(home).toContain("if (e.key === 'Escape') { find.value = ''; closeSearch(); find.blur(); return; }");
  });
});

describe('Ctrl+0', () => {
  it('puts the pages back at 100%', () => {
    expect(src('src/app/shell.ts')).toMatch(/e\.key === '0' \|\| e\.code === 'Digit0'.*resetZoom\(\)/);
    expect(src('src/workspaces/home.ts')).toContain('export function resetZoom() { setZoom(1); }');
  });
});

describe('a field shown for one choice only (Split)', () => {
  it('shows only the box for the way chosen, and a hidden box is not checked', async () => {
    const p = askForm('Split PDF', [
      { k: 'select', id: 'how', label: 'Split', value: 'count', options: [['count', 'Every few pages'], ['size', 'Into files under a size'], ['blank', 'At blank separator pages (left out)']] },
      { k: 'number', id: 'every', label: 'Pages per file (every few pages)', value: 1, min: 1, max: 3, when: { id: 'how', is: ['count'] } },
      { k: 'number', id: 'mb', label: 'Largest file (under a size)', value: 10, min: 0.5, max: 500, step: 0.5, unit: 'MB', when: { id: 'how', is: ['size'] } },
    ], 'Split');
    await tick();
    const box = (id: string) => document.querySelector<HTMLInputElement>(`#fld-${id}`)!.closest<HTMLElement>('.fwhen')!;
    const how = document.querySelector<HTMLSelectElement>('#fld-how')!;
    expect([box('every').hidden, box('mb').hidden]).toEqual([false, true]);
    how.value = 'size'; how.dispatchEvent(new Event('change', { bubbles: true }));
    expect([box('every').hidden, box('mb').hidden]).toEqual([true, false]);
    how.value = 'blank'; how.dispatchEvent(new Event('change', { bubbles: true }));
    expect([box('every').hidden, box('mb').hidden]).toEqual([true, true]);
    /* a number out of range in a hidden box does not stop the form */
    document.querySelector<HTMLInputElement>('#fld-every')!.value = '99';
    document.querySelector<HTMLFormElement>('.dialog')!.requestSubmit();
    expect((await p)?.how).toBe('blank');
    expect(src('src/tools/organize/split.ts')).toContain("when: { id: 'how', is: ['size'] }");
  });
});

describe('Settings', () => {
  it('keeps its place when a choice redraws it (its main part scrolls), and says small sizes in KB', () => {
    const s = src('src/workspaces/settings.ts');
    expect(s).toContain("root.querySelector<HTMLElement>('.settings main'), root.querySelector<HTMLElement>('.settings')");
    expect(s).not.toContain("root.querySelector<HTMLElement>('.settings main, .settings')");
    expect(s).toContain('if (n < 1048576) return `${Math.max(n ? 1 : 0, Math.round(n / 1024)).toLocaleString(currentLang())} KB`;');
  });
});

describe('tabs and the start screen', () => {
  it('closing the last file shows the start screen', () => {
    expect(src('src/app/actions.ts')).toContain("if (!force && !controller.list().length && state.workspace !== 'settings') { state.atStart = true; state.workspace = 'home';");
  });
  it('the start screen shows no other tab\'s page, zoom or unsaved changes; "Opened" is in the language chosen now', () => {
    const shell = src('src/app/shell.ts');
    expect(shell).toContain("if (state.atStart && state.workspace === 'home') { s.innerHTML = ''; return; }");
    expect(shell).toContain("const label = rev.id === controller.get(id).openedRevisionId ? t('Opened') : rev.label;");
  });
});

describe('looks', () => {
  it('the View chip stays on one line, the chips and reading bar buttons show the keyboard focus, Recent stays together', () => {
    const css = src('src/ui/workspaces.css');
    expect(css).toContain('.viewchip { white-space: nowrap;');
    expect(css).toContain('.readbar .rbtn:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }');
    expect(css).toContain('.stleft > .recent { max-width: 560px; }');
    expect(css).toContain('.wtright .search { width: 300px; }');
  });
});
