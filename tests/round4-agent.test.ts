// @vitest-environment happy-dom
/* What an AI app is given by the command line and the MCP server, and what it is not: one rule for the words a person hides,
   and answers that say all there is to say. */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), inputs: [] as string[], out: [] as Uint8Array[], hidden: [] as string[], mode: 'off', done: null as null | { code: number; out: string; err: string } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: never) => {
  if (c === 'cli_input') return io.files.get(io.inputs[(a as { index: number }).index])!.slice().buffer;
  if (c === 'cli_output') { io.out.push(a); return '/out/x'; }
  if (c === 'cli_done') io.done = a;
  if (c === 'ai_switch_get') return io.mode;
  if (c === 'ai_hidden_get') return io.hidden;
  if (c === 'ai_hidden_show') return (a as { text: string }).text;
  return null;
} }));
/* (the kit's worker is not here: its work is done in the test itself) */
vi.mock('../src/core/kit', async () => ({ kit: (await import('../kit/src/client')).makeKit() }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), textRenderer(nodeRenderer())) }; });
const shown = vi.hoisted(() => ({ hide: null as null | string[] }));
vi.mock('../src/office/page-pictures', () => ({ pagePictures: async (_f: unknown, _p: string, _m: number, _r: number, hide: string[]) => { shown.hide = hide; return { pages: 1, pictures: [], notes: hide.length ? ['covered'] : [] }; } }));
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { placesIn } from '../src/app/cli-hidden';
import { runCli } from '../src/app/cli';
import { findWords } from '../src/app/cli-read';
import { coverWords } from '../src/office/hide-on-pages';
import { changeOffice, readOffice, type Block } from '../src/office/changes';
import { makeOffice } from '../src/office/make-file';
import { nodeRenderer } from './helpers/node-pdfium';
import type { Renderer } from '../src/engine/pdfium';

type Any = { [k: string]: (...a: unknown[]) => { toPromise(): Promise<never> } };
/** The reader of pages, with what the window's has for a file that is open. */
function textRenderer(r: unknown): Renderer {
  const open = new Map<string, Uint8Array>(), on = <T>(k: string, f: (e: Any, d: { pages: unknown[] }) => Promise<T>) => (r as Renderer).withDoc(open.get(k)!, f as never) as Promise<T>;
  return Object.assign(r as object, { sync: async (k: string, _n: number, b: Uint8Array) => { open.set(k, b); }, close: async (k: string) => { open.delete(k); }, pageText: (k: string, i: number) => on<string>(k, (e, d) => e.extractText(d, [i]).toPromise()), search: (k: string, s: string) => on(k, async (e, d) => ((await e.searchAllPages(d, s, { flags: [] }).toPromise()) as { results: never[] }).results) }) as unknown as Renderer;
}
const pdf = async (...pages: [string, number, number][][]) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const l of pages) { const p = d.addPage([612, 792]); for (const [s, x, y] of l) p.drawText(s, { x, y, size: 12, font: f }); } return d.save(); };
const doc = async (blocks: unknown[], name = 'a.docx') => ({ name, bytes: (await makeOffice(name, { title: '', blocks })).bytes });
const book = async (rows: unknown[][]) => ({ name: 'a.xlsx', bytes: (await makeOffice('a.xlsx', { title: '', sheets: [{ name: 'S', rows }] })).bytes });
async function go(mode: string, tool: string, input: string | null, flags: string[] = [], forAi = true, outName?: string) {
  io.inputs = input ? [input] : []; io.out = []; io.done = null; const job = { mode, tool, flags, inputs: io.inputs, withs: [], forAi, outName }; (globalThis as Record<string, unknown>).__PDFBRICK_CLI__ = job; await runCli(job as never);
  return { code: io.done!.code, out: io.done!.out.trim(), all: io.done!.out + io.done!.err };
}

