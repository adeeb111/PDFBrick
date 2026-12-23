// New ▸ From a sentence: slides, a spreadsheet, a document or a web page written by the model the person chose in
// Settings ▸ Intelligence. The model only says what goes in it (make-file.ts lays it out and refuses what does not fit
// its shape); a mistake, a formula that gives an error included, goes back to it once with what was wrong. As with every
// request, nothing leaves this PC before the person has seen it and pressed Send (client.ts).
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import type { MakeKind } from './make-file';

const KINDS: { id: MakeKind; name: () => string; hint: () => string }[] = [
  { id: 'deck', name: () => t('Slides'), hint: () => t('8 slides on moving to a new office, for the board') },
  { id: 'sheet', name: () => t('Spreadsheet'), hint: () => t('A monthly budget for a family of four, with totals and a chart') },
  { id: 'doc', name: () => t('Document'), hint: () => t('A one-page policy on working from home') },
  { id: 'page', name: () => t('Web page'), hint: () => t('A page for a small bakery: opening hours, prices, how to find it') },
];
const HOW: Record<MakeKind, string> = {
  deck: `A slide deck: {"title","look","slides":[…]}. look is Plain, Paper, Night, Forest or Harbour. Each slide has a layout, a title and what the layout takes: cover, section, closing (text); points (text, lines); columns (columns: 2 or 3 of {title, lines}); numbers (numbers: 2 to 4 of {value, label}); table (rows, the first the headings); chart (chart: {type, labels, series: [{name, values}]}, lines); steps (lines, without numbers in front: they are drawn); quote (text; only words the request gives). Start with a cover. Mix the layouts to suit what is said. At most 5 short lines on a slide, a title that says the point, and what to say in notes. Make 8 to 12 slides unless a number is asked for.`,
  sheet: `A workbook: {"title","sheets":[{"name","rows","formats","total","chart"}]}. rows: lists of values, the first row the headings, so the first row of data is row 2. Every figure that follows from others is a formula: a text starting with =, English function names, commas between values, like "=SUM(B2:B9)". A total adds the rows above it and never its own cell: with data in rows 2 to 9 the total in row 10 is "=SUM(B2:B9)". Numbers are numbers, not texts; 12 percent is 0.12; dates are texts like "2026-03-01"; codes and phone numbers are texts. formats is a list of words, one for each column, each of text, number, currency, percent, date. total is true when the last row is a total. chart (when it helps): {type, range, title}, type bar, line or pie, range the headings and the data without the total row, like "A1:B9". Example: {"title":"Trip","sheets":[{"name":"Costs","rows":[["Item","Cost"],["Train",120],["Hotel",300],["Total","=SUM(B2:B3)"]],"formats":["text","currency"],"total":true,"chart":{"type":"pie","range":"A1:B3","title":"Costs"}}]}`,
  doc: `A Word document: {"title","blocks":[{"kind","text"|"items"|"rows"}]}. kind: heading 1, heading 2, heading 3, paragraph, quote (text); bullets, numbers (items); table (rows, the first the headings). The title is not repeated as a heading.`,
  page: `One web page: {"title","accent","sections":[{"kind","title","text","items":[{"title","text"}],"rows","button"}]}. accent is a colour like #2457c5. kind: hero (title, text, button; first), text, cards (items), steps (items), numbers (items: title the figure), questions (items: question and answer), table (rows), action (last: title, text, button). 5 to 8 sections.`,
};
const SYSTEM = (k: MakeKind) => `You write the content of a file. Reply with one JSON object and nothing else.\n${HOW[k]}\nWrite in the language of the request. Write real, finished sentences. Do not invent facts about real people or companies, customers' words, prices or results: where only the person can know it, write what goes there in square brackets, like [date]. Example figures in a chart or sheet are fine when the request has none, but say in the text that they are examples.`;

