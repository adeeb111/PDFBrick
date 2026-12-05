// A Word file saved back keeps its own paragraphs and tables, exactly as Word wrote them, wherever they were not
// changed here: their styles, borders, spacing, floating text boxes, bookmarks and links stay Word's own, and only
// what was edited is written new. When read, each such block is marked with its place in the original body and a
// fingerprint of how it looked (data-ox="index:fingerprint"); when saved, a block whose fingerprint still matches is
// put back from the original.

/** A fingerprint of blocks as they look: tags, attributes (styles in a set order) and text, so the same content read
 *  again, or put through the editor, gives the same fingerprint. */
export function fingerprint(els: Element[]): string {
  let h = 0x811c9dc5;
  const add = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  const walk = (n: Node) => {
    if (n.nodeType === 3) { add((n as Text).data.replace(/ /g, ' ')); return; }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    add(`<${e.tagName.toLowerCase()}`);
    for (const a of [...e.attributes].filter(a => a.name !== 'data-ox').sort((p, q) => p.name.localeCompare(q.name))) {
      const v = a.name === 'style' ? a.value.split(';').map(d => d.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';') : a.value;
      add(` ${a.name}=${v}`);
    }
    add('>');
    for (const c of e.childNodes) walk(c);
    add(`</${e.tagName.toLowerCase()}>`);
  };
  for (const e of els) walk(e);
  return h.toString(36);
}

/** The body's HTML with each block made from a body part of the original (between <!--ox:i--> and <!--/ox-->) marked
 *  data-ox="i" (a section start between them is the editor's own and is not marked). */
export function markOriginal(html: string): string {
  if (!html.includes('<!--ox:')) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let at: string | null = null;
  const groups = new Map<string, Element[]>();
  for (const n of [...d.body.childNodes]) {
    if (n.nodeType === 8) { const m = /^ox:(\d+(?:-\d+)?)$/.exec((n as Comment).data); at = m ? m[1] : null; n.remove(); continue; }
    if (n.nodeType !== 1 || at === null) continue;
    const e = n as HTMLElement;
    if (e.dataset.sect) continue;
    (groups.get(at) ?? groups.set(at, []).get(at)!).push(e);
  }
  for (const [i, els] of groups) for (const e of els) e.setAttribute('data-ox', i);
  return d.body.innerHTML;
}

/** The marked blocks given their fingerprints (after the HTML is cleaned, so the fingerprint is of what is kept). */
export function fingerprintMarked(html: string): string {
  if (!html.includes('data-ox=')) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const groups = new Map<string, Element[]>();
  for (const e of [...d.body.children]) { const i = /^(\d+(?:-\d+)?)/.exec(e.getAttribute('data-ox') ?? '')?.[1]; if (i !== undefined) (groups.get(i) ?? groups.set(i, []).get(i)!).push(e); }
  for (const [i, els] of groups) { const f = `${i}:${fingerprint(els)}`; for (const e of els) e.setAttribute('data-ox', f); }
  return d.body.innerHTML;
}

/** The original blocks a marker names: one ("4") or a run of them ("4-7", a list). */
export function blocksOf(blocks: string[], at: string): string | undefined {
  const [a, b = a] = at.split('-').map(Number);
  if (!(a >= 0 && b >= a && b < blocks.length)) return undefined;
  return blocks.slice(a, b + 1).join('');
}

/** The blocks of a body (top-level elements, each whole) in order, as Word wrote them: the original's parts by the index
 *  the reader marked them with. */
export function bodyBlocks(documentXml: string): string[] {
  const b = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(documentXml); if (!b) return [];
  const inner = b[1], kids: string[] = [];
  for (let k = 0; k < inner.length;) {
    /* (comments and processing instructions between blocks are not blocks: the reader does not count them) */
    const m = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<([\w-]+:)?([\w-]+)\b[^>]*?(\/?)>/g; m.lastIndex = k; const s0 = m.exec(inner); if (!s0) break;
    if (!s0[2]) { k = m.lastIndex; continue; }
    const name = `${s0[1] ?? ''}${s0[2]}`;
    if (s0[3]) { kids.push(inner.slice(s0.index, m.lastIndex)); k = m.lastIndex; continue; }
    let depth = 1; const re = new RegExp(`<(/?)${name.replace(/[-:]/g, c => `\\${c}`)}\\b[^>]*?(/?)>`, 'g'); re.lastIndex = m.lastIndex;
    let end = inner.length;
    for (let t = re.exec(inner); t; t = re.exec(inner)) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) { end = re.lastIndex; break; } }
    kids.push(inner.slice(s0.index, end)); k = end;
  }
  return kids;
}
