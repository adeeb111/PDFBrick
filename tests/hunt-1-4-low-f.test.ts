// @vitest-environment happy-dom
// The smaller findings of the 1.4 hunt about sheets, slides, forms, databases, bricks and copies brought together.
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ order: 'mdy' as 'dmy' | 'mdy', bases: [] as unknown[], saved: 0, save: 'ok', tauri: false, stamp: null as null | (() => Promise<string>), toasts: [] as string[] }));
vi.mock('../src/database/model', async o => { const m = await o<typeof import('../src/database/model')>(); return { ...m, localOrder: () => H.order }; });
vi.mock('../src/database/store', async o => ({ ...(await o<object>()), readBases: async () => H.bases, bases: async () => H.bases, readBase: async () => null, saveBase: async () => { H.saved++; return H.save; }, onSaved: () => {}, mirror: async () => {} }));
vi.mock('../src/app/native', async o => ({ ...(await o<object>()), isTauri: () => H.tauri, fileOwner: async () => undefined, claimFile: async () => false, releaseFile: async () => undefined, fileStamp: () => H.stamp!(), saveToPath: async () => 'NEW' }));
vi.mock('../src/app/dom', async o => ({ ...(await o<object>()), toast: (s: string) => { H.toasts.push(s); } }));

import * as M from '../src/database/model';
import { dupsPanel, queryPanel } from '../src/database/panels';
import { allowed } from '../src/office/sheet-valid';
import { formatText } from '../src/office/formula';
import { applyFilter } from '../src/office/sheet-data';
import { key, newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { readTable } from '../src/office/delimited';
import { analyse } from '../src/office/dashboard-data';
import { metafileSvg } from '../src/office/metafile';
import { calculate } from '../src/forms/expr';
import { matchWhole } from '../src/forms/pattern';
import { mergeCells } from '../src/together/merge-cells';
import type { Base } from '../src/database/model';

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
afterEach(() => { document.body.innerHTML = ''; H.order = 'mdy'; H.tauri = false; H.save = 'ok'; H.toasts.length = 0; vi.useRealTimers(); });
const base = (n: number, name: (i: number) => string): Base => ({ id: 'b', name: 'B', created: 1, updated: 1, tables: [
  { id: 't', name: 'People', views: [{ id: 'v', name: 'Grid', kind: 'grid' }], fields: [{ id: 'n', name: 'Name', type: 'text' }, { id: 'l', name: 'Town', type: 'link', link: 'u' }], rows: [{ id: 'r0', v: { n: 'Ann', l: ['u3'] } }] },
  { id: 'u', name: 'Towns', views: [{ id: 'w', name: 'Grid', kind: 'grid' }], fields: [{ id: 'm', name: 'Name', type: 'text' }], rows: Array.from({ length: n }, (_, i) => ({ id: `u${i}`, v: { m: name(i) } })) }] } as unknown as Base);

describe('databases', () => {
  it('only the look-alikes listed are merged together, and what is not shown is said (H10-16)', async () => {
    const b = base(500, i => `Town ${i % 250}`), merged: string[][][] = [];
    await dupsPanel(b, 'u', g => { merged.push(g); });
    expect(document.querySelectorAll('.dbdlist li')).toHaveLength(200); expect(document.body.textContent).toContain('+50 more');
    $('[data-dall]').click(); expect(merged[0]).toHaveLength(200); expect(document.querySelectorAll('.dbdlist li')).toHaveLength(50);
    document.body.innerHTML = ''; await queryPanel(b, 'u', { saveView: () => {}, open: async () => {} });
    const g = $<HTMLSelectElement>('[data-q="group"]'); g.value = 'm'; g.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelectorAll('.dbbr')).toHaveLength(40); expect($('.dbqres').textContent).toContain('+210 more');
  });
  it('(-12) is not made positive (H5-8)', () => { expect(M.amount('(-12)')!.v).toBe(-12); expect(M.amount('($-12)')!.v).toBe(-12); expect(M.amount('(12)')!.v).toBe(-12); });
  it('any record can be found and linked, and the last change is saved before closing (T13-4, H3-7)', async () => {
    const { mountDatabase } = await import('../src/workspaces/database'), { lastSaves, unsavedElsewhere } = await import('../src/app/state');
    H.bases = [base(700, i => `Town ${i}`)]; const root = document.createElement('div'); document.body.append(root); await mountDatabase(root); await tick(5);
    $('[data-row="r0"] [data-cell="l"]').click(); await tick();
    const box = () => [...document.querySelectorAll<HTMLInputElement>('.dbrec .dblinks input')], find = $<HTMLInputElement>('[data-dblinkfind]');
    expect(box().some(x => x.value === 'u650')).toBe(false); find.value = 'town 650'; find.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box().map(x => x.value)).toEqual(['u3', 'u650']); box()[1].checked = true;
    const names = () => [...unsavedElsewhere].flatMap(f => f()), close = () => Promise.all([...lastSaves].map(f => f()));
    H.saved = 0; H.save = 'failed'; $('.dbrec').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(H.saved).toBe(0); await close(); expect(H.saved).toBe(1); expect(names()).toContain('B');
    H.save = 'ok'; await close(); expect(names()).not.toContain('B');
    expect($('[data-row="r0"] [data-cell="l"]').textContent).toContain('Town 650');
  });
});

