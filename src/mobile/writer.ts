// Write and Slides on a phone: the text at reading size across the screen, one bar of tools above the keyboard, and
// panels that take the keyboard's place. The text boxes are the editor's own (workspaces/edit.ts), only laid out again
// by CSS (mobile.css, .phw), so what is saved is what the PC saves. "Page view" shows the printed page.
import { esc, toast } from '../app/dom';
import { icons } from '../ui/icons';
import { controller, renderer, state } from '../app/state';
import { drawings } from '../draw/store';
import { toPrims, toSvg } from '../draw/display';
import { withoutArt } from '../draw/pdf';
import { onKept, openedAs, keptOf } from '../app/kept';
import { t, tn } from '../i18n/i18n';
import { quoteStyle } from '../text/word';

export interface Editor {
  /** A Write document (else a deck, or a PDF's text boxes). */
  doc: () => boolean; deck: () => boolean; id: () => string; name: () => string;
  run: (cmd: string) => void; pop: (kind: string, v: string) => void; openPop: (kind: string, from: HTMLElement) => void;
  saveSel: () => void; restoreSel: () => HTMLElement | null; forgetSel: () => void; insertHtml: (html: string) => void; after: () => void;
  format: () => { family: string; size: number } | null;
  /** A picture taken now, put in as a picked one is. */
  camera: () => void; headings: () => void;
  addSlide: () => Promise<void>; copySlide: () => Promise<void>; dropSlide: () => Promise<void>;
  /** Shows a page (slide) in the editor; the same page again draws it afresh. */
  go: (page: number) => Promise<void>;
}
type View = 'text' | 'list' | 'slide' | 'page';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const G = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'), list: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  picture: svg('<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/>'), hide: svg('<path d="M3 5h18v10H3zM7 8.500h.01M11 8.500h.01M15 8.500h.01M8 12h8M9 19l3 2 3-2"/>'),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'), table: svg('<path d="M4 5h16v14H4zM4 10h16M10 5v14"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'), own: svg('<path d="m4 20 1-4L16 5l3 3L8 19z"/>'),
  chart: svg('<path d="M5 20V11M12 20V5M19 20v-6M3 20h18"/>'), pbreak: svg('<path d="M6 3v6h12V3M6 21v-6h12v6M3 12h3M10 12h4M18 12h3"/>'),
  all: svg('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>'), copy: svg('<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'), page: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>'),
  play: svg('<path d="M8 5v14l11-7z"/>'), design: svg('<path d="M4 5h16v14H4zM4 10h16"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'),
  left: svg('<path d="M4 6h16M4 12h10M4 18h13"/>'), centre: svg('<path d="M4 6h16M7 12h10M6 18h12"/>'), right: svg('<path d="M4 6h16M10 12h10M7 18h13"/>'),
  more: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g></svg>',
  mark: svg('<path d="m5 16 9-9 4 4-9 9H5zM4 21h16"/>'),
};

let host: HTMLElement | null = null, ed: Editor, off: (() => void)[] = [];
/** The editor's text is laid out for the phone now, so its boxes' heights on screen are not those of the page. */
export const reflowed = () => !!host?.isConnected && !document.body.classList.contains('ph-chrome') && (host.dataset.view === 'text' || host.dataset.view === 'slide');

