// Plain parsing for the Terminal, kept apart from the app so it can be tested on its own.
import { t } from '../i18n/i18n';

/** Reads s/find/replace/ with an optional g (all) and i (ignore case). Any delimiter works. */
export function parseSed(expr: string): { find: RegExp; replace: string } {
  if (expr.length < 4 || expr[0] !== 's') throw new Error(t('Write it as s/old/new/ (add g for every match on a line).'));
  const d = expr[1], parts: string[] = [];
  let cur = '';
  for (let i = 2; i < expr.length; i++) {
    const ch = expr[i];
    // \\ is one backslash: kept escaped in the pattern, a plain one in the replacement (s/\\/x/ replaces a backslash)
    if (ch === '\\' && expr[i + 1] === '\\') { cur += parts.length === 0 ? '\\\\' : '\\'; i++; continue; }
    if (ch === '\\' && expr[i + 1] === d) { cur += d; i++; continue; }
    if (ch === d) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  if (parts.length !== 3) throw new Error(t('Write it as s/old/new/ (add g for every match on a line).'));
  const [find, replace, flags] = parts;
  if (!find) throw new Error(t('Say what to replace: s/old/new/.'));
  if (/[^gi]/.test(flags)) throw new Error(t('Only the g and i flags are supported.'));
  try { return { find: new RegExp(find, flags.includes('i') ? `${flags.includes('g') ? 'g' : ''}i` : flags), replace }; }
  catch { throw new Error(t('"{find}" is not a valid pattern.', { find })); }
}

/* the POSIX character classes, as the inside of a JavaScript [ ] */
const CLASSES: Record<string, string> = {
  alpha: 'a-zA-Z', digit: '0-9', alnum: 'a-zA-Z0-9', upper: 'A-Z', lower: 'a-z', space: ' \\t\\n\\r\\f\\v', blank: ' \\t',
  punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', cntrl: '\\x00-\\x1f\\x7f', print: '\\x20-\\x7e', graph: '\\x21-\\x7e', word: '\\w',
};
/** A grep, sed or awk pattern as JavaScript reads it: the POSIX classes in a bracket list ([[:space:]], [^[:alnum:]_])
 *  are their characters, a ] first in a list ([]a], [^]a]) is a plain ], and \< \> are the start and end of a word.
 *  JavaScript reads [[:space:]] as one of [:space followed by a ], so without this such a pattern finds nothing. */
export function posixRe(p: string): string {
  let out = '';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '\\') {
      const n = p[i + 1];
      if (n === '<') { out += '\\b(?=\\w)'; i++; continue; }
      if (n === '>') { out += '\\b(?<=\\w)'; i++; continue; }
      out += p.slice(i, i + 2); i++; continue;
    }
    if (ch !== '[') { out += ch; continue; }
    /* a bracket list: up to the ] that closes it, past [:class:] and a ] that comes first */
    let k = i + 1, inner = '';
    if (p[k] === '^') { inner += '^'; k++; }
    if (p[k] === ']') { inner += '\\]'; k++; }
    let closed = false;
    for (; k < p.length; k++) {
      const c = p[k];
      if (c === ']') { closed = true; break; }
      if (c === '\\') { inner += p.slice(k, k + 2); k++; continue; }
      const m = c === '[' ? /^\[:([a-z]+):\]/.exec(p.slice(k)) : null;
      if (m && CLASSES[m[1]]) { inner += CLASSES[m[1]]; k += m[0].length - 1; continue; }
      inner += c === '[' ? '\\[' : c;
    }
    if (!closed) { out += p.slice(i); break; }
    out += `[${inner}]`; i = k;
  }
  return out;
}

/** A search pattern: a regular expression when it is one, otherwise the plain text. */
export function pattern(text: string, ignoreCase: boolean): RegExp {
  try { return new RegExp(text, ignoreCase ? 'i' : ''); }
  catch { return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase ? 'i' : ''); }
}

/** The longest start shared by all words, for Tab completion. */
export function commonStart(words: string[]): string {
  if (!words.length) return '';
  let p = words[0];
  for (const w of words) while (!w.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  return p;
}

/** Base64 of text (UTF-8), and back. */
export function b64enc(text: string): string {
  let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}
export function b64dec(b64: string): string {
  const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  let bin: string;
  try { bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4)); } catch { throw new Error('That is not Base64 text.'); }
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

/** Runs /pattern/flags over text: each match with where it is and its groups. */
export function regexMatches(spec: string, text: string): { at: number; match: string; groups: string[]; named: Record<string, string> }[] {
  const m = /^\/(.*)\/([dgimsuy]*)$/s.exec(spec);
  if (!m) throw new Error(t('Write the pattern between slashes, for example /vlan (\\d+)/g'));
  let re: RegExp;
  try { re = new RegExp(m[1], m[2].includes('g') ? m[2] : m[2] + 'g'); } catch (e) { throw new Error(t('The pattern is not valid: {reason}', { reason: (e as Error).message.replace(/^Invalid regular expression: /, '') })); }
  const out = [];
  for (const x of text.matchAll(re)) {
    out.push({ at: x.index ?? 0, match: x[0], groups: x.slice(1).map(g => g ?? ''), named: { ...(x.groups ?? {}) } });
    if (out.length >= 500 || !m[2].includes('g')) break;
  }
  return out;
}
