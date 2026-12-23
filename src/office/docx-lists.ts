// The numbers a list shows are the ones Word will count from the file. One place says which list of the file each list in the
// text is (its own, one that goes on after a paragraph, a level of another), the writer (docx-io.ts) saves it so, and the
// editor, the PDF and print count from the same plan: a clause shown as 2.2 is 2.2 in Word.
//
// A list read from a file carries data-rs="list|level|first number|kind|text": the list by its number in the file and a
// fingerprint of its settings, so words pasted from another file never join a list that only has the same number.

export interface Level { fmt: string; /** how its number is written, %1 the outermost level's: "%1.%2" */ text: string; start: number }
export interface FileList { /** how many levels further in it is shown than the file has it (List Number 2 under List Number) */ deeper?: number; /** a list of a file; none for one made here */ key?: string; /** its numbers name the levels above */ tree?: boolean; lv: (Level | undefined)[] }
export interface Planned { list: FileList; lvl: number }

const hash = (s: string) => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** The lists of a file (its numbering part) by number: a key that is the same in every copy of the file. */
export function listKeys(numbering: string): Map<string, string> {
  const abs = new Map([...numbering.matchAll(/<w:abstractNum\b[^>]*?\bw:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)].map(m => [m[1], m[2]]));
  return new Map([...numbering.matchAll(/<w:num\b[^>]*?\bw:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)].map(m => [m[1], `${m[1]}-${hash((abs.get(/<w:abstractNumId w:val="(\d+)"/.exec(m[2])?.[1] ?? '') ?? '') + m[2].replace(/<w:abstractNumId\b[^>]*>/, ''))}`]));
}
export const listMark = (key: string, lvl: number, l: Level) => `${key}|${lvl}|${l.start}|${l.fmt}|${l.text}`;

