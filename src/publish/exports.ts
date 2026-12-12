/* The book as an eBook (EPUB 3), a web page (one HTML file with its contents beside it), a Word file, and LaTeX
   (a .tex per chapter, the main file, the references as .bib and the pictures), all from the same assembled text.
   Reflowing outputs leave out what only paper needs (running heads, page numbers, crop marks): an eBook's pages are the
   reader's. Pictures kept in the text as data are written out as files. */
import { colName } from '../office/formula';
import { zipSync, strToU8 } from 'fflate';
import type { Book, Chapter } from './book';
import { mergeSources, prepareChapter, citeOrder, refreshWithNotes, type Words } from './assemble';
import { readCiteField } from '../research/cite-field';
import { styleCtx, bibliography, STYLES } from '../research/styles';
import { writeBib } from '../research/bibtex';
import type { Ref } from '../research/ref';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export interface Part { id: string; title: string; label: string; html: string; notes: { id: string; html: string }[] }
export interface Parts { parts: Part[]; sources: Ref[]; refs: { tag: string; html: string }[]; heading: string; index: [string, Part[]][] }

/** The book's chapters ready for a reflowing output: each with its number, title, text (citations in the book's style)
 *  and notes; the one reference list; the index with the pages of the last print build. */
export function bookParts(b: Book, chapters: Chapter[], w: Words): Parts {
  const doc = document.implementation.createHTMLDocument('book');
  const { sources, rename } = mergeSources(chapters);
  let n = 0, app = 0;
  const parts = chapters.filter(c => c.kind !== 'blank').map(c => {
    const label = c.kind === 'appendix' ? colName(app++) : String(++n);
    const p = prepareChapter(c, label, rename.get(c.id), doc);
    return { id: `ch${label}`, title: p.title, label: c.kind === 'appendix' ? `${w.appendix} ${label}` : label, html: p.html, notes: p.notes };
  });
  /* the citations in the book's style, numbered in the order the book cites them */
  const box = doc.createElement('div');
  box.innerHTML = parts.map(p => `<section data-part="${p.id}">${p.html}</section>`).join('');
  /* (a work cited only in a footnote or endnote is cited too: it is numbered and listed where the note's mark is) */
  const notes = parts.flatMap(p => p.notes);
  refreshWithNotes(box, notes, sources, b.style);
  box.querySelectorAll<HTMLElement>('section[data-part]').forEach(s => { const p = parts.find(x => x.id === s.dataset.part); if (p) p.html = s.innerHTML; });
  /* each chapter's note marks numbered from 1 in the order a reader meets them (a mark keeps what Write typed, often
     "*", and the notes are kept in the order they were made), each a link to its note at the chapter's end; the notes
     listed in that order, as the PDF and Word file number them; a note no mark points to is left out, as there */
  for (const p of parts) {
    if (!p.notes.length) continue;
    const d = doc.createElement('div'), byId = new Map(p.notes.map(m => [m.id, m])), seen: Part['notes'] = [];
    d.innerHTML = p.html;
    d.querySelectorAll<HTMLElement>('[data-fn]').forEach(s => {
      const m = byId.get(s.dataset.fn ?? ''); if (!m) return;
      if (!seen.includes(m)) seen.push(m);
      s.innerHTML = `<a href="#${esc(p.id)}-${esc(m.id)}">${seen.indexOf(m) + 1}</a>`;
    });
    p.html = d.innerHTML; p.notes = seen;
  }
  const order = citeOrder(box.innerHTML, notes);
  const refs = b.back.refs && sources.length ? bibliography(styleCtx(b.style, sources, order), order.length ? order : undefined) : [];
  /* the index without pages (an eBook has none): each term with the chapters it is in, as links */
  const plain = parts.map(p => ({ p, text: new DOMParser().parseFromString(`<body>${p.html}</body>`, 'text/html').body.textContent ?? '' }));
  const index = b.back.index ? (b.terms ?? []).map(t => { const re = new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{M}\\p{N}])`, 'iu'); return [t, plain.filter(x => re.test(x.text)).map(x => x.p)] as [string, Part[]]; }).sort((a, c) => a[0].localeCompare(c[0])) : [];
  return { parts, sources, refs, heading: STYLES.find(s => s.id === b.style)?.heading ?? w.references, index };
}

/** Pictures kept in the text as data written out as files; the text points to them. */
function pictures(html: string, dir: string, files: Record<string, Uint8Array>, made: { n: number }): string {
  return html.replace(/src="data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)"/g, (_m, kind: string, data: string) => {
    const ext = kind === 'jpeg' ? 'jpg' : kind === 'svg+xml' ? 'svg' : kind, name = `img${++made.n}.${ext}`;
    try { files[`${dir}${name}`] = Uint8Array.from(atob(data), c => c.charCodeAt(0)); } catch { return 'src=""'; }
    return `src="img/${name}"`;
  });
}
/** HTML made well-formed XHTML (an eBook reader insists): parsed and written back as XML, PDFBrick's own marks left out. */
function xhtml(html: string): string {
  const d = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, 'text/html');
  d.body.querySelectorAll('[data-toc]').forEach(el => el.remove());
  d.body.querySelectorAll('*').forEach(el => { for (const a of [...el.attributes]) if (/^data-|^contenteditable$/.test(a.name)) el.removeAttribute(a.name); });
  return [...d.body.childNodes].map(n => new XMLSerializer().serializeToString(n)).join('').replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '');
}
const NOTE = (p: Part) => (p.notes.length ? `<section class="notes"><hr/><ol>${p.notes.map(n => `<li id="${esc(p.id)}-${esc(n.id)}">${xhtml(n.html)}</li>`).join('')}</ol></section>` : '');
const CSS = (b: Book) => `body{font-family:${b.type.font === 'sans' ? 'sans-serif' : 'serif'};line-height:1.5;margin:0 5%}h1{font-size:1.8em;margin:2em 0 1em;line-height:1.2}h2{font-size:1.35em;margin:1.5em 0 .5em}h3{font-size:1.1em}p{margin:0 0 .6em;text-align:justify;hyphens:auto}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #999;padding:.2em .4em}.ref{padding-left:1.5em;text-indent:-1.5em}.notes{font-size:.9em}.title{text-align:center;margin-top:30%}.toc li{list-style:none;margin:.3em 0}`;

/** EPUB 3: a title page, a contents page the reader's menu uses, a page per chapter, the references and the index. */
export function epub(b: Book, x: Parts, words: Words): Uint8Array {
  const files: Record<string, Uint8Array> = {}, made = { n: 0 }, id = `urn:uuid:${b.id}-${b.updated}`;
  const page = (title: string, body: string) => strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" href="style.css"/></head><body>${body}</body></html>`);
  const items: { id: string; href: string; title: string }[] = [];
  if (b.front.title) { files['OEBPS/title.xhtml'] = page(b.title, `<section class="title" epub:type="titlepage"><h1>${esc(b.title)}</h1>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ''}${b.author ? `<p>${esc(b.author)}</p>` : ''}</section>`); items.push({ id: 'title', href: 'title.xhtml', title: b.title }); }
  for (const p of x.parts) {
    files[`OEBPS/${p.id}.xhtml`] = page(p.title, `<section epub:type="chapter"><h1>${esc(p.label)} ${esc(p.title)}</h1>${pictures(`${xhtml(p.html)}${NOTE(p)}`, 'OEBPS/img/', files, made)}</section>`);   /* the notes' pictures become files too */
    items.push({ id: p.id, href: `${p.id}.xhtml`, title: `${p.label} ${p.title}` });
  }
  if (x.refs.length) { files['OEBPS/refs.xhtml'] = page(x.heading, `<section epub:type="bibliography"><h1>${esc(x.heading)}</h1>${pictures(x.refs.map(r => `<p class="ref">${xhtml(r.html)}</p>`).join(''), 'OEBPS/img/', files, made)}</section>`); items.push({ id: 'refs', href: 'refs.xhtml', title: x.heading }); }
  if (x.index.length) { files['OEBPS/index.xhtml'] = page(words.index, `<section epub:type="index"><h1>${esc(words.index)}</h1>${x.index.map(([t, ps]) => `<p>${esc(t)}${ps.length ? `, ${ps.map(p => `<a href="${p.id}.xhtml">${esc(p.label)}</a>`).join(', ')}` : ''}</p>`).join('')}</section>`); items.push({ id: 'index', href: 'index.xhtml', title: words.index }); }
  files['OEBPS/nav.xhtml'] = page(words.contents, `<nav epub:type="toc" id="toc"><h1>${esc(words.contents)}</h1><ol class="toc">${items.map(i => `<li><a href="${i.href}">${esc(i.title)}</a></li>`).join('')}</ol></nav>`);
  files['OEBPS/style.css'] = strToU8(CSS(b));
  const pics = Object.keys(files).filter(k => k.startsWith('OEBPS/img/'));
  const mime = (f: string) => (/\.png$/.test(f) ? 'image/png' : /\.jpg$/.test(f) ? 'image/jpeg' : /\.gif$/.test(f) ? 'image/gif' : /\.svg$/.test(f) ? 'image/svg+xml' : 'image/webp');
  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${esc(document.documentElement.lang || 'en')}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(b.title)}</dc:title>${b.author ? `<dc:creator>${esc(b.author)}</dc:creator>` : ''}<dc:language>${esc(document.documentElement.lang || 'en')}</dc:language><meta property="dcterms:modified">${new Date(b.updated).toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${items.map(i => `<item id="${i.id}" href="${i.href}" media-type="application/xhtml+xml"/>`).join('')}${pics.map((f, k) => `<item id="img${k}" href="${f.slice(6)}" media-type="${mime(f)}"/>`).join('')}</manifest>
<spine>${items.map(i => `<itemref idref="${i.id}"/>`).join('')}</spine></package>`);
  files['META-INF/container.xml'] = strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  /* the mimetype first and not compressed, as EPUB requires */
  return zipSync({ mimetype: [strToU8('application/epub+zip'), { level: 0 }], ...files });
}

/** One web page: the contents at the side (a menu on a phone), every chapter, the references and the index. */
export function webPage(b: Book, x: Parts, words: Words): string {
  const nav = `<nav><b>${esc(b.title)}</b><ol>${x.parts.map(p => `<li><a href="#${p.id}">${esc(p.label)} ${esc(p.title)}</a></li>`).join('')}${x.refs.length ? `<li><a href="#refs">${esc(x.heading)}</a></li>` : ''}${x.index.length ? `<li><a href="#index">${esc(words.index)}</a></li>` : ''}</ol></nav>`;
  const body = `${b.front.title ? `<header><h1>${esc(b.title)}</h1>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ''}${b.author ? `<p class="by">${esc(b.author)}</p>` : ''}</header>` : ''}${x.parts.map(p => `<section id="${p.id}"><h1>${esc(p.label)} ${esc(p.title)}</h1>${xhtml(p.html)}${NOTE(p)}</section>`).join('')}${x.refs.length ? `<section id="refs"><h1>${esc(x.heading)}</h1>${x.refs.map(r => `<p class="ref">${r.html}</p>`).join('')}</section>` : ''}${x.index.length ? `<section id="index"><h1>${esc(words.index)}</h1>${x.index.map(([t, ps]) => `<p>${esc(t)}${ps.length ? `, ${ps.map(p => `<a href="#${p.id}">${esc(p.label)}</a>`).join(', ')}` : ''}</p>`).join('')}</section>` : ''}`;
  return `<!DOCTYPE html><html lang="${esc(document.documentElement.lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(b.title)}</title><style>${CSS(b)}body{display:grid;grid-template-columns:260px minmax(0,46em);gap:48px;margin:0 auto;max-width:1100px;padding:32px 24px}nav{position:sticky;top:24px;align-self:start;font-size:.9em}nav ol{padding:0;list-style:none}nav li{margin:.4em 0}nav a{color:inherit}header{margin:2em 0 3em}.by{color:#555}@media(max-width:760px){body{display:block}nav{position:static;border-bottom:1px solid #ddd;margin-bottom:1em}}</style></head><body>${nav}<main>${body}</main></body></html>`;
}

/** LaTeX: main.tex with each chapter as its own file, the references as refs.bib (cited with \cite), the pictures, and
 *  equations as LaTeX (as typed, when they were). Opens in Overleaf or any TeX setup. */
export function latex(b: Book, x: Parts): Uint8Array {
  const files: Record<string, Uint8Array> = {}, made = { n: 0 };
  const TEX: Record<string, string> = { '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '\u00a0': '~' };
  const tex = (s: string) => s.replace(/[\\~^\u00a0#$%&_{}]/g, c => TEX[c] ?? `\\${c}`);
  const conv = (html: string, notes: Part['notes']): string => {
    const d = new DOMParser().parseFromString(`<body>${pictures(html, 'figures/', files, made).replace(/src="img\//g, 'src="figures/')}</body>`, 'text/html');
    /* A caption next to a table or picture goes inside it as \caption; LaTeX numbers it, so "Table 1.1:" is dropped. */
    const holder = (e: Element | null): boolean => !!e && (e.tagName === 'TABLE' || !!e.querySelector('img') || e.tagName === 'IMG');
    const capFor = (e: Element): string => {
      const box = e.tagName === 'IMG' ? (e.closest('p,div,figure') ?? e) : e;
      const c = [box.previousElementSibling, box.nextElementSibling].find(x => x instanceof HTMLElement && x.dataset.caption);
      return c ? `\\caption{${tex((c.textContent ?? '').replace(/^\S+\s+[\d.]+\s*[:.\u2013-]?\s*/, ''))}}` : '';
    };
    const walk = (n: Node): string => {
      if (n.nodeType === 3) return tex(n.textContent ?? '');
      if (n.nodeType !== 1) return '';
      const el = n as HTMLElement, inner = () => [...el.childNodes].map(walk).join(''), tag = el.tagName.toLowerCase();
      if (el.dataset.cite) { const tags = readCiteField(el.dataset.cite).map(i => i.tag), at = readCiteField(el.dataset.cite)[0]?.at; return `\\cite${at ? `[${tex(at)}]` : ''}{${tags.join(',')}}`; }
      if (el.dataset.eq !== undefined) return el.dataset.tex ? `$${el.dataset.tex}$` : `$${(el.textContent ?? '').replace(/[{}]/g, '')}$`;
      if (el.dataset.fn) { const note = notes.find(m => m.id.endsWith(`-${el.dataset.fn}`) || m.id === el.dataset.fn); return note ? `\\footnote{${conv(note.html, [])}}` : ''; }
      if (el.dataset.eqn) { const eq = el.querySelector<HTMLElement>('[data-eq]'); return `\n\\begin{equation}\n${eq?.dataset.tex ?? tex(eq?.textContent ?? '')}\n\\end{equation}\n`; }
      switch (tag) {
        case 'h1': case 'h2': return `\n\\section{${inner()}}\n`;
        case 'h3': return `\n\\subsection{${inner()}}\n`;
        case 'h4': case 'h5': case 'h6': return `\n\\paragraph{${inner()}}\n`;
        case 'p': return el.dataset.caption ? (holder(el.previousElementSibling) || holder(el.nextElementSibling) ? '' : `\n% ${inner()}\n`) : `\n${inner()}\n`;
        case 'b': case 'strong': return `\\textbf{${inner()}}`;
        case 'i': case 'em': return `\\emph{${inner()}}`;
        case 'u': return `\\underline{${inner()}}`;
        case 'sup': return `\\textsuperscript{${inner()}}`;
        case 'sub': return `\\textsubscript{${inner()}}`;
        case 'br': return '\\\\\n';
        case 'a': return el.getAttribute('href')?.startsWith('http') ? `\\href{${el.getAttribute('href')!.replace(/[\\{}]/g, encodeURIComponent).replace(/([#%&])/g, '\\$1')}}{${inner()}}` : inner();
        case 'ul': return `\n\\begin{itemize}\n${[...el.children].map(li => `  \\item ${walk(li).trim()}`).join('\n')}\n\\end{itemize}\n`;
        case 'ol': return `\n\\begin{enumerate}\n${[...el.children].map(li => `  \\item ${walk(li).trim()}`).join('\n')}\n\\end{enumerate}\n`;
        case 'li': return inner();
        case 'img': return `\n\\begin{figure}[htbp]\\centering\\includegraphics[width=\\linewidth]{${el.getAttribute('src') ?? ''}}${capFor(el)}\\end{figure}\n`;
        case 'table': {
          const rows = [...el.querySelectorAll('tr')], cols = Math.max(1, ...rows.map(r => r.children.length));
          return `\n\\begin{table}[htbp]\\centering\n\\begin{tabular}{${'l'.repeat(cols)}}\n\\hline\n${rows.map(r => `${[...r.children].map(walk).join(' & ')} \\\\`).join('\n')}\n\\hline\n\\end{tabular}\n${capFor(el)}\\end{table}\n`;
        }
        case 'div': case 'span': case 'section': default: return inner();
      }
    };
    return [...d.body.childNodes].map(walk).join('').replace(/\n{3,}/g, '\n\n').trim();
  };
  for (const p of x.parts) files[`${p.id}.tex`] = strToU8(`\\chapter{${tex(p.title)}}\n\n${conv(p.html, p.notes)}\n`);
  if (x.sources.length) files['refs.bib'] = strToU8(writeBib(x.sources));
  const cls = b.layout === 'paper' ? 'article' : b.layout === 'magazine' ? 'article' : b.layout === 'thesis' ? 'report' : 'book';
  const chapterCmd = cls === 'article' ? '\\newcommand{\\chapter}[1]{\\section*{#1}}\n' : '';
  const natbib = b.style === 'ieee' ? '\\bibliographystyle{IEEEtran}' : '\\usepackage{natbib}\n\\bibliographystyle{plainnat}';
  files['main.tex'] = strToU8(`\\documentclass[${b.type.size >= 11.5 ? '12pt' : b.type.size >= 10.5 ? '11pt' : '10pt'}${b.cols > 1 ? ',twocolumn' : ''}]{${cls}}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{amsmath,amssymb,graphicx}
\\usepackage[paperwidth=${(b.paper.w / 72).toFixed(2)}in,paperheight=${(b.paper.h / 72).toFixed(2)}in,margin=0.75in]{geometry}
\\usepackage{hyperref}
${natbib.startsWith('\\usepackage') ? natbib.split('\n')[0] : ''}
${chapterCmd}\\title{${tex(b.title)}${b.subtitle ? `\\\\\\large ${tex(b.subtitle)}` : ''}}
\\author{${tex(b.author ?? '')}}
\\date{}
\\begin{document}
${b.front.title ? '\\maketitle\n' : ''}${b.front.contents ? '\\tableofcontents\n' : ''}
${x.parts.map((p, i) => `${/^ch\d+$/.test(p.id) || x.parts.slice(0, i).some(q => !/^ch\d+$/.test(q.id)) ? '' : '\\appendix\n'}\\include{${p.id}}`).join('\n')}
${x.sources.length ? `${natbib.startsWith('\\usepackage') ? natbib.split('\n')[1] : natbib}\n\\bibliography{refs}\n` : ''}\\end{document}
`);
  return zipSync(files);
}