/** The words after "make me a deck about …", when a line asks for a new file. */
export function makingOf(text: string): { kind: MakeKind; ask: string } | null {
  const m = /^(?:please )?(?:make|create|build|write|draft)(?: me)? (?:an? |some |the )?((?:\S+ ){0,4}?)(slide ?deck|deck|slides|presentation|powerpoint|spreadsheet|excel (?:file|sheet)|workbook|web ?page|word document)\b(.*)$/is.exec(text.trim());
  /* (only with a subject: "make slides from this PDF" and "make a spreadsheet" are other things) */
  if (!m || !/^\s*(?:\([^)]*\)\s*)?(?:about|on|for|to|that|with|of|explaining|showing|comparing|:)\s*\S+/i.test(m[3]) || /\b(this|these|that|my|the) (pdf|file|document|table|page|sheet|selection)s?\b/i.test(text)) return null;
  const w = m[2].toLowerCase(); return { kind: /sheet|excel|workbook/.test(w) ? 'sheet' : /web/.test(w) ? 'page' : /word/.test(w) ? 'doc' : 'deck', ask: text.trim() };
}

type Ask = (system: string, user: string, shape: object) => Promise<string | null>;
/** Asks for the content, and once more with what was wrong. Null: not sent, or stopped. */
export async function written<T>(kind: MakeKind, wish: string, ask: Ask, read: (raw: string) => Promise<T>): Promise<T | null> {
  const { SHAPES } = await import('./make-file'), first = await ask(SYSTEM(kind), wish, SHAPES[kind]); if (first === null) return null;
  let why: string; try { return await read(first); } catch (e) { why = String((e as Error)?.message ?? e); }
  const again = await ask(SYSTEM(kind), `${wish}\n\nYour first answer was:\n${first.slice(0, 40_000)}\n\nIt could not be used: ${why}\nReply with the whole corrected JSON object.`, SHAPES[kind]);
  return again === null ? null : read(again);
}

