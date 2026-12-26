// The differences of two versions of a Word document as tracked changes in the older one: open it in Word or PDFBrick and
// accept or reject each. Paragraphs, items and cells are paired first, then the words inside them; what cannot be marked
// (a picture that changed, say) is counted and said, with where it is: notes, headers, pictures, links, formatting.
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { HF_KEYS, type HFSet } from '../draw/model';
import { changeOffice, wordBlocks, type Block, type Change } from './changes';
import { bodyBlocks, parasIn, plainText } from './docx-keep';
import { kidsOf, make, nameOf } from './docx-inline';
import { docxToHtml, type ImportedDoc } from './docx-io';
import { same } from './pairs';

type File = { name: string; bytes: Uint8Array };
const say = (b: Block) => `${b.kind}|${b.text ?? b.items?.join('\n') ?? b.rows?.map(r => r.join('\t')).join('\n') ?? ''}`;
const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/* a text's words, each with how often it stands there: counted once for each block, as two documents that have little in
   common are compared block by block */
type Count = { all: number; of: Map<string, number> };
const tally = (s: string): Count => { const of = new Map<string, number>(), l = wordsOf(s); for (const w of l) of.set(w, (of.get(w) ?? 0) + 1); return { all: l.length, of }; };
const count = (b: Block) => tally(say(b).replace(/^[^|]*\|/, ''));
/** How alike two texts are, 0 to 1, by the words they share. */
function alike(a: Count, b: Count): number { if (!a.all && !b.all) return 1; if (2 * Math.min(a.all, b.all) < 0.4 * (a.all + b.all)) return 0; let n = 0; for (const [w, k] of a.of) n += Math.min(k, b.of.get(w) ?? 0); return (2 * n) / (a.all + b.all); }

/** The entries of two lists that go together, in order: the same ones, then between two of those each old one with the first
 *  new one much like it. */
function pairUp(a: string[], b: string[], fits: (i: number, j: number) => boolean = () => true): [number, number][] {
  const out: [number, number][] = []; let i = 0, j = 0;
  for (const [p, q] of [...same(a, b), [a.length, b.length] as [number, number]]) {
    const N = b.slice(j, q).map(tally), reach = Math.max(60, Math.floor(400_000 / Math.max(1, p - i))); let k = 0;
    for (let x = i; x < p; x++) { const mine = tally(a[x]), m = N.findIndex((c, y) => y >= k && y < k + reach && fits(x, j + y) && alike(mine, c) >= 0.4); if (m >= 0) { out.push([x, j + m]); k = m + 1; } }
    if (p < a.length && q < b.length) out.push([p, q]); i = p + 1; j = q + 1;
  }
  return out;
}

// ---------------------------------------------------------------- rows and items put in or taken out
/** What becomes of a table's rows or a list's items: kept (with the new one's number), put in, taken out. */
type Step = { do: 'keep'; now: number } | { do: 'in' } | { do: 'out' };
/** Marks rows and items put in or taken out in the file itself, so the rest of the table or list stays as Word wrote it
 *  (its merged cells, its look, its levels). `mark` gives the steps, or nothing when that block cannot be done so. */
