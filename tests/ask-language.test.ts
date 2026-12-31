// @vitest-environment happy-dom
// Ask's language packs: its English words go into a file in the languages folder; a translation dropped back there is
// checked line by line and spoken. A message in a script Ask has no translation for gets the folder, in English.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const L = await import('../src/agent/lang');
const { respond } = await import('./ask-engine');

beforeEach(() => { localStorage.clear(); L.setLanguage(''); });
const someLine = () => L.englishLines().find(l => !/\{(addr|v)\}/.test(l))!;

it('the template carries every line once, English = English, with how to translate it', () => {
  const j = JSON.parse(L.template());
  expect(j.code).toBe('en');
  expect(j.how).toMatch(/\{addr\}/);
  const ls = L.englishLines();
  expect(ls.length).toBeGreaterThan(20);
  expect(new Set(ls).size).toBe(ls.length);
  for (const l of ls) expect(j.lines[l]).toBe(l);
});

it('a translation is checked line by line: places kept, nothing empty, too long or HTML', () => {
  const withV = L.englishLines().find(l => l.includes('{v}'));
  const ok = someLine();
  const lines: Record<string, string> = { [ok]: 'অনুবাদ', 'not a line': '' };
  if (withV) lines[withV] = 'কোনো জায়গা নেই';
  const p = L.readPack('bn.json', JSON.stringify({ language: 'বাংলা', code: 'bn', lines }))!;
  expect(p.code).toBe('bn');
  expect(p.lines[ok]).toBe('অনুবাদ');
  if (withV) expect(p.lines[withV]).toBeUndefined();
  expect(L.readPack('x.json', JSON.stringify({ code: 'bn', lines: { [ok]: '<b>hi</b>' } }))).toBeNull();
  expect(L.readPack('x.json', JSON.stringify({ code: 'bn', lines: { [ok]: 'x'.repeat(ok.length * 4 + 41) } }))).toBeNull();
  expect(L.readPack('x.json', 'not json')).toBeNull();
  expect(L.readPack('English (translate me).json', L.template())).toBeNull();
});

it('the script is told from the letters, not from one stray word', () => {
  expect(L.scriptOf('আমার বিদ্যুৎ বিল কত?')).toMatchObject({ code: 'bn' });
  expect(L.scriptOf('كم فاتورة الكهرباء؟')).toMatchObject({ code: 'ar' });
  expect(L.scriptOf('what is my hydro bill')).toBeNull();
  expect(L.scriptOf('my bill from ঢাকা office last month for the hydro')).toBeNull();
});

it('a language without a translation: Ask says so in English and gives the folder', async () => {
  const src = { docs: async () => [], attached: [], model: false, languages: async () => ({ dir: 'C:/Users/me/Documents/PDFBrick/Ask languages', files: [] }) } as never;
  const r = await respond('আমার বিদ্যুৎ বিল কত?', src) as { lead?: string; langDir?: string };
  expect(r.lead).toMatch(/don't speak it yet/);
  expect(r.langDir).toMatch(/Ask languages/);
  const s = await respond('speak Bangla', src) as { kind: string; text: string; langDir?: string };
  expect(s).toMatchObject({ kind: 'say' });
  expect(s.langDir).toBeTruthy();
});

it.fails('PDFBrick, not connected yet: with a translation in the folder, writing in it switches Ask, and "speak English" switches back', async () => {
  const ok = someLine();
  const files: [string, string][] = [['bn.json', JSON.stringify({ language: 'বাংলা', code: 'bn', lines: { [ok]: 'অনুবাদ' } })]];
  const src = { docs: async () => [], attached: [], model: false, languages: async () => ({ dir: 'D', files }) } as never;
  await respond('আমার বিদ্যুৎ বিল কত?', src);
  expect(L.language()).toBe('bn');
  expect(L.tr(ok)).toBe('অনুবাদ');
  expect(L.tr('a line nobody translated')).toBe('a line nobody translated');
  expect(await respond('speak English', src)).toMatchObject({ kind: 'say', text: 'OK, English from now on.' });
  expect(L.language()).toBe('');
  expect(await respond('speak Bangla', src)).toMatchObject({ kind: 'say', text: 'OK, বাংলা from now on.' });
});
