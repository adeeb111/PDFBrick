// @vitest-environment happy-dom
/* A PowerPoint slide with a group inside a group, two theme connectors (a straight one and an elbow one), a body
   placeholder and theme-styled shapes, edited and saved back the way the app does it (saveas.ts pptBytes, without the
   PDF background step), closed and reopened every time. What was not changed on the slide goes back as PowerPoint
   wrote it: the connectors stay connectors in the theme's colour with their bends, the inner group stays a group, and
   a shape whose words alone changed keeps its theme fill, its shape and its centred words. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx, masterParas } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import { sanitizeHtml } from '../src/text/sanitize';
import type { DFrame, DPage } from '../src/draw/model';

const FILE = join(__dirname, 'fixtures/office-r6/r6-connectors-deck.pptx');
const load = () => new Uint8Array(readFileSync(FILE));
const slideXml = (b: Uint8Array, n: number) => strFromU8(safeUnzip(b)[`ppt/slides/slide${n}.xml`]);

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

const WORDS = ['Body Bravo', 'Outer Charlie', 'Inner Delta', 'Inner Echo', 'Solo Foxtrot'];
/** Every one of the slide's words, with the round's mark. */
const editWords = (r: number) => (slides: DPage[]) => {
  const p = slides[0];
  for (const w of WORDS) {
    const f = p.frames.find(x => x.html.includes(w));
    if (f) { f.html = f.html.replace(new RegExp(w + '( e\\d+)?'), `${w} e${r}`); continue; }
    const b = p.boxes.find(x => x.text.includes(w)); if (!b) throw new Error('no ' + w);
    b.text = b.text.replace(new RegExp(w + '( e\\d+)?'), `${w} e${r}`);
  }
};
const shapesOf = (x: string) => [...x.matchAll(/<p:(sp|cxnSp)>(?:(?!<\/p:\1>)[\s\S])*?<\/p:\1>/g)].map(m => m[0]);
const named = (x: string, name: string) => shapesOf(x).find(s => s.includes(`name="${name}"`)) ?? '';

