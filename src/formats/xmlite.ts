// A small XML reader that needs no page (so it runs in the reader worker) and cannot be talked into anything: no
// DOCTYPE, no entity expansion beyond the five XML ones and character numbers, a depth and size limit. Names are kept
// without their prefix ("camt:Ntry" is "Ntry"), which is what readers of these formats want.

export interface El { name: string; attrs: Record<string, string>; kids: El[]; text: string; /** on the root: elements the file never closed (it was cut short) */ unclosed?: string[];
  /** on the root: reading stopped at the element limit asked for (parseXml's stopAt) */ stopped?: boolean }

/* an attribute (name="value" or name='value'): one expression for every tag, read on from where the tag's name ends
   (a fresh one per tag and a copy of the tag's text cost more than reading the tag). A name is tried from its first
   letter only: from each of them, one long word without a value took minutes */
const ATTR = /(?<![^\s="'])([^\s="']+)\s*=\s*("([^"]*)"|'([^']*)')/g;
const MAX_NODES = 2_000_000, MAX_DEPTH = 200;
const unent = (s: string) => !s.includes('&') ? s : s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) => {
  const l = e.toLowerCase();
  if (l === 'amp') return '&'; if (l === 'lt') return '<'; if (l === 'gt') return '>'; if (l === 'quot') return '"'; if (l === 'apos') return "'";
  const n = l.startsWith('#x') ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
  return n > 0 && n < 0x110000 && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '';
});
const local = (n: string) => n.slice(n.indexOf(':') + 1);
/** The > that closes a tag, skipping any inside quoted attribute values (text="a > b" is valid XML). */
function tagEnd(src: string, from: number): number {
  let q = '';
  for (let k = from; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') return k;
  }
  return -1;
}

/** `stopAt`: read up to this many elements and stop there (root.stopped), rather than refuse the whole file at two
 *  million (a big sheet opens its first rows). */
export function parseXml(src: string, stopAt?: number): El {
  const root: El = { name: '#root', attrs: {}, kids: [], text: '' };
  const stack: El[] = [root];
  let i = 0, nodes = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    const textEnd = lt < 0 ? n : lt;
    // blank text between tags is layout, except where the element asks to keep it (a cell holding one space)
    if (textEnd > i) { const t = src.slice(i, textEnd), top = stack[stack.length - 1]; if (t.trim() || top.attrs.space === 'preserve') top.text += unent(t); }
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) throw new Error('the file is cut short inside a comment'); i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); if (e < 0) throw new Error('the file is cut short'); stack[stack.length - 1].text += src.slice(lt + 9, e); i = e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt + 2); if (e < 0) throw new Error('the file is cut short'); i = e + 2; continue; }
    if (src.startsWith('<!', lt)) {
      // a plain <!DOCTYPE x> is skipped; one that declares its own entities ([...]) is refused, never expanded
      const e = src.indexOf('>', lt + 2), decl = e < 0 ? '' : src.slice(lt, e);
      if (e < 0 || decl.includes('[')) throw new Error('it declares its own entities (a DOCTYPE), which is not read for safety');
      i = e + 1; continue;
    }
    const gt = tagEnd(src, lt + 1);
    if (gt < 0) throw new Error('the file is cut short inside a tag');
    const raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.startsWith('/')) {
      const name = local(raw.slice(1).trim());
      // tolerate a stray close; pop to the matching element when it is open
      let at = stack.length - 1; while (at >= 0 && stack[at].name !== name) at--;
      if (at > 0) stack.length = at;
      continue;
    }
    const self = raw.endsWith('/');
    const body = self ? raw.slice(0, -1) : raw;
    const m = /^\s*([^\s/>]+)/.exec(body);
    if (!m) continue;
    const el: El = { name: local(m[1]), attrs: {}, kids: [], text: '' };
    ATTR.lastIndex = m[0].length; for (let a; (a = ATTR.exec(body));) el.attrs[local(a[1])] = unent(a[3] ?? a[4] ?? '');
    if (stopAt && nodes >= stopAt) { root.stopped = true; return root; }
    if (++nodes > MAX_NODES && !stopAt) throw new Error('it has more than two million elements, too many to read here');
    stack[stack.length - 1].kids.push(el);
    if (!self) { if (stack.length > MAX_DEPTH) throw new Error('it is nested too deeply'); stack.push(el); }
  }
  if (stack.length > 1) root.unclosed = stack.slice(1).map(e => e.name);
  return root;
}

/** The first descendant by a path of names ("Bal/Amt"), or every match with all(). */
export function find(e: El | undefined, path: string): El | undefined {
  let cur: El | undefined = e;
  for (const p of path.split('/')) { if (!cur) return; cur = cur.kids.find(k => k.name === p); }
  return cur;
}
export const kids = (e: El | undefined, name: string) => (e ? e.kids.filter(k => k.name === name) : []);
export function all(e: El, name: string, out: El[] = [], limit = 500_000): El[] {
  for (const k of e.kids) { if (out.length >= limit) break; if (k.name === name) out.push(k); all(k, name, out, limit); }
  return out;
}
export const text = (e: El | undefined, path?: string) => ((path ? find(e, path) : e)?.text ?? '').trim();
