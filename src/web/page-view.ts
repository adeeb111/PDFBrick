// Web Studio: a page whose own scripts draw or uncover it. Scripts never run in the editing view, so such a page looked
// empty. What the page has but keeps hidden until a script runs is uncovered there (in the view only: what is saved
// keeps the page's own rules); a page with nothing in it but scripts can be shown as it looks, walled off
// (src-tauri/src/pageview.rs), when the person presses the button.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

const MEDIA = 'img,svg,canvas,video,iframe,input,button,select,textarea,hr,table';
const says = (e: Element) => [...e.childNodes].some(n => n.nodeType === 3 && !!n.textContent?.trim()) || (e.matches(MEDIA) && !e.closest('pb-keep'));
const seen = (e: Element, win: Window): boolean => {
  const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
  if (win.getComputedStyle(e).visibility !== 'visible') return false;
  for (let p: Element | null = e; p; p = p.parentElement) if (Number(win.getComputedStyle(p).opacity) < 0.05) return false;
  return true;
};
const parts = (doc: Document) => [...doc.body.querySelectorAll<HTMLElement>('*')].filter(e => !e.closest('pb-keep,script,style,template,noscript') && says(e));
/** Whether nothing of the page can be seen. */
export function isBlank(doc: Document): boolean { const win = doc.defaultView!; return !parts(doc).some(e => seen(e, win)); }

/** Uncovers, in the editing view, what waits for a script: on a page with nothing to see, everything that is hidden; on
 *  another, only what is see-through and stands in the flow of the page (a menu or a tip laid over it stays closed).
 *  The elements are named by their data-pb number, in a style sheet of the view. How many were uncovered. */
export function uncover(doc: Document): number {
  const win = doc.defaultView!, blank = isBlank(doc), rules = new Map<string, string>();
  let sheet = doc.head.querySelector<HTMLStyleElement>('style[data-pb-uncover]');
  if (!sheet) { sheet = doc.createElement('style'); sheet.setAttribute('data-pb-uncover', ''); doc.head.append(sheet); }
  const add = (e: HTMLElement, css: string) => { const n = e.getAttribute('data-pb'); if (!n) return; rules.set(n, `${rules.get(n) ?? ''}${css}`); };
  /* (hidden inside hidden: each round uncovers one layer more) */
  for (let round = 0; round < 5; round++) {
    const before = [...rules.values()].join().length;
    for (const e of doc.body.querySelectorAll<HTMLElement>('*')) {
      if (e.closest('pb-keep,script,style,template,noscript,head') || !(says(e) || [...e.querySelectorAll('*')].some(says))) continue;
      const st = win.getComputedStyle(e), over = st.position === 'fixed' || st.position === 'absolute';
      if (blank && st.display === 'none') { add(e, 'display:block!important;'); continue; }
      if (over && !blank) continue;
      if (Number(st.opacity) < 0.05) add(e, 'opacity:1!important;transform:none!important;animation:none!important;transition:none!important;');
      if (st.visibility === 'hidden' && (!e.parentElement || blank || win.getComputedStyle(e.parentElement).visibility === 'visible')) add(e, 'visibility:visible!important;');
    }
    const text = [...rules].map(([n, css]) => `[data-pb="${n}"]{${css}}`).join('');
    if (text.length === sheet.textContent!.length && [...rules.values()].join().length === before) break;
    sheet.textContent = text;
  }
  return rules.size;
}

