// PDF → PowerPoint. Each page becomes a slide the same size.
//  layout – the page's art (shapes, colours, pictures) as the slide background, text as editable boxes
//  flow   – white slides with editable text boxes, tables and pictures where they were
//  exact  – each page as a picture
import { x, EMU, XML, zip, ORIGINAL_REL, coreProps, rtlText } from './ooxml';
import { placeOf, cellPieces, type RDoc, type Para, type Table } from './extract';

export type Mode = 'flow' | 'layout' | 'exact';
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

export function buildPptx(d: RDoc, mode: Mode, title: string, original?: Uint8Array, backgrounds?: Uint8Array[]): Uint8Array {
  // a slide is at most 56 inches (4032 pt) a side: a larger page is scaled down whole, keeping its shape, and its
  // content scaled with it (by the group below)
  const W0 = d.pages[0]?.w ?? 960, H0 = d.pages[0]?.h ?? 540, fit = Math.min(1, 4032 / Math.max(W0, H0));
  const W = W0 * fit, H = H0 * fit;
  const files: Record<string, string | Uint8Array> = {};
  /* (a logo on every slide is one picture in the file) */
  const had = new Map<Uint8Array, string>();
  let img = 0;
  const slides: string[] = [];
  d.pages.forEach((p, i) => {
    const rels: string[] = ['<Relationship Id="rIdL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'];
    let id = 2, shapes = '';
    const pic = (b: Uint8Array, px: number, py: number, pw: number, ph: number, name: string) => {
      const ext = b[0] === 0x89 ? 'png' : 'jpeg', rid = `rIdI${++img}`, file = had.get(b) ?? `image${img}.${ext}`;
      had.set(b, file); files[`ppt/media/${file}`] = b;
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${file}"/>`);
      const sid = id++;
      return `<p:pic><p:nvPicPr><p:cNvPr id="${sid}" name="${name} ${sid}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${EMU(px)}" y="${EMU(py)}"/><a:ext cx="${EMU(pw)}" cy="${EMU(ph)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    // a link on the page stays a link; sizes stay within what PowerPoint allows (1 to 4000 pt: PDF fine print can be
    // smaller than 1 pt)
    /* (a link to a place in the document goes to the slide of its page) */
    const link = (url: string) => {
      const to = placeOf(url), rid = `rIdH${rels.length}`;
      if (to && !d.pages[to.page]) return '';
      rels.push(to ? `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${to.page + 1}.xml"/>` : `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(url)}" TargetMode="External"/>`);
      return `<a:hlinkClick r:id="${rid}"${to ? ' action="ppaction://hlinksldjump"' : ''}/>`;
    };
    const rPr = (s: { size: number; bold: boolean; italic: boolean; color: string; font: string; link?: string }) => `<a:rPr lang="en-US" sz="${Math.min(400000, Math.max(100, Math.round(s.size * 100)))}" b="${s.bold ? 1 : 0}" i="${s.italic ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${s.color || '000000'}"/></a:solidFill><a:latin typeface="${x(s.font)}"/><a:cs typeface="${x(s.font)}"/>${s.link ? link(s.link) : ''}</a:rPr>`;
    const textBox = (b: Para) => {
      /* (a paragraph in Arabic, Hebrew or Urdu reads right to left, from the right) */
      const rtl = rtlText(b.spans.map(s => s.text).join('')), sid = id++, algn = b.align === 'center' ? 'ctr' : b.align === 'right' || rtl ? 'r' : 'l';
      return `<p:sp><p:nvSpPr><p:cNvPr id="${sid}" name="Text ${sid}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${EMU(b.x)}" y="${EMU(b.y - b.size * 0.1)}"/><a:ext cx="${EMU(b.w + b.size * 1.2)}" cy="${EMU(b.h + b.size * 0.3)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${algn}"${rtl ? ' rtl="1"' : ''}><a:lnSpc><a:spcPct val="${b.h > b.size * 1.6 ? 100000 : 90000}"/></a:lnSpc></a:pPr>${b.spans.map(s => `<a:r>${rPr(s)}<a:t>${x(s.text)}</a:t></a:r>`).join('')}</a:p></p:txBody></p:sp>`;
    };
    const tbl = (t: Table) => {
      const sid = id++, rh = t.h / Math.max(1, t.rows.length);
      return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${sid}" name="Table ${sid}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(t.x)}" y="${EMU(t.y)}"/><a:ext cx="${EMU(t.w)}" cy="${EMU(t.h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${mode === 'flow' ? 1 : 0}"/><a:tblGrid>${t.cols.map(c => `<a:gridCol w="${EMU(c)}"/>`).join('')}</a:tblGrid>${t.rows.map((r, ri) => `<a:tr h="${EMU(rh)}">${r.map((c, ci) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${cellPieces(c, t.links?.[ri]?.[ci]).map(q => { const sz = `lang="en-US" sz="${Math.min(400000, Math.max(100, Math.round(t.size * 100)))}"${mode === 'flow' && ri === 0 ? ' b="1"' : ''} dirty="0"`, h = q.link ? link(q.link) : ''; return `<a:r>${h ? `<a:rPr ${sz}>${h}</a:rPr>` : `<a:rPr ${sz}/>`}<a:t>${x(q.text)}</a:t></a:r>`; }).join('')}</a:p></a:txBody><a:tcPr marL="36000" marR="36000" marT="0" marB="0">${mode === 'flow' ? '<a:lnL w="6350"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill></a:lnB>' : ''}<a:noFill/></a:tcPr></a:tc>`).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    };
    const bg = backgrounds?.[i] ?? p.image;
    if (bg) shapes += pic(bg, 0, 0, p.w, p.h, 'Page');
    if (mode !== 'exact') for (const b of p.blocks) {
      if (b.kind === 'para') shapes += textBox(b);
      else if (b.kind === 'table') shapes += tbl(b);
      else if (!bg) { const im = b.jpg ?? b.png; if (im) shapes += pic(im, b.x, b.y, b.w, b.h, 'Picture'); }
    }
    // scale content of pages that differ in size from the first one
    const k = Math.min(W / p.w, H / p.h);
    const group = Math.abs(k - 1) > 0.01 ? `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id++}" name="Page"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(p.w * k)}" cy="${EMU(p.h * k)}"/><a:chOff x="0" y="0"/><a:chExt cx="${EMU(p.w)}" cy="${EMU(p.h)}"/></a:xfrm></p:grpSpPr>${shapes}</p:grpSp>` : shapes;
    files[`ppt/slides/slide${i + 1}.xml`] = `${XML}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${group}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
    slides.push(`slide${i + 1}.xml`);
  });
  const cx = Math.max(914400, Math.min(51206400, EMU(W))), cy = Math.max(914400, Math.min(51206400, EMU(H)));
  files['ppt/presentation.xml'] = `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  files['ppt/_rels/presentation.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>${slides.map((s, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/${s}"/>`).join('')}</Relationships>`;
  files['ppt/slideMasters/slideMaster1.xml'] = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdL1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;
  files['ppt/slideLayouts/slideLayout1.xml'] = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  files['ppt/theme/theme1.xml'] = THEME;
  files['docProps/core.xml'] = coreProps(title);
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>${original ? `<Relationship Id="rId3" Type="${ORIGINAL_REL}" Target="pdfbrick/original.pdf"/>` : ''}</Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="pdf" ContentType="application/pdf"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${slides.map(s => `<Override PartName="/ppt/slides/${s}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>`;
  if (original) files['pdfbrick/original.pdf'] = original;
  return zip(files);
}

const fill = (c: string) => `<a:solidFill><a:schemeClr val="${c}"/></a:solidFill>`;
const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PDFBrick"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:fillStyleLst><a:lnStyleLst><a:ln w="6350">${fill('phClr')}</a:ln><a:ln w="12700">${fill('phClr')}</a:ln><a:ln w="19050">${fill('phClr')}</a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
