// @vitest-environment happy-dom
// The moves of a conversation: news, setbacks, plans, venting, hand-offs, nudges, people named. Said back in the
// person's words, kindly, and never a search of the files.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { moveOf, turned, stopListening } from '../src/agent/moves';
const { respond } = await import('./ask-engine');

beforeEach(() => { localStorage.clear(); stopListening(); });
const say = async (m: string, more: object = {}) => ((await respond(m, { docs: async () => [], attached: [], model: false, ...more } as never)) as { text?: string }).text ?? '';
const mv = (m: string, o: object = {}) => moveOf(m, m, { techy: false, ...o });

it('their words, turned to face them', () => {
  expect(turned('I lost my wallet')).toBe('you lost your wallet');
  expect(turned('we are moving to Dhaka')).toBe('you are moving to Dhaka');
  expect(turned('it was late')).toBe('it was late');
});

it('news, setbacks, plans and trouble with someone get a reply about them', async () => {
  expect(mv('my car broke down this morning')).toMatchObject({ key: 'setback', v: 'Your car broke down this morning' });
  expect(mv('we are moving to Dhaka next month')).toMatchObject({ key: 'plan', v: 'You are moving to Dhaka next month' });
  expect(mv('my landlord refuses to fix the heating')?.key).toBe('receiving');
  expect(mv('i passed my driving test')?.key).toBe('good_news');
  expect(mv("i didn't pass my test")?.key).not.toBe('good_news');
  expect(await say('my car broke down this morning')).toMatch(/rotten luck|sorry/);
});

it('"let me vent": the next lines are heard, not searched; a question or a thanks still gets its own answer', async () => {
  expect(await say("i don't want advice, just need to vent")).toMatch(/listening/);
  expect(await say('work has been brutal lately')).toMatch(/^Work has been brutal lately\. /);
  expect(await say('nobody listens to me in meetings')).toMatch(/^Nobody listens to you in meetings\. /);
  expect(mv('what is my rent')).toBeNull();
  expect(await say('cheers mate')).not.toMatch(/Cheers mate\. /);
});

it('hand-offs, nudges, laughs, "wow" after an answer, and what we were on', async () => {
  expect(mv('one more thing')?.key).toBe('handoff');
  expect(mv('you there?')?.key).toBe('nudge');
  expect(mv('hahaha')?.key).toBe('laugh');
  expect(mv('wow', { lastKind: 'answer' })?.key).toBe('react_awe');
  expect(mv('wow', { lastKind: 'say' })).toBeNull();
  expect(await say('what were we talking about', { prev: 'what is my rent' })).toMatch(/what is my rent/);
});
it.fails('MindBot, known wrong: "where were we" is read as a question about a place', async () => {
  expect(await say('where were we')).toMatch(/Nothing yet/);
});

it('a person named: asked before it is kept (the default); "yes" keeps it, with Undo; "always" and "never" are yours to set', async () => {
  const src = { docs: async () => [], attached: [], model: false } as never;
  expect((await respond('my sister is called Meg', src) as { text: string }).text).toBe('Meg, nice. Want me to remember that? (yes or no)');
  expect(JSON.stringify(localStorage)).not.toMatch(/My sister is Meg/);
  const yes = await respond('yes', src) as { text: string; undo?: { q: string } };
  expect(yes.text).toMatch(/Saved/);
  expect(yes.undo?.q).toMatch(/^fact /);
  expect(JSON.stringify(localStorage)).toMatch(/My sister is Meg/);
  await respond('my brother is called Sam', src);
  expect((await respond('no', src) as { text: string }).text).toMatch(/won't keep it/);
  expect(JSON.stringify(localStorage)).not.toMatch(/My brother is Sam/);
  await respond('always remember people', src);
  expect((await respond('my friend is called Priya', src) as { text: string }).text).toMatch(/^Priya, /);
  expect(JSON.stringify(localStorage)).toMatch(/My friend is Priya/);
  await respond('never remember people', src);
  expect((await respond('my boss is called Tom', src) as { text: string }).text).toBe('Tom, nice.');
  expect(JSON.stringify(localStorage)).not.toMatch(/My boss is Tom/);
});

it('never about files, numbers or tools', () => {
  expect(moveOf('i lost the invoice from Acme', 'i lost the invoice from Acme', { techy: true })).toBeNull();
  expect(mv('wow')).toBeNull();
});
