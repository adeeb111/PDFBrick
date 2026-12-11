// @vitest-environment happy-dom
// Round-3 backlog, formats group: SPSS reading (T105-4, T42-5, T88-3) and the Variables sheet (T41-5).
import { describe, it, expect, vi } from 'vitest';
import { readSav } from '../src/formats/stats';

const opened: { book: { cells: Map<string, string>; styles: Map<string, { fmt?: string }> }[] }[] = [];
vi.mock('../src/app/state', () => ({ state: { prefs: { packResearch: 'on' } }, renderer: {}, controller: { list: () => [] }, refresh: () => {} }));
vi.mock('../src/office/sheet', () => ({ openSheet: (_f: unknown, wb: never) => { opened.push(wb); } }));

/** A small SPSS file: numeric variables (name, print format type, label), little-endian, optional bytecode. */
function sav(vars: { name: string; fmt: number; label?: string }[], ncases: number, data: Uint8Array, compression = 0) {
  const parts: number[] = [];
  const head = new Uint8Array(176), hd = new DataView(head.buffer);
  head.set([...'$FL2'].map(c => c.charCodeAt(0)), 0);
  hd.setInt32(64, 2, true); hd.setInt32(68, vars.length, true); hd.setInt32(72, compression, true);
  hd.setInt32(80, ncases, true); hd.setFloat64(84, 100, true);
  head.fill(32, 109, 173);
  parts.push(...head);
  for (const v of vars) {
    const lab = v.label ? new TextEncoder().encode(v.label) : null;
    const pad = lab ? (lab.length + 3) & ~3 : 0;
    const r = new Uint8Array(32 + (lab ? 4 + pad : 0)), rd = new DataView(r.buffer);
    rd.setInt32(0, 2, true); rd.setInt32(4, 0, true); rd.setInt32(8, lab ? 1 : 0, true); rd.setInt32(12, 0, true);
    rd.setInt32(16, (v.fmt << 16) | (8 << 8), true); rd.setInt32(20, (v.fmt << 16) | (8 << 8), true);
    r.fill(32, 24, 32); r.set([...v.name].map(c => c.charCodeAt(0)), 24);
    if (lab) { rd.setInt32(32, lab.length, true); r.set(lab, 36); }
    parts.push(...r);
  }
  const end = new Uint8Array(8), ed = new DataView(end.buffer); ed.setInt32(0, 999, true);
  parts.push(...end, ...data);
  return new Uint8Array(parts);
}
const f64 = (...xs: number[]) => { const b = new Uint8Array(xs.length * 8), d = new DataView(b.buffer); xs.forEach((x, i) => d.setFloat64(i * 8, x, true)); return b; };

describe('SPSS times (T88-3)', () => {
  it('shows TIME, DTIME and MTIME as times, not second counts', () => {
    const d = readSav(sav([{ name: 'T', fmt: 21 }, { name: 'D', fmt: 25 }, { name: 'M', fmt: 40 }], 1, f64(45296, 90061, 754)));
    expect(d.rows[1]).toEqual(['12:34:56', '1 01:01:01', '12:34']);
    expect(d.vars.map(v => v.type)).toEqual(['time', 'time', 'time']);
  });
  it('keeps plain numbers and dates as they were', () => {
    const d = readSav(sav([{ name: 'N', fmt: 5 }], 1, f64(45296)));
    expect(d.rows[1]).toEqual(['45296']);
  });
});

describe('SPSS files cut short', () => {
  it('a bytecode 253 slot cut short ends the cases instead of refusing the file (T105-4)', () => {
    /* one numeric variable, bytecode: case 1 is code 101 (= 1), case 2 is a 253 slot with only 2 bytes after it */
    const data = new Uint8Array([101, 253, 0, 0, 0, 0, 0, 0, 1, 2]);
    const d = readSav(sav([{ name: 'X', fmt: 5 }], 2, data, 1));
    expect(d.rows.slice(1)).toEqual([['1']]);
    expect(d.cut).toBe(true);
  });
  it('a file with no case count that ends part-way through a case says so (T42-5)', () => {
    const whole = readSav(sav([{ name: 'A', fmt: 5 }, { name: 'B', fmt: 5 }], -1, f64(1, 2, 3, 4)));
    expect(whole.rows.length).toBe(3);
    expect(whole.partial).toBe(false);
    const cut = readSav(sav([{ name: 'A', fmt: 5 }, { name: 'B', fmt: 5 }], -1, f64(1, 2, 3)));
    expect(cut.rows.length).toBe(2);
    expect(cut.partial).toBe(true);
  });
});

describe('the Variables sheet (T41-5)', () => {
  it('marks a label that starts with = as text, as the Data sheet does', async () => {
    vi.stubGlobal('Worker', undefined);
    const { openSpecial } = await import('../src/formats/open');
    const ok = await openSpecial({ name: 'labels.sav', bytes: sav([{ name: 'X', fmt: 5, label: '=1+1' }], 1, f64(7)) });
    const { passports } = await import('../src/formats/passport');
    expect(passports().at(-1)?.failed).toBeFalsy();
    expect(ok).toBe(true);
    const vars = opened.at(-1)!.book[1];
    const key = [...vars.cells].find(([, v]) => v === '=1+1')![0];
    expect(vars.styles.get(key)?.fmt).toBe('text');
  });
});
