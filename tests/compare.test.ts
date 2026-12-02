// @vitest-environment happy-dom
// Universal Compare: every format becomes plain lines in a stable order, and a change shows as a changed line.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { canonicalLines, drawingLines } from '../src/inspect/canonical';
import { lineRows, tally } from '../src/inspect/linediff';
import { emptyPage } from '../src/draw/model';

const F = (p: string) => new Uint8Array(fs.readFileSync(`tests/fixtures/${p}`));

describe('Universal Compare', () => {
  it('writes each format out as readable lines', async () => {
    expect((await canonicalLines('a.camt', F('medium/statement.camt')))!).toContain('2026-11-03 | Rent & parking | -750.45 | 2026-11-03 | Example Rentals | R2');
    expect((await canonicalLines('a.graphml', F('medium/ring.graphml')))!).toContain('edge "P-1" – "PE-2 Nepean" "10G"');
    expect((await canonicalLines('a.ged', F('medium/family.ged')))!.some(l => l.startsWith('person Sami Rahman'))).toBe(true);
    expect((await canonicalLines('a.psd', F('medium/poster.psd')))![0]).toMatch(/^size \d+ × \d+$/);
    const dcm = (await canonicalLines('a.dcm', F('medium/gradient.dcm')))!;
    expect(dcm.some(l => l.includes('(patient detail, hidden; token '))).toBe(true);
    // the same file gives the same tokens, so an unchanged patient field compares as unchanged
    expect(await canonicalLines('a.dcm', F('medium/gradient.dcm'))).toEqual(dcm);
    expect((await canonicalLines('a.cbz', F('medium/strip.cbz')))!).toHaveLength(4);
    expect((await canonicalLines('a.vsdx', F('drawings/core-design.vsdx')))!.some(l => / link /.test(l))).toBe(true);
    expect(await canonicalLines('notes.txt', new TextEncoder().encode('a\nb'))).toBeNull();
  });
  it('compares drawings by what they say, not where things sit', () => {
    const a = emptyPage(), b = emptyPage();
    a.boxes.push({ id: '1', text: 'PE-1', shape: 'router', x: 0, y: 0, w: 80, h: 30 }, { id: '2', text: 'P-1', shape: 'router', x: 200, y: 0, w: 80, h: 30 });
    a.links.push({ id: 'L', a: '1', b: '2', label: '10G' });
    b.boxes.push({ ...a.boxes[1], x: 500 }, { ...a.boxes[0], y: 300 });   /* moved, listed in another order */
    b.links.push({ id: 'L2', a: '1', b: '2', label: '100G' });             /* the link speed changed */
    const t = tally(lineRows(drawingLines(a), drawingLines(b), {}));
    expect(t.changed + t.added + t.removed).toBe(1);
    // asked for, the two moved boxes count too
    const p = tally(lineRows(drawingLines(a, '', true), drawingLines(b, '', true), {}));
    expect(p.changed + p.added + p.removed).toBe(3);
  });
  it('says what it cut short', async () => {
    const { canonical } = await import('../src/inspect/canonical');
    const { writeXlsx, newSheet, key } = await import('../src/office/sheet-io');
    const s = newSheet('Notes');
    s.cells.set(key(0, 0), 'x'.repeat(500)); s.cells.set(key(1, 0), 'short');
    const c = (await canonical('notes.xlsx', writeXlsx([s], 'Notes')))!;
    expect(c.cut.join()).toMatch(/1 long value is compared by the first 300 characters/);
    const ok = (await canonical('ok.xlsx', writeXlsx([newSheet('A')], 'A')))!;
    expect(ok.cut).toEqual([]);
  });
});

describe('Comparison report', () => {
  it('lists only the changed lines, escaped, per file', async () => {
    const { compareReport } = await import('../src/inspect/cmp-report');
    const html = compareReport([{ name: 'a.cfg', lines: ['x', 'mtu 1500', 'y'] }, { name: 'b.cfg', lines: ['x', 'mtu 9000', 'y', '<new>'] }, { name: 'c.cfg', lines: ['x', 'mtu 1500', 'y'] }], 0, {});
    expect(html).toContain('<del>1500</del>');
    expect(html).toContain('<ins>9000</ins>');
    expect(html).toContain('&lt;new&gt;');
    expect(html).toContain('1 changed, 1 added');
    expect(html).toContain('Same as the base');
    expect(html).toContain('dir="ltr"');
  });
  it('reads right to left in Arabic, with the line numbers and headings on the mirrored sides', async () => {
    const { compareReport } = await import('../src/inspect/cmp-report');
    const { useTable } = await import('../src/i18n/i18n');
    useTable('ar', {});
    try {
      const html = compareReport([{ name: 'a.cfg', lines: ['x'] }, { name: 'b.cfg', lines: ['y'] }], 0, {});
      expect(html).toContain('dir="rtl"');
      expect(html).toContain('th{text-align:start');
      expect(html).toContain('td.n{width:44px;color:#8A919E;text-align:end}');
      expect(html).not.toMatch(/text-align:(left|right)/);
    } finally { useTable('en', {}); }
  });
  it('the compare and packet views use sides that mirror', () => {
    const css = fs.readFileSync('src/ui/workspaces.css', 'utf8');
    for (const sel of ['.lhead > .lname, .lright {', '.lright {', '.lrow .ln {', '.lrow .lt:nth-of-type(2) {', '.prow > span:nth-child(1)', '.report .rbarcell i {']) {
      const rule = css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
      expect(rule, sel).not.toMatch(/(^|[\s;{])(left|right|padding-left|padding-right|border-left|border-right):|text-align: (left|right)/);
    }
    expect(css).toMatch(/\.ltable \{[^}]*"Noto Sans Arabic"/);
  });
});
