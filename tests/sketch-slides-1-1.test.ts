// @vitest-environment happy-dom
// Links typed on a sketch, two drawn tables, and documents made into slides with nothing lost (PB-NEW-033, 034, 043, 045).
import { describe, it, expect } from 'vitest';
import { linkOf, toWeb } from '../src/draw/sketch-out';
import { recognise, type Piece } from '../src/draw/sketch';
import { emptyPage, uid, type DInk } from '../src/draw/model';
import { outline, slidesFrom, tableSlides } from '../src/office/convert-docs';

describe('sketches', () => {
  it('lets a link go to pages, mail and phones only', () => {
    expect(['about.html', '#top', 'https://x.org', 'www.x.org', 'me@x.org', 'tel:+1613', 'localhost:3000/a', ''].map(linkOf)).toEqual(['about.html', '#top', 'https://x.org', 'https://www.x.org', 'mailto:me@x.org', 'tel:+1613', 'http://localhost:3000/a', '#']);
    expect(['javascript:alert(1)', ' JaVaScRiPt:alert(1)', `java${String.fromCharCode(10)}script:alert(1)`, `${String.fromCharCode(1)}javascript:x`, 'data:text/html,x', 'vbscript:x', 'file:///C:/x'].map(linkOf)).toEqual(Array(7).fill('#'));
    const b: Piece = { id: 'a', kind: 'button', x: 0, y: 0, w: 100, h: 30, text: 'Go', href: 'javascript:alert(1)', from: ['a'] };
    expect(toWeb([b], s => s)).not.toContain('javascript:');
  });
  it('reads two grids drawn apart as two tables', () => {
    const line = (id: string, a: [number, number], b: [number, number]): DInk => ({ id, kind: 'pen', col: '#000', pts: Array.from({ length: 9 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, 2]) } as DInk);
    const gridAt = (k: string, x: number, y: number) => [0, 40, 80].flatMap((d, i) => [line(`${k}h${i}`, [x, y + d], [x + 200, y + d]), line(`${k}v${i}`, [x + d * 2.5, y], [x + d * 2.5, y + 80])]);
    const got = recognise({ ...emptyPage(), ink: [...gridAt('a', 50, 50), ...gridAt('b', 50, 300)] }).filter(p => p.kind === 'table');
    expect(got.map(t => [t.y, t.h, t.rows!.length, t.rows![0].length])).toEqual([[50, 80, 2, 2], [300, 80, 2, 2]]);
  });
});

describe('documents to slides', () => {
  it('keeps the whole of a long point in the notes, and every table', () => {
    const long = `Start ${'word '.repeat(60)}end`.trim();
    const s = slidesFrom(outline(`<h1>T</h1><h2>A</h2><p>${long}</p><table><tr><th colspan="2">H</th></tr>${'<tr><td>1</td><td>2</td></tr>'.repeat(30)}</table>`, 'x'), 'x', () => uid('TF:'));
    expect(s[1].notes[0].text).toBe(long);
    expect(s[1].frames[1].html).toContain('…');
    expect(s.slice(2).map(p => p.tables[0].rows.length)).toEqual([14, 14, 5]);
    expect(s[2].tables[0].rows[0]).toEqual(['H', '']);
    expect(new Set(s.flatMap(p => [...p.frames, ...p.tables, ...p.notes].map(x => x.id))).size).toBe(s.reduce((n, p) => n + p.frames.length + p.tables.length + p.notes.length, 0));
  });
  it('reads a list inside a list as points of its own', () => {
    expect(outline('<ul><li>One<ul><li>Two</li><li>Three</li></ul></li></ul>', 'N')).toEqual([{ title: 'N', points: ['One', 'Two', 'Three'] }]);
  });
  it('puts every row of a table on slides', () => {
    expect(tableSlides('T', Array.from({ length: 40 }, (_, i) => [String(i)]), uid).flatMap(p => p.tables[0].rows.slice(1))).toHaveLength(39);
    expect(tableSlides('T', [['only']], uid)).toHaveLength(1);
  });
});
