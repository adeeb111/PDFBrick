// @vitest-environment happy-dom
/* Slides: every kind of item arranged, ordered and grouped; clicks and transitions set here; sections moved; layouts,
   footer dates and designs. */
import { describe, it, expect } from 'vitest';
import { emptyPage, sanitizePage, type DPage } from '../src/draw/model';
import * as I from '../src/office/slide-items';
import { THEMES, footerFrames } from '../src/office/slide-tools';
import { INK, pageInk, toPrims } from '../src/draw/display';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import { safeUnzip } from '../src/formats/zip';
import { strFromU8 } from 'fflate';

const size = { w: 960, h: 540 };
const slide = (): DPage => ({ ...emptyPage(),
  covers: [{ id: 'CV:bg1', x: 0, y: 0, w: 960, h: 540, fill: '#FFFFFF' }, { id: 'CV:a', x: 10, y: 10, w: 20, h: 20, fill: '#FF0000' }],
  pics: [{ id: 'DP:1', x: 100, y: 100, w: 50, h: 40, src: 'data:image/png;base64,AA' }, { id: 'KPDP:2', x: 300, y: 300, w: 50, h: 40, src: 'data:image/png;base64,AA' }, { id: 'DP:3', x: 500, y: 10, w: 50, h: 40, src: 'data:image/png;base64,AA' }],
  boxes: [{ id: 'DB:1', text: 'Box', shape: 'box', x: 225, y: 220, w: 50, h: 40 }],
  tables: [{ id: 'TB:1', x: 400, y: 50, cols: [40, 60], rows: [['a', 'b'], ['c', 'd']], header: true }],
  frames: [{ id: 'TF:1', x: 600, y: 400, w: 200, h: 30, html: '<p>Words &amp; more</p>' }],
  ink: [{ id: 'K:1', col: '#000000', kind: 'pen', pts: [[700, 100, 2], [720, 130, 2]] }] });
const at = (p: DPage, id: string) => I.itemsOf(p).find(i => i.id === id)!;

