/* A paper's own details from its first page: title, authors, year, DOI, abstract and keywords. Done with rules on
   the text and its sizes (the title is the largest text near the top, the names come under it), not with a server,
   so it works offline and on any PDF. Every field says how it was found, so the screen can ask the person to check
   the guesses before the reference is used. A DOI found here can fill in the rest from Crossref, when asked. */
import { findDois, findArxiv, findIsbns } from './formats';
import { flipName, yearOf, type Ref } from './ref';

/** A line of the first page: its text, font size, and how far down the page it is (0 top, 1 bottom). */
export interface MetaLine { text: string; size: number; y: number }
/** The PDF's own document properties (Title, Author, Subject, Keywords, CreationDate). */
export interface PdfInfo { Title?: string; Author?: string; Subject?: string; Keywords?: string; CreationDate?: string }
export type How = 'file' | 'page' | 'guess';
export interface Guess { ref: Partial<Ref>; how: Partial<Record<keyof Ref, How>>; arxiv?: string }

/* text that sits at the top of papers but is never their title */
const NOT_TITLE = /(\bvol\.|\bvolume\b|\bno\.\s*\d|\bissn\b|\bdoi\b|©|\bcopyright\b|https?:|www\.|arxiv|received|accepted|published|journal of|proceedings|transactions|\bpp\.|preprint|manuscript|licen[cs]e|open access|research article|original article|page \d)/i;
/* a file property that is not really the title: a file name, a template, an editor's name */
const JUNK_TITLE = /^(untitled|microsoft word|document\d*|.*\.(docx?|tex|dvi|pdf|indd|qxd|rtf)|slide \d+|presentation\d*|\d+|title)$/i;
const JUNK_AUTHOR = /^(unknown|admin(istrator)?|user|owner|author|pdf|\w+\d+|[a-z]+)$/;
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s*†‡§¶#,;:]+|[\s*†‡§¶#,;:]+$/g, '').trim();

/** Names in an author line ("Ann Smith¹, Bo Lee*² and Ji Kim³", "A. Smith, B. Lee"), in the field's form. */
export function namesFrom(line: string): string {
  const s = line.replace(/\band\b|&/g, ',').replace(/[\d\p{No}*†‡§¶✉]+/gu, ' ').replace(/\([^)]*\)/g, ' ').replace(/\S+@\S+/g, ' ');
  const parts = s.split(/[,;·•]|\s{3,}/).map(clean).filter(Boolean);
  /* (lowercase particles before the family name: Jan van der Berg, Mary de la Cruz) */
  const names = parts.filter(p => /^(\p{Lu}[\p{L}'’.-]*\.?\s+){1,3}((van|von|der|den|de|da|di|del|du|la|le|ter|ten)\s+){0,3}\p{Lu}[\p{L}'’-]+$/u.test(p) && p.split(/\s+/).length <= 6);
  return names.map(flipName).join('; ');
}

