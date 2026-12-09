// Shared by the Office qualification files: the corpus, and the checks that a package is whole and kept its parts.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../src/formats/zip';

export const DIR = join(__dirname, '../fixtures/office-corpus');
export const files = (ext: RegExp) => readdirSync(DIR).filter(f => ext.test(f)).sort();
export const same = (a?: Uint8Array, b?: Uint8Array) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

/** Every relationship target inside the package exists, and every part has a content type. */
export function whole(bytes: Uint8Array): string[] {
  const z = safeUnzip(bytes), problems: string[] = [], ct = strFromU8(z['[Content_Types].xml']);
  const defaults = new Set([...ct.matchAll(/<Default\b[^>]*Extension="([^"]+)"/gi)].map(m => m[1].toLowerCase()));
  const overrides = new Set([...ct.matchAll(/PartName="\/([^"]+)"/g)].map(m => m[1]));
  for (const name of Object.keys(z)) {
    if (name.endsWith('/') || name === '[Content_Types].xml') continue;
    if (!overrides.has(name) && !defaults.has(name.split('.').pop()!.toLowerCase())) problems.push(`no content type: ${name}`);
    if (!name.endsWith('.rels')) continue;
    const base = name.slice(0, name.lastIndexOf('_rels/')).split('/').filter(Boolean);
    for (const r of strFromU8(z[name]).matchAll(/<Relationship\b[^>]*\/>/g)) {
      if (/TargetMode="External"/.test(r[0])) continue;
      const target = /Target="([^"]+)"/.exec(r[0])![1], parts = target.startsWith('/') ? target.slice(1).split('/') : [...base, ...target.split('/')], out: string[] = [];
      for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
      if (!z[out.join('/')]) problems.push(`${name} points at missing ${out.join('/')}`);
    }
  }
  return problems;
}
/** Parts of the original that changed or went, of those the round does not edit. */
export const lostParts = (orig: Uint8Array, now: Uint8Array, edited: RegExp) => { const O = safeUnzip(orig), N = safeUnzip(now); return Object.keys(O).filter(n => !n.endsWith('/') && !edited.test(n) && !same(O[n], N[n])); };

