/* What a search over Your files could see: how many files it searched and why the others were not, so "not found" is
   said with what it rests on ("not in the 1,420 files searched; 80 could not be"). Made from the index's own list. */
import { t, tn } from '../i18n/i18n';
import type { Listed } from './store';
import { byNameOnly, LOCKED, NOCOPY } from './marks';

export interface Coverage {
  /** files in the folders searched */ all: number; searched: number;
  /** locked with a password */ locked: number; /** listed by name, their words not read yet */ notRead: number;
  /** only in the cloud (OneDrive and the like): by name only */ cloud: number; /** too slow to read: by name only */ slow: number;
  /** PDFs whose author does not allow copying: by name only */ noCopy: number;
  /** pictures, books and very large files: by name only */ named: number; /** searched, but only a part of each was read */ partly: number;
  /** PDFs read but without words (scans not read with OCR): not searched */ noText: number;
  /** files in folders left out of this search */ off: number;
}
const marksOf = (e: Listed) => { const m = e.sum?.marks?.x; return typeof m === 'number' ? m : 0; };

/** What a search over `list` covers; files in the folders in `skip` are counted as left out. */
export function coverageOf(list: Listed[], skip: Set<string> = new Set()): Coverage {
  const c: Coverage = { all: 0, searched: 0, locked: 0, notRead: 0, cloud: 0, slow: 0, noCopy: 0, named: 0, partly: 0, noText: 0, off: 0 };
  for (const e of list) {
    if (skip.has(e.folder)) { c.off++; continue; }
    c.all++;
    if (e.cloud) c.cloud++;
    else if (e.slow) c.slow++;
    /* (a locked file whose words could be read anyway, as with a file locked only against changes, was searched) */
    else if (e.unread) { if (marksOf(e) & LOCKED) c.locked++; else c.notRead++; }
    else if (!e.words && marksOf(e) & NOCOPY) c.noCopy++;
    else if (!e.words && byNameOnly(e.path, e.size)) c.named++;
    /* a scan read without words was looked at, not searched: its pages could hold the answer (review PB-10) */
    else if (!e.words && /\.pdf$/i.test(e.name)) c.noText++;
    else { c.searched++; if (e.partly) c.partly++; }
  }
  return c;
}
/** Whether every file in the folders had all its words searched (a scan with no words was not). */
export const complete = (c: Coverage) => c.searched === c.all && !c.partly;

/** The coverage in one line: "Searched 1,420 of 1,500 files. Not searched: 20 locked, 35 not read yet…". `inside`: the
 *  category searched, when it was not every file. */
export function coverageLine(c: Coverage, inside?: string): string {
  if (!c.all) return t('No files in the folders searched.');
  const n = (x: number) => x.toLocaleString();
  const out = [inside ? (complete(c) ? tn(c.all, 'Searched the {n} file in {place}, not your other files.', 'Searched all {n} files in {place}, not your other files.', { n: n(c.all), place: inside }) : t('Searched {n} of {all} files in {place}, not your other files.', { n: n(c.searched), all: n(c.all), place: inside }))
    : complete(c) ? tn(c.all, 'Searched the {n} file in your folders.', 'Searched all {n} files in your folders.', { n: n(c.all) }) : t('Searched {n} of {all} files.', { n: n(c.searched), all: n(c.all) })];
  const why = [
    c.locked && tn(c.locked, '{n} locked with a password', '{n} locked with a password', { n: n(c.locked) }),
    c.notRead && tn(c.notRead, '{n} not read yet', '{n} not read yet', { n: n(c.notRead) }),
    c.cloud && tn(c.cloud, '{n} only in the cloud', '{n} only in the cloud', { n: n(c.cloud) }),
    c.slow && tn(c.slow, '{n} too slow to read', '{n} too slow to read', { n: n(c.slow) }),
    c.noCopy && tn(c.noCopy, '{n} whose author does not allow copying', '{n} whose author does not allow copying', { n: n(c.noCopy) }),
    c.named && tn(c.named, '{n} picture, book or very large file (by name only)', '{n} pictures, books or very large files (by name only)', { n: n(c.named) }),
  ].filter(Boolean) as string[];
  if (why.length) out.push(t('Not searched: {list}.', { list: why.join(', ') }));
  if (c.partly) out.push(tn(c.partly, 'Only a part of {n} long file was read.', 'Only a part of {n} long files was read.', { n: n(c.partly) }));
  if (c.noText) out.push(tn(c.noText, '{n} scan has no words to search (Make searchable (OCR) reads it).', '{n} scans have no words to search (Make searchable (OCR) reads them).', { n: n(c.noText) }));
  if (c.off) out.push(tn(c.off, '{n} file is in folders Ask leaves out.', '{n} files are in folders Ask leaves out.', { n: n(c.off) }));
  return out.join(' ');
}

/** The coverage of Your files now, for a search that leaves out the folders in `skip`. */
export async function coverageNow(skip: Set<string> = new Set()): Promise<Coverage> {
  return coverageOf(await (await import('./folders')).indexed(), skip);
}