function marker(old: Uint8Array, now: Uint8Array) {
  const PART = 'word/document.xml', z = { ...safeUnzip(old) }, n = safeUnzip(now);
  const before = z[PART] ? bodyBlocks(strFromU8(z[PART])) : [], parts = [...before], news = n[PART] ? bodyBlocks(strFromU8(n[PART])) : [];
  const key = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, ''), kid = (x: string | undefined, name: string) => (x ? kidsOf(x).find(k => nameOf(k) === name) : undefined);
  const attrs = () => `w:id="${id++}" w:author="PDFBrick" w:date="${when}"`, when = new Date().toISOString().replace(/\.\d+Z$/, 'Z'); let id = 950_000, done = 0;
  const cells = (tr: string) => kidsOf(tr).filter(k => nameOf(k) === 'w:tc'), rows = (t: string) => kidsOf(t).filter(k => nameOf(k) === 'w:tr');
  /* the block's place in the file, found by its words; nothing when it is not one place only */
  const find = (l: string[], b: Block): number => {
    const fits = (i: number) => {
      if (b.rows) { if (nameOf(l[i]) !== 'w:tbl') return false; const r = rows(l[i]); return r.length === b.rows.length && r.every((tr, k) => { const c = cells(tr); return c.length === b.rows![k].length && c.every((tc, m) => key(plainText(tc)) === key(b.rows![k][m])); }); }
      return !!b.items?.length && b.items.every((s, k) => nameOf(l[i + k] ?? '') === 'w:p' && key(plainText(l[i + k])) === key(s));
    };
    const at = l.flatMap((_x, i) => (fits(i) ? [i] : [])); return at.length === 1 ? at[0] : -1;
  };
  /* a paragraph's own end marked, or accepting or rejecting would leave an empty one behind */
  const end = (p: string, kind: 'ins' | 'del'): string | undefined => {
    const pr = kid(p, 'w:pPr') ?? '<w:pPr/>', r = kid(pr, 'w:rPr') ?? '<w:rPr/>', l = kidsOf(pr).filter(k => nameOf(k) !== 'w:rPr' && !(kind === 'ins' && nameOf(k) === 'w:pPrChange')), at = l.findIndex(k => nameOf(k) === 'w:pPrChange');
    if (l.some(k => nameOf(k) === 'w:sectPr')) return undefined;
    l.splice(at < 0 ? l.length : at, 0, make(r, [`<w:${kind} ${attrs()}/>`, ...kidsOf(r).filter(k => !/^w:(ins|del|moveFrom|moveTo|rPrChange)$/.test(nameOf(k)))])); return make(pr, l);
  };
  const out = (p: string): string | undefined => {
    const pr = end(p, 'del'), l = kidsOf(p).filter(k => nameOf(k) !== 'w:pPr'); if (!pr) return undefined;
    /* (a field, a picture or a link in it: left to the marking of whole blocks) */
    if (l.some(k => !/^w:(r|del|bookmarkStart|bookmarkEnd|proofErr)$/.test(nameOf(k)) || (nameOf(k) === 'w:r' && kidsOf(k).some(x => !/^w:(rPr|t|tab|br|cr|noBreakHyphen|softHyphen|lastRenderedPageBreak)$/.test(nameOf(x)))))) return undefined;
    return make(p, [pr, ...l.map(k => (nameOf(k) === 'w:r' ? `<w:del ${attrs()}>${k.replace(/<w:t(?=[\s>/])/g, '<w:delText').replace(/<\/w:t>/g, '</w:delText>')}</w:del>` : k))]);
  };
  /* a new paragraph like one that is there: its settings, and the letters of its longest run */
  const like = (p: string, text: string): string | undefined => {
    const pr = end(p, 'ins'), run = kidsOf(p).filter(k => nameOf(k) === 'w:r').sort((a, b) => plainText(b).length - plainText(a).length)[0], r = kid(run, 'w:rPr'); if (!pr) return undefined;
    const rp = r ? make(r, kidsOf(r).filter(k => !/^w:(rPrChange|vanish)$/.test(nameOf(k)))) : '', esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<w:p>${pr}${text ? `<w:ins ${attrs()}><w:r>${rp}<w:t xml:space="preserve">${esc}</w:t></w:r></w:ins>` : ''}</w:p>`;
  };
  const spans = (tr: string) => cells(tr).map(c => /\bw:val="(\d+)"/.exec(kid(kid(c, 'w:tcPr'), 'w:gridSpan') ?? '')?.[1] ?? '1').join();
  const rowEnd = (tr: string, kind: 'ins' | 'del') => { const pr = kid(tr, 'w:trPr') ?? '<w:trPr/>', l = kidsOf(pr).filter(k => !/^w:(ins|del|trPrChange)$/.test(nameOf(k)) && !(kind === 'ins' && nameOf(k) === 'w:tblHeader')); return make(pr, [...l, `<w:${kind} ${attrs()}/>`]); };
  const rowOut = (tr: string): string | undefined => {
    let ok = true; const kids = kidsOf(tr).filter(k => nameOf(k) !== 'w:trPr').map(c => (nameOf(c) === 'w:tc' ? make(c, kidsOf(c).map(k => { if (nameOf(k) === 'w:tcPr') return k; const p = nameOf(k) === 'w:p' ? out(k) : undefined; if (!p) ok = false; return p ?? k; })) : c));
    const own = kids.filter(k => nameOf(k) === 'w:tblPrEx'); return ok ? make(tr, [...own, rowEnd(tr, 'del'), ...kids.filter(k => !own.includes(k))]) : undefined;
  };
  const rowIn = (tr: string, texts: string[]): string | undefined => {
    const l = cells(tr).map((c, i) => { const p = kidsOf(c).find(k => nameOf(k) === 'w:p'), ps = p ? texts[i].split('\n').map(s => like(p, s)) : [undefined]; return ps.every(Boolean) ? `<w:tc>${kid(c, 'w:tcPr') ?? ''}${ps.join('')}</w:tc>` : undefined; });
    return l.every(Boolean) ? `<w:tr>${rowEnd(tr, 'ins')}${l.join('')}</w:tr>` : undefined;
  };
  const level = (p: string) => { const s = kid(kid(kid(p, 'w:pPr'), 'w:numPr'), 'w:ilvl'); return s && /\bw:val="(\d+)"/.exec(s)?.[1]; };
  const near = (l: string[], at: number, ok: (x: string) => boolean) => l.map((x, i) => [x, Math.abs(i + 0.5 - at)] as const).filter(([x]) => ok(x)).sort((a, b) => a[1] - b[1])[0]?.[0];
  return {
    get done() { return done; },
    mark(a: Block, b: Block): Step[] | undefined {
      const A = a.rows?.map(r => r.join('\t')) ?? a.items!, B = b.rows?.map(r => r.join('\t')) ?? b.items!, i = find(before, a), j = find(news, b);
      if (i < 0 || j < 0 || (a.rows && /<w:vMerge\b/.test(before[i] + news[j]))) return undefined;
      const own = a.rows ? rows(before[i]) : before.slice(i, i + A.length), other = b.rows ? rows(news[j]) : news.slice(j, j + B.length);
      const pairs = pairUp(A, B, (x, y) => !a.rows || spans(own[x]) === spans(other[y])).filter(([x, y]) => !a.rows || spans(own[x]) === spans(other[y])); if (!pairs.length) return undefined;
      const steps: Step[] = [], xml: (string | undefined)[] = []; let p = 0, q = 0, n = 0;
      for (const [x, y] of [...pairs, [A.length, B.length]]) {
        for (; p < x; p++, n++) { steps.push({ do: 'out' }); xml.push(a.rows ? rowOut(own[p]) : out(own[p])); }
        for (; q < y; q++, n++) {
          steps.push({ do: 'in' });
          if (a.rows) { const r = near(own, p, t => spans(t) === spans(other[q]) && !/<w:tblHeader\b/.test(t)) ?? near(own, p, t => spans(t) === spans(other[q])); xml.push(r && rowIn(r, b.rows![q])); }
          else { const v = level(other[q]), r = near(own, p, t => level(t) === v), base = r ?? near(own, p, t => !!level(t)); xml.push(base && (r || v) ? like(r ?? base.replace(/(<w:ilvl\b[^>]*\bw:val=")\d+/, `$1${v}`), flat(b.items![q])) : undefined); }
        }
        if (x < A.length) { steps.push({ do: 'keep', now: y }); xml.push(own[x]); } p = x + 1; q = y + 1;
      }
      if (xml.some(x => !x)) return undefined;
      if (a.rows) { let k = 0; const l = kidsOf(before[i]), first = l.findIndex(x => nameOf(x) === 'w:tr'); for (const x of l) if (nameOf(x) === 'w:tr') k++; if (l.slice(first, first + k).some(x => nameOf(x) !== 'w:tr')) return undefined; parts[i] = make(before[i], [...l.slice(0, first), ...(xml as string[]), ...l.slice(first + k)]); }
      else { parts[i] = xml.join(''); for (let k = 1; k < A.length; k++) parts[i + k] = ''; }
      done += n; return steps;
    },
    bytes() { const x = strFromU8(z[PART]); return zipSync({ ...z, [PART]: strToU8(x.replace(/(<w:body\b[^>]*>)[\s\S]*(<\/w:body>)/, (_m, o: string, c: string) => o + parts.join('') + c)) }); },
  };
}

const INSERT = /^(paragraph|title|subtitle|quote|bullets|numbers|table|heading [1-3])$/, flat = (s: string) => s.replace(/\s*[\r\n]+\s*/g, ' ');
/** The changes that make the old document say what the new one says, and how many could not be written as one. `rows`: marks
 *  rows and items put in or taken out, and says what became of each. */
export function changesBetween(old: Block[], now: Block[], rows: (a: Block, b: Block) => Step[] | undefined = () => undefined): { list: Change[]; left: number } {
  const list: Change[] = []; let left = 0;
  const insert = (after: number, b: Block) => { const kind = /^heading [4-9]$/.test(b.kind) ? 'heading 3' : b.kind; if (!INSERT.test(kind)) { if (b.text !== '' || !/paragraph/.test(kind)) left++; return; } if (kind === 'bullets' || kind === 'numbers') { if (b.items!.length) list.push({ do: 'insert', after, kind, items: b.items!.map(flat) }); } else if (kind === 'table') { const n = Math.max(...b.rows!.map(r => r.length)); list.push({ do: 'insert', after, kind, rows: b.rows!.map(r => [...r.map(flat), ...Array<string>(n - r.length).fill('')]) }); } else if (b.text?.trim()) list.push({ do: 'insert', after, kind, text: flat(b.text) }); };
  const change = (a: Block, b: Block) => {
    /* (a list of points made a numbered one, or the other way) */
    if (a.items && b.items && a.kind !== b.kind) left++;
    const steps = (a.items && b.items && a.items.length !== b.items.length) || (a.rows && b.rows && a.rows.length !== b.rows.length) ? rows(a, b) : undefined;
    if (steps) {
      /* (as it stands in the file now: what is taken out or put in reads the same on both sides) */
      let x = 0; const was = steps.map(s => (s.do === 'in' ? null : x++)), pick = <T,>(l: T[], m: T[], none: T): [T[], T[]] => [steps.map((s, i) => (s.do === 'keep' ? l[was[i]!] : none)), steps.map(s => (s.do === 'keep' ? m[s.now] : none))];
      if (a.items) { const [p, q] = pick(a.items, b.items!, ''); change({ ...a, items: p }, { ...a, items: q }); } else { const [p, q] = pick(a.rows!, b.rows!, [] as string[]); change({ ...a, rows: p }, { ...a, rows: q }); }
      return;
    }
    if (a.items && b.items && a.items.length === b.items.length) { a.items.forEach((s, i) => { if (flat(s) !== flat(b.items![i])) list.push({ do: 'set_text', block: a.block, item: i + 1, text: flat(b.items![i]) }); }); return; }
    if (a.rows && b.rows && a.rows.length === b.rows.length && a.rows.every((r, i) => r.length === b.rows![i].length)) { a.rows.forEach((r, i) => r.forEach((s, j) => { if (flat(s) !== flat(b.rows![i][j])) list.push({ do: 'set_text', block: a.block, row: i + 1, column: j + 1, text: s.split('\n').length === b.rows![i][j].split('\n').length ? b.rows![i][j] : flat(b.rows![i][j]) }); })); return; }
    if (a.text !== undefined && b.text !== undefined) { if (a.kind !== b.kind) left++; if (flat(a.text) !== flat(b.text)) list.push({ do: 'set_text', block: a.block, text: flat(b.text) }); return; }
    /* (all of it taken out and put in new: accepted, a table loses its merged cells and look, a list its levels) */
    if (a.items || a.rows) left++;
    gone(a); insert(a.block, b);
  };
  const gone = (a: Block) => { if (a.text === undefined && !a.items && !a.rows) { left++; return; } if (a.text === '') return; list.push({ do: 'delete', block: a.block }); };
  const pairs = [...same(old.map(say), now.map(say)), [old.length, now.length] as [number, number]]; let i = 0, j = 0;
  for (const [p, q] of pairs) {
    /* between two that are the same: each old one goes with the first new one of its kind that is much like it */
    const N = now.slice(j, q), counts = N.map(count); let k = 0;
    /* (thousands against thousands with nothing in common: looked for near by only, or it would take minutes) */
    const reach = Math.max(60, Math.floor(400_000 / Math.max(1, p - i)));
    for (const a of old.slice(i, p)) {
      const mine = count(a);
      const m = N.findIndex((b, x) => x >= k && x < k + reach && (a.items ? !!b.items : a.rows ? !!b.rows : a.text !== undefined && b.text !== undefined) && (a.kind === b.kind || a.text !== undefined) && alike(mine, counts[x]) >= 0.4);
      if (m < 0) { gone(a); continue; } for (; k < m; k++) insert(a.block - 1, N[k]); change(a, N[m]); k = m + 1;
    }
    const after = p > 0 ? old[p - 1].block : 0; for (; k < N.length; k++) insert(after, N[k]); i = p + 1; j = q + 1;
  }
  return { list, left };
}

// ---------------------------------------------------------------- what differs beside the words
/** Where differences are that could not be marked, and how many. */
export type Place = 'text' | 'notes' | 'headers and footers' | 'pictures' | 'links' | 'formatting' | 'comments' | 'page setup' | 'check boxes' | 'fields' | 'hidden text' | 'phonetic guides' | 'empty paragraphs' | 'tracked changes';
interface Word { w: string; look: string; link: string }
const LEAF = 'p,h1,h2,h3,h4,h5,h6,li,td,th', leaves = (d: Element) => [...d.querySelectorAll<HTMLElement>(LEAF)].filter(e => !(e.tagName === 'LI' ? e.querySelector(':scope > p') : /^T[DH]$/.test(e.tagName) && e.querySelector(LEAF)) && !e.closest('[data-toc]'));
/** A paragraph's words, each with how its letters look and where it links to. */
function words(p: HTMLElement): Word[] {
  const out: Word[] = []; let open = false;
  const walk = (n: Node) => {
    if (n.nodeType === 1) { const e = n as HTMLElement; if (e !== p && (e.matches('del[data-rev],[data-field],[data-fn]') || /^(UL|OL|TABLE)$/.test(e.tagName))) return; if (e.tagName === 'BR') open = false; n.childNodes.forEach(walk); return; }
    if (n.nodeType !== 3 || !(n as Text).data) return;
    const got: Record<string, string> = {}, lines = new Set<string>(); let link = '';
    for (let e = n.parentElement; e; e = e === p ? null : e.parentElement) {
      if (e.tagName === 'A') link ||= e.getAttribute('href') ?? ''; if (e.matches('ins[data-rev]')) continue;
      const st = e.style, t = e.tagName, put = (k: string, v: string) => { if (v && got[k] === undefined) got[k] = v; };
      put('b', st.fontWeight ? String(parseInt(st.fontWeight) >= 600 || st.fontWeight === 'bold') : /^(B|STRONG)$/.test(t) ? 'true' : ''); put('i', st.fontStyle || (/^(I|EM)$/.test(t) ? 'italic' : ''));
      put('at', st.verticalAlign || (/^SU[PB]$/.test(t) ? t : '')); put('c', st.color); put('hl', e === p ? '' : st.backgroundColor); put('z', st.fontSize); put('f', st.fontFamily.split(',')[0].replace(/["']/g, '')); put('up', st.textTransform || st.fontVariantCaps);
      for (const l of `${st.textDecorationLine} ${st.textDecoration}`.match(/underline|line-through/g) ?? []) lines.add(l); if (t === 'U') lines.add('underline'); if (/^(S|STRIKE)$/.test(t)) lines.add('line-through');
    }
    if (got.b === 'false') delete got.b; if (got.i === 'normal') delete got.i;
    const look = Object.keys(got).sort().map(k => `${k}:${got[k]}`).join() + [...lines].sort().join();
    for (const bit of (n as Text).data.split(/([\s\u00a0]+)/)) { if (!bit) continue; if (/^[\s\u00a0]/.test(bit)) { open = false; continue; } const last = out[out.length - 1]; if (!open) out.push({ w: bit, look, link }); else { last.w += bit; if (last.look !== look) last.look += `/${look}`; if (last.link !== link) last.link += ` ${link}`; } open = true; }
  };
  walk(p); return out;
}
/** What the words do not tell: how many notes, headers and footers, pictures, links and so on are not the same. */
function beside(a: ImportedDoc, b: ImportedDoc): Partial<Record<Place, number>> {
  const n: Partial<Record<Place, number>> = {}, add = (k: Place, v: number) => { if (v > 0) n[k] = (n[k] ?? 0) + v; };
  const body = (h: string) => new DOMParser().parseFromString(`<body>${h}</body>`, 'text/html').body, [A, B] = [body(a.html), body(b.html)];
  /* those with no fellow in the other, the greater number of the two */
  const odd = (p: string[], q: string[]) => { const k = same(p, q).length; return Math.max(p.length, q.length) - k; };
  const pics = (d: Element) => [...d.querySelectorAll('img')].filter(e => !e.closest('del[data-rev]')).map(e => [e.getAttribute('src'), e.getAttribute('width'), e.style.width, e.style.height, e.getAttribute('alt')].join('|'));
  const all = (h: string) => { const d = body(h); return JSON.stringify([leaves(d).map(words), pics(d), [...d.querySelectorAll('[data-field]')].map(e => (e as HTMLElement).dataset.field)]); };
  /* (a note taken out goes with its mark in the text, which is told there) */
  const notes = (d: ImportedDoc) => (d.page.notes ?? []).map(x => all(x.html)), [na, nb] = [notes(a), notes(b)]; add('notes', nb.length - same(na, nb).length);
  const sets = (d: ImportedDoc): HFSet[] => [d.page.hf ?? {}, ...Object.values(d.page.sects ?? {}).map(s => s.hf ?? {})], [ha, hb] = [sets(a), sets(b)];
  for (let i = 0; i < Math.max(ha.length, hb.length); i++) for (const k of HF_KEYS) { const [p, q] = [ha[i]?.[k]?.html ?? '', hb[i]?.[k]?.html ?? '']; if (p !== q && all(p) !== all(q)) add('headers and footers', 1); }
  add('pictures', odd(pics(A), pics(B)));
  const comments = (d: ImportedDoc) => (d.page.comments ?? []).map(c => `${c.author}|${body(c.html).textContent}|${!!c.done}`); add('comments', odd(comments(a), comments(b)));
  const setup = ({ page: { w, h, margin, sides, pageStart, pageFmt, sects } }: ImportedDoc) => JSON.stringify([w, h, margin, sides, pageStart, pageFmt, Object.values(sects ?? {}).map(s => [s.margins, s.start, s.fmt])]); add('page setup', setup(a) === setup(b) ? 0 : 1);
  const la = leaves(A), lb = leaves(B), wa = la.map(words), wb = lb.map(words), text = (l: Word[][]) => l.map(w => w.map(x => x.w).join(' '));
  const kind = (e: HTMLElement) => `${e.tagName} ${e.dataset.style ?? ''}`, holder = (e: HTMLElement) => { let k = 0; for (let x = e.parentElement; x; x = x.parentElement) if (/^(UL|OL)$/.test(x.tagName)) k++; return k; };
  const shape = (e: HTMLElement) => { const c = e.closest<HTMLElement>('td,th'); return [e.dataset.break, e.dataset.pstyle, e.closest('[dir]')?.getAttribute('dir'), e.style.textAlign, e.style.marginLeft, e.style.textIndent, e.style.marginTop, e.style.marginBottom, e.style.lineHeight, holder(e), c?.style.backgroundColor, c?.style.verticalAlign].map(x => x ?? '').join('|'); };
  for (const [i, j] of pairUp(text(wa), text(wb))) {
    if (!wa[i].length || !wb[j].length || (kind(la[i]) !== kind(lb[j]) && la[i].parentElement === A)) continue;
    let links = 0, looks = shape(la[i]) === shape(lb[j]) && kind(la[i]) === kind(lb[j]) ? 0 : 1;
    for (const [x, y] of same(wa[i].map(w => w.w), wb[j].map(w => w.w))) { const p = wa[i][x], q = wb[j][y]; if (p.link !== q.link) links = 1; else if (p.look !== q.look) looks = 1; }
    add('links', links); add('formatting', looks);
  }
  return n;
}

/** What Write does not show, or shows without telling: counted from the files themselves. */
function unseen(a: Uint8Array, b: Uint8Array): Partial<Record<Place, number>> {
  const n: Partial<Record<Place, number>> = {}, read = (f: Uint8Array) => strFromU8(safeUnzip(f)['word/document.xml'] ?? new Uint8Array()), [x, y] = [read(a), read(b)], tags = (s: string, re: RegExp) => [...s.matchAll(re)].map(m => m[0].replace(/\s(?:w:rsid\w*|w:id|w:date|r:id)="[^"]*"/g, ''));
  const add = (k: Place, p: string[], q: string[]) => { const v = Math.max(p.length, q.length) - same(p, q).length; if (v) n[k] = (n[k] ?? 0) + v; };
  const sects = (s: string) => tags(s.replace(/<w:sectPrChange\b[\s\S]*?<\/w:sectPrChange>/g, ''), /<w:sectPr\b[^>]*?(?:\/>|>[\s\S]*?<\/w:sectPr>)/g).map(t => (t.match(/<w:(?:type|pgSz|pgMar|pgBorders|lnNumType|pgNumType|cols|col|vAlign|titlePg|top|left|bottom|right)\b[^>]*>/g) ?? []).join('')); add('page setup', sects(x), sects(y));
  /* (other people's tracked changes: their words, whoever made them) */
  const said = (s: string) => [...s.matchAll(/<w:(ins|del)\s[^>]*[^/]>([\s\S]*?)<\/w:\1>/g)].map(m => `${m[1]}|${[...m[2].matchAll(/<w:(?:t|delText)\b[^>]*>([^<]*)</g)].map(t => t[1]).join('')}`).filter(t => t.length > 4); add('tracked changes', said(x), said(y));
  const [p, q] = [parasIn(x), parasIn(y)], void0 = (l: string[]) => l.filter(s => !/<w:(?:t|delText|drawing|pict|object|sym|sectPr|instrText|fldSimple)\b|<m:/.test(s)); { const v = Math.abs(void0(p).length - void0(q).length); if (v) n['empty paragraphs'] = v; }
  const box = /[\u2610-\u2612]/g, text = (l: string[]) => l.map(s => plainText(s.replace(/<w:rt>[\s\S]*?<\/w:rt>/g, '')).replace(box, '\u2610').trim());
  const facts = (s: string): [Place, string][] => [
    ['check boxes', [...tags(s, /<w14:checked\b[^>]*>|<w:(?:checked|default)\b[^>]*>/g), ...(plainText(s).match(box) ?? [])].join()],
    ['fields', [...s.matchAll(/<w:instrText\b[^>]*>([^<]*)<|<w:fldSimple\b[^>]*\sw:instr="([^"]*)"/g)].map(m => m[1] ?? m[2]).join('').replace(/\s+/g, ' ').replace(/\b(?:HYPERLINK|TOC|PAGEREF)\b.*/, '').trim()],
    ['hidden text', [...s.matchAll(/<w:r\b(?:(?!<\/w:r>)[\s\S])*?<w:vanish\b(?![^>]*w:val="(?:0|false|off)")(?:(?!<\/w:r>)[\s\S])*<\/w:r>/g)].map(m => (m[0].match(/<w:t\b[^>]*>([^<]*)/g) ?? []).join('')).join('')],
    ['phonetic guides', (s.match(/<w:rt>[\s\S]*?<\/w:rt>/g) ?? []).map(plainText).join()],
    ['formatting', (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(s)?.[0].match(/<w:(?:pBdr|tabs)>[\s\S]*?<\/w:(?:pBdr|tabs)>|<w:framePr\b[^>]*>/g) ?? []).join('')],
  ];
  for (const [i, j] of pairUp(text(p), text(q))) { if (i >= p.length || j >= q.length || p[i] === q[j]) continue; const g = facts(q[j]); facts(p[i]).forEach(([k, v], m) => { if (v !== g[m][1]) n[k] = (n[k] ?? 0) + 1; }); }
  return n;
}

/** What differs between two versions beside the words, by where it is: what a list of changes to the text cannot carry. */
export function besideWords(old: Uint8Array, now: Uint8Array): Partial<Record<Place, number>> {
  const where = beside(docxToHtml(old), docxToHtml(now));
  for (const [k, v] of Object.entries(unseen(old, now)) as [Place, number][]) where[k] = k === 'page setup' ? Math.max(where[k] ?? 0, v) : (where[k] ?? 0) + v;
  return where;
}

/** The older document with the differences marked; `bytes` is null when there are none that could be. `left`: how many
 *  could not be marked, `where` they are. */
export async function redline(old: File, now: File): Promise<{ bytes: Uint8Array | null; marked: number; left: number; where?: Partial<Record<Place, number>> }> {
  const A = await wordBlocks(old), B = await wordBlocks(now), m = marker(old.bytes, now.bytes), steps = new Map<number, number>(); let from = old, own = 0;
  let { list, left } = changesBetween(A, B, (a, b) => { const s = m.mark(a, b); if (s) steps.set(a.block, s.length); return s; });
  if (m.done) {
    const next = { name: old.name, bytes: m.bytes() }, C = await wordBlocks(next);
    /* (read again, every block is where it was: else those tables and lists are marked whole) */
    if (C.length === A.length && [...steps].every(([k, n]) => (C[k - 1].rows ?? C[k - 1].items)?.length === n)) { from = next; own = m.done; } else ({ list, left } = changesBetween(A, B));
  }
  /* (one that cannot be marked, a paragraph that is a field say, is left as it was: the others still are) */
  let not = 0; const r = list.length ? await changeOffice(from, list, { track: true, author: 'PDFBrick', leave: () => { not++; } }) : null, some = list.length - not;
  const where = beside(docxToHtml(old.bytes), docxToHtml(now.bytes)), text = left + not; if (text) where.text = (where.text ?? 0) + text;
  /* (page setup is one difference however it was seen) */
  for (const [k, v] of Object.entries(unseen(old.bytes, now.bytes)) as [Place, number][]) where[k] = k === 'page setup' ? Math.max(where[k] ?? 0, v) : (where[k] ?? 0) + v;
  const rest = Object.values(where).reduce((n, v) => n + v, 0);
  return { bytes: some ? r!.bytes! : own ? from.bytes : null, marked: some + own, left: rest, ...(rest ? { where } : {}) };
}
