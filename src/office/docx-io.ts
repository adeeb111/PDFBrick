// Word files ↔ PDFBrick documents. The document body is HTML (the same rich text the editor uses);
// this turns it into WordprocessingML and back. Covers what everyday documents use: headings and
// styles, fonts and sizes, bold/italic/underline/strike, colour and highlight, alignment, spacing,
// bullets and numbering, tables with shading, pictures and page breaks.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { x, XML, zip, coreProps, imageSize, EMU } from '../rebuild/ooxml';
import { isPageNumberPart } from './pagenum';
import { sanitizeHtml } from '../text/sanitize';
import { STYLES } from '../text/word';
// elements found by their local name, whatever namespace prefix the file uses (some XML parsers do not match '*'
// or a namespace given this way); Word and PowerPoint reuse no local name across the namespaces read here
const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

const TW = (pt: number) => Math.round(pt * 20);
const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : v.endsWith('pt') ? parseFloat(v) : NaN);
const hex = (c: string) => {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(c);
  if (m) return m[4] !== undefined && Number(m[4]) === 0 ? '' : [m[1], m[2], m[3]].map(v => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const h = /^#([0-9a-f]{6})$/i.exec(c.trim()); return h ? h[1].toUpperCase() : '';
};
const firstFont = (f: string) => f.split(',')[0].trim().replace(/^["']|["']$/g, '');
const HEAD: Record<string, string> = { title: 'Title', subtitle: 'Subtitle', h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', quote: 'Quote', intense: 'IntenseQuote', code: 'Code', nospacing: 'NoSpacing' };

// ---------------------------------------------------------------- HTML → .docx
/** Pictures Word cannot take (WebP, GIF, SVG and others) are turned into PNG first, so none is dropped. */
export async function picturesForWord(html: string): Promise<string> {
  if (typeof document === 'undefined' || !/<img/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    if (/^data:image\/(png|jpeg);base64,/.test(src)) continue;
    try {
      const el = new Image(); el.crossOrigin = 'anonymous'; el.src = src; await el.decode();
      const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight;
      c.getContext('2d')!.drawImage(el, 0, 0); img.setAttribute('src', c.toDataURL('image/png'));
    } catch { /* a picture that cannot be read (a link that is not reachable) is left out, as before */ }
  }
  return doc.body.innerHTML;
}

export function htmlToDocx(html: string, page: { w: number; h: number; margin: number; numbers?: boolean }, title: string): Uint8Array {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const links: { rid: string; url: string }[] = [];
  const restarts: { id: number; abs: number; start: number }[] = [];
  const media: { name: string; bytes: Uint8Array; rid: string }[] = [];
  let pid = 1;
  type R = { b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; size?: number; font?: string; hl?: string; sup?: boolean; sub?: boolean; caps?: boolean; small?: boolean };
  const rpr = (r: R) => `<w:rPr>${r.font ? `<w:rFonts w:ascii="${x(r.font)}" w:hAnsi="${x(r.font)}" w:cs="${x(r.font)}" w:eastAsia="${x(r.font)}"/>` : ''}${r.b ? '<w:b/><w:bCs/>' : ''}${r.i ? '<w:i/><w:iCs/>' : ''}${r.caps ? '<w:caps/>' : ''}${r.small ? '<w:smallCaps/>' : ''}${r.s ? '<w:strike/>' : ''}${r.color ? `<w:color w:val="${r.color}"/>` : ''}${r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>` : ''}${r.hl ? `<w:shd w:val="clear" w:color="auto" w:fill="${r.hl}"/>` : ''}${r.u ? '<w:u w:val="single"/>' : ''}${r.sup ? '<w:vertAlign w:val="superscript"/>' : r.sub ? '<w:vertAlign w:val="subscript"/>' : ''}</w:rPr>`;
  const styleOf = (el: HTMLElement, base: R): R => {
    const r = { ...base }, st = el.style, t = el.tagName;
    if (t === 'B' || t === 'STRONG' || parseInt(st.fontWeight) >= 600 || st.fontWeight === 'bold') r.b = true;
    if (st.fontWeight === 'normal' || st.fontWeight === '400') r.b = false;
    if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') r.i = true;
    if (t === 'U' || /underline/.test(st.textDecoration + st.textDecorationLine)) r.u = true;
    if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(st.textDecoration + st.textDecorationLine)) r.s = true;
    if (t === 'SUP' || st.verticalAlign === 'super') r.sup = true;
    if (t === 'SUB' || st.verticalAlign === 'sub') r.sub = true;
    if (st.color) r.color = hex(st.color) || r.color;
    if (st.backgroundColor && el.tagName === 'SPAN') r.hl = hex(st.backgroundColor) || r.hl;
    if (st.fontSize && !Number.isNaN(px(st.fontSize))) r.size = px(st.fontSize);
    if (st.fontFamily) r.font = firstFont(st.fontFamily);
    if (st.textTransform === 'uppercase') r.caps = true;
    if (st.fontVariantCaps === 'small-caps' || st.fontVariant === 'small-caps') r.small = true;
    return r;
  };
  const runs = (node: Node, r: R): string => {
    let out = '';
    for (const n of node.childNodes) {
      // a tab character goes back to Word as a real tab (Word lines it up on its tab stops)
      if (n.nodeType === 3) { const t = (n as Text).data; if (t) out += `<w:r>${rpr(r)}${t.split('\t').map(part => (part ? `<w:t xml:space="preserve">${x(part)}</w:t>` : '')).join('<w:tab/>')}</w:r>`; continue; }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement;
      if (el.tagName === 'BR') { out += '<w:r><w:br/></w:r>'; continue; }
      if (el.tagName === 'IMG') { out += image(el as HTMLImageElement); continue; }
      // a link stays a link in Word (styled as Word shows links): #name goes to a place in the document, anything
      // else (a web page, a mail address, a file next to the document) is an outside link; script links are dropped
      const href = el.tagName === 'A' ? (el.getAttribute('href') ?? '').trim() : '';
      if (href && !/^(javascript|vbscript|data):/i.test(href)) {
        const look = runs(el, { ...styleOf(el, r), color: r.color ?? '0563C1', u: true });
        if (href.startsWith('#')) { if (href.length > 1) { out += `<w:hyperlink w:anchor="${x(href.slice(1))}">${look}</w:hyperlink>`; continue; } }
        else { const rid = `rIdLink${links.length + 1}`; links.push({ rid, url: href }); out += `<w:hyperlink r:id="${rid}">${look}</w:hyperlink>`; continue; }
      }
      if (/^(P|H1|H2|H3|DIV|UL|OL|TABLE|BLOCKQUOTE|PRE)$/.test(el.tagName)) continue; /* blocks inside inline content are handled by the caller */
      out += runs(el, styleOf(el, r));
    }
    return out;
  };
  const image = (img: HTMLImageElement) => {
    const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(img.getAttribute('src') || '');
    if (!m) return '';
    const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)), sz = imageSize(bytes);
    // a width of 50% is half the text width, not 50 points
    const maxW = page.w - 2 * page.margin, sw = img.style.width, w = Math.min(maxW, /%$/.test(sw) ? (maxW * parseFloat(sw)) / 100 : parseFloat(sw) || sz.w * 0.75), h = w * (sz.h / sz.w);
    const name = `image${media.length + 1}.${m[1] === 'png' ? 'png' : 'jpeg'}`, rid = `rIdImg${media.length + 1}`, id = pid++;
    media.push({ name, bytes, rid });
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU(w)}" cy="${EMU(h)}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(w)}" cy="${EMU(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const ppr = (el: HTMLElement, extra = '') => {
    const st = el.style, s = el.dataset.style ? HEAD[el.dataset.style] : el.tagName === 'H1' ? 'Heading1' : el.tagName === 'H2' ? 'Heading2' : el.tagName === 'H3' ? 'Heading3' : '';
    const jc = { center: 'center', right: 'right', justify: 'both' }[st.textAlign as string];
    const sp = [st.marginTop && `w:before="${TW(px(st.marginTop) || 0)}"`, st.marginBottom && `w:after="${TW(px(st.marginBottom) || 0)}"`, st.lineHeight && !Number.isNaN(Number(st.lineHeight)) && `w:line="${Math.round(Number(st.lineHeight) * 240)}" w:lineRule="auto"`].filter(Boolean).join(' ');
    // a left indent and a first-line indent (or a hanging one, written as a negative text-indent)
    const left = st.marginLeft ? px(st.marginLeft) || 0 : 0, first = st.textIndent ? px(st.textIndent) || 0 : 0;
    const ind = left || first ? `<w:ind${left ? ` w:left="${TW(left)}"` : ''}${first > 0 ? ` w:firstLine="${TW(first)}"` : first < 0 ? ` w:hanging="${TW(-first)}"` : ''}/>` : '';
    return `<w:pPr>${s ? `<w:pStyle w:val="${s}"/>` : ''}${el.dataset.break ? '<w:pageBreakBefore/>' : ''}${extra}${sp ? `<w:spacing ${sp}/>` : ''}${ind}${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>`;
  };
  const blocks = (parent: Element, level = 0, list?: { num: number }): string => {
    let out = '';
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) { if ((n as Text).data.trim()) out += `<w:p>${runs({ childNodes: [n] } as unknown as Node, {})}</w:p>`; continue; }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement, t = el.tagName;
      if (t === 'UL' || t === 'OL') {
        const type = el.style.listStyleType; let num = t === 'UL' ? 1 : type === 'lower-alpha' ? 3 : type === 'upper-alpha' ? 4 : type === 'lower-roman' ? 5 : type === 'upper-roman' ? 6 : 2;
        // each numbered list starts again from 1 (or its own start), as it does on the page: its own numbering
        if (t === 'OL' && !list) { const id = 7 + restarts.length; restarts.push({ id, abs: num - 1, start: Math.max(1, Number(el.getAttribute('start')) || 1) }); num = id; }
        out += blocks(el, list ? level + 1 : level, { num }); continue;
      }
      if (t === 'LI') {
        out += `<w:p>${ppr(el, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${Math.min(level, 8)}"/><w:numId w:val="${list?.num ?? 1}"/></w:numPr>`)}${runs(el, styleOf(el, {}))}</w:p>`;
        for (const sub of el.querySelectorAll(':scope > ul, :scope > ol')) out += blocks({ childNodes: [sub] } as unknown as Element, level, list);
        continue;
      }
      if (t === 'TABLE') { out += table(el as HTMLTableElement) + '<w:p/>'; continue; }
      if (t === 'DIV' && el.querySelector('p,h1,h2,h3,ul,ol,table')) { out += blocks(el, level, list); continue; }
      out += `<w:p>${ppr(el)}${runs(el, styleOf(el, {}))}</w:p>`;
    }
    return out;
  };
  const table = (t: HTMLTableElement) => {
    const cols = Math.max(...[...t.rows].map(r => [...r.cells].reduce((a, c) => a + c.colSpan, 0)), 1);
    const W = page.w - 2 * page.margin;
    // each column as wide as its cell on the first row says (% or px), the rest shared equally
    const first = [...(t.rows[0]?.cells ?? [])], set: (number | null)[] = [];
    for (const c of first) { const w = c.style.width, v = /%$/.test(w) ? (W * parseFloat(w)) / 100 : /px$/.test(w) ? parseFloat(w) * 0.75 : NaN; for (let k = 0; k < c.colSpan; k++) set.push(Number.isFinite(v) ? v / c.colSpan : null); }
    while (set.length < cols) set.push(null);
    const known = set.reduce<number>((a, v) => a + (v ?? 0), 0), unknown = set.filter(v => v === null).length;
    const widths = set.map(v => v ?? Math.max(18, (W - known) / Math.max(1, unknown))), scale = W / widths.reduce((a, b) => a + b, 0);
    const colW = widths.map(v => v * scale), spanW = (from: number, n: number) => colW.slice(from, from + n).reduce((a, b) => a + b, 0);
    const border = (c: HTMLElement) => { const b = c.style.borderTop || c.style.border; const col = hex(b.replace(/^.*?(rgb|#)/, '$1')); return b && !/none/.test(b) ? `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="${col || '000000'}"/>`).join('')}</w:tcBorders>` : ''; };
    // a cell spanning rows: Word keeps a continuation cell in each row below (vMerge), or every later cell shifts left
    const below: { left: number; span: number }[] = []; /* per grid column: rows still covered from above */
    const cellXml = (c: HTMLTableCellElement, col: number) => `<w:tc><w:tcPr><w:tcW w:w="${TW(spanW(col, c.colSpan))}" w:type="dxa"/>${c.colSpan > 1 ? `<w:gridSpan w:val="${c.colSpan}"/>` : ''}${c.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : ''}${border(c)}${hex(c.style.backgroundColor) ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(c.style.backgroundColor)}"/>` : ''}</w:tcPr>${(c.querySelector('p,ul,ol,h1,h2,h3') ? blocks(c) : `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${runs(c, styleOf(c, { color: hex(c.style.color) || undefined, b: parseInt(c.style.fontWeight) >= 600 }))}</w:p>`) || '<w:p/>'}</w:tc>`;
    const cont = (span: number, col: number) => `<w:tc><w:tcPr><w:tcW w:w="${TW(spanW(col, span))}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
    const rows = [...t.rows].map(tr => {
      let out = '', col = 0;
      const take = () => { while (below[col]?.left > 0) { const b = below[col]; out += cont(b.span, col); b.left--; col += b.span; } };
      for (const c of [...tr.cells]) {
        take();
        out += cellXml(c, col);
        if (c.rowSpan > 1) below[col] = { left: c.rowSpan - 1, span: c.colSpan };
        col += c.colSpan;
      }
      take();
      return `<w:tr>${out}</w:tr>`;
    }).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${TW(W)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${colW.map(w => `<w:gridCol w:w="${TW(w)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
  };
  const body = blocks(doc.body) || '<w:p/>';
  const footer = page.numbers ? `<w:footerReference w:type="default" r:id="rIdFt"/>` : '';
  const sect = `<w:sectPr>${footer}<w:pgSz w:w="${TW(page.w)}" w:h="${TW(page.h)}"/><w:pgMar w:top="${TW(page.margin)}" w:right="${TW(page.margin)}" w:bottom="${TW(page.margin)}" w:left="${TW(page.margin)}" w:header="${TW(page.margin / 2)}" w:footer="${TW(page.margin / 2)}" w:gutter="0"/></w:sectPr>`;
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const sty = (id: string, name: string, css: string, extra = '') => {
    const d = document.createElement('p'); d.setAttribute('style', css);
    const r = styleOf(d, {}); const s = d.style;
    return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${extra}<w:spacing w:before="${TW(px(s.marginTop) || 0)}" w:after="${TW(px(s.marginBottom) || 0)}"/>${s.textAlign === 'center' ? '<w:jc w:val="center"/>' : ''}</w:pPr>${rpr(r)}</w:style>`;
  };
  const styles = `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${STYLES.filter(s => HEAD[s.id]).map(s => sty(HEAD[s.id], s.label.replace(/^Heading (\d)$/, 'heading $1'), s.css, /^h\d$/.test(s.id) ? `<w:keepNext/><w:outlineLvl w:val="${Number(s.id[1]) - 1}"/>` : '')).join('')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:contextualSpacing/></w:pPr></w:style></w:styles>`;
  const lvl = (i: number, fmt: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 + i * 360}" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr>' : ''}</w:lvl>`;
  const abs = (id: number, fmt: string) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => fmt === 'bullet' ? lvl(i, 'bullet', ['•', '◦', '▪'][i % 3]) : lvl(i, i === 0 ? fmt : ['lowerLetter', 'lowerRoman'][i % 2], `%${i + 1}.`)).join('')}</w:abstractNum>`;
  const fmts = ['bullet', 'decimal', 'lowerLetter', 'upperLetter', 'lowerRoman', 'upperRoman'];
  const numbering = `${XML}<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fmts.map((f, i) => abs(i, f)).join('')}${fmts.map((_, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${i}"/></w:num>`).join('')}${restarts.map(r => `<w:num w:numId="${r.id}"><w:abstractNumId w:val="${r.abs}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${r.start}"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${page.numbers ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': coreProps(title),
    'word/document.xml': `${XML}<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`,
    'word/styles.xml': styles, 'word/numbering.xml': numbering,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${page.numbers ? '<Relationship Id="rIdFt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : ''}${media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}${links.map(l => `<Relationship Id="${l.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`,
  };
  if (page.numbers) files['word/footer1.xml'] = `${XML}<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  for (const m of media) files[`word/media/${m.name}`] = m.bytes;
  return zip(files);
}

// ---------------------------------------------------------------- .docx → HTML
export interface ImportedDoc { html: string; page: { w: number; h: number; margin: number; numbers?: boolean } }

// symbol fonts: the characters they show for their codes (the common ticks, boxes, bullets, arrows and Greek letters)
const WINGDINGS: Record<number, string> = { 0x6C: '\u25CF', 0x6E: '\u25A0', 0x6F: '\u25A1', 0x71: '\u2751', 0x76: '\u2756', 0xA1: '\u25CB', 0xA7: '\u25AA', 0xA8: '\u25FB', 0xD8: '\u27A2', 0xE0: '\u2192', 0xE8: '\u2794', 0xFB: '\u2718', 0xFC: '\u2714', 0xFD: '\u2612', 0xFE: '\u2611' };
const SYMBOL: Record<number, string> = { 0xA3: '\u2264', 0xA5: '\u221E', 0xAC: '\u2190', 0xAE: '\u2192', 0xB0: '\u00B0', 0xB1: '\u00B1', 0xB3: '\u2265', 0xB4: '\u00D7', 0xB7: '\u2022', 0xB9: '\u2260', 0xD6: '\u221A' };
const GREEK_UP = '\u0391\u0392\u03A7\u0394\u0395\u03A6\u0393\u0397\u0399\u03D1\u039A\u039B\u039C\u039D\u039F\u03A0\u0398\u03A1\u03A3\u03A4\u03A5\u03C2\u03A9\u039E\u03A8\u0396';
const GREEK_LO = '\u03B1\u03B2\u03C7\u03B4\u03B5\u03C6\u03B3\u03B7\u03B9\u03D5\u03BA\u03BB\u03BC\u03BD\u03BF\u03C0\u03B8\u03C1\u03C3\u03C4\u03C5\u03D6\u03C9\u03BE\u03C8\u03B6';
function symChar(font: string, hex: string): string {
  let c = parseInt(hex, 16);
  if (!Number.isFinite(c)) return '';
  // codes from F000 are a symbol font's own; Wingdings is the one most documents use for them
  const own = c >= 0xF000 && c <= 0xF0FF;
  if (own) c -= 0xF000;
  if (/wingdings/i.test(font) || (own && !/^symbol$/i.test(font.trim()) && WINGDINGS[c])) return WINGDINGS[c] ?? '\u25A1';
  if (/^symbol$/i.test(font.trim())) return SYMBOL[c] ?? (c >= 0x41 && c <= 0x5A ? GREEK_UP[c - 0x41] : c >= 0x61 && c <= 0x7A ? GREEK_LO[c - 0x61] : String.fromCharCode(c));
  return String.fromCharCode(c);
}

export function docxToHtml(bytes: Uint8Array): ImportedDoc {
  const z = safeUnzip(bytes);
  // the body is the document: without it this is not a Word file (or it is damaged), never a blank page
  if (!z['word/document.xml']) throw new Error('it has no document body (word/document.xml): it is damaged or not a Word file');
  const read = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  const xml = (p: string) => parseSafeXml(read(p) || '<x/>');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const doc = xml('word/document.xml'), rels = xml('word/_rels/document.xml.rels'), num = xml('word/numbering.xml'), stylesX = xml('word/styles.xml');
  const attr = (el: Element | null | undefined, name: string) => (el?.getAttributeNS(W, name) || el?.getAttribute(`w:${name}`)) ?? null;
  const kid = (el: Element | null | undefined, name: string) => (el ? [...el.children].find(c => c.localName === name) ?? null : null);
  const kids = (el: Element, name: string) => [...el.children].filter(c => c.localName === name);
  const rel = new Map([...rels.getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
  // the theme's colours, for text coloured by theme (accent1, text 1…) with no colour of its own written
  const theme = new Map<string, string>();
  if (z['word/theme/theme1.xml']) for (const e of new DOMParser().parseFromString(new TextDecoder().decode(z['word/theme/theme1.xml']), 'application/xml').getElementsByTagName('*')) {
    const c = e.getElementsByTagNameNS('*', 'srgbClr')[0]?.getAttribute('val') ?? e.getElementsByTagNameNS('*', 'sysClr')[0]?.getAttribute('lastClr');
    if (c && /^(dk1|lt1|dk2|lt2|accent[1-6]|hlink|folHlink)$/.test(e.localName)) theme.set(e.localName, c);
  }
  const themeName = (n: string) => ({ text1: 'dk1', dark1: 'dk1', background1: 'lt1', light1: 'lt1', text2: 'dk2', dark2: 'dk2', background2: 'lt2', light2: 'lt2', hyperlink: 'hlink', followedHyperlink: 'folHlink' } as Record<string, string>)[n] ?? n;
  // numbering: numId → level → format
  const absFmt = new Map<string, string[]>();
  for (const a of byLocal(num, 'abstractNum')) absFmt.set(attr(a, 'abstractNumId')!, kids(a, 'lvl').map(l => attr(kid(l, 'numFmt'), 'val') ?? 'decimal'));
  const numFmt = new Map<string, string[]>();
  for (const n of byLocal(num, 'num')) numFmt.set(attr(n, 'numId')!, absFmt.get(attr(kid(n, 'abstractNumId'), 'val') ?? '') ?? []);
  // which named styles are headings
  const styleName = new Map<string, string>();
  for (const s of byLocal(stylesX, 'style')) styleName.set(attr(s, 'styleId')!, (attr(kid(s, 'name'), 'val') ?? '').toLowerCase());
  const styleId = (sid: string | null) => { const n = sid ? styleName.get(sid) ?? sid.toLowerCase() : ''; return /^heading 1|^heading1/.test(n) ? 'h1' : /^heading 2|^heading2/.test(n) ? 'h2' : /^heading [3-9]|^heading[3-9]/.test(n) ? 'h3' : n === 'title' ? 'title' : n === 'subtitle' ? 'subtitle' : /quote/.test(n) ? (/intense/.test(n) ? 'intense' : 'quote') : n === 'no spacing' ? 'nospacing' : 'normal'; };
  const css = (id: string) => STYLES.find(s => s.id === id)?.css ?? STYLES[0].css;
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const HL: Record<string, string> = { yellow: '#FFFF00', green: '#00FF00', cyan: '#00FFFF', magenta: '#FF00FF', blue: '#0000FF', red: '#FF0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#C0C0C0', black: '#000000' };
  const runHtml = (r: Element): string => {
    const pr = kid(r, 'rPr');
    let s = '';
    for (const c of r.children) {
      if (c.localName === 't') s += esc(c.textContent ?? '');
      // a tab stays a tab (kept as written, four spaces wide), not a fixed space
      else if (c.localName === 'tab') s += '<span style="white-space:pre">\t</span>';
      else if (c.localName === 'br') s += attr(c, 'type') === 'page' ? '' : '<br>';
      // a carriage return is a line break; a non-breaking hyphen and an optional one keep their places; a symbol (a
      // tick from a symbol font) becomes the character it shows
      else if (c.localName === 'cr') s += '<br>';
      else if (c.localName === 'noBreakHyphen') s += '\u2011';
      else if (c.localName === 'softHyphen') s += '\u00AD';
      else if (c.localName === 'sym') s += esc(symChar(attr(c, 'font') ?? '', attr(c, 'char') ?? ''));
      else if (c.localName === 'drawing') {
        const blip = c.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 'blip')[0];
        const rid = blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip?.getAttribute('r:embed');
        const target = rid ? rel.get(rid) : null, data = target ? z[`word/${target.replace(/^\.?\//, '')}`] ?? z[target.replace(/^\//, '')] : null;
        const ext = c.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', 'extent')[0];
        // pictures a browser shows (PNG, JPEG, GIF, WebP, BMP); EMF and WMF drawings cannot be shown and are left out
        const kind = target ? (/\.png$/i.test(target) ? 'png' : /\.jpe?g$/i.test(target) ? 'jpeg' : /\.gif$/i.test(target) ? 'gif' : /\.webp$/i.test(target) ? 'webp' : /\.bmp$/i.test(target) ? 'bmp' : '') : '';
        if (data && target && kind) {
          let b = ''; for (let i = 0; i < data.length; i += 32768) b += String.fromCharCode(...data.subarray(i, i + 32768));
          const w = ext ? Number(ext.getAttribute('cx')) / 12700 : 0;
          s += `<img src="data:image/${kind};base64,${btoa(b)}"${w ? ` style="width:${Math.round(w)}px"` : ''}>`;
        }
      }
    }
    if (!s || !pr) return s;
    const st: string[] = [];
    const font = attr(kid(pr, 'rFonts'), 'ascii') ?? attr(kid(pr, 'rFonts'), 'hAnsi');
    if (font) st.push(`font-family:"${font}", "Noto Sans", "Noto Sans Bengali", "Noto Sans Arabic", "Noto Sans Devanagari"`);
    const sz = attr(kid(pr, 'sz'), 'val'); if (sz) st.push(`font-size:${Number(sz) / 2}px`);
    const cEl = kid(pr, 'color'), tc = attr(cEl, 'themeColor'), col0 = attr(cEl, 'val');
    const col = col0 && col0 !== 'auto' ? col0 : tc ? theme.get(themeName(tc)) : null; if (col) st.push(`color:#${col}`);
    const hl = attr(kid(pr, 'highlight'), 'val'), shd = attr(kid(pr, 'shd'), 'fill');
    if (hl && HL[hl]) st.push(`background-color:${HL[hl]}`); else if (shd && shd !== 'auto') st.push(`background-color:#${shd}`);
    const on = (n: string) => { const e = kid(pr, n); return !!e && attr(e, 'val') !== '0' && attr(e, 'val') !== 'false'; };
    if (on('b')) st.push('font-weight:700'); if (on('i')) st.push('font-style:italic'); if (on('caps')) st.push('text-transform:uppercase'); else if (on('smallCaps')) st.push('font-variant-caps:small-caps');
    const deco = [on('u') && attr(kid(pr, 'u'), 'val') !== 'none' ? 'underline' : '', on('strike') || on('dstrike') ? 'line-through' : ''].filter(Boolean).join(' ');
    if (deco) st.push(`text-decoration-line:${deco}`);
    const va = attr(kid(pr, 'vertAlign'), 'val');
    if (va === 'superscript') s = `<sup>${s}</sup>`; else if (va === 'subscript') s = `<sub>${s}</sub>`;
    return st.length ? `<span style="${st.join(';')}">${s}</span>` : s;
  };
  // a page break at the end of a paragraph, waiting for the paragraph after it
  let breakNext = false;
  const takeBreak = () => { const b = breakNext; breakNext = false; return b; };
  const paraHtml = (p: Element): { html: string; list?: { id: string; lvl: number } } => {
    const pr = kid(p, 'pPr'), sid = styleId(attr(kid(pr, 'pStyle'), 'val'));
    const jc = attr(kid(pr, 'jc'), 'val');
    const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' ? 'justify' : '';
    let inner = '';
    for (const c of p.children) {
      if (c.localName === 'r') inner += runHtml(c);
      else if (c.localName === 'hyperlink') {
        // a link to a web page or mail address comes in as a link; others (inside the document) as their text
        const url = rel.get(c.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", 'id') || c.getAttribute('r:id') || [...c.attributes].find(a => a.localName === 'id' || a.name.endsWith(':id'))?.value || '') ?? '', text = [...c.children].filter(r => r.localName === 'r').map(runHtml).join('');
        inner += /^(https?:|mailto:)/i.test(url) ? `<a href="${esc(url).replace(/"/g, "&quot;")}">${text}</a>` : text;
      }
      else if (c.localName === 'ins' || c.localName === 'smartTag') for (const r of c.children) if (r.localName === 'r') inner += runHtml(r);
    }
    // a page break with words before it in the paragraph starts the next paragraph on a new page; one before any
    // words starts this one there
    const pageBr = [...byLocal(p, 'br')].find(b => attr(b, 'type') === 'page');
    const wordsFirst = !!pageBr && byLocal(p, 't').some(t => (t.textContent ?? '').trim() && (t.compareDocumentPosition(pageBr) & 4));
    const brk = takeBreak() || !!kid(pr, 'pageBreakBefore') || (!!pageBr && !wordsFirst);
    if (wordsFirst) breakNext = true;
    const numPr: Element | null = kid(pr, 'numPr');
    // lists made with Word's "List Bullet" / "List Number" styles carry their numbering in the style
    const sname = styleName.get(attr(kid(pr, 'pStyle'), 'val') ?? '') ?? '';
    if (!numPr && /^list (bullet|number)/.test(sname)) { numFmt.set('__' + sname, [/bullet/.test(sname) ? 'bullet' : 'decimal']); return { html: inner || '<br>', list: { id: '__' + sname, lvl: Number(/(\d)$/.exec(sname)?.[1] ?? 1) - 1 } }; }
    const tag = /^h\d$/.test(sid) ? sid : sid === 'title' ? 'h1' : 'p';
    // the paragraph's own spacing and indents, over its style's (twentieths of a point)
    const sp = kid(pr, 'spacing'), ind = kid(pr, 'ind'), tw = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) / 20 : null);
    const own: string[] = [];
    const bf = tw(attr(sp, 'before')), af = tw(attr(sp, 'after')), ln = attr(sp, 'line'), rule = attr(sp, 'lineRule');
    if (bf !== null) own.push(`margin-top:${bf}px`); if (af !== null) own.push(`margin-bottom:${af}px`);
    if (ln && (!rule || rule === 'auto') && Number(ln) > 0) own.push(`line-height:${+(Number(ln) / 240).toFixed(2)}`);
    const left = tw(attr(ind, 'left') ?? attr(ind, 'start')), first = tw(attr(ind, 'firstLine')), hang = tw(attr(ind, 'hanging'));
    if (left) own.push(`margin-left:${left}px`); if (first) own.push(`text-indent:${first}px`); else if (hang) own.push(`text-indent:-${hang}px`);
    const style = css(sid) + (align ? `;text-align:${align}` : '') + (own.length ? `;${own.join(';')}` : '');
    const html = `<${tag} data-style="${sid}"${brk ? ' data-break="1"' : ''} style="${style}">${inner || '<br>'}</${tag}>`;
    return numPr ? { html: inner || '<br>', list: { id: attr(kid(numPr, 'numId'), 'val') ?? '1', lvl: Number(attr(kid(numPr, 'ilvl'), 'val') ?? 0) } } : { html };
  };
  const tableHtml = (t: Element): string => {
    // cells merged down (vMerge): the first carries a rowspan, so the rows below keep their columns
    const trs = kids(t, 'tr'), at = trs.map(tr => { let col = 0; return kids(tr, 'tc').map(tc => { const pr = kid(tc, 'tcPr'), span = Number(attr(kid(pr, 'gridSpan'), 'val') ?? 1), vm = kid(pr, 'vMerge'); const o = { tc, pr, col, span, cont: !!vm && attr(vm, 'val') !== 'restart' }; col += span; return o; }); });
    const down = (ri: number, col: number) => { let n = 1; while (at[ri + n]?.some(c => c.col === col && c.cont)) n++; return n; };
    // the column widths Word set (tblGrid), as shares of the table on its first row, so narrow columns stay narrow
    const tg = kid(t, 'tblGrid'), grid = (tg ? kids(tg, 'gridCol') : []).map(g => Number(attr(g, 'w')) || 0), gsum = grid.reduce((a, b) => a + b, 0);
    const widthOf = (col: number, span: number) => (gsum ? `;width:${+((grid.slice(col, col + span).reduce((a, b) => a + b, 0) / gsum) * 100).toFixed(2)}%` : '');
    return `<table data-style="grid" style="border-collapse:collapse;width:100%"><tbody>${at.map((row, ri) => `<tr>${row.map(({ tc, pr, col, span, cont }) => {
      if (cont) return '';
      const fill = attr(kid(pr, 'shd'), 'fill'), rs = kid(pr, 'vMerge') ? down(ri, col) : 1;
      return `<td${span > 1 ? ` colspan="${span}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''} style="border:0.75px solid #8E95A1;padding:2px 5px;vertical-align:top${fill && fill !== 'auto' ? `;background-color:#${fill}` : ''}${ri === 0 ? widthOf(col, span) : ''}">${bodyHtml(tc)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
  };
  const bodyHtml = (parent: Element): string => {
    let out = '', open: { id: string; lvl: number; tag: string }[] = [];
    const close = (to: number) => { while (open.length > to) out += `</li></${open.pop()!.tag}>`; };
    for (const c of parent.children) {
      if (c.localName === 'p') {
        const r = paraHtml(c);
        if (r.list) {
          const fmt = numFmt.get(r.list.id)?.[r.list.lvl] ?? 'decimal', tag = fmt === 'bullet' ? 'ul' : 'ol';
          const lt = { lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' }[fmt];
          if (open.length > r.list.lvl + 1) close(r.list.lvl + 1);
          if (open.length === r.list.lvl + 1) out += '</li>';
          while (open.length < r.list.lvl + 1) { open.push({ ...r.list, tag }); out += `<${tag}${lt ? ` style="list-style-type:${lt}"` : ''}>`; }
          out += `<li>${r.html}`;
        } else { close(0); out += r.html; }
      } else if (c.localName === 'tbl') { close(0); out += tableHtml(c); }
      else if (c.localName === 'sdt') { close(0); const content = kid(c, 'sdtContent'); if (content) out += bodyHtml(content); }
    }
    close(0);
    return out;
  };
  const body = byLocal(doc, 'body')[0];
  const sect = body ? kid(body, 'sectPr') : null;
  const pg = kid(sect, 'pgSz'), mar = kid(sect, 'pgMar');
  const w = pg ? Number(attr(pg, 'w')) / 20 : 595.28, h = pg ? Number(attr(pg, 'h')) / 20 : 841.89, margin = mar ? Math.round(Number(attr(mar, 'left') ?? 1440) / 20) : 72;
  // wide margins are kept as they are, up to a third of the page on each side (2.5 inches stays 2.5 inches)
  const most = Number.isFinite(w) && Number.isFinite(h) ? Math.min(w, h) / 3 : 144;
  // a footer with a page number field turns page numbers on
  const numbers = (sect ? kids(sect, 'footerReference') : []).some(f => { const t = rel.get(f.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || f.getAttribute('r:id') || ''); return !!t && isPageNumberPart(read(`word/${t.replace(/^\.?\//, '')}`)); });
  return { html: sanitizeHtml(body ? bodyHtml(body) : '', true), page: { w, h, margin: Math.max(18, Math.min(most, margin)), ...(numbers ? { numbers } : {}) } };
}
