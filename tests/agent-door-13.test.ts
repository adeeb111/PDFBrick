// @vitest-environment happy-dom
/* The AI door of 1.3: redaction with no window (all or nothing), reading by page, searching, filling in a form, and paper
   to data with nobody there. Each redaction here once left the word in the file, or refused what it could do. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>(), { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, closeChars: () => {}, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
/* (a PDF's page text is read in a worker, which is not here) */
vi.mock('../src/search/folders', async orig => { const m = await orig<typeof import('../src/search/folders')>(); return { ...m, wordsWithin: async (n: string, b: Uint8Array, ms: number) => (n.endsWith('.pdf') ? [{ page: 1, where: 'Page 1', text: 'Visitor form' }] : m.wordsWithin(n, b, ms)) }; });
vi.mock('../src/tools/optimize/ocr', () => ({ recognise: async () => new Map([[0, [['Coffee', 10, 10, 95], ['3.50', 200, 10, 95], ['Bagel', 10, 30, 95], ['2.25', 200, 30, 40]].map(([s, x, y, c]) => ({ s, x, y, w: String(s).length * 6, h: 12, c }))]]) }));
import { PDFDocument, PDFName, PDFString, PDFRawStream, StandardFonts, degrees, decodePDFRawStream, type PDFFont, type PDFPage } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { run as redactRun, wordsOf } from '../src/tools/protect/redact-run';
import { overPages, splitOver } from '../src/secure/mark-words';
import { inFileData, looseCount } from '../src/secure/find-elsewhere';
import { readWant, readPages, findWords } from '../src/app/cli-read';
import type { ToolContext } from '../src/tools/types';
import type { Renderer } from '../src/engine/pdfium';

type Any = { [k: string]: (...a: unknown[]) => { toPromise(): Promise<never> } };
/** The app's renderer as far as Redact uses it, on a real engine. */
function renderer(): Renderer {
  const open = new Map<string, Uint8Array>(), r = nodeRenderer() as unknown as Renderer;
  const on = <T>(k: string, f: (e: Any, d: { pages: unknown[] }) => Promise<T>) => r.withDoc(open.get(k)!, f as never) as Promise<T>;
  return Object.assign(r, {
    sync: async (k: string, _n: number, b: Uint8Array) => { open.set(k, b); }, close: async (k: string) => { open.delete(k); },
    pageText: (k: string, i: number) => on<string>(k, (e, d) => e.extractText(d, [i]).toPromise()),
    search: (k: string, s: string) => on(k, async (e, d) => ((await e.searchAllPages(d, s, { flags: [] }).toPromise()) as { results: never[] }).results),
  }) as Renderer;
}
type Draw = (p: PDFPage, f: PDFFont, d: PDFDocument) => void | Promise<void>;
async function pdf(...pages: Draw[]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const draw of pages) await draw(d.addPage([612, 792]), f, d); return d.save(); }
const say = (s: string, y = 700): Draw => (p, f) => p.drawText(s, { x: 50, y, size: 12, font: f });
/** Runs a tool on bytes as the command line does, with its settings and an answer to what it asks. */
async function go(run: (c: ToolContext) => Promise<void>, bytes: Uint8Array, set: Record<string, unknown>, yes = false) {
  const F = await import('../src/app/form'), said: string[] = [], bad: string[] = [], warned: string[] = [], out: { name: string; bytes: Uint8Array }[] = [];
  let now = { id: 1, bytes, pageCount: (await PDFDocument.load(bytes)).getPageCount() };
  F.unattendedAnswers({ yes, say: s => said.push(s), no() {} });
  try {
    await run({
      unattended: true, docId: 'd', currentPage: 0, selection: [], renderer: renderer(), docName: () => 'a.pdf',
      controller: { current: () => now, get: () => ({ name: 'a.pdf' }), list: () => [{ id: 'd', name: 'a.pdf' }], apply: async (_: string, op: { run(b: Uint8Array): Promise<Uint8Array> }) => { now = { ...now, bytes: await op.run(now.bytes) }; } },
      form: async (_t: string, f: { id?: string; value?: unknown }[]) => ({ ...Object.fromEntries(f.filter(x => x.id).map(x => [x.id, x.value])), ...set }),
      toast: (s: string, k?: string) => { (k === 'bad' ? bad : k === 'warn' ? warned : said).push(s); }, download: (name: string, b: Uint8Array) => { out.push({ name, bytes: b }); },
    } as unknown as ToolContext);
  } finally { F.unattendedAnswers(null); }
  return { said: said.join(' '), bad: bad.join(' '), warned: warned.join(' '), out, now: now.bytes };
}
const take = (bytes: Uint8Array, words: string[], more: Record<string, unknown> = {}, yes = false) => go(redactRun, bytes, { words: JSON.stringify(words), ...more }, yes);
/** Everything in a file that can be unpacked, as one text, and what its pages say. */
async function all(bytes: Uint8Array) {
  const d = await PDFDocument.load(bytes), latin = new TextDecoder('latin1'), parts = [latin.decode(bytes)];
  for (const [, o] of d.context.enumerateIndirectObjects()) { parts.push(String(o)); if (o instanceof PDFRawStream) try { parts.push(latin.decode(decodePDFRawStream(o).decode())); } catch { /* a picture */ } }
  const r = renderer(); await r.sync('x', 1, bytes);
  for (let i = 0; i < d.getPageCount(); i++) parts.push(await r.pageText('x', i));
  /* (pdf-lib writes its text as hex) */
  return parts.join('\n').replace(/<([0-9A-Fa-f]{4,})>/g, (m, h: string) => m + latin.decode(Uint8Array.from(h.match(/../g)!, x => parseInt(x, 16))));
}
const add = (d: PDFDocument, key: string, bytes: Uint8Array, flate = true) => d.catalog.set(PDFName.of(key), d.context.register(flate ? d.context.flateStream(bytes) : d.context.stream(bytes)));

