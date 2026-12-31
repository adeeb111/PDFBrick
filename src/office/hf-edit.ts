// Write's header and footer: typed as plain lines, with {page} and {pages} for the page number and the number of
// pages. A header read from a Word file keeps its own formatting (and its part in the file, office/package.ts) until
// its words are changed here.
import { askForm } from '../app/form';
import { esc } from '../core/esc';
import { STYLES } from '../text/word';
import { t } from '../i18n/i18n';
import type { HFPart, HFSet, DNoteText, DComment } from '../draw/model';

const FIELD = /<span\b[^>]*data-field="(page|pages|secpages)"[^>]*>[\s\S]*?<\/span>/g;
/** A header's words, a line per paragraph, its fields as {page} and {pages}. */
export function hfText(html = ''): string {
  if (!html) return '';
  const d = new DOMParser().parseFromString(`<body>${html.replace(FIELD, (_m, f) => `{${f}}`)}</body>`, 'text/html');
  // a line break inside a paragraph is a line too
  d.body.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  const lines = [...d.body.querySelectorAll('p,h1,h2,h3,li,td')].filter(e => !e.querySelector('p,h1,h2,h3,li,td')).map(e => (e.textContent ?? '').replace(/\s+$/, ''));
  return (lines.length ? lines : [(d.body.textContent ?? '').replace(/\s+$/, '')]).join('\n').replace(/\n+$/, '');
}
const fields = (html: string) => html.replace(/\{(page|pages|secpages)\}/g, (_m, f) => `<span data-field="${f}">#</span>`);
const LINES = 'p,h1,h2,h3,li,td';
/* new words for an element: only what differs from its words now is changed, so its pictures, its fields and the look of
   the other words stay. A line break is \n */
function putText(el: Element, now: string) {
  const at: { n: Text | Element; s: string }[] = [], walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeType === 3) at.push({ n: n as Text, s: (n as Text).data }); else if ((n as Element).tagName === 'BR') at.push({ n: n as Element, s: '\n' });
  const was = at.map(a => a.s).join('');
  let p = 0, e = 0;
  while (p < was.length && p < now.length && was[p] === now[p]) p++;
  while (e < was.length - p && e < now.length - p && was[was.length - 1 - e] === now[now.length - 1 - e]) e++;
  const made = now.slice(p, now.length - e).split('\n').flatMap((l, i): (string | Element)[] => [...(i ? [el.ownerDocument.createElement('br')] : []), ...(l ? [l] : [])]);
  let pos = 0, put = !made.length;
  for (const { n, s } of at) {
    const a = pos, b = pos + s.length; pos = b;
    if (n.nodeType === 1) { if (a >= p && b <= was.length - e) { if (!put) { n.before(...made); put = true; } n.remove(); } continue; }
    const from = Math.max(0, Math.min(s.length, p - a)), to = Math.max(from, Math.min(s.length, was.length - e - a));
    /* (in the text the change starts in, or at the end of the one it follows: the new words look like those) */
    const here = !put && p >= a && (p < b || (p === b && (to > from || was.length - e === p)));
    if (!here && to === from) continue;
    const rest = s.slice(to); (n as Text).data = s.slice(0, from);
    if (here) { put = true; n.after(...made, ...(rest ? [rest] : [])); } else (n as Text).data += rest;
  }
  if (!put) el.append(...made);
}
/** Rich text with its lines (hfText) typed again: each line changed keeps its place, its table cell, its pictures and the
 *  look of the words not changed; a line added looks like the one before it; a line taken out goes. */