const inApp = () => '__TAURI_INTERNALS__' in window;
/** The page's own files put into it (a frame that may load nothing): what `find` gives as an address in place of theirs. */
export function whole(src: string, find: { url: (u: string) => string | null; text: (u: string) => string | null }): string {
  const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag), at = (m: RegExpExecArray | null) => (m ? m[1] ?? m[2] ?? m[3] ?? '' : '');
  return src
    .replace(/<script\b[^>]*\ssrc\s*=[^>]*>\s*<\/script\s*>/gi, tag => { const text = find.text(at(attr(tag, 'src'))); return text === null ? tag : `${tag.slice(0, tag.indexOf('>') + 1).replace(/\ssrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '')}${text.replace(/<\/script/gi, '<\\/script')}</script>`; })
    .replace(/<link\b[^>]*>/gi, tag => { if (!/stylesheet/i.test(at(attr(tag, 'rel')))) return tag; const text = find.text(at(attr(tag, 'href'))); return text === null ? tag : `<style>${text.replace(/<\/style/gi, '<\\/style')}</style>`; })
    .replace(/<(?:img|source|video|audio)\b[^>]*>/gi, tag => tag.replace(/(\s(?:src|poster)\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/gi, (all, k: string, v: string) => { const u = find.url(v.replace(/^["']|["']$/g, '')); return u ? `${k}"${u}"` : all; }));
}
/** Whether the page fetches scripts from the internet, which it cannot do when it is shown here. */
export const needsInternet = (src: string) => /<script\b[^>]*\ssrc\s*=\s*["']?\s*(?:https?:)?\/\//i.test(src) || /\bimport\s*(?:[^'"();]*from\s*)?\(?\s*["']https?:/i.test(src);

/** The panel over an editing view with nothing to see: why, and the button that shows the page. */
export function emptyPanel(host: HTMLElement, o: { page: () => Promise<string>; outside: () => boolean; path?: () => string | undefined; bad: (why: string) => void }) {
  host.querySelector('.wsempty')?.remove();
  const box = document.createElement('div'); box.className = 'wsempty';
  const browser = inApp() && !!o.path?.();
  box.innerHTML = `<div class="wsemptybox"><b>${esc(t('This page is drawn by its scripts'))}</b><p>${esc(o.outside() ? t('It fetches them from the internet, so it shows in your web browser, not here.') : inApp() ? t('There is nothing in it to edit until they run. You can look at it here, cut off from the internet and your files.') : t('There is nothing in it to edit until they run.'))}</p>
    <div class="row">${inApp() ? `<button class="${o.outside() && browser ? 'secondary' : 'primary'} press" data-show>${esc(t('Show the page'))}</button>` : ''}${browser ? `<button class="${o.outside() ? 'primary' : 'secondary'} press" data-out>${esc(t('Open in browser'))}</button>` : ''}<button class="secondary press" data-hide>${esc(t('Edit anyway'))}</button></div></div>`;
  host.append(box);
  /* its tab goes behind: a page that runs (its sound, its timers) is stopped */
  host.closest('.webstudio')?.addEventListener('pb-park', () => { if (box.isConnected && box.classList.contains('shown')) { let_go(); emptyPanel(host, o); } });
  const let_go = () => { if (inApp()) void import('@tauri-apps/api/core').then(c => c.invoke('show_page', new Uint8Array())).catch(() => {}); };
  box.addEventListener('click', e => void (async () => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.hide !== undefined) { box.remove(); return; }
    if (b.dataset.back !== undefined) { let_go(); emptyPanel(host, o); return; }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      if (b.dataset.out !== undefined) { await invoke('open_page', { path: o.path!()! }); return; }
      const id = await invoke<number>('show_page', new TextEncoder().encode(await o.page())), f = document.createElement('iframe');
      /* no same-origin: the page's scripts can reach nothing of the app */
      f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('referrerpolicy', 'no-referrer'); f.title = t('The page as it looks');
      f.src = /windows|android/i.test(navigator.userAgent) ? `http://pbpage.localhost/${id}` : `pbpage://localhost/${id}`;
      box.classList.add('shown');
      box.innerHTML = `<div class="wsemptybar"><span>${esc(t('Only to look at: the page as its scripts draw it.'))}</span>${browser ? `<button class="secondary press" data-out>${esc(t('Open in browser'))}</button>` : ''}<button class="secondary press" data-back>${esc(t('Close the view'))}</button></div>`;
      box.append(f);
    } catch (x) { o.bad(String((x as Error)?.message ?? x)); }
  })());
}
