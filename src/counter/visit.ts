// What a customer sees after scanning a shop's poster: choose a file, how to print it, then a number and how to pay.
// Nothing is installed, and the file goes straight to the shop's PC.
import { esc, chooseFiles } from '../app/dom';
import { LANGS, currentLang, setLang, t, tn, type Lang } from '../i18n/i18n';
import { sizeText } from '../library/files';
import { Pair } from '../pair/link';
import { knock, readPoster } from './door';
import { LIMITS, amount } from './orders';

/** iPhones hand over a photo as JPEG when the list does not name their own kind. */
const TAKES = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.rtf,.txt';
interface Shop { name: string; money: string; bw: number; colour: number | null; both: boolean; pay: boolean }
type Step = 'joining' | 'pick' | 'sending' | 'reading' | 'how' | 'placed' | 'off';

export async function visitShop(at: HTMLElement, hash: string) {
  const poster = readPoster(hash), theirs = LANGS.find(([c]) => c === poster?.lang)?.[0]; if (theirs && theirs !== currentLang()) await setLang(theirs);
  document.documentElement.classList.add('sendonly'); at.innerHTML = '<main class="sendpage shoppage"><header></header><div class="visit"></div><footer></footer></main>';
  const head = at.querySelector<HTMLElement>('header')!, box = at.querySelector<HTMLElement>('.visit')!, foot = at.querySelector<HTMLElement>('footer')!;
  let shop: Shop | null = null, pair: Pair | null = null, step: Step = 'joining', why = '', file: File | null = null, pages = 0, copies = 1, colour = false, both = false, took: { no: number; price: number; ahead: number; s: string } | null = null, pay = '', mineOff = 0, stop: AbortController | null = null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0), price = () => amount(shop!.money, Math.round(pages * copies * (colour && shop!.colour !== null ? shop!.colour : shop!.bw) * 100) / 100);
  const say = (w: string) => `<p class="pairbad" role="alert">${esc(w)}</p>`, big = (k: string, l: string) => `<button class="mb-sharego press" data-v="${k}">${esc(l)}</button>`, quiet = (k: string, l: string) => `<button class="mb-sharego press pairstop" data-v="${k}">${esc(l)}</button>`;
  const spin = (w: string) => `<p class="mb-shwait" role="status"><i></i><span>${esc(w)}</span></p>`;
  const draw = () => {
    document.title = shop?.name || t('Print from your phone');
    head.innerHTML = `<img src="./favicon.svg" alt="" width="36" height="36"><b dir="auto">${esc(shop?.name || t('Print from your phone'))}</b>${theirs && theirs !== 'en' ? `<button class="press visitlang" data-v="lang" lang="${currentLang() === 'en' ? theirs : 'en'}">${esc(currentLang() === 'en' ? LANGS.find(([c]) => c === theirs)![1] : 'English')}</button>` : ''}`;
    foot.innerHTML = `<p>${esc(t('Your file goes straight to this shop\'s PC and is deleted there within 10 minutes of printing.'))}</p>`;
    const opt = (k: string, on: boolean, l: string, small: string) => `<button class="press visitopt" data-v="${k}" aria-pressed="${on}"><b>${esc(l)}</b><small>${esc(small)}</small></button>`, each = (n: number) => t('{price} a page', { price: amount(shop!.money, n) });
    box.innerHTML = step === 'joining' ? spin(t('Connecting to the shop…'))
      : step === 'off' ? `${took ? ticket() : ''}${say(why)}${took && took.s !== 'done' ? '' : big('again', t('Try again'))}`
      : step === 'pick' ? `<h1>${esc(t('What do you want to print?'))}</h1>${why ? say(why) : ''}${big('pick', t('Choose a file'))}<p class="mb-note">${esc(t('PDF, photo, Word, Excel or PowerPoint'))}</p>`
      : step === 'sending' ? `<div class="pairgo" role="status"><b dir="auto">${esc(file!.name)}</b><small>${esc(sizeText(file!.size))}</small><i><b style="width:0"></b></i></div>${quiet('stop', t('Stop'))}`
      : step === 'reading' ? spin(t('Counting the pages…'))
      : step === 'how' ? `<div class="visitfile"><b dir="auto">${esc(file!.name)}</b><small>${esc(tn(pages, '{n} page', '{n} pages'))}</small></div>
        <div class="visitcard"><div class="visitrow"><span>${esc(t('Copies'))}</span><div><button class="press" data-v="less" aria-label="${esc(t('One copy fewer'))}"${copies < 2 ? ' disabled' : ''}>−</button><output aria-live="polite">${copies}</output><button class="press" data-v="more" aria-label="${esc(t('One copy more'))}"${copies >= LIMITS.copies ? ' disabled' : ''}>+</button></div></div>
        ${shop!.colour !== null ? `<div class="visitopts">${opt('bw', !colour, t('Black and white'), each(shop!.bw))}${opt('colour', colour, t('Colour'), each(shop!.colour))}</div>` : ''}
        ${shop!.both && pages > 1 ? `<label class="visitrow"><span>${esc(t('Print on both sides'))}</span><input type="checkbox" role="switch" data-v="both"${both ? ' checked' : ''}></label>` : ''}</div>
        <div class="visitsum"><span>${esc(tn(pages, '{n} page', '{n} pages'))} × ${copies}</span><b>${esc(price())}</b></div>${big('order', t('Send to the shop'))}${quiet('drop', t('Choose another file'))}`
      : ticket() + (took!.s === 'waiting' ? quiet('cancel', t('Cancel this order')) : '') + (took!.s === 'done' || took!.s === 'gone' || took!.s === 'removed' ? big('next', t('Print another file')) : '');
  };
  const ticket = () => {
    const o = took!, words: Record<string, string> = { waiting: t('Pay {price} at the counter', { price: amount(shop!.money, o.price) }), printing: t('Printing now'), wait: t('The shop is looking at the printer'), done: t('Ready. Collect it at the counter'), gone: t('Ready. Collect it at the counter'), removed: o.no === mineOff ? t('You cancelled this order') : t('The shop removed this order') };
    return `<div class="visitno" role="status"><h1>${esc(t('Your number'))}</h1><output>${o.no}</output><p>${esc(words[o.s] ?? words.waiting)}</p></div>${o.s === 'waiting' && pay ? `<img class="visitpay" src="${esc(pay)}" alt="${esc(t('The shop\'s payment code'))}">` : ''}${o.s === 'waiting' && o.ahead ? `<p class="mb-note">${esc(tn(o.ahead, '{n} order is ahead of you', '{n} orders are ahead of you'))}</p>` : ''}`;
  };
  const off = (w: string) => { step = 'off'; why = w; draw(); };
  const told = (k: string) => ({ kind: t('This kind of file cannot be printed here. Send a PDF, a photo or a Word file.'), locked: t('This file is locked with a password. Remove the password and send it again.'), damaged: t('This file could not be opened. Try saving it as a PDF.'), long: t('This file has too many pages to print here. Ask at the counter.'), full: t('The shop has too many orders just now. Try again in a few minutes.'), shop: t('The shop\'s PC could not get this file ready. Try again, or ask at the counter.') }[k] ?? t('This file could not be opened. Try saving it as a PDF.'));
  const heard = (d: unknown) => {
    const m = (d ?? {}) as Record<string, unknown>;
    if (m.k === 'shop') { shop = { name: String(m.name ?? '').slice(0, 80), money: String(m.money ?? '').slice(0, 8), bw: num(m.bw), colour: m.colour === null ? null : num(m.colour), both: m.both === true, pay: m.pay === true }; if (step === 'joining') { step = 'pick'; draw(); } }
    else if (m.k === 'file' && step === 'reading') { pages = Math.max(1, Math.floor(num(m.pages))); copies = 1; both = shop!.both && pages > 1; step = 'how'; draw(); }
    else if (m.k === 'bad') { why = told(String(m.why)); step = 'pick'; draw(); }
    else if (m.k === 'took') { took = { no: Math.floor(num(m.no)), price: num(m.price), ahead: Math.floor(num(m.ahead)), s: 'waiting' }; step = 'placed'; draw(); navigator.vibrate?.(15); }
    else if (m.k === 'at' && took && m.no === took.no) { const was = took.s; took.s = String(m.s); if (typeof m.ahead === 'number') took.ahead = Math.floor(num(m.ahead)); if (step === 'placed' || step === 'off') draw(); if (took.s === 'done' && was !== 'done') navigator.vibrate?.([60, 60, 60]); }
  };
  const join = async () => {
    step = 'joining'; why = ''; draw(); pair?.stop();
    if (!poster) { off(t('This code cannot be read. Scan the poster again.')); return; }
    const r = await knock(poster);
    if (r === 'closed') { off(t('The print counter is closed just now. Ask at the counter.')); return; }
    if (r === 'busy') { off(t('The shop has too many orders just now. Try again in a few minutes.')); return; }
    if (r === 'offline') { off(t('There is no connection. Check your internet and try again.')); return; }
    const mine = pair = new Pair(r, 'phone', {
      max: 5 * 1024 * 1024, word: heard,
      state: x => { if (mine !== pair) return; if (x === 'failed') off(t('Your phone could not reach the shop\'s PC. Join the shop\'s Wi-Fi and try again.')); else if (x === 'off') off(took && took.s !== 'done' && took.s !== 'gone' && took.s !== 'removed' ? t('The connection ended, but the shop has your order. Keep your number.') : t('The connection to the shop ended.')); },
      progress: (d, of, sending) => { const w = sending ? box.querySelector<HTMLElement>('.pairgo i b') : null; if (w) w.style.width = `${d / Math.max(1, of) * 100}%`; },
      file: f => { if (f.blob && f.type.startsWith('image/')) { if (pay) URL.revokeObjectURL(pay); pay = URL.createObjectURL(f.blob); if (step === 'placed') draw(); } },
    });
    void pair.start();
  };
  const choose = async () => {
    const [f] = await chooseFiles(TAKES, false); if (!f || !pair) return; file = f; why = ''; step = 'sending'; draw(); stop = new AbortController();
    /* (the count can come back before the last word of the sending) */
    try { const going = pair.send(f, 1, stop.signal); await going; if ((step as Step) === 'sending') { step = 'reading'; draw(); } }
    catch (e) { if ((step as Step) === 'off') return; const m = (e as Error).message; why = m === 'stopped' ? '' : m === 'large' ? t('This file is too large to print here.') : t('The file could not be sent. Try again.'); step = 'pick'; draw(); }
  };
  at.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v; if (!k) return;
    if (k === 'lang') { await setLang(currentLang() === 'en' ? theirs as Lang : 'en'); draw(); }
    else if (k === 'pick') await choose(); else if (k === 'stop') stop?.abort(); else if (k === 'again') { took = null; await join(); }
    else if (k === 'drop' || k === 'next') { step = 'pick'; why = ''; took = null; draw(); }
    else if (k === 'less' || k === 'more') { copies = Math.min(LIMITS.copies, Math.max(1, copies + (k === 'more' ? 1 : -1))); draw(); box.querySelector<HTMLElement>(`[data-v="${k}"]:not([disabled])`)?.focus(); }
    else if (k === 'bw' || k === 'colour') { colour = k === 'colour'; draw(); box.querySelector<HTMLElement>(`[data-v="${k}"]`)?.focus(); }
    else if (k === 'both') both = !both;
    else if (k === 'order') { pair?.note({ k: 'order', copies, colour, both }); (e.target as HTMLButtonElement).disabled = true; }
    else if (k === 'cancel' && took) { mineOff = took.no; pair?.note({ k: 'cancel', no: took.no }); }
  });
  await join();
}