describe('sheets', () => {
  it('a rule that does not allow an empty cell is kept to (H5-9)', () => {
    const no = () => null, none = () => [], rule = { ref: 'A1', type: 'list' as const, f: ['"Yes,No"'] };
    expect(allowed(rule, '', no, none)).toBe(false); expect(allowed({ ...rule, blank: true }, '', no, none)).toBe(true);
    expect(allowed({ ref: 'A1', type: 'textLength', op: 'lessThan', f: ['5'] }, '', () => 5, none)).toBe(true);
  });
  it('a fraction with its own denominator carries and leaves a whole number bare (T6-5)', () => {
    expect(formatText(1.99, '# ?/4')).toBe('2    '); expect(formatText(2, '# ?/4')).toBe('2    '); expect(formatText(1.5, '# ?/4')).toBe('1 2/4'); expect(formatText(2, '?/4')).toBe('8/4');
  });
  it('a filter compares words with words (T6-2)', () => {
    const left = (vals: string[], cond: object) => { const s = newSheet('S'); ['Head', ...vals].forEach((v, r) => s.cells.set(key(r, 0), v)); s.filter = { ref: `A1:A${vals.length + 1}`, cols: [{ c: 0, vals: [], cond }] } as never; applyFilter(s, (r, c) => s.cells.get(key(r, c)) ?? ''); return vals.filter((_, i) => !s.hiddenRows?.includes(i + 1)); };
    expect(left(['Alice', 'Maria', 'Zoe', '5'], { op: 'gt', a: 'm' })).toEqual(['Maria', 'Zoe']);
    expect(left(['A100', 'B200', 'C300'], { op: 'between', a: 'B', b: 'C' })).toEqual(['B200']);
    expect(left(['Alice', '5', '9'], { op: 'gt', a: '6' })).toEqual(['9']);
  });
  it('a day that does not exist is left as it was written (T14-5)', () => {
    const csv = (s: string) => readTable(new TextEncoder().encode(s), 'a.csv').rows.map(r => r[0]);
    expect(csv('Date,N\n13/02/2026,1\n31/02/2026,2\n05/02/2026,3\n31/12/9999,4\n')).toEqual(['Date', '2026-02-13', '31/02/2026', '2026-02-05', '9999-12-31']);
    expect(csv('Date,N\n99/99/2026,1\n')).toEqual(['Date', '99/99/2026']);
  });
  it('a chart by month reads 03/04 as this PC does when the column does not say (T6-1)', () => {
    const labels = () => { const d = analyse([['Date', 'Amount'], ['12/01/2026', '100'], ['11/02/2026', '200']], false); if ('error' in d) throw new Error(d.error); return d.byMonth?.labels; };
    expect(labels()).toEqual(['Nov 26', 'Dec 26']); H.order = 'dmy'; expect(labels()).toEqual(['Jan 26', 'Feb 26']);
  });
  it('merging cells or making one text works the formulas out again; Check workbook says how many more there are (T7-4, T13-5)', async () => {
    const { openSheet, sheetInFront } = await import('../src/office/sheet'), s = newSheet('S');
    s.cells.set('0,0', '=SEQUENCE(3)'); s.cells.set('0,3', '7'); s.cells.set('0,4', '=ISNUMBER(D1)');
    openSheet(undefined, { id: 'W', name: 'w', book: [s] } as never); const el = $('.sheetapp'), grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    const press = (k: string, more = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more })), shown = () => [...el.querySelectorAll('.gcells .cell')].map(x => x.textContent);
    press('ArrowDown'); press('ArrowUp'); expect(shown()).toContain('2'); expect(shown()).not.toContain('#SPILL!');
    press('ArrowDown'); press('ArrowRight', { shiftKey: true }); const merge = el.querySelector<HTMLElement>('[data-c="merge"]')!;
    merge.click(); expect(shown()).toContain('#SPILL!'); merge.click(); expect(shown()).not.toContain('#SPILL!');
    const book = sheetInFront()!.sheets[0]; expect(shown()).toContain('TRUE'); book.styles.set('0,3', { ...book.styles.get('0,3'), fmt: 'text' }); press('ArrowDown'); expect(shown()).toContain('FALSE'); for (let i = 0; i < 70; i++) book.cells.set(`${i},8`, 'x'.repeat(32_768));
    el.querySelector<HTMLElement>('[data-c="data"]')!.click(); await vi.waitFor(() => expect($('.menu')).toBeTruthy());
    const check = [...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')].find(x => /Check workbook/.test(x.textContent!))!; expect(check).toBeTruthy(); check.click();
    await vi.waitFor(() => expect(document.querySelectorAll('.finishmenu .logoitem')).toHaveLength(60), { timeout: 20_000 }); expect($('.finishmenu').textContent).toContain('And 10 more.');
  }, 60_000);
  it('a picture of very many pens is read quickly, each in the first empty place (T8-8)', () => {
    const rec = (f: number, ...w: number[]) => [w.length + 3, 0, f, ...w], n = 60_000, words = [1, 9, 0x300, 0, 0, 0, 0, 0, 0];
    words.push(...rec(0x20c, 100, 100), ...rec(0x2fc, 0, 0x00ff, 0), ...rec(0x2fc, 0, 0xff00, 0), ...rec(0x1f0, 0), ...rec(0x2fc, 0, 0, 0x00ff), ...rec(0x12d, 0), ...rec(0x41b, 50, 50, 0, 0));
    for (let i = 0; i < n; i++) words.push(...rec(0x2fa)); words.push(...rec(0));
    const at = performance.now(), svg = metafileSvg(new Uint8Array(new Uint16Array(words).buffer)); expect(svg).toContain('#0000ff'); expect(performance.now() - at).toBeLessThan(3000);
  });
  it('a save of its own while the file is looked at is not told as someone else’s (T7-6)', async () => {
    vi.useFakeTimers(); H.tauri = true; const O = await import('../src/office/origin'), o = { path: 'C:\\w\\a.xlsx', stamp: 'OLD', kind: 'xlsx' as const, shown: 'a.xlsx' };
    let answer: (s: string) => void = () => {}; H.stamp = () => new Promise(r => { answer = r; });
    O.rememberOrigin('K', o); await vi.advanceTimersByTimeAsync(5100); await O.writeBack(o, new Uint8Array(1)); H.toasts.length = 0;
    answer('NEW'); await vi.advanceTimersByTimeAsync(10); expect(H.toasts).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000); answer('OTHER'); await vi.advanceTimersByTimeAsync(10); expect(H.toasts.join()).toContain('was changed on disk'); O.forgetOrigin('K');
  });
  it('a slide is in the language most of its words are in (H5-10)', async () => {
    const { slidesToPptx, pptxToSlides } = await import('../src/office/pptx-io');
    const { emptyPage } = await import('../src/draw/model'), { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
    const z = unzipSync(slidesToPptx([emptyPage()], { w: 960, h: 540 }, 'T')), p = 'ppt/slides/slide1.xml';
    const run = (l: string, s: string) => `<a:r><a:rPr lang="${l}"/><a:t>${s}</a:t></a:r>`;
    const put = (runs: string) => { z[p] = strToU8(strFromU8(z[p]).replace(/<\/p:spTree>|<p:sp>.*<\/p:sp><\/p:spTree>/s, `<p:sp><p:nvSpPr><p:cNvPr id="9" name="x"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4000000" cy="900000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p>${runs}</a:p></p:txBody></p:sp></p:spTree>`)); return zipSync(z); };
    const read = (b: Uint8Array) => pptxToSlides(b).slides[0].spell;
    expect(read(put(run('en-US', 'A long English line about the plan') + run('fr-FR', '') + run('fr-FR', 'oui') + run('fr-FR', ' ')))).toBeUndefined();
    expect(read(put(run('en-US', 'Plan') + run('fr-FR', 'Une longue phrase en français')))).toBe('fr');
  });
});

