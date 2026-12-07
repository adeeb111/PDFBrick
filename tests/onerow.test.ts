// @vitest-environment happy-dom
// The editor's one row (UI redesign 1.1): the app's Back/Forward, Read and search move into it and come back after.
import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { syncRow, ribbonPlain, setRibbonPlain } from '../src/app/onerow';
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
