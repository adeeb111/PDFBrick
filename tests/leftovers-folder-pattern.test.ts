import { it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false, readPaths: async () => [] }));
const { findIn } = await import('../src/search/folders');

const file = (name: string, ...pages: string[]) => ({ name, units: pages.map((text, i) => ({ where: `Page ${i + 1}`, page: i + 1, text })) });

it('a Pattern search understands Unicode classes (\\p{L}, \\p{Script=Bengali})', () => {
  const r = findIn([file('a.pdf', 'price 42 আমার সোনার বাংলা')], '\\p{Script=Bengali}+', true, false);
  expect(r).toHaveLength(1);
  expect(r[0].hits[0].len).toBeGreaterThan(1);
  expect(findIn([file('b.pdf', '123 Zoë')], '\\p{L}+', true, true)[0].hits[0].at).toBe(4);
  /* a pattern only valid without the u flag still works */
  expect(findIn([file('c.pdf', 'a-b')], 'a\\-b', true, false)).toHaveLength(1);
});
