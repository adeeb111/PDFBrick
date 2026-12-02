// @vitest-environment happy-dom
// 0.7.1 PT fixes in PowerPoint files: opening (shape sizes, placeholders, text styles, tables, colours, pictures) and
// saving slides (paragraphs, lists, tables, font sizes, links).
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { emptyPage, type DPage } from '../src/draw/model';
import { deck, shape, para, xfrm, CID, E } from './office-make';

const one = (xml: string, o?: Parameters<typeof deck>[1]) => pptxToSlides(deck([xml], o)).slides[0];
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const r = (v: number) => Math.round(v);
const slideXml = (html: string) => { const p: DPage = emptyPage(); p.frames.push({ id: 'TF:1', x: 10, y: 10, w: 300, h: 200, html }); const z = unzipSync(slidesToPptx([p], { w: 960, h: 540 }, 'T')); return { xml: strFromU8(z['ppt/slides/slide1.xml']), rels: strFromU8(z['ppt/slides/_rels/slide1.xml.rels']) }; };

describe('PowerPoint shapes open at their own size', () => {
  it('PT-007 text boxes, pictures, tables, groups and connectors with a creationId extension', () => {
    const s = one(shape(2, xfrm(72, 72, 400, 40), `<a:bodyPr/><a:lstStyle/>${para('Quarterly revenue')}`)
      + `<p:pic><p:nvPicPr><p:cNvPr id="3" name="Picture 2">${CID(3)}</p:cNvPr><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(500, 150, 200, 150)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
      + `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table 3">${CID(4)}</p:cNvPr><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(72, 300, 400, 60, '', 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="${E(200)}"/><a:gridCol w="${E(200)}"/></a:tblGrid><a:tr h="${E(30)}"><a:tc><a:txBody><a:bodyPr/>${para('Region')}</a:txBody><a:tcPr/></a:tc><a:tc><a:txBody><a:bodyPr/>${para('Sales')}</a:txBody><a:tcPr/></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
      + `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="8" name="Arrow">${CID(8)}</p:cNvPr><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(100, 400, 300, 0)}<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="28575"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`);
    const [box, table] = s.frames;
    expect([r(box.x), r(box.y), r(box.w), r(box.h)]).toEqual([72, 72, 400, 40]);
    expect([r(table.w), r(table.h)]).toEqual([400, 60]);
    expect([r(s.pics[0].w), r(s.pics[0].h)]).toEqual([200, 150]);
    expect(s.ink[0].pts.map(q => [r(q[0]), r(q[1])])).toEqual([[100, 400], [400, 400]]);
  });
  it('PT-007 the boxes of a group keep their own places', () => {
    const tb = (id: number, y: number, t: string) => shape(id, xfrm(100, y, 300, 40), `<a:bodyPr/><a:lstStyle/>${para(t)}`);
    const s = one(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="Group">${CID(5)}</p:cNvPr><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>${xfrm(100, 100, 300, 100).replace('</a:xfrm>', `<a:chOff x="${E(100)}" y="${E(100)}"/><a:chExt cx="${E(300)}" cy="${E(100)}"/></a:xfrm>`)}</p:grpSpPr>${tb(6, 100, 'label')}${tb(7, 150, 'value')}</p:grpSp>`);
    expect(s.frames.map(f => [r(f.y), r(f.w), r(f.h)])).toEqual([[100, 300, 40], [150, 300, 40]]);
  });
  it('PT-008 a text box wrapped in mc:AlternateContent opens', () => {
    const s = one(`<mc:AlternateContent><mc:Choice Requires="a14">${shape(9, xfrm(72, 72, 400, 40), `<a:bodyPr/><a:lstStyle/>${para('Text box with an equation in it')}`)}</mc:Choice><mc:Fallback>${shape(9, xfrm(72, 72, 400, 40), `<a:bodyPr/><a:lstStyle/>${para('fallback')}`)}</mc:Fallback></mc:AlternateContent>`);
    expect(s.frames.map(f => text(f.html))).toEqual(['Text box with an equation in it']);
  });
  it('PT-148 placeholders with no place of their own take the layout\'s', () => {
    const ph = (type: string, t: string) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="P"/><p:cNvSpPr/><p:nvPr><p:ph ${type}/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${para(t)}</p:txBody></p:sp>`;
    const layout = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(66, 29, 828, 100)}</p:spPr></p:sp>`
      + `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(66, 144, 828, 300)}</p:spPr></p:sp>`;
    const s = one(ph('type="title"', 'Quarterly results') + ph('idx="1"', 'Revenue up'), { layoutShapes: layout });
    expect(s.frames.map(f => [r(f.x), r(f.y), r(f.w)])).toEqual([[66, 29, 828], [66, 144, 828]]);
  });
  it('PT-168 hidden slides and turned text boxes are counted for the opening note', () => {
    const d = pptxToSlides(deck([{ xml: shape(2, xfrm(72, 72, 400, 40, ' rot="5400000"'), `<a:bodyPr/><a:lstStyle/>${para('turned')}`), show: '0' }, '']));
    expect(d.hidden).toBe(1);
    expect(d.turned).toBe(1);
  });
});

describe('PowerPoint text', () => {
  it('PT-189 bullet levels nest', () => {
    const s = one(shape(2, xfrm(72, 72, 500, 200), `<a:bodyPr/><a:lstStyle/>${para('Top level', '<a:pPr marL="285750" indent="-285750"><a:buChar char="•"/></a:pPr>')}${para('Second level', '<a:pPr marL="742950" lvl="1" indent="-285750"><a:buChar char="–"/></a:pPr>')}${para('Third level', '<a:pPr marL="1143000" lvl="2" indent="-228600"><a:buChar char="•"/></a:pPr>')}`));
    const h = s.frames[0].html.replace(/ style="[^"]*"/g, '');
    expect(h).toBe('<ul><li>Top level<ul><li>Second level<ul><li>Third level</li></ul></li></ul></li></ul>');
  });
  it('PT-190 bullets and sizes from the master\'s text styles', () => {
    const tx = '<p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="228600" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2800"/></a:lvl1pPr><a:lvl2pPr marL="685800" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2400"/></a:lvl2pPr></p:bodyStyle><p:otherStyle/>';
    const ph = (id: number, nv: string, xf: string, body: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="P"/><p:cNvSpPr/><p:nvPr>${nv}</p:nvPr></p:nvSpPr><p:spPr>${xf}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp>`;
    const s = one(ph(2, '<p:ph type="title"/>', xfrm(60, 30, 840, 80), para('Agenda')) + ph(3, '<p:ph idx="1"/>', xfrm(60, 130, 840, 350), para('Results') + para('By region', '<a:pPr lvl="1"/>') + para('Next steps')), { txStyles: tx });
    expect(s.frames[0].html).toMatch(/font-size:\s*44px/);
    const body = s.frames[1].html;
    expect(body.replace(/ style="[^"]*"/g, '')).toBe('<ul><li>Results<ul><li>By region</li></ul></li><li>Next steps</li></ul>');
    expect(body).toMatch(/font-size:\s*28px[^>]*>Results/);
    expect(body).toMatch(/font-size:\s*24px[^>]*>By region/);
  });
  it('PT-191 text shrunk to fit keeps its smaller size', () => {
    const s = one(shape(2, xfrm(60, 130, 300, 100), `<a:bodyPr><a:normAutofit fontScale="50000" lnSpcReduction="20000"/></a:bodyPr><a:lstStyle/>${para('One line', '', '<a:rPr lang="en-US" sz="2800"/>')}`));
    expect(s.frames[0].html).toMatch(/font-size:\s*14px/);
    expect(s.frames[0].html).toMatch(/line-height:\s*0\.88/);
  });
  it('PT-192 merged table cells open merged', () => {
    const tc = (body: string, a = '') => `<a:tc${a}><a:txBody><a:bodyPr/>${body}</a:txBody><a:tcPr/></a:tc>`, none = '<a:p><a:endParaRPr lang="en-US"/></a:p>';
    const s = one(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(72, 72, 450, 90, '', 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="${E(150)}"/><a:gridCol w="${E(150)}"/><a:gridCol w="${E(150)}"/></a:tblGrid>`
      + `<a:tr h="${E(30)}">${tc(para('Wide header'), ' gridSpan="2"')}${tc(none, ' hMerge="1"')}${tc(para('Tall'), ' rowSpan="2"')}</a:tr><a:tr h="${E(30)}">${tc(para('a'))}${tc(para('b'))}${tc(none, ' vMerge="1"')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
    const h = s.frames[0].html;
    expect(h).toMatch(/<td colspan="2"[^>]*>.*Wide header/);
    expect(h).toMatch(/<td rowspan="2"[^>]*>.*Tall/);
    expect((h.match(/<td/g) ?? []).length).toBe(4);
  });
  it('PT-193 theme colours keep their lighter and darker shades', () => {
    const s = one(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="R"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(72, 72, 300, 100)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="bg1"><a:lumMod val="85000"/></a:schemeClr></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${para('Grey note', '', '<a:rPr lang="en-US"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="50000"/><a:lumOff val="50000"/></a:schemeClr></a:solidFill></a:rPr>')}</p:txBody></p:sp>`);
    expect(s.frames[0].fill).toBe('#D9D9D9');
    expect(s.frames[0].html).toMatch(/color:\s*(#808080|rgb\(128, 128, 128\))/i);
  });
  it('PT-194 a cropped picture records its crop', () => {
    const d = pptxToSlides(deck([`<p:pic><p:nvPicPr><p:cNvPr id="3" name="Pic"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/><a:srcRect l="50000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(100, 100, 100, 200)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`]));
    expect(d.crops.get(d.slides[0].pics[0].id)).toEqual([0.5, 0, 0, 0]);
  });
});

describe('Saving slides to PowerPoint', () => {
  it('PT-012 text beside elements and paragraphs inside a DIV are paragraphs of their own', () => {
    const a = slideXml('Plain typed text <b>bold part</b> after').xml;
    expect(a).toContain('Plain typed text '); expect(a).toContain('bold part'); expect(a).toContain(' after');
    const b = slideXml('<div><p>First paragraph</p><p>Second paragraph</p></div>').xml;
    expect((b.match(/<a:p>/g) ?? []).length).toBe(2);
  });
  it('PT-154 a sub-list is its own level, not glued to its parent', () => {
    const x = slideXml('<ul><li>one</li><li>two<ul><li>two.a</li></ul></li></ul>').xml;
    expect(x).toMatch(/<a:t>two<\/a:t><\/a:r><\/a:p><a:p><a:pPr marL="571500" lvl="1"/);
    expect(x).toContain('<a:t>two.a</a:t>');
  });
  it('PT-210 font sizes are converted from their unit and kept within range', () => {
    const x = slideXml('<p style="font-size:20px">a <span style="font-size:0.75em">b</span> <span style="font-size:2em">c</span></p>').xml;
    expect(x).toContain('sz="1500"'); expect(x).toContain('sz="4000"'); expect(x).not.toMatch(/sz="(75|200)"/);
  });
  it('PT-209 table rows hold one cell per column, with vMerge cells under a rowspan', () => {
    const x = slideXml('<table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr><tr><td>D</td></tr></table>').xml;
    const rows = x.split('<a:tr ').slice(1);
    expect(rows.map(r => (r.match(/<a:tc[ >]/g) ?? []).length)).toEqual([2, 2, 2]);
    expect(rows[1]).toMatch(/<a:tc vMerge="1">/);
  });
  it('PT-464 links in table cells are kept', () => {
    const { xml, rels } = slideXml('<table><tr><td><a href="https://example.com/">site</a></td></tr></table>');
    expect(xml).toMatch(/<a:hlinkClick r:id="rIdH\d+"\/><\/a:rPr><a:t>site/);
    expect(rels).toContain('Target="https://example.com/"');
  });
});