describe('items', () => {
  it('are listed back to front, without the background', () => {
    expect(I.itemsOf(slide()).map(i => i.id)).toEqual(['CV:a', 'DP:1', 'KPDP:2', 'DP:3', 'DB:1', 'TB:1', 'TF:1', 'K:1']);
    expect(at(slide(), 'DB:1')).toMatchObject({ x: 200, y: 200, w: 50, h: 40, words: 'Box' }); expect(at(slide(), 'TF:1').words).toBe('Words & more');
  });
  it('of every kind line up, and what PowerPoint keeps does not move', () => {
    const p = slide(), ids = ['DP:1', 'DB:1', 'TB:1', 'TF:1', 'K:1', 'KPDP:2'];
    expect(I.arrange(p, ids, 'left', size)).toBe(true);
    for (const id of ids.slice(0, 5)) expect(at(p, id).x).toBeCloseTo(100);
    expect(at(p, 'KPDP:2').x).toBe(300); expect(p.ink[0].pts[1][0]).toBeCloseTo(120);
    I.arrange(p, ['DB:1'], 'center', size); expect(at(p, 'DB:1').x).toBeCloseTo(455);
  });
  it('a group is moved and lined up as one; spacing needs three', () => {
    const p = slide(); expect(I.groupItems(p, ['DP:1', 'DB:1', 'KPDP:2'])).toBe(true);
    expect(p.groups).toEqual([{ items: ['DP:1', 'DB:1'] }]); expect(I.withGroups(p, ['DB:1'])).toEqual(['DB:1', 'DP:1']);
    I.arrange(p, ['DP:1'], 'left', size); expect([at(p, 'DP:1').x, at(p, 'DB:1').x]).toEqual([0, 100]);
    expect(I.arrange(p, ['DP:1', 'TF:1'], 'dist-h', size)).toBe(false); expect(I.arrange(p, ['DP:1', 'TF:1', 'TB:1'], 'dist-h', size)).toBe(true);
    expect(at(p, 'DB:1').x - at(p, 'DP:1').x).toBe(100);
    expect(I.groupItems(p, ['DB:1', 'TF:1'])).toBe(true); expect(p.groups).toHaveLength(1); expect(p.groups![0].items).toHaveLength(3);
    expect(I.ungroupItems(p, ['TF:1'])).toBe(true); expect(p.groups).toBeUndefined(); expect(I.ungroupItems(p, ['TF:1'])).toBe(false); expect(I.groupItems(p, ['TF:1'])).toBe(false);
  });
  it('order changes among items of a kind; the background stays at the back', () => {
    const p = slide(); expect(I.orderItems(p, new Set(['DP:1']), 'front')).toBe(true); expect(p.pics.map(x => x.id)).toEqual(['KPDP:2', 'DP:3', 'DP:1']);
    I.orderItems(p, new Set(['DP:1']), 'backward'); expect(p.pics.map(x => x.id)).toEqual(['KPDP:2', 'DP:1', 'DP:3']);
    expect(I.orderItems(p, new Set(['CV:a']), 'back')).toBe(false); expect(p.covers[0].id).toBe('CV:bg1'); expect(I.orderItems(p, new Set(['DB:1']), 'front')).toBe(false);
  });
  it('a locked item keeps its place in the stack: it is not brought forward or sent back, and the others move around it (T48-3)', () => {
    const p = slide(); p.pics[0].lock = true;
    for (const how of ['front', 'back', 'forward', 'backward'] as const) expect(I.orderItems(p, new Set(['DP:1']), how)).toBe(false);
    expect(p.pics.map(x => x.id)).toEqual(['DP:1', 'KPDP:2', 'DP:3']);
    expect(I.orderItems(p, new Set(['DP:3', 'DP:1']), 'back')).toBe(true); expect(p.pics.map(x => x.id)).toEqual(['DP:1', 'DP:3', 'KPDP:2']);
    I.orderItems(p, new Set(['DP:3']), 'backward'); expect(p.pics[0].id).toBe('DP:1');
    const q = slide(); q.pics[2].lock = true;
    expect(I.orderItems(q, new Set(['DP:1']), 'front')).toBe(true); expect(q.pics.map(x => x.id)).toEqual(['KPDP:2', 'DP:1', 'DP:3']);
  });
  it('take an exact place, and locked ones do not', () => {
    const p = slide(); I.placeItem(p, 'DB:1', { x: 10, y: 20, w: 100, h: 60 }); expect(p.boxes[0]).toMatchObject({ x: 60, y: 50, w: 100, h: 60 });
    I.placeItem(p, 'K:1', { x: 0, y: 0 }); expect(p.ink[0].pts[0]).toEqual([0, 0, 2]);
    p.pics[0].lock = true; I.placeItem(p, 'DP:1', { x: 0, y: 0 }); I.moveItems(p, new Set(['DP:1']), 5, 5); expect(p.pics[0].x).toBe(100);
    expect(I.itemsOf(I.without(p, new Set(['K:1', 'TB:1']))).map(i => i.kind)).not.toContain('ink');
  });
});

describe('the show', () => {
  it('clicks are added, moved and taken out, and reach PowerPoint', () => {
    const p = slide(); p.pics = []; p.tables = [];
    expect(I.addStep(p, ['TF:1'], 'fly', 'l', false)).toBe(true); expect(I.addStep(p, ['DB:1'], 'fade', undefined, true)).toBe(true); expect(I.addStep(p, ['CV:bg1'], 'fade', undefined, false)).toBe(false);
    I.moveStep(p, 1, -1); expect(p.builds).toEqual([{ ids: [], out: ['DB:1'], effect: 'fade' }, { ids: ['TF:1'], effect: 'fly', dir: 'l' }]); I.moveStep(p, 0, -1); expect(p.buildEdit).toBe(true);
    I.setTransition(p, { kind: 'wipe', dir: 'l', ms: 500 });
    const q = pptxToSlides(slidesToPptx([p], size, 'x')).slides[0]; expect(q.builds!.map(b => b.effect)).toEqual(['fade', 'fly']); expect(q.transition?.kind).toBe('wipe');
    I.dropStep(p, 0); I.dropStep(p, 0); expect(p.builds).toBeUndefined(); I.setTransition(p, undefined); expect(p.transition).toBeUndefined(); expect(p.trEdit).toBe(true);
  });
});