export function relined(html: string, now: string): string {
  if (hfText(html) === now) return html;
  const d = new DOMParser().parseFromString(`<body>${html.replace(FIELD, (_m, f) => `{${f}}`)}</body>`, 'text/html');
  const els = [...d.body.querySelectorAll(LINES)].filter(e => !e.querySelector(LINES));
  if (!els.length) return '';
  const text = (e: Element) => { const c = e.cloneNode(true) as Element; c.querySelectorAll('br').forEach(b => b.replaceWith('\n')); return (c.textContent ?? '').replace(/\s+$/, ''); };
  const was = els.map(text), old = was.flatMap((w, i) => w.split('\n').map(l => ({ i, l }))), next = now.split('\n');
  /* (empty lines at the end are not shown) */
  while (old.length > 1 && !old[old.length - 1].l && next.length < old.length) old.pop();
  let a = 0, z = 0;
  while (a < old.length && a < next.length && old[a].l === next[a]) a++;
  while (z < old.length - a && z < next.length - a && old[old.length - 1 - z].l === next[next.length - 1 - z]) z++;
  const mid = old.slice(a, old.length - z), put = next.slice(a, next.length - z);
  const lines = new Map<number, string[]>(), taken = new Set<number>();
  old.forEach((o, k) => {
    const list = lines.get(o.i) ?? lines.set(o.i, []).get(o.i)!;
    if (k < a || k >= old.length - z) list.push(o.l); else if (k - a < put.length) list.push(put[k - a]); else taken.add(o.i);
  });
  /* more lines than there were: after the last one changed (a cell's or a list item's go in it) */
  const more = put.slice(mid.length), last = els[old[Math.max(0, a + mid.length - 1)].i];
  if (more.length) {
    if (last.tagName === 'TD') { const i = els.indexOf(last); lines.get(i)!.push(...more); }
    else last.after(...more.map(l => { const c = last.cloneNode(true) as Element; c.querySelectorAll('img').forEach(g => g.remove()); putText(c, l); if (!l) c.innerHTML = '<br>'; return c; }));
  }
  els.forEach((e, i) => {
    const list = lines.get(i); if (!list) return;
    if (!list.length && taken.has(i) && e.tagName !== 'TD' && !e.querySelector('img') && e.parentElement!.children.length > 1) { e.remove(); return; }
    const v = list.join('\n'); if (v === was[i]) return;
    putText(e, v); if (!e.childNodes.length || (!e.textContent && !e.querySelector('img, br'))) e.append(d.createElement('br'));
  });
  return fields(d.body.innerHTML);
}
/** Plain lines as a header's rich text: small grey text, set left, centre or right. */
export function hfHtml(text: string, align: string): string {
  const css = `${STYLES[0].css};margin:0;font-size:9px;color:#5B6270${align !== 'left' ? `;text-align:${align}` : ''}`;
  return text.split('\n').map(l => `<p data-style="normal" style="${css}">${fields(esc(l)) || '<br>'}</p>`).join('');
}
/** A header's paragraphs set left, centre or right, nothing else about them changed. */
export function realign(html: string, align: string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const p of d.body.querySelectorAll<HTMLElement>('p,h1,h2,h3,li')) p.style.textAlign = align === 'left' ? '' : align;
  return d.body.innerHTML;
}
const alignOf = (html = '') => /text-align:\s*(center|right)/.exec(html)?.[1] ?? (html ? 'left' : 'center');

