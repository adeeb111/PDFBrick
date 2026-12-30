import { ask } from '../app/form';
// Study cards made while reading: a question and answer, or a sentence with words hidden (fill the gap). Reviews are
// spaced (the SM-2 method used by most flashcard programs): a card answered easily comes back days or weeks later, one
// forgotten comes back the same session. Each card remembers the book and page it came from. The deck can be printed
// as cut-out cards, two-sided, through Print Studio.
import { esc, toast } from '../app/dom';
import { all, put, remove, type Card } from './store';
import { t, tn, currentLang } from '../i18n/i18n';

const DAY = 86_400_000;
const uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export type Grade = 0 | 1 | 2 | 3; /* again, hard, good, easy */

/** The next review of a card after an answer (pure, so it can be tested). */
export function schedule(c: Card, g: Grade, now = Date.now()): Card {
  let { interval, ease, reps } = c;
  if (g === 0) { reps = 0; interval = 0; ease = Math.max(1.3, ease - 0.2); }
  else {
    if (g === 1) { interval = Math.max(1, interval * 1.2); ease = Math.max(1.3, ease - 0.15); }
    else if (reps === 0) interval = g === 3 ? 3 : 1;
    else if (reps === 1) interval = g === 3 ? 6 : 3;
    else interval = interval * ease * (g === 3 ? 1.3 : 1);
    if (g === 3) ease += 0.15;
    reps++;
  }
  // forgotten cards return in ten minutes; the rest on the day they are due
  return { ...c, interval, ease, reps, due: g === 0 ? now + 10 * 60_000 : now + Math.round(interval) * DAY };
}

export const cards = () => all<Card>('cards');
/** Never answered yet. A forgotten card starts again at 0 too, but it was given a later time to come back. */
export const isNew = (c: Card) => c.reps === 0 && c.due <= c.created;

/** A fill-the-gap front: each word to hide is hidden where it stands as a word of its own, not inside other words
 *  ("art" is hidden in "an art", not in "start"). */
