// Jupyter notebooks (.ipynb) as a Write document: text cells in Write's styles, code cells as coloured code blocks
// with their outputs under them (printed text, tables as text, pictures, errors). Nothing in the notebook is run.
import { cssStack } from '../text/fonts';
import { t } from '../i18n/i18n';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

type Src = string | string[];
interface Cell { cell_type: 'markdown' | 'code' | 'raw'; source: Src; execution_count?: number | null; outputs?: Out[]; attachments?: Record<string, Record<string, string>> }
interface Out { output_type: string; name?: string; text?: Src; data?: Record<string, Src>; ename?: string; evalue?: string; traceback?: string[] }
export interface NotebookDoc { shown: number; title: string; html: string; cells: number; code: number; pictures: number; lang: string; /** outputs in a kind this does not show (a widget, LaTeX, a PDF) */ otherLeft?: number; /** SVG figures that could not be drawn as pictures here */ svgLeft?: number }

/** An SVG figure (matplotlib's SVG output) as a PNG, drawn by the browser as a picture (nothing in it runs). */
async function svgToPng(svg: string): Promise<string> {
  const num = (a: string) => { const m = new RegExp(`<svg[^>]*\\s${a}="([\\d.]+)(pt|px)?"`).exec(svg); return m ? Number(m[1]) * (m[2] === 'pt' ? 4 / 3 : 1) : 0; };
  const vb = /viewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/.exec(svg);
  const w = num('width') || Number(vb?.[1]) || 640, h = num('height') || Number(vb?.[2]) || 480;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const c = document.createElement('canvas'); c.width = Math.min(4000, Math.round(w * 2)); c.height = Math.min(4000, Math.round(h * 2));
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/png');
  if (!url.startsWith('data:image/png;base64,')) throw new Error('not drawn');
  return url.slice(22);
}

const join = (s: Src | undefined) => (Array.isArray(s) ? s.join('') : s ?? '');
// terminal colour codes in tracebacks
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');
const OUT = `font-size:9.5px;line-height:1.4;margin:0 0 8px;padding:4px 8px;white-space:pre-wrap;color:#3F4652;border-left:2px solid #D5DAE1;font-family:${cssStack('Noto Sans Mono').replace(/"/g, "'")}`;
const ERR = OUT.replace('#3F4652', '#A3261B').replace('#D5DAE1', '#E9A49C');

/* the older kind of notebook (nbformat 3) has other names for the same things: code in `input`, a heading as a cell of
   its own, and an output's kinds beside it (png, html, text) instead of under `data` */
type Old = Omit<Cell, 'cell_type'> & { cell_type: string; input?: Src; level?: number; language?: string };
const KIND3: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', svg: 'image/svg+xml', html: 'text/html', latex: 'text/latex', markdown: 'text/markdown', json: 'application/json', javascript: 'application/javascript', pdf: 'application/pdf', text: 'text/plain' };
function fromV3(c: Old): Cell {
  if (c.cell_type === 'heading') return { cell_type: 'markdown', source: `${'#'.repeat(Math.min(6, Math.max(1, c.level ?? 1)))} ${join(c.source).replace(/\s*\n\s*/g, ' ')}` };
  if (c.cell_type !== 'code') return c as Cell;
  const outputs = (c.outputs ?? []).map((o): Out => {
    if (o.output_type === 'pyerr') return { ...o, output_type: 'error' };
    if (o.output_type === 'stream' || o.data) return o;
    const data: Record<string, Src> = {}; for (const [k, v] of Object.entries(o as unknown as Record<string, Src>)) if (KIND3[k]) data[KIND3[k]] = v;
    return { output_type: 'display_data', data };
  });
  return { cell_type: 'code', source: c.input ?? c.source ?? '', outputs };
}

