// @vitest-environment happy-dom
// How people type: Ask reads chat words, slips and stretched letters as what was meant, never touches what is
// technical, knows the kind of a short message said another way, and reads a question as one frame.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const { respond } = await import('./ask-engine');

beforeEach(() => localStorage.clear());

it('in a conversation: typos, "never mind", "are you sure?" and thanks before a question', async () => {
  const src = { docs: async () => [], attached: [], model: false } as never;
  expect(await respond('thnaks!', src)).toMatchObject({ kind: 'say' });
  expect(await respond('nah forget it', src)).toMatchObject({ kind: 'say', text: expect.stringMatching(/dropped|forget it|left it/) });
  expect(await respond('you sure?', src)).toMatchObject({ kind: 'say', text: expect.stringMatching(/Ask me something first/) });
  const again = await respond('are you sure?', { ...(src as object), prev: 'what is the rent' } as never) as { lead?: string };
  expect(again.lead).toMatch(/checked again|Checked again/);
});
