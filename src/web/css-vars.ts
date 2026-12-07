// The page editor reads CSS through the browser, one longhand at a time: a shorthand written with a variable
// (padding: 0 calc(var(--space) * 3), background: var(--accent)) has no longhand values until the page runs, so the
// editor would drop it and show the page without it. This puts such rules back as written: each rule the editor read
// is matched to its rule in the CSS (same media, same longhands) and given the declarations as the CSS has them.

type Out = { style?: Record<string, string>; mediaText?: string }[];
const longhands = (st: CSSStyleDeclaration) => { const o: Record<string, string> = {}; for (let i = 0; i < st.length; i++) { const p = st[i], v = st.getPropertyValue(p), imp = st.getPropertyPriority(p); o[p] = `${v}${imp ? ` !${imp}` : ''}`; } return o; };
/** Declarations as written in a rule's text (shorthands kept), split at semicolons outside brackets and quotes. */
export function declarations(cssText: string): Record<string, string> {
  const body = cssText.slice(cssText.indexOf('{') + 1, cssText.lastIndexOf('}'));
  const out: Record<string, string> = {};
  let depth = 0, q = '', start = 0;
  const take = (s: string) => { const i = s.indexOf(':'); if (i > 0) out[s.slice(0, i).trim()] = s.slice(i + 1).trim(); };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) { if (c === q && body[i - 1] !== '\\') q = ''; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '(') depth++; else if (c === ')') depth--; else if (c === ';' && depth === 0) { take(body.slice(start, i)); start = i + 1; }
  }
  take(body.slice(start));
  return out;
}
/** Puts back the rules whose variable shorthands were lost (the editor's parse:css output, changed in place). */
export function keepVarShorthands(input: string, output: Out) {
  if (!/var\(/.test(input) || typeof CSSStyleSheet === 'undefined') return;
  let sheet: CSSStyleSheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(input.replace(/@import[^;]*;/g, '')); } catch { return; }
  const want = new Map<string, Record<string, string>>();
  const walk = (rules: CSSRuleList, media: string) => {
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule) {
        const lh = longhands(r.style);
        if (!Object.values(lh).some(v => v === '' || v.startsWith(' !'))) continue;
        want.set(`${media}\u0001${JSON.stringify(lh)}`, declarations(r.cssText));
      } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules, (r as CSSMediaRule).conditionText ?? (r as CSSMediaRule).media?.mediaText ?? media);
    }
  };
  walk(sheet.cssRules, '');
  if (!want.size) return;
  for (const n of output) {
    if (!n.style) continue;
    const d = want.get(`${(n.mediaText ?? '').trim()}\u0001${JSON.stringify(n.style)}`);
    if (d) { for (const k of Object.keys(n.style)) delete n.style[k]; Object.assign(n.style, d); }
  }
}
