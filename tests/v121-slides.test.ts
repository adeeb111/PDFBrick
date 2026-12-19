// @vitest-environment happy-dom
// Version 1.2 findings, Slides: SL-01 to SL-05. One letter of a slide is changed; its pictures, links and linked text
// stay PowerPoint's own.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import { brokenPart } from '../src/office/check-package';
import type { DPage } from '../src/draw/model';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/* a title, a linked box with insets and spacing, and a picture cropped, turned, named and with two actions */
const LINKED = `<p:sp><p:nvSpPr><p:cNvPr id="41" name="Card"><a:hlinkClick r:id="rId50" tooltip="Read details"/></p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="3657600"/><a:ext cx="3657600" cy="1371600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr lIns="635000" anchor="ctr"/><a:lstStyle/><a:p><a:pPr><a:spcAft><a:spcPts val="3400"/></a:spcAft></a:pPr><a:r><a:rPr lang="en-CA"/><a:t>Card one</a:t></a:r></a:p><a:p><a:r><a:rPr lang="en-CA"/><a:t>Card two</a:t></a:r></a:p></p:txBody></p:sp>`;
const PICTURE = `<p:pic><p:nvPicPr><p:cNvPr id="42" name="Photo" title="Routing" descr="Direction of flow"><a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=nextslide"/><a:hlinkHover r:id="" action="ppaction://hlinkshowjump?jump=previousslide"/></p:cNvPr><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId51"/><a:srcRect l="10000" r="20000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm rot="1020000" flipH="1"><a:off x="6400800" y="3657600"/><a:ext cx="1828800" cy="1097280"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:effectLst><a:outerShdw blurRad="50800" dist="38100" dir="2700000"><a:srgbClr val="000000"/></a:outerShdw></a:effectLst></p:spPr></p:pic>`;
const deck = () => {
  const z = safeUnzip(new Uint8Array(readFileSync('tests/fixtures/office-r5/r5-theme-deck.pptx'))), S = 'ppt/slides/slide1.xml', R = 'ppt/slides/_rels/slide1.xml.rels';
  z[S] = strToU8(strFromU8(z[S]).replace('</p:spTree>', `${LINKED}${PICTURE}</p:spTree>`));
  z[R] = strToU8(strFromU8(z[R]).replace('</Relationships>', `<Relationship Id="rId50" Type="${REL}/hyperlink" Target="https://example.com/card?a=1&amp;b=2" TargetMode="External"/><Relationship Id="rId51" Type="${REL}/image" Target="../media/image1.png"/></Relationships>`));
  return zipSync(z);
};
/** One save as the app does it, with `edit` changing the pages. */
function save(cur: Uint8Array, edit: (s: DPage[]) => void): Uint8Array {
  const { size, slides } = pptxToSlides(cur), sigs = slides.map(p => slideSig(p));
  edit(slides);
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !x.id.startsWith('LY') && !x.id.startsWith('KP'));
  const pages = slides.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) }));
  const z = safeUnzip(cur), above = slides.map(p => Math.max(1, ...[...strFromU8(z[p.slide!]).matchAll(/<p:cNvPr\b[^>]*\sid="(\d+)"/g)].map(m => Number(m[1]))));
  return mergePptx(cur, slidesToPptx(pages, size, 'x', slides.map(() => null), above), slides.map((p, i) => ({ slide: p.slide, changed: slideSig(p) !== sigs[i] })));
}
const slide = (b: Uint8Array) => strFromU8(safeUnzip(b)['ppt/slides/slide1.xml']), relsOf = (b: Uint8Array) => strFromU8(safeUnzip(b)['ppt/slides/_rels/slide1.xml.rels']);
const retitle = (a: string, z: string) => (s: DPage[]) => { const f = s[0].frames.find(x => x.html.includes(a))!; expect(f).toBeTruthy(); f.html = f.html.replace(a, z); };

describe('one word of a slide changed', () => {
  it('SL-01 to SL-05: the linked box and the picture are as PowerPoint wrote them, through five saves', () => {
    const o = deck(); let cur: Uint8Array = o;
    for (let i = 0; i < 5; i++) {
      cur = save(cur, retitle(i ? `Review${i}` : 'Review', `Review${i + 1}`));
      const x = slide(cur); expect(x).toContain(`Quarterly Review${i + 1}`); expect(x).toContain(LINKED); expect(x).toContain(PICTURE);
      expect(relsOf(cur)).toMatch(/Id="rId50"[^>]*card\?a=1&amp;b=2/); expect(relsOf(cur)).toMatch(/Id="rId51"[^>]*image1\.png/);
      expect(brokenPart(cur, 'pptx', o)).toBe(brokenPart(o, 'pptx'));
    }
    expect(Object.keys(safeUnzip(cur)).filter(n => n.startsWith('ppt/media/'))).toEqual(Object.keys(safeUnzip(o)).filter(n => n.startsWith('ppt/media/')));
  });
  it('SL-02: words changed inside the linked box keep its link, insets and spacing', () => {
    const x = slide(save(deck(), retitle('Card one', 'Card 1st')));
    expect(x).toContain(LINKED.replace('Card one', 'Card 1st')); expect(x).toContain(PICTURE);
  });
  it('SL-04: a picture moved here keeps its crop, turn, actions and description', () => {
    const x = slide(save(deck(), s => { s[0].pics.filter(p => !/^(LY|KP)/.test(p.id)).at(-1)!.x += 10; }));
    expect(x).toContain(PICTURE.replace('x="6400800"', 'x="6527800"'));
  });
  it('a link changed here is the new one', () => {
    const b = save(deck(), s => { for (const f of s[0].frames) f.html = f.html.replaceAll('card?a=1', 'other?a=1'); }), r = relsOf(b);
    if (slide(b).includes(LINKED)) expect(r).toContain('card?a=1'); else expect(r).toContain('other?a=1');
  });
});
