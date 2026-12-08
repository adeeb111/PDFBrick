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

/* Word's source types for each kind of work, and back */
const WTYPE: Record<string, string> = { article: 'JournalArticle', book: 'Book', chapter: 'BookSection', conference: 'ConferenceProceedings', report: 'Report', thesis: 'Report', web: 'InternetSite', dataset: 'ElectronicSource', standard: 'Report', other: 'Misc' };
const WKIND: Record<string, string> = { JournalArticle: 'article', ArticleInAPeriodical: 'article', Book: 'book', BookSection: 'chapter', ConferenceProceedings: 'conference', Report: 'report', InternetSite: 'web', DocumentFromInternetSite: 'web', ElectronicSource: 'dataset', Misc: 'other' };
/** The sources as Word's sources part (customXml item, bibliography schema): authors and editors, the journal or
 *  book a work is in, volume, issue, pages, place, edition, DOI and link, so Word's own citation styles have them. */
export function sourcesXml(list: DSource[]): string {
  const person = (n: string) => (n.includes(',') ? `<b:Person><b:Last>${x(last(n))}</b:Last><b:First>${x(n.split(',')[1].trim())}</b:First></b:Person>` : '');
  const role = (tag: string, field?: string) => {
    const ns = names(field ?? ''), people = ns.filter(n => n.includes(',')), org = ns.find(n => !n.includes(','));
    return people.length ? `<b:${tag}><b:NameList>${people.map(person).join('')}</b:NameList></b:${tag}>` : org ? `<b:${tag}><b:Corporate>${x(org)}</b:Corporate></b:${tag}>` : '';
  };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<b:Sources SelectedStyle="\\APASixthEditionOfficeOnline.xsl" StyleName="APA" Version="6" xmlns:b="${B}" xmlns="${B}">${list.map((s, i) => {
    const kind = s.kind ?? 'book', authors = role('Author', s.author) + role('Editor', s.editor);
    const box = kind === 'article' ? 'JournalName' : kind === 'conference' ? 'ConferenceName' : kind === 'chapter' ? 'BookTitle' : kind === 'web' ? 'InternetSiteTitle' : '';
    const el = (n: string, v?: string) => (v ? `<b:${n}>${x(v)}</b:${n}>` : '');
    const month = s.date && /^\d{4}-\d\d/.test(s.date) ? String(Number(s.date.slice(5, 7))) : '';
    return `<b:Source><b:Tag>${x(s.tag)}</b:Tag><b:SourceType>${WTYPE[kind] ?? 'Book'}</b:SourceType>${authors ? `<b:Author>${authors}</b:Author>` : ''}<b:Title>${x(s.title)}</b:Title>${el('Year', s.year)}${el('Month', month)}${box ? el(box, s.container) : ''}${el('Publisher', s.publisher)}${el('City', s.place)}${el('Volume', s.volume)}${el('Issue', s.issue)}${el('Pages', s.pages)}${el('Edition', s.edition)}${el('StandardNumber', s.isbn || s.issn || s.number)}${el('DOI', s.doi)}${el('URL', s.url)}<b:RefOrder>${i + 1}</b:RefOrder></b:Source>`;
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
      /* (Author holds Author and Editor, each a list of people or an organisation; older files put the people straight in) */
      const who = (r: string) => {
        const box = auth ? [...auth.children].find(c => c.localName === r) ?? (r === 'Author' && ![...auth.children].some(c => c.localName === 'Editor') ? auth : undefined) : undefined;
        if (!box) return '';
        const people = byName(box, 'Person').map(p => [one('Last', p), one('First', p)].filter(Boolean).join(', '));
        const corp = byName(box, 'Corporate').map(c => c.textContent?.trim() ?? '');
        return [...people, ...corp].filter(Boolean).join('; ').slice(0, 2000);
      };
      const type = one('SourceType'), kind = WKIND[type] ?? (type ? 'other' : 'book'), v = (n: string, len = 300) => one(n).slice(0, len);
      const month = Number(one('Month')), year = v('Year', 20);
      const src: DSource = { tag, author: who('Author'), title: v('Title', 600), year, kind };
      const add = (k: keyof DSource, val: string) => { if (val) (src as unknown as Record<string, string>)[k] = val; };
      add('publisher', v('Publisher', 600)); add('editor', who('Editor'));
      add('container', v('JournalName') || v('ConferenceName') || v('BookTitle') || v('InternetSiteTitle') || v('PeriodicalTitle'));
      add('place', v('City')); add('volume', v('Volume', 60)); add('issue', v('Issue', 60)); add('pages', v('Pages', 60)); add('edition', v('Edition', 60));
      add('doi', v('DOI')); add('url', /^(https?|ftp):\/\//i.test(v('URL', 2000)) ? v('URL', 2000) : ''); add('number', v('StandardNumber', 120));
      if (month >= 1 && month <= 12 && /^\d{4}$/.test(year)) src.date = `${year}-${String(month).padStart(2, '0')}`;
      out.push(src);
    }
  }
  return out;
}
