// The print counter on the shop's PC: setting it up, the orders waiting, and the poster. It keeps running while the rest of
// PDFBrick is used (Back to PDFBrick); closing it ends it and throws the files away.
import { onLinux } from '../core/system';
import { esc, toast, chooseFiles } from '../app/dom';
import { isTauri } from '../app/native';
import { WEB_APP } from '../phone/link';
import { LANGS, currentLang, t, tn } from '../i18n/i18n';
import { sizeText } from '../library/files';
import { pairReady } from '../pair/link';
import { printers, type NativePrinter } from '../print/native';
import qrcode from 'qrcode-generator';
import { Desk, type Machine } from './desk';
import { newShop, posterLink, type ShopKeys } from './door';
import { EMPTY, amount, today, type Day, type Order, type ShopSettings } from './orders';

const KEY = 'pdfbrick.counter', DAY = 'pdfbrick.counter.day';
/** (while developing, a page without the Windows app can be given printers and a machine: window.__counter) */
const given = () => (import.meta.env.DEV ? (window as unknown as { __counter?: { printers: NativePrinter[]; machine: Machine } }).__counter : undefined);
export const counterReady = () => pairReady() && (isTauri() || !!given());
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast(t('This PC has no room to keep the counter\'s settings.'), 'bad'); } };
const X = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';

let el: HTMLElement | null = null, desk: Desk | null = null, saved: { keys: ShopKeys; settings: ShopSettings } | null = null, list: NativePrinter[] = [];
export const counterOpen = () => !!desk;
/** A counter was set up on this PC: only then is it on the start screen. Everyone else finds it in Print. */
export const counterSet = () => counterReady() && (!!desk || !!read(KEY));
export const counterWaiting = () => desk?.orders.waiting.length ?? 0;

export async function openCounter() {
  if (el) { el.hidden = false; el.querySelector<HTMLElement>('h1')?.focus(); return; }
  saved = read(KEY); el = document.createElement('div'); el.className = 'counter'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('Print counter'));
  document.body.append(el); el.addEventListener('click', onClick); el.addEventListener('keydown', e => { /* (keys here are not PDFBrick's own shortcuts) */ if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); });
  el.innerHTML = `<p class="ctr-load" role="status">${esc(t('Looking for printers…'))}</p>`;
  list = given()?.printers ?? await printers(true) ?? []; if (!el) return;
  if (saved) begin(); else setup();
}
const hide = () => { if (el) el.hidden = true; void import('./start-mark').then(m => m.mark()); };
function close() { desk?.stop(); desk = null; el?.remove(); el = null; void import('./start-mark').then(m => m.mark()); }

function begin() {
  desk?.stop();
  desk = new Desk(saved!.keys, saved!.settings, list, given()?.machine ?? lazy, read<Day>(DAY), { change: draw, day: d => keep(DAY, d), order: () => { if (saved!.settings.sound) ding(); } });
  desk.start(); draw();
}
/** The converters and the printer code load with the first order. */
const lazy: Machine = { toPdf: async (n, b) => (await import('./machine')).machine.toPdf(n, b), print: async (o, p, f) => (await import('./machine')).machine.print(o, p, f) };
function ding() { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.15, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.5); o.onended = () => void c.close(); } catch { /* no sound on this PC */ } }

