// @vitest-environment happy-dom
// The editor's one row (UI redesign 1.1): the app's Back/Forward, Read and search move into it and come back after.
import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { syncRow, cutTabs, ribbonPlain, setRibbonPlain } from '../src/app/onerow';
import { state } from '../src/app/state';

const shell = () => {
  document.body.innerHTML = `<div class="app"><div class="ribbon"><div class="navarrows"></div><div class="wstabs"></div><div class="spacer"></div>
    <button class="readmode"></button><label class="search"><input id="q"></label><button data-act="terminal"></button></div>
    <div class="wsrow"><div class="ws"><div class="wtrow"><span class="wtlead"></span><div class="wtabs"></div><span class="wtright"></span></div></div></div></div>`;
  return document.body;
};

describe('the editor row', () => {
  beforeEach(() => localStorage.clear());
  it('takes the app row parts while the editor is open and gives them back after it closes', () => {
    const app = shell();
    state.workspace = 'edit'; state.atStart = false;
    syncRow(app);
    expect(app.querySelector('.wtright .search')).not.toBeNull();
    expect(app.querySelector('.wtlead .navarrows')).not.toBeNull();
    expect(app.querySelector('.app')!.classList.contains('onerow')).toBe(true);
    app.querySelector('.ws')!.innerHTML = '';           /* the editor closes: its row leaves the page */
    state.workspace = 'tools';
    syncRow(app);
    expect(app.querySelector('.ribbon > .search #q')).not.toBeNull();
    expect(app.querySelector('.ribbon > .navarrows')).not.toBeNull();
    expect(app.querySelector('.app')!.classList.contains('onerow')).toBe(false);
  });
  it('Plain is the default and a choice of Details is kept', () => {
    expect(ribbonPlain()).toBe(true);
    setRibbonPlain(false);
    expect(ribbonPlain()).toBe(false);
  });
});

it('finds the editor tabs there is no room for, at either end', () => {
  const row = document.createElement('div');
  row.innerHTML = '<div class="wtabs"><button class="wtab" data-tab="a"></button><button class="wtab" data-tab="b"></button><button class="wtab" data-tab="c"></button><button class="wtab" data-tab="d" hidden></button></div>';
  const at = (s: string, left: number, right: number) => { row.querySelector(s)!.getBoundingClientRect = () => ({ left, right }) as DOMRect; };
  at('.wtabs', 100, 300); at('[data-tab="a"]', 60, 130); at('[data-tab="b"]', 130, 220); at('[data-tab="c"]', 270, 340); at('[data-tab="d"]', 340, 400);
  expect(cutTabs(row).map(x => x.dataset.tab)).toEqual(['a', 'c']);
});
