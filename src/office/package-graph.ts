// What holds an Office file together, looked at before it replaces the person's own (PB-A03): every part a part points
// at is there, every id it uses is in its relationships, every part says what it is, and what a cell, a note mark or a
// list names by number exists. Office opens a file without these with a repair, or not at all, though each part is
// well-formed XML.
import { scanXml, type XAttr } from '../tools/convert/xml-strict';
import type { OfficeKind } from './origin';

/* the namespaces of r:id, as Office writes them and in the strict form of the standard */
const REL_NS = /^http:\/\/(?:schemas\.openxmlformats\.org|purl\.oclc\.org\/ooxml)\/officeDocument(?:\/2006)?\/relationships$/;
const val = (attrs: XAttr[], local: string) => attrs.find(a => a.local === local)?.value;

interface Rel { id: string; type: string; target: string; outside: boolean }

/** The full name of the part a relationship leads to from `owner` ('' for the package itself); '' when it stays inside
 *  its own part ("#Sheet2!A1"). */
export function partAt(owner: string, target: string): string {
  let path = target.replace(/#.*$/, '');
  if (!path) return '';
  try { path = decodeURIComponent(path); } catch { /* a % that is only a % */ }
  const out = path.startsWith('/') ? [] : owner.split('/').slice(0, -1);
  for (const s of path.split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s);
  return out.join('/');
}
/** The part a relationships part belongs to. */
const ownerOf = (rels: string) => rels.replace(/(^|\/)_rels\/([^/]*)\.rels$/i, '$1$2');

/** Reads each part once (as the strict reader does, throwing where it would) and keeps what the parts say of each
 *  other; `faults` then says what does not hold. */
export function packageGraph(kind: OfficeKind) {
  const rels = new Map<string, Rel[]>(), uses = new Map<string, Set<string>>();
  const defaults = new Set<string>(), overrides = new Map<string, string>();
  /* Excel: how many cell styles and shared texts there are, and the highest each sheet asks for. Word: the notes,
     comments and lists there are, and those the text names */
  let styles = 0, texts = 0, sheets = 0;
  const topStyle = new Map<string, number>(), topText = new Map<string, number>(), ownSheet: number[] = [];
  /* (an answer written twice in a cell, or one that is no number where a number is said: Excel refuses the workbook) */
  const badCell = new Map<string, string>();
  const there: Record<string, Set<string>> = {}, named: { what: string; id: string; part: string }[] = [], seen = new Set<string>();

  const read = (name: string, text: string) => {
    const low = name.toLowerCase();
    if (low === '[content_types].xml') {
      scanXml(text, { start(local, _ns, at) {
        if (local === 'Default') defaults.add((val(at, 'Extension') ?? '').toLowerCase());
        if (local === 'Override') overrides.set((val(at, 'PartName') ?? '').replace(/^\//, '').toLowerCase(), val(at, 'ContentType') ?? '');
      } }, true);
      return;
    }
    if (low.endsWith('.rels')) {
      const list: Rel[] = [];
      scanXml(text, { start(local, _ns, at) { if (local === 'Relationship') list.push({ id: val(at, 'Id') ?? '', type: (val(at, 'Type') ?? '').replace(/^.*\//, ''), target: val(at, 'Target') ?? '', outside: val(at, 'TargetMode') === 'External' }); } }, true);
      rels.set(ownerOf(low), list);
      return;
    }
    /* the prefixes of r:id here: declared on the root nearly always, sometimes on the element that uses them */
    const prefixes = new Set<string>(), ids = new Set<string>(), sheet = kind === 'xlsx' && low.startsWith('xl/worksheets/');
    const word = kind === 'docx' && low.startsWith('word/');
    let inXfs = false, shared = false, value = false, n = '', plain = false, answers = 0, cell = '';
    scanXml(text, {
      start(local, _ns, at) {
        for (const a of at) if (a.name.startsWith('xmlns:') && REL_NS.test(a.value)) prefixes.add(a.name.slice(6));
        if (prefixes.size) for (const a of at) { const c = a.name.indexOf(':'); if (c > 0 && a.value && prefixes.has(a.name.slice(0, c))) ids.add(a.value); }
        if (sheet) {
          if (local === 'c') {
            const s = Number(val(at, 's') ?? 0);
            if (s > (topStyle.get(name) ?? -1)) topStyle.set(name, s);
            const kind = val(at, 't') ?? 'n'; shared = kind === 's'; plain = kind === 'n'; answers = 0; cell = val(at, 'r') ?? '';
          } else if (local === 'v') { value = shared || plain; n = ''; if (++answers === 2 && !badCell.has(name)) badCell.set(name, cell); }
        } else if (low === 'xl/styles.xml') { if (local === 'cellXfs') inXfs = true; else if (inXfs && local === 'xf') styles++; }
        else if (low === 'xl/sharedstrings.xml') { if (local === 'si') texts++; }
        else if (low === 'xl/workbook.xml') { if (local === 'sheet') sheets++; const own = local === 'definedName' ? val(at, 'localSheetId') : undefined; if (own !== undefined) ownSheet.push(Number(own)); }
        else if (word) {
          const id = val(at, 'id') ?? '';
          if ((local === 'footnote' || local === 'endnote' || local === 'comment') && low === `word/${local}s.xml`) (there[local] ??= new Set()).add(id);
          else if (local === 'num' && low === 'word/numbering.xml') (there.num ??= new Set()).add(val(at, 'numId') ?? '');
          else {
            const what = /^(footnote|endnote|comment)Reference$/.exec(local)?.[1] ?? (local === 'numId' ? 'num' : ''), of = what === 'num' ? val(at, 'val') ?? '0' : id;
            /* (list 0 is "no list") */
            if (what && !(what === 'num' && of === '0') && !seen.has(`${what} ${of} ${name}`)) { seen.add(`${what} ${of} ${name}`); named.push({ what, id: of, part: name }); }
          }
        }
      },
      text(v) { if (value) n += v; },
      end(local) {
        if (local === 'cellXfs') inXfs = false;
        if (value && local === 'v') {
          value = false; const k = Number(n);
          if (plain) { if (!Number.isFinite(k) && !badCell.has(name)) badCell.set(name, cell); } else if (k > (topText.get(name) ?? -1)) topText.set(name, k);
        }
      },
    }, true);
    if (ids.size) uses.set(name, ids);
  };

  const faults = (parts: string[], main: string): string[] => {
    const out: string[] = [], have = new Set(parts.map(p => p.toLowerCase()));
    if (!(rels.get('') ?? []).some(r => r.type === 'officeDocument' && partAt('', r.target).toLowerCase() === main)) out.push(`_rels/.rels: ${main}`);
    for (const p of parts) {
      const low = p.toLowerCase();
      if (low === '[content_types].xml' || p.endsWith('/')) continue;
      if (!overrides.has(low) && !defaults.has(/\.([^./]*)$/.exec(low)?.[1] ?? '')) out.push(`[Content_Types].xml: ${p}`);
    }
    for (const [owner, list] of rels) for (const r of list) {
      /* (a link within the document, and Word's own "NULL" for a picture it lost, lead to no part) */
      if (r.outside || r.type === 'hyperlink' || r.target === 'NULL') continue;
      const at = partAt(owner, r.target);
      if (at && !have.has(at.toLowerCase())) out.push(`${owner || '_rels/.rels'}: ${at}`);
    }
    for (const [p, ids] of uses) { const own = new Set((rels.get(p.toLowerCase()) ?? []).map(r => r.id)); for (const id of ids) if (!own.has(id)) out.push(`${p}: ${id}`); }
    for (const [p, s] of topStyle) if (s > 0 && s >= styles) out.push(`${p}: xl/styles.xml ${s}`);
    for (const [p, k] of topText) if (k >= texts) out.push(`${p}: xl/sharedStrings.xml ${k}`);
    for (const [p, c] of badCell) out.push(`${p}: ${c}`);
    for (const k of ownSheet) if (k >= sheets) out.push(`xl/workbook.xml: localSheetId ${k}`);
    for (const { what, id, part } of named) if (!there[what]?.has(id)) out.push(`${part}: ${what} ${id}`);
    /* a slide without its layout, and a layout without its master, do not open */
    if (kind === 'pptx') for (const p of parts) {
      const need = /^ppt\/slides\/[^/]+\.xml$/i.test(p) ? 'slideLayout' : /^ppt\/slideLayouts\/[^/]+\.xml$/i.test(p) ? 'slideMaster' : '';
      if (need && !(rels.get(p.toLowerCase()) ?? []).some(r => r.type === need)) out.push(`${p}: ${need}`);
    }
    return out;
  };
  return { read, faults };
}
