// @vitest-environment happy-dom
// The new templates: every drawing template is whole (links join boxes that exist, all positions are numbers), and
// every sheet template's formulas work out with no errors.
import { describe, it, expect, vi } from 'vitest';
import { TEMPLATES as DRAW, template } from '../src/draw/features';

const opened: { name: string; book: import('../src/office/sheet-io').Sheet[] }[] = [];
vi.mock('../src/office/sheet', () => ({ openSheet: (_f: unknown, wb: { name: string; book: never[] }) => { opened.push(wb); } }));
vi.mock('../src/app/dom', () => ({ toast: () => undefined, esc: (s: string) => s }));
vi.mock('../src/office/newfile', () => ({ newDocument: async () => undefined, newPresentation: async () => undefined }));

describe('drawing templates', () => {
  it('each one is whole', () => {
    expect(DRAW.length).toBe(27);
    expect(new Set(DRAW.map(t => t.id)).size).toBe(DRAW.length);
    for (const t of DRAW) {
      const p = template(t.id, 400, 300).page, ids = new Set(p.boxes.map(b => b.id));
      expect(p.boxes.length, t.id).toBeGreaterThan(2);
      expect(p.boxes.every(b => [b.x, b.y, b.w, b.h].every(Number.isFinite)), t.id).toBe(true);
      expect(p.links.every(l => ids.has(l.a) && ids.has(l.b)), t.id).toBe(true);
    }
  });
});

describe('document templates', () => {
  it('sheet templates work out with no errors', async () => {
    const { useTemplate, TEMPLATES } = await import('../src/office/templates');
    const { Calc, show } = await import('../src/office/formula');
    const { key, unkey, formulaCells } = await import('../src/office/sheet-io');
    for (const t of TEMPLATES.filter(x => x.where === 'Sheets' && x.id !== 'dashboard')) {
      opened.length = 0;
      await useTemplate(t.id);
      const book = opened[0].book, s = book[0];
      const calc = new Calc({ raw: (n, r, c) => book.find(b => b.name === n)?.cells.get(key(r, c)) ?? '', sheets: () => book.map(b => b.name), formulas: n => formulaCells(book.find(b => b.name === n)) });
      const bad = [...s.cells].filter(([, v]) => v.startsWith('=')).map(([k]) => { const [r, c] = unkey(k); return [k, show(calc.value(s.name, r, c))]; }).filter(([, v]) => String(v).startsWith('#'));
      expect(bad, t.id).toEqual([]);
    }
  });
  it('the timesheet adds up hours and pay', async () => {
    const { useTemplate } = await import('../src/office/templates');
    const { Calc } = await import('../src/office/formula');
    const { key } = await import('../src/office/sheet-io');
    opened.length = 0; await useTemplate('timesheet');
    const s = opened[0].book[0], calc = new Calc({ raw: (_n, r, c) => s.cells.get(key(r, c)) ?? '', sheets: () => [s.name] });
    expect(calc.value(s.name, 12, 4)).toBe(37.5);
    expect(calc.value(s.name, 13, 4)).toBe(937.5);
  });
});
