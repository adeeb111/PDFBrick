// Presenter mode: the page and its drawing full screen, with a laser pointer.
// Arrow keys / Page keys / click change page, Tab hides notes (clean screen), L toggles the laser,
// Esc ends. Page changes are instant: they are pressed many times in a talk.
import { controller, renderer, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { toPrims, toSvg } from '../draw/display';
import { withoutArt } from '../draw/pdf';
import { t } from '../i18n/i18n';
import type { DPage } from '../draw/model';

export function present(o: { docId: string; page: number; notes: boolean }) {
  let page = o.page, notes = o.notes, laser = true, token = 0;
  const el = document.createElement('div');
  el.className = 'present';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t('Presenting'));
  el.tabIndex = -1;
  el.innerHTML = `<div class="stage"><img alt=""><svg xmlns="http://www.w3.org/2000/svg"></svg><svg class="build" xmlns="http://www.w3.org/2000/svg"></svg></div><div class="dot" hidden></div>
    <div class="hud" role="status"></div>`;
  document.body.append(el);
  const img = el.querySelector('img')!, svg = el.querySelector('svg')!, over = el.querySelector<SVGSVGElement>('svg.build')!, stage = el.querySelector<HTMLElement>('.stage')!;
  const dot = el.querySelector<HTMLElement>('.dot')!, hud = el.querySelector<HTMLElement>('.hud')!;
  let hudTimer = 0;
  const say = (s: string) => { hud.textContent = s; hud.classList.add('on'); clearTimeout(hudTimer); hudTimer = window.setTimeout(() => hud.classList.remove('on'), 1600); };

  // what the page shows at this click: the items of its builds not reached yet are left out
  let step = 0;
  const builds = () => drawings.page(o.docId, page).builds ?? [];
  const without = (p: DPage, hide: Set<string>): DPage => (hide.size ? { ...p, frames: p.frames.filter(x => !hide.has(x.id)), pics: p.pics.filter(x => !hide.has(x.id)), covers: p.covers.filter(x => !hide.has(x.id)), boxes: p.boxes.filter(x => !hide.has(x.id)), ink: p.ink.filter(x => !hide.has(x.id)) } : p);
  const shown = () => without(drawings.page(o.docId, page), new Set(builds().slice(step).flatMap(b => b.ids)));
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = (dir: string | undefined, d = '100%') => (dir === 'r' ? `translateX(-${d})` : dir === 'u' ? `translateY(${d})` : dir === 'd' ? `translateY(-${d})` : `translateX(${d})`);
  /** The next click's items come in, with their effect (fade, fly in, zoom; appear is at once). */
  /* the build still coming in: a quick second click ends it at once (its items stay) before the next one starts */
  let running: Animation | null = null;
  const settle = () => { if (!running) return; running.onfinish = null; running.cancel(); running = null; svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set()); over.innerHTML = ''; };
  function reveal() {
    const b = builds()[step]; if (!b) return;
    settle();
    const p = drawings.page(o.docId, page), only = new Set(b.ids), others = new Set([...p.frames, ...p.pics, ...p.covers, ...p.boxes, ...p.ink].map(x => x.id).filter(id => !only.has(id)));
    step++;
    over.setAttribute('viewBox', svg.getAttribute('viewBox') ?? '');
    over.innerHTML = toSvg(toPrims(without(p, others), { notes: false, drawing: true }), new Set());
    const done = () => { if (over.innerHTML) { svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set()); over.innerHTML = ''; } };
    if (b.effect === 'appear' || calm()) { done(); return; }
    const frames: Keyframe[] = b.effect === 'fly' ? [{ transform: from(b.dir === 'u' ? 'd' : b.dir === 'd' ? 'u' : b.dir === 'l' ? 'r' : 'l', '40%'), opacity: 0 }, { transform: 'none', opacity: 1 }]
      : b.effect === 'zoom' ? [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }];
    running = over.animate(frames, { duration: 450, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    running.onfinish = () => { running = null; done(); };
  }
  /** The page coming in with the transition it was given in PowerPoint. */
  function arrive() {
    const tr = drawings.page(o.docId, page).transition;
    if (!tr || tr.kind === 'cut' || calm()) return;
    const ms = Math.min(1500, Math.max(150, tr.ms ?? 500)), easing = 'cubic-bezier(0.23, 1, 0.32, 1)';
    const frames: Keyframe[] = tr.kind === 'push' || tr.kind === 'cover' ? [{ transform: from(tr.dir) }, { transform: 'none' }]
      : tr.kind === 'wipe' ? [{ clipPath: tr.dir === 'r' ? 'inset(0 0 0 100%)' : tr.dir === 'u' ? 'inset(100% 0 0 0)' : tr.dir === 'd' ? 'inset(0 0 100% 0)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }]
      : tr.kind === 'split' ? [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }]
      : tr.kind === 'zoom' ? [{ transform: 'scale(0.85)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }];
    stage.animate(frames, { duration: ms, easing });
  }

  async function show(): Promise<number> {
    if (running) { running.onfinish = null; running.cancel(); running = null; }
    const my = ++token, rev = controller.current(o.docId), base = await withoutArt(rev.bytes);
    const key = base === rev.bytes ? o.docId : `${o.docId}#base`;   /* no drawn art: the file's own copy in the renderer */
    const doc = await renderer.sync(key, rev.id, base);
    const pg = doc.doc.pages[page];
    const W = pg.size.width, H = pg.size.height;
    const k = Math.min(innerWidth / W, innerHeight / H);
    Object.assign(stage.style, { width: `${W * k}px`, height: `${H * k}px` });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set());
    over.innerHTML = '';
    const src = await renderer.page(key, page, k * (devicePixelRatio || 1));
    if (my === token) img.src = src;
    return my;
  }

  const go = (d: number) => {
    // a click forward first brings in the page's next items; back takes the last ones out again
    if (d === 1 && step < builds().length) { reveal(); return; }
    if (d === -1 && step > 0) { step--; void show(); return; }
    const n = controller.current(o.docId).pageCount, next = Math.max(0, Math.min(n - 1, page + d));
    if (next === page) return;
    page = next;
    // going back shows a page as it ended; going forward starts it with nothing of its builds yet
    step = d < 0 ? builds().length : 0;
    /* (only for the page still in view: a quicker click may have moved on meanwhile) */
    void show().then(my => { if (d > 0 && my === token) arrive(); });
    say(t('Page {n} of {total}', { n: page + 1, total: n }));
  };
  /** A link straight to a page: that page from its start, whatever builds are still to come here. */
  const jump = (to: number) => {
    const n = controller.current(o.docId).pageCount; if (to < 0 || to >= n || to === page) return;
    page = to; step = 0;
    void show().then(my => { if (my === token) arrive(); });
    say(t('Page {n} of {total}', { n: page + 1, total: n }));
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
    /* (only a box already shown: one whose build has not come in yet cannot be clicked) */
    const link = shown().boxes.find(b => b.go && Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2);
    if (link) { jump(link.go! - 1); return; }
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
