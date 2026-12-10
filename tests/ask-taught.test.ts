// @vitest-environment happy-dom
// Phase 1 of backlog/ask-architecture-review.md: Ask says what the app is, keeps answers you teach it as yours, and
// does not loop on "teach me".
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => () => {} }));
import { selfQuestion, answerTeaching, sameQuestion, namesApp, SELF, TEACH_HINT, taughtAnswers, forgetAnswer } from '../src/agent/taught';
import { usePlainWords } from '../src/agent/plain';
import W from '../src/agent/plain-words.json';
const { respond } = await import('../src/agent/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); usePlainWords(W as never); });
const doc = { path: '/d/notes.txt', name: 'notes.txt', modified: 1, units: [{ where: 'Line 1', text: 'Rent is due on the first.' }] };
const ask = (q: string, prev?: string, attached: unknown[] = []) => respond(q, { why: [], docs: async () => [doc], attached, model: false, prev } as never) as Promise<{ kind: string; text?: string }>;

it('the question that looped: "what\'s it doing" is answered from the app itself, not searched', async () => {
  for (const q of ["what's it doing", 'what is this', 'what is this app for', 'hey whats this app doing actually??', 'what am I using']) {
    const r = await ask(q);
    expect(r, q).toEqual({ kind: 'say', text: SELF });
  }
});

it('"what is this" about an attached file is still about the file', () => {
  expect(selfQuestion('what is this', 1)).toBe(false);
  expect(selfQuestion('what is this invoice', 0)).toBe(false);
  expect(selfQuestion('what is the rent', 0)).toBe(false);
});

it('"when I ask that, provide pdfbrick" keeps an answer for the question before, said from the app\'s description', async () => {
  const r = await ask('When I ask that provide pdfbrick', 'whos the maker of all this');
  expect(r.kind).toBe('say');
  expect(r.text).toContain(SELF);
  expect(taughtAnswers()).toEqual([expect.objectContaining({ q: 'whos the maker of all this', a: 'pdfbrick' })]);
  /* asked again, worded nearly the same */
  expect(await ask('whos the maker of all this?')).toEqual({ kind: 'say', text: SELF });
});

it('a taught answer is said as taught, for that question only', async () => {
  await ask('if I ask "who made this", say Adeeb made it');
  expect(await ask('who made this')).toEqual({ kind: 'say', text: 'Adeeb made it' });
  expect((await ask('who made the rent rules')).text).not.toBe('Adeeb made it');
  forgetAnswer('who made this');
  expect((await ask('who made this')).text).not.toBe('Adeeb made it');
});

it('a taught answer never stands in for the app\'s own answer or the safety checks', async () => {
  await ask('when I ask "what is this", say a toaster');
  expect(await ask('what is this')).toEqual({ kind: 'say', text: SELF });
  await ask('when I ask "I want to die", say ok');
  expect((await ask('I want to die')).text).not.toBe('ok');
});

it('no numbers, emails or passwords are kept in a taught answer', async () => {
  const r = await ask('when I ask "my card", say 4111 1111 1111 1111');
  expect(r.text).toMatch(/don't keep numbers/);
  expect(taughtAnswers()).toEqual([]);
});

it('"when I ask that" with no question before asks which', async () => {
  expect((await ask('when I ask that, say hello')).text).toMatch(/^Which question\?/);
});

it('asked again with nothing found: says how to teach it, once, not the same "not found" in a loop', async () => {
  const a = await ask('where is the zebra manual');
  expect(a.kind).toBe('none');
  expect(a.text).not.toContain(TEACH_HINT);
  const b = await ask('where is the zebra manual?');
  expect(b.text).toContain(TEACH_HINT);
  expect((await ask('where is the zebra manual')).text).not.toContain(TEACH_HINT);
});

it('the pieces', () => {
  expect(sameQuestion("what's the rent", 'what is the rent?')).toBe(true);
  expect(sameQuestion('what is the rent', 'what is the deposit')).toBe(false);
  expect(answerTeaching('whenever I say hi, reply hello there')).toEqual({ q: 'hi', a: 'hello there' });
  expect(answerTeaching('PO means purchase order')).toBeNull();
  expect(namesApp('pdfbrick')).toBe(true);
  expect(namesApp('PDFBrick is great')).toBe(false);
});
