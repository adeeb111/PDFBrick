// PDF → Word. Three modes:
//  flow   – editable text that reflows: headings, paragraphs, lists, tables, pictures
//  layout – looks like the PDF: each page's art as a background, every paragraph and table
//           placed where it was, still editable
//  exact  – every page as a picture (looks identical, not editable)
import { x, EMU, TW, XML, zip, ORIGINAL_REL, coreProps, rtlText } from './ooxml';
import { placeOf, cellPieces, type RDoc, type RPage, type Block, type Para, type Table, type Span } from './extract';
import { joinTables } from './join';

/** The block a link to a place in the document goes to, among the pages as they are written: on its page, the first
 *  block reaching below the place (a contents entry's heading), else the page's first; a page left with nothing of
 *  its own (the rest of a table joined to the page before) gives the next block written. */
function blockAt(pages: RPage[], to: { page: number; y?: number }): Block | undefined {
  for (let q = to.page; q < pages.length && q >= 0; q++) {
    const bs = pages[q].blocks;
    if (!bs.length) continue;
    if (q !== to.page || to.y === undefined) return bs[0];
    const y = to.y, below = bs.filter(b => b.y + b.h > y - 2);
    return below.length ? below.reduce((a, b) => (b.y < a.y ? b : a)) : bs[bs.length - 1];
  }
  return undefined;
}

export type Mode = 'flow' | 'layout' | 'exact';

