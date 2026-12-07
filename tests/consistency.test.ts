// Inspect ▸ Check: totals that do not add up, one kind of date given two ways, and references to pages, tables or
// sections the document does not have.
import { describe, it, expect } from 'vitest';
import { consistency, joinBroken, type CheckPage } from '../src/inspect/consistency';

const page = (paras: (string | [string, true])[] = [], tables: string[][][] = []): CheckPage => ({
  paras: paras.map(p => (Array.isArray(p) ? { text: p[0], heading: true } : { text: p, heading: false })), tables,
});

describe('Check', () => {
  it('finds a total that is not the sum of its rows, and passes one that is', () => {
    const good = [['Item', 'Cost'], ['Rent', '1,200.00'], ['Power', '80.50'], ['Total', '1,280.50']];
    const bad = [['Item', 'Q1', 'Q2'], ['A', '10', '5'], ['B', '20', '7'], ['Total', '30', '15']];
    const r = consistency([page([], [good, bad])]);
    expect(r.passed.totals).toBe(2);
    expect(r.findings).toEqual([{ id: 'total', level: 'bad', page: 1, label: 'Total', sum: '12', said: '15' }]);
  });

  it('adds subtotals over their own rows and the total over everything else', () => {
    const t = [['North', '10'], ['South', '5'], ['Subtotal', '15'], ['East', '2'], ['West', '3'], ['Subtotal', '5'], ['Grand total', '20']];
    const r = consistency([page([], [t])]);
    expect(r.findings).toEqual([]);
    expect(r.passed.totals).toBe(3);
  });

  it('allows for rounding, and leaves percentages and lone rows alone', () => {
    /* off by what rounding the rows could make: a look, not an error */
    const t = [['A', '33.33', '50%'], ['B', '33.33', '50%'], ['C', '33.33', '10%'], ['Total', '100.00', '100%']];
    expect(consistency([page([], [t])]).findings).toMatchObject([{ id: 'total', level: 'look', sum: '99.99', said: '100.00' }]);
    expect(consistency([page([], [[['A', '10.25'], ['B', '10.25'], ['Total', '20.50']]])]).findings).toEqual([]);
    expect(consistency([page([], [[['A', '7'], ['Total', '9']]])]).findings).toEqual([]);
  });

  it('adds up a table that runs over a page break, its header repeated', () => {
    const tables = joinBroken([
      { tables: [{ rows: [['Item', 'Cost'], ['A', '10'], ['B', '20']], first: false, last: true }] },
      { tables: [{ rows: [['Item', 'Cost'], ['C', '30'], ['Total', '64']], first: true, last: false }] },
    ]);
    expect(tables[0][0].length).toBe(5);
    expect(tables[1]).toEqual([]);
    const r = consistency(tables.map(t => page([], t)));
    expect(r.findings[0]).toMatchObject({ id: 'total', level: 'bad', page: 2, sum: '60', said: '64' });
  });

  it('does not join tables of different widths, or ones with something between them', () => {
    const wide = joinBroken([{ tables: [{ rows: [['a', 'b']], first: false, last: true }] }, { tables: [{ rows: [['a', 'b', 'c']], first: true, last: false }] }]);
    expect(wide[1].length).toBe(1);
    const apart = joinBroken([{ tables: [{ rows: [['a', 'b']], first: false, last: false }] }, { tables: [{ rows: [['c', 'd']], first: true, last: false }] }]);
    expect(apart[1].length).toBe(1);
  });

  it('flags the same kind of date given two ways', () => {
    const r = consistency([page(['This agreement is signed on 3 March 2026 by both parties.']), page(['This agreement was signed on March 4, 2026.', 'Effective date: 2026-04-01.'])]);
    expect(r.findings).toEqual([{ id: 'date', level: 'look', page: 1, page2: 2, kind: 'signed', a: '3 March 2026', b: 'March 4, 2026' }]);
    expect(r.passed.dates).toBe(1);
    /* the same day written two ways is the same date */
    expect(consistency([page(['This agreement is signed on 3 March 2026.', 'This agreement is signed on 2026-03-03.'])]).findings).toEqual([]);
    /* dates of other documents, or of each party signing, are not the document's own */
    expect(consistency([page(['This Agreement is dated 1 March 2026. It replaces the Master Agreement dated 1 January 2020.', 'Party A signed on 2 March 2026.', 'Party B signed on 4 March 2026.'])]).findings).toEqual([]);
  });

  it('flags a page past the end, and a table or section the document never has', () => {
    const r = consistency([
      page([['1 Scope', true], 'See page 9 for the prices, and page 2 for the terms.', 'Table 1 Prices', 'As Table 1 and Table 4 show, and Section 1 and Section 7 say.']),
      page([['2 Terms', true]]),
    ]);
    expect(r.findings).toEqual([
      { id: 'page', level: 'bad', page: 1, n: 9, pages: 2 },
      { id: 'label', level: 'look', page: 1, label: 'Table 4' },
      { id: 'label', level: 'look', page: 1, label: 'Section 7' },
    ]);
    /* a document with no annexes of its own may well point to another document's */
    expect(consistency([page(['See Annex B of the main contract.'])]).findings).toEqual([]);
  });

  it('reads a header of years as column names, and skips running balances', () => {
    expect(consistency([page([], [[['', '2023', '2024'], ['A', '10', '20'], ['B', '5', '5'], ['Total', '15', '25']]])]).findings).toEqual([]);
    expect(consistency([page([], [[['Item', 'Amount', 'Balance'], ['A', '10', '10'], ['B', '50', '60'], ['Total', '60', '70']]])]).findings).toEqual([]);
    /* "Sum insured" is a label, not a total */
    expect(consistency([page([], [[['Fee', '5'], ['Tax', '10'], ['Sum insured', '1000']]])]).findings).toEqual([]);
  });

  it('knows totals in every language, and a total label that is not in the first column', () => {
    expect(consistency([page([], [[['أ', '10'], ['ب', '20'], ['المجموع', '31']]])]).findings).toMatchObject([{ said: '31' }]);
    expect(consistency([page([], [[['ক', '১০'], ['খ', '২০'], ['মোট', '৩১']]])]).findings).toMatchObject([{ said: '৩১' }]);
    expect(consistency([page([], [[['甲', '10'], ['乙', '20'], ['合计', '31']]])]).findings).toMatchObject([{ said: '31' }]);
    expect(consistency([page([], [[['1', 'A', '10'], ['2', 'B', '20'], ['3', 'Total', '31']]])]).findings).toMatchObject([{ said: '31' }]);
  });

  it('checks a grand total against every row, after section totals', () => {
    const t = [['North', '10'], ['South', '5'], ['Total North', '15'], ['East', '2'], ['West', '3'], ['Total East', '5'], ['Grand total', '20']];
    expect(consistency([page([], [t])]).findings).toEqual([]);
    expect(consistency([page([], [[...t.slice(0, -1), ['Grand total', '21']]])]).findings).toMatchObject([{ sum: '20', said: '21' }]);
  });

  it('allows for millions written as 2.5M, and writes the sum the document\u2019s way', () => {
    expect(consistency([page([], [[['A', '$1.24M'], ['B', '$1.24M'], ['Total', '$2.5M']]])]).findings).toEqual([]);
    expect(consistency([page([], [[['A', '$1.24M'], ['B', '$1.24M'], ['Total', '$2.7M']]])]).findings).toMatchObject([{ level: 'bad', sum: '2.48M' }]);
    expect(consistency([page([], [[['A', '1.234,50'], ['B', '1.000,00'], ['Total', '2.200,00']]])]).findings).toMatchObject([{ level: 'bad', sum: '2.234,50' }]);
    expect(consistency([page([], [[['A', '1,23,456'], ['B', '1,00,000'], ['Total', '2,23,456']]])]).findings).toEqual([]);
  });

  it('shows the page of a joined table\u2019s total, and leaves odd dates alone', () => {
    const tables = joinBroken([{ tables: [{ rows: [['A', '10'], ['B', '20']], first: false, last: true }] }, { tables: [{ rows: [['C', '30'], ['Total', '70']], first: true, last: false }] }]);
    expect(consistency(tables.map(t => page([], t))).findings).toMatchObject([{ id: 'total', page: 2 }]);
    expect(consistency([page(['This Agreement is signed this 3rd day of March, 2026.', 'This Agreement is signed on 4 March 2026.'])]).findings).toMatchObject([{ id: 'date', a: '3rd day of March, 2026' }]);
    expect(consistency([page(['Signed on 31 February 2026.', 'Signed on 12345 Jan 2026.', 'See page 0.'])]).findings).toEqual([]);
  });

  it('leaves "Total tax", averages and balances alone, and checks the real total after them', () => {
    const inv = [['Item', 'Amount'], ['A', '1,000.00'], ['B', '240.00'], ['Subtotal', '1,240.00'], ['Total tax', '161.20'], ['Total', '1,401.20']];
    expect(consistency([page([], [inv])]).findings).toEqual([]);
    expect(consistency([page([], [[...inv.slice(0, -1), ['Total', '1,500.00']]])]).findings).toMatchObject([{ said: '1,500.00', sum: '1,401.20' }]);
    expect(consistency([page([], [[['1 Overview', '3'], ['2 Finances', '5'], ['3 Outlook', '9'], ['Total pages', '12']]])]).findings).toEqual([]);
    expect(consistency([page([], [[['Jan', '10'], ['Feb', '20'], ['Average', '15'], ['Total', '30']]])]).findings).toEqual([]);
    /* a column headed Price is added up like any other; whole numbers are wrong by any amount */
    expect(consistency([page([], [[['Item', 'Qty', 'Price'], ['A', '2', '1,000.00'], ['B', '1', '240.00'], ['Total', '', '9,999.00']]])]).findings).toMatchObject([{ level: 'bad' }]);
    expect(consistency([page([], [[...Array.from({ length: 40 }, (_, i) => [`r${i}`, '100']), ['Total', '4,020']]])]).findings).toMatchObject([{ level: 'bad' }]);
  });

  it('reads references at the end of a sentence, headings in capitals, and leaves other documents\u2019 alone', () => {
    const r = consistency([page(['Table 1 Prices', 'ANNEX B Terms', 'Annex A Prices', 'See Annex B and Table 4.', 'Rights under Section 230 of the Communications Act.', 'On page 14 of the Master Agreement.', [`1 Scope`, true], 'As section 1 says, and section 9.'])]);
    expect(r.findings.map(f => (f.id === 'label' ? f.label : f.id))).toEqual(['Table 4', 'Section 9']);
  });

  it('counts a reference to a section by its subsections', () => {
    expect(consistency([page([['4.1 Fees', true], 'Section 4 covers payment.'])]).findings).toEqual([]);
  });
});