const CSS: Record<string, string> = { 'lower-alpha': 'lowerLetter', 'lower-latin': 'lowerLetter', 'upper-alpha': 'upperLetter', 'upper-latin': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman' };
const KINDS = /^(bullet|lowerLetter|upperLetter|lowerRoman|upperRoman)$/;
/** The kind of number as Write knows it. */
export const kindOf = (fmt: string) => (KINDS.test(fmt) ? fmt : 'decimal');
const isList = (e: Element | null): e is HTMLElement => !!e && (e.tagName === 'OL' || e.tagName === 'UL');
const typeOf = (e: HTMLElement) => (e.tagName === 'UL' ? 'bullet' : CSS[e.style.listStyleType] ?? 'decimal');
/* the list an item is in (the browser may leave an item inside an item), and the one a list is in */
const listOver = (e: Element): HTMLElement | null => { let p = e.parentElement; while (p?.tagName === 'LI') p = p.parentElement; return isList(p) ? p : null; };
export const LVT = /^(?:[^%\u0000-\u001f]|%[1-9]){0,30}%n(?:[^%\u0000-\u001f]|%[1-9]){0,30}$/;
function markOf(e: HTMLElement): { key: string; lvl: number; def: Level } | undefined {
  const m = /^(\d+-\w+)\|([0-8])\|(\d{1,6})\|(\w{1,40})\|([^\u0000-\u001f]{0,80})$/.exec(e.dataset.rs ?? ''); if (!m || kindOf(m[4]) !== typeOf(e) || (e.tagName === 'UL' && e.style.listStyleType)) return undefined;
  return { key: m[1], lvl: Number(m[2]), def: { fmt: m[4], text: m[5], start: Number(m[3]) } };
}

/** Which list each list under `root` is saved as, and at which level. */
export function planLists(root: ParentNode): Map<Element, Planned> {
  const all = [...root.querySelectorAll<HTMLElement>('ol,ul')], out = new Map<Element, Planned>(), depth = new Map<Element, number>(), files = new Map<string, FileList>(), marks = new Map(all.map(e => [e, markOf(e)] as const));
  for (const m of marks.values()) if (m) { const l = files.get(m.key) ?? files.set(m.key, { key: m.key, lv: [] }).get(m.key)!; l.lv[m.lvl] ??= m.def; }
  for (const e of all) {
    const up = listOver(e), over = up ? out.get(up) : undefined, at = Math.min(8, up ? depth.get(up)! + 1 : 0), m = marks.get(e); depth.set(e, at);
    if (m) { const l = files.get(m.key)!; l.deeper ??= Math.max(0, at - m.lvl); out.set(e, { list: l, lvl: m.lvl }); continue; }
    const type = typeOf(e), own = LVT.test(e.dataset.lvt ?? '') ? e.dataset.lvt! : '';
    /* (a level opened here in a list of the file: that list's own next level, when the file uses it) */
    const next = over?.list.key && over.lvl < 8 ? over.list.lv[over.lvl + 1] : undefined;
    if (next && !own && !e.style.listStyleType && (kindOf(next.fmt) === 'bullet') === (type === 'bullet')) { out.set(e, { list: over!.list, lvl: over!.lvl + 1 }); continue; }
    const start = Math.max(1, Number(e.getAttribute('start')) || 1), def: Level = { fmt: type, text: type === 'bullet' ? '' : (own || '%n.').replace('%n', `%${at + 1}`), start };
    /* one numbering over all its levels when a number names those above it; a level written another way is a list of its own */
    const tree = over?.list.tree ? over.list : !up && type !== 'bullet' && [e, ...e.querySelectorAll<HTMLElement>('ol[data-lvt]')].some(o => !marks.get(o) && /%[1-9]/.test(o.dataset.lvt ?? '')) ? { tree: true, lv: [] } as FileList : undefined;
    if (tree) { const l = tree.lv[at]; if (!l) tree.lv[at] = def; if (!l || (l.fmt === def.fmt && l.text === def.text)) { out.set(e, { list: tree, lvl: at }); continue; } }
    const lv: Level[] = []; lv[at] = def; out.set(e, { list: { lv }, lvl: at });
  }
  return out;
}
/* an item that is only a list inside it has no number: the inner list's first item is the next number down */
const held = (li: Element) => { /* (nor one left with nothing when its list was moved out) */ let any = (li as HTMLElement).style.listStyleType === 'none'; for (const n of li.childNodes) { if (n.nodeType === 1 && (n as Element).tagName === 'LI') break; if (n.nodeType === 3 ? (n.textContent ?? '').trim() : n.nodeType === 1 && !isList(n as Element)) return false; any ||= n.nodeType === 1; } return any; };

const roman = (k: number) => { const v: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; for (const [a, r] of v) while (k >= a) { s += r; k -= a; } return s; };
/* (after z Word writes aa, bb, cc) */
const letters = (k: number) => (k > 0 ? String.fromCharCode(97 + ((k - 1) % 26)).repeat(Math.ceil(k / 26)) : '');
const numeral = (fmt: string, k: number) => (fmt === 'none' ? '' : fmt === 'lowerLetter' ? letters(k) : fmt === 'upperLetter' ? letters(k).toUpperCase() : fmt === 'lowerRoman' ? roman(k) : fmt === 'upperRoman' ? roman(k).toUpperCase() : fmt === 'decimalZero' ? String(k).padStart(2, '0') : String(k));

/** The number each item shows, as Word counts it from the file as it will be saved. `part`: only a piece of the document (one
 *  section of it), whose lists go on from the first number written on them. */
export function listNumbers(root: ParentNode, part = false): { shown: Map<Element, string>; first: Map<Element, number> } {
  const plan = planLists(root), shown = new Map<Element, string>(), first = new Map<Element, number>(), counts = new Map<FileList, (number | undefined)[]>();
  for (const li of root.querySelectorAll('li')) {
    const l = listOver(li), at = l && plan.get(l); if (!l || !at) continue;
    const { list, lvl } = at, c = counts.get(list) ?? counts.set(list, []).get(list)!, def = list.lv[lvl]!, hold = held(li), said = Number(l.getAttribute('start')) || 1;
    if (hold) { if (part && list.key && c[lvl] === undefined) c[lvl] = said; if (!first.has(l)) first.set(l, c[lvl] ?? def.start); continue; }
    c[lvl] = c[lvl] === undefined ? (part && list.key && !first.has(l) ? said : def.start) : c[lvl]! + 1; c.length = lvl + 1;
    if (!first.has(l)) first.set(l, c[lvl]!);
    if (kindOf(def.fmt) !== 'bullet') shown.set(li, def.text.replace(/%([1-9])/g, (_m, k: string) => { const i = Number(k) - 1, d = list.lv[i]; return i > lvl ? '' : numeral(d?.fmt ?? 'decimal', c[i] ?? d?.start ?? 1); }));
  }
  return { shown, first };
}
/** The text with each list's first number as it is now: a list that goes on says where it goes on from, for a page or a
 *  program that has only that piece of it. */
export function firstNumbers(html: string): string {
  if (!/<ol\b[^>]*\sdata-rs=/.test(html)) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); let any = false;
  for (const [l, n] of listNumbers(d.body).first) if (l.tagName === 'OL' && (l as HTMLElement).dataset.rs && (Number(l.getAttribute('start')) || 1) !== n) { any = true; if (n === 1) l.removeAttribute('start'); else l.setAttribute('start', String(n)); }
  return any ? d.body.innerHTML : html;
}

