// @vitest-environment happy-dom
/* A deck laid out the way PowerPoint writes one (shapes styled from the theme with p:style, a table with a table
   style, a group, a picture over them) opened, edited on a slide and saved back the way the app does it (saveas.ts
   pptBytes, without the PDF background step), closed and reopened every time, ten times in a row: the slide must
   still look as it did. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx, masterParas } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import type { DFrame, DPage } from '../src/draw/model';

const FILE = join(__dirname, 'fixtures/office-r5/r5-theme-deck.pptx');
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
/* the words "Grouped A" on the third slide, with a mark of the round added */
const editGroup = (r: number) => (slides: DPage[]) => {
  const p = slides[2], f = p.frames.find(x => /Grouped A/.test(x.html));
  if (f) f.html = f.html.replace('Grouped A', `Grouped A e${r}`);
  else { const b = p.boxes.find(x => /Grouped A/.test(x.text)); if (!b) throw new Error('no Grouped A'); b.text = b.text.replace('Grouped A', `Grouped A e${r}`); }
};
/* and the words of the second slide (one paragraph left to right, one right to left) */
const editText = (r: number) => (slides: DPage[]) => {
  const f = slides[1].frames.find(x => /Revenue up/.test(x.html)); if (!f) throw new Error('no Revenue up');
  f.html = f.html.replace('Revenue up 12%', `Revenue up 12% e${r}`).replace('שלום עולם 456', `שלום עולם 456 e${r}`);
};
function cycles(n: number): Uint8Array[] {
  const all: Uint8Array[] = [load()];
  for (let r = 1; r <= n; r++) all.push(save(all[r - 1], s => { editGroup(r)(s); editText(r)(s); }));
  return all;
}

describe('PowerPoint: a slide with theme-styled shapes, a styled table, a group and a picture, edited ten times', () => {
  const all = cycles(10), orig = slideXml(all[0], 3);
  const shapes = (x: string) => (x.match(/<p:(sp|pic|graphicFrame|grpSp|cxnSp)>/g) ?? []).length;
  it('the shapes keep a fill under their white words, and the oval its fill', () => {
    for (const b of all.slice(1)) {
      const x = slideXml(b, 3), a = [...x.matchAll(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*?<\/p:sp>/g)].map(m => m[0]);
      const grouped = a.find(sp => /Grouped A/.test(sp))!;
      /* (its fill and white words: written out, or the theme style PowerPoint gave it, kept as it was) */
      expect(grouped).toMatch(/<a:solidFill><a:srgbClr val="4F81BD"\/><\/a:solidFill>|<a:fillRef idx="3"><a:schemeClr val="accent1"\/>/);
      expect(grouped).toMatch(/srgbClr val="FFFFFF"|<a:fontRef idx="minor"><a:schemeClr val="lt1"\/>/);
      const oval = a.find(sp => /prst="ellipse"/.test(sp))!;
      expect(oval).toMatch(/<a:solidFill><a:srgbClr val="4F81BD"|<a:fillRef idx="3"><a:schemeClr val="accent1"\/>/);
      /* (no words the colour of the slide on nothing) */
      for (const sp of a) if (/srgbClr val="FFFFFF"\/><\/a:solidFill><\/a:rPr>/.test(sp)) expect(/<p:spPr>[\s\S]*?<a:solidFill>/.test(sp) || /prst="ellipse"/.test(a[a.indexOf(sp) - 1] ?? '')).toBe(true);
    }
  });
  it('the table keeps its style and the parts it marks', () => {
    for (const b of all.slice(1)) expect(slideXml(b, 3)).toContain('<a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}</a:tableStyleId></a:tblPr>');
  });
  it('the shapes keep their order, in the group too, and their names', () => {
    const order = (x: string) => [...x.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)].map(m => m[2]).filter(n => n !== 'Text');
    for (const b of all.slice(1)) expect(order(slideXml(b, 3))).toEqual(order(orig));
  });
  it('nothing grows from one save to the next, and the slides not edited stay as they were', () => {
    for (const b of all.slice(2)) for (const n of [2, 3]) expect(shapes(slideXml(b, n))).toBe(shapes(slideXml(all[1], n)));
    for (const b of all.slice(1)) for (const n of [1, 4]) expect(slideXml(b, n)).toBe(slideXml(all[0], n));
    expect(slideXml(all[10], 3)).toContain('Grouped A e10');
    expect(slideXml(all[10], 2)).toContain('שלום עולם 456 e10');
  });
});
