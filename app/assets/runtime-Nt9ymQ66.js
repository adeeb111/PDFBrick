var e=`// A web app made in PDFBrick's App Builder, running: the same code shows the app in the builder and inside the HTML file
// it is exported as (types in runtime.d.ts). Formulas are read by a small calculator of its own (never eval), so an app
// passed around cannot run hidden code. No connection, no storage: everything happens in the page.

/* ---------------------------------------------------------------- formulas */
const FN = {
  SUM: a => flat(a).reduce((s, v) => s + num(v), 0),
  AVERAGE: a => { const x = flat(a).filter(v => v !== '' && v != null); return x.length ? x.reduce((s, v) => s + num(v), 0) / x.length : 0; },
  MIN: a => { const x = flat(a).filter(v => v !== '' && v != null).map(num); return x.length ? Math.min(...x) : 0; },
  MAX: a => { const x = flat(a).filter(v => v !== '' && v != null).map(num); return x.length ? Math.max(...x) : 0; },
  COUNT: a => flat(a).filter(v => v !== '' && v != null && !isNaN(Number(v))).length,
  COUNTA: a => flat(a).filter(v => v !== '' && v != null).length,
  SUMPRODUCT: a => { const l = a.map(x => flat([x])); return l.some(x => x.length !== l[0].length) ? ERR : (l[0] || []).reduce((s, _, i) => s + l.reduce((p, x) => p * num(x[i]), 1), 0); },
  ROUND: ([x, d]) => round(num(x), num(d ?? 0), v => Math.sign(v) * Math.round(Math.abs(v))),
  ROUNDUP: ([x, d]) => round(num(x), num(d ?? 0), v => (v < 0 ? Math.floor(v) : Math.ceil(v))),
  ROUNDDOWN: ([x, d]) => round(num(x), num(d ?? 0), Math.trunc),
  CEILING: ([x, s]) => { const k = num(s ?? 1) || 1; return tidy(Math.ceil(tidy(num(x) / k)) * k); },
  FLOOR: ([x, s]) => { const k = num(s ?? 1) || 1; return tidy(Math.floor(tidy(num(x) / k)) * k); },
  INT: ([x]) => Math.floor(num(x)),
  ABS: ([x]) => Math.abs(num(x)),
  SQRT: ([x]) => Math.sqrt(num(x)),
  POWER: ([x, y]) => num(x) ** num(y),
  MOD: ([x, y]) => { const b = num(y); return b ? num(x) - b * Math.floor(num(x) / b) : NaN; },
  IF: ([c, a, b]) => (bad(c) ? ERR : truth(c) ? a : b ?? false),
  IFERROR: ([a, b]) => (bad(a) ? b : a),
  AND: a => flat(a).every(truth), OR: a => flat(a).some(truth), NOT: ([x]) => !truth(x),
  PMT: ([r, n, pv, fv, type]) => { r = num(r); n = num(n); pv = num(pv); fv = num(fv ?? 0); const t = num(type ?? 0); if (!r) return -(pv + fv) / n; const q = (1 + r) ** n; return -(r * (pv * q + fv)) / ((1 + r * t) * (q - 1)); },
  FV: ([r, n, pmt, pv, type]) => { r = num(r); n = num(n); pmt = num(pmt); pv = num(pv ?? 0); const t = num(type ?? 0); if (!r) return -(pv + pmt * n); const q = (1 + r) ** n; return -(pv * q + (pmt * (1 + r * t) * (q - 1)) / r); },
  PV: ([r, n, pmt, fv, type]) => { r = num(r); n = num(n); pmt = num(pmt); fv = num(fv ?? 0); const t = num(type ?? 0); if (!r) return -(fv + pmt * n); const q = (1 + r) ** n; return -(fv + (pmt * (1 + r * t) * (q - 1)) / r) / q; },
  CONCAT: a => flat(a).map(text).join(''),
  LEN: ([x]) => text(x).length, UPPER: ([x]) => text(x).toUpperCase(), LOWER: ([x]) => text(x).toLowerCase(),
  TODAY: () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return \`\${d.getFullYear()}-\${p(d.getMonth() + 1)}-\${p(d.getDate())}\`; },
  DAYS: ([a, b]) => Math.round((Date.parse(text(a)) - Date.parse(text(b))) / 86400000),
  PI: () => Math.PI,
};
const ERR = '#ERR';
function flat(a) { return a.flatMap(v => (Array.isArray(v) ? v : [v])); }
/* a mistake, carried through: a formula that uses one shows it too, rather than a number that looks right */
function bad(v) { return v === ERR || (typeof v === 'number' && !isFinite(v)); }
const OVER_WORDS = ['SUM', 'AVERAGE', 'MIN', 'MAX'];
const SEES_MISTAKES = ['IF', 'IFERROR', 'COUNT', 'COUNTA'];
function num(v) { return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : readNumber(v, false); }
/** Whether a language writes 12,5 for twelve and a half. */
function commaLang(lang) { try { return new Intl.NumberFormat(lang || undefined).formatToParts(1.5).some(p => p.type === 'decimal' && p.value === ','); } catch { return false; } }
/** A number as people write it: 1,234.50 or 1.234,50, $ 5, 13% (0.13), (5) for minus five, Arabic and Bengali digits. Where a
 *  lone comma could be either (1,234), \`comma\` (the app's language writes 12,5) decides. Empty is 0, words are NaN. */
export function readNumber(v, comma) {
  if (v === '' || v == null) return 0;
  let s = String(v).replace(/[\\u0660-\\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\\u06f0-\\u06f9]/g, c => String(c.charCodeAt(0) - 0x6f0)).replace(/[\\u09e6-\\u09ef]/g, c => String(c.charCodeAt(0) - 0x9e6))
    .replace(/\\u066b/g, '.').replace(/[\\u066c'’]/g, '').replace(/\\u066a/g, '%').replace(/\\u2212/g, '-').replace(/[\\s\\u200e\\u200f\\p{Sc}]/gu, '');
  if (!s) return 0;
  let k = 1;
  if (/^\\(.*\\)$/.test(s)) { k = -1; s = s.slice(1, -1); }
  /* an accounting negative with its minus after it (1,234.56-) */
  else if (/^[^-+].*-$/.test(s)) { k = -1; s = s.slice(0, -1); }
  if (s.endsWith('%')) { k /= 100; s = s.slice(0, -1); }
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = /^[-+]?(?!0+,)\\d{1,3}(,\\d{2,3})*,\\d{3}$/.test(s) && !(comma && s.indexOf(',') === c) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (d >= 0 && comma && /^[-+]?[1-9]\\d{0,2}(\\.\\d{3})+$/.test(s)) s = s.replace(/\\./g, '');
  if (!/^[-+]?(\\d+\\.?\\d*|\\.\\d+)(e[-+]?\\d+)?$/i.test(s)) return NaN;
  const n = Number(s) * k; return k === 1 ? n : tidy(n);
}
/** A number without the dust of binary arithmetic (15 digits, as Excel keeps): 1.005 * 100 is 100.5. */
function tidy(x) { return isFinite(x) ? Number(x.toPrecision(15)) : x; }
function text(v) { return v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v); }
function truth(v) { if (typeof v !== 'string') return !!num(v); if (v === '' || v.toUpperCase() === 'FALSE') return false; const n = num(v); return isNaN(n) || n !== 0; }
function same(a, b) { if (typeof a !== 'string' && typeof b !== 'string') return tidy(num(a)) === tidy(num(b)); if (a === '' || b === '') return text(a) === text(b); const x = num(a), y = num(b); return isNaN(x) || isNaN(y) ? text(a).toLowerCase() === text(b).toLowerCase() : tidy(x) === tidy(y); }
function round(x, d, f) { d = Math.trunc(d); const k = 10 ** Math.abs(d); return tidy(d < 0 ? f(tidy(x / k)) * k : f(tidy(x * k)) / k); }
/** The functions a formula can use, for the builder's help. */
export const FUNCTIONS = Object.keys(FN);

/** Reads a formula ("=qty * price", with or without the =) into a tree; throws on a mistake, saying where. */
export function parse(src) {
  const s = String(src).replace(/^\\s*=/, ''); let i = 0;
  const toks = [];
  while (i < s.length) {
    const c = s[i];
    if (/\\s/.test(c)) { i++; continue; }
    const m = /^(\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?|\\.\\d+)/.exec(s.slice(i));
    if (m) { toks.push({ t: 'n', v: Number(m[1]) }); i += m[1].length; continue; }
    if (c === '"') { let j = i + 1, v = ''; while (j < s.length && (s[j] !== '"' || s[j + 1] === '"')) { if (s[j] === '"') j++; v += s[j++]; } if (j >= s.length) throw new Error('"'); toks.push({ t: 's', v }); i = j + 1; continue; }
    const w = /^[A-Za-z_À-￿][\\wÀ-￿]*(?:\\.[A-Za-z_À-￿][\\wÀ-￿]*)?/.exec(s.slice(i));
    if (w) { toks.push({ t: 'w', v: w[0] }); i += w[0].length; continue; }
    const op = /^(<=|>=|<>|!=|==|[-+*/^%&(),<>=;])/.exec(s.slice(i));
    if (op) { toks.push({ t: 'o', v: op[1] === ';' ? ',' : op[1] }); i += op[1].length; continue; }
    throw new Error(c);
  }
  let p = 0;
  const peek = v => toks[p] && toks[p].t === 'o' && toks[p].v === v;
  const take = v => { if (!peek(v)) throw new Error(v); p++; };
  const bin = (next, ops) => () => { let a = next(); while (toks[p] && toks[p].t === 'o' && ops.includes(toks[p].v)) { const o = toks[p++].v; a = { k: 'b', o, a, b: next() }; } return a; };
  /* as Excel: a minus sign binds before ^ (-2^2 is 4) and ^ goes left to right (2^3^2 is 64) */
  const unary = () => { if (peek('-')) { p++; return { k: 'u', a: unary() }; } if (peek('+')) { p++; return unary(); } return post(); };
  const post = () => { let a = atom(); while (peek('%')) { p++; a = { k: 'b', o: '/', a, b: { k: 'n', v: 100 } }; } return a; };
  const atom = () => {
    const x = toks[p++]; if (!x) throw new Error('end');
    if (x.t === 'n' || x.t === 's') return { k: x.t, v: x.v };
    if (x.t === 'o' && x.v === '(') { const e = cmp(); take(')'); return e; }
    if (x.t === 'w') {
      const up = x.v.toUpperCase();
      if (peek('(')) { p++; const args = []; if (!peek(')')) { args.push(cmp()); while (peek(',')) { p++; args.push(cmp()); } } take(')'); if (!FN[up]) throw new Error(x.v); return { k: 'f', f: up, args }; }
      if (up === 'TRUE' || up === 'FALSE') return { k: 'n', v: up === 'TRUE' ? 1 : 0 };
      return { k: 'v', v: x.v.toLowerCase() };
    }
    throw new Error(x.v);
  };
  const add = bin(bin(bin(unary, ['^']), ['*', '/']), ['+', '-']), cat = bin(add, ['&']), cmp = bin(cat, ['=', '==', '<>', '!=', '<', '>', '<=', '>=']);
  const tree = cmp();
  if (p < toks.length) throw new Error(toks[p].v);
  return tree;
}
/** The names a formula reads. */
export function namesIn(tree, out = new Set()) {
  if (!tree) return out;
  if (tree.k === 'v') out.add(tree.v);
  if (tree.k === 'b') { namesIn(tree.a, out); namesIn(tree.b, out); }
  if (tree.k === 'u') namesIn(tree.a, out);
  if (tree.k === 'f') tree.args.forEach(a => namesIn(a, out));
  return out;
}
/** Works a formula out with the values in scope (names in lower case); a name not there, or a mistake, gives #ERR. */
export function evaluate(tree, scope) {
  const ev = e => {
    switch (e.k) {
      case 'n': case 's': return e.v;
      case 'v': { if (!(e.v in scope)) throw new Error(e.v); return scope[e.v]; }
      case 'u': return -num(ev(e.a));
      /* (words among the cells added up, a heading or a note, are passed over, as in a sheet) */
      case 'f': { const a = (OVER_WORDS.includes(e.f) ? e.args.filter(x => x.k !== 's' || !isNaN(num(x.v))) : e.args).map(ev); return !SEES_MISTAKES.includes(e.f) && flat(a).some(bad) ? ERR : FN[e.f](a); }
      case 'b': {
        const a = ev(e.a), b = ev(e.b);
        if (bad(a) || bad(b)) return ERR;
        if (['<', '>', '<=', '>='].includes(e.o) && typeof a === 'string' && typeof b === 'string' && (isNaN(num(a)) || isNaN(num(b)))) { const x = text(a).toLowerCase(), y = text(b).toLowerCase(); return e.o === '<' ? x < y : e.o === '>' ? x > y : e.o === '<=' ? x <= y : x >= y; }
        if (!['&', '=', '==', '<>', '!='].includes(e.o) && (isNaN(num(a)) || isNaN(num(b)))) return ERR;
        switch (e.o) {
          case '+': return num(a) + num(b); case '-': return num(a) - num(b); case '*': return num(a) * num(b);
          case '/': return num(b) === 0 ? ERR : num(a) / num(b); case '^': return num(a) ** num(b); case '&': return text(a) + text(b);
          case '=': case '==': return same(a, b);
          case '<>': case '!=': return !same(a, b);
          /* (to 15 digits, as Excel: 0.1 + 0.2 is not more than 0.3) */
          case '<': return tidy(num(a)) < tidy(num(b)); case '>': return tidy(num(a)) > tidy(num(b)); case '<=': return tidy(num(a)) <= tidy(num(b)); case '>=': return tidy(num(a)) >= tidy(num(b));
        }
      }
    }
    return ERR;
  };
  try { const v = ev(tree); return typeof v === 'number' && !isFinite(v) ? ERR : v; } catch { return ERR; }
}
const cache = new Map();
function tree(src) { if (!cache.has(src)) { let t = null; try { t = parse(src); } catch { t = null; } cache.set(src, t); if (cache.size > 500) cache.delete(cache.keys().next().value); } return cache.get(src); }

/* ---------------------------------------------------------------- working the app out */
/** Every value in the app, from what is typed in (vals: name -> value; rows: items name -> rows) and its formulas. */
export function compute(app, vals, rows) {
  const scope = {}, comma = commaLang(app.lang);
  for (const b of app.blocks) {
    if (INPUTS.includes(b.kind)) scope[b.name] = vals[b.name] === undefined ? def(b) : b.kind === 'number' ? readNumber(vals[b.name], comma) : b.kind === 'slider' ? num(vals[b.name]) : vals[b.name];
    if (b.kind === 'items') { scope[b.name] = { rows: rows[b.name] ?? b.rows ?? [] }; }
  }
  /* each row's formula columns, then each column as a list (items.total) */
  const itemCols = b => {
    const out = (rows[b.name] ?? b.rows ?? []).map(r => {
      const rs = { ...flatScope(scope) };
      for (const c of b.cols) if (c.kind !== 'formula') rs[c.name] = c.kind === 'number' ? readNumber(r[c.name] ?? '', comma) : r[c.name] ?? '';
      for (let pass = 0; pass < Math.max(3, b.cols.length); pass++) for (const c of b.cols) if (c.kind === 'formula') { const t = tree(c.formula); rs[c.name] = t ? evaluate(t, rs) : ERR; }
      return Object.fromEntries(b.cols.map(c => [c.name, rs[c.name]]));
    });
    return out;
  };
  const calcs = app.blocks.filter(b => b.kind === 'formula' || b.kind === 'result');
  const flatScope = sc => { const o = {}; for (const [k, v] of Object.entries(sc)) { if (v && typeof v === 'object' && 'rows' in v) { const it = app.blocks.find(b => b.name === k); if (it && v.done) for (const c of it.cols) o[\`\${k}.\${c.name}\`] = v.done.map(r => r[c.name]); o[\`\${k}.count\`] = (v.done || v.rows).length; } else o[k] = v; } return o; };
  /* passes until nothing changes: formulas may be in any order */
  let last = '';
  for (let pass = 0; pass < 8 + calcs.length; pass++) {
    for (const b of app.blocks) if (b.kind === 'items') scope[b.name].done = itemCols(b);
    const fs = flatScope(scope);
    for (const b of calcs) { const t = tree(b.formula ?? ''); const v = t ? evaluate(t, fs) : ERR; if (b.name) { scope[b.name] = v; fs[b.name] = v; } }
    const now = JSON.stringify(fs);
    if (now === last) break; last = now;
  }
  const fs = flatScope(scope), shown = {};
  for (const b of calcs) { const t = tree(b.formula ?? ''); shown[b.id] = t ? evaluate(t, fs) : ERR; }
  const items = {}; for (const b of app.blocks) if (b.kind === 'items') items[b.name] = scope[b.name].done;
  return { values: fs, shown, items };
}
const INPUTS = ['number', 'slider', 'choice', 'textin', 'date', 'tick'];
function def(b) { if (b.kind === 'tick') return b.value ? 1 : 0; if (b.kind === 'number' || b.kind === 'slider') return num(b.value ?? 0); if (b.kind === 'choice') return b.value ?? (b.options && b.options[0] ? b.options[0].value : ''); return b.value ?? ''; }

function langOf(lang) { if (!lang) return undefined; try { new Intl.NumberFormat(lang); return lang; } catch { return undefined; } }
/** A value as the block's format shows it. */
export function show(v, fmt, app) {
  if (v === ERR || (typeof v === 'number' && !isFinite(v))) return ERR;
  if (typeof v === 'boolean') return v ? '✓' : '—';
  if (typeof v !== 'number') { const n = Number(v); if (v === '' || isNaN(n) || fmt === 'text' || !fmt) return text(v); v = n; }
  /* a language tag that is not one (from a hand-made app file) shows numbers as this PC writes them, never a crash */
  const L = langOf(app.lang);
  if (fmt === 'money') { const r = round(Math.abs(v), 2, Math.round); return \`\${v < 0 && r ? '-' : ''}\${app.currency ?? '$'}\${r.toLocaleString(L, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\`; }
  if (fmt === 'percent') return \`\${tidy(v * 100).toLocaleString(L, { maximumFractionDigits: 2 })}%\`;
  if (fmt === 'int') return Math.round(v).toLocaleString(L);
  return v.toLocaleString(L, { maximumFractionDigits: 4 });
}

/* ---------------------------------------------------------------- the page */
const H = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** The app's look: one accent colour, quiet greys, large touch targets; in its own namespace (.pbapp). */
export const CSS = \`.pbapp{--acc:#A6321F;font:15px/1.45 Inter,"Segoe UI","Noto Sans",system-ui,sans-serif;color:#16181D;max-width:720px;margin:0 auto;padding:24px 18px}
.pbapp *{box-sizing:border-box}.pbapp header{display:flex;align-items:center;gap:12px;margin-bottom:18px}.pbapp header img{max-height:44px;max-width:140px}.pbapp h1{font-size:22px;margin:0}.pbapp h2{font-size:17px;margin:18px 0 6px}.pbapp p{margin:0 0 12px;color:#5B6270}
.pbapp .blk{margin:0 0 14px}.pbapp label.f{display:flex;flex-direction:column;gap:5px;font-size:13px;color:#3D434D}.pbapp input,.pbapp select{font:inherit;color:inherit;height:40px;padding:0 12px;border:1px solid #CFD3DA;border-radius:9px;background:#fff;width:100%}
.pbapp input[type=range]{padding:0;border:0;height:28px;accent-color:var(--acc)}.pbapp .rng{display:flex;align-items:center;gap:12px}.pbapp .rng output{min-width:72px;text-align:end;font-variant-numeric:tabular-nums;font-weight:600}
.pbapp label.tk{display:flex;align-items:center;gap:10px}.pbapp label.tk input{width:20px;height:20px;accent-color:var(--acc)}
.pbapp input:focus,.pbapp select:focus,.pbapp button:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.pbapp table{width:100%;border-collapse:collapse;font-size:14px}.pbapp th{text-align:start;font-weight:500;color:#5B6270;font-size:12px;padding:4px 6px}.pbapp td{padding:3px 4px;border-top:1px solid #ECEEF1}.pbapp td input{height:36px}.pbapp td.n,.pbapp th.n{text-align:end;font-variant-numeric:tabular-nums}
.pbapp .res{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #ECEEF1}.pbapp .res b{font-variant-numeric:tabular-nums;font-weight:600}.pbapp .res.big{border:0;padding:14px 16px;background:#F4F5F7;border-radius:12px}.pbapp .res.big b{font-size:26px;color:var(--acc)}
.pbapp .bar{height:6px;border-radius:3px;background:#ECEEF1;overflow:hidden;margin-top:6px}.pbapp .bar i{display:block;height:100%;background:var(--acc)}
.pbapp button{font:inherit;height:40px;padding:0 16px;border-radius:9px;border:1px solid #CFD3DA;background:#fff;color:inherit;cursor:pointer}.pbapp button.pri{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:600}.pbapp .btns{display:flex;gap:8px;flex-wrap:wrap}
.pbapp button.x{height:32px;width:32px;padding:0;border:0;color:#8A909A;background:none}.pbapp button.add{height:34px;margin-top:6px}.pbapp .pbchart svg{display:block;width:100%;height:auto}
.pbapp .err{color:#B42318}.pbapp .toast{position:fixed;inset-inline:0;bottom:20px;margin:auto;width:max-content;max-width:90vw;background:#16181D;color:#fff;padding:10px 16px;border-radius:10px;font-size:14px}
@media print{.pbapp .btns,.pbapp button.x,.pbapp button.add{display:none}.pbapp input,.pbapp select{border:0;padding:0;height:auto}}\`;

/** Shows an app in an element and keeps it worked out as values are typed. opts.edit: blocks can be picked (the
 *  builder), opts.onPick(id) is told which. Returns a function that works it out again (after the app is changed). */
export function mount(el, app, opts = {}) {
  const vals = {}, rows = {};
  for (const b of app.blocks) if (b.kind === 'items') rows[b.name] = (b.rows ?? []).map(r => ({ ...r }));
  const W = Object.assign({ add: 'Add a row', remove: 'Remove', copy: 'Copy summary', print: 'Print or save as PDF', reset: 'Start again', copied: 'Copied.', error: 'Check this formula' }, app.words || {});
  const draw = () => {
    const r = compute(app, vals, rows), acc = /^#[0-9a-f]{6}$/i.test(app.accent || '') ? app.accent : '#A6321F';
    el.innerHTML = \`<div class="pbapp" style="--acc:\${acc}">\${app.title || app.logo ? \`<header>\${app.logo && /^data:image\\/(png|jpeg|webp|svg\\+xml);base64,/.test(app.logo) ? \`<img src="\${app.logo}" alt="">\` : ''}<h1>\${H(app.title)}</h1></header>\` : ''}\${app.blocks.map(b => \`<div class="blk" data-blk="\${H(b.id)}"\${opts.edit ? \` tabindex="0"\${opts.picked === b.id ? ' data-picked' : ''}\` : ''}>\${block(b, r)}</div>\`).join('')}</div>\`;
    return r;
  };
  const block = (b, r) => {
    const id = \`pb-\${H(b.id)}\`, lab = H(b.label || b.name || '');
    switch (b.kind) {
      case 'heading': return \`<h2>\${H(b.text)}</h2>\`;
      case 'text': return \`<p>\${H(b.text)}</p>\`;
      case 'number': return \`<label class="f" for="\${id}">\${lab}<input id="\${id}" data-in="\${H(b.name)}" inputmode="decimal" value="\${H(vals[b.name] ?? b.value ?? '')}"></label>\`;
      case 'textin': return \`<label class="f" for="\${id}">\${lab}<input id="\${id}" data-in="\${H(b.name)}" value="\${H(vals[b.name] ?? b.value ?? '')}"></label>\`;
      case 'date': return \`<label class="f" for="\${id}">\${lab}<input id="\${id}" type="date" data-in="\${H(b.name)}" value="\${H(vals[b.name] ?? b.value ?? '')}"></label>\`;
      case 'slider': { const v = vals[b.name] ?? b.value ?? b.min ?? 0; return \`<label class="f" for="\${id}">\${lab}<span class="rng"><input id="\${id}" type="range" data-in="\${H(b.name)}" min="\${num(b.min ?? 0)}" max="\${num(b.max ?? 100)}" step="\${num(b.step ?? 1) || 1}" value="\${num(v)}"><output>\${H(show(num(v), b.fmt, app))}</output></span></label>\`; }
      case 'choice': { const v = vals[b.name] ?? def(b); return \`<label class="f" for="\${id}">\${lab}<select id="\${id}" data-in="\${H(b.name)}">\${(b.options || []).map(o => \`<option value="\${H(o.value)}"\${String(o.value) === String(v) ? ' selected' : ''}>\${H(o.label)}</option>\`).join('')}</select></label>\`; }
      case 'tick': return \`<label class="tk"><input type="checkbox" data-in="\${H(b.name)}"\${num(vals[b.name] ?? def(b)) ? ' checked' : ''}>\${lab}</label>\`;
      case 'items': {
        const rs = rows[b.name], done = r.items[b.name] || [];
        return \`\${b.label ? \`<h2>\${lab}</h2>\` : ''}<table><thead><tr>\${b.cols.map(c => \`<th\${c.kind !== 'text' ? ' class="n"' : ''}>\${H(c.label || c.name)}</th>\`).join('')}<th></th></tr></thead><tbody>\${rs.map((row, i) => \`<tr>\${b.cols.map(c => c.kind === 'formula' ? \`<td class="n">\${H(show(done[i] ? done[i][c.name] : '', c.fmt, app))}</td>\` : \`<td\${c.kind === 'number' ? ' class="n"' : ''}><input aria-label="\${H(c.label || c.name)} \${i + 1}" data-cell="\${H(b.name)}|\${i}|\${H(c.name)}"\${c.kind === 'number' ? ' inputmode="decimal" style="text-align:end"' : ''} value="\${H(row[c.name] ?? '')}"></td>\`).join('')}<td><button class="x" data-del="\${H(b.name)}|\${i}" aria-label="\${H(W.remove)} \${i + 1}">×</button></td></tr>\`).join('')}</tbody></table><button class="add" data-add="\${H(b.name)}">+ \${H(W.add)}</button>\`;
      }
      case 'formula': return b.show ? \`<div class="res"><span>\${lab}</span><b>\${H(show(r.shown[b.id], b.fmt, app))}</b></div>\` : opts.edit ? \`<div class="res" style="opacity:.55"><span>\${lab} <small>(\${H('=' + String(b.formula || '').replace(/^=/, ''))})</small></span><b>\${H(show(r.shown[b.id], b.fmt, app))}</b></div>\` : '';
      case 'result': {
        const v = r.shown[b.id], bar = b.of ? (() => { const t = tree(b.of); const o = t ? num(evaluate(t, r.values)) : 0; return o > 0 ? \`<div class="bar"><i style="width:\${Math.max(0, Math.min(100, (num(v) / o) * 100)).toFixed(1)}%"></i></div>\` : ''; })() : '';
        return \`<div class="res\${b.big ? ' big' : ''}"><span>\${lab}</span><b\${v === ERR ? \` class="err" title="\${H(W.error)}"\` : ''}>\${H(show(v, b.fmt, app))}</b></div>\${bar}\`;
      }
      case 'chart': return \`<div class="pbchart">\${chart(b, r)}</div>\`;
      case 'buttons': return \`<div class="btns">\${(b.actions || ['copy', 'print', 'reset']).map((a, i) => \`<button data-act="\${a}"\${i === 0 ? ' class="pri"' : ''}>\${H(W[a])}</button>\`).join('')}</div>\`;
    }
    return '';
  };
  const chart = (b, r) => {
    let labels = [], values = [];
    if (b.items) { const done = r.items[b.items] || []; labels = done.map(x => text(x[b.labelCol])); values = done.map(x => num(x[b.valueCol])); }
    else { const parts = (b.parts || []); labels = parts.map(p => p.label); values = parts.map(p => { const t = tree(p.formula); return t ? num(evaluate(t, r.values)) : 0; }); }
    const n = values.length; if (!n) return '';
    /* a part that could not be worked out (#ERR) is left out of the scale and the whole, and shows as such */
    const ok = values.map(v => (typeof v === 'number' && isFinite(v) ? v : 0));
    const Wd = 640, Ht = b.type === 'pie' ? 260 : Math.max(50, 30 * n + 14), acc = app.accent || '#A6321F';
    if (b.type === 'pie') {
      /* a pie's slices are each part's size, a negative one as large as it is (as Excel draws them) */
      const tot = ok.reduce((s, v) => s + Math.abs(v), 0) || 1; let a0 = -Math.PI / 2, out = '';
      values.forEach((v, i) => { const a1 = a0 + (Math.abs(ok[i]) / tot) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, cx = 130, cy = 130, R = 110; out += \`<path d="M\${cx},\${cy}L\${(cx + R * Math.cos(a0)).toFixed(1)},\${(cy + R * Math.sin(a0)).toFixed(1)}A\${R},\${R} 0 \${big} 1 \${(cx + R * Math.cos(a1)).toFixed(1)},\${(cy + R * Math.sin(a1)).toFixed(1)}Z" fill="\${acc}" fill-opacity="\${(1 - (i / n) * 0.75).toFixed(2)}" stroke="#fff"/>\`; out += \`<rect x="280" y="\${30 + i * 24}" width="12" height="12" rx="2" fill="\${acc}" fill-opacity="\${(1 - (i / n) * 0.75).toFixed(2)}"/><text x="300" y="\${41 + i * 24}" font-size="13">\${H(labels[i])} · \${H(show(v, b.fmt, app))}</text>\`; a0 = a1; });
      return \`<svg viewBox="0 0 \${Wd} \${Ht}" role="img" aria-label="\${H(b.label || '')}">\${out}</svg>\`;
    }
    /* bars grow right from zero, a negative one left of it, so a loss never reads as a gain */
    const lw = 150, P = Wd - lw - 110, hi = Math.max(0, ...ok), lo = Math.max(0, ...ok.map(v => -v)), span = Math.max(1e-9, hi + lo), x0 = lw + (lo / span) * P;
    return \`<svg viewBox="0 0 \${Wd} \${Ht}" role="img" aria-label="\${H(b.label || '')}">\${values.map((v, i) => { const w = (Math.abs(ok[i]) / span) * P, x = ok[i] < 0 ? x0 - w : x0; return \`<text x="\${lw - 8}" y="\${i * 30 + 25}" font-size="13" text-anchor="end">\${H(String(labels[i] ?? '').slice(0, 22))}</text><rect x="\${x.toFixed(1)}" y="\${i * 30 + 10}" width="\${w.toFixed(1)}" height="20" rx="4" fill="\${acc}"/><text x="\${(ok[i] < 0 ? x0 : x0 + w) + 8}" y="\${i * 30 + 25}" font-size="13">\${H(show(v, b.fmt, app))}</text>\`; }).join('')}</svg>\`;
  };
  const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; el.querySelector('.pbapp').append(t); setTimeout(() => t.remove(), 1800); };
  const summary = () => {
    const r = compute(app, vals, rows), lines = [app.title || ''];
    for (const b of app.blocks) {
      if (b.kind === 'tick') lines.push(\`\${b.label || b.name}: \${show(!!num(r.values[b.name]), '', app)}\`);
      else if (INPUTS.includes(b.kind)) lines.push(\`\${b.label || b.name}: \${b.kind === 'choice' ? ((b.options || []).find(o => String(o.value) === String(r.values[b.name])) || {}).label ?? r.values[b.name] : show(r.values[b.name], b.fmt, app)}\`);
      if (b.kind === 'items') for (const [i, row] of (r.items[b.name] || []).entries()) lines.push(\`  \${i + 1}. \${b.cols.map(c => show(row[c.name], c.fmt || (c.kind === 'text' ? 'text' : ''), app)).join(' · ')}\`);
      if (b.kind === 'result' || (b.kind === 'formula' && b.show)) lines.push(\`\${b.label || b.name}: \${show(r.shown[b.id], b.fmt, app)}\`);
    }
    return lines.filter(Boolean).join('\\n');
  };
  /* typing works the app out again without drawing it again, so the cursor stays where it is */
  const refresh = () => {
    const r = compute(app, vals, rows);
    el.querySelectorAll('[data-blk]').forEach(node => {
      const b = app.blocks.find(x => x.id === node.getAttribute('data-blk')); if (!b) return;
      /* a value changes in place (its element stays, so a click on it still lands); a chart is drawn again */
      if (b.kind === 'chart') node.innerHTML = block(b, r);
      if (b.kind === 'result' || b.kind === 'formula') {
        const tmp = document.createElement('div'); tmp.innerHTML = block(b, r);
        const nb = tmp.querySelector('b'), ob = node.querySelector('b'), ni = tmp.querySelector('.bar i'), oi = node.querySelector('.bar i');
        if (nb && ob && !!ni === !!oi) { ob.textContent = nb.textContent; ob.className = nb.className; if (ni && oi) oi.style.width = ni.style.width; } else node.innerHTML = tmp.innerHTML;
      }
      if (b.kind === 'items') node.querySelectorAll('tbody tr').forEach((tr, i) => { const tds = tr.querySelectorAll('td'); b.cols.forEach((c, k) => { if (c.kind === 'formula') tds[k].textContent = show(r.items[b.name][i] ? r.items[b.name][i][c.name] : '', c.fmt, app); }); });
      if (b.kind === 'slider') { const o = node.querySelector('output'); if (o) o.textContent = show(num(vals[b.name] ?? b.value ?? 0), b.fmt, app); }
    });
    if (opts.onChange) opts.onChange(r);
  };
  el.oninput = e => {
    const t = e.target, n = t.getAttribute('data-in'), c = t.getAttribute('data-cell');
    if (n) { vals[n] = t.type === 'checkbox' ? (t.checked ? 1 : 0) : t.value; refresh(); }
    if (c) { const [name, i, col] = c.split('|'); rows[name][Number(i)][col] = t.value; refresh(); }
  };
  el.onchange = el.oninput;
  el.onclick = async e => {
    const t = e.target.closest ? e.target : e.target.parentElement, add = t.closest('[data-add]'), del = t.closest('[data-del]'), act = t.closest('[data-act]');
    if (add) { const b = app.blocks.find(x => x.name === add.getAttribute('data-add')); rows[b.name].push(Object.fromEntries(b.cols.filter(c => c.kind !== 'formula').map(c => [c.name, '']))); draw(); el.querySelector(\`[data-blk="\${b.id}"] tbody tr:last-child input\`)?.focus(); return; }
    if (del) { const [name, i] = del.getAttribute('data-del').split('|'); rows[name].splice(Number(i), 1); draw(); return; }
    if (act && !opts.edit) {
      const a = act.getAttribute('data-act');
      if (a === 'print') window.print();
      if (a === 'reset') { for (const k of Object.keys(vals)) delete vals[k]; for (const b of app.blocks) if (b.kind === 'items') rows[b.name] = (b.rows ?? []).map(r => ({ ...r })); draw(); }
      if (a === 'copy') { const s = summary(); try { await navigator.clipboard.writeText(s); toast(W.copied); } catch { const ta = document.createElement('textarea'); ta.value = s; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(W.copied); } }
      return;
    }
    if (opts.edit) { const blk = t.closest('[data-blk]'); if (blk && opts.onPick && !t.closest('input,select,button,textarea')) opts.onPick(blk.getAttribute('data-blk')); }
  };
  draw(); if (opts.onChange) opts.onChange(compute(app, vals, rows));
  return { redraw: (picked) => { opts.picked = picked; for (const b of app.blocks) if (b.kind === 'items' && !rows[b.name]) rows[b.name] = (b.rows ?? []).map(r => ({ ...r })); draw(); }, summary };
}
`;export{e as default};