describe('the deck', () => {
  it('a section moves with its slides', () => {
    const s = I.sectionsOf([undefined, 'A', undefined, 'B', 'C', undefined]);
    expect(s).toEqual([{ name: 'A', at: 1, end: 3 }, { name: 'B', at: 3, end: 4 }, { name: 'C', at: 4, end: 6 }]);
    expect(I.sectionOrder(6, s, 0, 1)).toEqual([0, 3, 1, 2, 4, 5]); expect(I.sectionOrder(6, s, 2, -1)).toEqual([0, 1, 2, 4, 5, 3]);
    expect(I.sectionOrder(6, s, 0, -1)).toBeNull(); expect(I.sectionOrder(6, s, 2, 1)).toBeNull();
  });
  it('a new slide has the boxes of its layout, which PowerPoint knows, and nothing of their prompts', () => {
    let n = 0; const f = (k: I.SlideLayout) => I.layoutFrames(k, size, { title: 'T', sub: 'S', text: 'X' }, () => `TF:${n++}`);
    expect((['title', 'content', 'titleonly', 'blank'] as const).map(k => f(k).map(x => x.ph))).toEqual([['ctrTitle', 'subTitle:1'], ['title', 'body:1'], ['title'], []]);
    expect(f('content').every(I.isUnfilled)).toBe(true);
    const z = safeUnzip(slidesToPptx([{ ...emptyPage(), frames: f('content') }], size, 'x')); expect(strFromU8(z['ppt/slides/slide1.xml'])).not.toContain('<a:t>X</a:t>');
    const typed = f('content').map(x => ({ ...x, html: x.html.replace(' data-prompt="1"', '') })), b = slidesToPptx([{ ...emptyPage(), frames: typed }], size, 'x');
    expect(strFromU8(safeUnzip(b)['ppt/slides/_rels/slide1.xml.rels'])).toContain('slideLayout2.xml'); expect(pptxToSlides(b).slides[0].frames.map(x => x.ph)).toEqual(['title', 'body:1']);
  });
  it('the footer has a date, fixed or kept up to date, that comes back as the footer\'s', () => {
    const auto = footerFrames('Acme', true, 1, size, undefined, { auto: true, text: '1/2/2020' }), fixed = footerFrames('', false, 1, size, undefined, { auto: false, text: 'May <1>' });
    expect(auto.map(f => f.id)).toEqual(['FT:t1', 'FT:d1', 'FT:n1']); expect(fixed[0].html).toContain('May &lt;1&gt;');
    const b = slidesToPptx([{ ...emptyPage(), frames: auto }], size, 'x'); expect(strFromU8(safeUnzip(b)['ppt/slides/slide1.xml'])).toMatch(/<a:fld\b[^>]*type="datetime1"/);
    expect(pptxToSlides(b).slides[0].frames.map(f => f.id)).toEqual(['FT:t1', 'FT:d1', 'FT:n1']);
    const shown = toPrims({ ...emptyPage(), frames: auto }).find(x => x.id === 'FT:d1') as { html: string }; expect(shown.html).not.toContain('1/2/2020'); expect(shown.html).toContain(String(new Date().getFullYear()).slice(2));
  });
  it('a dark design leaves shapes, words and labels readable, here and in PowerPoint', () => {
    const night = THEMES.find(x => x.name === 'Night')!, p: DPage = { ...slide(), texts: [{ id: 'DT:1', text: 'w', x: 1, y: 20 }], links: [{ id: 'DL:1', a: 'DB:1', b: 'DB:2', label: 'L' }] };
    p.covers[0].fill = night.bg; p.boxes = [{ ...p.boxes[0], fill: 'none' }, { id: 'DB:2', text: 'Own', shape: 'box', x: 500, y: 220, w: 50, h: 40, fill: '#FFFFFF', color: '#123456' }];
    I.themeItems(p, night); expect(pageInk(p)).not.toBe(INK); expect(pageInk(emptyPage())).toBe(INK);
    const c = (s: string) => (toPrims(p).find(x => x.t === 'text' && (x as { s: string }).s === s) as { color: string }).color;
    expect([c('w'), c('Box'), c('L')]).toEqual([night.text, pageInk(p), pageInk(p)]); expect(c('Own')).toBe(INK); expect(p.boxes[1].color).toBe('#123456');
    const x = strFromU8(safeUnzip(slidesToPptx([{ ...p, pics: [] }], size, 'x'))['ppt/slides/slide1.xml']); expect(x).toMatch(new RegExp(`${pageInk(p).slice(1)}"/></a:solidFill></a:rPr><a:t>Box`));
  });
  it('spelling and footer choices are kept with the deck, and do not count as a changed slide', () => {
    const p: DPage = { ...slide(), spell: 'fr', theme: { ...THEMES[0], footer: 'x', date: 'auto', noTitle: true, noHidden: true } }, q = sanitizePage(JSON.parse(JSON.stringify(p)));
    expect(q.spell).toBe('fr'); expect(q.theme).toEqual(p.theme); expect(sanitizePage({ ...p, spell: '"><x' } as never).spell).toBeUndefined();
    expect(slideSig(p)).toBe(slideSig(Object.assign({ ...p }, { spell: undefined })));
  });
});
