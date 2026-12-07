// @vitest-environment happy-dom
/* Gaps left from the 1.1 hunt in Slides: animations and timings kept and written, groups, layouts, gradients, the
   checker's edges, numbers with dots in charts. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx, groupParts } from '../src/office/pptx-io';
import { hiddenAt, pruneTiming, showIn, timingXml } from '../src/office/pptx-timing';
import { slideSig } from '../src/office/origin';
import { emptyPage, sanitizePage, type DPage } from '../src/draw/model';
import { checkSlides, lineUp } from '../src/workspaces/slide-check';
import { cellNumber, dotsGroup } from '../src/text/make';
import { chartData } from '../src/office/chart';
import { brokenPart } from '../src/office/check-package';
import { deck, E, para, shape, xfrm } from './office-make';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n]);
const size = { w: 960, h: 540 };
/** Saved as Slides does: the pages written new and laid into the original, with ids above the original's. */
const save = (o: Uint8Array, pages: DPage[], told = { lost: 0 }) => {
  const was = new Map(pptxToSlides(o).slides.map((p, i) => [p.slide!, { p, i }]));
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP)/.test(x.id));
  const plain = pages.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) }));
  const above = pages.map(p => Math.max(1, ...[...(p.slide ? part(o, p.slide) : '').matchAll(/cNvPr\b[^>]*\sid="(\d+)"/g)].map(m => Number(m[1]))));
  /* (each reading gives its items new ids: compared without them) */
  const bare = (p: DPage) => slideSig(p).replace(/"(?:id|items)":(?:"[^"]*"|\[[^\]]*\])/g, '');
  const b = mergePptx(o, slidesToPptx(plain, size, 'x', [], above), pages.map(p => ({ slide: p.slide, changed: !p.slide || bare(p) !== bare(was.get(p.slide)!.p), show: { builds: p.buildEdit, transition: p.trEdit, secs: p.secs } })), undefined, [], told);
  for (const [n, v] of Object.entries(safeUnzip(b))) if (/\.(xml|rels)$/.test(n)) parseSafeXml(strFromU8(v));
  return b;
};
const fx = (n: number, sp: number, cls = 'entr', node = 'clickEffect', more = '') => `<p:par><p:cTn id="${n}" presetID="1" presetClass="${cls}" presetSubtype="0" fill="hold" nodeType="${node}"><p:childTnLst><p:set><p:cBhvr><p:cTn id="${n + 1}" dur="1"/><p:tgtEl><p:spTgt spid="${sp}">${more}</p:spTgt></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>`;
const click = (n: number, ...f: string[]) => `<p:par><p:cTn id="${n}" fill="hold"><p:childTnLst><p:par><p:cTn id="${n + 1}" fill="hold"><p:childTnLst>${f.join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
const timing = (clicks: string, bld = '') => `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld}</p:timing>`;
const box = (id: number, y: number, t: string) => shape(id, xfrm(40, y, 300, 40), `<a:bodyPr/><a:lstStyle/>${para(t)}`);
/** A deck of one slide with this after its shapes. */
const withShow = (shapes: string, tail: string) => { const z = safeUnzip(deck([shapes])), n = 'ppt/slides/slide1.xml'; z[n] = strToU8(strFromU8(z[n]).replace(/<\/p:sld>\s*$/, `${tail}</p:sld>`)); return zipSync(z); };

describe('animations', () => {
  const two = timing(click(3, fx(5, 4)) + click(7, fx(9, 5), fx(11, 4, 'exit', 'withEffect')), '<p:bldLst><p:bldP spid="4" grpId="0"/><p:bldP spid="5" grpId="0"/></p:bldLst>');
  const o = () => withShow(box(4, 40, 'One') + box(5, 100, 'Two'), two);
  it('what a click takes away is read, and is out of sight from then on', () => {
    const p = pptxToSlides(o()).slides[0], [a, b] = p.frames.map(f => f.id);
    expect(p.builds).toEqual([{ ids: [a], effect: 'appear' }, { ids: [b], out: [a], effect: 'appear' }]);
    expect([0, 1, 2].map(n => [...hiddenAt(p.builds!, n)].sort())).toEqual([[a, b].sort(), [b], [a]]);
    /* one that is there from the start and leaves */
    expect([...hiddenAt([{ ids: [], out: ['q'], effect: 'fade' }], 0)]).toEqual([]);
    expect(sanitizePage(JSON.parse(JSON.stringify(p)))).toMatchObject({ builds: p.builds, spids: p.spids });
  });
  it('stay when a word on the slide is changed; a deleted shape\'s steps go, and are counted', () => {
    const p = pptxToSlides(o()).slides[0]; p.frames[1].html = p.frames[1].html.replace('Two', 'Deux');
    const x = part(save(o(), [p]), 'ppt/slides/slide1.xml');
    expect(x).toContain('Deux'); expect(x).toContain(two);
    const q = pptxToSlides(o()).slides[0], told = { lost: 0 }; q.frames = q.frames.slice(1);
    const y = part(save(o(), [q], told), 'ppt/slides/slide1.xml');
    expect(told.lost).toBe(2); expect(y).not.toContain('spid="4"'); expect(y).toContain('spid="5"');
    expect(pptxToSlides(save(o(), [q])).slides[0].builds).toHaveLength(1);
  });
  it('taking out a click\'s first step lets the next start it; nothing left is no timing at all', () => {
    const t = timing(click(3, fx(5, 4), fx(7, 5, 'entr', 'withEffect'))), kept = pruneTiming(t, new Map([[5, 1]]));
    expect(kept.xml).toContain('nodeType="clickEffect"'); expect(kept.xml).not.toContain('withEffect'); parseSafeXml(kept.xml.replace('<p:timing>', '<p:timing xmlns:p="p">'));
    expect(pruneTiming(t, new Map())).toEqual({ xml: '', lost: 2 });
    /* a paragraph that is no longer there */
    const line = timing(click(3, fx(5, 4, 'entr', 'clickEffect', '<p:txEl><p:pRg st="2" end="2"/></p:txEl>')));
    expect(pruneTiming(line, new Map([[4, 3]])).lost).toBe(0); expect(pruneTiming(line, new Map([[4, 2]])).xml).toBe('');
  });
  it('set here, they are written and read back, in a new deck and into a slide otherwise left as it was', () => {
    const p = pptxToSlides(o()).slides[0], [a, b] = p.frames.map(f => f.id);
    p.builds = [{ ids: [b], effect: 'fly', dir: 'l' }, { ids: [], out: [b], effect: 'zoom' }, { ids: [a], effect: 'fade' }]; p.buildEdit = true;
    p.transition = { kind: 'push', dir: 'l', ms: 500 }; p.trEdit = true;
    const name = (q: DPage) => q.builds!.map(s => [s.ids, s.out ?? []].map(l => l.map(i => q.frames.findIndex(f => f.id === i)))), same = (x: Uint8Array) => { const r = pptxToSlides(x).slides[0]; expect(name(r)).toEqual([[[1], []], [[], [1]], [[0], []]]); expect(r.builds!.map(s => s.effect)).toEqual(['fly', 'zoom', 'fade']); expect(r.builds![0].dir).toBe('l'); expect(r.transition).toMatchObject({ kind: 'push', dir: 'l' }); };
    const m = save(o(), [p]); same(m);
    /* (its shapes are the file's own, byte for byte) */
    const tree = (x: string) => x.slice(0, x.indexOf('</p:cSld>')); expect(tree(part(m, 'ppt/slides/slide1.xml'))).toBe(tree(part(o(), 'ppt/slides/slide1.xml')));
    same(slidesToPptx([{ ...p, slide: undefined, spids: undefined }], size, 'x'));
    const ids = [...timingXml(p.builds, () => [4]).matchAll(/<p:cTn id="(\d+)"/g)].map(q => q[1]); expect(new Set(ids).size).toBe(ids.length);
  });
  it('real animated decks keep theirs when every slide is changed', () => {
    for (const f of ['animated-deck.pptx', 'full-deck.pptx']) {
      const b = load(f), { slides } = pptxToSlides(b), steps = slides.map(p => p.builds?.length ?? 0), told = { lost: 0 };
      for (const p of slides) if (p.frames[0]) p.frames[0].x += 1;
      const back = pptxToSlides(save(b, slides, told)).slides;
      expect(steps.some(n => n > 0)).toBe(true); expect(back.map(p => p.builds?.length ?? 0)).toEqual(steps); expect(told.lost).toBe(0);
    }
  });
  it('a rehearsed time is written as PowerPoint\'s own, beside the transition there is, and read back', () => {
    for (const tail of ['', '<p:transition spd="med"><p:fade/></p:transition>']) {
      const f = withShow(box(4, 40, 'One'), tail), p = pptxToSlides(f).slides[0]; p.secs = 42;
      const m = save(f, [p]), x = part(m, 'ppt/slides/slide1.xml');
      expect(x.match(/advTm="42000"/g)).toHaveLength(1); expect(x.includes('<p:fade/>')).toBe(!!tail);
      const q = pptxToSlides(m).slides[0]; expect(q.secs).toBe(42); expect(!!q.transition).toBe(!!tail);
      expect(part(save(m, [q]), 'ppt/slides/slide1.xml')).toBe(x);
    }
    expect(showIn('<p:sld><p:cSld/></p:sld>', '', {}).xml).toBe('<p:sld><p:cSld/></p:sld>');
  });
});

describe('shapes', () => {
  const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="9" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>${xfrm(40, 40, 300, 100).replace('</a:xfrm>', `<a:chOff x="${E(40)}" y="${E(40)}"/><a:chExt cx="${E(300)}" cy="${E(100)}"/></a:xfrm>`)}</p:grpSpPr>${box(4, 40, 'One')}${box(5, 100, 'Two')}</p:grpSp>`;
  it('a group is read, stays a group when the slide is changed, and its animation finds it', () => {
    const o = withShow(group + box(6, 300, 'Three'), timing(click(3, fx(5, 9)))), p = pptxToSlides(o).slides[0];
    expect(p.groups).toEqual([{ items: p.frames.slice(0, 2).map(f => f.id), sp: 9 }]);
    p.frames[2].html = p.frames[2].html.replace('Three', 'Trois');
    const m = save(o, [p]), x = part(m, 'ppt/slides/slide1.xml');
    expect(x).toMatch(/<p:grpSp><p:nvGrpSpPr><p:cNvPr id="9"/); expect(x).toContain('spid="9"');
    const q = pptxToSlides(m).slides[0];
    expect(q.groups![0].items).toHaveLength(2); expect(q.builds![0].ids).toHaveLength(2); expect(q.frames.map(f => [Math.round(f.x), Math.round(f.y)])).toEqual(p.frames.map(f => [Math.round(f.x), Math.round(f.y)]));
  });
  it('items are not made a group where that would hide something between them', () => {
    const at = (item: string, x: number) => ({ item, xml: `<a:off x="${x}" y="0"/><a:ext cx="10" cy="10"/>` });
    const clear = [at('a', 0), at('m', 50), at('b', 20)]; expect(groupParts(clear, new Set(['a', 'b']))).toMatchObject({ at: 1, x: 0, w: 30 }); expect(clear).toHaveLength(2);
    expect(groupParts([at('a', 0), at('m', 8), at('b', 12)], new Set(['a', 'b']))).toBeNull();
    /* (over the first only: the group goes down to the first one's place) */
    expect(groupParts([at('a', 0), at('m', 5), at('b', 40)], new Set(['a', 'b']))!.at).toBe(0);
  });
  it('words too long for a shape are made smaller in it', () => {
    const b = { id: 'DB:1', shape: 'box' as const, x: 100, y: 100, w: 80, h: 30, text: 'word '.repeat(30).trim() };
    const x = (h: number) => part(slidesToPptx([{ ...emptyPage(), boxes: [{ ...b, h }] }], size, 'x'), 'ppt/slides/slide1.xml');
    expect(x(30)).toMatch(/<a:bodyPr wrap="square"[^>]*><a:normAutofit fontScale="\d+"\/>/); expect(x(900)).toContain('<a:normAutofit/>');
  });
  it('a gradient background is drawn as one and stays PowerPoint\'s own; a shape\'s shows the colour between', () => {
    const grad = '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill>';
    const z = safeUnzip(deck([box(4, 40, 'One').replace('<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', m => m + grad)])), n = 'ppt/slides/slide1.xml';
    z[n] = strToU8(strFromU8(z[n]).replace('<p:cSld>', `<p:cSld><p:bg><p:bgPr>${grad}<a:effectLst/></p:bgPr></p:bg>`));
    const o = zipSync(z), p = pptxToSlides(o).slides[0], svg = atob(p.pics[0].src.split(',')[1]);
    expect(p.pics[0].id).toMatch(/^LYbg/); expect(svg).toContain('x1="480" y1="0" x2="480" y2="540"'); expect(svg).toContain('#FF0000'); expect(p.covers).toEqual([]);
    expect(p.frames[0].fill).toBe('#800080');
    p.frames[0].x += 5; expect(part(save(o, [p]), n)).toContain(`<p:bgPr>${grad}`);
  });
  it('a new deck offers layouts, and its title slide uses one', () => {
    const f = (ph: string, y: number) => ({ id: `TF:${ph}`, ph, x: 40, y, w: 800, h: 60, html: `<p>${ph}</p>` });
    const b = slidesToPptx([{ ...emptyPage(), frames: [f('ctrTitle', 100), f('subTitle:1', 300)] }, { ...emptyPage(), frames: [f('title', 20), f('body:1', 120)] }, emptyPage()], size, 'x'), z = safeUnzip(b);
    for (const [n, v] of Object.entries(z)) if (/\.(xml|rels)$/.test(n)) parseSafeXml(strFromU8(v));
    expect(brokenPart(b, 'pptx')).toBeFalsy();
    expect([1, 2, 3].map(i => /slideLayout(\d)/.exec(part(b, `ppt/slides/_rels/slide${i}.xml.rels`))![1])).toEqual(['1', '2', '4']);
    expect(part(b, 'ppt/slideLayouts/slideLayout2.xml')).toContain('<p:ph idx="1"/>');
    expect(pptxToSlides(b).slides[0].frames.map(q => q.ph)).toEqual(['ctrTitle', 'subTitle:1']);
  });
});

