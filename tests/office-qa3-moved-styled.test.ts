// @vitest-environment happy-dom
/* A PowerPoint slide whose text boxes have what PDFBrick does not draw (a turn, a description, Georgia, words in the
   middle of the box, insets, line spacing, space before and after, a paragraph's level), each box moved or resized
   in the app, with or without its words changed: the boxes go back as PowerPoint wrote them, at their new place and
   size. And an Excel cell with a style PDFBrick reads only part of (its text turned, in the middle, wrapped) that gets
   a new value: it keeps its style. Saved the way the app does it (saveas.ts pptBytes). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergePptx, mergeXlsx } from '../src/office/package';
import { pptxToSlides, slidesToPptx, masterParas } from '../src/office/pptx-io';
import { readXlsx, writeXlsx } from '../src/office/sheet-io';
import { slideSig } from '../src/office/origin';
import type { DFrame, DPage } from '../src/draw/model';

const load = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-qa3', name)));
const part = (b: Uint8Array, name: string) => strFromU8(safeUnzip(b)[name]);

/** One save as the app does it (saveas.ts pptBytes), from the deck as it opens, with `edit` changing its pages. */
function save(cur: Uint8Array, edit: (slides: DPage[]) => void): Uint8Array {
  const { size, slides } = pptxToSlides(cur);
  const sigs = new Map(slides.filter(p => p.slide).map(p => [p.slide!, slideSig(p)]));
  edit(slides);
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !x.id.startsWith('LY') && !x.id.startsWith('KP'));
  const keptChart = (p: DPage, f: DFrame) => !!p.slide && !!f.src?.startsWith('ppt/charts/') && !f.mEdit && !!p.charts?.includes(f.src) && p.frames.find(x => x.src === f.src && !x.mEdit) === f;
  const plain = slides.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(f => !keptChart(p, f)), boxes: own(p.boxes), ink: own(p.ink) } : p));
  const z = safeUnzip(cur), text = (p?: string) => (p && z[p] ? new TextDecoder().decode(z[p]) : '');
  const above = slides.map(p => { let n = 1; for (const m of text(p.slide).matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d{1,10})"/g)) n = Math.max(n, Number(m[1])); return n; });
  const fresh = slidesToPptx(plain, size, 'x', slides.map(() => null), above);
  const changed = slides.map(p => !p.slide || slideSig(p) !== sigs.get(p.slide));
  const mt = new Map<string, string>();
  for (const p of slides) for (const f of p.frames) if (f.src && f.mEdit && !f.src.startsWith('ppt/diagrams/') && !mt.has(f.src)) mt.set(f.src, f.html);
  const masters = [...mt].map(([src, html]) => ({ src, paras: masterParas(html) }));
  return mergePptx(cur, fresh, slides.map((p, i) => ({ slide: p.slide, changed: changed[i], show: { builds: p.buildEdit, transition: p.trEdit, secs: p.secs }, section: p.section, smart: [], charts: (p.charts ?? []).map(part => { const f = p.frames.find(x => x.src === part && keptChart(p, x)); return { part, ...(f ? { box: [f.x, f.y, f.w, f.h] as [number, number, number, number] } : {}) }; }) })), slides[0]?.theme?.name ? slides[0].theme : undefined, masters);
}

const shapes = (x: string) => [...x.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map(m => m[0]);
const placeOf = (sp: string) => {
  const o = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(sp)!, e = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(sp)!;
  return [o[1], o[2], e[1], e[2]].map(Number);
};

/** Each of PowerPoint's looks of the file's three boxes, asked one by one. */
function looksKept(x: string, words: (n: number) => string) {
  const sp = shapes(x);
  expect(sp.length).toBe(3);
  /* the second box's turn of 15 degrees */
  expect(sp[1]).toMatch(/<a:xfrm rot="900000">/);
  sp.forEach((s, n) => {
    expect(s).toContain(`descr="Event description ${n}"`);
    expect(s).toContain(`name="Schedule ${n}"`);
    expect(s).toContain('<a:latin typeface="Georgia"/>');
    expect(s).toMatch(/<a:bodyPr\b[^>]*\sanchor="ctr"/);
    expect(s).toMatch(/<a:bodyPr\b[^>]*\slIns="274320"/);
    expect(s).toMatch(/<a:bodyPr\b[^>]*\srIns="137160"/);
    expect(s).toContain('<a:lnSpc><a:spcPts val="2400"/></a:lnSpc>');
    expect(s).toContain('<a:spcBef><a:spcPts val="700"/></a:spcBef>');
    expect(s).toContain('<a:spcAft><a:spcPts val="900"/></a:spcAft>');
    expect(s).toContain(`<a:t>${words(n)}</a:t>`);
  });
  /* the third box's paragraph at level 2 */
  expect(sp[2]).toMatch(/<a:pPr\b[^>]*\slvl="2"/);
}

describe('PowerPoint: a text box moved or resized keeps what PowerPoint gave it', () => {
  const orig = part(load('style.pptx'), 'ppt/slides/slide1.xml');
  const was = shapes(orig).map(placeOf);

  it('moved (its words the same): the file\'s box, only its place changed', () => {
    const x = part(save(load('style.pptx'), s => { for (const f of s[0].frames) f.x += 12; }), 'ppt/slides/slide1.xml');
    looksKept(x, n => `Status ${n}`);
    shapes(x).forEach((s, n) => expect(placeOf(s)).toEqual([was[n][0] + 12 * 12700, was[n][1], was[n][2], was[n][3]]));
    /* nothing but the places changed */
    expect(x.replace(/<a:off x="\d+"/g, '<a:off x="#"')).toBe(orig.replace(/<a:off x="\d+"/g, '<a:off x="#"'));
  });

  it('resized (its words the same): the file\'s box, only its width changed', () => {
    const x = part(save(load('style.pptx'), s => { for (const f of s[0].frames) f.w -= 24; }), 'ppt/slides/slide1.xml');
    looksKept(x, n => `Status ${n}`);
    shapes(x).forEach((s, n) => expect(placeOf(s)).toEqual([was[n][0], was[n][1], was[n][2] - 24 * 12700, was[n][3]]));
  });

  it('moved, resized and its words changed: the file\'s box with the new words, place and size', () => {
    const x = part(save(load('style.pptx'), s => { for (const f of s[0].frames) { f.x += 12; f.y += 12; f.w -= 24; f.html = f.html.replace('Status', 'Moved'); } }), 'ppt/slides/slide1.xml');
    looksKept(x, n => `Moved ${n}`);
    shapes(x).forEach((s, n) => { const p = placeOf(s); expect(p.slice(0, 3)).toEqual([was[n][0] + 12 * 12700, was[n][1] + 12 * 12700, was[n][2] - 24 * 12700]); });
  });

  it('moved twice, saved and opened in between: still the file\'s boxes', () => {
    let b: Uint8Array = load('style.pptx');
    for (let r = 0; r < 2; r++) b = save(b, s => { for (const f of s[0].frames) f.y += 6; });
    const x = part(b, 'ppt/slides/slide1.xml');
    looksKept(x, n => `Status ${n}`);
    shapes(x).forEach((s, n) => expect(placeOf(s)[1]).toBe(was[n][1] + 12 * 12700));
  });
});

describe('Excel: a cell given a new value keeps its style', () => {
  const C1 = (b: Uint8Array) => /<c r="C1"[^>]*>/.exec(part(b, 'xl/worksheets/sheet1.xml'))?.[0] ?? '';
  const xfAt = (b: Uint8Array, cell: string) => {
    const s = /\ss="(\d+)"/.exec(cell)?.[1];
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(part(b, 'xl/styles.xml'))![1].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)!;
    return s === undefined ? '' : xfs[Number(s)];
  };

  it('C1, its text turned 45 degrees, in the middle and wrapped, changed to New label', () => {
    const b = load('orders.xlsx'), book = readXlsx(b);
    book[0].cells.set('0,2', 'New label');
    const out = mergeXlsx(b, writeXlsx(book, 'Orders'), book);
    const xf = xfAt(out, C1(out));
    expect(part(out, 'xl/worksheets/sheet1.xml')).toContain('New label');
    expect(xf).toMatch(/<alignment\b[^>]*\stextRotation="45"/);
    expect(xf).toMatch(/<alignment\b[^>]*\svertical="center"/);
    expect(xf).toMatch(/<alignment\b[^>]*\swrapText="1"/);
  });

  it('another cell changed: C1 as it was', () => {
    const b = load('orders.xlsx'), book = readXlsx(b);
    book[0].cells.set('3,3', 'New');
    const out = mergeXlsx(b, writeXlsx(book, 'Orders'), book);
    expect(C1(out)).toBe(C1(b));
  });

  it('a number typed with a format of its own (50% in a General cell): the new format, not the old style', () => {
    const b = load('orders.xlsx'), book = readXlsx(b);
    book[0].cells.set('0,2', '50%');
    const out = mergeXlsx(b, writeXlsx(book, 'Orders'), book);
    const xf = xfAt(out, C1(out));
    expect(xf).not.toBe('');
    expect(Number(/numFmtId="(\d+)"/.exec(xf)![1])).not.toBe(0);
  });
});
