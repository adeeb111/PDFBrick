// Presentations: each slide is a PDF page with PDFBrick drawings on it (text boxes, shapes, lines,
// tables, pictures). These turn that into a PowerPoint file and back, keeping things editable.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { x, EMU, XML, zip, coreProps } from '../rebuild/ooxml';
import { bbOf, uid, emptyPage, type DPage, type DFrame, type DBox } from '../draw/model';
import { linkRoute } from '../draw/display';
import { sanitizeHtml } from '../text/sanitize';
import { cssStack } from '../text/fonts';
// elements found by their local name, whatever namespace prefix the file uses (some XML parsers do not match '*'
// or a namespace given this way); Word and PowerPoint reuse no local name across the namespaces read here
const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const hex6 = (c?: string) => (c ?? '').replace('#', '').toUpperCase().slice(0, 6) || '000000';
const rgbHex = (c: string) => { const m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c); return m ? [m[1], m[2], m[3]].map(v => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase() : /^#[0-9a-f]{6}$/i.test(c) ? c.slice(1).toUpperCase() : ''; };

/** HTML paragraphs → DrawingML paragraphs. link: gives the relationship id for a web or mail link (the slide's own list of links); without it links are text.
 *  tables: where each table sits, as the height of the text before it. */
function htmlParas(html: string, tables?: { el: HTMLTableElement; before: number }[], link?: (url: string) => string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const paras: string[] = [];
  let height = 0;
  const runs = (node: Node, st: { b?: boolean; i?: boolean; u?: boolean; size?: number; color?: string; font?: string; rid?: string }): string => {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = (n as Text).data; if (t) out += `<a:r><a:rPr lang="en-US"${st.size ? ` sz="${Math.round(st.size * 100)}"` : ''} b="${st.b ? 1 : 0}" i="${st.i ? 1 : 0}"${st.u ? ' u="sng"' : ''} dirty="0">${st.color ? `<a:solidFill><a:srgbClr val="${st.color}"/></a:solidFill>` : ''}${st.font ? `<a:latin typeface="${x(st.font)}"/><a:cs typeface="${x(st.font)}"/>` : ''}${st.rid ? `<a:hlinkClick r:id="${st.rid}"/>` : ''}</a:rPr><a:t>${x(t)}</a:t></a:r>`; continue; }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement, s = el.style, t = el.tagName;
      if (t === 'BR') { out += '<a:br/>'; continue; }
      // a web or mail link stays a link in PowerPoint
      const href = t === 'A' ? el.getAttribute('href') ?? '' : '';
      const rid = link && /^(https?:|mailto:)/i.test(href) ? link(href) : st.rid;
      out += runs(el, { rid, b: st.b || t === 'B' || t === 'STRONG' || parseInt(s.fontWeight) >= 600, i: st.i || t === 'I' || t === 'EM' || s.fontStyle === 'italic', u: st.u || t === 'U' || /underline/.test(s.textDecorationLine), size: s.fontSize ? parseFloat(s.fontSize) : st.size, color: rgbHex(s.color) || st.color, font: s.fontFamily ? s.fontFamily.split(',')[0].replace(/["']/g, '').trim() : st.font });
    }
    return out;
  };
  // a list's own bullet (list-style-type: "►") goes out as that character
  const bulletOf = (el: HTMLElement) => /^\s*["'](.+?)\s*["']\s*$/.exec(el.style.listStyleType)?.[1] || '•';
  const walk = (parent: Element, bullet = '') => {
    for (const el of parent.children) {
      const t = el.tagName;
      if (t === 'UL' || t === 'OL') { walk(el, t === 'UL' ? bulletOf(el as HTMLElement) : '1'); continue; }
      if (t === 'TABLE' && tables) { tables.push({ el: el as HTMLTableElement, before: height }); continue; }
      if (t === 'TABLE') { for (const r of (el as HTMLTableElement).rows) paras.push(`<a:p>${runs({ childNodes: [document.createTextNode([...r.cells].map(c => c.textContent?.trim()).join('   '))] } as unknown as Node, {})}</a:p>`); continue; }
      const s = (el as HTMLElement).style, algn = { center: 'ctr', right: 'r', justify: 'just' }[s.textAlign as string];
      const bu = t === 'LI' ? (bullet !== '1' ? `<a:buChar char="${x(bullet || '•')}"/>` : '<a:buAutoNum type="arabicPeriod"/>') : '<a:buNone/>';
      // the height this paragraph takes, from its largest text, so a table after it is placed below it
      const sizes = [s.fontSize, ...[...el.querySelectorAll<HTMLElement>('[style*="font-size"]')].map(e => e.style.fontSize)].map(v => parseFloat(v ?? '')).filter(v => v > 0);
      height += (sizes.length ? Math.max(...sizes) : 18) * 1.2;
      paras.push(`<a:p><a:pPr${algn ? ` algn="${algn}"` : ''}${t === 'LI' ? ' marL="285750" indent="-285750"' : ''}>${bu}</a:pPr>${runs(el, { size: s.fontSize ? parseFloat(s.fontSize) : undefined, color: rgbHex(s.color) || undefined, b: parseInt(s.fontWeight) >= 600 })}</a:p>`);
    }
  };
  walk(d.body);
  if (tables && !paras.length) return '';
  return paras.join('') || '<a:p><a:endParaRPr lang="en-US"/></a:p>';
}

const LINE = 'w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill>';
/** An HTML table → a real PowerPoint table, keeping each cell's bold, text colour and fill. */
function htmlTable(t: HTMLTableElement, w: number): { xml: string; h: number } {
  const rows = [...t.rows]; let n = 0;
  for (const r of rows) n = Math.max(n, [...r.cells].reduce((a, c) => a + Math.max(1, c.colSpan), 0));
  n = Math.max(1, n);
  // column widths from the first row (px or %), the rest shared equally
  const want: (number | null)[] = Array(n).fill(null); let col = 0;
  for (const c of rows[0]?.cells ?? []) { const sw = c.style.width, v = parseFloat(sw); if (c.colSpan === 1 && v > 0) want[col] = sw.endsWith('%') ? w * v / 100 : v; col += Math.max(1, c.colSpan); }
  const fixed = want.reduce<number>((a, v) => a + (v ?? 0), 0), free = want.filter(v => v === null).length;
  const scale = fixed > w ? w / fixed : 1, rest = free ? Math.max(0, w - fixed * scale) / free : 0;
  const cols = want.map(v => v === null ? rest : v * scale);
  const rh = 22;
  const body = rows.map(r => {
    let cells = '';
    for (const c of r.cells) {
      const span = Math.max(1, c.colSpan), bold = c.tagName === 'TH' || parseInt(c.style.fontWeight) >= 600, colr = rgbHex(c.style.color), fill = rgbHex(c.style.backgroundColor);
      const inner = c.querySelector('p,ul,ol,h1,h2,h3,div') ? c.innerHTML : `<p>${c.innerHTML}</p>`;
      const al = { center: 'ctr', right: 'r' }[c.style.textAlign as string];
      let paras = htmlParas(inner);
      if (bold) paras = paras.replace(/ b="0"/g, ' b="1"');
      if (colr) paras = paras.replace(/<a:rPr([^>]*)>(?!<a:solidFill>)/g, `<a:rPr$1><a:solidFill><a:srgbClr val="${colr}"/></a:solidFill>`);
      if (al) paras = paras.replace(/<a:pPr(?![^>]*algn)/g, `<a:pPr algn="${al}"`);
      cells += `<a:tc${span > 1 ? ` gridSpan="${span}"` : ''}${c.rowSpan > 1 ? ` rowSpan="${c.rowSpan}"` : ''}><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody><a:tcPr><a:lnL ${LINE}</a:lnL><a:lnR ${LINE}</a:lnR><a:lnT ${LINE}</a:lnT><a:lnB ${LINE}</a:lnB>${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>'}</a:tcPr></a:tc>`;
      for (let k = 1; k < span; k++) cells += '<a:tc hMerge="1"><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc>';
    }
    return `<a:tr h="${EMU(rh)}">${cells}</a:tr>`;
  }).join('');
  return { xml: `<a:tbl><a:tblPr/><a:tblGrid>${cols.map(c => `<a:gridCol w="${EMU(c)}"/>`).join('')}</a:tblGrid>${body}</a:tbl>`, h: rh * rows.length };
}

/** A text box's words, a line per paragraph. */
function htmlText(html: string): string {
  return html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{2,}/g, '\n').trim();
}

export function slidesToPptx(pages: DPage[], size: { w: number; h: number }, title: string, backgrounds: (Uint8Array | null)[] = []): Uint8Array {
  const files: Record<string, string | Uint8Array> = {};
  let img = 0;
  pages.forEach((all, i) => {
    const rels = ['<Relationship Id="rIdL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'];
    // the notes layer (sticky notes and what was put on that layer) becomes the slide's speaker notes, not part of it
    const off = (l?: string) => l === 'notes', gone = new Set(all.boxes.filter(b => off(b.layer)).map(b => b.id));
    const said = [...all.notes.map(n => n.text), ...all.boxes.filter(b => off(b.layer)).map(b => b.text), ...all.texts.filter(t => off(t.layer)).map(t => t.text),
      ...all.frames.filter(f => off(f.layer)).map(f => htmlText(f.html))].map(s => s.trim()).filter(Boolean);
    const p: DPage = { ...all, notes: [], boxes: all.boxes.filter(b => !gone.has(b.id)), texts: all.texts.filter(t => !off(t.layer)), frames: all.frames.filter(f => !off(f.layer)),
      tables: all.tables.filter(t => !off(t.layer)), pics: all.pics.filter(q => !off(q.layer)), ink: all.ink.filter(k => !off(k.layer)), links: all.links.filter(l => !gone.has(l.a) && !gone.has(l.b)) };
    if (said.length) {
      rels.push(`<Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${i + 1}.xml"/>`);
      const paras = said.join('\n').split('\n').map(l => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${x(l)}</a:t></a:r></a:p>`).join('');
      files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = `${XML}<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
      files[`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${i + 1}.xml"/></Relationships>`;
    }
    let id = 2, sp = '';
    const xfrm = (X: number, Y: number, W: number, H: number) => `<a:xfrm><a:off x="${EMU(X)}" y="${EMU(Y)}"/><a:ext cx="${EMU(Math.max(1, W))}" cy="${EMU(Math.max(1, H))}"/></a:xfrm>`;
    const pic = (src: string, X: number, Y: number, W: number, H: number) => {
      const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(src); if (!m) return '';
      const name = `image${++img}.${m[1]}`, rid = `rIdI${img}`;
      files[`ppt/media/${name}`] = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`);
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id++}" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(X, Y, W, H)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    const bg = backgrounds[i];
    if (bg) { let b = ''; for (let k = 0; k < bg.length; k += 32768) b += String.fromCharCode(...bg.subarray(k, k + 32768)); sp += pic(`data:image/jpeg;base64,${btoa(b)}`, 0, 0, size.w, size.h); }
    for (const c of p.covers) sp += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Cover"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(c.x, c.y, c.w, c.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex6(c.fill)}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
    for (const im of p.pics) sp += pic(im.src, im.x, im.y, im.w, im.h);
    for (const b of p.boxes) {
      const bb = bbOf(b), geom = b.shape === 'circle' || b.shape === 'stamp' ? 'ellipse' : b.shape === 'cloud' ? 'cloud' : b.shape === 'diamond' ? 'diamond' : b.shape === 'slant' ? 'parallelogram' : 'roundRect';
      // a box that jumps to a page jumps to that slide in PowerPoint too
      const go = typeof b.go === 'number' && b.go >= 1 && b.go <= pages.length ? `rIdGo${id}` : '';
      if (go) rels.push(`<Relationship Id="${go}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${b.go}.xml"/>`);
      const lines = [...(b.text || ' ').split('\n'), ...Object.entries(b.props ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)];
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${x(b.text || 'Shape')}">${go ? `<a:hlinkClick r:id="${go}" action="ppaction://hlinksldjump"/>` : ''}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(bb.left, bb.top, b.w, b.h)}<a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${b.fill && b.fill !== 'none' ? `<a:solidFill><a:srgbClr val="${hex6(b.fill)}"/></a:solidFill>` : '<a:noFill/>'}<a:ln w="19050"><a:solidFill><a:srgbClr val="${hex6(b.color ?? '#1F5FD6')}"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr anchor="ctr" lIns="45720" rIns="45720"/><a:lstStyle/>${lines.map((l, li) => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${Math.round((b.fs ?? 11) * (li >= (b.text || ' ').split('\n').length ? 85 : 100))}" b="${b.b === false || li >= (b.text || ' ').split('\n').length ? 0 : 1}"><a:solidFill><a:srgbClr val="16181D"/></a:solidFill></a:rPr><a:t>${x(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
    }
    for (const l of p.links) {
      const r = linkRoute(p, l); if (!r || r.pts.length < 2) continue;
      for (let k = 0; k < r.pts.length - 1; k++) {
        const a = r.pts[k], z = r.pts[k + 1], last = k === r.pts.length - 2;
        const flipH = z.x < a.x, flipV = z.y < a.y;
        sp += `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id++}" name="Line"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${flipH ? ' flipH="1"' : ''}${flipV ? ' flipV="1"' : ''}><a:off x="${EMU(Math.min(a.x, z.x))}" y="${EMU(Math.min(a.y, z.y))}"/><a:ext cx="${EMU(Math.abs(z.x - a.x))}" cy="${EMU(Math.abs(z.y - a.y))}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${EMU(l.width ?? 1.5)}"><a:solidFill><a:srgbClr val="${hex6(l.color ?? '#16181D')}"/></a:solidFill>${l.dash ? `<a:prstDash val="${l.dash === 'dot' ? 'sysDot' : 'dash'}"/>` : ''}${last && (l.arrow === 'to' || l.arrow === 'both') ? '<a:tailEnd type="triangle"/>' : ''}</a:ln></p:spPr></p:cxnSp>`;
      }
    }
    const textFrame = (f: DFrame, paras: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(f.x, f.y, f.w, f.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${f.fill ? `<a:solidFill><a:srgbClr val="${hex6(f.fill)}"/></a:solidFill>` : '<a:noFill/>'}${f.border ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${hex6(f.border)}"/></a:solidFill></a:ln>` : ''}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:spAutoFit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
    // a table inside a text frame goes out as a real PowerPoint table, below whatever text comes before it
    const link = (url: string) => { const rid = `rIdH${rels.length}`; rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(url)}" TargetMode="External"/>`); return rid; };
    const frame = (f: DFrame) => {
      const tables: { el: HTMLTableElement; before: number }[] = [], paras = htmlParas(f.html, tables, link);
      if (!tables.length) return textFrame(f, paras);
      let out = paras ? textFrame(f, paras) : '';
      for (const t of tables) {
        const { xml, h } = htmlTable(t.el, f.w), y = f.y + t.before;
        out += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id++}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(f.x)}" y="${EMU(y)}"/><a:ext cx="${EMU(f.w)}" cy="${EMU(h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">${xml}</a:graphicData></a:graphic></p:graphicFrame>`;
      }
      return out;
    };
    for (const f of p.frames) sp += frame(f);
    for (const t of p.texts) sp += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(t.x, t.y - (t.size ?? 12), Math.max(40, t.text.length * (t.size ?? 12) * 0.6), (t.size ?? 12) * 1.4 * t.text.split('\n').length)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>${t.text.split('\n').map(l => `<a:p><a:r><a:rPr lang="en-US" sz="${Math.round((t.size ?? 12) * 100)}"${t.b ? ' b="1"' : ''}><a:solidFill><a:srgbClr val="${hex6(t.color)}"/></a:solidFill>${t.mono ? '<a:latin typeface="Consolas"/>' : ''}</a:rPr><a:t>${x(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
    for (const tb of p.tables) {
      const rh = (tb.fs ?? 10) * 2.1, w = tb.cols.reduce((a, b) => a + b, 0);
      sp += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id++}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EMU(tb.x)}" y="${EMU(tb.y)}"/><a:ext cx="${EMU(w)}" cy="${EMU(rh * tb.rows.length)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${tb.header ? 1 : 0}"/><a:tblGrid>${tb.cols.map(c => `<a:gridCol w="${EMU(c)}"/>`).join('')}</a:tblGrid>${tb.rows.map((r, ri) => `<a:tr h="${EMU(rh)}">${r.map(c => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${Math.round((tb.fs ?? 10) * 100)}"${tb.header && ri === 0 ? ' b="1"' : ''}/><a:t>${x(c)}</a:t></a:r></a:p></a:txBody><a:tcPr><a:lnL w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="9AA3AF"/></a:solidFill></a:lnB>${tb.header && ri === 0 ? '<a:solidFill><a:srgbClr val="EEF1F5"/></a:solidFill>' : '<a:noFill/>'}</a:tcPr></a:tc>`).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    }
    for (const k of p.ink) {
      if (k.pts.length < 2) continue;
      const xs = k.pts.map(q => q[0]), ys = k.pts.map(q => q[1]), X = Math.min(...xs), Y = Math.min(...ys), W = Math.max(1, Math.max(...xs) - X), H = Math.max(1, Math.max(...ys) - Y);
      const path = k.pts.map((q, j) => `<a:${j ? 'lnTo' : 'moveTo'}><a:pt x="${EMU(q[0] - X)}" y="${EMU(q[1] - Y)}"/></a:${j ? 'lnTo' : 'moveTo'}>`).join('');
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Ink"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(X, Y, W, H)}<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${EMU(W)}" h="${EMU(H)}" fill="none">${path}</a:path></a:pathLst></a:custGeom><a:noFill/><a:ln w="${EMU(k.kind === 'hl' ? 12 : (k.pts[0][2] || 2))}" cap="rnd"><a:solidFill><a:srgbClr val="${hex6(k.col)}">${k.kind === 'hl' ? '<a:alpha val="35000"/>' : ''}</a:srgbClr></a:solidFill><a:round/>${k.kind === 'arrow' ? '<a:tailEnd type="triangle"/>' : ''}</a:ln></p:spPr></p:sp>`;
    }
    files[`ppt/slides/slide${i + 1}.xml`] = `${XML}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${sp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
  });
  return packPptx(files, pages.length, size, title);
}

/** Wraps slides with the parts every .pptx needs (master, layout, theme). */
export function packPptx(files: Record<string, string | Uint8Array>, n: number, size: { w: number; h: number }, title: string): Uint8Array {
  const slides = Array.from({ length: n }, (_, i) => `slide${i + 1}.xml`);
  // speaker notes need a notes master (with a theme of its own)
  const notes = Object.keys(files).filter(k => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(k));
  const cx = Math.max(914400, Math.min(51206400, EMU(size.w))), cy = Math.max(914400, Math.min(51206400, EMU(size.h)));
  files['ppt/presentation.xml'] = `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst>${notes.length ? '<p:notesMasterIdLst><p:notesMasterId r:id="rIdNM"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  files['ppt/_rels/presentation.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>${notes.length ? '<Relationship Id="rIdNM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>' : ''}${slides.map((s, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/${s}"/>`).join('')}</Relationships>`;
  files['ppt/slideMasters/slideMaster1.xml'] = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdL1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;
  files['ppt/slideLayouts/slideLayout1.xml'] = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  const fill = (c: string) => `<a:solidFill><a:schemeClr val="${c}"/></a:solidFill>`;
  files['ppt/theme/theme1.xml'] = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PDFBrick"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:fillStyleLst><a:lnStyleLst><a:ln w="6350">${fill('phClr')}</a:ln><a:ln w="12700">${fill('phClr')}</a:ln><a:ln w="19050">${fill('phClr')}</a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${fill('phClr')}${fill('phClr')}${fill('phClr')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
  if (notes.length) {
    files['ppt/theme/theme2.xml'] = files['ppt/theme/theme1.xml'];
    files['ppt/notesMasters/notesMaster1.xml'] = `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
    files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>`;
  }
  files['docProps/core.xml'] = coreProps(title);
  files['_rels/.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  files['[Content_Types].xml'] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${slides.map(s => `<Override PartName="/ppt/slides/${s}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}${notes.length ? '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : ''}${notes.map(s => `<Override PartName="/${s}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`).join('')}</Types>`;
  return zip(files);
}

// ---------------------------------------------------------------- .pptx → slides
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function pptxToSlides(bytes: Uint8Array): { size: { w: number; h: number }; slides: DPage[]; missing: number; unreadable: number; turns: Map<string, number> } {
  const z = safeUnzip(bytes);
  if (!z['ppt/presentation.xml']) throw new Error('it has no presentation part (ppt/presentation.xml): it is damaged or not a PowerPoint file');
  const read = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  const xml = (p: string) => parseSafeXml(read(p) || '<x/>');
  const pres = xml('ppt/presentation.xml'), prels = xml('ppt/_rels/presentation.xml.rels');
  const sz = pres.getElementsByTagName('p:sldSz')[0] ?? [...pres.getElementsByTagName('*')].find(e => e.localName === 'sldSz');
  const size = { w: Number(sz?.getAttribute('cx') ?? 12192000) / 12700, h: Number(sz?.getAttribute('cy') ?? 6858000) / 12700 };
  // the theme's colours, so text, fills and lines in scheme colours (accent1, dark 1…) keep them
  const themePath = Object.keys(z).find(k => /^ppt\/theme\/theme\d+\.xml$/.test(k));
  scheme = new Map();
  if (themePath) for (const e of parseSafeXml(read(themePath)).getElementsByTagName('*')) {
    if (!['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].includes(e.localName)) continue;
    const c = byLocal(e, 'srgbClr')[0]?.getAttribute('val') ?? byLocal(e, 'sysClr')[0]?.getAttribute('lastClr');
    if (c) scheme.set(e.localName, c);
  }
  const relMap = (doc: Document) => new Map([...doc.getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
  const pr = relMap(prels);
  const ids = [...pres.getElementsByTagName('*')].filter(e => e.localName === 'sldId').map(e => e.getAttributeNS(R, 'id') || e.getAttribute('r:id'));
  // the slide order straight from the text too: some XML parsers drop prefixed attributes such as r:id
  if (!ids.some(Boolean)) ids.splice(0, ids.length, ...[...read('ppt/presentation.xml').matchAll(/<(?:\w+:)?sldId\b[^>]*?\br:id="([^"]+)"/g)].map(m => m[1]));
  const slides: DPage[] = [];
  let missing = 0, unreadable = 0;
  const turns = new Map<string, number>();
  for (const rid of ids) {
    // a slide listed but missing from the file is counted, not silently dropped or shown blank
    const target = pr.get(rid ?? ''); if (!target) { missing++; continue; }
    // a target written from the package root (/ppt/slides/slide1.xml) is already a full path
    const path = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`;
    if (!z[path]) { missing++; continue; }
    const s = xml(path);
    const relsOf = (part: string) => relMap(xml(part.replace(/([^/]+)$/, '_rels/$1.rels')));
    const rels = relsOf(path);
    const page = emptyPage();
    // PNG and JPEG are used as they are; GIF, BMP, WebP and SVG are carried along and turned into PNG afterwards
    // (picturesToPng); pictures a browser cannot read (EMF, WMF, TIFF) are counted as left out
    const media = (r: string | null) => { const t = r ? rels.get(r) : null; if (!t) return null; const p = t.startsWith('/') ? t.slice(1) : `ppt/${t.replace(/^\.\.\//, '')}`; const d = z[p]; const kind = /\.png$/i.test(p) ? 'png' : /\.jpe?g$/i.test(p) ? 'jpeg' : /\.gif$/i.test(p) ? 'gif' : /\.bmp$/i.test(p) ? 'bmp' : /\.webp$/i.test(p) ? 'webp' : /\.svg$/i.test(p) ? 'svg+xml' : ''; if (!d || !kind) { if (d) unreadable++; return null; } let b = ''; for (let i = 0; i < d.length; i += 32768) b += String.fromCharCode(...d.subarray(i, i + 32768)); return `data:image/${kind};base64,${btoa(b)}`; };
    const first = (el: Element, name: string) => byLocal(el, name)[0] ?? null;
    const color = (el: Element | null) => { const v = el ? colourOf(el) : null; return v ? `#${v}` : undefined; };
    // background colour
    // (a slide with no background of its own has its layout's, or else its master's)
    const bgIn = (d: Document) => [...d.getElementsByTagName('*')].find(e => e.localName === 'bgPr');
    let bgFill = bgIn(s);
    for (let from = path, k = 0; !bgFill && k < 2; k++) {
      const r = [...relsOf(from).values()].find(t => (k === 0 ? /slideLayout/ : /slideMaster/).test(t));
      if (!r) break;
      from = r.startsWith('/') ? r.slice(1) : `ppt/${from.split('/').slice(1, -1).join('/')}/${r}`.replace(/[^/]+\/\.\.\//g, '');
      bgFill = bgIn(xml(from));
    }
    const bgc = bgFill ? color(bgFill) : undefined;
    if (bgc) page.covers.push({ id: uid('CV:'), x: 0, y: 0, w: size.w, h: size.h, fill: bgc });
    const walk = (parent: Element, tx: (X: number, Y: number) => [number, number], k: [number, number]) => {
      for (const el of parent.children) {
        const ln = el.localName;
        const off = first(el, 'off'), ext = first(el, 'ext');
        const X = Number(off?.getAttribute('x') ?? 0) / 12700, Y = Number(off?.getAttribute('y') ?? 0) / 12700, W = Number(ext?.getAttribute('cx') ?? 0) / 12700 * k[0], H = Number(ext?.getAttribute('cy') ?? 0) / 12700 * k[1];
        const [px, py] = tx(X, Y);
        if (ln === 'grpSp') {
          const g = [...el.children].find(c => c.localName === 'grpSpPr');
          const ch = g ? first(g, 'chOff') : null, ce = g ? first(g, 'chExt') : null;
          const cx = Number(ch?.getAttribute('x') ?? 0) / 12700, cy = Number(ch?.getAttribute('y') ?? 0) / 12700;
          const kx = ce && Number(ce.getAttribute('cx')) ? (W / k[0]) / (Number(ce.getAttribute('cx')) / 12700) * k[0] : k[0];
          const ky = ce && Number(ce.getAttribute('cy')) ? (H / k[1]) / (Number(ce.getAttribute('cy')) / 12700) * k[1] : k[1];
          walk(el, (a, b) => [px + (a - cx) * kx, py + (b - cy) * ky], [kx, ky]);
        } else if (ln === 'pic') {
          const blip = first(el, 'blip'), src = media(blip?.getAttributeNS(R, 'embed') || blip?.getAttribute('r:embed') || null);
          // a turned picture keeps its turn: it is turned when it is made into PNG (the page has no turned pictures)
          const rot = Number(first(el, 'xfrm')?.getAttribute('rot') ?? 0) / 60000;
          if (src) { const id = uid('DP:'); page.pics.push({ id, x: px, y: py, w: W, h: H, src }); if (rot % 360) turns.set(id, rot % 360); }
        } else if (ln === 'cxnSp' || (ln === 'sp' && /^(line|straightConnector\d*)$/.test(first(el, 'prstGeom')?.getAttribute('prst') ?? ''))) {
          // a line or connector (PDFBrick writes its arrows this way): a straight line, with its arrow head
          const xf = first(el, 'xfrm'), line = first(el, 'ln');
          const fh = xf?.getAttribute('flipH') === '1', fv = xf?.getAttribute('flipV') === '1';
          const w = Math.max(0.5, Number(line?.getAttribute('w') ?? 19050) / 12700);
          const col = line && !first(line, 'noFill') ? color(line) ?? '#16181D' : '#16181D';
          const head = first(el, 'tailEnd')?.getAttribute('type'), arrow = !!head && head !== 'none';
          const a: [number, number, number] = [fh ? px + W : px, fv ? py + H : py, w], z: [number, number, number] = [fh ? px : px + W, fv ? py : py + H, w];
          page.ink.push({ id: uid('K:'), col, kind: arrow ? 'arrow' : 'pen', straight: true, pts: [a, z] });
        } else if (ln === 'sp') {
          const spPr = [...el.children].find(c => c.localName === 'spPr');
          const fill = spPr ? [...spPr.children].find(c => c.localName === 'solidFill') : null, line = spPr ? [...spPr.children].find(c => c.localName === 'ln') : null;
          const bgColor = fill ? color(fill) : undefined, lineColor = line && !first(line, 'noFill') ? color(line) : undefined;
          const tb = [...el.children].find(c => c.localName === 'txBody');
          // a title placeholder with no size of its own is a title size, not body text
          const ph = byLocal(el, 'ph')[0]?.getAttribute('type') ?? '';
          const html = tb ? txHtml(tb, /title/i.test(ph) ? (ph === 'subTitle' ? 24 : 36) : 18) : '';
          const geom = spPr ? first(spPr, 'prstGeom')?.getAttribute('prst') : null;
          // a freeform outline with no text (ink drawn here, or a scribble): its points come back as ink
          const cust = spPr ? first(spPr, 'custGeom') : null;
          if (cust && !html.replace(/<[^>]+>/g, '').trim()) {
            const path = first(cust, 'path'), pw = Number(path?.getAttribute('w') ?? 0), ph = Number(path?.getAttribute('h') ?? 0);
            const lw = Math.max(0.5, Number(line?.getAttribute('w') ?? 12700) / 12700), head = line ? first(line, 'tailEnd')?.getAttribute('type') : null;
            const pts = path ? [...byLocal(path, 'pt')].map(q => [px + (pw ? Number(q.getAttribute('x')) / pw * W : 0), py + (ph ? Number(q.getAttribute('y')) / ph * H : 0), lw] as [number, number, number]) : [];
            if (pts.length >= 2 && (lineColor || !bgColor)) { page.ink.push({ id: uid('K:'), col: lineColor ?? '#16181D', kind: head && head !== 'none' ? 'arrow' : 'pen', pts }); continue; }
            // a filled freeform with no outline keeps its shape, drawn round in its fill colour (ink has no fill)
            if (pts.length >= 3 && bgColor) { page.ink.push({ id: uid('K:'), col: bgColor, kind: 'pen', pts: [...pts, pts[0]] }); continue; }
          }
          // a shape (ellipse, diamond, parallelogram, others as a box) with a short text stays a shape with that text
          const plain = html.replace(/<br>/g, '\n').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n+$/, '').trim();
          const shapeOfGeom = (g: string | null | undefined): DBox['shape'] => g === 'ellipse' ? 'circle' : g === 'diamond' ? 'diamond' : g === 'parallelogram' ? 'slant' : 'box';
          if (geom && geom !== 'rect' && plain && plain.length <= 120 && !/<(table|ul|ol|img)/.test(html)) {
            page.boxes.push({ id: uid('DB:'), text: plain, shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor ?? '#1F5FD6', fill: bgColor ?? 'none' });
            continue;
          }
          // a longer or richer text in a shape keeps the shape, with the text in a frame over it
          if ((geom === 'ellipse' || geom === 'diamond' || geom === 'parallelogram') && plain) {
            page.boxes.push({ id: uid('DB:'), text: '', shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor ?? '#1F5FD6', fill: bgColor ?? 'none' });
            page.frames.push({ id: uid('TF:'), x: px, y: py, w: Math.max(W, 20), h: H, html });
            continue;
          }
          if (geom === 'ellipse' && !html.replace(/<[^>]+>/g, '').trim()) { page.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor, fill: bgColor ?? '#FFFFFF' }); continue; }
          if (bgColor && geom && geom !== 'rect' && !html.replace(/<[^>]+>/g, '').trim()) { page.boxes.push({ id: uid('DB:'), text: '', shape: shapeOfGeom(geom), x: px + W / 2, y: py + H / 2, w: W, h: H, color: lineColor ?? bgColor, fill: bgColor }); continue; }
          // an outline with no fill and no text (a frame around something): drawn as its outline, not dropped
          if (!bgColor && lineColor && !html.replace(/<[^>]+>/g, '').trim() && (!geom || geom === 'rect' || geom === 'roundRect')) {
            const w = Math.max(0.5, Number(line?.getAttribute('w') ?? 12700) / 12700);
            page.ink.push({ id: uid('K:'), col: lineColor, kind: 'pen', straight: true, pts: [[px, py, w], [px + W, py, w], [px + W, py + H, w], [px, py + H, w], [px, py, w]] });
            continue;
          }
          if (bgColor && !html.replace(/<[^>]+>/g, '').trim()) { page.covers.push({ id: uid('CV:'), x: px, y: py, w: W, h: H, fill: bgColor }); continue; }
          if (html) page.frames.push({ id: uid('TF:'), x: px, y: py, w: Math.max(W, 20), h: H, html, fill: bgColor, border: lineColor });
        } else if (ln === 'graphicFrame') {
          const tbl = first(el, 'tbl');
          if (tbl) {
            // each cell keeps its fill and its borders (a side with no line has none)
            const cellStyle = (tc: Element) => {
              const pr = [...tc.children].find(c => c.localName === 'tcPr'), st = ['padding:2px 5px'];
              const fill = pr ? [...pr.children].find(c => c.localName === 'solidFill') : undefined, fc = fill ? color(fill) : undefined;
              if (fc) st.push(`background-color:${fc}`);
              for (const [tag, side] of [['lnT', 'top'], ['lnR', 'right'], ['lnB', 'bottom'], ['lnL', 'left']]) {
                const ln = pr ? [...pr.children].find(c => c.localName === tag) : undefined;
                if (ln && first(ln, 'noFill')) st.push(`border-${side}:none`);
                else st.push(`border-${side}:${ln?.getAttribute('w') ? Math.max(0.25, Number(ln.getAttribute('w')) / 12700) : 0.75}px solid ${(ln ? color(ln) : undefined) ?? '#8E95A1'}`);
              }
              return st.join(';');
            };
            const rows = [...byLocal(tbl, 'tr')].map(tr => `<tr>${[...byLocal(tr, 'tc')].map(tc => `<td style="${cellStyle(tc)}">${tc.textContent?.trim() ? txHtml(tc) : '<br>'}</td>`).join('')}</tr>`).join('');
            page.frames.push({ id: uid('TF:'), x: px, y: py, w: W, h: H, html: sanitizeHtml(`<table data-style="grid" style="border-collapse:collapse;width:100%"><tbody>${rows}</tbody></table>`) });
          }
        }
      }
    };
    const tree = [...s.getElementsByTagName('*')].find(e => e.localName === 'spTree');
    if (tree) walk(tree, (a, b) => [a, b], [1, 1]);
    // the speaker notes come back as a sticky note (the notes layer)
    const notesPart = [...rels.values()].find(t => /notesSlide\d*\.xml$/.test(t));
    if (notesPart) {
      const np = notesPart.startsWith('/') ? notesPart.slice(1) : `ppt/${notesPart.replace(/^\.\.\//, '')}`;
      const body = z[np] ? byLocal(xml(np), 'sp').find(sp => byLocal(sp, 'ph').some(ph => ph.getAttribute('type') === 'body')) : undefined;
      const said = body ? byLocal(body, 'p').map(pp => byLocal(pp, 't').map(t => t.textContent ?? '').join('')).join('\n').trim() : '';
      if (said) page.notes.push({ id: uid('DN:'), text: said, x: 10, y: 10 });
    }
    slides.push(page);
  }
  return { size, slides, missing, unreadable, turns };
}

/** The theme's colours of the presentation being read (set by pptxToSlides). */
let scheme = new Map<string, string>();
/** A colour as RRGGBB: written out, a system colour, or one of the theme's (tx1 is dark 1, bg1 light 1). */
function colourOf(el: Element): string | null {
  const rgb = byLocal(el, 'srgbClr')[0]?.getAttribute('val'); if (rgb) return rgb;
  const sys = byLocal(el, 'sysClr')[0]?.getAttribute('lastClr'); if (sys) return sys;
  const sc = byLocal(el, 'schemeClr')[0]?.getAttribute('val'); if (!sc) return null;
  return scheme.get(({ tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' } as Record<string, string>)[sc] ?? sc) ?? null;
}

function txHtml(tb: Element, defaultSize = 18): string {
  const out: string[] = [];
  for (const p of byLocal(tb, 'p')) {
    const ppr = byLocal(p, 'pPr')[0];
    const algn = ppr?.getAttribute('algn'), bullet = ppr && (byLocal(ppr, 'buChar')[0] || byLocal(ppr, 'buAutoNum')[0]);
    let inner = '';
    for (const c of p.children) {
      if (c.localName === 'br') { inner += '<br>'; continue; }
      if (c.localName !== 'r' && c.localName !== 'fld') continue;
      const rpr = byLocal(c, 'rPr')[0], t = byLocal(c, 't')[0]?.textContent ?? '';
      const st: string[] = [];
      if (rpr?.getAttribute('sz')) st.push(`font-size:${Number(rpr.getAttribute('sz')) / 100}px`);
      if (rpr?.getAttribute('b') === '1') st.push('font-weight:700');
      if (rpr?.getAttribute('i') === '1') st.push('font-style:italic');
      if (rpr?.getAttribute('u') && rpr.getAttribute('u') !== 'none') st.push('text-decoration-line:underline');
      const col = rpr ? colourOf(rpr) : null; if (col) st.push(`color:#${col}`);
      const font = (rpr ? byLocal(rpr, 'latin')[0] : undefined)?.getAttribute('typeface'); if (font && !font.startsWith('+')) st.push(`font-family:${cssStack(font)}`);
      const e = t.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]!));
      inner += st.length ? `<span style="${st.join(';')}">${e}</span>` : e;
    }
    const end = byLocal(p, 'endParaRPr')[0]?.getAttribute('sz');
    const style = `margin:0;line-height:1.1;${end && !inner ? `font-size:${Number(end) / 100}px;` : `font-size:${defaultSize}px;`}${algn === 'ctr' ? 'text-align:center;' : algn === 'r' ? 'text-align:right;' : ''}`;
    // numbered (1., a., i.) or bulleted; consecutive items of one kind make one list
    const auto = bullet?.localName === 'buAutoNum' ? bullet.getAttribute('type') ?? 'arabicPeriod' : null;
    // a bullet of its own (►, –, ✓) is kept as that character
    const ch = bullet?.localName === 'buChar' ? bullet.getAttribute('char') ?? '' : '';
    const kind = !bullet ? '' : auto ? `ol:${/^alphaL/.test(auto) ? 'lower-alpha' : /^alphaU/.test(auto) ? 'upper-alpha' : /^romanL/.test(auto) ? 'lower-roman' : /^romanU/.test(auto) ? 'upper-roman' : 'decimal'}` : ch && ch !== '•' && !/["\\\u0000]/.test(ch) ? `ul:${ch}` : 'ul';
    out.push(kind ? `\u0000${kind}\u0000<li style="${style}">${inner || '<br>'}</li>` : `<p style="${style}">${inner || '<br>'}</p>`);
  }
  let html = '', open = '';
  for (const part of out) {
    const m = /^\u0000([^\u0000]+)\u0000/.exec(part), kind = m?.[1] ?? '';
    if (kind !== open) { if (open) html += open.startsWith('ol') ? '</ol>' : '</ul>'; if (kind) html += kind.startsWith('ol') ? `<ol style="margin:0;padding-left:22px;list-style-type:${kind.slice(3)}">` : kind.length > 3 ? `<ul style="margin:0;padding-left:22px;list-style-type:&quot;${kind.slice(3).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))} &quot;">` : '<ul style="margin:0;padding-left:22px">'; open = kind; }
    html += m ? part.slice(m[0].length) : part;
  }
  if (open) html += open.startsWith('ol') ? '</ol>' : '</ul>';
  return sanitizeHtml(html);
}

/**
 * Pictures from a PowerPoint file made ready for the page: GIF, BMP, WebP and SVG become PNG, and a turned picture
 * is drawn turned, in a box that holds it turned, around the same middle. Returns how many could not be read.
 */
export async function picturesToPng(slides: DPage[], turns: Map<string, number>): Promise<number> {
  let lost = 0;
  for (const p of slides) {
    const keep: typeof p.pics = [];
    for (const pic of p.pics) {
      const turn = turns.get(pic.id) ?? 0;
      if (/^data:image\/(png|jpeg);base64,/.test(pic.src) && !turn) { keep.push(pic); continue; }
      try {
        const im = new Image(); im.src = pic.src; await im.decode();
        const a = (turn * Math.PI) / 180, cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
        // drawn at the size it has on the slide (at most 2000 px a side), turned about its middle
        const k = Math.min(2, 2000 / Math.max(pic.w, pic.h, 1)), w = pic.w * k, h = pic.h * k;
        const W = Math.ceil(w * cos + h * sin), H = Math.ceil(w * sin + h * cos);
        const c = document.createElement('canvas'); c.width = Math.max(1, W); c.height = Math.max(1, H);
        const g = c.getContext('2d')!; g.translate(W / 2, H / 2); g.rotate(a); g.drawImage(im, -w / 2, -h / 2, w, h);
        const mx = pic.x + pic.w / 2, my = pic.y + pic.h / 2, bw = W / k, bh = H / k;
        keep.push({ ...pic, src: c.toDataURL('image/png'), x: mx - bw / 2, y: my - bh / 2, w: bw, h: bh });
      } catch { lost++; }
    }
    p.pics = keep;
  }
  return lost;
}