const fileName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '') || t('New file');
/** Makes it and opens it; false when it was not sent or stopped. */
export async function makeAndOpen(kind: MakeKind, wish: string, ask: Ask): Promise<boolean> {
  const M = await import('./make-file');
  if (kind === 'deck') {
    const d = await written(kind, wish, ask, async r => { const spec = M.readDeck(r); return { name: fileName(spec.title || spec.slides[0].title), pages: await M.pagesOf(spec) }; }); if (!d) return false;
    await (await import('./newfile')).newPresentation(d.pages, M.SLIDE, `${d.name}.pdf`); return true;
  }
  if (kind === 'sheet') {
    const d = await written(kind, wish, ask, async r => {
      const spec = M.readSheets(r), book = await M.bookSheets(spec), { bookCalc } = await import('./book-calc'), { bookProblems } = await import('./changes'), bad = bookProblems(book, bookCalc(() => book));
      if (bad.length) throw Object.assign(new Error(bad.slice(0, 12).map(p => `${p.where}: ${p.problem}`).join('; ')), { book: { name: fileName(spec.title || book[0].name), book } });
      return { name: fileName(spec.title || book[0].name), book, bad: 0 };
    }).catch(e => { /* (still an error the second time: opened all the same, and said) */ const b = (e as { book?: { name: string; book: import('./sheet-io').Sheet[] } }).book; if (b) return { ...b, bad: 1 }; throw e; });
    if (!d) return false; (await import('./sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: d.name, book: d.book }); if (d.bad) toast(t('Some formulas give an error. Look at the cells that start with #.'), 'bad'); return true;
  }
  if (kind === 'doc') { const d = await written(kind, wish, ask, async r => M.readDoc(r)); if (!d) return false; await (await import('./newfile')).newDocument(undefined, M.docHtml(d), `${fileName(d.title)}.pdf`); return true; }
  const { currentLang } = await import('../i18n/i18n'), d = await written(kind, wish, ask, async r => M.readPage(r)); if (!d) return false;
  await (await import('../web/studio')).openStudio({ name: `${fileName(d.title)}.html`, src: await M.webPage(d, currentLang()) }); return true;
}

/** To Settings, where the model is chosen. */
export async function toModels() { const S = await import('../app/state'); S.state.atStart = false; S.state.workspace = 'settings'; S.refresh('chrome', 'workspace'); setTimeout(() => document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }), 300); }
/** The window: what to make, what it is about, Make. */
export async function openMake(kind: MakeKind = 'deck', wish = '') {
  document.querySelector('.makedlg')?.closest('.dialog-wrap')?.remove();
  const { complete, notReady } = await import('../ai/client'), { aiSwitch } = await import('../ai/switch'), wrap = document.createElement('div'), before = document.activeElement as HTMLElement | null; wrap.className = 'dialog-wrap';
  const why = aiSwitch() === 'ask' ? notReady() : t('This needs an AI model, and AI is set to something else in Settings.');
  wrap.innerHTML = `<form class="dialog wide makedlg" role="dialog" aria-modal="true" aria-label="${esc(t('From a sentence'))}"><h2>${esc(t('From a sentence'))}</h2>
    <div class="mkinds" role="radiogroup" aria-label="${esc(t('Make'))}">${KINDS.map(k => `<label><input type="radio" name="kind" value="${k.id}"${k.id === kind ? ' checked' : ''}><span>${esc(k.name())}</span></label>`).join('')}</div>
    <textarea name="wish" rows="4" dir="auto" maxlength="8000" aria-label="${esc(t('What is it about?'))}" required></textarea>
    <p class="hint" data-say role="status">${esc(why ?? t('Your model writes it, PDFBrick lays it out. Check the facts before you use it.'))}</p>
    <div class="row"><button type="button" class="secondary press" data-close>${esc(t('Cancel'))}</button>${why ? `<button type="button" class="primary press" data-set>${esc(t('Choose a model'))}</button>` : `<button class="primary press" data-make>${esc(t('Make'))}</button>`}</div></form>`;
  const form = wrap.querySelector('form')!, box = form.elements.namedItem('wish') as HTMLTextAreaElement, say = wrap.querySelector<HTMLElement>('[data-say]')!, make = wrap.querySelector<HTMLButtonElement>('[data-make]');
  const now = () => (form.elements.namedItem('kind') as RadioNodeList).value as MakeKind, hint = () => { box.placeholder = KINDS.find(k => k.id === now())!.hint(); };
  let stop: AbortController | null = null;
  const close = () => { stop?.abort(); wrap.remove(); before?.focus?.(); };
  box.value = wish; hint(); form.addEventListener('change', hint);
  wrap.querySelector('[data-close]')!.addEventListener('click', () => { if (stop) { stop.abort(); return; } close(); });
  wrap.querySelector('[data-set]')?.addEventListener('click', () => { close(); void toModels(); });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  form.addEventListener('submit', e => { e.preventDefault(); if (!make || stop || !box.value.trim()) return; void (async () => {
    const mine = stop = new AbortController(), t0 = Date.now(), busy = (on: boolean) => { make.disabled = on; box.readOnly = on; form.querySelectorAll<HTMLInputElement>('[name="kind"]').forEach(r => { r.disabled = on; }); wrap.querySelector('[data-close]')!.textContent = on ? t('Stop') : t('Cancel'); say.classList.remove('bad'); };
    const kind = now(), tick = setInterval(() => { say.textContent = t('Writing… {n} s', { n: Math.round((Date.now() - t0) / 1000) }); }, 1000); busy(true); say.textContent = t('Writing…');
    let cut = false, ok = false, bad = '';
    try { ok = await makeAndOpen(kind, box.value.trim(), (s, u, shape) => { cut = false; return complete(s, u, undefined, () => { cut = true; }, shape, { stop: mine.signal, lane: 'make', long: true }); }); }
    catch (x) { bad = t('The model’s answer could not be used: {why}', { why: String((x as Error)?.message ?? x) }); }
    clearInterval(tick); stop = null;
    if (ok) { wrap.remove(); return; } if (!wrap.isConnected) return;
    busy(false); say.textContent = bad || (cut ? t('The model stopped before it was done. Ask for less, or choose a larger model.') : t('Nothing was made.')); say.classList.toggle('bad', !!bad || cut);
  })(); });
  document.body.append(wrap); box.focus();
}
