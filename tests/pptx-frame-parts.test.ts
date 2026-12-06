// @vitest-environment happy-dom
// A slide's text box holding more than text (pictures, charts, tables between lines): every part reaches PowerPoint,
// one below the other.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { slidesToPptx } from '../src/office/pptx-io';
import { readSpec, chartPart } from '../src/office/chart-part';
import { chartSpecFromXml, histogram } from '../src/office/chart';
import { emptyPage } from '../src/draw/model';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const out = (html: string, h = 300) => {
  const z = unzipSync(slidesToPptx([{ ...emptyPage(), frames: [{ id: 'TF:a', x: 50, y: 60, w: 400, h, html }] }], { w: 960, h: 540 }, 'x'));
  return { z, slide: strFromU8(z['ppt/slides/slide1.xml']), charts: Object.keys(z).filter(n => /^ppt\/charts\/chart\d+\.xml$/.test(n)).map(n => strFromU8(z[n])) };
};
const q = (o: unknown) => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const chart = (type: string, data: unknown) => `<img src="${PNG}" data-chart="${q({ type, title: 'T', data })}" style="width:300px">`;
/** Each shape's top and height, in points, in the order written. */
const places = (slide: string) => [...slide.matchAll(/<a:off x="-?\d+" y="(-?\d+)"\/><a:ext cx="\d+" cy="(\d+)"\/>/g)].map(m => ({ y: Number(m[1]) / 12700, h: Number(m[2]) / 12700 }));
const apart = (slide: string) => { const p = places(slide).sort((a, b) => a.y - b.y); for (let i = 1; i < p.length; i++) expect(p[i].y).toBeGreaterThanOrEqual(p[i - 1].y + p[i - 1].h - 0.01); return p; };
const data = { labels: ['A', 'B', 'C', 'D'], series: [{ name: 'S', values: [1, 2, 2, 9] }] };

describe('a text box with more than text in it', () => {
  it('a picture put on a slide is in the PowerPoint file', () => {
    const { z, slide } = out(`<p style="margin:0"><img src="${PNG}" style="width:240px"></p>`);
    expect(Object.keys(z).some(n => n.startsWith('ppt/media/'))).toBe(true);
    expect(slide.match(/<p:pic>/g)).toHaveLength(1);
  });
  it('a chart with words typed beside it stays a chart, and the words stay', () => {
    const { slide, charts } = out(`<p>Before ${chart('bar', data)} after</p><p>Below</p>`);
    expect(charts).toHaveLength(1);
    for (const w of ['Before', 'after', 'Below']) expect(slide).toContain(w);
    apart(slide);
  });
  it('a histogram is written with its bins', () => {
    const { charts } = out(chart('histogram', data));
    expect(charts).toHaveLength(1);
    expect(charts[0]).toContain('<c:gapWidth val="0"/>');
    for (const l of histogram(data).labels) expect(charts[0]).toContain(l);
  });
  it('a chart whose numbers cannot be read goes out as its picture', () => {
    const { slide, charts } = out(`<img src="${PNG}" data-chart="nonsense" style="width:300px">`);
    expect(charts).toHaveLength(0); expect(slide).toContain('<p:pic>');
  });
  it('text, table, text, table: one below the other, nothing over anything', () => {
    const tbl = (w: string) => `<table><tr><td>${w}</td></tr><tr><td>x</td></tr></table>`;
    const { slide } = out(`<p>Intro</p>${tbl('One')}<p>${'After the table '.repeat(20)}</p>${tbl('Two')}${tbl('Three')}`);
    expect(slide.match(/<a:tbl>/g)).toHaveLength(3);
    expect(apart(slide)).toHaveLength(5);
    expect(slide.indexOf('Intro')).toBeLessThan(slide.indexOf('One')); expect(slide.indexOf('One')).toBeLessThan(slide.indexOf('After the'));
  });
  it('a row of large text is as high as its text', () => {
    const { slide } = out('<table><tr><td><span style="font-size:40px">Big</span></td></tr></table>');
    expect(Number(/<a:tr h="(\d+)"/.exec(slide)![1]) / 12700).toBeGreaterThan(45);
  });
});

describe('charts read from PowerPoint', () => {
  const scatter = (ser: [string, (number | string)[], number[]][]) => `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:scatterChart>${ser.map(([n, xs, ys]) => `<c:ser><c:tx><c:v>${n}</c:v></c:tx><c:xVal><c:numLit>${xs.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numLit></c:xVal><c:yVal><c:numLit>${ys.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numLit></c:yVal></c:ser>`).join('')}</c:scatterChart></c:plotArea></c:chart></c:chartSpace>`;
  /** The points of each series of a chart part: x, y. */
  const points = (xml: string) => [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map(m => {
    const of = (tag: string) => new Map([...(new RegExp(`<c:${tag}>([\\s\\S]*?)</c:${tag}>`).exec(m[0])?.[1] ?? '').matchAll(/idx="(\d+)"><c:v>([^<]*)/g)].map(p => [p[1], Number(p[2])]));
    const x = of('xVal'), y = of('yVal'); return [...y].map(([i, v]) => [x.get(i), v]);
  });
  it('a scatter with several series keeps every x and y, through a change here', () => {
    const spec = chartSpecFromXml(scatter([['A', [10, 20], [1, 2]], ['B', [10, 20], [3, 4]]]))!;
    expect(points(chartPart(readSpec(JSON.stringify(spec))!))).toEqual([[[10, 1], [20, 2]], [[10, 3], [20, 4]]]);
  });
  it('series with x values of their own keep them', () => {
    const spec = chartSpecFromXml(scatter([['A', [10, 20], [1, 2]], ['B', [15, 25, 35], [3, 4, 5]]]))!;
    expect(points(chartPart(readSpec(JSON.stringify(spec))!))).toEqual([[[10, 1], [20, 2]], [[15, 3], [25, 4], [35, 5]]]);
  });
  it('its options are read, kept and written again', () => {
    const o = { xTitle: 'Year', yTitle: 'Sales', legend: 'right' as const, labels: true, trend: true, fmt: 'percent' as const };
    const back = chartSpecFromXml(chartPart(readSpec(JSON.stringify({ type: 'bar', title: 'T', data, opts: o }))!))!;
    expect(back.opts).toEqual(o);
  });
  it('a pie holds one series; a ring and a radar stay what they are', () => {
    const two = { labels: ['A'], series: [{ name: 'S', values: [1] }, { name: 'Z', values: [2] }] };
    expect(chartPart({ type: 'pie', title: '', data: two }).match(/<c:ser>/g)).toHaveLength(1);
    for (const k of ['doughnut', 'radar']) {
      const src = `<c:chartSpace xmlns:c="c"><c:chart><c:plotArea><c:${k}Chart><c:ser><c:val><c:numLit><c:pt idx="0"><c:v>4</c:v></c:pt></c:numLit></c:val></c:ser></c:${k}Chart></c:plotArea></c:chart></c:chartSpace>`;
      expect(chartPart(readSpec(JSON.stringify(chartSpecFromXml(src)))!)).toContain(`<c:${k}Chart>`);
    }
  });
});