export function mountWriter(root: HTMLElement, editor: Editor) {
  unmountWriter();
  host = root; ed = editor;
  root.classList.add('phw');
  root.insertAdjacentHTML('afterbegin', '<header class="phw-top"></header>');
  root.querySelector('.phw-top')!.after(Object.assign(document.createElement('div'), { className: 'phw-list' }), Object.assign(document.createElement('div'), { className: 'phw-pre' }));
  root.insertAdjacentHTML('beforeend', `<div class="phw-foot"><button class="press" data-w="design">${G.design}<span>${esc(t('Design'))}</span></button><button class="press on" data-w="present">${G.play}<span>${esc(t('Present'))}</span></button></div>${bar()}<div class="phw-panel" hidden></div>`);
  view(ed.doc() ? 'text' : ed.deck() ? 'list' : 'page');
  /* a tap on the bar or a panel leaves the caret, and the keyboard, where they are */
  const hold = (e: Event) => { if ((e.target as Element).closest('.phw-bar, .phw-panel')) e.preventDefault(); };
  root.addEventListener('mousedown', hold);
  root.addEventListener('pointerdown', () => { spent = performance.now() - popShut < 50; }, true);
  root.addEventListener('click', onTap);
  const vv = window.visualViewport;
  const fit = () => {
    if (!host) return;
    host.style.setProperty('--vh', `${vv?.height ?? innerHeight}px`); host.style.setProperty('--vt', `${vv?.offsetTop ?? 0}px`);
    host.classList.toggle('kbd', !!vv && innerHeight - vv.height > 120);
    requestAnimationFrame(showCaret);
  };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  let wait = 0;
  const moved = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => { showCaret(); paintPanel(); }); };
  document.addEventListener('selectionchange', moved);
  const chrome = new MutationObserver(rs => { if (rs.some(r => (r.oldValue ?? '').includes('ph-chrome') !== document.body.classList.contains('ph-chrome'))) void ed.go(state.currentPage); });
  const pops = new MutationObserver(() => { if (root.querySelector<HTMLElement>('.pop')!.hidden) popShut = performance.now(); });
  pops.observe(root.querySelector('.pop')!, { attributes: true, attributeFilter: ['hidden'] });
  chrome.observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  /* the phone's Back: a slide goes back to the list, the page to the text, before Write itself closes */
  const back = (e: Event) => { if (stepOut()) e.preventDefault(); };
  document.addEventListener('pdfbrick:phone-back', back);
  /* iPhone and iPad zoom the page in when small text gets the caret, and never back out */
  const meta = /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) ? document.querySelector('meta[name="viewport"]') : null, was = meta?.getAttribute('content') ?? '';
  meta?.setAttribute('content', `${was}, maximum-scale=1`);
  let draw = 0;
  const changed = () => { say('…'); clearTimeout(draw); draw = window.setTimeout(() => { if (host?.dataset.view === 'slide') void preview(); if (host?.dataset.view === 'list') void list(); }, 250); };
  off = [drawings.on(changed), onKept(ok => say(ok ? 'ok' : 'no')), () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); document.removeEventListener('selectionchange', moved); chrome.disconnect(); pops.disconnect(); document.removeEventListener('pdfbrick:phone-back', back); meta?.setAttribute('content', was); clearTimeout(draw); }];
  fit();
}
export function unmountWriter() { off.forEach(f => f()); off = []; host = null; panel = ''; }

const bar = () => {
  const b = (k: string, label: string, inner: string, st = '') => `<button class="press" data-w="${k}"${st ? ` data-state="${st}" aria-pressed="false"` : ''} aria-label="${esc(label)}">${inner}</button>`;
  return `<div class="phw-bar" role="toolbar" aria-label="${esc(t('Formatting'))}">${b('add', t('Insert'), G.plus)}${b('style', t('Text style'), '<span>Aa</span>')}${b('bold', t('Bold'), '<b>B</b>', 'bold')}${b('italic', t('Italic'), '<i>I</i>', 'italic')}${b('bullets', t('Bullets'), G.list, 'ul')}${b('picture', t('Picture'), G.picture)}${b('hide', t('Hide the keyboard'), G.hide)}</div>`;
};

// ---------------------------------------------------------------- which screen
function view(v: View) {
  if (!host) return;
  host.dataset.view = v; shut(); head();
  for (const f of host.querySelectorAll<HTMLElement>('.frames .ork-frame')) f.style.zoom = '';
  if (v === 'list') void list();
  if (v === 'slide') { fields(); void preview(); }
}
const count = () => controller.current(ed.id()).pageCount;
function head() {
  const h = host?.querySelector('.phw-top'); if (!h) return;
  const v = host!.dataset.view as View, b = (k: string, l: string, ic: string) => `<button class="iconbtn press" ${k} aria-label="${esc(l)}">${ic}</button>`;
  const title = v === 'slide' ? t('Slide {n} of {total}', { n: state.currentPage + 1, total: count() }) : ed.name();
  h.innerHTML = `${b(v === 'text' || v === 'list' || (v === 'page' && !ed.doc() && !ed.deck()) ? 'data-ph="back"' : 'data-w="out"', t('Back'), icons.back)}<div><b dir="auto">${esc(title)}</b><small>${esc(v === 'slide' ? ed.name() : v === 'page' ? t('Page view') : v === 'list' ? tn(count(), '{n} slide', '{n} slides') : '')}</small></div>${b('data-ph="undo"', t('Undo'), icons.undo)}${v === 'slide' || v === 'page' ? '' : b('data-ph="save"', t('Save'), icons.save)}${b('data-w="more"', t('More'), G.more)}${v === 'slide' ? `<button class="phw-done press" data-w="out">${esc(t('Done'))}</button>` : ''}`;
  say(said);
}
let said: '' | 'ok' | 'no' | '…' = '';
/** Under the name: whether what was typed is kept on the phone yet. */
function say(s: typeof said) {
  said = s;
  const el = host?.dataset.view === 'text' ? host.querySelector('.phw-top small') : null; if (!el) return;
  const words = s === 'ok' ? t('Saved on this phone') : s === '…' ? t('Saving…') : s === 'no' ? t('Not kept on this phone: save it') : keptOf(ed.id()) && openedAs(keptOf(ed.id())!) ? t('Saved on this phone') : t('Nothing written yet');
  if (el.textContent !== words) el.textContent = words;
}
/** One step back inside the editor; false when there is none. */
function stepOut(): boolean {
  if (!host || document.body.classList.contains('ph-chrome')) return false;
  if (panel) { shut(); return true; }
  const v = host.dataset.view;
  if (v === 'slide') { leaveText(); view('list'); return true; }
  if (v === 'page' && (ed.doc() || ed.deck())) { view(ed.doc() ? 'text' : 'slide'); void ed.go(state.currentPage).then(() => { if (host?.dataset.view === 'slide') view('slide'); }); return true; }
  return false;
}
const leaveText = () => { (document.activeElement as HTMLElement | null)?.blur?.(); };

