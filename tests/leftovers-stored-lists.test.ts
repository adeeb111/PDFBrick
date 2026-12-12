// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [] }, refresh: () => {}, onRefresh: () => {} }));
const { recentFiles, forgetRecent, rememberRecent } = await import('../src/app/native');
const { pins, isPinned, setPin } = await import('../src/app/pins');

it('Recent and pinned lists skip a damaged stored entry instead of throwing', () => {
  localStorage.setItem('pdfbrick.recent.v1', JSON.stringify([{ name: 'a.pdf', path: 'C:/a.pdf', at: 1 }, { name: 'b.pdf', path: 42 }, { name: {}, path: 'C:/c.pdf' }, null, 'x']));
  expect(recentFiles()).toEqual([{ name: 'a.pdf', path: 'C:/a.pdf', at: 1 }]);
  expect(() => forgetRecent('C:/zzz.pdf')).not.toThrow();
  expect(() => rememberRecent([{ name: 'd.pdf', path: 'C:/d.pdf', bytes: new Uint8Array() }])).not.toThrow();
  expect(recentFiles().map(r => r.name)).toEqual(['d.pdf', 'a.pdf']);
  localStorage.setItem('pdfbrick.recent.v1', '{"not":"a list"}');
  expect(recentFiles()).toEqual([]);

  localStorage.setItem('pdfbrick.pinned.v1', JSON.stringify([{ name: 'a.pdf', path: 'C:/a.pdf' }, { name: 'b.pdf', path: ['C:/b.pdf'] }]));
  expect(pins()).toEqual([{ name: 'a.pdf', path: 'C:/a.pdf' }]);
  expect(isPinned('C:/A.pdf')).toBe(true);
  expect(() => setPin('C:/e.pdf', 'e.pdf', true)).not.toThrow();
});
