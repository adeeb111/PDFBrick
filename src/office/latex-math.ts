/* LaTeX maths into Word's equations (Office Math, OMML): fractions, powers and indices, roots, sums and integrals
   with their limits, brackets that grow, matrices and cases, Greek letters, operators, functions and text. Write
   shows the result with its usual equation text; Word gets the real structure, and the LaTeX is kept with it, to
   change later and for LaTeX export. Anything not understood stays as typed, so nothing is lost. */

const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const run = (s: string, plain = false) => (s ? `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}<m:t xml:space="preserve">${esc(s)}</m:t></m:r>` : '');
const text = (s: string) => (s ? `<m:r><m:rPr><m:nor/></m:rPr><m:t xml:space="preserve">${esc(s)}</m:t></m:r>` : '');

export const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', propto: '∝', ll: '≪', gg: '≫',
  times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '∙',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃', neg: '¬', emptyset: '∅', in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩', wedge: '∧', vee: '∨',
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔', mapsto: '↦', uparrow: '↑', downarrow: '↓',
  ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', dots: '…', prime: '′', degree: '°', angle: '∠', perp: '⊥', parallel: '∥', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ',
  langle: '⟨', rangle: '⟩', lbrace: '{', rbrace: '}', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', vert: '|', Vert: '‖', '{': '{', '}': '}', '%': '%', '$': '$', '#': '#', '&': '&', _: '_',
  ',': ' ', ';': ' ', ':': ' ', '!': '', quad: ' ', qquad: '  ', ' ': ' ',
};
const NARY: Record<string, string> = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂' };
const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'dim', 'gcd', 'deg', 'arg', 'ker', 'Pr', 'mod']);
const ENV: Record<string, [string, string]> = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''] };
const ACCENT: Record<string, string> = { hat: '̂', bar: '̅', overline: '̅', vec: '⃗', dot: '̇', ddot: '̈', tilde: '̃', widehat: '̂', widetilde: '̃' };

