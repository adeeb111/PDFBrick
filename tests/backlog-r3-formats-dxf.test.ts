// Round-3 backlog, formats group: DXF (T106-1 blank lines, T106-2 text codes, T108-1 huge arc angles, T39-1 ellipse
// arcs through 0, T40-2 3DFACE corners).
import { describe, it, expect } from 'vitest';
import { readDxf, textOf } from '../src/formats/dxf';

const dxf = (...ents: (string | number)[][]) => ['0', 'SECTION', '2', 'ENTITIES', ...ents.flatMap(e => ['0', ...e.map(String)]), '0', 'ENDSEC', '0', 'EOF'].join('\n');
const pts = (d: ReturnType<typeof readDxf>, i = 0) => d.page.ink[i].pts.map(p => [p[0], p[1]]);
const span = (p: number[][]) => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };

describe('DXF', () => {
  it('a blank line at the end or between pairs is passed over (T106-1)', () => {
    const src = dxf(['LINE', 10, 0, 20, 0, 11, 1, 21, 1]);
    expect(readDxf(src + '\n\n').counts.LINE).toBe(1);
    expect(readDxf(src.replace('0\nLINE', '\n0\nLINE')).counts.LINE).toBe(1);
    /* an empty text value stays a value */
    expect(readDxf(dxf(['TEXT', 10, 0, 20, 0, 1, ''], ['LINE', 10, 0, 20, 0, 11, 1, 21, 1])).counts).toMatchObject({ TEXT: 1, LINE: 1 });
  });
  it('underline and overline codes go, and every caret of a stacked fraction turns (T106-2)', () => {
    expect(textOf('A %%u B %%o C')).toBe('A  B  C');
    expect(textOf('X\\S1^2^3;Y')).toBe('X1/2/3Y');
    expect(textOf('%%c10')).toBe('Ø10');
  });
  it('an arc with huge angles draws at most one turn (T108-1)', () => {
    const d = readDxf(dxf(['ARC', 10, 0, 20, 0, 40, 10, 50, 0, 51, 1e6]));
    expect(d.page.ink[0].pts.length).toBeLessThanOrEqual(61);
  });
  it('a partial ellipse whose end is before its start goes round through 0 (T39-1)', () => {
    const rad = (a: number) => (a * Math.PI) / 180;
    const d = readDxf(dxf(['ELLIPSE', 10, 0, 20, 0, 11, 100, 21, 0, 40, 1, 41, rad(300), 42, rad(60)]));
    /* 300° to 60° through 0: x from 50 to 100, y from -86.6 to 86.6 (narrow and tall), not the wide other side */
    const s = span(pts(d));
    expect(s.w / s.h).toBeLessThan(0.4);
  });
  it('a four-cornered 3DFACE is drawn round its edge, not as a bowtie (T40-2)', () => {
    const d = readDxf(dxf(['3DFACE', 10, 0, 20, 0, 11, 10, 21, 0, 12, 10, 22, 10, 13, 0, 23, 10]));
    const p = pts(d);
    /* the third point is the far corner (10,10): top right on the page */
    expect(p[2][0]).toBeCloseTo(p[1][0]);
    expect(p[3][0]).toBeCloseTo(p[0][0]);
    /* SOLID keeps its own order (3 and 4 swapped in the file) */
    const s = pts(readDxf(dxf(['SOLID', 10, 0, 20, 0, 11, 10, 21, 0, 12, 0, 22, 10, 13, 10, 23, 10])));
    expect(s[2][0]).toBeCloseTo(s[1][0]);
  });
});