/** Asks for the header and footer: the new set (undefined when there are none), or null when cancelled or unchanged. */
export async function editHeaders(hf: HFSet | undefined, numbers = false): Promise<{ hf: HFSet | undefined; numbers: boolean } | null> {
  const h = hfText(hf?.header?.html), f = hfText(hf?.footer?.html);
  const startAlign = alignOf(hf?.footer?.html || hf?.header?.html);
  const hint = t('Type {page} for the page number and {pages} for the number of pages.', { page: '{page}', pages: '{pages}' });
  /* raw: the labels are already in the chosen language */
  const v = await askForm(t('Header and footer'), [
    { k: 'area', id: 'h', label: t('Header'), value: h, rows: 2, raw: true },
    { k: 'area', id: 'f', label: t('Footer'), value: f, rows: 2, raw: true },
    { k: 'select', id: 'al', label: t('Place'), value: startAlign, options: [['left', t('Left')], ['center', t('Center')], ['right', t('Right')]], raw: true },
    { k: 'check', id: 'first', label: t('Leave the first page without them'), value: !!hf?.titlePg && !hf.firstHeader && !hf.firstFooter, raw: true },
    { k: 'check', id: 'pn', label: t('Page numbers at the bottom'), value: numbers, raw: true },
  ], t('Apply'), hint);
  if (!v) return null;
  const nh = String(v.h ?? '').replace(/\r/g, '').trimEnd(), nf = String(v.f ?? '').replace(/\r/g, '').trimEnd(), al = String(v.al), first = !!v.first;
  const out: HFSet = { ...(hf ?? {}) }, placed = al !== startAlign;
  const put = (key: 'header' | 'footer', was: string, now: string) => {
    // words not changed and the place not changed: the part stays exactly as it was (its formatting and pictures, its
    // place in the file)
    if (now === was && !placed) return;
    // only the place changed: the part keeps its pictures and formatting, its paragraphs set to the new place
    const old = out[key], from = old?.part ?? old?.from, words = now === was ? old?.html : now && old ? relined(old.html, now) : '';
    const html = words ? (placed ? realign(words, al) : words) : now ? hfHtml(now, al) : '', part: HFPart | undefined = html ? { html, ...(from ? { from } : {}) } : undefined;
    out[key] = part;
    // even pages show the same when they showed the same before; an even-page header of the file's own stays
    const ek = key === 'header' ? 'evenHeader' : 'evenFooter';
    if (out.evenOdd && (!out[ek] || out[ek]!.html === old?.html)) out[ek] = part;
  };
  put('header', h, nh); put('footer', f, nf);
  /* (the first page's own headers are put away, not thrown away: taking the tick off brings them back) */
  if (first) {
    out.titlePg = true;
    if (out.firstHeader || out.firstFooter) out.off = { ...(out.firstHeader ? { header: out.firstHeader } : {}), ...(out.firstFooter ? { footer: out.firstFooter } : {}) };
    delete out.firstHeader; delete out.firstFooter;
  } else if (hf?.titlePg && !hf.firstHeader && !hf.firstFooter) {
    if (out.off) { if (out.off.header) out.firstHeader = out.off.header; if (out.off.footer) out.firstFooter = out.off.footer; delete out.off; }
    else delete out.titlePg;
  }
  const any = out.off || ['header', 'footer', 'firstHeader', 'firstFooter', 'evenHeader', 'evenFooter'].some(k => (out as Record<string, unknown>)[k]);
  return { hf: any ? out : undefined, numbers: !!v.pn };
}

/** The notes as they are numbered in the text (footnotes and endnotes each from 1). */
export function notesInOrder(html: string, notes: DNoteText[]) {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), byId = new Map(notes.map(n => [n.id, n]));
  const out: { note: DNoteText; n: number }[] = [], count = { f: 0, e: 0 };
  for (const sup of d.body.querySelectorAll<HTMLElement>('sup[data-fn]')) {
    const note = byId.get(sup.dataset.fn ?? '');
    if (note && !out.some(o => o.note === note)) out.push({ note, n: ++count[note.end ? 'e' : 'f'] });
  }
  return out;
}
/** Asks for the document's notes: each one's words, and a new one to put at the cursor. Null when cancelled; else the
 *  notes (each changed note's text replaced, its formatting kept while unchanged) and the new one, if any. */