describe('forms', () => {
  it('a very large result is written in digits, and IF without an answer says so (T14-1, T14-6)', () => {
    const r = calculate({ A: '10^308', B: 'A / 10^307', C: 'IF(1)', D: 'IF(1,2,3,4)', E: 'IF(0)' }, {});
    expect(r.values.A).toMatch(/^\d{309}$/); expect(r.values.B).toBe('10'); expect(r.errors).toEqual({ C: expect.stringContaining('IF needs a condition') }); expect(r.values.D).toBe('2'); expect(r.values.E).toBe('');
  });
  it('patterns read whole characters (T14-2)', () => {
    expect(matchWhole('😀', '😀')).toBe(true); expect(matchWhole('[😀-😂]{2}', '😀😁')).toBe(true); expect(matchWhole('[a-\uffff]', '😀')).toBe(false);
    expect(matchWhole('a{2,3}', 'aaa')).toBe(true); expect(matchWhole('a{x}', 'a{x}')).toBe(true); expect(matchWhole('a{', 'a{')).toBe(true);
  });
});

describe('bringing copies together', () => {
  it('a new font or size of the workbook is told (T14-3)', async () => {
    const make = (f: (s: ReturnType<typeof newSheet>) => void) => { const s = newSheet('S'); s.cells.set('0,0', 'a'); f(s); return { name: 'a.xlsx', who: 'Bo', bytes: writeXlsx([s], 'a') }; };
    const other = make(s => { s.base = { font: 'Arial', size: 14 }; }); expect(readXlsx(other.bytes)[0].base).toEqual({ font: 'Arial', size: 14 });
    const m = await mergeCells(make(() => {}), [make(s => { s.styles.set('0,0', { b: true }); }), other]); expect(m!.left.join()).toContain('formatting');
  });
  it('of two files on their way, the one whose record fails takes only its own file away (H3-8)', async () => {
    const rows = new Map<string, unknown>(); let fail = '';
    const ask = <T>(fn: () => T) => { const r: Record<string, unknown> = {}; setTimeout(() => { try { r.result = fn(); (r.onsuccess as () => void)?.(); } catch (e) { r.error = e; (r.onerror as () => void)?.(); } }); return r; };
    const store = { add: (v: unknown, k: string[]) => ask(() => { if (k[2] === fail) throw new Error('full'); rows.set(k.join('/'), v); }), delete: (k: string[]) => ask(() => rows.delete(k.join('/'))) };
    vi.stubGlobal('indexedDB', { open: () => ask(() => ({ transaction: () => ({ objectStore: () => store }) })) });
    const S = (await import('../src/together/store')).store(), w = { id: 'w', name: 'w' }, rec = (file: string) => new TextEncoder().encode(JSON.stringify({ file }));
    await S.add(w, 'A.txt', new Uint8Array(1)); await S.add(w, 'B.txt', new Uint8Array(1)); fail = 'a.json';
    await expect(S.add(w, 'a.json', rec('A.txt'), true)).rejects.toThrow('full'); await S.add(w, 'b.json', rec('B.txt'), true);
    expect([...rows.keys()].sort()).toEqual(['w/file/B.txt', 'w/record/b.json']);
    /* (going back to B: a record that fails leaves the file it names, which has a record already) */
    fail = 'c.json'; await expect(S.add(w, 'c.json', rec('B.txt'), true)).rejects.toThrow('full'); expect(rows.has('w/file/B.txt')).toBe(true); vi.unstubAllGlobals();
  });
});