describe('check slides', () => {
  const b = (id: string, x: number, y: number, w = 100, h = 50) => ({ id, text: '', shape: 'box' as const, x: x + w / 2, y: y + h / 2, w, h });
  const at = (p: DPage) => checkSlides([p], () => size).filter(i => i.kind === 'align');
  it('right edges, middles and tops a hair apart are found and lined up', () => {
    for (const [q, axis] of [[b('b', 243, 200, 60), 'x'], [b('b', 223, 200, 60), 'x'], [b('b', 600, 103, 60, 90), 'y'], [b('b', 600, 63, 60, 90), 'y']] as const) {
      const p = { ...emptyPage(), boxes: [b('a', 200, 100), q] }, was = { ...q }, is = at(p);
      expect(is).toHaveLength(1); expect(!!is[0].down).toBe(axis === 'y');
      lineUp(p, is); expect(p.boxes[1][axis]).not.toBe(was[axis]); expect(at(p)).toEqual([]);
    }
  });
  it('items lined up on one edge are left alone', () => { expect(at({ ...emptyPage(), boxes: [b('a', 200, 100), b('b', 200, 200, 103)] })).toEqual([]); });
});

describe('charts', () => {
  it('a dot between thousands is read as one when the numbers show it is', () => {
    expect(dotsGroup(['1.200', '3,5'])).toBe(true); expect(dotsGroup(['1.200.000'])).toBe(true);
    expect(dotsGroup(['1.200', '3.5', '3,5'])).toBe(false); expect(dotsGroup(['1.200'])).toBe(false); expect(dotsGroup(['1,200'])).toBe(false);
    expect([cellNumber('1.200', true), cellNumber('1.200'), cellNumber('1,200')]).toEqual([1200, 1.2, 1200]);
  });
  it('empty rows at the end are no categories', () => { expect(chartData([['', 'Total'], ['North', '1'], ['', ''], ['South', '2'], ['', ''], ['', '']], s => (s.trim() && Number.isFinite(Number(s)) ? Number(s) : null)).labels).toEqual(['North', '', 'South']); });
});