export function hideWords(text: string, words: string[]): string {
  return words.reduce((s, w) => s.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}\\p{N}_])`, 'giu'), '_____'), text);
}

/** A card from selected text: the person writes the question (the selection is the answer), or hides words in it. */
export async function cardFrom(text: string, source: Card['source']) {
  const { askForm } = await import('../app/form');
  const quote = text.replace(/\s+/g, ' ').trim().slice(0, 600);
  const decks = [...new Set((await cards()).map(c => c.deck))];
  const v = await askForm(t('Study card'), [
    { k: 'select', id: 'kind', label: t('Kind'), value: 'qa', options: [['qa', t('Question, with the selection as the answer')], ['gap', t('Fill the gap: hide words in the selection')]] },
    { k: 'text', id: 'q', label: t('Question (or the words to hide, separated by commas)'), value: '' },
    { k: 'area', id: 'a', label: t('Answer'), value: quote, rows: 3 },
    { k: 'text', id: 'deck', label: decks.length ? t('Deck (yours: {decks})', { decks: decks.slice(0, 4).join(', ') }) : t('Deck'), value: decks[0] ?? (source?.name.replace(/\.pdf$/i, '') ?? t('My cards')) },
  ], t('Make card'));
  if (!v) return;
  const answer = String(v.a ?? '').trim(), q = String(v.q ?? '').trim(), deck = String(v.deck ?? '').trim().slice(0, 60) || t('My cards');
  let front = q, back = answer;
  if (v.kind === 'gap') {
    const words = q.split(',').map(w => w.trim()).filter(Boolean);
    if (!words.length) { toast(t('Type the words to hide, separated by commas.'), 'bad'); return; }
    front = hideWords(answer, words);
    if (front === answer) { toast(t('Those words are not in the text.'), 'bad'); return; }
  }
  if (!front || !back) { toast(t('A card needs a question and an answer.'), 'bad'); return; }
  const now = Date.now();
  const ok = await put<Card>('cards', { id: uid(), front: front.slice(0, 600), back: back.slice(0, 1200), deck, source, due: now, interval: 0, ease: 2.5, reps: 0, created: now });
  toast(ok ? t('Card added to {deck}.', { deck }) : t('The card could not be kept on this computer.'), ok ? 'ok' : 'bad', ok ? { label: t('Review'), run: () => void review(deck) } : undefined);
}

/** The review window: due cards one at a time, the answer on request, and four grades. */
export async function review(deckWanted?: string) {
  if (document.querySelector('.studydlg')) return;
  let list = await cards(), deck = deckWanted ?? 'all', showing: Card | null = null, flipped = false, done = 0;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog studydlg" role="dialog" aria-modal="true" aria-label="${esc(t('Study cards'))}"><div class="lhead"><h2>${esc(t('Study cards'))}</h2><select data-deck aria-label="${esc(t('Deck'))}"></select><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="stbody"></div></div>`;
  document.body.append(wrap);
  const body = wrap.querySelector<HTMLElement>('.stbody')!, sel = wrap.querySelector<HTMLSelectElement>('[data-deck]')!;
  const inDeck = () => list.filter(c => deck === 'all' || c.deck === deck);
  const fmt = (days: number) => (days < 1 ? t('{n} min', { n: 10 }) : days < 30 ? t('{n} d', { n: Math.round(days) }) : t('{n} mo', { n: Math.round(days / 30) }));
  const draw = () => {
    const decks = [...new Set(list.map(c => c.deck))].sort();
    sel.innerHTML = [['all', t('All decks ({n})', { n: list.length })], ...decks.map(d => [d, `${d} (${list.filter(c => c.deck === d).length})`])].map(([v, l]) => `<option value="${esc(v)}"${v === deck ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const now = Date.now(), cs = inDeck();
    const due = cs.filter(c => c.due <= now).sort((a, b) => a.due - b.due), fresh = cs.filter(isNew).length, known = cs.filter(c => c.interval >= 21).length;
    const n = Math.max(1, cs.length);
    // the deck at a glance: learned for three weeks or more, being learned, new
    const head = cs.length ? `<div class="sstat"><span class="lsplit"><i class="ldone" style="width:${(known / n) * 100}%"></i><i class="lreading" style="width:${((cs.length - known - fresh) / n) * 100}%"></i></span>
      <div class="lkey"><span><i class="ldone"></i>${esc(tn(known, '{n} learned', '{n} learned'))}</span><span><i class="lreading"></i>${esc(tn(cs.length - known - fresh, '{n} learning', '{n} learning'))}</span><span><i></i>${esc(tn(fresh, '{n} new', '{n} new'))}</span><span class="sdue">${tn(due.length, '<b>{n}</b> due now', '<b>{n}</b> due now')}${done ? ` · ${esc(tn(done, '{n} done this session', '{n} done this session'))}` : ''}</span></div></div>` : '';
    showing = due[0] ?? null;
    const deckRow = `<div class="row"><button class="secondary press" data-print>${esc(t('Print as cards'))}</button><button class="secondary press" data-manage>${esc(t('See every card'))}</button></div>`;
    if (!cs.length) { body.innerHTML = `<p class="hint">${esc(t('No cards yet. Select text while reading and choose Card.'))}</p>`; return; }
    if (!showing) {
      const next = cs.reduce((m, c) => Math.min(m, c.due), Infinity);
      body.innerHTML = `${head}<div class="scard done"><b>${esc(t('Nothing due.'))}</b><span>${esc(t('The next card is due {when}.', { when: new Date(next).toLocaleString(currentLang()) }))}</span></div>${deckRow}`;
      return;
    }
    const c = showing, src = c.source ? `<span class="ssrc">${esc(t('{name} · page {n}', { name: c.source.name, n: c.source.page + 1 }))}</span>` : '';
    const ivl = ([0, 1, 2, 3] as Grade[]).map(g => { const x = schedule(c, g); return g === 0 ? t('{n} min', { n: 10 }) : fmt(x.interval); });
    body.innerHTML = `${head}<div class="scard" aria-live="polite"><span class="sdeck">${esc(c.deck)}</span><p class="sfront">${esc(c.front)}</p>${flipped ? `<hr><p class="sback">${esc(c.back)}</p>${src}` : ''}</div>
      ${flipped ? `<div class="sgrades">${[t('Again'), t('Hard'), t('Good'), t('Easy')].map((l, g) => `<button class="${g === 2 ? 'primary' : 'secondary'} press" data-g="${g}"><b>${esc(l)}</b><span>${esc(ivl[g])}</span></button>`).join('')}</div>`
        : `<div class="row"><button class="primary press" data-flip>${esc(t('Show answer'))}</button></div>`}
      <p class="hint">${esc(t('Space shows the answer; 1 to 4 grade it.'))}</p>${deckRow}`;
    body.querySelector<HTMLElement>(flipped ? '[data-g="2"]' : '[data-flip]')?.focus();
  };
  const grade = async (g: Grade) => { if (!showing || !flipped) return; const next = schedule(showing, g); await put('cards', next); list = list.map(x => (x.id === next.id ? next : x)); flipped = false; done++; draw(); };
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if ((e.target as HTMLElement).closest('select, input, textarea')) return;
    if (e.key === ' ' && showing && !flipped) { e.preventDefault(); flipped = true; draw(); }
    if (flipped && /^[1-4]$/.test(e.key)) { e.preventDefault(); void grade((Number(e.key) - 1) as Grade); }
  };
  addEventListener('keydown', keys, true);
  sel.addEventListener('change', () => { deck = sel.value; flipped = false; draw(); });
  wrap.addEventListener('click', async e => {
    const tg = e.target as HTMLElement;
    if (tg === wrap || tg.closest('[data-x]')) { close(); return; }
    if (tg.closest('[data-flip]')) { flipped = true; draw(); return; }
    const g = tg.closest<HTMLElement>('[data-g]'); if (g) { void grade(Number(g.dataset.g) as Grade); return; }
    if (tg.closest('[data-print]')) { close(); await printCards(inDeck()); return; }
    if (tg.closest('[data-manage]')) { showing = null; flipped = false; manage(body, inDeck(), async id => { await remove('cards', id); list = list.filter(c => c.id !== id); }); }
  });
  draw();
}

function manage(body: HTMLElement, cs: Card[], del: (id: string) => Promise<void>) {
  body.innerHTML = `<ul class="slist">${cs.map(c => `<li><div><b>${esc(c.front)}</b><span>${esc(c.back.slice(0, 120))}</span></div><button class="linkbtn" data-del="${esc(c.id)}">${esc(t('Delete'))}</button></li>`).join('')}</ul>`;
  body.onclick = async e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-del]'); if (b && await ask(t('Delete this card?'), 'OK', { cancelFirst: true })) { await del(b.dataset.del!); b.closest('li')?.remove(); } };
}

/** The deck as business-card-sized cards: fronts, then backs mirrored so they line up when printed two-sided. */
export async function printCards(cs: Card[]) {
  if (!cs.length) { toast(t('No cards to print.'), 'bad'); return; }
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const { Stamper } = await import('../tools/_text');
  const { faceFor } = await import('../text/fonts');
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 252, H = 144, latin1 = /^[\x20-\x7E\xA0-\xFF\s]*$/, plain = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  // text beyond Western European letters is drawn in the app's own fonts for its script (as stamps and the OCR layer
  // are); letters no font here has (Chinese, Japanese, Korean) would print as question marks, so that is asked first
  const st = new Stamper(doc);
  const covered = async (s: string) => { const f = await faceFor(s, 'Noto Sans', false, false); return !!f && [...s].every(ch => { const c = ch.codePointAt(0)!; return c <= 32 || f.fk.hasGlyphForCodePoint(c); }); };
  const texts = cs.flatMap(c => [c.front, c.back, c.deck, c.source?.name ?? '']).filter(s => !latin1.test(s));
  const unprintable = (await Promise.all(texts.map(covered))).some(ok => !ok);
  if (unprintable && !await ask(t('Some cards have letters there is no printing font for (such as Chinese, Japanese or Korean). Those letters print as question marks. Print anyway?'), t('Print'))) return;
  const ownFont = async (s: string) => !latin1.test(s) && await covered(s);
  const wrap = async (s: string, width: (t: string) => number | Promise<number>, max: number) => {
    const lines: string[] = []; let cur = '';
    for (const w of s.split(/\s+/)) { const t = cur ? `${cur} ${w}` : w; if (await width(t) > max && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  };
  const face = async (text: string, small: string, isFront: boolean) => {
    const p = doc.addPage([W, H]), f = isFront ? bold : font, own = await ownFont(text), body = own ? text : plain(text);
    let size = 12;
    const width = (t: string) => (own ? st.width(t, size, isFront) : f.widthOfTextAtSize(t, size));
    let lines = await wrap(body, width, W - 28);
    while (lines.length * size * 1.25 > H - 36 && size > 6) { size -= 0.5; lines = await wrap(body, width, W - 28); }
    const top = H / 2 + (lines.length * size * 1.25) / 2 - size;
    // the stamper measures from the top of the card, with y at the middle of the letters (the baseline is 0.35 em lower)
    if (own) await st.draw(p, lines.map((l, k) => ({ s: l, x: W / 2, y: H - (top - k * size * 1.25) - size * 0.35, size, color: '#1a1a1f', anchor: 'middle' as const, bold: isFront })));
    else lines.forEach((l, k) => { const w = f.widthOfTextAtSize(l, size); p.drawText(l, { x: (W - w) / 2, y: top - k * size * 1.25, size, font: f, color: rgb(0.1, 0.1, 0.12) }); });
    if (small && await ownFont(small)) await st.draw(p, [{ s: [...small].slice(0, 60).join(''), x: 10, y: H - 8 - 6 * 0.35, size: 6, color: '#808080' }]);
    else if (small) p.drawText(plain(small).slice(0, 60), { x: 10, y: 8, size: 6, font, color: rgb(0.5, 0.5, 0.5) });
  };
  // ten cards a sheet (two across, five down): each sheet's backs swap left and right, as the paper flips on its long edge
  for (let k = 0; k < cs.length; k += 10) {
    const chunk = cs.slice(k, k + 10);
    for (const c of chunk) await face(c.front, c.deck, true);
    // a part sheet is filled out with blanks, so its backs start on a sheet of their own
    for (let b = chunk.length; b < 10; b++) doc.addPage([W, H]);
    for (let r = 0; r < 5; r++) for (const col of [1, 0]) { const c = chunk[r * 2 + col]; if (c) await face(c.back, c.source ? `${c.source.name}, p. ${c.source.page + 1}` : '', false); else if (r * 2 + (1 - col) < chunk.length) doc.addPage([W, H]); }
  }
  await st.finish();
  const { printBytes } = await import('../app/print');
  await printBytes(`Study cards (${cs.length})`, await doc.save(), { handling: 'labels', label: 'avery-8371', labelRun: 'sequence', duplex: 'long', cutGuides: true });
}
