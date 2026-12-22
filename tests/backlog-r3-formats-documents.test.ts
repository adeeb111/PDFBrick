// @vitest-environment happy-dom
// ODT/ODS/RTF import: repeat counts, heading levels, comments, deep nesting, caps and '=' text (backlog round 3).
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { odtToHtml, odsToRows, rtfToHtml, type LeftOut } from '../src/formats/documents';

const opened: { book: { cells: Map<string, string>; styles: Map<string, { fmt?: string }> }[] }[] = [];
const kept: { left: string[] }[] = [];
vi.mock('../src/office/newfile', () => ({ newDocument: async () => undefined }));
vi.mock('../src/office/sheet', () => ({ openSheet: (_: unknown, w: { book: never[] }) => { opened.push(w); } }));
vi.mock('../src/formats/passport', () => ({ newPassport: () => ({ left: [] as string[] }), keepPassport: (p: { left: string[] }) => { kept.push(p); } }));

const toasts: string[] = [];
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (s: string) => { toasts.push(s); } }));

const NS = ['office', 'text', 'table', 'style'].map(n => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ');
/* happy-dom's XML parser leaves prefixed attributes without their namespace, so getAttributeNS finds none; a browser
   does. Look them up by prefix here, as a browser would find them. */
const PFX: Record<string, string> = Object.fromEntries(['office', 'text', 'table', 'style'].map(n => [`urn:oasis:names:tc:opendocument:xmlns:${n}:1.0`, n]));
const own = Element.prototype.getAttributeNS;
Element.prototype.getAttributeNS = function (this: Element, ns: string | null, name: string) { return own.call(this, ns, name) ?? (ns && PFX[ns] ? this.getAttribute(`${PFX[ns]}:${name}`) : null); };
/* (and it finds an element by namespace only under its name with the prefix) */
Object.getPrototypeOf(new DOMParser().parseFromString('<x/>', 'application/xml')).getElementsByTagNameNS = function (this: Document, ns: string, name: string) { return [...this.getElementsByTagName('*')].filter(e => e.localName === name && e.namespaceURI === ns); } as never;
const odt = (body: string) => zipSync({ 'content.xml': strToU8(`<office:document-content ${NS}><office:body><office:text>${body}</office:text></office:body></office:document-content>`) });
const ods = (tables: string) => zipSync({ 'content.xml': strToU8(`<office:document-content ${NS}><office:body><office:spreadsheet>${tables}</office:spreadsheet></office:body></office:document-content>`) });

describe('ODS repeat counts', () => {
  it('counts a cell or row once when its repeat count is not a number (T106-5, T117-4)', async () => {
    const [s] = await odsToRows(ods('<table:table table:name="S"><table:table-row><table:table-cell table:number-columns-repeated="x"><text:p>a</text:p></table:table-cell><table:table-cell table:number-columns-repeated=""><text:p>b</text:p></table:table-cell></table:table-row><table:table-row table:number-rows-repeated="abc"><table:table-cell><text:p>c</text:p></table:table-cell></table:table-row></table:table>'));
    expect(s.rows).toEqual([['a', 'b'], ['c']]);
  });
  it('says so when cells with values are cut at the limits, but not for trailing empty repeats (T45-5)', async () => {
    const quiet: LeftOut = {};
    await odsToRows(ods('<table:table><table:table-row><table:table-cell><text:p>a</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16000"/></table:table-row><table:table-row table:number-rows-repeated="1048000"><table:table-cell/></table:table-row></table:table>'), quiet);
    expect(quiet.cut).toBeFalsy();
    const loud: LeftOut = {};
    await odsToRows(ods('<table:table><table:table-row><table:table-cell table:number-columns-repeated="1500"><text:p>z</text:p></table:table-cell></table:table-row></table:table>'), loud);
    expect(loud.cut).toBe(true);
  });
});

describe('ODS comments and hidden parts', () => {
  const cell = (v: string, note = '') => `<table:table-cell>${note && `<office:annotation><text:p>${note}</text:p></office:annotation>`}<text:p>${v}</text:p></table:table-cell>`;
  const file = ods(`<table:table table:name="S"><table:table-column/><table:table-column table:visibility="collapse"/><table:table-column/>
    <table:table-row>${cell('Client', 'pays late')}${cell('Cost')}${cell('Price')}</table:table-row><table:table-row table:visibility="filter">${cell('Old')}${cell('1')}${cell('2')}</table:table-row><table:table-row>${cell('Acme')}${cell('5')}${cell('9')}</table:table-row></table:table>`);
  it('a comment is counted, not written into its cell', async () => {
    const left: LeftOut = {}, [s] = await odsToRows(file, left);
    expect(s.rows).toEqual([['Client', 'Cost', 'Price'], ['Old', '1', '2'], ['Acme', '5', '9']]);
    expect(left.comments).toBe(1); expect(s.hiddenRows).toEqual([1]); expect(s.hiddenCols).toEqual([1]);
  });
  it('hidden rows and columns stay out of what Combine makes, and that is said', async () => {
    const { sheetRows } = await import('../src/bricks/builders'), losses: string[] = [];
    expect(await sheetRows('a.ods', file, losses)).toEqual([{ name: 'S', rows: [['Client', 'Price'], ['Acme', '9']] }]);
    expect(losses).toEqual(['a.ods: 2 hidden rows and columns of S are left out']);
  });
});
describe('ODS cells', () => {
  const read = async (cells: string) => (await odsToRows(ods(`<table:table table:name="S"><table:table-row>${cells}</table:table-row></table:table>`)))[0];
  it('takes a date by its value, not as shown, so day and month never change places', async () => {
    const s = await read('<table:table-cell office:value-type="date" office:date-value="2024-03-05"><text:p>05/03/2024</text:p></table:table-cell><table:table-cell office:value-type="date" office:date-value="2024-03-05T14:30:00"><text:p>05.03.24</text:p></table:table-cell>');
    expect(s.rows).toEqual([['2024-03-05', '2024-03-05 14:30:00']]); expect(s.text).toEqual([]);
  });
  it('leaves a comment out of the cell it is on, and keeps its spaces', async () => {
    const s = await read('<table:table-cell office:value-type="string"><office:annotation xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Someone</dc:creator><text:p>check this</text:p></office:annotation><text:p>a <text:s/>b<text:s text:c="2"/>c</text:p><text:p>second</text:p></table:table-cell>');
    expect(s.rows).toEqual([['a  b  c\nsecond']]);
  });
  it('says which cells are text that reads as a number or a date', async () => {
    const str = (v: string) => `<table:table-cell office:value-type="string"><text:p>${v}</text:p></table:table-cell>`;
    const s = await read(str('007') + str('1/2/2024') + str('words') + '<table:table-cell office:value-type="float" office:value="7"><text:p>7</text:p></table:table-cell><table:table-cell office:value-type="boolean" office:boolean-value="true"><text:p>WAHR</text:p></table:table-cell>');
    expect(s.rows).toEqual([['007', '1/2/2024', 'words', '7', 'TRUE']]); expect(s.text).toEqual([[0, 0], [0, 1]]);
  });
});

describe('ODT', () => {
  it('keeps numbered lists numbered, and merged table cells over the columns and rows they cover', async () => {
    const list = '<text:list-style style:name="L1"><text:list-level-style-number text:level="1" style:num-format="1"/><text:list-level-style-bullet text:level="2"/></text:list-style>';
    const li = (v: string, more = '') => `<text:list-item><text:p>${v}</text:p>${more}</text:list-item>`;
    expect(await odtToHtml(odt(`${list}<text:list text:style-name="L1">${li('One', `<text:list>${li('dot')}</text:list>`)}${li('Two')}</text:list>`))).toBe('<ol><li>One</p><ul><li>dot</li></ul></li><li>Two</li></ol>');
    const row = (c: string) => `<table:table-row>${c}</table:table-row>`, td = (v: string, a = '') => `<table:table-cell ${a}><text:p>${v}</text:p></table:table-cell>`;
    expect(await odtToHtml(odt(`<table:table>${row(`${td('wide', 'table:number-columns-spanned="2"')}<table:covered-table-cell/>${td('x', 'table:number-rows-spanned="2"')}`)}${row(`${td('e', 'table:number-columns-repeated="2"')}<table:covered-table-cell/>`)}</table:table>`)))
      .toBe('<table border="1" style="border-collapse:collapse"><tr><td colspan="2"><p>wide</p></td><td rowspan="2"><p>x</p></td></tr><tr><td><p>e</p></td><td><p>e</p></td></tr></table>');
  });
  it('a heading level that is not a number makes h1, not hNaN (T117-2)', async () => {
    const h = await odtToHtml(odt('<text:h text:outline-level="abc">Title</text:h>'));
    expect(h).toBe('<h1>Title</h1>');
  });
  it('comments are counted as left out (T45-7)', async () => {
    const left: LeftOut = {};
    const h = await odtToHtml(odt('<text:p>a<office:annotation><text:p>note</text:p></office:annotation>b</text:p>'), left);
    expect(h).toBe('<p>ab</p>');
    expect(left.comments).toBe(1);
  });
  it('spans nested thousands deep still open, as their text (T110-2)', async () => {
    const n = 3000;
    const h = await odtToHtml(odt(`<text:p>${'<text:span>'.repeat(n)}deep${'</text:span>'.repeat(n)}</text:p>`));
    expect(h).toContain('deep');
  });
});

describe('RTF', () => {
  it('flags a document cut at the paragraph limit (T45-6)', () => {
    const left: LeftOut = {};
    rtfToHtml(`{\\rtf1 ${'x\\par '.repeat(200_010)}}`, left);
    expect(left.cut).toBe(true);
    const short: LeftOut = {};
    rtfToHtml('{\\rtf1 a\\par b}', short);
    expect(short.cut).toBeFalsy();
  });
});

describe('openMore ODS', () => {
  it('a text cell starting with = stays text, and a cut file says so (T40-1, T45-5)', async () => {
    const { openMore } = await import('../src/formats/open-more');
    const bytes = ods('<table:table table:name="S"><table:table-row><table:table-cell><text:p>=1+1</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2000"><text:p>v</text:p></table:table-cell></table:table-row></table:table>');
    const ok = await openMore({ name: 'a.ods', bytes });
    expect(toasts).toEqual([]);
    expect(ok).toBe(true);
    const sh = opened.at(-1)!.book[0];
    expect(sh.cells.get('0,0')).toBe('=1+1');
    expect(sh.styles.get('0,0')?.fmt).toBe('text');
    expect(kept.at(-1)!.left.join(' ')).toMatch(/past the import limit/);
  });
});
