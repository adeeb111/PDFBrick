// @vitest-environment happy-dom
// What Ask learns from everything on the computer: spreadsheet rows as facts, what words mean, who is whose, names
// that go together, and lines worth keeping from books. Every answer names its file.
import { it, expect, beforeAll, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { learnKnowledge, askKnow, saveKnow, type Know } from '../src/agent/knowledge';
const { respond } = await import('../src/agent/chat');

const doc = (path: string, units: [string, string][]) => ({ path, name: path.split('/').pop()!, modified: 1, units: units.map(([where, text]) => ({ where, text })) });
/* a play long enough to be read as a book */
const scenes = [
  'Polonius, father of Ophelia, gives his son Laertes advice before he sails.',
  'Hamlet speaks with Horatio upon the platform at Elsinore in Denmark.',
  "Claudius is the king of Denmark, and Gertrude is Hamlet's mother.",
  'Love is not love which alters when it alteration finds.',
  'There is nothing either good or bad, but thinking makes it so.',
  'Give every man thy ear, but few thy voice, and keep thy friends close.',
  'Our doubts are traitors, and make us lose the good we oft might win by fearing to attempt.',
  'Horatio and Hamlet walk at night, and Hamlet tells Horatio of his fear.',
  'Ophelia and Laertes talk of love, and Polonius warns Ophelia about Hamlet.',
];
let book: [string, string][] = [];
for (let i = 0; book.map(x => x[1]).join(' ').length < 70_000; i++) book.push([`Line ${i + 1}`, scenes[i % scenes.length]]);
book = [['Line 0', 'Glossary. Quietus means a release from life, or the settling of a debt.'], ...book];
const contacts = doc('/d/Contacts.xlsx', [
  ['People · A1', 'Name'], ['People · B1', 'Phone'], ['People · C1', 'City'],
  ['People · A2', 'Sam Lee'], ['People · B2', '613-555-0101'], ['People · C2', 'Ottawa'],
  ['People · A3', 'Priya Das'], ['People · B3', '613-555-0199'], ['People · C3', 'Toronto'],
]);
const csv = doc('/d/vendors.csv', [['Line 1', 'Vendor,Account,Contact'], ['Line 2', 'Sample Utility,AC-77,billing@utility.example'], ['Line 3', 'Northline,R-12,help@northline.example']]);
const notes = doc('/d/notes.txt', [['Line 1', 'Sample Utility is a utility company that serves the city of Ottawa.'], ['Line 2', 'Sam Lee was born in Dhaka and lives in Ottawa.']]);
let K: Know;

beforeAll(async () => { K = await learnKnowledge([doc('/d/Hamlet.txt', book), contacts, csv, notes]); saveKnow(K); });

it('a book is read as a book; the paperwork is not', () => {
  expect(K.books).toEqual(['/d/Hamlet.txt']);
  expect(K.quotes.length).toBeGreaterThan(3);
  expect(K.quotes.every(q => q.path === '/d/Hamlet.txt')).toBe(true);
});

it('the rows of a sheet and a CSV become facts about the thing each row names', () => {
  expect(askKnow("what is Sam Lee's phone")).toMatchObject({ text: "Sam Lee's phone: 613-555-0101.", cites: [{ name: 'Contacts.xlsx', where: 'People · row 2' }] });
  expect(askKnow('what is the city of Priya Das')?.text).toBe("Priya Das's city: Toronto.");
  expect(askKnow("what is Northline's account")?.text).toBe("Northline's account: R-12.");
});

it('who is whose, what a word means, where someone was born', () => {
  expect(askKnow('who is the father of Ophelia')?.text).toBe('Polonius, father of Ophelia.');
  expect(askKnow("who is Hamlet's mother")?.text).toBe('Gertrude, mother of Hamlet.');
  expect(askKnow('what does quietus mean')?.text).toMatch(/^Quietus: a release from life/);
  expect(askKnow('tell me about Sam Lee')?.text).toMatch(/Phone: 613-555-0101\.[\s\S]*Born in: Dhaka\./);
});

it('names that go together, across files', () => {
  expect(K.near.hamlet).toEqual(expect.arrayContaining(['horatio']));
  expect(askKnow('who is Horatio')?.text).toMatch(/Comes up \d+ times in 1 file, most with .*Hamlet/);
  expect(askKnow('which books mention Denmark')).toMatchObject({ text: expect.stringMatching(/^Denmark comes up \d+ times in 1 file.$/), cites: [{ name: 'Hamlet.txt' }] });
});

it('what your books say about something, with the book named', () => {
  const r = askKnow('what do my books say about love')!;
  expect(r.text).toMatch(/“.*[Ll]ove.*” \(Hamlet\)/);
  expect(askKnow('a quote about bicycles')?.text).toMatch(/Nothing in your books/);
});

it('questions for the files are left alone; answers in a conversation carry their source', async () => {
  for (const q of ['what is the rent', 'how much did I pay Northline', 'what is the notice period']) expect(askKnow(q)).toBeNull();
  const r = await respond('who is the father of Ophelia?', { docs: async () => [], attached: [], model: false } as never) as { kind: string; text: string; cites: { name: string }[] };
  expect(r).toMatchObject({ kind: 'answer', text: 'Polonius, father of Ophelia.' });
  expect(r.cites[0].name).toBe('Hamlet.txt');
});