// ---------------------------------------------------------------- slides
let turn = 0;
/** A slide as it will be shown: the page's picture with its boxes and drawings over it. */
async function picture(at: number, width: number): Promise<HTMLElement> {
  const id = ed.id(), rev = controller.current(id), base = await withoutArt(rev.bytes), key = base === rev.bytes ? id : `${id}#base`;
  const l = await renderer.sync(key, rev.id, base), s = l.doc.pages[at].size, el = document.createElement('span');
  el.className = 'phw-pic'; el.style.aspectRatio = `${s.width} / ${s.height}`;
  const src = await renderer.page(key, at, width / s.width * (devicePixelRatio || 1));
  el.innerHTML = `<img alt="" src="${src}"><svg viewBox="0 0 ${s.width} ${s.height}" aria-hidden="true">${toSvg(toPrims(drawings.page(id, at), { notes: false, drawing: true }), new Set())}</svg>`;
  return el;
}
const words = (html: string) => { const d = new DOMParser().parseFromString(html, 'text/html'); return (d.body.textContent ?? '').trim(); };
const titleOf = (at: number) => { const f = drawings.page(ed.id(), at).frames.filter(x => !/^(LY|FT)/.test(x.id)); return words((f.find(x => /title/i.test(x.ph ?? '') && !/^sub/i.test(x.ph ?? '')) ?? f[0])?.html ?? '').slice(0, 80); };
async function list() {
  const box = host?.querySelector<HTMLElement>('.phw-list'), my = ++turn; if (!box) return;
  const n = count(), pics: HTMLElement[] = [];
  for (let i = 0; i < n; i++) { pics.push(await picture(i, 176)); if (my !== turn || !host) return; }
  const top = box.scrollTop;
  box.innerHTML = `${pics.map((_, i) => `<button class="phw-slide press" data-slide="${i}" aria-label="${esc(t('Slide {n}', { n: i + 1 }))}"><span class="phw-n">${i + 1}</span><span class="phw-at"></span><b dir="auto">${esc(titleOf(i))}</b></button>`).join('')}<button class="phw-slide phw-new press" data-w="addslide"><span class="phw-n"></span><span class="phw-pic">${G.plus}<b>${esc(t('Add slide'))}</b></span></button>`;
  box.querySelectorAll('.phw-at').forEach((e, i) => e.replaceWith(pics[i]));
  box.scrollTop = top;
  const s = host?.dataset.view === 'list' ? host.querySelector('.phw-top small') : null; if (s) s.textContent = tn(n, '{n} slide', '{n} slides');
}
async function preview() {
  const box = host?.querySelector<HTMLElement>('.phw-pre'), my = ++turn; if (!box) return;
  const p = await picture(state.currentPage, Math.min(innerWidth - 32, 420));
  if (my === turn && host?.dataset.view === 'slide') { box.replaceChildren(p); fields(); }
}
/** The slide's text boxes one under the other, in the order they are read, each with its name and at one size. */
function fields() {
  if (!host) return;
  const p = drawings.page(ed.id(), state.currentPage);
  const order = [...p.frames].sort((a, b) => Math.abs(a.y - b.y) > 8 ? a.y - b.y : a.x - b.x).map(f => f.id);
  for (const b of host.querySelectorAll<HTMLElement>('.frames .ork-box')) {
    const f = p.frames.find(x => x.id === b.dataset.id), fr = b.querySelector<HTMLElement>('.ork-frame'); if (!f || !fr) continue;
    b.style.order = String(order.indexOf(f.id));
    b.classList.toggle('phw-off', fr.contentEditable === 'false' || /^FT/.test(f.id));
    b.dataset.label = /^sub/i.test(f.ph ?? '') ? t('Subtitle') : /title/i.test(f.ph ?? '') ? t('Title') : f.ph || fr.querySelector('li') ? t('Points') : t('Text');
    const el = fr.querySelector('span, li, p, h1, h2, h3') ?? fr, px = parseFloat(getComputedStyle(el).fontSize) || 17;
    fr.style.zoom = String(17 / px); fr.style.setProperty('--z', String(17 / px));
  }
}

