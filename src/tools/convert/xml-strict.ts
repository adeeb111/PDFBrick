// A strict reader of one XML part of an Office or OpenDocument file, for the clean-up before conversion (backlog round
// 3, T17 to T35). It reads the part as an XML parser does, so a spelling trick cannot hide anything from the rules that
// use it: character references are decoded, CDATA is text, comments and processing instructions are not, a prefix is
// only a prefix and an end tag may have spaces. What it cannot read the way Office would is refused, never guessed:
// a DTD (entities), a reference it does not know, a tag left open or closed in the wrong place, two roots, a part in
// UTF-16 or another encoding that is not ASCII-based.
//
// The part is read as Latin-1 (one character a byte), so the positions it reports are byte positions and a part can be
// changed in place without touching a byte of anything else. Every rule here looks at ASCII words and addresses, which
// read the same in UTF-8 and Latin-1.

/** The part cannot be read the way Office would read it. */
export class Unreadable extends Error {}

export interface XAttr {
  /** as written ("w:instr") */
  name: string;
  /** without its prefix ("instr") */
  local: string;
  /** with its references decoded */
  value: string;
  /** where the value starts and ends (inside the quotes) */
  vAt: number;
  vEnd: number;
  /** where the whole attribute starts (its name) and ends (after the closing quote) */
  at: number;
  end: number;
}

export interface XmlHandler {
  /** An element starts. `at`..`end` is the start tag; `ns` is its namespace (empty when none). */
  start?(local: string, ns: string, attrs: XAttr[], at: number, end: number, self: boolean): void;
  /** An element ends. `at`..`end` is the end tag (for an empty element written <x/>, both are where its tag ends). */
  end?(local: string, at: number, end: number): void;
  /** Text inside an element, decoded (CDATA as it is). */
  text?(value: string, at: number, end: number): void;
}

const MAX_DEPTH = 5000;
const space = (c: number) => c === 32 || c === 9 || c === 10 || c === 13;
/* characters that end a name */
const stop = (c: number) => space(c) || c === 47 || c === 62 || c === 61 || c === 60 || c === 34 || c === 39 || c === 38 || Number.isNaN(c);
const okChar = (n: number) => n === 9 || n === 10 || n === 13 || (n >= 0x20 && n <= 0xd7ff) || (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff);
const localOf = (name: string) => name.slice(name.indexOf(':') + 1);
const prefixOf = (name: string) => { const c = name.indexOf(':'); return c < 0 ? '' : name.slice(0, c); };

/** Text with its references decoded; a reference that is not one of the five XML ones or a character number is
 *  refused (only a DTD could define it, and a DTD is never read). */
export function decodeXml(s: string): string {
  let amp = s.indexOf('&');
  if (amp < 0) return s;
  let out = '', from = 0;
  while (amp >= 0) {
    const semi = s.indexOf(';', amp + 1);
    if (semi < 0 || semi - amp > 12) throw new Unreadable('a reference that does not end');
    const ref = s.slice(amp + 1, semi);
    let ch: string;
    if (ref === 'amp') ch = '&';
    else if (ref === 'lt') ch = '<';
    else if (ref === 'gt') ch = '>';
    else if (ref === 'quot') ch = '"';
    else if (ref === 'apos') ch = "'";
    else {
      const m = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(ref);
      if (!m) throw new Unreadable(`an entity this does not read (&${ref};)`);
      const n = m[1] !== undefined ? parseInt(m[1], 16) : parseInt(m[2], 10);
      if (!okChar(n)) throw new Unreadable('a character number that is not allowed');
      ch = String.fromCodePoint(n);
    }
    out += s.slice(from, amp) + ch;
    from = semi + 1;
    amp = s.indexOf('&', from);
  }
  return out + s.slice(from);
}

/** The byte-order mark, a NUL near the start (UTF-16 or UTF-32) or an encoding that is not ASCII-based: refused. */
function checkEncoding(src: string) {
  const c0 = src.charCodeAt(0), c1 = src.charCodeAt(1);
  if ((c0 === 0xfe && c1 === 0xff) || (c0 === 0xff && c1 === 0xfe) || src.slice(0, 64).includes('\u0000')) throw new Unreadable('a part in UTF-16');
}

/** Reads `src` (a part as Latin-1) start to end, calling `h` on the way; throws Unreadable on anything it does not read.
 *  `decoded`: the text was already decoded from its bytes (UTF-16 included), so its encoding is not looked at. */
