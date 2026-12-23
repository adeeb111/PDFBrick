// @vitest-environment happy-dom
// How people type: Ask reads chat words, slips and stretched letters as what was meant, never touches what is
// technical, knows the kind of a short message said another way, and reads a question as one frame.
import { it, expect, beforeAll, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { usePlainWords, plain, keepWords } from '../src/agent/plain';
import { intentOf, thanksFirst } from '../src/agent/intent';
import { frameOf, changedPart } from '../src/agent/frame';
import W from '../src/agent/plain-words.json';
const { respond } = await import('../src/agent/chat');

beforeAll(() => usePlainWords(W as never));
beforeEach(() => localStorage.clear());
const p = (s: string) => plain(s).text;

it('chat words, slips, stretched letters and spelled-out letters become plain words', () => {
  expect(p('Thnaks bro')).toBe('Thanks bro');
  expect(p('Olease check B-G-P')).toBe('Please check BGP');
  expect(p('pleeease chek it')).toBe('please check it');
  expect(p('hw r u')).toBe('how are you');
  expect(p('gud mrng')).toBe('good morning');
  expect(p('dont know, im fedup')).toBe("do not know, i'm fed up");
  expect(p('recieve the reciept')).toBe('receive the receipt');
  expect(p('nvm')).toBe('never mind');
  expect(p('gr8, c u l8r')).toMatch(/^great, c you later$/);
});

it('what is technical stays exactly as typed', () => {
  for (const s of ['total of INV-77 for $1,200.50', 'send "teh file" to C:\\Users\\x.pdf', 'is 10.0.0.1 up', 'ping sam.lee@company.example', 'open `chek.sh`', 'Northline and Acme', 'plan b', 'vitamin c'])
    expect(p(s)).toBe(s);
  expect(p('i.e. and e.g.')).toBe('i.e. and e.g.');
});

it('a slip is fixed only when one word is clearly meant; the words of your files are never fixed', () => {
  expect(p('helo')).toBe('hello');
  expect(p('mrng')).toBe('morning');
  expect(p('wat is my rnt')).toBe('what is my rnt');
  keepWords(['topogrm']);
  expect(p('open topogrm')).toBe('open topogrm');
  expect(p('আমার বিল')).toBe('আমার বিল');
});

it('the kind of a short message said another way; questions about files are left alone', () => {
  expect(intentOf('cheers mate')?.act).toBe('thanks');
  expect(intentOf('nah forget it')?.act).toBe('cancel');
  expect(intentOf("that's not what i asked")?.act).toBe('correct');
  expect(intentOf('hmm you sure about that?')?.act).toBe('doubt');
  expect(intentOf('what do u mean')?.act).toBe('clarify');
  for (const q of ['what is the rent', 'show me the lease', 'total for acme', 'how much did i pay northline', 'open the invoice', 'what about yesterday', 'is the INV-77 paid'])
    expect(intentOf(q)).toBeNull();
  expect(thanksFirst("thanks! now what's the total for Acme?")?.rest).toBe("what's the total for Acme?");
});

it('a question as one frame; a short message that changes one part of the one before', () => {
  const names = ['Northline Communications', 'Sample Power'], now = new Date(2026, 11, 9);
  const f = frameOf('how much did I pay Northline last month for invoices that are not paid', names, now);
  expect(f).toMatchObject({ wants: 'amount', kind: 'invoice', party: 'Northline Communications', not: true });
  expect(f.span?.said).toBe('last month');
  expect(frameOf('when is the lease due', names, now).wants).toBe('date');
  expect(frameOf('is the power bill paid', names, now)).toMatchObject({ wants: 'yesno', party: 'Sample Power', kind: 'invoice' });
  const prev = 'how much did I pay Northline last month';
  expect(changedPart(prev, 'this year?', names, now)).toBe('how much did I pay Northline this year?');
  expect(changedPart(prev, 'and Sample Power?', names, now)).toBe('how much did I pay Sample Power last month?');
  expect(changedPart(prev, 'what about the lease clause on pets', names, now)).toBeNull();
});

it('in a conversation: typos, "never mind", "are you sure?" and thanks before a question', async () => {
  const src = { docs: async () => [], attached: [], model: false } as never;
  expect(await respond('thnaks!', src)).toMatchObject({ kind: 'say' });
  expect(await respond('nah forget it', src)).toMatchObject({ kind: 'say', text: expect.stringMatching(/dropped|forget it|left it/) });
  expect(await respond('you sure?', src)).toMatchObject({ kind: 'say', text: expect.stringMatching(/Ask me something first/) });
  const again = await respond('are you sure?', { ...(src as object), prev: 'what is the rent' } as never) as { lead?: string };
  expect(again.lead).toMatch(/checked again|Checked again/);
});