/** The details found on a first page and in the file's properties. */
export function guessMeta(lines: MetaLine[], info: PdfInfo = {}): Guess {
  const ref: Partial<Ref> = {}, how: Guess['how'] = {};
  const set = <K extends keyof Ref>(k: K, v: Ref[K] | undefined, h: How) => { if (v && !(k in ref)) { ref[k] = v; how[k] = h; } };
  const text = lines.map(l => l.text).join('\n');

  set('doi', findDois(text)[0], 'page');
  const arxiv = findArxiv(text)[0];
  set('isbn', findIsbns(text)[0], 'page');

  /* the title: the file's own, when it is a real title; else the largest lines in the top half, read together */
  const ft = clean(info.Title ?? '');
  if (ft.length >= 8 && !JUNK_TITLE.test(ft) && /\s/.test(ft)) set('title', ft, 'file');
  const top = lines.filter(l => l.y < 0.55 && clean(l.text).length >= 3 && !NOT_TITLE.test(l.text));
  let titleEnd = -1;
  if (top.length) {
    const big = Math.max(...top.map(l => l.size));
    const at = lines.indexOf(top.find(l => l.size >= big * 0.92)!);
    let j = at; const parts: string[] = [];
    while (j < lines.length && lines[j].size >= big * 0.92 && lines[j].y < 0.6 && parts.join(' ').length < 300) { parts.push(clean(lines[j].text)); j++; }
    titleEnd = j;
    const t = parts.join(' ').replace(/-\s+(?=\p{Ll})/gu, '');
    if (t.length >= 8) set('title', /^[\p{Lu}\d\s\W]+$/u.test(t) && t.length > 20 ? t.toLowerCase().replace(/(^|[.:?!]\s+)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : t, 'page');
  }

  /* the authors: the file's own if they look like names; else the lines just under the title that read as names */
  const fa = (info.Author ?? '').trim();
  if (fa && !JUNK_AUTHOR.test(fa) && /\s/.test(fa)) { const n = namesFrom(fa); if (n) set('author', n, 'file'); }
  if (titleEnd >= 0) {
    for (let j = titleEnd; j < Math.min(lines.length, titleEnd + 6); j++) {
      if (/abstract|introduction/i.test(lines[j].text)) break;
      const n = namesFrom(lines[j].text);
      if (n) { set('author', n, 'page'); const more = namesFrom(lines[j + 1]?.text ?? ''); if (more && lines[j + 1].size === lines[j].size && ref.author && how.author === 'page') ref.author += `; ${more}`; break; }
    }
  }

  /* the year: a copyright or publication line, else the most common plausible year at the top of the page,
     else the file's creation date (only a guess: files are made and saved again long after a paper comes out) */
  const now = new Date().getFullYear();
  const plausible = (y: string) => !!y && Number(y) >= 1900 && Number(y) <= now + 1;
  const stated = text.match(/(?:©|\(c\)|copyright|published(?: online)?:?|accepted:?)\s*(?:\d{1,2}\s+\w+\s+)?((?:19|20)\d\d)/i)?.[1];
  if (plausible(stated ?? '')) set('year', stated, 'page');
  else {
    const counts = new Map<string, number>();
    for (const l of lines.filter(l => l.y < 0.25 || l.y > 0.85)) for (const m of l.text.matchAll(/\b(19|20)\d\d\b/g)) if (plausible(m[0])) counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
    const best = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best) set('year', best, 'page');
    else { const y = yearOf(info.CreationDate?.replace(/^D:/, '').slice(0, 4)); if (plausible(y)) set('year', y, 'guess'); }
  }

  /* the abstract and the keywords, where the paper names them */
  const abs = text.match(/\babstract\b[\s.:—–-]*([\s\S]{40,3000}?)(?=\n\s*(?:keywords|key words|index terms|(?:1\.?|I\.)\s+introduction|introduction)\b)/i)?.[1];
  if (abs) set('abstract', abs.replace(/-\n(?=\p{Ll})/gu, '').replace(/\s+/g, ' ').trim(), 'page');
  const kw = text.match(/\b(?:keywords|key words|index terms)\b\s*[:—–-]?\s*([^\n]{3,400}(?:\n[^\n]{3,200})?)/i)?.[1] ?? info.Keywords;
  if (kw) { const k = kw.split(/\n\s*(?:[IVX\d]+\.?\s+)?introduction\b/i)[0].split(/[,;·•\n]/).map(clean).filter(w => w && w.length < 60 && !/introduction/i.test(w)); if (k.length) { ref.keywords = k.slice(0, 20); how.keywords = 'page'; } }
  /* the journal, volume and issue, from a running head such as "IEEE TRANSACTIONS ON …, VOL. 21, NO. 4, APRIL 2022" */
  for (const l of lines.filter(x => x.y < 0.12 || x.y > 0.9)) {
    const m = l.text.match(/^(.{0,140}?(?:journal|transactions|letters|proceedings|review|magazine|annals|bulletin)[^,]{0,100}),?\s*vol(?:ume)?\.?\s*(\d{1,4})(?:,?\s*(?:no|issue)\.?\s*(\d{1,4}))?/i);
    if (!m) continue;
    const name = clean(m[1]);
    set('container', /^[\p{Lu}\d\s\W]+$/u.test(name) ? name.split(/\s+/).map((w, i) => /^(ON|OF|AND|FOR|IN|THE|A|AN|TO)$/.test(w) && i ? w.toLowerCase() : w.length <= 4 && /^[A-Z]+$/.test(w) && !/^(ON|OF|AND|FOR|IN|THE|A|AN|TO)$/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()).join(' ') : name, 'page');
    set('volume', m[2], 'page'); if (m[3]) set('issue', m[3], 'page');
    break;
  }
  if (ref.doi || arxiv || ref.container) set('kind', 'article', 'guess');
  return { ref, how, ...(arxiv ? { arxiv } : {}) };
}