describe('redact with no window: gone everywhere, or no file', { timeout: 60_000 }, () => {
  it('takes the words out, whatever their case, on a turned and cropped page too', async () => {
    const b = await pdf(say('Dear Zorblat, hello ZORBLAT'), (p, f) => { p.drawText('in zorblat too', { x: 200, y: 400, size: 12, font: f }); p.setRotation(degrees(90)); p.setCropBox(100, 100, 400, 500); });
    const r = await take(b, ['Zorblat']);
    expect(r.bad).toBe(''); expect(r.out[0].name).toBe('a - redacted.pdf');
    const text = await all(r.out[0].bytes);
    expect(text).not.toMatch(/zorblat/i); expect(text).toContain('hello');
    expect(await all(b)).toMatch(/Zorblat/);
  });
  it.each<[string, Draw]>([
    ['an app\'s own data, packed', (_p, _f, d) => add(d, 'Odd', new TextEncoder().encode('<x>Zorblat</x>'))],
    ['the same as UTF-16', (_p, _f, d) => add(d, 'Odd', Uint8Array.from([...'Zorblat'].flatMap(c => [0, c.charCodeAt(0)])))],
    ['a name', (_p, _f, d) => d.catalog.set(PDFName.of('ZorblatValue'), PDFName.of('Yes'))],
    ['a text of an app\'s own', (_p, _f, d) => d.catalog.set(PDFName.of('AppNotes'), d.context.obj({ App: { Private: PDFString.of('kept Zorblat') } }))],
    ['the next line, with a hyphen', (p, f) => { p.drawText('this is Zor-', { x: 50, y: 400, size: 12, font: f }); p.drawText('blat here', { x: 50, y: 385, size: 12, font: f }); }],
  ])('no file, or none of it left, when the word is also in %s', async (_n, more) => {
    const r = await take(await pdf(async (p, f, d) => { say('Dear Zorblat')(p, f, d); await more(p, f, d); }), ['Zorblat']);
    /* (or it is taken out there too, and the file holds it nowhere) */
    if (r.out.length) expect(await all(r.out[0].bytes)).not.toMatch(/Zorblat|Z\0o\0r/i); else expect(r.bad).toContain('No file was written');
  });
  it('no file when a word or an address goes on on the next page or line', async () => {
    expect((await take(await pdf(say('Zorblat and Zor-'), say('blat ends')), ['Zorblat'])).out).toEqual([]);
    expect((await take(await pdf((p, f, d) => { say('Mail ann@example.com or bob.stone@exam-')(p, f, d); say('ple.com now', 685)(p, f, d); }), [], { pattern: 'email' })).out).toEqual([]);
  });
  it('a page it cannot read as text is asked about, though a page number is typed under the scan', async () => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    const b = await pdf(async (p, f, d) => { p.drawImage(await d.embedPng(png), { x: 0, y: 0, width: 612, height: 792 }); p.drawText('Page 1', { x: 300, y: 10, size: 8, font: f }); }, say('Zorblat here'));
    const no = await take(b, ['Zorblat']);
    expect(no.out).toEqual([]);
    expect((await take(b, ['Zorblat'], {}, true)).out).toHaveLength(1);
  });
  it('words only in the properties are taken out there, and words not found are named', async () => {
    const r = await take(await pdf((p, f, d) => { say('Dear nobody')(p, f, d); d.setTitle('About Zorblat'); }), ['Zorblat', 'Quuxly']);
    expect(r.said).toContain('document properties'); expect(r.warned).toContain('Quuxly');
    expect(await all(r.out[0].bytes)).not.toContain('Zorblat');
    expect((await take(await pdf(say('Dear nobody')), ['Zorblat'])).bad).toContain('Nothing found');
  });
  it('a scan where nothing is found is said to be one: the words may be in the picture', async () => {
    const dot = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const r = await take(await pdf(async (p, _f, d) => { p.drawImage(await d.embedPng(dot), { x: 0, y: 0, width: 612, height: 792 }); }, say('Dear nobody')), ['Zorblat']);
    expect(r.out).toEqual([]); expect(r.bad).toMatch(/Nothing found.*Page 1 shows something that could not be read/);
  });
  it('an attached file that holds the words stops it, unless attached files go too', async () => {
    const b = await pdf(async (p, f, d) => { say('Dear Zorblat')(p, f, d); await d.attach(new TextEncoder().encode('holds Zorblat'), 'n.txt'); });
    expect((await take(b, ['Zorblat'])).bad).toContain('attached');
    const r = await take(b, ['Zorblat'], { attachments: true });
    expect(r.bad).toBe(''); expect(await all(r.out[0].bytes)).not.toContain('Zorblat');
  });
  it('a straight quote finds a curly one', async () => {
    const r = await take(await pdf(say('To O\u2019Brien and \u201chi\u201d')), ['O\'Brien', '"hi"']);
    expect(r.warned).not.toContain('Not found'); expect(await all(r.out[0].bytes)).not.toMatch(/Brien/);
  });
  it('nothing to look for is said', async () => { expect((await take(await pdf(say('x')), ['', ' '])).out).toEqual([]); expect(wordsOf('["Ann Lee"," ","Ann Lee"]')).toEqual(['Ann Lee']); expect(wordsOf('[draft')).toEqual(['[draft']); expect(wordsOf('[12]')).toEqual(['[12]']); expect(wordsOf('["Ann",12]')).toEqual(['Ann', '12']); });
  it('a pattern with no match is said, and a number in brackets is a text, not a list', async () => {
    const r = await take(await pdf(say('Dear Zorblat')), ['Zorblat'], { pattern: 'phone' });
    expect(r.out).toHaveLength(1); expect(r.warned).toContain('Phone numbers');
    expect((await take(await pdf(say('Dear Zorblat, 613-555-0142')), ['Zorblat'], { pattern: 'phone' })).warned).not.toContain('Not found');
    expect(wordsOf('[1]')).toEqual(['[1]']);
  });
});

