// @vitest-environment happy-dom
/* 1.1 Part 5, testers K and L: a PowerPoint file saved back stays whole (no dangling links, nothing doubled or lost). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import { deletePages, reorder } from '../src/core/ops';
import { drawings } from '../src/draw/store';
import { emptyPage, type DPage } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const parts = (b: Uint8Array) => safeUnzip(b);
const s = (p: Record<string, Uint8Array>, n: string) => (p[n] ? strFromU8(p[n]) : '');
const wellFormed = (b: Uint8Array) => { for (const [n, v] of Object.entries(safeUnzip(b))) if (/\.(xml|rels)$/.test(n)) { const x = strFromU8(v); parseSafeXml(x); expect(x.match(/<\?xml/g)?.length ?? 0, n).toBeLessThanOrEqual(1); } };
/** Every relationship in the package points at a part that is there. */
const noDangling = (b: Uint8Array) => {
  const m = parts(b);
  for (const n of Object.keys(m)) {
    const r = /^(.*?)_rels\/([^/]+)\.rels$/.exec(n); if (!r) continue;
    for (const q of s(m, n).matchAll(/<Relationship\b[^>]*>/g)) {
      if (/TargetMode="External"/.test(q[0])) continue;
      const t = /Target="([^"]+)"/.exec(q[0])![1], out = r[1].split('/').filter(Boolean);
      if (t.startsWith('/')) { expect(m[t.slice(1)], `${n} → ${t}`).toBeDefined(); continue; }
      for (const seg of t.split('/')) { if (seg === '..') out.pop(); else if (seg !== '.') out.push(seg); }
      expect(m[out.join('/')], `${n} → ${t}`).toBeDefined();
    }
  }
};
const save = (o: Uint8Array, pages: DPage[], changed: (p: DPage, i: number) => boolean) => {
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP|CV:bg)/.test(x.id));
  const plain = pages.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) } : p));
  return mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), pages.map((p, i) => ({ slide: p.slide, changed: changed(p, i) })));
};
const count = (x: string, t: string) => x.split(t).length - 1;

