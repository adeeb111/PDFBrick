// A style sheet read as its rules with their places in the source, so one rule can change and the rest stays as written.
export interface Rule { /** the selector, or the @rule's words */ head: string; from: number; to: number; body: [number, number]; /** the @rules around it */ within: string[] }
/** Every rule that holds declarations (@media and the like are walked into; @keyframes is one rule). */
export function rulesOf(css: string): Rule[] {
  const out: Rule[] = [], open: { head: string; from: number; body: number; walk: boolean }[] = [];
  let i = 0, start = 0;
  const skip = () => {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 2; return true; }
    if (c === '"' || c === "'") { i++; while (i < css.length && css[i] !== c) i += css[i] === '\\' ? 2 : 1; i++; return true; }
    if (c === '\\') { i += 2; return true; }
    if (/u/i.test(c) && /^url\(\s*[^"'\s]/i.test(css.slice(i, i + 12))) { const e = css.indexOf(')', i); i = e < 0 ? css.length : e + 1; return true; }
    return false;
  };
  while (i < css.length) {
    const inBody = open.length > 0 && !open[open.length - 1].walk;
    if (skip()) continue;
    const c = css[i];
    if (c === '{') {
      const raw = css.slice(start, i), head = raw.replace(/\/\*[\s\S]*?\*\//g, '').trim(), lead = /^(?:\s|\/\*[\s\S]*?\*\/)*/.exec(raw)![0].length;
      open.push({ head, from: start + lead, body: i + 1, walk: !inBody && /^@(media|supports|layer|container|scope|starting-style|document|-moz-document)\b/i.test(head) }); i++; start = i;
    } else if (c === '}') {
      const o = open.pop(); i++; start = i;
      if (o && !o.walk && !open.some(x => !x.walk)) out.push({ head: o.head, from: o.from, to: i, body: [o.body, i - 1], within: open.map(x => x.head) });
    } else { i++; if (c === ';' && !inBody) start = i; }
  }
  return out;
}
/** A rule's declarations, later ones last. */
export function declared(css: string, r: Rule): [name: string, value: string][] {
  const out: [string, string][] = []; let depth = 0, at = 0; const b = css.slice(...r.body).replace(/\/\*[\s\S]*?\*\//g, '');
  const take = (s: string) => { const k = s.indexOf(':'); if (k > 0) out.push([s.slice(0, k).trim().toLowerCase(), s.slice(k + 1).trim()]); };
  for (let i = 0; i < b.length; i++) { const c = b[i]; if (c === '"' || c === "'") { i++; while (i < b.length && b[i] !== c) i += b[i] === '\\' ? 2 : 1; } else if (c === '(') depth++; else if (c === ')') depth--; else if (c === ';' && depth <= 0) { take(b.slice(at, i)); at = i + 1; } }
  take(b.slice(at)); return out;
}
