// @vitest-environment happy-dom
// Round 2 of the 1.1 hunt, the file readers: SVG and diagrams, saved web pages, RTF and OpenDocument, receipts.
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { mxfileOf, readDrawio, readExcalidraw, readSvgShapes, pathPoints } from '../src/formats/diagrams';
import { transformOf } from '../src/formats/svg-shapes';
import { odtToHtml, rtfToHtml, type LeftOut } from '../src/formats/documents';
import { isMore } from '../src/formats/open-more';
import { photoHead } from '../src/formats/photo-kind';
import { readWebPage, pictureSize } from '../src/formats/webpage';
import { pageDoc } from '../src/formats/webpage-doc';
import { readNumber } from '../src/paper/table';
import { sanitizeHtml } from '../src/text/sanitize';
import { fitScale } from '../src/engine/pdfium';

// the test DOM does not find attributes by namespace in XML, as browsers do (checked in Edge): found by name here
const byNs = Element.prototype.getAttributeNS;
Element.prototype.getAttributeNS = function (ns, name) { return byNs.call(this, ns, name) ?? [...this.attributes].find(a => a.name.split(':').pop() === name)?.value ?? null; };
const parsed = Object.getPrototypeOf(new DOMParser().parseFromString('<a/>', 'application/xml')) as Document;
for (const P of [Element.prototype, parsed]) P.getElementsByTagNameNS = function (this: Element | Document, ns: string, name: string) { return [...this.getElementsByTagName('*')].filter(e => e.namespaceURI === ns && e.localName === name); } as never;