const qrOf = () => { const q = qrcode(0, 'M'); q.addData(posterLink(saved!.keys, WEB_APP, saved!.settings.lang)); q.make(); return q; };
const about = (o: Order) => [tn(o.pages, '{n} page', '{n} pages') + (o.copies > 1 ? ` × ${o.copies}` : ''), o.colour ? t('colour') : t('black and white'), o.both ? t('both sides') : ''].filter(Boolean).join(', ');
function draw() {
  if (!el || !desk || el.querySelector('.ctr-setup')) return;
  const D = desk, s = saved!.settings, money = (n: number) => esc(amount(s.money, n)), all = D.orders.list, wait = all.filter(o => o.state === 'waiting'), work = all.filter(o => o.state !== 'waiting' && o.state !== 'done'), done = all.filter(o => o.state === 'done').reverse(), day = today(D.orders.day, Date.now());
  const state = D.elsewhere ? t('Opened on another PC') : D.open ? t('Taking orders') : t('Connecting…');
  if (!el.querySelector('.ctr-main')) el.innerHTML = `<header class="ctr-top"><h1 tabindex="-1">${esc(t('Print counter'))}</h1><span class="ctr-state" role="status"></span><div><button class="secondary press" data-c="hide">${esc(t('Back to PDFBrick'))}</button><button class="secondary press" data-c="poster">${esc(t('Print the poster'))}</button><button class="secondary press" data-c="setup">${esc(t('Settings'))}</button><button class="secondary press" data-c="close">${esc(t('Close the counter'))}</button></div></header>
    <div class="ctr-body"><main class="ctr-main"></main><aside class="ctr-side"><section class="ctr-qr"></section><section class="ctr-day"></section></aside></div>`;
  const put = (q: string, h: string) => { const x = el!.querySelector<HTMLElement>(q)!; if (x.dataset.was !== h) { const at = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-o]'), k = at && x.contains(at) ? `[data-o="${at.dataset.o}"][data-no="${at.dataset.no}"]` : '', open = !!x.querySelector('details[open]'); x.innerHTML = h; x.dataset.was = h; if (open) x.querySelector('details')?.setAttribute('open', ''); if (k) x.querySelector<HTMLElement>(k)?.focus(); } };
  put('.ctr-state', `<i class="${D.open ? 'on' : ''}"></i>${esc(state)}`);
  const row = (o: Order, body: string, cls = '') => `<li class="ctr-order ${cls}"><b class="ctr-no">${o.no}</b><div class="ctr-what"><strong dir="auto">${esc(o.name)}</strong><span>${esc(about(o))}</span>${o.why ? `<span class="ctr-why" role="alert">${esc(o.why)}</span>` : ''}</div>${body}</li>`;
  const btn = (o: Order, k: string, l: string, first = false) => `<button class="${first ? 'primary' : 'secondary'} press" data-o="${k}" data-no="${o.no}">${esc(l)}</button>`;
  const printedRow = (o: Order) => row(o, btn(o, 'paid', t('Print again')));
  put('.ctr-main', `<h2>${esc(t('Waiting to pay'))}</h2>${wait.length ? `<ul>${wait.map(o => row(o, `<b class="ctr-sum">${money(o.price)}</b><button class="secondary press ctr-x" data-o="remove" data-no="${o.no}" aria-label="${esc(t('Remove order {n}', { n: o.no }))}">${X}</button>${btn(o, 'paid', t('Paid, print'), true)}`)).join('')}</ul>` : `<p class="ctr-none">${esc(t('Orders come here when a customer scans the poster.'))}</p>`}
    ${work.length ? `<h2>${esc(t('Printing'))}</h2><ul>${work.map(o => row(o, o.state === 'failed' ? `${btn(o, 'remove', t('Remove'))}${btn(o, 'paid', t('Print again'), true)}` : `<span class="ctr-bar"><i style="width:${o.printed ? Math.min(100, o.printed / (o.pages * o.copies) * 100) : 4}%"></i></span><span>${esc(o.state === 'queued' ? t('Next') : t('Printing…'))}</span>`, o.state === 'failed' ? 'bad' : '')).join('')}</ul>` : ''}
    ${done.length ? `<h2>${esc(t('Printed'))}</h2><ul class="ctr-done">${done.slice(0, 8).map(printedRow).join('')}</ul>${done.length > 8 ? `<details><summary>${esc(tn(done.length - 8, 'and {n} more', 'and {n} more'))}</summary><ul class="ctr-done">${done.slice(8).map(printedRow).join('')}</ul></details>` : ''}` : ''}`);
  put('.ctr-qr', `<div class="qr">${qrOf().createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><p>${esc(t('Same code as the poster'))}</p>`);
  put('.ctr-day', `<h2>${esc(t('Today'))}</h2><dl><div><dt>${esc(t('Orders'))}</dt><dd>${day.orders}</dd></div><div><dt>${esc(t('Income'))}</dt><dd>${money(day.income)}</dd></div></dl>`);
}

async function onClick(e: Event) {
  const b = (e.target as Element).closest<HTMLElement>('[data-c],[data-o]'); if (!b) return;
  if (b.dataset.o && desk) { const o = desk.orders.list.find(x => String(x.no) === b.dataset.no); if (!o) return; if (b.dataset.o === 'paid') desk.paid(o); else desk.remove(o); return; }
  const k = b.dataset.c;
  if (k === 'hide') hide(); else if (k === 'setup') setup();
  else if (k === 'poster') { b.setAttribute('disabled', ''); try { await (await import('./poster')).printPoster(saved!.settings, qrOf()); } catch (x) { toast(t('Could not print: {error}', { error: (x as Error).message }), 'bad'); } finally { b.removeAttribute('disabled'); } }
  else if (k === 'close') { const n = desk?.orders.list.filter(o => o.state !== 'done').length ?? 0; if (!n || await (await import('../app/form')).ask(tn(n, '{n} order is not printed yet. Close the counter and delete its file?', '{n} orders are not printed yet. Close the counter and delete their files?'), t('Close the counter'))) close(); }
}

function setup() {
  const s: ShopSettings = { ...EMPTY, lang: currentLang(), money: currentLang() === 'bn' ? '৳' : '$', ...saved?.settings }, def = list.find(p => p.isDefault)?.name ?? list[0]?.name ?? '', col = list.find(p => p.colour)?.name ?? '';
  const pick = (id: string, now: string, l: NativePrinter[]) => `<select name="${id}">${l.map(p => `<option value="${esc(p.name)}"${p.name === now ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  const field = (l: string, h: string, hint = '') => `<label><span>${esc(l)}</span>${h}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
  el!.innerHTML = `<header class="ctr-top"><button type="button" class="secondary press ctr-back" data-back aria-label="${esc(t('Back'))}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button><h1 tabindex="-1">${esc(t('Print counter'))}</h1></header><form class="ctr-setup"><p class="ctr-lead">${esc(t('Customers scan a poster, send a file from their phone and pay you. You press Print.'))}</p>
    ${list.length ? '' : `<p class="ctr-why" role="alert">${esc((onLinux() ? t('No printer was found on this computer. Add one in its settings, then open the counter again.') : t('No printer was found on this PC. Add one in Windows, then open the counter again.')))}</p>`}
    <fieldset><legend>${esc(t('Shop'))}</legend>${field(t('Shop name'), `<input name="name" maxlength="60" required value="${esc(s.name)}">`)}${field(t('Customers\' language'), `<select name="lang">${LANGS.map(([c, l]) => `<option value="${c}"${c === s.lang ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}</fieldset>
    <fieldset><legend>${esc(t('Price of a page'))}</legend>${field(t('Currency sign'), `<input name="money" maxlength="6" required value="${esc(s.money)}">`)}${field(t('Black and white'), `<input name="bw" type="number" min="0" max="100000" step="0.01" required value="${s.bw || ''}">`)}${field(t('Colour'), `<input name="colour" type="number" min="0" max="100000" step="0.01" value="${s.colour ?? ''}">`, t('Leave empty for no colour printing'))}</fieldset>
    <fieldset><legend>${esc(t('Printers'))}</legend>${field(t('Black and white'), pick('printerBw', s.printerBw || def, list))}${field(t('Colour'), pick('printerColour', s.printerColour || col || def, list))}</fieldset>
    <fieldset><legend>${esc(t('Wi-Fi for customers'))}</legend>${field(t('Wi-Fi name'), `<input name="wifi" maxlength="32" value="${esc(s.wifi)}">`, t('Phones reach this PC best on the shop\'s Wi-Fi'))}${field(t('Wi-Fi password'), `<input name="wifiKey" maxlength="63" value="${esc(s.wifiKey)}">`, t('Printed on the poster as a code to scan'))}</fieldset>
    <fieldset><legend>${esc(t('Payment'))}</legend><div class="ctr-pay"><div>${s.pay ? `<img src="${esc(s.pay)}" alt="${esc(t('Your payment code'))}">` : ''}</div><button type="button" class="secondary press" data-pay>${esc(t('Choose a picture of your payment QR'))}</button>${s.pay ? `<button type="button" class="secondary press" data-nopay>${esc(t('Remove'))}</button>` : ''}</div><small>${esc(t('Customers see it with the amount. PDFBrick cannot check a payment: look at your phone before you press Print.'))}</small><label class="ctr-check"><input type="checkbox" name="sound"${s.sound ? ' checked' : ''}><span>${esc(t('Sound on a new order'))}</span></label></fieldset>
    <div class="row">${saved ? `<button type="button" class="secondary press" data-new>${esc(t('New poster code'))}</button>` : ''}<span></span><button type="button" class="secondary press" data-back>${esc(t('Cancel'))}</button><button class="primary press">${esc(saved ? t('Save') : t('Open the counter'))}</button></div></form>`;
  const f = el!.querySelector('form')!, val = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value.trim(); let fresh = false;
  const back = () => { f.remove(); if (saved && desk) { el!.innerHTML = ''; draw(); } else close(); };
  el!.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', back));
  f.querySelector('[data-new]')?.addEventListener('click', async () => { if (await (await import('../app/form')).ask(t('The poster on your counter stops working, and you print a new one. Do this when someone misuses the code.'), t('New poster code'))) { fresh = true; f.requestSubmit(); } });
  const picture = (h: string) => { s.pay = h; f.querySelector('.ctr-pay > div')!.innerHTML = h ? `<img src="${esc(h)}" alt="">` : ''; };
  f.querySelector('[data-nopay]')?.addEventListener('click', () => picture(''));
  f.querySelector('[data-pay]')!.addEventListener('click', async () => {
    const [x] = await chooseFiles('image/png,image/jpeg,image/webp', false); if (!x) return;
    try { const im = await createImageBitmap(x), k = Math.min(1, 700 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); picture(c.toDataURL('image/png')); }
    catch { toast(t('{name} ({size}) could not be read as a picture.', { name: x.name, size: sizeText(x.size) }), 'bad'); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const n = (k: string) => Math.max(0, Number(val(k)) || 0);
    const next: ShopSettings = { name: val('name'), lang: val('lang'), money: val('money'), bw: n('bw'), colour: val('colour') === '' ? null : n('colour'), printerBw: val('printerBw'), printerColour: val('printerColour'), wifi: val('wifi'), wifiKey: val('wifiKey'), pay: s.pay, sound: (f.elements.namedItem('sound') as HTMLInputElement).checked };
    const keys = saved && !fresh ? saved.keys : await newShop(), same = !!desk && !fresh; saved = { keys, settings: next }; keep(KEY, saved); el!.innerHTML = '';
    /* (orders that are waiting stay when only a price or a printer was changed) */
    if (same) { desk!.settings = next; draw(); } else begin();
  });
  el!.querySelector<HTMLElement>(saved ? 'h1' : '[name="name"]')!.focus();
}