export function scanXml(src: string, h: XmlHandler = {}, decoded = false): void {
  if (!decoded) checkEncoding(src);
  const n = src.length;
  /* (a UTF-8 byte-order mark, as Latin-1) */
  let i = src.startsWith('ï»¿') ? 3 : 0;
  const first = i;
  const names: string[] = [];
  const nsStack: (Map<string, string> | null)[] = [];
  let rootDone = false;
  const nsOf = (prefix: string): string => {
    for (let k = nsStack.length - 1; k >= 0; k--) { const m = nsStack[k]; if (m && m.has(prefix)) return m.get(prefix)!; }
    return prefix === 'xml' ? 'http://www.w3.org/XML/1998/namespace' : '';
  };
  const nameAt = (j: number) => {
    let k = j;
    while (k < n && !stop(src.charCodeAt(k))) k++;
    const name = src.slice(j, k);
    if (!name || /^[-.0-9:]/.test(name)) throw new Unreadable('a tag without a proper name');
    return name;
  };
  while (i < n) {
    const lt = src.indexOf('<', i);
    const textEnd = lt < 0 ? n : lt;
    if (textEnd > i) {
      const raw = src.slice(i, textEnd);
      if (raw.includes(']]>')) throw new Unreadable('"]]>" in text');
      if (!names.length) { if (!/^[ \t\r\n]*$/.test(raw)) throw new Unreadable('text outside the root element'); }
      else { const v = decodeXml(raw); if (h.text) h.text(v, i, textEnd); }
    }
    if (lt < 0) break;
    const c = src.charCodeAt(lt + 1);
    if (c === 33 /* ! */) {
      if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) throw new Unreadable('a comment that does not end'); i = e + 3; continue; }
      if (src.startsWith('<![CDATA[', lt)) {
        if (!names.length) throw new Unreadable('CDATA outside the root element');
        const e = src.indexOf(']]>', lt + 9);
        if (e < 0) throw new Unreadable('CDATA that does not end');
        if (h.text) h.text(src.slice(lt + 9, e), lt, e + 3);
        i = e + 3; continue;
      }
      /* <!DOCTYPE …> and anything else: a DTD can define entities, which are never read */
      throw new Unreadable('a DTD (DOCTYPE), which is not read for safety');
    }
    if (c === 63 /* ? */) {
      const e = src.indexOf('?>', lt + 2);
      if (e < 0) throw new Unreadable('a processing instruction that does not end');
      const body = src.slice(lt + 2, e), target = /^[^ \t\r\n]*/.exec(body)![0];
      if (/^xml$/i.test(target)) {
        if (lt !== first) throw new Unreadable('an XML declaration that is not at the start');
        const enc = /\sencoding\s*=\s*["']([^"']*)["']/.exec(body)?.[1];
        if (enc && !decoded && !/^(utf-?8|us-ascii|ascii|iso-?8859-\d+|latin-?1|windows-125\d|cp125\d)$/i.test(enc)) throw new Unreadable(`a part in ${enc}`);
      }
      i = e + 2; continue;
    }
    if (c === 47 /* / */) {
      const name = nameAt(lt + 2);
      let k = lt + 2 + name.length;
      while (k < n && space(src.charCodeAt(k))) k++;
      if (src.charCodeAt(k) !== 62) throw new Unreadable('an end tag that does not end');
      if (names[names.length - 1] !== name) throw new Unreadable(`</${name}> closes an element that is not open`);
      names.pop(); nsStack.pop();
      if (!names.length) rootDone = true;
      if (h.end) h.end(localOf(name), lt, k + 1);
      i = k + 1; continue;
    }
    /* a start tag */
    if (rootDone && !names.length) throw new Unreadable('a second root element');
    const name = nameAt(lt + 1);
    let j = lt + 1 + name.length, self = false;
    const attrs: XAttr[] = [];
    let ns: Map<string, string> | null = null;
    for (;;) {
      const ws = j;
      while (j < n && space(src.charCodeAt(j))) j++;
      const ch = src.charCodeAt(j);
      if (ch === 62) { j++; break; }
      if (ch === 47 && src.charCodeAt(j + 1) === 62) { self = true; j += 2; break; }
      if (j >= n) throw new Unreadable('a tag that does not end');
      if (j === ws) throw new Unreadable('an attribute without a space before it');
      const an = nameAt(j);
      let k = j + an.length;
      while (k < n && space(src.charCodeAt(k))) k++;
      if (src.charCodeAt(k) !== 61) throw new Unreadable('an attribute without a value');
      k++;
      while (k < n && space(src.charCodeAt(k))) k++;
      const q = src[k];
      if (q !== '"' && q !== "'") throw new Unreadable('an attribute value without quotes');
      const close = src.indexOf(q, k + 1);
      if (close < 0) throw new Unreadable('an attribute value that does not end');
      const raw = src.slice(k + 1, close);
      if (raw.includes('<')) throw new Unreadable('"<" inside an attribute value');
      if (attrs.some(a => a.name === an)) throw new Unreadable(`the attribute ${an} twice`);
      const value = decodeXml(raw);
      attrs.push({ name: an, local: localOf(an), value, vAt: k + 1, vEnd: close, at: j, end: close + 1 });
      if (an === 'xmlns' || an.startsWith('xmlns:')) (ns ??= new Map()).set(an === 'xmlns' ? '' : an.slice(6), value);
      j = close + 1;
    }
    if (names.length >= MAX_DEPTH) throw new Unreadable('elements nested too deeply');
    names.push(name); nsStack.push(ns);
    const elNs = nsOf(prefixOf(name));
    if (h.start) h.start(localOf(name), elNs, attrs, lt, j, self);
    if (self) {
      names.pop(); nsStack.pop();
      if (!names.length) rootDone = true;
      if (h.end) h.end(localOf(name), j, j);
    }
    i = j;
  }
  if (names.length) throw new Unreadable(`<${names[names.length - 1]}> is never closed (the part is cut short)`);
  if (!rootDone) throw new Unreadable('no element at all');
}

/** Whether the text is XML this reader reads (no DTD, well-formed). */
export function readableXml(src: string, decoded = false): boolean {
  try { scanXml(src, {}, decoded); return true; } catch (e) { if (e instanceof Unreadable) return false; throw e; }
}

export interface Edit { at: number; end: number; text: string }

/** The text with the edits made (an edit inside another one already made is left out); unchanged when there are none. */
export function applyEdits(src: string, edits: Edit[]): string {
  if (!edits.length) return src;
  const sorted = [...edits].sort((a, b) => a.at - b.at || b.end - a.end);
  let out = '', from = 0;
  for (const e of sorted) {
    if (e.at < from) continue;
    out += src.slice(from, e.at) + e.text;
    from = e.end;
  }
  return out + src.slice(from);
}
