// A paragraph changed here keeps what was not changed in it as Word wrote it. Write shows less of a paragraph than Word
// holds: a field Word works out (a mail merge name, a sum), a form control's lock and the values behind its choices, a
// picture's description, a link's tip, letters set apart or raised. The paragraph as PDFBrick writes it when nothing is
// changed is compared, piece by piece, with the one written now: what is the same on both sides of the change goes back
// as the original's own XML, and the change itself keeps what Write does not show of the letters it was made in.
import { childrenOf, graphemes, splitRun } from './docx-keep';
import { answered, boxMark } from './docx-forms';

export const nameOf = (el: string) => /^<([\w-]+:[\w-]+)/.exec(el)?.[1] ?? '';
const open = (el: string) => /^<[^>]*>/.exec(el)![0];
const inside = (el: string) => (/\/>$/.test(open(el)) ? '' : el.slice(open(el).length, el.lastIndexOf('</')));
export const kidsOf = (el: string) => childrenOf(inside(el));
export const make = (el: string, kids: string[]) => `${open(el).replace(/\s*\/>$/, '>')}${kids.join('')}</${nameOf(el)}>`;

/** One piece of a paragraph: a run, a field with all its runs, a control, a link… and the words it shows. */
interface Piece { xml: string; text: string; kind: string; /** what it is compared by, when not its XML */ key?: string }
const MARKS = /^w:(bookmarkStart|bookmarkEnd|proofErr|permStart|permEnd|lastRenderedPageBreak)$/;
/* (a page number shows whatever page it was last on: the same piece whatever it says) */
const shows = (f: string, words: (x: string) => string) => (/<w:instrText\b[^>]*>\s*(?:PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(f) ? '\uE000' : words(f));
function pieces(p: string, words: (x: string) => string): Piece[] {
  const out: Piece[] = []; let field = '', depth = 0;
  for (const k of kidsOf(p)) {
    const n = nameOf(k); if (n === 'w:pPr' || MARKS.test(n)) continue;
    const t = n === 'w:r' ? /<w:fldChar\b[^>]*\bw:fldCharType="(\w+)"/.exec(k)?.[1] : undefined;
    if (t === 'begin') depth++;
    if (depth) { field += k; if (t === 'end' && !--depth) { out.push({ xml: field, text: shows(field, words), kind: 'field' }); field = ''; } continue; }
    out.push({ xml: k, text: words(k), kind: n });
  }
  if (field) out.push({ xml: field, text: words(field), kind: 'field' });
  return out;
}
/* put back another way (text boxes, drawings not shown, hidden text) */
const OWN = /<w:(?:vanish|txbxContent|object|pict)\b|<(?:mc:AlternateContent|wp:anchor|w14:contentPart)\b/;

/* settings of letters Write neither shows nor changes, and where they go among the others */
const UNSEEN = /^(?:w:(?:spacing|w|kern|position|bdr|effect|em|fitText|snapToGrid|outline|shadow|emboss|imprint|eastAsianLayout|specVanish)|w14:\w+)$/;
const RPR = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'].map(n => `w:${n}`);
/* in the order Word's format sets */
const settings = (kids: string[]) => { const at = (k: string) => { const i = RPR.indexOf(nameOf(k)); return i < 0 ? RPR.length : i; }; return `<w:rPr>${kids.map((k, i) => [k, i] as const).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([k]) => k).join('')}</w:rPr>`; };
/* the settings that a style or the theme may say in a run's place */
const SAID = ['w:rFonts', 'w:color', 'w:sz', 'w:szCs'];
const prOf = (run: string) => { const k = kidsOf(run)[0]; return k && nameOf(k) === 'w:rPr' ? k : undefined; };
/** A run written here with what Write does not show of the original run's letters. */
function lettersBack(made: string, orig: string): string {
  const was = prOf(orig); if (!was || nameOf(made) !== 'w:r') return made;
  const now = prOf(made), own = now ? kidsOf(now) : [], u = kidsOf(was).find(k => nameOf(k) === 'w:u');
  const add = kidsOf(was).filter(k => UNSEEN.test(nameOf(k)) && !own.some(x => nameOf(x) === nameOf(k)));
  /* (an underline still there keeps its own kind and colour) */
  const all = [...own.map(k => (nameOf(k) === 'w:u' && u && !/w:val="none"/.test(u) ? u : k)), ...add];
  if (!all.length) return made;
  return make(made, [settings(all), ...kidsOf(made).filter(k => k !== now)]);
}
/** The change itself: a control keeps its settings, a link its tip, a run its letters. */
function middleBack(made: Piece[], was: Piece[], orig: Piece[]): string[] {
  /* (as many fields as before: each is the one in its place, whatever words changed round it) */
  const at = (l: Piece[]) => l.filter(p => p.kind === 'w:sdt'), ms = at(made), os = at(orig), field = new Map(ms.length === os.length ? ms.map((m, i) => [m, os[i]] as const) : []), before = at(was), content = (p?: Piece) => (p ? kidsOf(p.xml).find(k => nameOf(k) === 'w:sdtContent') : undefined);
  const pairs = made.length === orig.length && made.every((m, i) => m.kind === orig[i].kind), runs = orig.filter(o => o.kind === 'w:r');
  const look = (r: Piece) => kidsOf(prOf(r.xml) ?? '<w:rPr/>').filter(k => UNSEEN.test(nameOf(k))).join('');
  const one = runs.length && runs.every(r => look(r) === look(runs[0])) ? runs[0] : undefined;
  /* what a run was written with before anything changed, and what Word had it with: a setting the change left alone is
     Word's own (a colour of the theme, the style's font), or none */
  const run = (l: Piece[], at: number) => { let n = 0; for (const p of l) { if (p.kind === 'w:r' && n <= at && at < n + p.text.length) return p; n += p.text.length; } return undefined; };
  const kept = (x: string): string => {
    if (nameOf(x) !== 'w:r') return x; const now = prOf(x); if (!now) return x;
    let n = 0; const look = (p: string) => SAID.map(k => kidsOf(p).find(q => nameOf(q) === k) ?? '').join('');
    for (const w of was) {
      const o = w.kind === 'w:r' && w.text ? run(orig, n) : undefined; n += w.text.length; if (!o) continue;
      const wp = prOf(w.xml) ?? '<w:rPr/>', op = prOf(o.xml) ?? '<w:rPr/>'; if (look(wp) !== look(now)) continue;
      const all = [...kidsOf(now).filter(k => !SAID.includes(nameOf(k))), ...kidsOf(op).filter(k => SAID.includes(nameOf(k)))];
      return make(x, [...(all.length ? [settings(all)] : []), ...kidsOf(x).filter(k => k !== now)]);
    }
    return x;
  };
  return made.map((m, i) => {
    const o = pairs ? orig[i] : m.kind === 'w:r' ? one : field.get(m);
    if (!o) return kept(m.xml);
    if (m.kind === 'w:r') {
      /* (only its words changed, not how they look: the original run's own settings, exactly) */
      const w = pairs && was.length === made.length ? was[i] : undefined, pr = prOf(o.xml);
      if (w?.kind === 'w:r' && prOf(w.xml) === prOf(m.xml) && !OWN.test(o.xml)) return make(m.xml, [...(pr ? [settings(kidsOf(pr))] : []), ...kidsOf(m.xml).filter(k => nameOf(k) !== 'w:rPr')]);
      return lettersBack(kept(m.xml), o.xml);
    }
    if (m.kind === 'w:sdt') {
      const kid = (x: string, n: string) => kidsOf(x).find(k => nameOf(k) === n), pr = kid(o.xml, 'w:sdtPr'), end = kid(o.xml, 'w:sdtEndPr'), now = kid(m.xml, 'w:sdtContent'), was2 = kid(o.xml, 'w:sdtContent'); if (!pr || !now) return m.xml;
      if (m.text === o.text) return make(m.xml, [pr, ...(end ? [end] : []), was2 && before.length === ms.length && content(before[ms.indexOf(m)]) === now ? was2 : now]);
      /* (a box ticked here has the form's own mark, in the look the other one had) */
      const box = boxMark(pr, m.text), first = was2 ? kidsOf(was2).find(k => nameOf(k) === 'w:r') : undefined, look = prOf(first ?? '');
      let inner = now;
      if (box && first && !/<w:(?:ins|del)\b/.test(now)) inner = make(now, [make(first, [...(look ? [look] : []), `<w:t>${box.mark}</w:t>`])]);
      else if (first && kidsOf(now).every(k => nameOf(k) === 'w:r')) inner = make(now, kidsOf(now).map(k => lettersBack(k, first)));
      return make(m.xml, [answered(pr, m.text, o.text), ...(end ? [end] : []), inner]);
    }
    if (m.kind === 'w:hyperlink') { const tip = /\sw:tooltip="[^"]*"/.exec(open(o.xml))?.[0]; return tip && !/\sw:tooltip=/.test(open(m.xml)) ? m.xml.replace(/^<w:hyperlink\b/, w => `${w}${tip}`) : m.xml; }
    return m.xml;
  });
}

/** Pictures among the pieces of a change that are still as they were: Word's own go back (their description, crop, border
 *  and link), whatever words changed on either side of them. The words shown are the same, so the nth is the nth. */
function picturesBack(M: Piece[], mk: string[], W: Piece[], wk: string[], O: Piece[]): void {
  const pic = (p: Piece) => !p.text && /<w:drawing\b/.test(p.xml) && !OWN.test(p.xml), at = (l: Piece[]) => l.flatMap((p, i) => (pic(p) ? [i] : []));
  const w = at(W), o = at(O); if (!w.length || w.length !== o.length) return;
  let next = 0;
  for (const i of at(M)) { const k = w.findIndex((j, n) => n >= next && wk[j] === mk[i]); if (k >= 0) { M[i] = O[o[k]]; next = k + 1; } }
}

/** Runs of one look are written as one, a field Write does not know among them as its words: such a field goes back into
 *  the paragraph as written now and as written before, wherever its words are still there. */
function fieldsBack(M: Piece[], W: Piece[], O: Piece[]): void {
  const text = (l: Piece[]) => l.map(x => x.text).join(''), m = text(M), w = text(W), least = Math.min(m.length, w.length);
  let a = 0, z = 0;
  while (a < least && m[a] === w[a]) a++;
  while (z < least - a && m[m.length - 1 - z] === w[w.length - 1 - z]) z++;
  const ends = [0]; for (const o of O) ends.push(ends[ends.length - 1] + o.text.length);
  /* the run that holds all the letters from one place to another, cut out of its neighbours */
  const holds = (l: Piece[], at: number, end: number) => { let n = 0; return l.some(p => { const ok = p.kind === 'w:r' && n <= at && end <= n + p.text.length; n += p.text.length; return ok; }); };
  const cut = (l: Piece[], at: number) => {
    let n = 0;
    for (let i = 0; i < l.length; n += l[i++].text.length) {
      const k = at - n; if (k <= 0 || k >= l[i].text.length) continue;
      const two = l[i].kind === 'w:r' ? splitRun(l[i].xml, graphemes(l[i].text.slice(0, k)).length) : undefined;
      if (two) l.splice(i, 1, { ...l[i], xml: two[0], text: l[i].text.slice(0, k) }, { ...l[i], xml: two[1], text: l[i].text.slice(k) });
      return;
    }
  };
  /* (between two changes: found by the letters round it) */
  let last = 0;
  O.forEach((o, i) => {
    const s = o.text, at = ends[i], end = ends[i + 1];
    /* (an old form field typed in, "10" made "12": the field stays, with the new words as what it shows) */
    if (o.kind === 'field' && /<w:instrText\b[^>]*>\s*FORMTEXT\b/.test(o.xml) && at <= a && w.length - z <= end && (at < a || w.length - z < end || !/\s/.test(m.slice(a, m.length - z)))) {
      const to = end + m.length - w.length, said = m.slice(at, to);
      if (said !== s && holds(W, at, end) && (!said || holds(M, at, to))) {
        const put = (l: Piece[], till: number, piece: Piece) => { cut(l, till); cut(l, at); let n = 0, j = 0; while (j < l.length && n < at) n += l[j++].text.length; l.splice(j, till > at ? 1 : 0, piece); };
        put(W, end, { ...o, key: `form ${i} as it was` }); put(M, to, { kind: 'field', text: said, xml: formSays(o.xml, said), key: `form ${i} now` }); last = to; return;
      }
    }
    if (!s || !/^(field|w:fldSimple|w:smartTag|w:customXml)$/.test(o.kind) || !holds(W, at, end)) return;
    let to2 = -1;
    if (end <= a) to2 = at;
    else if (at >= w.length - z) to2 = at + m.length - w.length;
    else {
      let best = 1;
      for (let k = m.indexOf(s, last); k >= 0; k = m.indexOf(s, k + 1)) {
        let n = 0;
        for (let q = 1; q <= 8 && at - q >= 0 && m[k - q] === w[at - q]; q++) n++;
        for (let q = 0; q < 8 && end + q < w.length && m[k + s.length + q] === w[end + q]; q++) n++;
        if (n > best || (n && n === w.length - s.length)) { best = n; to2 = k; }
      }
    }
    if (to2 < last || !holds(M, to2, to2 + s.length)) return;
    const put = (l: Piece[], from2: number) => {
      cut(l, from2 + s.length); cut(l, from2);
      let n = 0; const j = l.findIndex(p => { const hit = n === from2 && p.text === s; n += p.text.length; return hit; });
      return j < 0 ? undefined : () => { l[j] = { ...o, key: `field ${i}` }; };
    };
    const p = put(W, at), q = put(M, to2); if (p && q) { p(); q(); }
    last = to2 + s.length;
  });
}

/** An old form field (FORMTEXT) showing other words, in the look of those it showed. */
function formSays(field: string, words: string): string {
  const esc = words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), t = `<w:t xml:space="preserve">${esc}</w:t>`; let on = false, done = false;
  return childrenOf(field).map(r => {
    const k = /<w:fldChar\b[^>]*\bw:fldCharType="(\w+)"/.exec(r)?.[1];
    if (k === 'separate') { on = true; return r; }
    if (k === 'end') { const add = on && !done ? `<w:r>${prOf(r) ?? ''}${t}</w:r>` : ''; on = false; return add + r; }
    if (!on || nameOf(r) !== 'w:r' || !/<w:t\b/.test(r)) return r;
    if (done) return ''; done = true; const pr = prOf(r); return make(r, [...(pr ? [pr] : []), t]);
  }).join('');
}

