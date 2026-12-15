// Inspect ▸ Across files: what a set of related documents (a contract, its proposal, the slides about it) say that
// does not fit together. A value given differently in different files, information most of the files give and one
// leaves out, and a label given two values in one file. Read from what Collect finds in each file (label: value pairs,
// totals, table rows). Plain code: no page, no DOM.
import { currencyOf, fits, type Harvest } from './collect';
import { readNumber } from './amount';

export interface Said { file: string; name: string; value: string; where: string }
/** A label the files give different values for. `odd`: the files that differ from what most of them say. */
export interface Disagree { key: string; label: string; said: Said[]; odd: string[]; level: 'bad' | 'look' }
/** A label most files give, that some leave out. */
export interface Missing { key: string; label: string; have: number; missingIn: { file: string; name: string }[] }
/** A label one file gives two (or more) different values. */
export interface Within { file: string; name: string; key: string; label: string; values: string[] }

/* labels that are each file's own by nature (a number, a date it was made, who it is to): different in every file,
   and right to be */
const OWN = /(?:^|\s)(?:number|id|ref|reference|date|issued|dated|page|file|name|to|from|signature|signed by|prepared by|version)$/;

/** One value as compared: an amount as its number and its currency or % ("€120,000" is not "$120,000", 50% is not
 *  50), else the words without case or spacing. */
const norm = (v: string) => { const n = readNumber(v); return n ? `#${n.value}|${n.unit === '%' ? '%' : currencyOf(v) ?? ''}` : v.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim(); };
/** Amounts of one value written with less said ("120,000", "$120,000") joined to the one currency they fit, when
 *  there is just one. */
function joinLoose(groups: Map<string, Said[]>) {
  /* (a bare $ first, so a plain number then finds the one currency left) */
  const loose = [...groups.keys()].filter(k => /^#[^|]*\|\$?$/.test(k)).sort((x, y) => y.length - x.length);
  for (const k of loose) {
    const bar = k.indexOf('|'), v = k.slice(0, bar + 1), cur = k.slice(bar + 1);
    const to = [...groups.keys()].filter(o => {
      if (o === k || !o.startsWith(v)) return false;
      const x = o.slice(v.length);
      return x !== '' && x !== '%' && (cur === '' || (x !== '$' && fits('$', x)));
    });
    if (to.length !== 1) continue;
    groups.get(to[0])!.push(...groups.get(k)!); groups.delete(k);
  }
}

export function across(all: Harvest[]): { disagree: Disagree[]; missing: Missing[]; within: Within[] } {
  const by = new Map<string, { labels: Map<string, number>; said: Said[] }>();
  const within: Within[] = [];
  for (const h of all) {
    for (const p of h.pairs) {
      const e = by.get(p.key) ?? { labels: new Map<string, number>(), said: [] as Said[] };
      e.labels.set(p.label, (e.labels.get(p.label) ?? 0) + 1);
      e.said.push({ file: h.id, name: h.name, value: p.value, where: p.where });
      by.set(p.key, e);
      if (p.others?.length) within.push({ file: h.id, name: h.name, key: p.key, label: p.label, values: [p.value, ...p.others] });
    }
  }
  const labelOf = (e: { labels: Map<string, number> }) => [...e.labels].sort((a, b) => b[1] - a[1])[0][0];
  const disagree: Disagree[] = [], missing: Missing[] = [];
  for (const [key, e] of by) {
    const files = new Set(e.said.map(s => s.file));
    if (files.size < 2) continue;
    const groups = new Map<string, Said[]>();
    for (const s of e.said) { const k = norm(s.value); (groups.get(k) ?? groups.set(k, []).get(k)!).push(s); }
    joinLoose(groups);
    if (groups.size > 1) {
      const sorted = [...groups.values()].sort((a, b) => b.length - a.length);
      /* every file different (each its own invoice number, its own date): their own by nature, not a contradiction */
      const allOwn = sorted.every(g => g.length === 1) && files.size >= 3;
      if (!allOwn && !(OWN.test(key) && sorted[0].length === 1)) {
        const most = sorted[0].length > sorted[1].length ? sorted[0] : null;
        const odd = most ? [...new Set(sorted.slice(1).flat().map(s => s.file))] : [];
        disagree.push({ key, label: labelOf(e), said: e.said, odd, level: most && files.size >= 3 ? 'bad' : 'look' });
      }
    }
  }
  /* what most files give (at least three files, and two thirds of them), and which leave it out */
  if (all.length >= 3) {
    for (const [key, e] of by) {
      const files = new Set(e.said.map(s => s.file));
      if (files.size < Math.max(2, Math.ceil(all.length * 2 / 3)) || files.size === all.length || OWN.test(key)) continue;
      missing.push({ key, label: labelOf(e), have: files.size, missingIn: all.filter(h => !files.has(h.id)).map(h => ({ file: h.id, name: h.name })) });
    }
  }
  disagree.sort((a, b) => (a.level === b.level ? b.said.length - a.said.length : a.level === 'bad' ? -1 : 1));
  missing.sort((a, b) => b.have - a.have);
  return { disagree, missing, within };
}