const same = JSON.parse(/SAME_CASES: &str = r#"([\s\S]*?)"#/.exec(readFileSync('src-tauri/src/hidden.rs', 'utf8'))![1]) as string[][];

describe('words hidden from AI', () => {
  it('stand in the same places for the page side as for the answers (hidden.rs)', () => {
    const [words, ...cases] = same, find = placesIn(words); expect(cases.length).toBeGreaterThan(20);
    for (const [s, want] of cases) { let out = '', from = 0; for (const p of find(s)) { out += `${s.slice(from, p.at)}[${p.n + 1}]`; from = p.end; } expect(out + s.slice(from), s).toBe(want); }
  });
  it('are looked for quickly in a long text', () => {
    const find = placesIn(Array.from({ length: 100 }, (_, i) => `Tarn${i} Hollow Ltd`)), t = performance.now(); expect(find('The tarnished hollow was told to stay, tarn tarn_hollow. '.repeat(3600))).toEqual([]); expect(performance.now() - t).toBeLessThan(5000);
  });
  it('are covered on a page as they are written there: amounts, other signs, cut off', async () => {
    const b = await pdf([['1450 a month', 50, 700], ['by Tarn_Hollow_Ltd', 50, 600], ['Tarn Ho\u2026', 50, 500], ['nothing here', 50, 400]]), r = await coverWords(b, ['$1,450.00', 'Tarn Hollow Ltd'], true, textRenderer(nodeRenderer())), l = r.boxes.get(0) ?? [];
    /* (either the page is not shown, or each stands under a box) */
    for (const y of [700, 600]) expect(l.some(q => q.y < 792 - y && q.y + q.h > 792 - y - 8), String(y)).toBe(true);
    expect(r.never.has(0) || l.some(q => q.y < 292 && q.y + q.h > 284)).toBe(true); expect(l.some(q => q.y < 392 && q.y + q.h > 384)).toBe(false);
  });
  it('pictures made from the command line are covered while an AI app is chosen, and say so', async () => {
    io.files.set('a.pdf', await pdf([['x', 50, 700]])); io.hidden = ['Nora Quill'];
    io.mode = 'mcp'; expect((await go('office', 'pictures', 'a.pdf', [], false)).all).toContain('covered'); expect(shown.hide).toEqual(['Nora Quill']);
    io.mode = 'off'; await go('office', 'pictures', 'a.pdf', [], false); expect(shown.hide).toEqual([]);
  });
  it('a name over two lines of a text file is quoted whole', async () => {
    const f = { name: 'n.txt', bytes: new TextEncoder().encode('We met Tarn\nHollow Ltd about rent.\nBye') } as never, r = await findWords(f, 'about', 200, 1e5, ['Tarn Hollow Ltd']);
    expect(r.hits.map(h => h.text)).toEqual(['Tarn Hollow Ltd about rent.']); expect((await findWords(f, 'Hollow', 200, 1e5, ['Tarn Hollow Ltd'])).hits).toEqual([]);
  });
  it('a part of one is not redacted: the rest of it would stand in the open', async () => {
    io.files.set('r.pdf', await pdf([['Rent for Tarn Hollow Ltd', 50, 700]])); io.hidden = ['Tarn Hollow Ltd'];
    const r = await go('run', 'redact', 'r.pdf', ['--json', '--words=Hollow']); expect(io.out).toHaveLength(0); expect(JSON.parse(r.out)).toMatchObject({ ok: false, wrote: [] }); expect(r.out).toContain('only a part of words hidden');
    expect(JSON.parse((await go('run', 'redact', 'r.pdf', ['--json', '--words=Tarn Hollow Ltd'])).out).ok).toBe(true); expect(io.out).toHaveLength(1);
  });
  it('a formula does not take one apart', async () => {
    const f = await book([['Name', 'First', 'Last'], ['Tarn Hollow Ltd', 'Nora', 'Quill'], ['free', 'x', 'y']]), go1 = (value: string, cell = 'E2') => changeOffice(f, [{ do: 'set', cell, value }], { hidden: ['Tarn Hollow Ltd', 'Nora Quill'], trial: true });
    for (const v of ['=MID(A2,6,99)', '=SUBSTITUTE(A2," ","_")', '=LEFT(S!A1:A3,6)', '=IF(1,RIGHT(A:A,3))', '=LEFT(INDIRECT("A2"),6)', '=LEFT(C2,3)']) await expect(go1(v), v).rejects.toThrow(/holds words the person hides from AI.*Nothing was changed/);
    for (const v of ['=A2', '=LEFT(A3,2)', '=LEFT("Tarn Hollow Ltd",2)', '=COUNTIF(A2:A3,"free")']) await expect(go1(v), v).resolves.toBeTruthy();
    /* (nor through a cell of its own, whichever is written first) */
    await expect(changeOffice(f, [{ do: 'set', cell: 'F2', value: '=MID(E2,2,9)' }, { do: 'set', cell: 'E2', value: '=A2' }], { hidden: ['Tarn Hollow Ltd'], trial: true })).rejects.toThrow(/hides from AI/);
  });
});

describe('changing an Office file says all of it', () => {
  it('items put in after a list go on in that list', async () => {
    const f = await doc([{ kind: 'paragraph', text: 'Terms' }, { kind: 'numbers', items: ['Rent', 'Repairs'] }, { kind: 'paragraph', text: 'End' }]), at = (await readOffice(f)).content as Block[], n = at.find(b => b.kind === 'numbers')!.block;
    for (const track of [false, true]) {
      const r = await changeOffice(f, [{ do: 'insert', after: n, kind: 'numbers', items: ['Insurance'] }, { do: 'insert', after: n, item: 1, kind: 'numbers', items: ['Water'] }], { track }), now = (await readOffice({ name: f.name, bytes: r.bytes! })).content as Block[];
      expect(now.filter(b => b.kind === 'numbers').map(b => b.items)).toEqual([['Rent', 'Water', 'Repairs', 'Insurance']]); expect(r.done[0].where).toContain(`in the list of block ${n}`);
      const x = strFromU8(unzipSync(r.bytes!)['word/document.xml']), ids = new Set([...x.matchAll(/<w:numId w:val="(\d+)"/g)].map(m => m[1])); expect(ids.size).toBe(1);
    }
    const apart = await changeOffice(f, [{ do: 'insert', after: 1, kind: 'numbers', items: ['One'] }], { trial: true }); expect(apart.done[0].where).toContain('a new list, numbered from 1');
  });
  it('words replaced in the text are told of where they still stand', async () => {
    const f = { name: 'a.docx', bytes: new Uint8Array(readFileSync('tests/fixtures/changes/a.docx')) }, foot = strFromU8(unzipSync(f.bytes)['word/footer1.xml']).match(/<w:t[^>]*>([^<]*[A-Za-z]{4,}[^<]*)</)![1], w = /[A-Za-z]{4,}/.exec(foot)![0];
    await expect(changeOffice(f, [{ do: 'replace_text', find: w, with: 'QQ' }], { trial: true }).then(r => r.warnings.join(), (e: Error) => e.message)).resolves.toMatch(/the footers \(\d+\)/);
    const p = { name: 'a.pptx', bytes: (await makeOffice('a.pptx', { title: '', slides: [{ layout: 'points', title: 'Velmora', lines: ['x'], notes: 'Velmora and Velmora' }] })).bytes };
    expect((await changeOffice(p, [{ do: 'replace_text', find: 'Velmora', with: 'QQ' }], { trial: true })).warnings.join()).toContain('the speaker notes (2)');
  });
  it('cells written over are said', async () => {
    const f = await book([['Item', 'Cost'], ['Rent', 900]]), before = async (cell: string) => (await changeOffice(f, [{ do: 'set_range', cell, rows: [['a', 1], ['b', 2]] }], { trial: true })).done[0].before;
    expect(await before('A2')).toMatch(/^2 cells with something in them: A2 Rent, B2 900/); expect(await before('D2')).toBe('empty cells');
  });
  it('a table longer than one answer comes in parts', async () => {
    const f = await doc([{ kind: 'paragraph', text: 'Before' }, { kind: 'table', rows: Array.from({ length: 40 }, (_, i) => [`row ${i + 1}`, 'x'.repeat(40)]) }, { kind: 'paragraph', text: 'After' }]), got: string[] = []; let from = 1, row: number | undefined, texts = '';
    for (let k = 0; k < 40; k++) {
      const r = await readOffice(f, { from, row, most: 1400 }) as { content: Block[]; next?: number; next_row?: number }; expect(JSON.stringify(r).length).toBeLessThan(2500);
      for (const b of r.content) { got.push(...(b.rows ?? []).map(x => x[0])); texts += b.text ?? ''; } if (!r.next) break; from = r.next; row = r.next_row;
    }
    expect(got).toEqual(Array.from({ length: 40 }, (_, i) => `row ${i + 1}`)); expect(texts).toContain('BeforeAfter');
  });
  it('a name the description does not have is refused, one it has another word for is not', async () => {
    const make = (block: object) => go('office', 'new', null, ['--json', `--content=${JSON.stringify({ title: 'T', blocks: [block] })}`], true, 'n.docx'); io.hidden = [];
    const r = JSON.parse((await make({ kind: 'paragraph', text: 'a', bold: true })).out); expect(r).toMatchObject({ ok: false, wrote: [] }); expect(r.warnings.join()).toMatch(/block 1: does not take bold; it takes kind, text/);
    expect(JSON.parse((await make({ kind: 'paragraph', text: 'a', color: 'red' })).out).ok).toBe(false); expect(JSON.parse((await make({ kind: 'paragraph', content: 'word' })).out).ok).toBe(true);
  });
  it('a file of the wrong kind, a locked one and a full field say what to do', async () => {
    io.files.set('a.docx', (await doc([{ kind: 'paragraph', text: 'a' }])).bytes); io.files.set('a.pdf', await pdf([['x', 50, 700]]));
    expect((await go('read', '', 'a.docx')).all).toContain('read_office'); const w = (await go('office', 'read', 'a.pdf')).all; expect(w).toContain('read_text'); expect(w.match(/a\.pdf/g)).toHaveLength(1);
    const d = await PDFDocument.create(), p = d.addPage([300, 300]), t = d.getForm().createTextField('Code'); t.setMaxLength(3); t.addToPage(p); const c = d.getForm().createDropdown('Country'); c.addOptions(['North', 'South']); c.addToPage(p, { y: 100 }); io.files.set('f.pdf', await d.save());
    const r = (await go('run', 'form-data', 'f.pdf', ['--json', '--what=load', '--answers={"Code":"12345","Country":"West"}'])).all; expect(r).toContain('Code takes at most 3 letters'); expect(r).toContain('Country takes North | South');
  });
});
