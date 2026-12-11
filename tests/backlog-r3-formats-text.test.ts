// @vitest-environment happy-dom
// Write and text tools: content strings cut after a backslash, deep markup, see-through colours, RTL markers,
// table rows and columns by the grid, the code editor's unsaved changes (backlog round 3).
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { pageGlyphs } from '../src/text/glyph-map';
import { sanitizeHtml } from '../src/text/sanitize';
import { toHex, markerX } from '../src/text/layout';
import { insertRow, insertCol, deleteCol } from '../src/text/word';

const asked: string[] = [];
vi.mock('../src/app/form', async orig => ({ ...(await orig<object>()), ask: async (q: string) => { asked.push(q); return false; } }));

describe('glyph tokens (T103-1)', () => {
  it('a content string cut short after a backslash does not throw', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage();
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('BT (ab\\')));
    expect(() => pageGlyphs(doc, 0)).not.toThrow();
  });
});

describe('sanitizer (T110-1)', () => {
  it('markup nested thousands deep still comes through, as text past the cap', () => {
    const n = 3000;
    const out = sanitizeHtml(`${'<div>'.repeat(n)}deep words${'</div>'.repeat(n)}`);
    expect(out).toContain('deep words');
  });
});

describe('colours and markers', () => {
  it('a see-through colour is mixed with the white page (T117-1, T48-6)', () => {
    expect(toHex('rgba(0, 0, 0, 0.5)')).toBe('#808080');
    expect(toHex('rgb(255 0 0 / 50%)')).toBe('#ff8080');
    expect(toHex('rgb(1, 2, 3)')).toBe('#010203');
    expect(toHex('rgba(0, 0, 0, 0)')).toBeNull();
  });
  it('a right-to-left list puts its marker on the right (T100-2)', () => {
    expect(markerX('rtl', 100, 400, 10, 12)).toBeGreaterThan(400);
    expect(markerX('ltr', 100, 400, 10, 12)).toBeLessThan(100);
  });
});

describe('tables by the grid', () => {
  const table = (html: string) => { document.body.innerHTML = `<div contenteditable="true"><table>${html}</table></div>`; return document.querySelector('table')!; };
  const caret = (td: Element) => { const r = document.createRange(); r.selectNodeContents(td); r.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); };
  const grid = (t: HTMLTableElement) => [...t.rows].map(r => [...r.cells].map(c => `${c.textContent || '_'}${c.colSpan > 1 ? `>${c.colSpan}` : ''}${c.rowSpan > 1 ? `v${c.rowSpan}` : ''}`).join(' '));
  it('a row below the top of a row-spanning cell gets one blank less, and the cell grows over it (T124-1)', () => {
    const t = table('<tr><td rowspan="2">A</td><td>B</td><td>C</td></tr><tr><td>D</td><td>E</td></tr>');
    caret(t.rows[0].cells[1]); insertRow('below');
    expect(grid(t)).toEqual(['Av3 B C', '_ _', 'D E']);
  });
  it('insert and delete column go by grid column, not cell index (T101-2)', () => {
    let t = table('<tr><td colspan="2">A</td><td>B</td></tr><tr><td>C</td><td>D</td><td>E</td></tr>');
    caret(t.rows[0].cells[1]); insertCol('left');
    expect(grid(t)).toEqual(['A>2 _ B', 'C D _ E']);
    t = table('<tr><td colspan="2">A</td><td>B</td></tr><tr><td>C</td><td>D</td><td>E</td></tr>');
    caret(t.rows[0].cells[1]); deleteCol();
    expect(grid(t)).toEqual(['A>2', 'C D']);
    t = table('<tr><td colspan="2">A</td><td>B</td></tr><tr><td>C</td><td>D</td><td>E</td></tr>');
    caret(t.rows[0].cells[0]); deleteCol();
    expect(grid(t)).toEqual(['A B', 'D E']);
  });
});

describe('code editor (T1-4)', () => {
  it('opening another file asks before unsaved changes are lost, and keeps them on no', async () => {
    document.body.innerHTML = '';
    const { openCode } = await import('../src/code/editor');
    await openCode({ name: 'a.txt', bytes: new TextEncoder().encode('one') });
    const ta = document.querySelector('.codeview textarea') as HTMLTextAreaElement;
    ta.value = 'one changed'; ta.dispatchEvent(new Event('input'));
    await openCode({ name: 'b.txt', bytes: new TextEncoder().encode('two') });
    expect(asked.length).toBe(1);
    expect(document.querySelectorAll('.codeview').length).toBe(1);
    expect((document.querySelector('.codeview textarea') as HTMLTextAreaElement).value).toBe('one changed');
  });
});

describe('Format on markup (T100-4)', () => {
  it('a <pre> keeps its spaces and a space-only span keeps its space, again on a second run', async () => {
    const { formatCode } = await import('../src/text/code');
    const once = await formatCode('<div><pre>    four\n      six</pre><span> </span><b>a</b> <i>b</i></div>', 'html');
    expect(once).toContain('<pre>    four\n      six</pre>');
    expect(once).toContain('<span> </span>');
    expect(once).toContain('</b> <i>');
    expect(await formatCode(once, 'html')).toBe(once);
  });
});
