import { describe, it, expect } from 'vitest';
import { parse, evaluate, compute, show } from '../src/apps/runtime.js';
import type { App } from '../src/apps/runtime.js';

const ev = (s: string, scope: Record<string, unknown> = {}) => evaluate(parse(s), scope);

describe('App Builder: formulas', () => {
  it('reads arithmetic as Excel does', () => {
    expect(ev('=1+2*3')).toBe(7);
    expect(ev('-2^2')).toBe(4);
    expect(ev('2^3^2')).toBe(64);
    expect(ev('10%')).toBe(0.1);
    expect(ev('"a" & 1 + 1')).toBe('a2');
    expect(ev('IF(qty > 3, "many", "few")', { qty: 5 })).toBe('many');
    expect(ev('ROUND(PMT(0.05/12, 60, 20000), 2)')).toBe(-377.42);
    expect(ev('SUM(items.total) * (1 - disc/100)', { 'items.total': [100, 50], disc: 10 })).toBe(135);
    expect(ev('1/0')).toBe('#ERR');
    expect(ev('nothere + 1')).toBe('#ERR');
    expect(ev('IFERROR(1/0, 0)')).toBe(0);
  });
  it('refuses what is not a formula', () => {
    expect(() => parse('alert(1)')).toThrow();
    expect(() => parse('constructor.constructor("x")()')).toThrow();
    expect(() => parse('1 +')).toThrow();
  });
  it('works a quotation out, formulas in any order', () => {
    const app: App = { id: 'a', name: 'Q', title: 'Quote', blocks: [
      { id: 't', kind: 'result', name: 'total', label: 'Total', formula: '=sub + tax', fmt: 'money' },
      { id: 'i', kind: 'items', name: 'items', cols: [{ name: 'item', kind: 'text' }, { name: 'qty', kind: 'number' }, { name: 'price', kind: 'number' }, { name: 'total', kind: 'formula', formula: '=qty*price' }], rows: [{ item: 'Cable', qty: '4', price: '12' }, { item: 'Router', qty: '1', price: '240' }] },
      { id: 'd', kind: 'slider', name: 'disc', value: 10 },
      { id: 's', kind: 'formula', name: 'sub', formula: '=SUM(items.total)*(1-disc/100)' },
      { id: 'x', kind: 'formula', name: 'tax', formula: '=ROUND(sub*0.13, 2)' },
    ] };
    const r = compute(app, {}, {});
    expect(r.items.items.map(x => x.total)).toEqual([48, 240]);
    expect(r.shown.t).toBeCloseTo(259.2 + 33.7, 5);
    expect(show(r.shown.t, 'money', app)).toBe('$292.90');
    const r2 = compute(app, { disc: '0' }, { items: [{ item: 'A', qty: '2', price: '5' }] });
    expect(r2.shown.t).toBeCloseTo(11.3, 5);
  });
});

describe('App Builder: an app from cells', () => {
  it('turns numbers into inputs and formulas into results, named by their words', async () => {
    const { appFromCells } = await import('../src/apps/from-sheet');
    const cells: Record<string, string> = { '0,0': 'Price', '0,1': '$80', '1,0': 'Discount', '1,1': '20%', '2,0': 'Tax rate', '2,1': '0.13', '3,0': 'Net', '3,1': '=B1*(1-B2)', '4,0': 'You pay', '4,1': '=ROUND(B4*(1+B3),2)', '5,0': 'Odd', '5,1': '=XLOOKUP(B1,A1:A3,B1:B3)' };
    let n = 0;
    const { app, unknown } = appFromCells({ raw: (r, c) => cells[`${r},${c}`] ?? '', range: { r1: 0, c1: 0, r2: 5, c2: 1 }, title: 'Prices' }, () => `b${n++}`);
    expect(app.blocks.filter(b => b.kind === 'number').map(b => [b.name, b.value])).toEqual([['price', '80'], ['discount', 0.2], ['tax_rate', '0.13']]);
    const net = app.blocks.find(b => b.name === 'net')!, pay = app.blocks.find(b => b.name === 'you_pay')!;
    expect(net.kind).toBe('formula'); expect(net.formula).toBe('=price*(1-discount)');
    expect(pay.kind).toBe('result'); expect(pay.formula).toBe('=ROUND(net*(1+tax_rate),2)');
    expect(unknown).toEqual(['XLOOKUP']);
    const { compute } = await import('../src/apps/runtime.js');
    expect(compute(app, {}, {}).shown[pay.id]).toBe(72.32);
  });
});

describe('App Builder: the exported file', () => {
  it('holds the app and opens again', async () => {
    const { appHtml, appFromHtml } = await import('../src/apps/builder');
    const { TEMPLATES } = await import('../src/apps/templates');
    const a = TEMPLATES[0].make(); a.title = 'Quote </script><script>alert(1)</script>';
    const html = await appHtml(a);
    expect(html).toContain('<script type="module">');
    expect(html).not.toContain('</script><script>alert');
    expect(html).not.toMatch(/\beval\(|new Function/);
    const back = appFromHtml(html)!;
    expect(back.title).toBe(a.title);
    expect(back.blocks.map(b => b.kind)).toEqual(a.blocks.map(b => b.kind));
  });
  it('every template works out without an error', async () => {
    const { TEMPLATES } = await import('../src/apps/templates');
    const { compute } = await import('../src/apps/runtime.js');
    for (const tp of TEMPLATES) { const a = tp.make(), r = compute(a, {}, {}); for (const b of a.blocks) if (b.kind === 'result') expect(r.shown[b.id], `${tp.id} ${b.label}`).not.toBe('#ERR'); }
  });
});
