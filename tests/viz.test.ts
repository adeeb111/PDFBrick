import { describe, it, expect } from 'vitest';
import { columns, recommend, guessFields, complete, dayOf } from '../src/viz/data';
import { vizSvg, squarify, quartiles } from '../src/viz/render';
import { atlas, equalEarth, mapFor } from '../src/viz/geo';
import fs from 'fs';

const flows = [['From', 'To', 'Amount'], ['Salary', 'Budget', '5000'], ['Side job', 'Budget', '800'], ['Budget', 'Rent', '2100'], ['Budget', 'Food', '900'], ['Budget', 'Savings', '1500'], ['Budget', 'Other', '1300']];
const tasks = [['Task', 'Start', 'End', 'Team'], ['Design', '2026-11-02', '2026-11-20', 'UX'], ['Build', '2026-11-16', '2026-12-18', 'Dev'], ['Test', '2026-12-10', '2027-01-08', 'QA'], ['Launch', '2027-01-12', '', 'All']];
const sales = [['Country', 'Sales'], ['Canada', '1200'], ['United States', '3400'], ['France', '800'], ['Bangladesh', '450'], ['UK', '600'], ['Atlantis', '9']];
const provs = [['Province', 'People'], ['Ontario', '15.9'], ['QC', '9.0'], ['British Columbia', '5.7'], ['Alberta', '4.8'], ['Nova Scotia', '1.1']];

describe('Visualization Studio: reading data', () => {
  it('knows numbers, dates and words in columns', () => {
    expect(columns(tasks).map(c => c.kind)).toEqual(['text', 'date', 'date', 'text']);
    expect(columns(flows).map(c => c.kind)).toEqual(['text', 'text', 'number']);
    expect(dayOf('2026-11') ).toBe(dayOf('2026-11-01'));
  });
  it('offers the kinds that fit, first', async () => {
    const [A, C, U] = await Promise.all([atlas('world'), atlas('canada'), atlas('us')]);
    const { mapKindOf } = await import('../src/viz/geo');
    const place = (n: string[]) => mapKindOf(n, A, C, U);
    expect(recommend(flows, place)[0].kind).toBe('sankey');
    expect(recommend(tasks, place)[0].kind).toBe('gantt');
    expect(recommend(sales, place)[0].kind).toBe('worldmap');
    expect(recommend(provs, place)[0].kind).toBe('canadamap');
    expect(await mapFor(['Texas', 'NY', 'California', 'Ohio'])).toBe('usmap');
    expect(await mapFor(['France', 'Germany', 'Spain', 'Italy', 'Poland'])).toBe('euromap');
    expect(await mapFor(['Saudi Arabia', 'UAE', 'Qatar', 'Iran', 'Iraq', 'Jordan'])).toBe('mideast');
    expect(await mapFor(['Brazil', 'Chile', 'Argentina', 'Peru'])).toBe('samap');
    expect(await mapFor(['Nigeria', 'Kenya', 'Egypt', 'South Africa'])).toBe('africamap');
    expect(await mapFor(['Bangladesh', 'India', 'China', 'Japan'])).toBe('asiamap');
    expect(await mapFor(['ON', 'QC', 'BC'])).toBe('canadamap');
    expect(await mapFor(['Dhaka', 'Chattogram', 'Sylhet', 'Khulna'])).toBe('bdmap');
    expect(await mapFor(['Guangdong', '四川', 'Beijing', 'Zhejiang'])).toBe('chinamap');
    expect(await mapFor(['Mexico', 'Brazil', 'Colombia', 'Cuba', 'Argentina'])).toBe('latammap');
    expect(await mapFor(['Kerala', 'Tamil Nadu', 'Maharashtra', 'West Bengal', 'Delhi'])).toBe('indiamap');
    const g = guessFields('gantt', columns(tasks));
    expect(g).toEqual({ label: 0, start: 1, end: 2, group: 3 });
    expect(complete('sankey', { from: 0, to: 1, value: -1 })).toBe(false);
  });
});

