// @vitest-environment happy-dom
// Round 2 of the 1.1 hunt: menus, file tests, the phone sheet and what a file names.
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => { (globalThis as { Worker?: unknown }).Worker ??= class { postMessage() {} addEventListener() {} terminate() {} }; });
import { readFileSync } from 'node:fs';
import { openMenu } from '../src/app/menu';
import { namesTests } from '../src/app/names-tests';
import { testName } from '../src/app/doc-tests';
import { showSave } from '../src/ui/phonetop';

describe('app, round 2', () => {
  it('the arrows pass over a menu item that is off', () => {
    document.body.innerHTML = '<button id="b"></button><div id="m" hidden><button role="menuitem" id="1"></button><button role="menuitem" id="2" disabled></button><button role="menuitem" id="3"></button></div>';
    openMenu(document.getElementById('b')!, document.getElementById('m')!);
    const key = (k: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    expect(document.activeElement!.id).toBe('1'); key('ArrowDown'); expect(document.activeElement!.id).toBe('3'); key('ArrowUp'); expect(document.activeElement!.id).toBe('1');
  });
  it('finds the name of a file\'s tests wherever it is, also across two pieces', () => {
    const at = (n: number, len: number) => { const b = new Uint8Array(len); b.set(new TextEncoder().encode('/PDFBrickTests'), n); return b; };
    for (const n of [0, (1 << 20) - 5, (1 << 20) + 40, 3_000_000 - 14]) expect(namesTests(at(n, 3_000_000)), String(n)).toBe(true);
    expect(namesTests(new Uint8Array(3_000_000))).toBe(false);
  });
  it('a test this version does not know is named as one', () => { expect(testName({ k: 'max-words' } as never)).toBe('A test from a newer PDFBrick (max-words)'); });
  it('the phone Save button says whether its list is open', () => {
    document.body.innerHTML = '<div><button data-ph="save" aria-expanded="false"></button><div class="phsave" hidden></div></div>';
    const list = document.querySelector<HTMLElement>('.phsave')!, b = document.querySelector('[data-ph="save"]')!;
    showSave(list, true); expect(list.hidden).toBe(false); expect(b.getAttribute('aria-expanded')).toBe('true'); showSave(list, false); expect(b.getAttribute('aria-expanded')).toBe('false');
  });
  it('More is on the start screen in every view, with Studios and Library in it', () => {
    const s = readFileSync('src/app/start.ts', 'utf8'); expect(s).not.toMatch(/rest\.length \? `<(div class="strow strest|button class="stile press" data-more)/); expect(s).toContain('data-studios');
  });
});
