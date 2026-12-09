// @vitest-environment happy-dom
// A long conversation that holds together (thread.ts), and Ask shaped by how you talk to it (style.ts).
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { topicOf, opened, followOn, callback, earlier, heard } from '../src/agent/thread';
import { shapeCommand, shape, choose, said, react, observe, describe } from '../src/agent/style';
const { respond } = await import('../src/agent/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const H = 3_600_000, NOW = Date.now();
const say = async (m: string) => ((await respond(m, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('what a thing of yours is called, said back', () => {
  expect(topicOf('my car broke down')).toBe('your car');
  expect(topicOf('we are moving to Dhaka next month')).toBe('the move to Dhaka');
  expect(topicOf('i got the job')).toBe('the job');
});

it('"it" follows the thing, "he" the person; a good turn closes it', () => {
  opened('setback', 'Your car broke down', 'my car broke down', NOW - H);
  opened('receiving', '', 'my boss keeps moving my deadlines', NOW - H / 2);
  expect(followOn("it's still not fixed", NOW)).toMatch(/your car/);
  expect(followOn('he did it again', NOW)).toMatch(/exhausting with your boss/);
  expect(followOn('they fixed it', NOW)).toBe('Good to hear your car got sorted.');
  expect(followOn('what is the rent?', NOW)).toBeNull();
});

it('back after a while: asked once, never twice, nothing older than 2 weeks', () => {
  opened('plan', 'You are moving to Dhaka', 'we are moving to Dhaka', NOW - 10 * H);
  expect(callback(2 * H, NOW)).toBeNull();
  expect(callback(8 * H, NOW)).toBe("How's the move to Dhaka going?");
  expect(callback(8 * H, NOW)).toBeNull();
  opened('setback', '', 'my laptop died', NOW - 20 * 24 * H);
  expect(callback(8 * H, NOW)).toBeNull();
});

it('what you said before, found by its words', () => {
  heard('my boss keeps moving my deadlines', NOW - 26 * H);
  heard('what is my rent', NOW - H);
  expect(earlier('what did i say about my boss?', NOW)).toBe('You said “my boss keeps moving my deadlines” (yesterday).');
  expect(earlier('did i tell you about the wedding?', NOW)).toMatch(/don't have anything/);
});

it('reshaped by saying so: short, tone, banned words, your words for things, "don\'t say that again"', () => {
  expect(shapeCommand('keep it short')).toMatch(/Short/);
  expect(choose(['Sure.', 'Of course, I would be glad to help with that.'], () => 0.99)).toBe('Sure.');
  shapeCommand('say bills, not invoices');
  expect(shape('Your Invoices from Acme')).toBe('Your Bills from Acme');
  shapeCommand('stop saying sorted');
  expect(choose(['All sorted.', 'Done.'], () => 0)).toBe('Done.');
  said('Ha, glad that landed.');
  expect(shapeCommand("don't say that again")).toMatch(/won't say that again/);
  expect(choose(['Ha, glad that landed.', 'Ha. Good to hear you laugh.'], () => 0)).toBe('Ha. Good to hear you laugh.');
  expect(describe()).toMatch(/short.*“bills” for “invoices”.*never “sorted”.*1 dropped/);
  expect(shapeCommand('call me Adeeb')).toBeNull();
});

it('learns from how you react and how you write', () => {
  said('Ha, glad that landed.'); react('lol');
  said('Ha, glad that landed.'); react('haha');
  expect(choose(['Ha, glad that landed.', 'Ha. Good to hear you laugh.'], () => 0.6)).toBe('Ha, glad that landed.');
  for (let i = 0; i < 6; i++) observe('ok thx');
  expect(shape('Hello! Of course.')).toBe('Hey. Sure.');
});

it('in a conversation', async () => {
  expect(await say('my car broke down this morning')).toMatch(/sorry|rotten luck/i);
  expect(await say("it's still not fixed")).toMatch(/your car/);
  expect(await say('keep it short')).toMatch(/Short/);
  expect(await say('what did i say about my car?')).toMatch(/my car broke down this morning/);
});
