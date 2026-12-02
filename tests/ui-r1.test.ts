// @vitest-environment happy-dom
// R1 UI findings: a question whose OK loses work starts on Cancel (PB-R1-009); dialog fields are never squeezed
// (PB-R1-007); check-box labels in the folder search never break inside a word (PB-R1-008); Ctrl+Shift+S is Save as
// (PB-R1-003).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ask } from '../src/app/form';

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

  it('Ctrl+Shift+S saves as', () => {
    const shell = readFileSync('src/app/shell.ts', 'utf8');
    /* desktop: Save as asks where; browser: Save as opens the Save as menu (round 1, WEBSPACES-6) */
    expect(shell).toContain("else void saveActive(e.shiftKey); }");
    expect(shell).toContain("e.shiftKey && !('__TAURI_INTERNALS__' in window) ? [...document.querySelectorAll<HTMLElement>('[data-act=\"saveas\"], [data-pop=\"saveas\"]')]");
  });
});
