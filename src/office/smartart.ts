// SmartArt's words: read from a shape of its saved drawing when the diagram's own data says where they come from, and
// written back into both, so PowerPoint shows them at once and keeps them when it draws the diagram again. Its layout
// is PowerPoint's. The parts are changed as text: everything else in them stays as it was, byte for byte.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const un = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (w, h, n) => { const c = parseInt(n, h ? 16 : 10); /* (no character: past U+10FFFF or half a pair, kept as written) */ return c > 0 && c <= 0x10ffff && (c < 0xd800 || c > 0xdfff) ? String.fromCodePoint(c) : w; }).replace(/&amp;/g, '&');
const PARA = /<a:p>[\s\S]*?<\/a:p>|<a:p\/>|<a:p\s[^>]*>[\s\S]*?<\/a:p>/g;
const attr = (tag: string, a: string) => new RegExp(`\\s${a}="([^"]*)"`).exec(tag)?.[1];

/** Where the element (dsp:sp of the drawing, dgm:pt of the data) with this model id is in its part. */
function find(xml: string, tag: 'sp' | 'pt', id: string): [number, number] | null {
  for (const m of xml.matchAll(new RegExp(`<((?:[\\w-]+:)?)${tag}\\s[^>]*>`, 'g'))) {
    if (attr(m[0], 'modelId') !== id || m[0].endsWith('/>')) continue;
    const end = xml.indexOf(`</${m[1]}${tag}>`, m.index); return end < 0 ? null : [m.index, end];
  }
  return null;
}
/** The words of each paragraph; null when one holds something that is not plain words (a line break, a field). */
function paras(xml: string): string[] | null {
  const all = xml.match(PARA) ?? [];
  if (all.some(p => /<a:(br|fld)\b/.test(p))) return null;
  return all.map(p => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => un(m[1])).join(''));
}
/** The points of the data whose words a shape shows, in their order, with how many paragraphs each has. */
function points(data: string, drawing: string, id: string): { id: string; n: number }[] | null {
  const at = find(drawing, 'sp', id); if (!at) return null;
  const shown = paras(drawing.slice(...at)); if (!shown?.some(s => s.trim())) return null;
  const links = [...data.matchAll(/<(?:[\w-]+:)?cxn\s[^>]*>/g)].map(m => m[0]).filter(c => attr(c, 'type') === 'presOf' && attr(c, 'destId') === id);
  const order = (c: string) => Number(attr(c, 'destOrd') ?? 0), ids = links.length ? [...links].sort((a, b) => order(a) - order(b)).map(c => attr(c, 'srcId')!) : [id];
  const pts = ids.map(p => { const a = find(data, 'pt', p), w = a ? paras(data.slice(...a)) : null; return { id: p, words: w }; });
  if (pts.some(p => !p.words)) return null;
  /* (only when the data's words are the ones shown, one for one) */
  const said = pts.flatMap(p => p.words!); if (said.length !== shown.length || said.some((s, i) => s !== shown[i])) return null;
  return pts.map(p => ({ id: p.id, n: p.words!.length }));
}
/** The words of a SmartArt shape, a paragraph each, when they can be changed here; else null. */
export function smartWords(data: string, drawing: string, id: string): string[] | null {
  if (!points(data, drawing, id)) return null;
  return paras(drawing.slice(...find(drawing, 'sp', id)!));
}