const MOST = 8000;
/** The equation as OMML (an m:oMath element with its namespace), or null when there is nothing to write. */
export function latexToOmml(src: string): string | null {
  let i = 0;
  /* (what is past this, far more than an equation, is put after it as typed) */
  const s = src.slice(0, MOST), over = src.slice(MOST);
  /* a command by its whole name: \right, not the start of \rightarrow */
  const on = (name: string) => s.startsWith(`\\${name}`, i) && !/[a-zA-Z]/.test(s[i + name.length + 1] ?? '');
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const command = (): string => { const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); if (!m) return ''; i += m[0].length; return m[1]; };
  const group = (): string => { ws(); if (s[i] === '{') { i++; const g = seq('}'); i++; return g; } return atom() ?? ''; };
  const optional = (): string | null => { ws(); if (s[i] !== '[') return null; i++; const g = seq(']'); i++; return g; };
  const delim = (): string => { ws(); if (s[i] === '\\') { const c = command(); return c === '{' || c === 'lbrace' ? '{' : c === '}' || c === 'rbrace' ? '}' : SYMBOLS[c] ?? (c === '|' ? '‖' : ''); } return s[i] === '.' ? (i++, '') : s[i++] ?? ''; };
  /* one thing: a letter, a number, a symbol, a group, or a command and what it takes */
  const atom = (): string | null => {
    ws();
    const c = s[i];
    if (c === undefined || c === '}' || c === ']' || c === '&') return null;
    if (c === '{') { i++; const g = seq('}'); i++; return g; }
    if (/\d/.test(c)) { const m = /^\d+(?:\.\d+)?/.exec(s.slice(i))!; i += m[0].length; return run(m[0]); }
    if (c !== '\\') { i++; return /[a-zA-Z]/.test(c) ? run(c) : run(c === '-' ? '−' : c === "'" ? '′' : c, true); }
    if (s.startsWith('\\\\', i) || on('right') || on('end')) return null;
    const cmd = command();
    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') { const a = group(), b = group(); return `<m:f><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`; }
    if (cmd === 'binom') { const a = group(), b = group(); return `<m:d><m:e><m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>${a}</m:num><m:den>${b}</m:den></m:f></m:e></m:d>`; }
    if (cmd === 'sqrt') { const deg = optional(), e = group(); return deg ? `<m:rad><m:deg>${deg}</m:deg><m:e>${e}</m:e></m:rad>` : `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${e}</m:e></m:rad>`; }
    if (cmd === 'text' || cmd === 'mathrm' || cmd === 'textrm' || cmd === 'operatorname' || cmd === 'mbox') { ws(); if (s[i] !== '{') return ''; let d = 1, j = i + 1; for (; j < s.length && d; j++) { if (s[j] === '\\') j++; else if (s[j] === '{') d++; else if (s[j] === '}') d--; } const t = s.slice(i + 1, d ? s.length : j - 1).replace(/\\([%{}$&_#])/g, '$1'); i = Math.min(j, s.length); return cmd === 'text' || cmd === 'mbox' ? text(t) : run(t, true); }
    if (cmd === 'mathbf' || cmd === 'boldsymbol') { const g = group(); return g.replace(/<m:r>(<m:rPr>.*?<\/m:rPr>)?/g, '<m:r><m:rPr><m:sty m:val="b"/></m:rPr>'); }
    if (cmd === 'left') { const open = delim(), body = seq('\\right'); let close = ''; if (on('right')) { i += 6; close = delim(); } return `<m:d><m:dPr><m:begChr m:val="${esc(open)}"/><m:endChr m:val="${esc(close)}"/></m:dPr><m:e>${body}</m:e></m:d>`; }
    if (cmd === 'begin') {
      const env = /^\{(\w+\*?)\}/.exec(s.slice(i))?.[1] ?? ''; i += env.length + 2;
      /* (an array says how its columns stand, {c|cc}: not part of its first cell) */
      if (/^(array|tabular|alignat|alignedat)\*?$/.test(env)) { const m = /^\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}/.exec(s.slice(i)); if (m) i += m[0].length; }
      const rows: string[][] = [[]];
      for (;;) {
        rows[rows.length - 1].push(seq('cell'));
        if (s.startsWith('&', i)) { i++; continue; }
        if (s.startsWith('\\\\', i)) { i += 2; rows.push([]); continue; }
        break;
      }
      if (on('end')) { i += 4; const m = /^\{\w+\*?\}/.exec(s.slice(i)); if (m) i += m[0].length; }
      const full = rows.filter(r => r.some(x => x)), cols = Math.max(1, ...full.map(r => r.length));
      const m = `<m:m>${full.map(r => `<m:mr>${Array.from({ length: cols }, (_, k) => `<m:e>${r[k] ?? ''}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`;
      const [o, c2] = ENV[env] ?? ['', ''];
      return o || c2 ? `<m:d><m:dPr><m:begChr m:val="${esc(o)}"/><m:endChr m:val="${esc(c2)}"/></m:dPr><m:e>${m}</m:e></m:d>` : m;
    }
    if (NARY[cmd]) {
      let sub = '', sup = '';
      /* (\limits and \nolimits: Word places them itself) */
      ws(); for (const l of ['limits', 'nolimits', 'displaylimits']) if (on(l)) i += l.length + 1;
      for (let k = 0; k < 2; k++) { ws(); if (s[i] === '_') { i++; sub = group(); } else if (s[i] === '^') { i++; sup = group(); } }
      const body = atomWithScripts() ?? '';
      return `<m:nary><m:naryPr><m:chr m:val="${NARY[cmd]}"/>${sub ? '' : '<m:subHide m:val="1"/>'}${sup ? '' : '<m:supHide m:val="1"/>'}</m:naryPr><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup><m:e>${body}</m:e></m:nary>`;
    }
    if (ACCENT[cmd]) { const g = group(); return `<m:acc><m:accPr><m:chr m:val="${ACCENT[cmd]}"/></m:accPr><m:e>${g}</m:e></m:acc>`; }
    if (FUNCS.has(cmd)) return run(cmd, true);
    if (cmd in SYMBOLS) return run(SYMBOLS[cmd], /[^\p{L}]/u.test(SYMBOLS[cmd]));
    return run(`\\${cmd}`, true);
  };
  /* an atom with its powers and indices: x^2, a_i, x_i^2 */
  const atomWithScripts = (): string | null => {
    const base = atom(); if (base === null) return null;
    let sub: string | null = null, sup: string | null = null;
    for (let k = 0; k < 2; k++) { ws(); if (s[i] === '_' && sub === null) { i++; sub = group(); } else if (s[i] === '^' && sup === null) { i++; sup = group(); } }
    ws(); while (s[i] === "'") { i++; sup = (sup ?? '') + run('′'); }
    if (sub !== null && sup !== null) return `<m:sSubSup><m:e>${base}</m:e><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup></m:sSubSup>`;
    if (sup !== null) return `<m:sSup><m:e>${base}</m:e><m:sup>${sup}</m:sup></m:sSup>`;
    if (sub !== null) return `<m:sSub><m:e>${base}</m:e><m:sub>${sub}</m:sub></m:sSub>`;
    return base;
  };
  /* things in a row, until the end of a group, an optional argument, a \right, or a cell of a matrix */
  const seq = (until: '}' | ']' | '\\right' | 'cell' | ''): string => {
    let out = '';
    for (let guard = 0; guard <= MOST; guard++) {
      ws();
      if (i >= s.length) break;
      if (until === '}' && s[i] === '}') break;
      if (until === ']' && s[i] === ']') break;
      if (until === '\\right' && on('right')) break;
      if (until === 'cell' && (s[i] === '&' || s.startsWith('\\\\', i) || on('end'))) break;
      if (s[i] === '}' || s[i] === ']') { if (!until) { out += run(s[i], true); i++; continue; } break; }
      const a = atomWithScripts();
      if (a === null) { if (!until) { out += run(s[i], true); i++; continue; } break; }
      out += a;
    }
    return out;
  };
  let body: string;
  /* (brackets inside brackets by the thousand: as typed) */
  try { body = seq('') + run(over, true); } catch (e) { if (!(e instanceof RangeError)) throw e; body = run(src, true); }
  return body ? `<m:oMath xmlns:m="${M}">${body}</m:oMath>` : null;
}

/** The equation's XML as an element, for Write's own reading of Word equations (office/omml.ts). */
export function ommlElement(xml: string): Element | null {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  return d.getElementsByTagName('parsererror').length ? null : d.documentElement;
}
