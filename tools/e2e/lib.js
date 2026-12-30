// helpers in scope for every test (injected by cdp.mjs)
if (!window.__t) {
  window.__t = { errs: [] };
  addEventListener('error', e => __t.errs.push('error: ' + (e.message || e.error)));
  addEventListener('unhandledrejection', e => __t.errs.push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  const ce = console.error.bind(console);
  console.error = (...x) => { __t.errs.push('console: ' + x.map(String).join(' ').slice(0, 300)); ce(...x); };
}
// Native calls with effects outside the app (files, folders, keys, settings of the PC, other programs, servers) are answered "cancelled" (null; no files) and recorded, never run. Tauri's invoke and
// ipc are locked, so the guard sits on the two ways a call leaves the page: fetch to ipc.localhost, and WebView2's
// postMessage.
if (!window.__guard) {
  window.__guard = true; window.__native = window.__native || [];
  const BLOCK = /^(plugin:dialog\||plugin:opener\||plugin:shell\||open_link|open_pdf_link|print_pdf|cancel_job|scan_page|save_as|save_to|write_watch_file|file_away|context_menu|pdf_reader|pick_watch_folder|add_search_folder|remove_search_folder|forget_watch_folder|office_to_pdf|save_beside|save_picked|pick_|cut_save_end|review_done|open_with|open_in_acrobat|open_page|open_site_page|ask_languages_open|show_in_folder|write_site_file|finish_site_files|(?:trash|rename)_search_file|add_known_folder|set_autostart|set_tray|ai_(?:save_key|forget_address|ask_first_set|hidden_set|switch_set|ask$)|skill_set|brick_write|archive_(?:new|add|copy|drop|done)|incoming_(?:new|write|done|drop)|together_(?:pick|forget|write)|kept_(?:restore|forget)|rights_(?:call|keep$))/;
  const none = cmd => (cmd === 'pick_files' ? [] : null);
  const of = window.fetch.bind(window);
  window.fetch = (u, o) => { const s = String(u && u.url || u); const m = /^(?:https?:\/\/)?ipc\.localhost\/([^?#]+)/.exec(s) || /^ipc:\/\/localhost\/([^?#]+)/.exec(s); if (m) { const cmd = decodeURIComponent(m[1]); if (BLOCK.test(cmd) && !(window.__allowNative || []).includes(cmd)) { __native.push(cmd); return Promise.resolve(new Response(JSON.stringify(none(cmd)), { status: 200, headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } })); } } return of(u, o); };
  const wv = window.chrome && window.chrome.webview;
  if (wv) { const op = wv.postMessage.bind(wv); wv.postMessage = m => { try { const j = typeof m === 'string' ? JSON.parse(m) : m; if (j && BLOCK.test(j.cmd || '') && !(window.__allowNative || []).includes(j.cmd)) { __native.push(j.cmd); setTimeout(() => window.__TAURI_INTERNALS__.runCallback(j.callback, none(j.cmd)), 0); return; } } catch { } return op(m); }; }
}
const errs = () => { const e = __t.errs.splice(0); return e.length ? e : undefined; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const frames = (k = 2) => new Promise(r => { const f = () => (--k ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); });
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
const name = el => { if (!el) return '?'; let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; if (el.classList.length) s += '.' + [...el.classList].slice(0, 3).join('.'); const d = Object.entries(el.dataset || {})[0]; if (d) s += `[${d[0]}=${String(d[1]).slice(0, 20)}]`; const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30); return t ? `${s} "${t}"` : s; };
/** A real click: pointer and mouse events, then click, at the element's centre. */
async function click(target) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) throw new Error('not found: ' + target);
  el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o));
  el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o));
  el.dispatchEvent(new MouseEvent('click', o));
  await frames(3);
}
const key = async (k, opts = {}, el = document.activeElement || document.body) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })); await frames(2); };
/** Runs fn and counts what it costs: DOM changes, nodes added, long tasks, time. */
async function cost(fn, settle = 400) {
  let muts = 0, added = 0, long = 0;
  const mo = new MutationObserver(l => { muts += l.length; for (const m of l) added += m.addedNodes.length; });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  let po; try { po = new PerformanceObserver(l => { long += l.getEntries().length; }); po.observe({ type: 'longtask' }); } catch { }
  const t0 = performance.now(); const out = await fn(); const ms = Math.round(performance.now() - t0);
  await sleep(settle); mo.disconnect(); po?.disconnect();
  return { ms, muts, added, long, out };
}
const lum = c => { const srgb = /^color\(srgb/.test(c); const m = c.replace(/^color\(srgb/, '').match(/[\d.]+/g); if (!m) return null; let [r, g, b, a = 1] = m.map(Number); if (srgb) { r *= 255; g *= 255; b *= 255; } if (a < 0.5) return null; const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const bgOf = el => { for (let e = el; e; e = e.parentElement) { const l = lum(getComputedStyle(e).backgroundColor); if (l != null) return { l, el: e }; } return { l: lum(getComputedStyle(document.body).backgroundColor) ?? 1, el: document.body }; };
const dark = () => document.documentElement.dataset.theme === 'dark' || lum(getComputedStyle(document.body).backgroundColor) < 0.2;
/** Layout and colour problems among visible elements under root: clipped text, overlaps, off-screen, light boxes in dark mode, low contrast. */
function audit(root = document.body, skip = '.page, .pagecanvas, canvas, img, video, svg *, .rpage, .thumb, [data-page], .pdfpage, .swatch, .sheetgrid *, .cell') {
  const out = [], W = innerWidth, H = innerHeight, isDark = dark();
  const els = [...root.querySelectorAll('*')].filter(e => visible(e) && !e.closest(skip.split(',').map(s => s.trim()).filter(s => !s.includes(' ')).join(',')));
  for (const e of els) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (s.position === 'fixed' || e.matches('.menu, [role=menu], [role=dialog], dialog')) if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) out.push(['offscreen', name(e), [r.x, r.y, r.width, r.height].map(Math.round)]);
    const ownText = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (ownText && e.scrollWidth > e.clientWidth + 2 && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && e.clientWidth > 0) out.push(['clipped', name(e), e.scrollWidth + '>' + e.clientWidth]);
    if (isDark && !e.matches('input[type=checkbox], input[type=radio], input[type=color], .dot, .swatch, mark, kbd, .toast, .toast *') && r.width * r.height > 300) {
      const l = lum(s.backgroundColor); if (l != null && l > 0.7) out.push(['light-in-dark', name(e), s.backgroundColor]);
    }
    if (ownText && +s.opacity > 0.5) {
      const fg = lum(s.color), bg = bgOf(e).l; if (fg != null && bg != null) { const c = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05); if (c < 3) out.push(['low-contrast', name(e), c.toFixed(1)]); }
    }
  }
  // buttons that overlap a sibling button
  const btns = els.filter(e => e.matches('button, [role=tab], [role=menuitem], a, input, select'));
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const p = btns[i], q = btns[j]; if (p.contains(q) || q.contains(p) || p.parentElement !== q.parentElement) continue;
    const badge = e => getComputedStyle(e).position === 'absolute' && e.getBoundingClientRect().width * e.getBoundingClientRect().height < 1200; if (badge(p) || badge(q)) continue;
    const a = p.getBoundingClientRect(), b = q.getBoundingClientRect();
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ix > 3 && iy > 3) out.push(['overlap', name(p), name(q)]);
  }
  const seen = new Set(); return out.filter(x => { const k = x.join('|'); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 40);
}
/** App modules, the same instances the app uses (Vite dev server). */
const mod = p => {
  const hits = performance.getEntriesByType('resource').map(e => e.name).filter(n => n.split('?')[0].endsWith('/src/' + p));
  const t = u => +(u.match(/[?&]t=(\d+)/) || [0, 0])[1];
  const url = hits.sort((a, b) => t(b) - t(a))[0] || '/src/' + p;
  return import(/* @vite-ignore */ url);
};
/** Opens files from disk the way Recent and Explorer do (so they have a path). */
async function openPaths(paths) { const N = await mod('app/native.ts'), A = await mod('app/actions.ts'); await A.openFiles(await N.readPaths(paths)); await sleep(800); }
/** Closes a document; a "Save before closing?" question is answered Don't save (test copies are never kept). */
async function closeQuiet(A, id) {
  const p = A.closeDoc(id); let done = false; p.then(() => { done = true; }, () => { done = true; });
  for (let i = 0; i < 50 && !done; i++) { await sleep(100); const b = $$('button').find(b => visible(b) && /^don.t save$/i.test(b.textContent.trim())); if (b) b.click(); }
  await Promise.race([p, sleep(3000)]);
}
// the folder with the test PDFs (bill.pdf, scan.pdf, book.pdf, form.pdf…): set PDFBRICK_TEST_DIR before running cdp.mjs
const T = (window.__testDir || '').replace(/[\\/]?$/, '\\');
