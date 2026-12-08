/* Citations checked before a document goes out (Inspect ▸ Check, and the Suggestions button): a citation naming a work
   the document does not have, a sentence still marked as needing a source, cited works missing from the reference
   list (or no list at all), works listed but never cited, works with no year, and a list written in another style or
   order than the citations now need. Read from the document's own HTML and sources; nothing is changed here. */
import type { DSource } from '../draw/model';
import { readCiteField } from './cite-field';
import { cleanRef, type Ref } from './ref';
import { styleCtx, bibliography, type StyleId } from './styles';

export type CiteIssueId = 'broken' | 'needs' | 'nolist' | 'unlisted' | 'uncited' | 'noyear' | 'stale';
export interface CiteIssue { id: CiteIssueId; level: 'bad' | 'look'; n: number; tags?: string[] }
export interface CiteReport { issues: CiteIssue[]; cited: number; works: number }

const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;| /g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** The document's citations checked against its sources. `needMark` is the "[needs a source]" mark in the document's
 *  language. */
export function checkCitations(html: string, sources: DSource[], style: StyleId, needMark: string): CiteReport {
  const refs = sources.map(s => cleanRef(s)).filter((r): r is Ref => !!r), have = new Set(refs.map(r => r.tag));
  const order: string[] = [], broken = new Set<string>();
  let cited = 0;
  for (const m of html.matchAll(/data-cite="([^"]*)"/g)) {
    cited++;
    for (const it of readCiteField(m[1])) { if (!order.includes(it.tag)) order.push(it.tag); if (!have.has(it.tag)) broken.add(it.tag); }
  }
  const issues: CiteIssue[] = [];
  if (broken.size) issues.push({ id: 'broken', level: 'bad', n: broken.size, tags: [...broken] });
  const needs = html.split(needMark).length - 1;
  if (needs) issues.push({ id: 'needs', level: 'bad', n: needs });
  /* the reference list: the paragraphs after the heading marked data-bib="h" */
  const listHtml = [...html.matchAll(/<p[^>]*data-bib="1"[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1]);
  const hasList = /data-bib="h"/.test(html);
  if (cited && !hasList) issues.push({ id: 'nolist', level: 'look', n: 1 });
  if (hasList) {
    const ctx = styleCtx(style, refs, order);
    const want = bibliography(ctx, order.length ? order.filter(t => have.has(t)) : undefined);
    const listed = listHtml.map(text);
    /* each cited work's entry, as the style writes it, is in the list (by its first 40 letters, so a hand fix of a
       comma further on is not called missing) */
    const bare = (x: string) => x.replace(/^\[\d+\]\s*/, '');
    /* (an entry stands for one work: two that begin alike each need their own) */
    const left = listed.map(bare), take = (i: number) => { if (i >= 0) left.splice(i, 1); return i >= 0; };
    const inexact = want.filter(w => !take(left.indexOf(bare(text(w.html)))));
    const missing = inexact.filter(w => !take(left.findIndex(l => l.startsWith(bare(text(w.html)).slice(0, 40)))));
    if (missing.length) issues.push({ id: 'unlisted', level: 'bad', n: missing.length, tags: missing.map(m => m.tag) });
    const extra = listed.length - (want.length - missing.length);
    if (order.length && extra > 0) issues.push({ id: 'uncited', level: 'look', n: extra });
    if (!missing.length && (listed.length !== want.length || listed.some((l, i) => l !== text(want[i]?.html ?? '')))) issues.push({ id: 'stale', level: 'look', n: 1 });
  }
  const noYear = refs.filter(r => order.includes(r.tag) && !r.year && r.kind !== 'web');
  if (noYear.length) issues.push({ id: 'noyear', level: 'look', n: noYear.length, tags: noYear.map(r => r.tag) });
  return { issues, cited, works: order.length };
}