// ---------------------------------------------------------------- the panels
let panel: '' | 'add' | 'style' = '';
/** The keyboard goes while a panel is open, and comes back after: the caret stays in the text all the while. */
const keyboard = (on: boolean) => { for (const f of host?.querySelectorAll<HTMLElement>('.frames .ork-frame') ?? []) if (on) f.removeAttribute('inputmode'); else f.setAttribute('inputmode', 'none'); };
function shut() {
  const was = panel; panel = '';
  const p = host?.querySelector<HTMLElement>('.phw-panel'); if (p) { p.hidden = true; p.innerHTML = ''; }
  host?.querySelectorAll('.phw-bar [aria-expanded]').forEach(b => b.removeAttribute('aria-expanded'));
  if (was) keyboard(true);
}
function open(k: 'add' | 'style') {
  if (panel === k) { shut(); return; }
  shut(); panel = k; keyboard(false);
  host!.querySelector(`.phw-bar [data-w="${k}"]`)?.setAttribute('aria-expanded', 'true');
  const p = host!.querySelector<HTMLElement>('.phw-panel')!;
  p.dataset.kind = k; p.innerHTML = k === 'add' ? addPanel() : stylePanel(); p.hidden = false;
  paintPanel(); requestAnimationFrame(showCaret);
}
function addPanel() {
  const b = (k: string, l: string, ic: string) => `<button class="press" data-w="${k}">${ic}<span>${esc(l)}</span></button>`;
  const own = b('own', t('Drawing'), G.own), table = b('table', t('Table'), G.table), pic = b('picture', t('Picture'), G.picture), cam = b('camera', t('Camera'), G.camera);
  return ed.doc() ? [pic, cam, table, b('link', t('Link'), G.link), own, b('chart', t('Chart'), G.chart), b('pbreak', t('Page break'), G.pbreak), b('all', t('All tools'), G.all)].join('')
    : [pic, cam, table, own, b('copyslide', t('Copy slide'), G.copy), b('dropslide', t('Remove slide'), G.trash), b('page', t('Move things'), G.page), b('all', t('All tools'), G.all)].join('');
}
function stylePanel() {
  const b = (k: string, l: string, inner: string, st = '') => `<button class="press" data-w="${k}" aria-label="${esc(l)}"${st}>${inner}</button>`, on = (s: string) => ` data-state="${s}" aria-pressed="false"`, al = (s: string) => ` data-align="${s}" aria-pressed="false"`;
  const styles = ed.doc() ? `<div class="phw-row">${([['title', t('Title')], ['h1', t('Heading')], ['normal', t('Body')], ['quote', quoteStyle()]] as const).map(([k, l]) => `<button class="sty press s-${k}" data-w="sty-${k}" data-style="${k}" aria-pressed="false">${esc(l)}</button>`).join('')}</div>` : '';
  return `${styles}<div class="phw-row">${b('bold', t('Bold'), '<b>B</b>', on('bold'))}${b('italic', t('Italic'), '<i>I</i>', on('italic'))}${b('underline', t('Underline'), '<u>U</u>', on('underline'))}${b('strike', t('Strikethrough'), '<s>S</s>', on('strike'))}${b('mark', t('Highlight'), G.mark)}</div>
    <div class="phw-row phw-font"><button class="press" data-w="family"><span class="phw-fam"></span>${G.down}</button><span class="phw-size">${b('shrink', t('Smaller'), '−')}<output></output>${b('grow', t('Larger'), '+')}</span></div>
    <div class="phw-row">${b('left', t('Align left'), G.left, al('left'))}${b('center', t('Centre'), G.centre, al('center'))}${b('right', t('Align right'), G.right, al('right'))}${b('bullets', t('Bullets'), G.list, on('ul'))}${b('numbering', t('Numbering'), '<span>1. 2.</span>', on('ol'))}</div>`;
}
function paintPanel() {
  if (panel !== 'style' || !host) return;
  const f = ed.format(); if (!f) return;
  const fam = host.querySelector('.phw-fam'), size = host.querySelector('.phw-size output');
  if (fam) fam.textContent = f.family; if (size) size.textContent = String(f.size);
}

