// @vitest-environment happy-dom
/* 1.1 Part 5: a PowerPoint file saved back into itself: what PDFBrick does not edit stays. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import type { DPage } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const parts = (b: Uint8Array) => safeUnzip(b);
const s = (p: Record<string, Uint8Array>, n: string) => (p[n] ? strFromU8(p[n]) : '');
const wellFormed = (b: Uint8Array) => { for (const [n, v] of Object.entries(safeUnzip(b))) if (/\.(xml|rels)$/.test(n)) parseSafeXml(strFromU8(v)); };
/** Saves as Slides does: the pages written new, laid into the original, a page changed when `changed` says. */
const save = (o: Uint8Array, pages: DPage[], changed: (p: DPage, i: number) => boolean) => {
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP|CV:bg)/.test(x.id));
  const plain = pages.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) } : p));
  return mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), pages.map((p, i) => ({ slide: p.slide, changed: changed(p, i) })));
};

describe('5a a deck saved back into its own file', () => {
  it('nothing changed: every slide is the original\'s own, masters and layouts stay', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    expect(slides.map(p => p.slide)).toEqual(['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide3.xml']);
    const m = parts(save(o, slides, () => false)), O = parts(o);
    for (const n of Object.keys(O)) if (n !== 'ppt/presentation.xml' && n !== 'ppt/_rels/presentation.xml.rels' && n !== '[Content_Types].xml') expect(s(m, n), n).toBe(s(O, n));
  });
  it('a changed slide: new words, its layout, transition, chart and animations kept', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    const f2 = slides[1].frames.find(f => /Up 80%/.test(f.html))!; f2.html = f2.html.replace('Up 80%', 'Up 90%');
    const f3 = slides[2].frames.find(f => /Hire two/.test(f.html))!; f3.html = f3.html.replace('Hire two people', 'Hire three people');
    const b = save(o, slides, (_p, i) => i > 0); wellFormed(b);
    const m = parts(b), x2 = s(m, 'ppt/slides/slide2.xml'), x3 = s(m, 'ppt/slides/slide3.xml');
    expect(x2).toContain('Up 90%'); expect(x2).toMatch(/<p:graphicFrame>[\s\S]*c:chart/);
    expect(s(m, 'ppt/slides/_rels/slide2.xml.rels')).toMatch(/slideLayout[\s\S]*\/chart"/);
    expect(x3).toContain('Hire three people'); expect(x3).toContain('<p:transition spd="med"><p:fade/></p:transition>'); expect(x3).toContain('<p:timing');
    /* (every shape the animations name is there) */
    for (const [, id] of x3.matchAll(/spid="(\d+)"/g)) expect(x3).toContain(`<p:cNvPr id="${id}"`);
    const ids = [...x2.matchAll(/<p:cNvPr id="(\d+)"/g)].map(q => q[1]);
    expect(new Set(ids).size).toBe(ids.length);
    // slide 1 untouched
    expect(s(m, 'ppt/slides/slide1.xml')).toBe(s(parts(o), 'ppt/slides/slide1.xml'));
  });
  it('slides moved, taken out and added: the list in the new order, the removed one and its notes gone', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    const fresh: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{ id: 'TF:n', x: 40, y: 40, w: 400, h: 60, html: '<p>Brand new</p>' }] };
    const b = save(o, [slides[2], fresh, slides[1]], (p) => !p.slide); wellFormed(b);
    const m = parts(b), pres = s(m, 'ppt/presentation.xml'), rels = s(m, 'ppt/_rels/presentation.xml.rels');
    const order = [...pres.matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map(q => /Target="([^"]+)"/.exec(rels.split('<Relationship ').find(r => r.includes(`Id="${q[1]}"`))!)![1]);
    expect(order[0]).toBe('slides/slide3.xml'); expect(order[2]).toBe('slides/slide2.xml'); expect(order[1]).toMatch(/slides\/slidePB1\.xml/);
    expect(m['ppt/slides/slide1.xml']).toBeUndefined(); expect(m['ppt/notesSlides/notesSlide1.xml']).toBeUndefined();
    expect(s(m, '[Content_Types].xml')).not.toContain('/ppt/slides/slide1.xml'); expect(s(m, '[Content_Types].xml')).toContain('/ppt/slides/slidePB1.xml');
    expect(s(m, 'ppt/slides/slidePB1.xml')).toContain('Brand new');
    expect(s(m, 'ppt/slides/_rels/slidePB1.xml.rels')).toMatch(/slideLayouts\/slideLayout\d+\.xml/);
    const ids = [...pres.matchAll(/<p:sldId id="(\d+)"/g)].map(q => Number(q[1]));
    expect(new Set(ids).size).toBe(3); expect(Math.min(...ids)).toBeGreaterThanOrEqual(256);
  });
  it('speaker notes changed: the original notes part has the new words', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    slides[0].notes[0].text = 'Welcome, all';
    const m = parts(save(o, slides, (_p, i) => i === 0));
    expect(s(m, 'ppt/notesSlides/notesSlide1.xml')).toContain('Welcome, all');
    expect(s(m, 'ppt/notesSlides/notesSlide1.xml')).not.toContain('Welcome everyone');
  });
});