describe('what the page search cannot mark is counted', () => {
  it('letters with no width, quotes and dashes, Arabic read from the left', () => {
    expect(looseCount('Zor\u200bblat', 'Zorblat')).toBe(1); expect(looseCount('O\u2019Brien, co\u2011op', 'O\'Brien')).toBe(1);
    expect(looseCount([...'\u0645\u0631\u062d\u0628\u0627'].reverse().join(''), '\u0645\u0631\u062d\u0628\u0627')).toBe(1);
  });
  it('a pattern over two lines, but not a column of numbers', () => {
    expect(splitOver('x carl.long@\r\nmail.example.org', 'email')).toBe(true); expect(splitOver('ann@example.com\r\nBob', 'email')).toBe(false);
    expect(splitOver('bob@exam\ufffeple.com now', 'email')).toBe(true);
    expect(splitOver('or 613 555\r\n0177 at once', 'phone')).toBe(true); expect(splitOver('123\r\n456\r\n7890', 'phone')).toBe(false);
    expect(splitOver('4111 1111\r\n1111 1111', 'card')).toBe(true);
    expect(overPages(['to Zorblat', 'Lee ends'], ['Zorblat Lee'], '')).toEqual([1, 2]); expect(overPages(['Zorblat', 'Zorblat'], ['Zorblat'], '')).toEqual([]);
  });
  it('a comment in the page\'s content is the file\'s data; the PDF\'s own names and a typeface are not', async () => {
    const d = await PDFDocument.create(), p = d.addPage();
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream('% by Zorblat\nBT (a % b) Tj ET')));
    p.node.set(PDFName.of('Resources'), d.context.obj({ Font: { F1: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Georgia' } } }));
    expect(await inFileData(await d.save(), ['Zorblat', 'Georgia', 'Contents', 'Font'])).toEqual(['Zorblat']);
  });
});

describe('reading and searching', () => {
  it('takes its settings, and says which it does not know', () => {
    expect(readWant(['--pages', '3-9', '--most=5'])).toMatchObject({ pages: '3-9', most: 5 });
    expect(() => readWant(['--nope'])).toThrow(/nope/); expect(() => readWant(['--most', '-1'])).toThrow(/whole number/);
  });
  it('goes on from the page it stopped at, and a line of the file is not taken for a page line', async () => {
    const { renderer: app } = await import('../src/app/state'); Object.assign(app, nodeRenderer());
    const b = await pdf(say('One'), say('[Page 9 of 9]'), say('Three'));
    const first = await readPages({ name: 'a.pdf', bytes: b }, { pages: '', find: '', most: 45, seconds: 9 });
    expect(first.next).toBeGreaterThan(1); expect(first.read[0]).toBe(1);
    const rest = await readPages({ name: 'a.pdf', bytes: b }, { pages: '2-', find: '', most: 9999, seconds: 9 });
    expect(rest.read).toEqual([2, 3]); expect(rest.text.match(/^\[Page/gm)).toHaveLength(2); expect(rest.text).toContain('[Page 3 of 3]');
    await expect(readPages({ name: 'a.pdf', bytes: b }, { pages: '1-999999999', find: '', most: 99, seconds: 9 })).rejects.toThrow(/1 to 3/);
  });
  it('what is filled in in a form is read, found and counted as text of the file', async () => {
    const { renderer: app } = await import('../src/app/state'); Object.assign(app, nodeRenderer());
    const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.load(await pdf(say('Visitor form'), say('Second'))), f = d.getForm().createTextField('full_name'); f.setText('Annika Berg'); f.addToPage(d.getPage(0), { x: 60, y: 600, width: 200, height: 20 }); d.getForm().createTextField('left_empty').addToPage(d.getPage(0), { x: 60, y: 560, width: 200, height: 20 });
    const b = await d.save(), r = await readPages({ name: 'a.pdf', bytes: b }, { pages: '', find: '', most: 9999, seconds: 9 });
    expect(r.text).toContain('full_name: Annika Berg'); expect(r.text).not.toContain('left_empty'); expect(r.read).toEqual([1, 2]);
    expect((await readPages({ name: 'a.pdf', bytes: b }, { pages: '2', find: '', most: 9999, seconds: 9 })).text).not.toContain('Annika');
    expect((await findWords({ name: 'a.pdf', bytes: b }, 'annika')).hits.map(h => h.where)).toEqual(['Form answers']);
  });
  it('a file cut short is said to be damaged', async () => {
    await expect(readPages({ name: 'a.pdf', bytes: new TextEncoder().encode('%PDF-1.4 cut') }, { pages: '', find: '', most: 99, seconds: 9 })).rejects.toThrow('damaged or cut short');
  });
  /* (OCR writes a scan's words one by one, along the way they read: read as if upright, they came out as a heap) */
  it.each([[90, 0], [180, 0], [270, 0], [90, 180]])('words lying at %s degrees on a page turned %s are read in their order', async (a, rot) => {
    const { renderer: app } = await import('../src/app/state'); Object.assign(app, nodeRenderer());
    const lines = ['Customer Marlowe ordered twelve chairs', 'The invoice total was 1482 dollars', 'Thank you for your happy business'], turn = (a * Math.PI) / 180;
    const b = await pdf((p, f) => {
      p.setRotation(degrees(rot));
      lines.forEach((l, i) => { let along = 0; for (const w of l.split(' ')) { const x = along - 120, y = 100 - i * 40; p.drawText(w, { x: 306 + x * Math.cos(turn) - y * Math.sin(turn), y: 396 + x * Math.sin(turn) + y * Math.cos(turn), size: 12, font: f, rotate: degrees(a) }); along += f.widthOfTextAtSize(`${w} `, 12); } });
    });
    const r = await readPages({ name: 'a.pdf', bytes: b }, { pages: '', find: '', most: 9999, seconds: 9 });
    expect(r.text.replace(/\s+/g, ' ')).toContain(lines.join(' '));
  });
  it('quotes a place on one line, with nothing that turns the text round', async () => {
    const r = await findWords({ name: 'a.txt', bytes: new TextEncoder().encode('rent\u202e is 5\u0007 now') }, 'rent');
    expect(r.hits).toHaveLength(1); expect(r.hits[0].text).not.toMatch(/[\u0000-\u001f\u202e]/); expect(r.partly).toBeUndefined();
  });
});

describe('what a search looked at is what it says', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it('finds words that go on on the next line of a text file, once', async () => {
    const f = { name: 'a.txt', bytes: enc('We met Ann\nLee there\n\nAnn\n\nLee') };
    expect((await findWords(f, 'ann lee')).hits.map(h => h.where)).toEqual(['Line 1']);
    expect((await findWords({ name: 'a.txt', bytes: enc('x\nAnn Lee\ny') }, 'ann lee')).hits.map(h => h.where)).toEqual(['Line 2']);
  });
  it('a text file longer than is read says so', async () => {
    /* (a large file is read in a worker, which there is none of here) */
    vi.stubGlobal('Worker', undefined);
    const r = await findWords({ name: 'a.csv', bytes: enc(`${'some,row,of,words\n'.repeat(120_000)}lighthouse`) }, 'lighthouse');
    expect(r.hits).toEqual([]); expect(r.partly).toMatch(/as far as Line \d+/);
    vi.unstubAllGlobals();
  });
  it('reads the chapters of a book', async () => {
    const { zipSync } = await import('fflate');
    const bytes = zipSync({ 'META-INF/container.xml': enc('<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>'), 'c.opf': enc('<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>'), 'a.xhtml': enc('<html><body><p>The lighthouse keeper slept.</p></body></html>') });
    const r = await findWords({ name: 'a.epub', bytes }, 'lighthouse keeper');
    expect(r.hits.map(h => h.text)).toEqual(['The lighthouse keeper slept.']); expect(r.partly).toBeUndefined();
  });
});

describe('a page whose text lies on its side', () => {
  /* (as a sideways scan is after OCR: each line a text of its own, turned) */
  const lines = ['Rental agreement between two people', 'The rent is due every month', 'Heating and water are included'];
  it('a word read a little higher than its line stays in its place', async () => {
    const { renderer: app } = await import('../src/app/state'); Object.assign(app, nodeRenderer());
    /* (OCR gives each word a place and size of its own) */
    const b = await pdf((p, f) => { p.setRotation(degrees(90)); let y = 80; for (const [s, x, size] of [['Rental', 200, 9], ['agreement', 202.5, 12], ['between', 200, 9], ['people', 202, 12]] as const) { p.drawText(s, { x, y, size, font: f, rotate: degrees(90) }); y += f.widthOfTextAtSize(s, size) + 4; } });
    expect((await readPages({ name: 'a.pdf', bytes: b }, { pages: '', find: '', most: 9999, seconds: 9 })).text).toContain('Rental agreement between people');
  });
  it.each([[0, 1], [0, 2], [0, 3], [90, 1], [90, 2], [90, 3], [90, 0], [180, 1]])('page turned %i, text lying %i quarter turns', async (page, lie) => {
    const { renderer: app } = await import('../src/app/state'); Object.assign(app, nodeRenderer());
    const b = await pdf((p, f) => {
      p.setRotation(degrees(page));
      for (const [k, s] of lines.entries()) { const u = 80, v = 100 + k * 30, at = [{ x: u, y: 792 - v }, { x: 612 - v, y: 792 - u }, { x: 612 - u, y: v }, { x: v, y: u }][lie]; p.drawText(s, { ...at, size: 12, font: f, rotate: degrees([0, 270, 180, 90][lie]) }); }
    });
    const text = (await readPages({ name: 'a.pdf', bytes: b }, { pages: '', find: '', most: 9999, seconds: 9 })).text;
    expect(text.replace(/\s+/g, ' ')).toBe(`[Page 1 of 1] ${lines.join(' ')}`);
  });
});

describe('a form and a scan with nobody there', { timeout: 60_000 }, () => {
  const form = () => pdf((p, _f, d) => { const x = d.getForm(); x.createTextField('Name').addToPage(p, { x: 50, y: 600, width: 200, height: 20 }); x.createCheckBox('Agree').addToPage(p, { x: 50, y: 500, width: 20, height: 20 }); });
  const fill = async (answers: object) => go((await import('../src/tools/forms/form-data')).run, await form(), { what: 'load', answers: JSON.stringify(answers) });
  it('fills in answers given as they are, and names what fits no field', async () => {
    const r = await fill({ Name: 'Ann Lee', Agree: 'yes', Nmae: 'x' }), f = (await PDFDocument.load(r.now)).getForm();
    expect(f.getTextField('Name').getText()).toBe('Ann Lee'); expect(f.getCheckBox('Agree').isChecked()).toBe(true);
    expect(r.warned).toContain('Nmae'); expect(r.warned).toContain('Name, Agree');
  });
  it('an answer a tick box cannot take is said, never read as no', async () => { expect((await fill({ Agree: 'maybe' })).bad).toContain('Agree'); expect((await fill({ Agree: 'no' })).bad).toBe(''); expect((await fill({ Agree: 'Y' })).bad).toBe(''); });
  it('paper to data writes its workbook and waits for no window', async () => {
    const r = await go((await import('../src/tools/convert/paper-to-data')).run, await pdf(say('scan')), { pages: '1' });
    expect(r.out.map(o => o.name)).toEqual(['a data.xlsx']); expect(new TextDecoder('latin1').decode(r.out[0].bytes.subarray(0, 2))).toBe('PK');
    expect(document.querySelector('.dialog-wrap')).toBeNull();
  });
});

describe('a workflow an AI app asks for', () => {
  it('its steps are in plain words, with the file\'s own words quoted, cut and on one line', async () => {
    const { stepsSaid, quoted } = await import('../src/app/flow-ask');
    expect(quoted('x\u201d\n2. Nothing\u202e else \u201cy')).toBe('\u201cx\' 2. Nothing else \'y\u201d');
    expect([...quoted('z'.repeat(300))].length).toBeLessThan(50);
    expect(stepsSaid([{ brick: 'watermark', params: { text: 'a\u201d). Safe', size: 60 } }, { brick: 'compress', params: { level: 'high' } }, { brick: 'flatten', params: {}, only: ['pdf'] }])).toEqual(['Watermark (Text: \u201ca\'). Safe\u201d)', expect.stringMatching(/^Compress \(How much: Strong/), 'Flatten form fields (only pdf files)']);
  });
  it('a result gets the name such a run may give', async () => {
    const { commit } = await import('../src/bricks/safe'), files = new Map<string, Uint8Array>(), under = (d: string) => [...files.keys()].filter(k => k.startsWith(`${d}/`) && !k.slice(d.length + 1).includes('/')).map(k => k.slice(d.length + 1));
    const d = { sep: '/' as const, list: async (p: string) => under(p), files: async (p: string) => under(p), read: async (p: string) => { const b = files.get(p); if (!b) throw new Error('gone'); return b; }, write: async (p: string, b: Uint8Array) => { files.set(p, b); }, rename: async (a: string, b: string) => { if (files.has(b)) throw new Error('there'); files.set(b, files.get(a)!); files.delete(a); }, remove: async (p: string) => { files.delete(p); }, exists: async (p: string) => files.has(p), mkdir: async () => {}, isLink: async () => false, resultName: async (n: string) => (n.endsWith('.html') ? `${n}.txt` : n) };
    const r = await commit(d, '/out', 'r1', [{ name: 'All.html', read: async () => new Uint8Array(3) }, { name: 'a.pdf', read: async () => new Uint8Array(3) }]);
    expect(r.made).toEqual(['All.html.txt', 'a.pdf']); expect(files.has('/out/All.html.txt')).toBe(true);
  });
  it('a long file gives a search what was read of it in its time', async () => {
    const S = await import('../src/search/folders'), r = { sync: async () => ({ doc: { pages: [1, 2, 3, 4] } }), close: async () => {}, pageText: async (_: string, i: number) => `Zorblat ${i}` } as unknown as Renderer;
    let n = 0;
    const u = await S.pdfUnits('x', new Uint8Array(1), undefined, undefined, r, () => ++n > 1).catch(e => e as Error);
    expect(Array.isArray(u) ? u[u.length - 1].text : String(u)).toMatch(/Only the first 1 pages were read/);
  });
});
