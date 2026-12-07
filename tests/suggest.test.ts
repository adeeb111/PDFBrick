// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ state: { workspace: 'edit', activeDoc: null, prefs: { suggestions: 'on' } } }));
import { registerSuggestions, collect } from '../src/onboard/suggest';

describe('Suggestions', () => {
  it('asks every provider, keeps one of each id, waiting first, and survives a provider that fails', async () => {
    registerSuggestions(() => [{ id: 'a', group: 'file', label: 'A', hint: '', run: () => {} }]);
    registerSuggestions(async () => [{ id: 'b', group: 'waiting', label: 'B', hint: '', run: () => {} }, { id: 'a', group: 'file', label: 'A again', hint: '', run: () => {} }]);
    registerSuggestions(() => { throw new Error('broken'); });
    registerSuggestions(m => (m.docId ? [] : [{ id: 'c', group: 'selected', label: 'C', hint: '', run: () => {} }]));
    const got = await collect({ workspace: 'edit', docId: null, selection: null });
    expect(got.map(s => s.label)).toEqual(['B', 'C', 'A']);
  });
});
