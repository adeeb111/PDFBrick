// @vitest-environment happy-dom
// WEBSPACES-1: placeholders with no place of their own (as python-pptx writes them) take it from the layout, then the
// master, then a usual box; never a zero-width box that stacks one letter per line.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { pptxToSlides } from '../src/office/pptx-io';
import { deck, para, xfrm } from './office-make';

const r = (v: number) => Math.round(v);
/* the file as python-pptx wrote it; its <?xml version='1.0'?> (single quotes) is read by browsers but not by the
   test DOM, so those are written with double quotes here */
const pythonPptx = () => zipSync(Object.fromEntries(Object.entries(unzipSync(new Uint8Array(readFileSync('tests/fixtures/slides-python-pptx.pptx'))))
  .map(([k, v]) => [k, /\.(xml|rels)$/.test(k) ? strToU8(strFromU8(v).replace(/^<\?xml[^>]*\?>/, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')) : v])));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const ph = (attrs: string, xf: string, t: string) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="P"/><p:cNvSpPr/><p:nvPr><p:ph ${attrs}/></p:nvPr></p:nvSpPr><p:spPr>${xf}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${t ? para(t) : ''}</p:txBody></p:sp>`;

describe('placeholders with no place of their own', () => {
  it('a python-pptx deck: the layout has none either, so the master\'s places are used', () => {
    const { slides } = pptxToSlides(pythonPptx());
    const [title, body] = slides[0].frames;
    expect(text(title.html)).toBe('Slide 1');
    expect(text(body.html)).toBe('Point A0 Point B0');
    /* the master's title (457200, 274638, 8229600 x 1143000 EMU) and body (457200, 1600200, 8229600 x 4525963) */
    expect([r(title.x), r(title.y), r(title.w), r(title.h)]).toEqual([36, 22, 648, 90]);
    expect([r(body.x), r(body.y), r(body.w), r(body.h)]).toEqual([36, 126, 648, 356]);
  });
  it('the layout\'s place is used when it has one, matched by idx, then by type (ctrTitle is a title)', () => {
    const layout = ph('type="ctrTitle"', xfrm(60, 30, 800, 100), '') + ph('type="body" idx="7"', xfrm(60, 150, 800, 300), '');
    const s = pptxToSlides(deck([ph('type="title"', '', 'Heading') + ph('idx="7"', '', 'Words')], { layoutShapes: layout })).slides[0];
    expect(s.frames.map(f => [r(f.x), r(f.y), r(f.w), r(f.h)])).toEqual([[60, 30, 800, 100], [60, 150, 800, 300]]);
  });
  it('with nothing on the layout or master, a title across the top and the body below it', () => {
    const s = pptxToSlides(deck([ph('type="title"', '', 'Heading') + ph('idx="1"', '', 'Words')])).slides[0];
    const [title, body] = s.frames;
    expect(title.w).toBeGreaterThan(100);
    expect(body.w).toBeGreaterThan(100);
    expect(body.y).toBeGreaterThanOrEqual(title.y + title.h);
  });
  it('a date, footer or number with no place anywhere is a small box at the bottom, and a linked picture is counted', () => {
    const got = pptxToSlides(deck([ph('type="dt" idx="10"', '', 'Today') + '<p:pic><p:nvPicPr><p:cNvPr id="9" name="L"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:link="rId77"/></p:blipFill><p:spPr>' + xfrm(10, 10, 50, 50) + '</p:spPr></p:pic>']));
    expect(got.slides[0].frames[0].h).toBeLessThan(40);
    expect(got.unseen).toBe(1);
  });
});