describe('bricks', () => {
  it('a file that fails half way leaves nothing in the combined workbook (H7-16)', async () => {
    const { itemFromFile } = await import('../src/bricks/builders'), { flowFromText } = await import('../src/bricks/flowfile'), { runFlow } = await import('../src/bricks/run'); let k = 0;
    const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `c${k++}`, b.subarray(0, 8)), make = (n: string) => { const s = newSheet(n); s.cells.set('0,0', n); return writeXlsx([s], n); };
    const bad = file('b.xlsx', make('Bad')); Object.defineProperty(bad, 'losses', { get: () => { throw new Error('broken'); } });
    const r = await runFlow(flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'combine', params: { into: 'sheet' } }] })), [file('a.xlsx', make('One')), bad, file('c.xlsx', make('Two'))], { log: () => {}, stop: { now: false }, id: () => `n${k++}` } as never);
    expect(readXlsx(await r.outputs[0].read()).map(s => s.name)).toEqual(['a', 'c']); expect(r.review.map(x => x.files)).toEqual([['b.xlsx']]);
  });
  it('a changed file is checked again as the dry run did (H7-18)', async () => {
    const { checkAgain, checkFile } = await import('../src/bricks/dryrun'), { flowFromText } = await import('../src/bricks/flowfile'); await import('../src/bricks/builders');
    const b = new Uint8Array(600); b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); const it = { id: '1', name: 'a.doc', kind: 'word', size: 600, read: async () => b, sources: [{ file: 'a.doc' }], losses: [] } as never;
    const flow = flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'topdf', params: {} }] }));
    expect((await checkFile(it, {})).mark).toBe('none'); expect((await checkAgain(it, {}, flow)).mark).not.toBe('none');
  });
});
