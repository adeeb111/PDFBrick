/* What a PDF's own bytes say that a parsed document no longer does: its version line, how many times it was saved
   (the chain of cross-reference sections, each save adding one), objects a later save deleted or changed, the
   streams that pack other objects, and the hint stream of a file made for fast web viewing (linearized). Read only. */

export interface Scan {
  version: string;
  saves: number;
  /* object and cross-reference streams: pdf-lib unpacks them and does not keep them */
  packed: { n: number; g: number; kind: 'ObjStm' | 'XRef' }[];
  /* "n g" of objects a later save deleted, and of those a later save wrote again */
  freed: Set<string>;
  replaced: Set<string>;
  /* earlier versions of changed objects still in the file */
  earlier: number;
  /* "n g" of a linearized file's hint streams (found by their place in the file, not by a reference) */
  hints: Set<string>;
}

export function scanFile(bytes: Uint8Array): Scan {
  const text = new TextDecoder('latin1').decode(bytes);
  const version = /%PDF-(\d\.\d)/.exec(text.slice(0, 1024))?.[1] ?? '';
  /* every object written in the file, with where it starts */
  const heads = new Map<string, number[]>(), at = new Map<number, string>(), packed: Scan['packed'] = [];
  for (const m of text.matchAll(/(?:^|[\s>\]])(\d{1,10})\s+(\d{1,5})\s+obj\b/g)) {
    const key = `${+m[1]} ${+m[2]}`;
    const off = m.index! + (/^\d/.test(m[0]) ? 0 : 1);
    heads.set(key, [...(heads.get(key) ?? []), off]); at.set(off, key);
    const kind = /^[^]{0,600}?\/Type\s*\/(ObjStm|XRef)\b/.exec(text.slice(off, off + 700).split(/\bstream\b/)[0])?.[1];
    if (kind && !packed.some(p => `${p.n} ${p.g}` === key)) packed.push({ n: +m[1], g: +m[2], kind: kind as 'ObjStm' | 'XRef' });
  }
  /* the cross-reference sections, newest first, by startxref and each one's /Prev */
  const sections: { table: boolean; at: number }[] = [];
  let off = +(/startxref\s+(\d+)\s*%%EOF\s*$/.exec(text.slice(-2048))?.[1] ?? NaN);
  const seen = new Set<number>();
  while (Number.isFinite(off) && off > 0 && off < text.length && !seen.has(off) && sections.length < 500) {
    seen.add(off);
    const table = text.startsWith('xref', off);
    sections.push({ table, at: off });
    const end = table ? text.indexOf('trailer', off) : off;
    if (end < 0) break;
    const dict = text.slice(end, end + 4096).split(table ? 'startxref' : /\bstream\b/)[0];
    off = +(/\/Prev\s+(\d+)/.exec(dict)?.[1] ?? NaN);
  }
  const head = text.slice(0, 2048), linear = /\/Linearized\b/.test(head);
  /* a linearized file's first-page section points back to the main one: one save, two sections */
  const saves = Math.max(1, sections.length - (linear && sections.length >= 2 ? 1 : 0)) || 1;
  /* deleted objects: the newest classic table's word on each number wins */
  const last = new Map<number, { f: boolean; g: number }>();
  for (const s of [...sections].reverse()) {
    if (!s.table) continue;
    const body = text.slice(s.at + 4, text.indexOf('trailer', s.at));
    const re = /(\d+)\s+(\d+)\s*[\r\n]+|(\d{10})\s(\d{5})\s([nf])/g;
    let n = 0;
    for (const m of body.matchAll(re)) {
      if (m[1] !== undefined) { n = +m[1]; continue; }
      last.set(n, { f: m[5] === 'f', g: +m[4] }); n++;
    }
  }
  const freed = new Set<string>(), replaced = new Set<string>();
  let earlier = 0;
  for (const [key, offs] of heads) {
    const [n] = key.split(' ').map(Number), l = last.get(n);
    if (l?.f && n !== 0) freed.add(key);
    if (offs.length > 1) { replaced.add(key); earlier += offs.length - 1; }
  }
  const hints = new Set<string>();
  const h = /\/H\s*\[\s*(\d+)/.exec(head)?.[1];
  if (linear && h) { const k = at.get(+h); if (k) hints.add(k); }
  return { version, saves, packed, freed, replaced, earlier, hints };
}
