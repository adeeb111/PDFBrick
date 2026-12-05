// @vitest-environment happy-dom
// PowerPoint charts read in as charts that can be changed: PowerPoint's own kept (and moved) while unchanged, written
// again from the new numbers when changed, gone when deleted.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { readSpec } from '../src/office/chart-part';
import { parseSafeXml } from '../src/formats/zip';
import { sanitizePage, type DPage, type DFrame } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const s = (b: Uint8Array, n: string) => { const z = unzipSync(b); return z[n] ? strFromU8(z[n]) : ''; };
/** Saves as Slides does (saveas.ts): unchanged charts left to the merge, with where they now are. */
const save = (o: Uint8Array, pages: DPage[], changed: boolean[]) => {
  const kept = (p: DPage, f: DFrame) => !!p.slide && !!f.src?.startsWith('ppt/charts/') && !f.mEdit && !!p.charts?.includes(f.src);
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP)/.test(x.id));
  const plain = pages.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(f => !kept(p, f)), boxes: own(p.boxes), ink: own(p.ink) }));
  return mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), pages.map((p, i) => ({ slide: p.slide, changed: changed[i], charts: (p.charts ?? []).map(part => { const f = p.frames.find(x => x.src === part && kept(p, x)); return { part, ...(f ? { box: [f.x, f.y, f.w, f.h] as [number, number, number, number] } : {}) }; }) })));
};
const chartOf = (pages: DPage[]) => { const i = pages.findIndex(p => p.charts?.length); return { i, f: pages[i].frames.find(f => f.src === pages[i].charts![0])! }; };
const graphicCharts = (b: Uint8Array, part: string) => (s(b, part).match(/<c:chart\b/g) ?? []).length;

describe('a PowerPoint chart', () => {
  it('is read as a chart that can be changed: its numbers with its picture', () => {
    const { slides } = pptxToSlides(load('review-deck.pptx')), { i, f } = chartOf(slides);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(f.src).toMatch(/^ppt\/charts\/chart\d+\.xml$/);
    expect(f.id.startsWith('KP')).toBe(false); expect(f.lock).toBeFalsy();
    const json = /data-chart="([^"]*)"/.exec(f.html)![1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const spec = readSpec(json)!;
    expect(spec.data.series.length).toBeGreaterThan(0);
    /* no picture of it left behind as well */
    expect(slides[i].pics.some(p => p.id.startsWith('KP'))).toBe(false);
  });
  it('unchanged on a changed slide: PowerPoint\'s own kept, moved to where it is now', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o), { i, f } = chartOf(slides);
    const orig = s(o, slides[i].slide!);
    f.x += 36;
    const m = save(o, slides, slides.map((_, k) => k === i));
    const out = s(m, slides[i].slide!);
    expect(graphicCharts(m, slides[i].slide!)).toBe(1);
    expect(out).toContain(`<a:off x="${Math.round(f.x * 12700)}"`);
    /* its own chart part, as it was */
    const rid = /<c:chart\b[^>]*r:id="([^"]+)"/.exec(out)![1], rel = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`).exec(s(m, slides[i].slide!.replace('slides/', 'slides/_rels/') + '.rels'))!;
    expect(rel[1]).toContain(f.src!.split('/').pop());
    expect(orig).toContain('<c:chart');
    expect(() => parseSafeXml(out)).not.toThrow();
  });
  it('changed here: written again from the new numbers, the old one gone', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o), { i, f } = chartOf(slides);
    const spec = { type: 'pie', title: 'Share', data: { labels: ['North', 'South'], series: [{ name: 'Sales', values: [3, 7] }] } };
    f.html = `<p style="margin:0"><img src="data:image/png;base64,AAAA" data-chart="${JSON.stringify(spec).replace(/"/g, '&quot;')}"></p>`; f.mEdit = true;
    const m = save(o, slides, slides.map((_, k) => k === i));
    expect(graphicCharts(m, slides[i].slide!)).toBe(1);
    const parts = Object.keys(unzipSync(m)).filter(n => /^ppt\/charts\/chart\w*\.xml$/.test(n)).map(n => s(m, n));
    expect(parts.some(p => p.includes('<c:pieChart>') && p.includes('North') && p.includes('Share'))).toBe(true);
  });
  it('deleted here: gone from the slide', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o), { i, f } = chartOf(slides);
    slides[i].frames = slides[i].frames.filter(x => x !== f);
    const m = save(o, slides, slides.map((_, k) => k === i));
    expect(graphicCharts(m, slides[i].slide!)).toBe(0);
  });
  it('a slide not changed stays the original\'s own', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o), { i } = chartOf(slides);
    const m = save(o, slides, slides.map(() => false));
    expect(s(m, slides[i].slide!)).toBe(s(o, slides[i].slide!));
  });
  it('a project keeps a chart source and the slide\'s chart list, checked', () => {
    const base = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [] };
    const p = sanitizePage({ ...base, charts: ['ppt/charts/chart2.xml', '../x.xml', 5], frames: [{ id: 'TF:a', x: 0, y: 0, w: 10, h: 10, html: 'x', src: 'ppt/charts/chart2.xml' }] });
    expect(p.charts).toEqual(['ppt/charts/chart2.xml']); expect(p.frames[0].src).toBe('ppt/charts/chart2.xml');
  });
  it('a copy of a chart pasted is the page\'s own: written fresh, the original kept', async () => {
    const { pasteClip, copyItems } = await import('../src/draw/features');
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o), { i, f } = chartOf(slides);
    const [nid] = pasteClip(slides[i], copyItems(slides[i], new Set([f.id])), 200, 0);
    const copy = slides[i].frames.find(x => x.id === nid)!;
    expect(copy.src).toBeUndefined();
    copy.html = copy.html.replace(/src="[^"]+"/, 'src="data:image/png;base64,AAAA"');
    const m = save(o, slides, slides.map((_, k) => k === i));
    expect(graphicCharts(m, slides[i].slide!)).toBe(2);
  });
});