/* The number an item shows on the screen is kept on the item itself, where one rule draws it: a rule for each item made a
   text of 600 clauses wait seconds at every Enter. The mark is no part of the text: what is saved leaves it out
   (sanitizeHtml), and so does the comparing of the editor's undo (textOf). */
const MARK = 'data-shown-number', MARKS = / data-shown-number="[^"]*"/g;
/** An editor's text as it is, without the numbers put on it for the screen. */
export const textOf = (ed: HTMLElement): string => { const s = ed.innerHTML; return s.includes(MARK) ? s.replace(MARKS, '') : s; };
const shownOn = new WeakSet<Element>();
/** Keeps the numbers of an editor's lists right on the screen, whatever changes in it. */
export function showNumbers(ed: HTMLElement): void {
  if (shownOn.has(ed)) return; shownOn.add(ed);
  if (!document.getElementById('shown-numbers')) {
    const sheet = document.createElement('style'); sheet.id = 'shown-numbers';
    /* (said many times, to win over the style sheet's own numbers for a list like this: .ork-frame ol[data-lvt] > li) */
    sheet.textContent = `li${`[${MARK}]`.repeat(8)}::marker{content:attr(${MARK})}`; document.head.append(sheet);
  }
  const draw = () => {
    const want = new Map<Element, string>();
    if (ed.querySelector('ol')) {
      const plain = new Map<Element, boolean>(), place = new Map<Element, number>();
      for (const [li, n] of listNumbers(ed).shown) {
        const l = li.parentElement as HTMLElement;
        if (!plain.has(l)) { plain.set(l, l.tagName === 'OL' && !l.dataset.lvt && !l.querySelector(':scope > li > li')); let k = Number(l.getAttribute('start')) || 1; for (const q of l.children) if (q.tagName === 'LI') place.set(q, k++); }
        /* (as the browser would number it anyway) */
        if (plain.get(l) && !(li as HTMLElement).style.listStyleType && n === `${place.get(li)}.`) continue;
        want.set(li, `${n}\u00a0\u00a0`);
      }
      /* (an item with only a list in it has no number of its own, in the file either) */
      for (const li of ed.querySelectorAll<HTMLElement>('ol > li, ol li > li')) if (held(li) && li.style.listStyleType !== 'none') want.set(li, '');
    }
    for (const li of ed.querySelectorAll(`[${MARK}]`)) if (!want.has(li)) li.removeAttribute(MARK);
    for (const [li, n] of want) if (li.getAttribute(MARK) !== n) li.setAttribute(MARK, n);
  };
  /* a letter typed into words that stay words changes no number */
  const letter = (m: MutationRecord) => m.type === 'characterData' && !!m.oldValue?.trim() && !!(m.target as CharacterData).data.trim();
  draw(); new MutationObserver(all => { if (ed.isConnected && !all.every(letter)) draw(); }).observe(ed, { childList: true, subtree: true, attributes: true, characterData: true, characterDataOldValue: true, attributeFilter: ['start', 'style', 'data-lvt', 'data-rs'] });
}
