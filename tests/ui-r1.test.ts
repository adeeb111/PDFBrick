// @vitest-environment happy-dom
// R1 UI findings: a question whose OK loses work starts on Cancel (PB-R1-009); dialog fields are never squeezed
// (PB-R1-007); check-box labels in the folder search never break inside a word (PB-R1-008); Ctrl+Shift+S is Save as
// (PB-R1-003).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ask } from '../src/app/form';
import { saveShortcut } from '../src/app/save-keys';

const css = readFileSync('src/ui/workspaces.css', 'utf8');

describe('R1 UI', () => {
  it('a careful question starts on Cancel; an ordinary one on OK', async () => {
    const careful = ask('Close it without saving? It is lost.', 'OK', { cancelFirst: true });
    await Promise.resolve();
    expect((document.activeElement as HTMLElement).hasAttribute('data-x')).toBe(true);
    (document.querySelector('[data-x]') as HTMLElement).click();
    expect(await careful).toBe(false);
    const plain = ask('Go on with this? Nothing is lost.');
    await Promise.resolve();
    expect((document.activeElement as HTMLElement).classList.contains('primary')).toBe(true);
    (document.querySelector('[data-x]') as HTMLElement).click();
    await plain;
  });

  it('dialog fields keep their height and check labels do not wrap mid-word', () => {
    expect(css).toMatch(/\.dialog > input, \.dialog > select[^{]*\{ flex-shrink: 0; \}/);
    expect(css).toMatch(/\.fs-row \.chk \{[^}]*white-space: nowrap/);
  });

  it('Ctrl+Shift+S saves as (behaviour of the key decision)', () => {
    const k = (key: string, o: { ctrl?: boolean; meta?: boolean; shift?: boolean } = {}) => ({ key, ctrlKey: !!o.ctrl, metaKey: !!o.meta, shiftKey: !!o.shift });
    const web = { desktop: false, menuShown: true }, webNoMenu = { desktop: false, menuShown: false }, desk = { desktop: true, menuShown: true };
    /* Ctrl/Cmd+S saves, wherever it is pressed */
    for (const ctx of [web, webNoMenu, desk]) {
      expect(saveShortcut(k('s', { ctrl: true }), ctx)).toBe('save');
      expect(saveShortcut(k('s', { meta: true }), ctx)).toBe('save');
    }
    /* desktop: Save as asks where, even when a Save as menu is on screen (PB-R1-003) */
    expect(saveShortcut(k('S', { ctrl: true, shift: true }), desk)).toBe('saveas-dialog');
    expect(saveShortcut(k('s', { meta: true, shift: true }), { desktop: true, menuShown: false })).toBe('saveas-dialog');
    /* browser: Save as opens the Save as menu (round 1, WEBSPACES-6); with none on screen it is still Save as, never a
       plain save over the original */
    expect(saveShortcut(k('S', { ctrl: true, shift: true }), web)).toBe('saveas-menu');
    expect(saveShortcut(k('s', { meta: true, shift: true }), web)).toBe('saveas-menu');
    expect(saveShortcut(k('S', { ctrl: true, shift: true }), webNoMenu)).toBe('saveas-dialog');
    /* not a save key: S without Ctrl/Cmd, or another letter */
    expect(saveShortcut(k('s'), web)).toBeNull();
    expect(saveShortcut(k('S', { shift: true }), web)).toBeNull();
    expect(saveShortcut(k('p', { ctrl: true }), web)).toBeNull();
    expect(saveShortcut(k('a', { ctrl: true, shift: true }), desk)).toBeNull();
  });

  it('the shell acts on that decision', () => {
    const shell = readFileSync('src/app/shell.ts', 'utf8');
    expect(shell).toContain("const act = saveShortcut(e, { desktop, menuShown: !!menu?.offsetParent });");
    expect(shell).toContain("if (act === 'saveas-menu') menu!.click(); else void saveActive(act === 'saveas-dialog');");
  });
});
