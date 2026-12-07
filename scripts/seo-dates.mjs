// Keep a page's significant-content date when only shared release metadata changes.
import { createHash } from 'node:crypto';

export function normalizeContent(text) {
  return text.replace(/\r\n?/g, '\n')
    .replace(/<!-- seo:jsonld:start[\s\S]*?seo:jsonld:end -->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/PDFBrick \d+\.\d+\.\d+/g, 'PDFBrick [release]')
    .replace(/(releases\/(?:download|tag)\/v)\d+\.\d+\.\d+/g, '$1[release]')
    .replace(/(data-ver>)[^<]*/g, '$1[release]')
    .replace(/Reviewed <time datetime="\d{4}-\d{2}-\d{2}">[^<]*<\/time>/g, 'Reviewed [date]');
}

/** A page's date: kept while its content is the same; a new or changed page gets the day it changed (today, when the
 *  pages are written), or the review's when that is later. */
export function contentDate(key, content, reviewed, previous, next, today = new Date().toISOString().slice(0, 10)) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewed) || Number.isNaN(Date.parse(reviewed))) throw new Error(`Invalid reviewed date for ${key}`);
  const hash = createHash('sha256').update(normalizeContent(content)).digest('hex');
  const old = previous[key];
  const lastmod = old?.hash === hash ? old.lastmod : today > reviewed ? today : reviewed;
  next[key] = { hash, lastmod };
  return lastmod;
}