describe('Visualization Studio: drawing', () => {
  it('draws a sankey with every step and its total', async () => {
    const d = await vizSvg('sankey', flows, { from: 0, to: 1, value: 2 }, 'Money', 640, 400);
    expect(d.svg).toContain('Budget 5.8k'.replace('5.8k', (5800).toLocaleString()));
    expect((d.svg.match(/<path /g) ?? []).length).toBe(6);
    expect(d.notes).toEqual([]);
  });
  it('leaves out a loop and says so', async () => {
    const d = await vizSvg('sankey', [...flows, ['Savings', 'Budget', '100']], { from: 0, to: 1, value: 2 }, '', 640, 400);
    expect(d.notes.join(' ')).toMatch(/1 flow back/);
  });
  it('draws a gantt with a milestone and today', async () => {
    const d = await vizSvg('gantt', tasks, { label: 0, start: 1, end: 2, group: 3 }, '', 800, 300, { today: '2026-12-07' });
    expect((d.svg.match(/<rect x/g) ?? []).length).toBe(3);
    expect(d.svg).toContain('stroke-dasharray');
    expect(d.svg).toMatch(/<path d="M[^"]+Z" fill/);
  });
  it('colours countries and lists the places it cannot find', async () => {
    const d = await vizSvg('worldmap', sales, { place: 0, value: 1 }, '', 800, 420);
    expect(d.notes.join(' ')).toContain('Atlantis');
    expect(d.svg).toContain('Bangladesh: 450');
    const ca = await vizSvg('canadamap', provs, { place: 0, value: 1 }, '', 700, 520);
    expect(ca.svg).toContain('ON 15.9');
    expect(ca.svg).toContain('QC 9');
    const us = await vizSvg('usmap', [['State', 'Sales'], ['Texas', '30'], ['NY', '20'], ['Alaska', '5'], ['Hawaii', '2']], { place: 0, value: 1 }, '', 800, 480);
    expect(us.svg).toContain('TX 30'); expect(us.svg).toContain('AK 5'); expect(us.notes).toEqual([]);
    const bd = await vizSvg('bdmap', [['Division', 'Sales'], ['Dhaka', '30'], ['Chattogram', '20'], ['ময়মনসিংহ', '5']], { place: 0, value: 1 }, '', 500, 600);
    expect(bd.svg).toContain('Dhaka 35'); expect(bd.notes.join(' ')).toContain('Mymensingh');
    const ind = await vizSvg('indiamap', [['State', 'Sales'], ['Kerala', '30'], ['Gujarat', '20']], { place: 0, value: 1 }, '', 600, 600);
    expect(ind.svg).toContain('KL 30'); expect(ind.svg).toContain('GJ 20');
    const eu = await vizSvg('euromap', [['Country', 'Sales'], ['France', '30'], ['Germany', '20']], { place: 0, value: 1 }, '', 700, 520);
    expect(eu.svg).toContain('clip-path'); expect(eu.svg).toContain('France: 30');
  });
  it('draws the other kinds without error', async () => {
    const ev = [['Date', 'What', 'Amount', 'Group'], ...Array.from({ length: 40 }, (_, i) => [`2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + i).padStart(2, '0').slice(-2).replace(/^(3[2-9]|[4-9]\d)$/, '15')}`, `Event ${i}`, String(10 + ((i * 37) % 50)), i % 3 ? 'A' : 'B'])];
    for (const [k, f] of [['timeline', { date: 0, label: 1 }], ['calendar', { date: 0, value: 2 }], ['heatmap', { row: 3, col: 1, value: 2 }], ['box', { group: 3, value: 2 }], ['errorbar', { label: 1, value: 2, error: 2 }], ['treemap', { label: 1, value: 2, group: 3 }], ['network', { from: 1, to: 3, value: -1 }], ['bar', { label: 1, values: [2] }]] as const) {
      const d = await vizSvg(k, ev, f as never, k, 600, 360, { log: k === 'box' });
      expect(d.svg.startsWith('<svg'), k).toBe(true);
      expect(d.svg, k).not.toContain('NaN');
    }
  });
});

describe('Visualization Studio: the geometry', () => {
  it('squarifies boxes that fill the space', () => {
    const bs = squarify([6, 6, 4, 3, 2, 2, 1], { x: 0, y: 0, w: 600, h: 400 });
    expect(bs.reduce((s, b) => s + b.w * b.h, 0)).toBeCloseTo(240000, 0);
    expect(Math.max(...bs.map(b => Math.max(b.w / b.h, b.h / b.w)))).toBeLessThan(3);
  });
  it('quartiles as Excel', () => {
    expect(quartiles([1, 2, 3, 4, 5, 6, 7, 8, 100])).toMatchObject({ q1: 3, med: 5, q3: 7, out: [100] });
  });
  it('projects the poles and the meridian', () => {
    expect(equalEarth(0, 0)).toEqual([0, -0]);
    expect(equalEarth(180, 0)[0]).toBeCloseTo(2.7066, 3);
  });
  it('keeps its map files small', () => {
    expect(fs.statSync('src/viz/geo-world.json').size).toBeLessThan(130_000);
    expect(fs.statSync('src/viz/geo-canada.json').size).toBeLessThan(40_000);
    expect(fs.statSync('src/viz/geo-us.json').size).toBeLessThan(50_000);
    expect(fs.statSync('src/viz/geo-india.json').size).toBeLessThan(50_000);
    expect(fs.statSync('src/viz/geo-bangladesh.json').size).toBeLessThan(20_000);
    expect(fs.statSync('src/viz/geo-china.json').size).toBeLessThan(55_000);
    expect(fs.statSync('src/viz/geo-detail.json').size).toBeLessThan(280_000);
  });
});
