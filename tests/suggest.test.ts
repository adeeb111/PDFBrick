// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ state: { workspace: 'edit', activeDoc: null, prefs: { suggestions: 'on' } } }));
import { registerSuggestions, collect, openSuggestions, updateDot } from '../src/onboard/suggest';
import { state } from '../src/app/state';

describe('Suggestions', () => {
  it('asks every provider, keeps one of each id, waiting first, and survives a provider that fails', async () => {
    registerSuggestions(() => [{ id: 'a', group: 'file', label: 'A', hint: '', run: () => {} }]);
    registerSuggestions(async () => [{ id: 'b', group: 'waiting', label: 'B', hint: '', run: () => {} }, { id: 'a', group: 'file', label: 'A again', hint: '', run: () => {} }]);
    registerSuggestions(() => { throw new Error('broken'); });
    registerSuggestions(m => (m.docId ? [] : [{ id: 'c', group: 'selected', label: 'C', hint: '', run: () => {} }]));
    const got = await collect({ workspace: 'edit', docId: null, selection: null });
    expect(got.map(s => s.label)).toEqual(['B', 'C', 'A']);
  });

  it('two quick opens show one list', async () => {
    const btn = document.createElement('button'); document.body.append(btn);
    await Promise.all([openSuggestions(btn), openSuggestions(btn)]);
    expect(document.querySelectorAll('.suggestmenu').length).toBe(1);
    document.querySelector<HTMLElement>('.suggestmenu')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelectorAll('.suggestmenu').length).toBe(0);
  });

  it('turning suggestions off outdates a check still running, so the dot stays off', async () => {
    let release = () => {};
    const gate = new Promise<void>(r => { release = r; });
    registerSuggestions(async m => { if (m.dot) await gate; return []; });
    const btn = document.createElement('button');
    const running = updateDot(btn);
    (state.prefs as { suggestions: string }).suggestions = 'off';
    await updateDot(btn);
    release(); await running;
    expect(btn.classList.contains('has')).toBe(false);
    (state.prefs as { suggestions: string }).suggestions = 'on';
  });
});