describe('reading', () => {
  it('a deck with sections: no slide counted missing', () => {
    const r = pptxToSlides(load('full-deck.pptx'));
    expect(r.missing).toBe(0); expect(r.slides).toHaveLength(8);
  });
  it('two SmartArts on one slide: each its own drawing', () => {
    const f = pptxToSlides(load('smartart-deck.pptx')).slides[0].frames.map(x => x.html.replace(/<[^>]+>/g, ''));
    expect(f.some(t => t.includes('DIAGRAM1'))).toBe(true); expect(f.some(t => t.includes('DIAGRAM2'))).toBe(true);
  });
  it('an equation and a group holding a chart are shown, kept as PowerPoint wrote them', () => {
    const p = pptxToSlides(load('full-deck.pptx')).slides[6];
    expect(p.frames.filter(f => /EQUATION|Grouped/.test(f.html)).every(f => f.id.startsWith('KP') && f.lock)).toBe(true);
  });
  it('a jump to another slide in text is read as a link to that page', () => {
    const p = pptxToSlides(load('tricky-deck.pptx')).slides[2];
    expect(p.frames.find(f => /Back to start/.test(f.html))!.html).toContain('href="#page=1"');
  });
  it('a chart point with a huge index is left out, quickly', () => {
    const z = parts(load('review-deck.pptx'));
    const c = Object.keys(z).find(n => /^ppt\/charts\/chart\d+\.xml$/.test(n))!;
    z[c] = strToU8(s(z, c).replace(/<c:pt idx="0">/, '<c:pt idx="30000000">'));
    const t0 = Date.now(); pptxToSlides(zipSync(z));
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});

describe('saving back', () => {
  it('a $ in the words or notes stays a $', () => {
    const o = load('tricky-deck.pptx'), { slides } = pptxToSlides(o);
    const f = slides[2].frames.find(x => /Hire two/.test(x.html))!; f.html = f.html.replace('Hire two people', () => "Budget $' and $` here $$5");
    slides[2].notes = [{ id: 'N1', x: 0, y: 0, text: 'Notes cost $` now', color: '#FFE58F' } as never];
    const b = save(o, slides, (_p, i) => i === 2); wellFormed(b);
    const m = parts(b);
    expect(s(m, 'ppt/slides/slide3.xml')).toContain("Budget $' and $` here $$5");
    expect(Object.entries(m).filter(([n]) => /notesSlide\w*\.xml$/.test(n)).some(([, v]) => strFromU8(v).includes('Notes cost $` now'))).toBe(true);
  });
  it('a slide taken out: custom shows, sections, links to it and what only it used all follow', () => {
    const o = load('tricky-deck.pptx'), { slides } = pptxToSlides(o);
    const b = save(o, [slides[1], slides[2]], () => false); wellFormed(b); noDangling(b);
    const m = parts(b), pres = s(m, 'ppt/presentation.xml');
    expect(pres).not.toContain('<p14:sldId id="256"/>');
    expect(pres).not.toContain('r:id="rId7"');
    expect(s(m, 'ppt/slides/slide3.xml')).not.toContain('hlinkClick');
    expect(s(m, 'ppt/slides/slide3.xml')).toContain('Back to start');
    expect(m['ppt/comments/comment1.xml']).toBeUndefined();
    expect(s(m, '[Content_Types].xml')).not.toContain('comment1.xml');
  });
  it('a slide added: in the section of the slide before it', () => {
    const o = load('tricky-deck.pptx'), { slides } = pptxToSlides(o);
    const fresh = { ...emptyPage(), frames: [{ id: 'TF:n', x: 40, y: 40, w: 300, h: 50, html: '<p>New</p>' }] };
    const b = save(o, [slides[0], fresh, slides[1], slides[2]], p => !p.slide); wellFormed(b); noDangling(b);
    const pres = s(parts(b), 'ppt/presentation.xml'), id = /<p:sldId id="(\d+)" r:id="rIdPB\d+"\/>/.exec(pres)![1];
    expect(pres).toMatch(new RegExp(`name="Intro"[^>]*><p14:sldIdLst><p14:sldId id="256"/><p14:sldId id="${id}"/>`));
  });
  it('a changed slide keeps a chart in a group, an equation once, and a picture it cannot show', () => {
    const o = load('full-deck.pptx'), { slides } = pptxToSlides(o);
    const f = slides[6].frames.find(x => /Go to agenda/.test(x.html))!; f.html = f.html.replace('Go to agenda', 'See the agenda');
    const b = save(o, slides, (_p, i) => i === 6); wellFormed(b); noDangling(b);
    const x7 = s(parts(b), 'ppt/slides/slide7.xml');
    expect(x7).toContain('See the agenda'); expect(x7).toMatch(/<p:grpSp>[\s\S]*c:chart/);
    expect(count(x7, 'E=mc2')).toBe(count(s(parts(o), 'ppt/slides/slide7.xml'), 'E=mc2'));
    expect(count(x7, 'Grouped caption')).toBe(1);
    /* the links on it still jump to their slides */
    const r7 = s(parts(b), 'ppt/slides/_rels/slide7.xml.rels');
    expect(r7).toMatch(/relationships\/slide" Target="slide2\.xml"/); expect(x7).toContain('ppaction://hlinksldjump');
    const e = load('grouped-chart-deck.pptx'), r = pptxToSlides(e);
    const g = r.slides[1].frames.find(x => /Up 80%/.test(x.html))!; g.html = g.html.replace('Up 80%', 'Up 85%');
    const eb = save(e, r.slides, (_p, i) => i === 1); noDangling(eb);
    const x2 = s(parts(eb), 'ppt/slides/slide2.xml');
    expect(x2).toContain('Up 85%'); expect(x2).toMatch(/c:chart/); expect(s(parts(eb), 'ppt/slides/_rels/slide2.xml.rels')).toMatch(/\.emf"/);
  });
  it('SmartArt on a changed slide keeps its drawing', () => {
    const o = load('smartart-deck.pptx'), { slides } = pptxToSlides(o);
    const f = slides[0].frames.find(x => /Quarterly/.test(x.html))!; f.html = f.html.replace('Quarterly', 'Yearly');
    const b = save(o, slides, (_p, i) => i === 0); noDangling(b);
    expect(s(parts(b), 'ppt/slides/_rels/slide1.xml.rels').match(/diagramDrawing/g)?.length).toBe(2);
    const back = pptxToSlides(b).slides[0].frames.map(x => x.html.replace(/<[^>]+>/g, ''));
    expect(back.some(t => t.includes('DIAGRAM1'))).toBe(true); expect(back.some(t => t.includes('DIAGRAM2'))).toBe(true);
  });
  it('a slide shown twice: the copy has its own chart, the same layout and background', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    const b = save(o, [slides[0], slides[1], structuredClone(slides[1]), slides[2]], () => false); wellFormed(b); noDangling(b);
    const m = parts(b), copy = Object.keys(m).find(n => /^ppt\/slides\/slidePB\d+\.xml$/.test(n))!;
    expect(s(m, copy)).toMatch(/c:chart/);
    const rc = s(m, copy.replace('slides/', 'slides/_rels/') + '.rels'), r2 = s(m, 'ppt/slides/_rels/slide2.xml.rels');
    expect(/slideLayout\d+\.xml/.exec(rc)![0]).toBe(/slideLayout\d+\.xml/.exec(r2)![0]);
    expect(rc.match(/slideLayout"/g)).toHaveLength(1);
    expect(/charts\/[^"]+/.exec(rc)![0]).not.toBe(/charts\/[^"]+/.exec(r2)![0]);
    expect(s(m, '[Content_Types].xml')).toContain(`/${copy}"`);
  });
  it('only the notes changed: the slide itself is unchanged', () => {
    const { slides } = pptxToSlides(load('review-deck.pptx')), p = slides[0], before = slideSig(p);
    p.notes = [{ ...p.notes[0], text: 'Other words' }];
    expect(slideSig(p)).toBe(before);
    const flipped = Object.fromEntries(Object.entries(p).reverse()) as typeof p;
    expect(slideSig(flipped)).toBe(slideSig(p));
  });
  it('only the notes changed: the slide stays the file\'s own, the notes part has the new words', () => {
    const o = load('review-deck.pptx'), { slides } = pptxToSlides(o);
    slides[0].notes[0].text = 'Fresh words only';
    const m = parts(save(o, slides, () => false)), O = parts(o);
    expect(s(m, 'ppt/slides/slide1.xml')).toBe(s(O, 'ppt/slides/slide1.xml'));
    expect(Object.entries(m).some(([n, v]) => /notesSlide/.test(n) && strFromU8(v).includes('Fresh words only'))).toBe(true);
  });
  it('an untyped placeholder stays untyped', () => {
    const f = { ...emptyPage(), frames: [{ id: 'TF:a', x: 10, y: 10, w: 100, h: 40, html: '<p>x</p>', ph: 'obj:3' }] };
    expect(s(parts(slidesToPptx([f], { w: 720, h: 540 }, 'x')), 'ppt/slides/slide1.xml')).toContain('<p:ph idx="3"/>');
  });
});

describe('pages removed or reordered keep their drawings', () => {
  it('the changes say where each page goes', () => {
    expect(deletePages([1, 3]).pageMap!(5)).toEqual([0, -1, 1, -1, 2]);
    expect(reorder([2, 0, 1]).pageMap!(3)).toEqual([1, 2, 0]);
  });
  it('a link in a text box to a page follows it, and goes with it', () => {
    const page = (html: string) => ({ ...emptyPage(), frames: [{ id: 'TF:x', x: 0, y: 0, w: 10, h: 10, html }] });
    drawings.load('D1', new Map([[0, page('<p><a href="#page=3">three</a> <a href="#page=2">two</a></p>')]]));
    drawings.remap('D1', [0, -1, 1]);
    expect(drawings.page('D1', 0).frames[0].html).toBe('<p><a href="#page=2">three</a> two</p>');
  });
});
