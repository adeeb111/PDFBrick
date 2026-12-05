// Citations and sources for Write: the works a document cites (Word's Source Manager), a citation's words, the
// bibliography's lines, and the sources part Word keeps them in (customXml, the bibliography schema).
import type { DSource } from '../draw/model';

const B = 'http://schemas.openxmlformats.org/officeDocument/2006/bibliography';
/* (characters XML cannot hold go) */
const x = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The authors' names as written (Smith, Ann; Lee, Bo): each one's last name, or the whole name of an organisation. */
const names = (a: string) => a.split(';').map(n => n.trim()).filter(Boolean);
const last = (n: string) => (n.includes(',') ? n.split(',')[0].trim() : n);

/** A citation's words, as APA writes them: (Smith, 2020), (Smith & Lee, 2020), (Smith et al., 2020). */
export function citeText(s: DSource): string {
  const ns = names(s.author).map(last), who = ns.length > 2 ? `${ns[0]} et al.` : ns.join(' & ') || s.title;
  return `(${who}${s.year ? `, ${s.year}` : ''})`;
}
/** A bibliography line (APA): Smith, A. (2020). Title. Publisher. As HTML, the title in italics. */
export function bibHtml(s: DSource): string {
  /* (Smith, Ann → Smith, A.; a name with an empty part keeps the part it has) */
  const ns = names(s.author).map(n => { if (!n.includes(',')) return n; const l = last(n), f = n.split(',')[1].trim(); const ini = f.split(/\s+/).filter(Boolean).map(w => `${w[0]}.`).join(' '); return l && ini ? `${l}, ${ini}` : l || ini; }).filter(Boolean);
  const who = ns.length > 1 ? `${ns.slice(0, -1).join(', ')}, & ${ns[ns.length - 1]}` : ns[0] ?? '';
  return `${x(who)}${who ? ' ' : ''}(${x(s.year || 'n.d.')}). <i>${x(s.title)}</i>.${s.publisher ? ` ${x(s.publisher)}.` : ''}`;
}
/** A new source's tag, as Word makes them (the first author's name and the year: Smi20), not one already used. */
export function newTag(s: Pick<DSource, 'author' | 'title' | 'year'>, taken: string[]): string {
  const base = `${(last(names(s.author)[0] ?? s.title).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3) || 'Src')}${(s.year ?? '').slice(-2)}`.replace(/[^\w-]/g, '') || 'Src';
  let tag = base, k = 1; while (taken.includes(tag)) { tag = k <= 26 ? `${base}${String.fromCharCode(96 + k)}` : `${base}_${k}`; k++; }
  return tag;
}

/** The sources as Word's sources part (customXml item, bibliography schema). */
export function sourcesXml(list: DSource[]): string {
  const person = (n: string) => (n.includes(',') ? `<b:Person><b:Last>${x(last(n))}</b:Last><b:First>${x(n.split(',')[1].trim())}</b:First></b:Person>` : '');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<b:Sources SelectedStyle="\\APASixthEditionOfficeOnline.xsl" StyleName="APA" Version="6" xmlns:b="${B}" xmlns="${B}">${list.map((s, i) => {
    const ns = names(s.author), people = ns.filter(n => n.includes(',')), org = ns.find(n => !n.includes(','));
    const author = people.length ? `<b:Author><b:Author><b:NameList>${people.map(person).join('')}</b:NameList></b:Author></b:Author>` : org ? `<b:Author><b:Author><b:Corporate>${x(org)}</b:Corporate></b:Author></b:Author>` : '';
    return `<b:Source><b:Tag>${x(s.tag)}</b:Tag><b:SourceType>Book</b:SourceType>${author}<b:Title>${x(s.title)}</b:Title>${s.year ? `<b:Year>${x(s.year)}</b:Year>` : ''}${s.publisher ? `<b:Publisher>${x(s.publisher)}</b:Publisher>` : ''}<b:RefOrder>${i + 1}</b:RefOrder></b:Source>`;
  }).join('')}</b:Sources>`;
}
export const SOURCES_PROPS = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<ds:datastoreItem ds:itemID="{4E2B1C4D-6A0E-4B8B-9C5D-50D1F0B5B0A1}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="${B}"/></ds:schemaRefs></ds:datastoreItem>`;

/** The sources a Word file keeps (any customXml part in the bibliography schema). */
export function readSources(parts: Record<string, Uint8Array>, text: (b: Uint8Array) => string): DSource[] {
  const out: DSource[] = [];
  for (const [name, bytes] of Object.entries(parts)) {
    if (!/^customXml\/item(?!Props)[^/]*\.xml$/i.test(name)) continue;
    const src = text(bytes); if (!src.includes(B)) continue;
    const doc = new DOMParser().parseFromString(src, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) continue;
    const byName = (from: Element | Document, n: string) => [...from.getElementsByTagName('*')].filter(e => e.localName === n);
    for (const s of byName(doc, 'Source').slice(0, 2000)) {
      const one = (n: string, from: Element = s) => [...from.children].find(c => c.localName === n)?.textContent?.trim() ?? '';
      const tag = one('Tag'); if (!/^[^\s"\\]{1,40}$/.test(tag)) continue;
      const auth = [...s.children].find(c => c.localName === 'Author');
      const people = auth ? byName(auth, 'Person').map(p => [one('Last', p), one('First', p)].filter(Boolean).join(', ')) : [];
      const corp = auth ? byName(auth, 'Corporate').map(c => c.textContent?.trim() ?? '') : [];
      out.push({ tag, author: [...people, ...corp].filter(Boolean).join('; ').slice(0, 300), title: one('Title').slice(0, 300), year: one('Year').slice(0, 20), ...(one('Publisher') ? { publisher: one('Publisher').slice(0, 200) } : {}) });
    }
  }
  return out;
}