// ---------------------------------------------------------------- taps
const RUN = new Set(['bold', 'italic', 'underline', 'strike', 'bullets', 'numbering', 'left', 'center', 'right', 'grow', 'shrink']);
/** When the editor's own list (fonts, designs) was last put away: the tap that did it does nothing else. */
let popShut = 0, spent = false;
async function onTap(e: MouseEvent) {
  if (spent) return;
  const el = e.target as Element, slide = el.closest<HTMLElement>('[data-slide]')?.dataset.slide;
  if (slide) { await openSlide(Number(slide)); return; }
  const b = el.closest<HTMLElement>('[data-w]'), k = b?.dataset.w; if (!b || !k || !host) return;
  e.stopPropagation();
  /* (kept while the caret is still in the text: a picker or a form takes the focus) */
  ed.saveSel();
  if (RUN.has(k)) { ed.run(k); paintPanel(); return; }
  if (k.startsWith('sty-')) { ed.pop('styles', k.slice(4)); paintPanel(); return; }
  if (k === 'mark') { ed.pop('hilite', marked() ? 'transparent' : '#FFF59D'); return; }
  if (k === 'add' || k === 'style') { open(k); return; }
  if (k === 'hide') { shut(); leaveText(); return; }
  if (k === 'out') { stepOut(); return; }
  if (k === 'family' || k === 'design') { ed.openPop(k, b); return; }
  if (k === 'more') { await more(); return; }
  if (k === 'present') { await (await import('../workspaces/present')).present({ docId: ed.id(), page: 0, notes: false }); return; }
  if (k === 'addslide') { await ed.addSlide(); await openSlide(state.currentPage); return; }
  shut();
  /* on a slide these are things of their own, never put inside the text being typed */
  if (!ed.doc()) { leaveText(); ed.forgetSel(); }
  if (k === 'picture' || k === 'own' || k === 'chart' || k === 'pbreak') ed.run(k);
  else if (k === 'camera') ed.camera();
  else if (k === 'table') await table();
  else if (k === 'link') await link();
  else if (k === 'all') await everyTool();
  else if (k === 'page') await pageView();
  else if (k === 'copyslide') { await ed.copySlide(); await openSlide(state.currentPage); }
  else if (k === 'dropslide') {
    if (count() < 2) { toast(t('A deck keeps at least one slide.')); return; }
    await ed.dropSlide(); view('list');
  }
}
const marked = () => { const n = getSelection()?.anchorNode, el = (n?.nodeType === 1 ? n : n?.parentElement) as HTMLElement | null; const c = el && el.closest('.ork-frame') ? el.closest<HTMLElement>('[style*="background"]') : null; return !!c && !c.matches('.ork-frame'); };
async function openSlide(i: number) { await ed.go(i); view('slide'); host?.querySelector('.editstage')?.scrollTo(0, 0); }
async function pageView() { leaveText(); view('page'); await ed.go(state.currentPage); }