/** The paragraphs of an element given new words, each in the look of its first run. */
function put(xml: string, tag: 'sp' | 'pt', id: string, lines: string[]): string {
  const at = find(xml, tag, id); if (!at) return xml;
  let i = 0;
  const body = xml.slice(...at).replace(PARA, p => {
    const s = lines[i++]; if (s === undefined) return p;
    const now = [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => un(m[1])).join(''); if (now === s) return p;
    const open = /^<a:p\b[^>]*?(?=\/?>)/.exec(p)![0], pr = /<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/.exec(p)?.[0] ?? '', last = /<a:endParaRPr\b[^>]*\/>|<a:endParaRPr\b[^>]*>[\s\S]*?<\/a:endParaRPr>/.exec(p)?.[0] ?? '';
    const run = /<a:rPr\b[^>]*\/>|<a:rPr\b[^>]*>[\s\S]*?<\/a:rPr>/.exec(p)?.[0] ?? last.replace(/a:endParaRPr/g, 'a:rPr');
    return `${open}>${pr}${s ? `<a:r>${run}<a:t>${esc(s)}</a:t></a:r>` : ''}${last}</a:p>`;
  });
  let out = `${xml.slice(0, at[0])}${body}${xml.slice(at[1])}`;
  /* (a point still showing PowerPoint's [Text] prompt has words now) */
  if (tag === 'pt' && lines.some(Boolean)) { const b = find(out, 'pt', id)!; out = `${out.slice(0, b[0])}${out.slice(...b).replace(/\sphldr="(1|true)"/, '')}${out.slice(b[1])}`; }
  return out;
}
/** How much smaller these words are drawn to take the room the old ones had. */
const fitBy = (old: string[], now: string[]) => { const a = Math.max(8, old.join(' ').length), b = now.join(' ').length; return b > a * 1.15 ? Math.max(0.4, Math.sqrt(a / b)) : 1; };
/** A shape's words changed in the diagram's data and its drawing; null when they no longer fit each other. */
export function setSmartWords(data: string, drawing: string, id: string, lines: string[]): { data: string; drawing: string } | null {
  const pts = points(data, drawing, id); if (!pts || pts.reduce((a, p) => a + p.n, 0) !== lines.length) return null;
  let at = 0, d = data;
  for (const p of pts) { d = put(d, 'pt', p.id, lines.slice(at, at + p.n)); at += p.n; }
  /* (longer words are drawn smaller, so they stay in the shape until PowerPoint fits them itself) */
  const old = paras(drawing.slice(...find(drawing, 'sp', id)!))!, k = fitBy(old, lines);
  let dr = put(drawing, 'sp', id, lines);
  if (k < 1) { const a = find(dr, 'sp', id)!; dr = `${dr.slice(0, a[0])}${dr.slice(...a).replace(/(<a:(?:rPr|endParaRPr)\b[^>]*\ssz=")(\d+)"/g, (_w, b, n) => `${b}${Math.max(100, Math.round((Number(n) * k) / 100) * 100)}"`)}${dr.slice(a[1])}`; }
  return { data: d, drawing: dr };
}

/** The paragraphs of a text box as shown here, and the same box with other words in them. */
const blocks = (d: Document) => [...d.body.querySelectorAll<HTMLElement>('p, li, h1, h2, h3, h4')].filter(b => !b.querySelector('p, li'));
export const boxWords = (html: string) => blocks(new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')).map(b => (b.textContent ?? '').replace(/ /g, ' '));
export function setBoxWords(html: string, lines: string[]): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), k = fitBy(boxWords(html), lines);
  blocks(d).forEach((b, i) => {
    if (lines[i] === undefined || (b.textContent ?? '').replace(/ /g, ' ') === lines[i]) return;
    let el: Element = b; while (el.firstElementChild && el.firstElementChild.localName !== 'br') el = el.firstElementChild;
    if (el !== b) for (const c of [...b.childNodes]) if (!c.contains(el)) c.remove();
    if (lines[i]) el.textContent = lines[i]; else el.innerHTML = '<br>';
  });
  if (k < 1) for (const e of d.body.querySelectorAll<HTMLElement>('[style*="font-size"]')) { const m = /^([\d.]+)([a-z%]+)$/.exec(e.style.fontSize); if (m && Number(m[1]) > 0 && /^p[xt]$/.test(m[2])) e.style.fontSize = `${Math.max(1, Math.round(Number(m[1]) * k))}${m[2]}`; }
  return d.body.innerHTML;
}
