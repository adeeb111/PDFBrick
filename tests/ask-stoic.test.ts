// @vitest-environment happy-dom
// The Stoics in Ask: the texts as a pack, a line now and then after a setback (once a day, never in a crisis or a loss,
// never after "no more quotes"), and "a Stoic thought" on request, word for word from the text.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { stoicPassages, stoicLine, thought, LINES, quotesOff } from '../src/agent/stoic';
const { respond } = await import('../src/agent/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const say = async (m: string) => ((await respond(m, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the three texts, whole, with nothing of Project Gutenberg in them', async () => {
  const ps = await stoicPassages();
  expect(new Set(ps.map(p => p.book))).toEqual(new Set(['Meditations', 'Enchiridion', 'Discourses']));
  expect(ps.length).toBeGreaterThan(600);
  expect(ps.some(p => /gutenberg/i.test(p.text))).toBe(false);
});

it('the lines Ask says are word for word in the text, at the place it names', async () => {
  const ps = await stoicPassages();
  for (const l of Object.values(LINES)) {
    const ch = l.where.replace('Enchiridion, ', '');
    expect(ps.some(p => p.book === 'Enchiridion' && (p.where === ch || p.where.startsWith(`${ch},`)) && p.text.includes(l.text)), l.text).toBe(true);
  }
});

it('once a day after a setback, never when turned off', () => {
  const day = new Date(2026, 11, 9);
  expect(stoicLine('setback', day)).toMatch(/Demand not that events/);
  expect(stoicLine('receiving', day)).toBeNull();
  expect(stoicLine('receiving', new Date(2026, 11, 10))).toMatch(/disturbed not by things/);
  quotesOff(true);
  expect(stoicLine('setback', new Date(2026, 11, 12))).toBeNull();
  expect(stoicLine('loss', new Date(2026, 11, 13))).toBeNull();
});

it('a Stoic thought on request; "no more quotes" stops the lines in conversation', async () => {
  const th = await thought(() => 0.3);
  expect(th?.text.split(/\s+/).length).toBeLessThanOrEqual(32);
  expect(await say('give me a stoic thought')).toMatch(/^“.+”\n(Epictetus|Marcus Aurelius), /);
  expect(await say('no more quotes')).toMatch(/no more quotes/);
  expect(await say('my car broke down this morning')).not.toMatch(/Epictetus/);
});