describe('5b the master\'s and layout\'s own shapes', () => {
  it('are drawn on each slide, marked, and never copied onto a slide saved back', () => {
    const o = load('branded-deck.pptx'), { slides } = pptxToSlides(o);
    for (const p of slides) {
      expect(p.covers.some(c => c.id.startsWith('LY') && c.fill === '#A6321F')).toBe(true);
      expect(p.frames.some(f => f.id.startsWith('LY') && /ACME CORP/.test(f.html) && f.lock)).toBe(true);
      // the master's placeholders are not drawn
      expect(p.frames.some(f => f.id.startsWith('LY') && /Click to edit/.test(f.html))).toBe(false);
    }
    const own = <T extends { id: string }>(l: T[]) => l.filter(x => !x.id.startsWith('LY') && !x.id.startsWith('CV:bg'));
    const plain = slides.map(p => ({ ...p, covers: own(p.covers), frames: own(p.frames), pics: own(p.pics), boxes: own(p.boxes), ink: own(p.ink) }));
    const m = parts(mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), slides.map(p => ({ slide: p.slide, changed: true }))));
    for (const n of ['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide3.xml']) { expect(s(m, n)).not.toContain('ACME CORP'); expect(s(m, n)).not.toContain('A6321F'); }
    expect(s(m, 'ppt/slideMasters/slideMaster1.xml')).toContain('ACME CORP');
  });
});

describe('5c transitions and click builds', () => {
  it('reads the transition into a slide and the shapes each click brings in', () => {
    const { slides } = pptxToSlides(load('animated-deck.pptx'));
    expect(slides[2].transition).toEqual({ kind: 'fade', ms: 500 });
    expect(slides[2].builds).toHaveLength(1);
    const b = slides[2].builds![0], body = slides[2].frames.find(f => /Hire two/.test(f.html))!;
    expect(b).toMatchObject({ effect: 'fly', dir: 'd' });
    expect(b.ids).toEqual([body.id]);
    expect(slides[0].transition).toBeUndefined();
  });
  it('kept through a project file, checked', async () => {
    const { sanitizePage } = await import('../src/draw/model');
    const p = sanitizePage({ boxes: [], transition: { kind: 'push', dir: 'l', ms: 99999 }, builds: [{ ids: ['TF:a', 5], effect: 'fly' }, { ids: [], effect: 'explode' }] });
    expect(p.transition).toEqual({ kind: 'push', dir: 'l', ms: 5000 });
    expect(p.builds).toEqual([{ ids: ['TF:a'], effect: 'fly' }]);
  });
});

describe('5d charts, SmartArt and video shown', () => {
  it('a chart is drawn from the numbers saved with it, and not written again over PowerPoint\'s own', () => {
    /* (read as a chart that can be changed: its picture and numbers in a text box; tests/pptx-charts-edit.test.ts) */
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    const f = slides[1].frames.find(x => x.src?.startsWith('ppt/charts/'))!;
    const src = /src="(data:image\/svg\+xml;base64,[^"]+)"/.exec(f.html)![1];
    const svg = decodeURIComponent(escape(atob(src.split(',')[1])));
    expect(svg).toContain('Jan'); expect((svg.match(/<rect x=/g) ?? []).length).toBe(3);
    expect(slides[1].charts).toEqual([f.src]);
    const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP|CV:bg)/.test(x.id));
    const plain = slides.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(x => !x.src?.startsWith('ppt/charts/')), boxes: own(p.boxes), ink: own(p.ink) }));
    const m = parts(mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), slides.map((p, i) => ({ slide: p.slide, changed: i === 1, charts: (p.charts ?? []).map(part => ({ part, box: [f.x, f.y, f.w, f.h] as [number, number, number, number] })) }))));
    const x2 = s(m, 'ppt/slides/slide2.xml');
    expect((x2.match(/<p:pic>/g) ?? []).length).toBe(0);
    expect((x2.match(/<c:chart\b/g) ?? []).length).toBe(1);
  });

});
