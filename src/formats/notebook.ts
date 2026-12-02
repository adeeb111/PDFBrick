// Jupyter notebooks (.ipynb) as a Write document: text cells in Write's styles, code cells as coloured code blocks
// with their outputs under them (printed text, tables as text, pictures, errors). Nothing in the notebook is run.
import { cssStack } from '../text/fonts';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

type Src = string | string[];
interface Cell { cell_type: 'markdown' | 'code' | 'raw'; source: Src; execution_count?: number | null; outputs?: Out[]; attachments?: Record<string, Record<string, string>> }
interface Out { output_type: string; name?: string; text?: Src; data?: Record<string, Src>; ename?: string; evalue?: string; traceback?: string[] }
export interface NotebookDoc { shown: number; title: string; html: string; cells: number; code: number; pictures: number; lang: string }

const join = (s: Src | undefined) => (Array.isArray(s) ? s.join('') : s ?? '');
// terminal colour codes in tracebacks
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');
const OUT = `font-size:9.5px;line-height:1.4;margin:0 0 8px;padding:4px 8px;white-space:pre-wrap;color:#3F4652;border-left:2px solid #D5DAE1;font-family:${cssStack('Noto Sans Mono').replace(/"/g, "'")}`;
const ERR = OUT.replace('#3F4652', '#A3261B').replace('#D5DAE1', '#E9A49C');

export async function notebookToHtml(text: string, name: string): Promise<NotebookDoc> {
  let nb: { cells?: Cell[]; worksheets?: { cells: Cell[] }[]; metadata?: { kernelspec?: { language?: string }; language_info?: { name?: string } } };
  try { nb = JSON.parse(text); } catch { throw new Error('this is not a notebook (it is not JSON)'); }
  const cells = nb.cells ?? nb.worksheets?.[0]?.cells;
  if (!Array.isArray(cells)) throw new Error('no cells in it');
  const lang = nb.metadata?.language_info?.name ?? nb.metadata?.kernelspec?.language ?? 'python';
  const { markdownToHtml, styleHtml } = await import('../office/markdown');
  const { codeHtml } = await import('../text/code');
  const parts: string[] = [];
  let code = 0, pictures = 0, title = '';
  // a picture keeps its own width (a PNG says it in its header), never wider than the page
  const widthOf = (b64: string) => { try { const h = atob(b64.slice(0, 44)); return h.slice(1, 4) === 'PNG' ? (h.charCodeAt(16) << 24 | h.charCodeAt(17) << 16 | h.charCodeAt(18) << 8 | h.charCodeAt(19)) : 0; } catch { return 0; } };
  // only real base64 reaches the page: anything else (a quote, a tag) would break out of the src attribute
  const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
  const pic = (mime: string, b64: string) => { const src = b64.replace(/\s+/g, ''); if (!/^image\/(png|jpeg)$/.test(mime) || !B64.test(src)) return ''; pictures++; const w = widthOf(src); return `<p><img src="data:${mime};base64,${src}" alt="Output picture"${w ? ` width="${Math.min(w, 560)}" style="width:${Math.min(w, 560) * 0.75}pt"` : ''}></p>`; };
  for (const c of cells.slice(0, 2000)) {
    const src = join(c.source);
    if (c.cell_type === 'markdown') {
      if (!title) title = /^#\s+(.+)$/m.exec(src)?.[1]?.trim() ?? '';
      // pictures pasted into a markdown cell travel as attachments; others would need the internet
      let md = src;
      for (const [file, by] of Object.entries(c.attachments ?? {})) { const mime = Object.keys(by).find(m => /^image\/(png|jpeg)$/.test(m)); if (mime) md = md.split(`attachment:${file}`).join(`data:${mime};base64,${join(by[mime])}`); }
      const imgs: string[] = [];
      md = md.replace(/!\[[^\]]*\]\((data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2})\)/g, (_, u: string) => { imgs.push(u); return `\n\nPDFBRICKIMG${imgs.length - 1}\n\n`; });
      let html = await markdownToHtml(md);
      html = html.replace(/<p[^>]*>PDFBRICKIMG(\d+)<\/p>/g, (_, i: string) => { pictures++; return `<p><img src="${imgs[+i]}" alt="Picture" style="max-width:100%"></p>`; });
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
          if (img) parts.push(pic(img, join(d[img])));
          else if (rich.replace(/<[^>]+>/g, '').trim()) parts.push(rich);
          else if (d['text/markdown']) parts.push(await markdownToHtml(join(d['text/markdown'])));
          else if (d['text/plain']) parts.push(`<p style="${OUT}">${esc(join(d['text/plain']).replace(/\n$/, ''))}</p>`);
        }
      }
    } else if (src.trim()) parts.push(`<p style="${OUT}">${esc(src)}</p>`);
  }
  if (!parts.length) throw new Error('the notebook is empty');
  return { title: title || name, html: parts.join(''), cells: cells.length, shown: Math.min(cells.length, 2000), code, pictures, lang };
}