/** `made`: the paragraph as written now; `was`: as written with nothing changed; `orig`: Word's. `key` makes a piece of
 *  the first two comparable (what their numbers stand for in each file); `words`: the words some XML shows. */
export function inlineBack(made: string, was: string, orig: string, keyMade: (x: string) => string, keyWas: (x: string) => string, words: (x: string) => string): string {
  if (nameOf(made) !== 'w:p' || nameOf(orig) !== 'w:p' || nameOf(was) !== 'w:p') return made;
  const M = pieces(made, words), W = pieces(was, words), O = pieces(orig, words).filter(o => !/<w:vanish\b/.test(o.xml) || o.text);
  const text = (l: Piece[]) => l.map(x => x.text).join('');
  if (text(W) !== text(O)) return made;
  fieldsBack(M, W, O);
  const mk = M.map(x => x.key ?? keyMade(x.xml)), wk = W.map(x => x.key ?? keyWas(x.xml)), least = Math.min(M.length, W.length);
  let s = 0, e = 0;
  while (s < least && mk[s] === wk[s]) s++;
  while (e < least - s && mk[M.length - 1 - e] === wk[W.length - 1 - e]) e++;
  const marks = kidsOf(made).filter(k => /^w:bookmark(Start|End)$/.test(nameOf(k))), pr = kidsOf(made).find(k => nameOf(k) === 'w:pPr');
  const whole = (kids: string[]) => make(made, [...(pr ? [pr] : []), ...marks.filter(k => /Start\b/.test(open(k))), ...kids, ...marks.filter(k => /End\b/.test(open(k)))]);
  /* (nothing changed in it: all of Word's goes back, what shows no words too, such as the end of a field that began in a
     paragraph before it) */
  if (s === M.length && s === W.length && !O.some(o => OWN.test(o.xml))) return whole(O.map(o => o.xml));
  /* the same number of words from that side in Word's own pieces, at the edge of one of them; `n` counts pieces from the
     side, and pieces with no words at the edge are taken only together with the words after them */
  const take = (w: Piece[], o: Piece[], n: number): [number, number] => {
    /* (a picture or a break at the edge, with no words: one for one) */
    let bare = 0; while (bare < n && bare < o.length && !w[bare].text && !o[bare].text && w[bare].kind === o[bare].kind && !OWN.test(o[bare].xml)) bare++;
    for (let k = n; k > bare; k--) {
      const len = text(w.slice(0, k)).length, all = k === w.length;
      if (!all && !w[k - 1].text) continue;
      let c = 0, j = 0;
      while (j < o.length && (all || c < len) && !OWN.test(o[j].xml)) c += o[j++].text.length;
      if (c === len && (!all || j === o.length)) return [k, j];
    }
    return [bare, bare];
  };
  const [ps, os] = take(W, O, s), [pe, oe] = ps === W.length ? [0, 0] : take(W.slice(ps).reverse(), O.slice(os).reverse(), Math.min(e, W.length - ps));
  if (!ps && !pe && M.length !== O.length && !O.some(o => o.kind === 'w:r')) return made;
  const cut = <T,>(l: T[]) => l.slice(ps, l.length - pe), [mm, wm, om] = [cut(M), cut(W), O.slice(os, O.length - oe)];
  const mid = middleBack(mm, wm, om), back = [...mm]; picturesBack(back, cut(mk), wm, cut(wk), om);
  back.forEach((p, i) => { if (p !== mm[i]) mid[i] = p.xml; });
  return whole([...O.slice(0, os).map(o => o.xml), ...mid, ...O.slice(O.length - oe).map(o => o.xml)]);
}
