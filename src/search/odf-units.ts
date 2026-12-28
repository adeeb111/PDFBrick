// The words of an OpenDocument file (.odt, .ods, .odp), straight from its content.xml: no window needed (documents.ts,
// which makes a document or a sheet of it to edit, uses the page's own XML reader).
import type { Unit } from './extract';

export const colName = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

/** `plain` writes &amp; and the like as letters. */
export function odfUnits(xml: string, kind: 'odt' | 'ods' | 'odp', plain: (s: string) => string): Unit[] {
  if (/<!ENTITY/i.test(xml)) throw new Error('it declares its own XML entities, which PDFBrick does not read');
  const from = xml.indexOf('<office:body'), out: Unit[] = [], notes: string[] = [], comments: string[] = [];
  if (from < 0) throw new Error('the file looks damaged or cut short');
  /* (a note or a comment stands in the middle of a paragraph: the paragraph waits for it to end) */
  const waiting: { para: string; cell: string[] }[] = [];
  let para = '', cell: string[] = [], skip = '', paras = 0, slide = 0, said: string[] = [], sheet = '', row = 0, col = 0, tables = 0, rows = 1, at = '';
  const attr = (tag: string, name: string) => { const v = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]; return v === undefined ? undefined : plain(v); };
  const count = (tag: string, name: string) => Math.max(1, Math.floor(Number(attr(tag, name) ?? 1)) || 1);
  const flush = () => {
    const text = para; para = '';
    if (waiting.length || (kind === 'ods' && at)) { if (text) cell.push(text); }
    else if (kind === 'odp') { if (text.trim()) said.push(text.trim()); }
    else out.push({ where: `Paragraph ${++paras}`, text });
  };
  const endSlide = () => { if (slide) out.push({ where: `Slide ${slide}`, page: slide, text: said.join(' ') }); said = []; };
  for (const m of xml.slice(from).matchAll(/<(\/?)([\w:.-]+)([^<>]*)>|([^<]+)/g)) {
    const [, shut, name, tag, text] = m;
    if (skip) { if (shut && name === skip) skip = ''; continue; }
    if (text !== undefined) { if (!/^\s*$/.test(text) || para) para += plain(text.replace(/\s+/g, ' ')); continue; }
    const alone = tag.endsWith('/');
    if (name === 'text:s') para += ' '.repeat(Math.min(1000, count(tag, 'text:c')));
    else if (name === 'text:tab' || name === 'text:line-break') para += ' ';
    else if (name === 'text:p' || name === 'text:h') { if (shut || alone) flush(); else para = ''; }
    /* (words taken out with changes tracked are not words of the document; a note's number and a comment's writer neither) */
    else if (/^(text:tracked-changes|office:forms|text:note-citation|dc:creator|dc:date|svg:title|svg:desc|script:.*)$/.test(name)) { if (!shut && !alone) skip = name; }
    else if (name === 'text:note' || name === 'office:annotation') {
      if (alone) continue;
      if (!shut) { waiting.push({ para, cell }); para = ''; cell = []; }
      else { const was = waiting.pop(), words = cell.join(' ').replace(/\s+/g, ' ').trim(); if (!was) continue; para = was.para; cell = was.cell; if (words && kind === 'ods' && at) out.push({ where: `${sheet} · ${at}`, text: words }); else if (words) (name === 'text:note' ? notes : comments).push(words); }
    }
    else if (name === 'draw:page') { if (shut || alone) { if (alone) slide++; endSlide(); } else { slide++; said = []; } }
    else if (kind === 'ods') {
      if (name === 'table:table') { if (shut) tables--; else if (!alone && !tables++) { sheet = attr(tag, 'table:name') ?? 'Sheet'; row = 0; } }
      else if (tables !== 1) continue;
      else if (name === 'table:table-row') { if (shut) row += rows; else if (alone) row += count(tag, 'table:number-rows-repeated'); else { rows = count(tag, 'table:number-rows-repeated'); col = 0; } }
      else if (name === 'table:table-cell' || name === 'table:covered-table-cell') {
        if (!shut) { at = `${colName(Math.min(col, 1e6))}${row + 1}`; cell = []; para = ''; col += count(tag, 'table:number-columns-repeated'); }
        if (shut || alone) { const words = cell.join('\n'); if (words.trim()) out.push({ where: `${sheet} · ${at}`, text: words }); at = ''; cell = []; }
      }
    }
  }
  /* (a file cut short in the middle of a paragraph or a slide keeps what it has of it) */
  const last = [...cell, para].join(' ').trim(); if (last) { const words = last; para = ''; if (kind === 'odp') said.push(words); else out.push(kind === 'ods' ? { where: `${sheet || 'Sheet'} · ${at || 'A1'}`, text: words } : { where: `Paragraph ${++paras}`, text: words }); }
  if (kind === 'odp' && said.length) endSlide();
  for (const [where, list] of [['Footnotes', notes], ['Comments', comments]] as const) if (list.length) out.push({ where, text: list.join(' ') });
  return out;
}