describe('PowerPoint: what was not changed on an edited slide stays as PowerPoint wrote it', () => {
  it('ten saves with every word edited: the slide is the file\'s own, with the new words', () => {
    const all: Uint8Array[] = [load()];
    for (let r = 1; r <= 10; r++) all.push(save(all[r - 1], editWords(r)));
    const orig = slideXml(all[0], 1);
    for (let r = 1; r <= 10; r++) {
      const want = WORDS.reduce((x, w) => x.replace(`>${w}<`, `>${w} e${r}<`), orig);
      expect(slideXml(all[r], 1)).toBe(want);
      expect(slideXml(all[r], 2)).toBe(slideXml(all[0], 2));
    }
    const x = slideXml(all[10], 1);
    /* the two connectors, the elbow with its bends, in the theme's style; the group inside the group */
    expect(x.match(/<p:cxnSp>/g)?.length).toBe(2);
    expect(x).toContain('<a:prstGeom prst="bentConnector3">');
    expect(named(x, 'Connector 9')).toContain('<a:lnRef idx="2"><a:schemeClr val="accent1"/></a:lnRef>');
    expect(x.match(/<p:grpSp>/g)?.length).toBe(2);
    /* the rectangle's words in its middle, the chevron a chevron, the oval's words in the oval */
    expect(named(x, 'Rectangle 10')).toContain('anchor="ctr"');
    expect(named(x, 'Chevron 7')).toContain('prst="chevron"');
    expect(named(x, 'Oval 6')).toContain('Inner Delta e10');
    expect(x).not.toContain('name="Text"');
  });

  it('words typed in the app (the box\'s markup made again, its height the typed words\'): the shapes stay the file\'s', () => {
    let b: Uint8Array = load();
    for (let r = 1; r <= 3; r++) b = save(b, s => { for (const f of s[0].frames) { const w = WORDS.find(q => f.html.includes(q)); if (w) { f.html = sanitizeHtml(f.html.replace(new RegExp(w + '( e\\d+)?'), `${w} e${r}`), true); f.h = 24; } } });
    const x = slideXml(b, 1);
    expect(named(x, 'Rectangle 10')).toContain('<p:style>');
    expect(named(x, 'Rectangle 10')).toContain('anchor="ctr"');
    expect(named(x, 'Rectangle 10')).toContain('<a:ext cx="2286000" cy="914400"/>');
    expect(named(x, 'Content Placeholder 2')).toContain('<p:spPr/>');
    expect(named(x, 'Oval 6')).toMatch(/<a:t>Inner Delta e3<\/a:t>/);
    for (const w of WORDS) expect(x).toContain(`${w} e3`);
    expect(x).not.toContain('name="Text"');
  });

  it('a theme connector reads in the theme\'s colour, and an elbow with its bends', () => {
    const p = pptxToSlides(load()).slides[0];
    const lines = p.ink.filter(k => !k.id.startsWith('LY'));
    expect(lines.map(k => k.col)).toEqual(['#4F81BD', '#4F81BD']);
    expect(lines.map(k => k.pts.length)).toEqual([2, 4]);
    const [a, b, c, d] = lines[1].pts;
    expect([a[0], a[1], d[0], d[1]]).toEqual([72, 453.6, 288, 504]);
    expect([b[0], b[1], c[0], c[1]]).toEqual([180, 453.6, 180, 504]);
  });

  it('a connector moved here is written as PDFBrick draws it: the theme\'s colour and its bends', () => {
    const b = save(load(), s => { const k = s[0].ink.find(q => q.pts.length === 4)!; k.pts = k.pts.map(q => [q[0] + 10, q[1], q[2]]); });
    const x = slideXml(b, 1), moved = named(x, 'Connector 9');
    expect(moved).toContain('<a:srgbClr val="4F81BD"');
    expect(moved.match(/<a:(moveTo|lnTo)>/g)?.length).toBe(4);
    /* (the other one, not moved, stays the file's) */
    expect(named(x, 'Connector 8')).toContain('<p:cxnSp>');
    expect(x.match(/<p:grpSp>/g)?.length).toBe(2);
  });

  it('a shape in the inner group changed here: the groups stay, the other shapes are the file\'s own', () => {
    const b = save(load(), s => { const o = s[0].boxes.find(q => q.shape === 'circle')!; o.fill = '#C0504D'; });
    const x = slideXml(b, 1);
    expect(x.match(/<p:grpSp>/g)?.length).toBe(2);
    const inner = /<p:grpSp><p:nvGrpSpPr><p:cNvPr id="6"[\s\S]*?<\/p:grpSp>/.exec(x)?.[0] ?? '';
    expect(inner).toContain('C0504D');
    expect(inner).toContain('Inner Delta');
    expect(named(x, 'Chevron 7')).toContain('<a:fillRef idx="3">');
    expect(named(x, 'Rounded Rectangle 4')).toContain('<a:fillRef idx="3">');
  });

  it('a shape added here goes on the slide, and the file\'s shapes stay its own', () => {
    const b = save(load(), s => { s[0].boxes.push({ id: 'DB:new', text: 'Added', shape: 'box', x: 100, y: 100, w: 80, h: 40, fill: '#FFFFFF', color: '#1F5FD6' }); });
    const x = slideXml(b, 1);
    expect(x).toContain('>Added<');
    expect(named(x, 'Rectangle 10')).toContain('<a:fillRef idx="3">');
    expect(x.match(/<p:cxnSp>/g)?.length).toBe(2);
  });

  /* the inner group made to draw its shapes at half their size (its own size differs from its shapes') */
  const scaled = () => { const z = safeUnzip(load()), k = 'ppt/slides/slide1.xml'; z[k] = strToU8(strFromU8(z[k]).replace('<a:chExt cx="3291840" cy="731520"/>', '<a:chExt cx="6583680" cy="1463040"/>')); return zipSync(z); };
  it('a group that sizes its shapes, their words edited: it stays as it was, with the new words', () => {
    const b = save(scaled(), editWords(1)), orig = slideXml(scaled(), 1);
    expect(slideXml(b, 1)).toBe(WORDS.reduce((x, w) => x.replace(`>${w}<`, `>${w} e1<`), orig));
  });
  it('a group that sizes its shapes, one of them changed: its shapes are written where they are seen', () => {
    const b = save(scaled(), s => { const o = s[0].boxes.find(q => q.shape === 'circle')!; o.fill = '#C0504D'; });
    const x = slideXml(b, 1);
    expect(x.match(/<p:grpSp>/g)?.length).toBe(1);
    /* (the chevron, half size at the inner group's place, comes back as the slide shows it, not at its own numbers) */
    const ch = named(x, 'Chevron 7');
    expect(ch).toContain('<a:off x="3657600" y="4114800"/><a:ext cx="731520" cy="365760"/>');
    expect(named(x, 'Rounded Rectangle 4')).toContain('<p:style>');
  });
});