async function more() {
  const { phoneMore } = await import('../ui/phonetop'), v = host?.dataset.view;
  await phoneMore([
    ['share', 'sharing', t('Share'), ed.doc() ? t('As a PDF, a Word file, pictures or words') : t('As a PDF, a PowerPoint file, pictures or words'), async () => (await import('../phone/share')).shareOpen(ed.id(), ed.doc() ? 'doc' : 'ppt')],
    ['redo', 'rotate', t('Redo'), t('Puts back what Undo took away'), () => ed.run('redo')],
    ...(v !== 'page' && v !== 'list' ? [['page', 'page', t('Page view'), ed.doc() ? t('The pages as they print') : t('Move and size things on the slide'), () => void pageView()] as const] : []),
    ...(ed.doc() ? [['heads', 'contents', t('Headings'), t('Go to a heading in this document'), () => ed.headings()] as const] : []),
  ].map(x => x as [string, string, string, string, () => void]), () => void everyTool());
}
/** Things that go on a slide by themselves, not into the words being typed. */
const OWN = new Set(['table', 'picture', 'own', 'chart', 'ins:chart', 'code', 'newslide']);
/** Every tool of the ribbon as a list; what the caret is in (a table, a picture) comes first. */
async function everyTool() {
  if (!host) return;
  const root = host, tabs = [...root.querySelectorAll<HTMLElement>('.wtab:not([hidden])')], groups = [...root.querySelectorAll<HTMLElement>('.wribbon .rgroup:not([hidden])')];
  const parts = [...tabs.filter(b => b.classList.contains('ctxtab')), ...tabs.filter(b => !b.classList.contains('ctxtab'))]
    .map(b => ({ id: b.dataset.tab!, label: b.textContent!.trim(), from: groups.filter(g => { const on = g.dataset.g === 'save' ? ['home'] : (g.dataset.tabs ?? '').split(' '); /* (what Home shares with another part is listed there) */ return on.includes(b.dataset.tab!) && (b.dataset.tab !== 'home' || on.length === 1); }) }));
  /* (undo, save and the headings have their own places; the text box is drawn with a mouse) */
  (await import('./alltools')).allTools(parts, ['undo', 'redo', 'save', 'saveas', 'nav', 'textbox', 'pdftext', 'boxsize', 'selpane'], b => {
    if (host !== root) return;
    if (!ed.doc() && OWN.has(b.dataset.cmd ?? b.dataset.pop ?? '')) { leaveText(); ed.forgetSel(); } else ed.restoreSel();
    if (b.dataset.cmd === 'editmaster') void pageView();
    b.click();
  });
}
async function table() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Table'), [{ k: 'number', id: 'r', label: t('Rows'), value: 3, min: 1, max: 100 }, { k: 'number', id: 'c', label: t('Columns'), value: 3, min: 1, max: 20 }], t('Insert'));
  if (v) ed.pop('table', `${v.r}x${v.c}`);
}
async function link() {
  const picked = getSelection()?.toString().trim() ?? '';
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Link'), [{ k: 'text', id: 'url', label: t('Web address'), value: /^https?:\/\//i.test(picked) ? picked : '', placeholder: 'https://' }, { k: 'text', id: 'text', label: t('Words shown'), value: picked }], t('Insert'));
  if (!v) return;
  const url = webAddress(String(v.url)); if (!url) { toast(t('That is not a web address.'), 'bad'); return; }
  if (!ed.restoreSel()) { toast(t('Tap in the text where the link goes.')); return; }
  ed.insertHtml(`<a href="${esc(url)}">${esc(String(v.text).trim() || url)}</a>`); ed.after();
}
/** What was typed as a full address (https:// put before a bare one), or '' when it is none. */
export function webAddress(s: string): string {
  const x = s.trim(), full = /^(https?:\/\/|mailto:)/i.test(x) ? x : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) ? `mailto:${x}` : /^[^\s/:]+\.[^\s]{2,}$/.test(x) ? `https://${x}` : '';
  return /[\s"<>]/.test(full) ? '' : full;
}

/** Keeps the caret in sight: above the bar and the keyboard, below the header. */
function showCaret() {
  if (!reflowed()) return;
  const s = getSelection(), stage = host!.querySelector<HTMLElement>('.editstage'); if (!s?.rangeCount || !stage) return;
  const n = s.focusNode, el = (n?.nodeType === 1 ? n : n?.parentElement) as HTMLElement | null, fr = el?.closest<HTMLElement>('.ork-frame');
  if (!fr || !stage.contains(fr) || document.activeElement !== fr) return;
  const r = document.createRange(); try { r.setStart(n!, s.focusOffset); } catch { return; }
  const at = r.getClientRects()[0] ?? el!.getBoundingClientRect(), v = stage.getBoundingClientRect(), b = fr.getBoundingClientRect(), box = fr.parentElement!.getBoundingClientRect();
  /* (older Safari measures inside a zoomed box in the box's own units) */
  const k = b.width && Math.abs(box.width / b.width - 1) > 0.1 ? box.width / b.width : 1, top = at.top * k, low = at.bottom * k;
  if (low > v.bottom - 16) stage.scrollTop += low - v.bottom + 40; else if (top < v.top + 8) stage.scrollTop -= v.top - top + 24;
}