export async function notebookToHtml(text: string, name: string): Promise<NotebookDoc> {
  let nb: { cells?: Cell[]; worksheets?: { cells?: Old[] }[]; metadata?: { kernelspec?: { language?: string }; language_info?: { name?: string } } };
  try { nb = JSON.parse(text); } catch { throw new Error(t('this is not a notebook (it is not JSON)')); }
  const cells = nb.cells ?? (Array.isArray(nb.worksheets) ? nb.worksheets.flatMap(w => w.cells ?? []).map(fromV3) : undefined);
  if (!Array.isArray(cells)) throw new Error(t('no cells in it'));
  const lang = nb.metadata?.language_info?.name ?? nb.metadata?.kernelspec?.language ?? 'python';
  const { markdownToHtml, styleHtml } = await import('../office/markdown');
  const { codeHtml } = await import('../text/code');
  const parts: string[] = [];
  let code = 0, pictures = 0, title = '', svgLeft = 0, otherLeft = 0;
  // a picture keeps its own width (a PNG says it in its header), never wider than the page
  const widthOf = (b64: string) => { try { const h = atob(b64.slice(0, 44)); return h.slice(1, 4) === 'PNG' ? (h.charCodeAt(16) << 24 | h.charCodeAt(17) << 16 | h.charCodeAt(18) << 8 | h.charCodeAt(19)) : 0; } catch { return 0; } };
  // only real base64 reaches the page: anything else (a quote, a tag) would break out of the src attribute
  const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
  const pic = (mime: string, b64: string) => { const src = b64.replace(/\s+/g, ''); if (!/^image\/(png|jpeg)$/.test(mime) || !B64.test(src)) return ''; pictures++; const w = widthOf(src); return `<p><img src="data:${mime};base64,${src}" alt="${esc(t('Output picture'))}"${w ? ` width="${Math.min(w, 560)}" style="width:${Math.min(w, 560) * 0.75}pt"` : ''}></p>`; };
  for (const c of cells.slice(0, 2000)) {
    const src = join(c.source);
    if (c.cell_type === 'markdown') {
      if (!title) title = /^#\s+(.+)$/m.exec(src)?.[1]?.trim() ?? '';
      // pictures pasted into a markdown cell travel as attachments; others would need the internet
      let md = src;
      for (const [file, by] of Object.entries(c.attachments ?? {})) { const mime = Object.keys(by).find(m => /^image\/(png|jpeg)$/.test(m)); if (mime) md = md.split(`attachment:${file}`).join(`data:${mime};base64,${join(by[mime]).replace(/\s+/g, '')}`); }
      const imgs: string[] = [];
      /* (where a picture was: a word the cell does not have itself) */
      let mark = 'PDFBRICKIMG'; while (md.includes(mark)) mark += 'X';
      const marked = new RegExp(`${mark}(\\d+)`, 'g'), alone = new RegExp(`<p[^>]*>${mark}(\\d+)</p>`, 'g');
      /* a picture in a table row stays in its cell: no paragraph break there, or the row would be cut in two */
      md = md.replace(/!\[[^\]]*\]\((data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2})\)/g, (_, u: string, _m: string, at: number, all: string) => { imgs.push(u); const row = all.slice(all.lastIndexOf('\n', at) + 1).trimStart().startsWith('|'); return row ? `${mark}${imgs.length - 1}` : `\n\n${mark}${imgs.length - 1}\n\n`; });
      let html = await markdownToHtml(md);
      html = html.replace(alone, (_, i: string) => { pictures++; return `<p><img src="${imgs[+i]}" alt="${esc(t('Picture'))}" style="max-width:100%"></p>`; });
      html = html.replace(marked, (_, i: string) => { pictures++; return `<img src="${imgs[+i]}" alt="${esc(t('Picture'))}" style="max-width:100%">`; });
      parts.push(html);
    } else if (c.cell_type === 'code') {
      code++;
      if (src.trim()) parts.push((await codeHtml(src.replace(/\n$/, ''), lang)).html);
      for (const o of c.outputs ?? []) {
        if (o.output_type === 'stream') parts.push(`<p style="${OUT}">${esc(plain(join(o.text)).replace(/\n$/, ''))}</p>`);
        else if (o.output_type === 'error') parts.push(`<p style="${ERR}">${esc(plain((o.traceback ?? []).join('\n')) || `${o.ename}: ${o.evalue}`)}</p>`);
        else if (o.data) {
          const d = o.data, img = ['image/png', 'image/jpeg'].find(m => d[m]);
          // rich output (a pandas table, formatted text) keeps its formatting, cleaned like any pasted HTML; markup that
          // shows nothing once cleaned (a widget that needs its script) falls back to the plain text
          const rich = d['text/html'] ? await styleHtml(join(d['text/html'])) : '';
          // an SVG figure is drawn as a picture; where it cannot be, the text under it stays and the passport says so
          let svg = '';
          if (!img && d['image/svg+xml']) { try { svg = pic('image/png', await svgToPng(join(d['image/svg+xml']))); } catch { svgLeft++; } }
          /* a picture that cannot be used falls back to what else the output holds */
          const shown = img ? pic(img, join(d[img])) : '';
          if (shown) parts.push(shown);
          else if (svg) parts.push(svg);
          else if (rich.replace(/<[^>]+>/g, '').trim()) parts.push(rich);
          else if (d['text/markdown']) parts.push(await markdownToHtml(join(d['text/markdown'])));
          else if (d['text/plain']) parts.push(`<p style="${OUT}">${esc(join(d['text/plain']).replace(/\n$/, ''))}</p>`);
          else if (!d['image/svg+xml']) otherLeft++;
        }
      }
    } else if (src.trim()) parts.push(`<p style="${OUT}">${esc(src)}</p>`);
  }
  if (!parts.length) throw new Error(t('the notebook is empty'));
  return { title: title || name, html: parts.join(''), cells: cells.length, shown: Math.min(cells.length, 2000), code, pictures, lang, ...(svgLeft ? { svgLeft } : {}), ...(otherLeft ? { otherLeft } : {}) };
}