const svg = (inner: string, attrs = 'viewBox="0 0 400 400"') => readSvgShapes(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attrs}>${inner}</svg>`)[0];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

describe('SVG', () => {
  it('parts used again are drawn at each place, symbols too', () => {
    const g = svg('<defs><g id="pair"><rect width="10" height="10"/><circle cx="20" cy="5" r="5"/></g></defs><symbol id="s" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol><use href="#pair"/><use xlink:href="#pair" x="100" y="50"/><use href="#s" x="200" width="40" height="40"/>');
    expect(g.page.boxes.map(b => b.shape)).toEqual(['box', 'circle', 'box', 'circle', 'box']);
    expect([g.page.boxes[2].x - g.page.boxes[0].x, g.page.boxes[2].y - g.page.boxes[0].y]).toEqual([100, 50]);
    expect(g.page.boxes[4].w).toBe(40);
    expect(g.skipped).toBe(0);
  });
  it('a part that uses itself, or parts doubling each other, end', () => {
    expect(svg('<g id="a"><rect width="5" height="5"/><use href="#a"/></g>').page.boxes.length).toBeLessThan(4);
    const t0 = performance.now(), lots = Array.from({ length: 18 }, (_, i) => `<g id="g${i + 1}"><use href="#g${i}"/><use href="#g${i}"/></g>`).join('');
    expect(svg(`<defs><rect id="g0" width="5" height="5"/>${lots}</defs><use href="#g18"/>`).skipped).toBeGreaterThan(0);
    expect(performance.now() - t0).toBeLessThan(20_000);
  });
  it('turned, scaled and combined groups come in, each shape where it stands', () => {
    const g = svg('<rect width="10" height="10"/><g transform="translate(100 0) scale(2)"><rect width="10" height="20"/></g><g transform="rotate(90 50 50)"><rect x="50" y="50" width="30" height="10"/></g><g transform="rotate(30)"><rect width="10" height="10" fill="#f00"/></g>');
    expect(g.page.boxes.map(b => [b.w, b.h].map(Math.round))).toEqual([[10, 10], [20, 40], [10, 30]]);
    expect(g.page.ink).toHaveLength(1); expect(g.page.ink[0].fill).toBe('#FF0000');
    expect(transformOf('translate(10,20) scale(3)')).toEqual([3, 0, 0, 3, 10, 20]);
  });
  it('what the file hides stays out; looks come from groups and classes', () => {
    const g = svg('<style>.no{fill:none;stroke:none} .line{fill:none;stroke:rgb(0,0,255)}</style><g style="display:none"><rect width="5" height="5"/></g><rect visibility="hidden" width="5" height="5"/><rect fill="none" stroke="none" width="5" height="5"/><rect class="no" width="5" height="5"/><g fill="none" stroke="red"><rect width="7" height="7"/></g><rect class="line" width="9" height="9"/>');
    expect(g.page.boxes.map(b => [b.w, b.color])).toEqual([[7, '#FF0000'], [9, '#0000FF']]);
  });
  it('pictures inside it, text with a place for each letter, and text in lines', () => {
    const g = svg(`<image href="${PNG}" x="10" y="10" width="50" height="40"/><image href="https://x.example/a.png" width="5" height="5"/><text x="100 110" y="50 50">Hi</text><text x="100" y="80"><tspan x="100">One</tspan><tspan x="100" dy="1.5em">Two</tspan></text>`);
    expect(g.page.pics.map(p => [p.w, p.h])).toEqual([[50, 40]]); expect(g.skipped).toBe(1);
    expect(g.page.texts.map(t => [t.text, t.x - g.page.pics[0].x, t.y - g.page.pics[0].y])).toEqual([['Hi', 90, 40], ['One', 90, 70], ['Two', 90, 88]]);
  });
  it('the pieces of a path are not joined up', () => {
    expect(svg('<path d="M0 0L10 0M50 50L60 50" stroke="#000"/>').page.ink.map(k => k.pts.length)).toEqual([2, 2]);
    const s: number[] = []; pathPoints('M0 0h10v10zm20 0h5', s); expect(s).toEqual([0, 4]);
  });
  it('a drawing larger than any page is made smaller as a whole', () => {
    const g = svg('<rect width="10" height="10"/><rect x="1000000" width="1000" height="1000"/>');
    expect(g.w).toBeLessThanOrEqual(14400); expect(g.page.boxes[1].x).toBeLessThan(14400);
  });
});

describe('diagrams', () => {
  it('"content" anywhere else in an SVG is not a draw.io diagram', () => {
    expect(mxfileOf(strToU8('<svg xmlns="x"><foreignObject><meta content="text/html"/></foreignObject></svg>'))).toBeNull();
    expect(mxfileOf(strToU8('<svg content="hello"><rect/></svg>'))).toBeNull();
  });
  const cell = (id: string, parent: string, value = '') => `<mxCell id="${id}" value="${value}" vertex="1" parent="${parent}"><mxGeometry x="10" y="0" width="20" height="20" as="geometry"/></mxCell>`;
  it('a page that cannot be unpacked is counted; groups keep their places however deep; letters written as numbers', () => {
    const deep = Array.from({ length: 30 }, (_, i) => cell(`c${i + 1}`, i ? `c${i}` : '1', 'caf&amp;#233;')).join('');
    const pages = readDrawio(`<mxfile><diagram name="Good"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${deep}</root></mxGraphModel></diagram><diagram name="Bad">!!not packed!!</diagram></mxfile>`);
    expect(pages.map(p => p.name)).toEqual(['Good']); expect(pages[0].lost).toBe(1);
    const b = pages[0].page.boxes; expect(b[29].x - b[0].x).toBe(290); expect(b[0].text).toBe('café');
  });
  it('Excalidraw: words whose shape is gone, and words on a loose line, are kept', () => {
    const [g] = readExcalidraw(JSON.stringify({ elements: [{ id: 't', type: 'text', x: 0, y: 0, width: 9, height: 9, text: 'Alone', containerId: 'gone' }, { id: 'l', type: 'line', x: 0, y: 0, width: 9, height: 9, points: [[0, 0], [50, 0]] }, { id: 'u', type: 'text', x: 0, y: 0, width: 9, height: 9, text: 'On the line', containerId: 'l' }] }));
    expect(g.page.texts.map(t => t.text).sort()).toEqual(['Alone', 'On the line']);
  });
});

describe('saved web pages', () => {
  const mht = (top: string, loc = 'http://x/50%.png') => strToU8(`${top}Content-Type: multipart/related; boundary="B"\r\n\r\n--B\r\nContent-Type: text/html\r\n\r\n<p>Hello</p><img src="50%.png">\r\n--B\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${loc}\r\n\r\n${PNG.split(',')[1]}\r\n--B--\r\n`);
  it('a bare % in a picture\'s name does not stop the page', () => { const p = readWebPage(mht('MIME-Version: 1.0\r\n')); expect(p.inside).toBe(1); });
  it('a mailbox line first, or no MIME-Version, is still a page saved as one file', () => {
    for (const top of ['From someone@example.com Mon Dec 7\r\nSubject: x\r\n', '', '\r\n']) { const p = readWebPage(mht(top)); expect(p.single, top).toBe(true); expect(p.html).not.toContain('boundary'); }
    expect(readWebPage(strToU8('<p>Content-Type: multipart/mixed; boundary=x</p>')).single).toBe(false);
  });
  it('pictures given in srcset, with an empty width, and drawings inside the file', async () => {
    const d = await pageDoc(`<nav>Menu</nav><p>Text</p><img srcset="${PNG} 2x"><picture><source srcset="${PNG}"><img></picture><img src="${PNG}" width=""><img src="data:image/svg+xml,x"><img src="https://x/a.png">`);
    expect(d.html.match(/<img /g)).toHaveLength(3); expect([d.away, d.drawings]).toEqual([1, 1]); expect(d.html).not.toContain('Menu');
    expect((await pageDoc('<nav>Only <a>this</a></nav>')).html).toContain('Only');
  });
  it('a JPEG whose size comes after long camera details', () => {
    const seg = (m: number, n: number) => [0xff, m, (n + 2) >> 8, (n + 2) & 255, ...new Array(n).fill(0)];
    const b = Uint8Array.from([0xff, 0xd8, ...seg(0xe1, 60000), ...seg(0xe2, 60000), 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 1, 0x11, 0, 0xff, 0xd9, 0, 0, 0]);
    let s = ''; for (const x of b) s += String.fromCharCode(x);
    expect(pictureSize(`data:image/jpeg;base64,${btoa(s)}`)).toEqual({ w: 30, h: 20 });
  });
});

describe('RTF and OpenDocument', () => {
  it('RTF: binary data is not text, Word\'s letters come once, cells are apart, what is left out is counted', () => {
    const left: LeftOut = {};
    expect(rtfToHtml('{\\rtf1 a{\\*\\x\\bin3 }{\\}b\\bin4 {{{{c\\par}')).toBe('<p>abc</p>');
    expect(rtfToHtml("{\\rtf1\\uc1 caf\\u233\\'e9 ok\\par}")).toBe('<p>café ok</p>');
    expect(rtfToHtml("{\\rtf1\\ansi\\ansicpg1251 \\'c4\\'e0\\par}")).toBe('<p>Да</p>');
    expect(rtfToHtml('{\\rtf1{\\pict 00ff}\\trowd A\\cell B\\cell\\row C\\par}', left)).toBe('<p>A&emsp;B&emsp;</p><p>C</p>');
    expect(left).toEqual({ pictures: 1, tables: 1 });
  });
  const NS = ['office', 'text', 'table', 'style', 'drawing'].map(n => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ') + ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"';
  const odt = (body: string, styles = '', auto = '') => zipSync({ 'content.xml': strToU8(`<office:document-content ${NS}><office:automatic-styles>${auto}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`), 'styles.xml': strToU8(`<office:document-styles ${NS}><office:styles>${styles}</office:styles></office:document-styles>`) });
  it('a table in a cell stays in its cell', async () => {
    const h = await odtToHtml(odt('<table:table><table:table-row><table:table-cell><table:table><table:table-row><table:table-cell><text:p>in</text:p></table:table-cell></table:table-row></table:table></table:table-cell></table:table-row></table:table>'));
    expect(h.match(/>in</g)).toHaveLength(1); expect(h.match(/<tr>/g)).toHaveLength(2);
  });
  it('a huge count of spaces is kept small; paragraph styles give bold and italic, parents too', async () => {
    const h = await odtToHtml(odt('<text:p>a<text:s text:c="1000000000"/>b</text:p><text:p text:style-name="P1">Quote <text:span text:style-name="T1">plain</text:span></text:p>', '<style:style style:name="Quote"><style:text-properties fo:font-style="italic"/></style:style>', '<style:style style:name="P1" style:parent-style-name="Quote"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="T1"><style:text-properties fo:font-weight="normal"/></style:style>'));
    expect(h.length).toBeLessThan(8000); expect(h).toContain('<p><b><i>Quote </i></b><i>plain</i></p>');
  });
});

describe('the rest', () => {
  it('a Dockerfile opens as text; picture sizes are read before drawing', () => {
    expect(isMore('Dockerfile', new Uint8Array())).toBe(true); expect(isMore('text', new Uint8Array())).toBe(false);
    const gif = new Uint8Array(40); gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x27, 0x20, 0x4e]); expect(photoHead(gif, 'gif')).toEqual({ w: 10000, h: 20000 });
  });
  it('an amount with one bracket lost is read and flagged; a list\'s number is not an amount', () => {
    expect(readNumber('12.50)')).toMatchObject({ v: -12.5, bracket: true }); expect(readNumber('12.50 )')).toMatchObject({ v: -12.5 }); expect(readNumber('($12.50')).toMatchObject({ v: -12.5 });
    expect(readNumber('(12.50)')).toEqual({ v: -12.5, fixed: false, money: false, cur: undefined }); expect(readNumber('1)')).toBeNull();
  });
  it('sizes past any page are dropped whatever their unit', () => {
    const st = (s: string) => /style="([^"]*)"/.exec(sanitizeHtml(`<p style="${s}">x</p>`))?.[1] ?? '';
    for (const s of ['font-size:10000em', 'width:5001%', 'width:10000vw', 'line-height:100000em']) expect(st(s), s).toBe('');
    for (const s of ['font-size:12pt', 'font-size:1.5em', 'width:100%', 'line-height:1.5', 'line-height:normal']) expect(st(s), s).not.toBe('');
    expect(fitScale(1e200, 1e200, 2)).toBeLessThan(1);
  });
});