export async function editNotes(html: string, notes: DNoteText[]): Promise<{ notes: DNoteText[]; added?: DNoteText } | null> {
  const list = notesInOrder(html, notes);
  const v = await askForm(t('Footnotes and endnotes'), [
    ...list.map(({ note, n }, i) => ({ k: 'area' as const, id: `n${i}`, label: note.end ? t('Endnote {n}', { n }) : t('Footnote {n}', { n }), value: hfText(note.html), rows: 2, raw: true })),
    { k: 'area', id: 'add', label: t('New note at the cursor'), value: '', rows: 2, raw: true },
    { k: 'check', id: 'end', label: t('Put it at the end of the document (endnote)'), value: false, raw: true },
  ], t('Apply'), list.length ? '' : t('A footnote is printed at the foot of its page, an endnote after the text. Deleting its number from the text deletes the note.'));
  if (!v) return null;
  const para = (text: string) => text.split('\n').map(l => `<p data-style="normal" style="${STYLES[0].css};margin:0">${esc(l) || '<br>'}</p>`).join('');
  const out = notes.map(n => {
    const i = list.findIndex(o => o.note === n); if (i < 0) return n;
    const now = String(v[`n${i}`] ?? '').replace(/\r/g, '').trimEnd();
    // a changed note is written new; an unchanged one keeps its place in the file (orig)
    if (now === hfText(n.html)) return n;
    const { orig: _o, ...rest } = n; void _o;
    return { ...rest, html: (now && relined(n.html, now)) || para(now) };
  });
  const add = String(v.add ?? '').replace(/\r/g, '').trim();
  return { notes: out, ...(add ? { added: { id: `${v.end ? 'e' : 'f'}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, html: para(add), ...(v.end ? { end: true } : {}) } } : {}) };
}

/** Asks for the document's comments: each one's words, whether it is resolved or deleted, a reply to it, and a new
 *  comment on the selected words (`selected`: the words, '' when nothing is selected). Null when cancelled. */
export async function editComments(comments: DComment[], selected: string, who: string): Promise<{ comments: DComment[]; added?: DComment; deleted: string[] } | null> {
  const ids = new Set(comments.map(c => c.id));
  /* a comment of its own, and every reply under it (a reply to a reply too); one whose comment is gone stands alone */
  const tops = comments.filter(c => !c.parent || !ids.has(c.parent));
  const replies = (id: string) => { const out: DComment[] = [], todo = [id]; while (todo.length) { const p = todo.shift()!; for (const c of comments) if (c.parent === p && !out.includes(c)) { out.push(c); todo.push(c.id); } } return out; };
  const shown = (c: DComment) => `${c.author || '?'}${c.date ? ` · ${c.date.slice(0, 10)}` : ''}`;
  const fields = tops.flatMap((c, i) => [
    { k: 'area' as const, id: `c${i}`, label: `${shown(c)}${replies(c.id).length ? ` — ${replies(c.id).map(r => `${r.author || '?'}: ${hfText(r.html).replace(/\n/g, ' ')}`).join(' / ')}` : ''}`, value: hfText(c.html), rows: 2, raw: true },
    { k: 'text' as const, id: `r${i}`, label: t('Reply'), value: '', raw: true },
    { k: 'check' as const, id: `d${i}`, label: t('Resolved'), value: !!c.done, raw: true },
    { k: 'check' as const, id: `x${i}`, label: t('Delete this comment'), value: false, raw: true },
  ]);
  const v = await askForm(t('Comments'), [
    ...fields,
    ...(selected ? [{ k: 'area' as const, id: 'add', label: t('New comment on “{words}”', { words: selected.length > 40 ? `${selected.slice(0, 40)}…` : selected }), value: '', rows: 2, raw: true }] : []),
  ], t('Apply'), tops.length || selected ? '' : t('Select words in the text, then press Comments to comment on them.'));
  if (!v) return null;
  const para = (text: string) => text.split('\n').map(l => `<p data-style="normal" style="${STYLES[0].css};margin:0">${esc(l) || '<br>'}</p>`).join('');
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z'), uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const deleted: string[] = [], out: DComment[] = [];
  tops.forEach((c, i) => {
    if (v[`x${i}`]) { deleted.push(c.id); return; }
    const words = String(v[`c${i}`] ?? '').replace(/\r/g, '').trimEnd();
    out.push({ ...c, ...(words !== hfText(c.html) ? { html: (words && relined(c.html, words)) || para(words) } : {}), ...(v[`d${i}`] ? { done: true } : { done: undefined }) });
    out.push(...replies(c.id));
    const reply = String(v[`r${i}`] ?? '').trim();
    if (reply) out.push({ id: uid(), author: who, date: now, html: para(reply), parent: c.id });
  });
  const add = String(v.add ?? '').replace(/\r/g, '').trim();
  return { comments: out.map(c => (c.done ? c : (({ done: _d, ...rest }) => rest)(c))), deleted, ...(add ? { added: { id: uid(), author: who, date: now, html: para(add) } } : {}) };
}