export function buildDocx(d: RDoc, mode: Mode, title: string, original?: Uint8Array, backgrounds?: Uint8Array[]): Uint8Array {
  const media: { name: string; bytes: Uint8Array; rid: string }[] = [];
  /* (a logo on every page is one picture in the file) */
  const had = new Map<Uint8Array, (typeof media)[number]>();
  const addImg = (b: Uint8Array) => { const one = had.get(b); if (one) return one; const ext = b[0] === 0x89 ? 'png' : 'jpeg'; const m = { name: `image${media.length + 1}.${ext}`, bytes: b, rid: `rIdImg${media.length + 1}` }; media.push(m); had.set(b, m); return m; };
  let shapeId = 1;

  // a link on the page stays a link: to its web or mail address, or to a bookmark where it goes in the document
  const links: string[] = [];
  const written = mode === 'flow' ? joinTables(d.pages) : d.pages;
  /* (each block a link goes to, with its bookmark: found before any is written, as a link may go back or ahead) */
  const marks = new Map<Block, { id: number; name: string }>(), anchorOf = new Map<string, string>();
  const want = (link: string | undefined) => {
    const to = placeOf(link); if (!to || anchorOf.has(link!)) return;
    const b = blockAt(written, to); if (!b) return;
    let m = marks.get(b);
    if (!m) { m = { id: marks.size + 1, name: `_Link${marks.size + 1}` }; marks.set(b, m); }
    anchorOf.set(link!, m.name);
  };
  if (mode !== 'exact') for (const p of written) for (const b of p.blocks) {
    if (b.kind === 'para') for (const s of b.spans) want(s.link);
    else if (b.kind === 'table') for (const r of b.links ?? []) for (const c of r) for (const l of c) want(l.link);
  }
  const mark = (b: Block) => { const m = marks.get(b); return m ? `<w:bookmarkStart w:id="${m.id}" w:name="${m.name}"/><w:bookmarkEnd w:id="${m.id}"/>` : ''; };
  const linked = (s: Span) => ({ ...s, color: s.color && s.color !== '000000' ? s.color : '0563C1' });
  const run = (s: Span, forceSize?: number) => {
    if (!s.link) return runOf(s, forceSize);
    if (placeOf(s.link)) { const a = anchorOf.get(s.link); return a ? `<w:hyperlink w:anchor="${a}" w:history="1">${runOf(linked(s), forceSize, true)}</w:hyperlink>` : runOf(s, forceSize); }
    return `<w:hyperlink r:id="rIdLink${links.push(s.link)}">${runOf(linked(s), forceSize, true)}</w:hyperlink>`;
  };
  /* a size in half points, never 0 (PDF fine print can be smaller than a quarter point; Word's least is one half point) */
  const halfPts = (pt: number) => Math.max(1, Math.round(pt * 2));
  const runOf = (s: Span, forceSize?: number, u = false) => `<w:r><w:rPr><w:rFonts w:ascii="${x(s.font)}" w:hAnsi="${x(s.font)}" w:cs="${x(s.font)}" w:eastAsia="${x(s.font)}"/>${s.bold ? '<w:b/><w:bCs/>' : ''}${s.italic ? '<w:i/><w:iCs/>' : ''}${s.color && s.color !== '000000' ? `<w:color w:val="${s.color}"/>` : ''}<w:sz w:val="${halfPts(forceSize ?? s.size)}"/><w:szCs w:val="${halfPts(forceSize ?? s.size)}"/>${u ? '<w:u w:val="single"/>' : ''}${rtlText(s.text) ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${x(s.text)}</w:t></w:r>`;
  // (alignment comes after spacing and indents, in the order Word's file format sets)
  /* (a paragraph in Arabic, Hebrew or Urdu reads right to left: it starts at the right, where Word puts it with no
     alignment of its own; a left or right one there would be taken as its start or end) */
  const rtlPara = (p: Para) => rtlText(p.spans.map(s => s.text).join(''));
  const bidi = (p: Para) => (rtlPara(p) ? '<w:bidi/>' : '');
  const jc = (p: Para) => (p.align === 'left' || (rtlPara(p) && p.align !== 'center') ? '' : `<w:jc w:val="${p.align === 'center' ? 'center' : 'right'}"/>`);
  const style = (p: Para) => (p.heading ? `<w:pStyle w:val="Heading${p.heading}"/>` : p.list ? '<w:pStyle w:val="ListParagraph"/>' : '');

  const inlinePic = (b: Uint8Array, wPt: number, hPt: number) => {
    const m = addImg(b), id = shapeId++;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU(wPt)}" cy="${EMU(hPt)}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${m.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(wPt)}" cy="${EMU(hPt)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const anchoredPic = (b: Uint8Array, xPt: number, yPt: number, wPt: number, hPt: number, behind: boolean) => {
    const m = addImg(b), id = shapeId++;
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${behind ? 1 : 2 + id}" behindDoc="${behind ? 1 : 0}" locked="${behind ? 1 : 0}" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${EMU(xPt)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${EMU(yPt)}</wp:posOffset></wp:positionV><wp:extent cx="${EMU(wPt)}" cy="${EMU(hPt)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${m.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(wPt)}" cy="${EMU(hPt)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  };
  const table = (t: Table, float?: { x: number; y: number }) => {
    /* the last column ends where its longest text does: the cells' own margins and line come on top, or that text wraps */
    const cols = t.cols.map((w, k, all) => (k === all.length - 1 ? w + 5 : w));
    const grid = cols.map(w => `<w:gridCol w:w="${TW(w)}"/>`).join('');
    const pos = float ? `<w:tblpPr w:leftFromText="0" w:rightFromText="0" w:horzAnchor="page" w:vertAnchor="page" w:tblpX="${TW(float.x)}" w:tblpY="${TW(float.y)}"/><w:tblOverlap w:val="overlap"/>` : '';
    const borders = mode === 'layout' ? '' : '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="A6A6A6"/><w:left w:val="single" w:sz="4" w:color="A6A6A6"/><w:bottom w:val="single" w:sz="4" w:color="A6A6A6"/><w:right w:val="single" w:sz="4" w:color="A6A6A6"/><w:insideH w:val="single" w:sz="4" w:color="A6A6A6"/><w:insideV w:val="single" w:sz="4" w:color="A6A6A6"/></w:tblBorders>';
    const rh = t.h / Math.max(1, t.rows.length);
    const trPr = float ? `<w:trPr><w:trHeight w:val="${TW(rh)}" w:hRule="exact"/></w:trPr>` : '';
    /* (Word repeats the heading row on each page the table runs over) */
    const rows = t.rows.map((r, ri) => `<w:tr>${!ri && mode === 'flow' && t.rows.length > 1 ? '<w:trPr><w:tblHeader/></w:trPr>' : trPr}${r.map((c, ci) => `<w:tc><w:tcPr><w:tcW w:w="${TW(cols[ci] ?? cols[cols.length - 1] ?? 72)}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${c ? cellPieces(c, t.links?.[ri]?.[ci]).map(q => run({ text: q.text, link: q.link, size: t.size, bold: ri === 0 && mode === 'flow', italic: false, color: '000000', font: 'Calibri' })).join('') : ''}</w:p></w:tc>`).join('')}</w:tr>`).join('');
    /* (a bookmark where a link goes to the table: in a paragraph of its own just before it) */
    return `${marks.has(t) ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>${mark(t)}</w:p>` : ''}<w:tbl><w:tblPr>${pos}<w:tblW w:w="0" w:type="auto"/>${borders}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
  };
  const sect = (w: number, h: number, margin: number, last: boolean) => {
    const s = `<w:sectPr><w:pgSz w:w="${TW(w)}" w:h="${TW(h)}"${w > h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${TW(margin)}" w:right="${TW(margin)}" w:bottom="${TW(margin)}" w:left="${TW(margin)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    return last ? s : `<w:p><w:pPr>${s}</w:pPr></w:p>`;
  };

  let body = '';
  if (mode === 'flow') {
    const first = d.pages[0] ?? { w: 595, h: 842, blocks: [] };
    /* (block by block: a long document's blocks are too many to spread into Math.min at once) */
    const left = Math.max(36, Math.min(90, d.pages.reduce((m, p) => p.blocks.reduce((n, b) => Math.min(n, b.x), m), 72)));
    const textW = first.w - 2 * left;
    // a page of another size or orientation starts a section of its own (a landscape page stays landscape)
    let cur = first;
    written.forEach((p, pi) => {
      /* (a page that held only the rest of a table is in that table) */
      if (pi && !p.blocks.length && d.pages[pi].blocks.length) return;
      if (pi && (Math.abs(p.w - cur.w) > 1 || Math.abs(p.h - cur.h) > 1)) { body += sect(cur.w, cur.h, left, false); cur = p; }
      else if (pi) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      for (const b of p.blocks) {
        if (b.kind === 'para') body += `<w:p><w:pPr>${style(b)}${bidi(b)}<w:spacing w:after="${TW(Math.min(12, b.size * 0.6))}"/>${b.x - left > 20 && b.align === 'left' && !rtlPara(b) ? `<w:ind w:left="${TW(b.x - left)}"/>` : ''}${jc(b)}</w:pPr>${mark(b)}${b.spans.map(s => run(s)).join('')}</w:p>`;
        else if (b.kind === 'table') body += table(b) + '<w:p/>';
        else { const img = b.jpg ?? b.png; if (img) { const k = Math.min(1, textW / b.w); body += `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${mark(b)}${inlinePic(img, b.w * k, b.h * k)}</w:p>`; } }
      }
    });
    body += sect(cur.w, cur.h, left, true);
  } else {
    d.pages.forEach((p, pi) => {
      const last = pi === d.pages.length - 1;
      let pageXml = '';
      const bg = backgrounds?.[pi] ?? p.image;
      if (bg) pageXml += `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${anchoredPic(bg, 0, 0, p.w, p.h, true)}</w:p>`;
      if (mode === 'layout') for (const b of p.blocks) {
        if (b.kind === 'para') {
          // each paragraph sits in its own frame at its place on the page
          const fp = `<w:framePr w:w="${TW(b.w + b.size * 1.5)}" w:hAnchor="page" w:vAnchor="page" w:x="${TW(b.x)}" w:y="${TW(b.y - b.size * 0.15)}" w:wrap="around"/>`;
          pageXml += `<w:p><w:pPr>${fp}${bidi(b)}<w:spacing w:before="0" w:after="0" w:line="${Math.round(b.size * 1.18 * 20)}" w:lineRule="exact"/>${jc(b)}</w:pPr>${mark(b)}${b.spans.map(s => run(s)).join('')}</w:p>`;
        } else if (b.kind === 'table') pageXml += table(b, { x: b.x, y: b.y }) + '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
        else if (!bg) { const img = b.jpg ?? b.png; if (img) pageXml += `<w:p>${mark(b)}${anchoredPic(img, b.x, b.y, b.w, b.h, false)}</w:p>`; }
      }
      body += pageXml + sect(p.w, p.h, 0, last);
    });
  }

  const doc = `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`;
  const H = (n: number, sz: number, color: string) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 240 : 120}" w:after="60"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  const styles = `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${H(1, 32, '2F5496')}${H(2, 26, '2F5496')}${H(3, 24, '1F3763')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:ind w:left="360"/></w:pPr></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const rels = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${links.map((u, k) => `<Relationship Id="rIdLink${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(u)}" TargetMode="External"/>`).join('')}</Relationships>`;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="pdf" ContentType="application/pdf"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>${original ? `<Relationship Id="rId3" Type="${ORIGINAL_REL}" Target="pdfbrick/original.pdf"/>` : ''}</Relationships>`,
    'docProps/core.xml': coreProps(title),
    'word/document.xml': doc, 'word/styles.xml': styles, 'word/_rels/document.xml.rels': rels,
  };
  for (const m of media) files[`word/media/${m.name}`] = m.bytes;
  if (original) files['pdfbrick/original.pdf'] = original;
  return zip(files);
}
