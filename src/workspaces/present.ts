// Presenter mode: the page and its drawing full screen, with a laser pointer.
// Arrow keys / Page keys / click change page, Tab hides notes (clean screen), L toggles the laser,
// Esc ends. Page changes are instant: they are pressed many times in a talk.
import { controller, renderer, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { toPrims, toSvg } from '../draw/display';
import { withoutArt } from '../draw/pdf';
import { t } from '../i18n/i18n';

export function present(o: { docId: string; page: number; notes: boolean }) {
  let page = o.page, notes = o.notes, laser = true, token = 0;
  const el = document.createElement('div');
  el.className = 'present';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t('Presenting'));
  el.tabIndex = -1;
  el.innerHTML = `<div class="stage"><img alt=""><svg xmlns="http://www.w3.org/2000/svg"></svg></div><div class="dot" hidden></div>
    <div class="hud" role="status"></div>`;
  document.body.append(el);
  const img = el.querySelector('img')!, svg = el.querySelector('svg')!, stage = el.querySelector<HTMLElement>('.stage')!;
  const dot = el.querySelector<HTMLElement>('.dot')!, hud = el.querySelector<HTMLElement>('.hud')!;
  let hudTimer = 0;
  const say = (s: string) => { hud.textContent = s; hud.classList.add('on'); clearTimeout(hudTimer); hudTimer = window.setTimeout(() => hud.classList.remove('on'), 1600); };

  async function show() {
    const my = ++token, rev = controller.current(o.docId), base = await withoutArt(rev.bytes);
    const key = base === rev.bytes ? o.docId : `${o.docId}#base`;   /* no drawn art: the file's own copy in the renderer */
    const doc = await renderer.sync(key, rev.id, base);
    const pg = doc.doc.pages[page];
    const W = pg.size.width, H = pg.size.height;
    const k = Math.min(innerWidth / W, innerHeight / H);
    Object.assign(stage.style, { width: `${W * k}px`, height: `${H * k}px` });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = toSvg(toPrims(drawings.page(o.docId, page), { notes, drawing: true }), new Set());
    const src = await renderer.page(key, page, k * (devicePixelRatio || 1));
    if (my === token) img.src = src;
  }

  const go = (d: number) => {
    const n = controller.current(o.docId).pageCount, next = Math.max(0, Math.min(n - 1, page + d));
    if (next === page) return;
    page = next; void show(); say(t('Page {n} of {total}', { n: page + 1, total: n }));
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); end(); return; }
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1); }
    if (e.key === 'Tab') { e.preventDefault(); notes = !notes; void show(); say(notes ? t('Notes shown') : t('Clean screen: notes hidden')); }
    if (e.key.toLowerCase() === 'l') { laser = !laser; dot.hidden = !laser; say(laser ? t('Laser on') : t('Laser off')); }
  };
  const onMove = (e: PointerEvent) => {
    if (!laser) return;
    dot.hidden = false;
    dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  };
  const onClick = (e: MouseEvent) => {
    // a box that links to a page goes there; anywhere else turns the page
    const r = stage.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const x = ((e.clientX - r.left) / r.width) * vb.width, y = ((e.clientY - r.top) / r.height) * vb.height;
    const link = drawings.page(o.docId, page).boxes.find(b => b.go && Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2);
    if (link) { go(link.go! - 1 - page); return; }
    go(e.clientX > innerWidth / 3 ? 1 : -1);
  };
  const onResize = () => void show();

  function end() {
    clearTimeout(hudTimer);
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    el.remove();
    state.currentPage = page;
    refresh('workspace', 'status');
  }
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('click', onClick);
  addEventListener('resize', onResize);
  const onFs = () => { if (!document.fullscreenElement && el.isConnected && fsWasOn) end(); };
  document.addEventListener('fullscreenchange', onFs);
  let fsWasOn = false;
  el.requestFullscreen?.().then(() => { fsWasOn = true; }).catch(() => {});
  el.focus({ preventScroll: true });
  void show();
  say(t('Arrows change page · {tab} hides notes · {l} laser · {esc} ends', { tab: 'Tab', l: 'L', esc: 'Esc' }));
}
