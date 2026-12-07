// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: { list: () => [] }, renderer: {}, refresh: () => {}, unsavedElsewhere: new Set() }));
const L = await import('../src/project/live-text');
const { readCells } = await import('../src/project/pick-cells');
const { fingerprint, liveKey } = await import('../src/project/project');
const { cleanFinding } = await import('../src/research/library');
const { cleanBook, newBook } = await import('../src/publish/book');
const { toRebuild } = await import('../src/research/compile');

const value = { book: 'wb1', sheet: '', sheetId: 'S1', range: { r: 1, c: 1, r2: 1, c2: 1 } };
const chart = { book: 'wb1', sheet: '', sheetId: 'S1', range: { r: 0, c: 0, r2: 3, c2: 1 }, chart: { type: 'bar' as const, title: 'Latency', w: 480, h: 280 } };

describe('live items in text', () => {
  it('a value keeps Document Fusion\'s form; a range and a chart read back the same', () => {
    expect(L.liveAttr(value)).toBe('wb1|S1|1|1');
    expect(L.readLiveAttr('wb1|S1|1|1')).toMatchObject({ book: 'wb1', sheetId: 'S1', range: value.range });
    const range = { ...value, range: { r: 1, c: 1, r2: 3, c2: 1 } };
    expect(L.readLiveAttr(L.liveAttr(range))).toMatchObject({ range: range.range });
    expect(L.readLiveAttr(L.liveAttr(chart), 'Latency')).toMatchObject({ range: chart.range, chart: { type: 'bar', w: 480, h: 280, title: 'Latency' } });
  });
  it('refuses what is not well formed', () => {
    for (const bad of ['', 'wb1|S1|x|1', 'wb1|S1|3|1|1|1', 'a b|S1|1|1', 'wb1|S1|0|0|3|1|pie3d|480|280', 'wb1|S1|0|0|3|1|bar|5|280', `wb1|${'x'.repeat(400)}`]) expect(L.readLiveAttr(bad)).toBeNull();
    expect(L.liveAttr({ ...value, sheetId: undefined })).toBeNull();
  });
  it('finds values and charts in text and changes only them', () => {
    const html = `<p>Latency fell ${L.liveValueHtml('wb1|S1|1|1', '23%')} in the trial.</p>${L.liveChartHtml(L.liveAttr(chart)!, 'data:image/png;base64,AAA', 'Latency', 480)}<p>Not <span data-live="junk">this</span>.</p>`;
    const found = L.liveInHtml(html);
    expect(found.map(x => [x.chart, x.text])).toEqual([[false, '23%'], [true, '']]);
    const r = L.setLiveInHtml(html, new Map([[0, { text: '19%' }], [1, { src: 'data:image/png;base64,BBB' }]]));
    expect(r.n).toBe(2);
    expect(r.html).toContain('>19%</span> in the trial.');
    expect(r.html).toContain('BBB');
    expect(r.html).toContain('>this</span>');
    expect(L.setLiveInHtml(r.html, new Map([[0, { text: '19%' }]])).n).toBe(0);
  });
  it('a chart is out of date by its data, not its picture', () => {
    const html = L.liveChartHtml(L.liveAttr(chart)!, 'data:image/png;base64,AAA', 'Latency', 480, '0a1b2c3d');
    const [x] = L.liveInHtml(html);
    expect(x.fp).toBe('0a1b2c3d');
    expect(L.textStale(x, { src: 'data:image/png;base64,ZZZ' }, '0a1b2c3d')).toBe(false);
    expect(L.textStale(x, { src: 'data:image/png;base64,AAA' }, 'ffffffff')).toBe(true);
    const r = L.setLiveInHtml(html, new Map([[0, { src: 'data:image/png;base64,BBB', fp: 'ffffffff' }]]));
    expect(r.html).toContain('data-lfp="ffffffff"');
    expect(L.setLiveInHtml(r.html, new Map([[0, { src: 'data:image/png;base64,CCC', fp: 'ffffffff' }]])).n).toBe(0);
    const [old] = L.liveInHtml(L.liveChartHtml(L.liveAttr(chart)!, 'data:image/png;base64,AAA', 'Latency', 480));
    expect(old.fp).toBeUndefined();
    expect(L.textStale(old, { src: 'data:image/png;base64,BBB' }, 'ffffffff')).toBe(true);
  });
  it('escapes the value', () => { expect(L.liveValueHtml('wb1|S1|1|1', '<b>x</b>')).toContain('&lt;b&gt;'); });
});

describe('cells typed in the form', () => {
  it('reads one cell and a range, either way round', () => {
    expect(readCells('B4')).toEqual({ r: 3, c: 1, r2: 3, c2: 1 });
    expect(readCells(' $C$6 : a1 ')).toEqual({ r: 0, c: 0, r2: 5, c2: 2 });
    expect(readCells('AA10')).toEqual({ r: 9, c: 26, r2: 9, c2: 26 });
    for (const bad of ['', 'B0', '4B', 'A1:', 'ZZZZ1']) expect(readCells(bad)).toBeNull();
  });
});

describe('fingerprints', () => {
  it('equal values, equal prints; any change, a new one', () => {
    const a = fingerprint(JSON.stringify([['1', '2']]));
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint(JSON.stringify([['1', '2']]))).toBe(a);
    expect(fingerprint(JSON.stringify([['1', '3']]))).not.toBe(a);
  });
  it('one key per place', () => { expect(liveKey(value)).toBe('wb1|S1|1,1,1,1'); });
});

describe('saved data links', () => {
  it('a finding keeps well-formed links only', () => {
    const f = cleanFinding({ id: 'f1', text: 'Latency fell', ev: [], topics: [], data: [{ attr: 'wb1|S1|1|1|3|1', fp: '0a1b2c3d', where: 'Trial › B2:B4' }, { attr: 'x"><img', fp: '0a1b2c3d' }, { attr: 'wb1|S1|1|1', fp: 'nothex!!' }] });
    expect(f?.data).toEqual([{ attr: 'wb1|S1|1|1|3|1', fp: '0a1b2c3d', where: 'Trial › B2:B4' }]);
    expect(cleanFinding({ id: 'f2', text: 'x', ev: [], topics: [] })?.data).toBeUndefined();
  });
  it('a book keeps its last build', () => {
    const b = { ...newBook('B'), built: { at: 5, data: { 'wb1|S1|1|1': '0a1b2c3d', bad: 'zz' }, files: { print: 'C:/out/B (print).pdf', nope: 'x' } } };
    expect(cleanBook(JSON.parse(JSON.stringify(b)))?.built).toEqual({ at: 5, data: { 'wb1|S1|1|1': '0a1b2c3d' }, files: { print: 'C:/out/B (print).pdf' } });
  });
});

describe('what Rebuild does', () => {
  it('updates changed items and books, never claims or what is up to date', () => {
    const u = (id: string, kind: string, state: string, book?: string) => ({ id, kind, state, label: '', where: '', sets: ['wb1|S1'], ...(book ? { book } : {}) }) as never;
    const plan = toRebuild({ project: 'P', sets: [], uses: [u('a', 'value', 'changed'), u('b', 'chart', 'fresh'), u('c', 'claim', 'changed'), u('d', 'book', 'changed', 'bk'), u('e', 'file', 'changed', 'bk'), u('f', 'item', 'broken')] });
    expect(plan.items.map(x => x.id)).toEqual(['a']);
    expect(plan.books).toEqual(['bk']);
    expect(plan.claims.map(x => x.id)).toEqual(['c']);
  });
});
