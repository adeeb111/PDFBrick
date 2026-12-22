// A web page from Your files as its preview shows it. The frame it is put in runs nothing and loads nothing from
// outside, but a frame inside the page still made the browser open a connection to its address (which tells that server
// who looked, and when) before the rules stopped it. So whatever names another page is taken out first, found the way a
// browser finds it.
import { attr, elements, spanOf } from '../web/brickweb/page';

const OUT = new Set(['script', 'iframe', 'frame', 'link', 'base']);
export function webPreview(html: string): string {
  const cuts = elements(html).filter(e => OUT.has(e.tagName) || (e.tagName === 'meta' && (attr(e, 'http-equiv') ?? '').trim().toLowerCase() === 'refresh'))
    .flatMap(e => { const at = spanOf(e, html); return at ? [at] : []; }).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = '', at = 0;
  /* (a comment in its place: with nothing there, what stood before and after could join into a tag) */
  for (const [from, to] of cuts) { if (from < at) continue; out += `${html.slice(at, from)}<!---->`; at = to; }
  return out + html.slice(at);
}
