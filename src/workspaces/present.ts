// Presenter mode: the page and its drawing full screen, with a laser pointer.
// Arrow keys / Page keys / click change page, Tab hides notes (clean screen), L toggles the laser,
// Esc ends. Page changes are instant: they are pressed many times in a talk.
// Presenter view: the person presenting sees the slide, the next one, the speaker notes and the time, while a second
// window (the projector or second screen) shows the audience only the slide; Rehearse keeps how long each slide took.
import { controller, renderer, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { toPrims, toSvg } from '../draw/display';
import { withoutArt } from '../draw/pdf';
import { t } from '../i18n/i18n';
import { esc } from '../core/esc';
import type { DPage } from '../draw/model';
import { hiddenAt } from '../office/pptx-timing';
import { packageOf } from '../office/origin';
import { MediaLayer, mediaReader, type MediaWord } from './present-media';
import { isUnfilled, without as itemsWithout } from '../office/slide-items';

/** The words the speaker has for a page: its sticky notes and what was put on the notes layer (PowerPoint's speaker
 *  notes come in as these). */
export function speakerNotes(p: DPage): string {
  const off = (l?: string) => l === 'notes';
  const plain = (h: string) => h.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return [...p.notes.map(n => n.text), ...p.boxes.filter(b => off(b.layer)).map(b => b.text), ...p.texts.filter(x => off(x.layer)).map(x => x.text), ...p.frames.filter(f => off(f.layer)).map(f => plain(f.html)), ...p.tables.filter(x => off(x.layer)).map(x => x.rows.map(r => r.join('  ')).join('\n'))]
    .map(x => x.trim()).filter(Boolean).join('\n\n');
}
const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(x).padStart(2, '0')}`; };
/** The channel the audience's window listens on. */
export const CHANNEL = 'pdfbrick-present';

export function present(o: { docId: string; page: number; notes: boolean; presenter?: boolean; rehearse?: boolean }) {
  let page = o.page, notes = o.notes, laser = true, token = 0;
  /* a hidden slide is not where the show starts: the first one shown from there */
  { const n0 = controller.current(o.docId).pageCount; let p0 = page; while (p0 < n0 - 1 && drawings.page(o.docId, p0).hidden) p0++; if (drawings.page(o.docId, p0).hidden) { p0 = page; while (p0 > 0 && drawings.page(o.docId, p0).hidden) p0--; } if (!drawings.page(o.docId, p0).hidden) page = p0; }
  const pv = !!(o.presenter || o.rehearse);
  /* (in presenter view the slide is always drawn without the notes layer: it is what the audience sees) */
  if (pv) notes = false;
  const el = document.createElement('div');
  el.className = pv ? 'present pv' : 'present';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', t('Presenting'));
  el.tabIndex = -1;
  const stageHtml = '<div class="stage"><img alt=""><svg xmlns="http://www.w3.org/2000/svg"></svg><svg class="build" xmlns="http://www.w3.org/2000/svg"></svg></div>';
  const btn = (k: string, label: string, title = label) => `<button class="secondary press" data-pv="${k}" title="${esc(title)}">${esc(label)}</button>`;
  el.innerHTML = pv ? `<div class="pv-main">${stageHtml}</div>
    <aside class="pv-side">
      <div class="pv-top"><span class="pv-time" dir="ltr" title="${esc(t('Time since the start'))}"></span><span class="pv-slide"></span><span class="spacer"></span><span class="pv-clock" dir="ltr"></span></div>
      <div class="pv-tbtns">${btn('pause', t('Pause'))}${btn('restart', t('Restart timer'))}</div>
      <div class="pv-next"><span class="pv-label">${esc(t('Next'))}</span><div class="pv-nstage"><img alt=""><svg xmlns="http://www.w3.org/2000/svg"></svg></div><span class="pv-end" hidden>${esc(t('End of the presentation'))}</span></div>
      <div class="pv-nhead"><span class="pv-label">${esc(t('Notes'))}</span><span class="spacer"></span>${btn('small', 'A−', t('Smaller notes'))}${btn('big', 'A+', t('Bigger notes'))}</div>
      <div class="pv-notes" dir="auto" tabindex="0"></div>
      <div class="pv-foot">${btn('prev', '←', t('Back'))}<span class="pv-count"></span>${btn('next', '→', t('Next'))}<span class="spacer"></span>${btn('black', t('Black screen'), t('Black screen (B)'))}${btn('audience', t('Audience window'), t('Open the audience window again, for the projector or second screen'))}${btn('end', t('End'), t('End (Esc)'))}</div>
    </aside><div class="dot" hidden></div><div class="hud" role="status"></div>`
    : `${stageHtml}<div class="dot" hidden></div><div class="hud" role="status"></div>`;
  /* (a finger has no Esc) */
  const phone = document.body.classList.contains('mobile');
  if (phone) el.insertAdjacentHTML('beforeend', `<button class="pr-x" data-close aria-label="${esc(t('End'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`);
  document.body.append(el);
  const img = el.querySelector<HTMLImageElement>('.stage img')!, svg = el.querySelector<SVGSVGElement>('.stage svg')!, over = el.querySelector<SVGSVGElement>('svg.build')!, stage = el.querySelector<HTMLElement>('.stage')!;
  /* the space the slide fills: the whole screen, or the presenter view's left part */
  const room = () => { const m = el.querySelector<HTMLElement>('.pv-main'); return m ? { w: m.clientWidth - 24, h: m.clientHeight - 24 } : { w: innerWidth, h: innerHeight }; };
  const dot = el.querySelector<HTMLElement>('.dot')!, hud = el.querySelector<HTMLElement>('.hud')!;
  let hudTimer = 0;
  const say = (s: string) => { hud.textContent = s; hud.classList.add('on'); clearTimeout(hudTimer); hudTimer = window.setTimeout(() => hud.classList.remove('on'), 1600); };

  // what the page shows at this click: the items of its builds not reached yet are left out
  let step = 0;
  /* (a build whose items were all deleted takes no click) */
  const buildsOf = (p: DPage) => { if (!p.builds) return []; const there = new Set([...p.frames, ...p.pics, ...p.covers, ...p.boxes, ...p.ink].map(x => x.id)); return p.builds.filter(b => [...b.ids, ...(b.out ?? [])].some(id => there.has(id))); };
  const builds = () => buildsOf(drawings.page(o.docId, page));
  /* (nor is a box still waiting for its words part of the show) */
  const without = (p: DPage, hide: Set<string>): DPage => itemsWithout(p.frames.some(isUnfilled) ? { ...p, frames: p.frames.filter(f => !isUnfilled(f)) } : p, hide);
  const shown = () => without(drawings.page(o.docId, page), hiddenAt(builds(), step));
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = (dir: string | undefined, d = '100%') => (dir === 'r' ? `translateX(-${d})` : dir === 'u' ? `translateY(${d})` : dir === 'd' ? `translateY(-${d})` : `translateX(${d})`);
  /* the build still coming in: a quick second click ends it at once (its items stay) before the next one starts */
  let running: Animation | null = null;
  const settle = () => { if (!running) return; running.onfinish = null; running.cancel(); running = null; svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set()); over.innerHTML = ''; void tell(); };
  /** The next click's items come in, with their effect (fade, fly in, zoom; appear is at once). */
  function reveal() {
    const b = builds()[step]; if (!b) return;
    settle();
    /* (a click that only takes things away shows them leaving) */
    const leaving = !b.ids.length, p = drawings.page(o.docId, page), only = new Set(leaving ? b.out : b.ids), others = new Set([...p.frames, ...p.pics, ...p.covers, ...p.boxes, ...p.ink].map(x => x.id).filter(id => !only.has(id)));
    step++;
    over.setAttribute('viewBox', svg.getAttribute('viewBox') ?? '');
    over.innerHTML = toSvg(toPrims(without(p, others), { notes: false, drawing: true }), new Set());
    const done = () => { if (over.innerHTML) { svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set()); over.innerHTML = ''; } void tell(); void placeMedia(); };
    if (b.out?.length) svg.innerHTML = toSvg(toPrims(without(p, new Set([...hiddenAt(builds(), step), ...b.ids])), { notes, drawing: true }), new Set());
    paintSide();
    if (b.effect === 'appear' || calm()) { done(); return; }
    const frames: Keyframe[] = b.effect === 'fly' ? [{ transform: from(b.dir === 'u' ? 'd' : b.dir === 'd' ? 'u' : b.dir === 'l' ? 'r' : 'l', '40%'), opacity: 0 }, { transform: 'none', opacity: 1 }]
      : b.effect === 'zoom' ? [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }];
    running = over.animate(leaving ? [...frames].reverse() : frames, { duration: 450, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    running.onfinish = () => { running = null; done(); };
  }
  /** The page coming in with the transition it was given in PowerPoint. */
  function arrive() {
    const tr = drawings.page(o.docId, page).transition;
    if (!tr || tr.kind === 'cut' || calm()) return;
    const ms = Math.min(1500, Math.max(150, tr.ms ?? 500)), easing = 'cubic-bezier(0.23, 1, 0.32, 1)';
    const frames: Keyframe[] = tr.kind === 'push' || tr.kind === 'cover' ? [{ transform: from(tr.dir) }, { transform: 'none' }]
      : tr.kind === 'wipe' ? [{ clipPath: tr.dir === 'r' ? 'inset(0 0 0 100%)' : tr.dir === 'u' ? 'inset(100% 0 0 0)' : tr.dir === 'd' ? 'inset(0 0 100% 0)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }]
      : tr.kind === 'split' ? [{ clipPath: tr.dir === 'u' || tr.dir === 'd' ? 'inset(50% 0 50% 0)' : 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }]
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
    const R = room(), k = Math.min(R.w / W, R.h / H);
    Object.assign(stage.style, { width: `${W * k}px`, height: `${H * k}px` });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = toSvg(toPrims(shown(), { notes, drawing: true }), new Set());
    over.innerHTML = '';
    last = { key, W, H };
    const src = await renderer.page(key, page, k * (devicePixelRatio || 1));
    if (my === token) { img.src = src; void tell(); paintSide(); void placeMedia(); }
    return my;
  }
  // ---------------------------------------------------------------- video and sound
  const readMedia = mediaReader(() => packageOf(o.docId));
  const media = new MediaLayer(stage, { muted: pv, failed: () => say(t('This video or sound is in a format that cannot be played here.')), state: (id, m) => { tellMedia({ type: 'play', id, on: !m.paused, at: m.currentTime }); } });
  let mediaFor = '';
  const tellMedia = (m: MediaWord) => { if (channel && !over_) channel.postMessage(m); };
  /** Those on the slide as it is now (one a click has yet to bring in is not there). */
  async function placeMedia(again = false) {
    const my = token, p = shown(); if (!last) return;
    const items = p.pics.some(q => q.media) ? await readMedia(p, last.W, last.H) : [];
    if (my !== token || over_) return;
    const key = `${page}|${items.map(i => i.id).join()}`, fresh = key !== mediaFor; mediaFor = key;
    media.set(items);
    if (fresh || again) tellMedia({ type: 'media', items });
    if (fresh && items.length) say(t('Click the video or sound to play it, or press {p}', { p: 'P' }));
  }

  // ---------------------------------------------------------------- presenter view
  const channel = pv && typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  let black = false, audienceWin: Window | null = null;
  const started = Date.now();
  let paused = 0, pausedAt = 0, timerStart = started, slideStart = Date.now();
  const times = new Map<number, number>();
  const pictures = new Map<string, string>();
  /** A page's picture as data the other window can show (an object address is this window's own). */
  const asData = async (src: string) => {
    const hit = pictures.get(src); if (hit) return hit;
    try { const b = await (await fetch(src)).blob(); const d = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b); }); pictures.set(src, d); if (pictures.size > 40) pictures.delete(pictures.keys().next().value as string); return d; }
    catch { return ''; }
  };
  /** The audience's window shows what is on the slide now (or black). */
  let over_ = false;
  async function tell() {
    if (!channel || over_) return;
    const my = token;
    let src = img.src;
    if (aud && last) { try { src = await renderer.page(last.key, page, Math.min(4, Math.min(aud.w / last.W, aud.h / last.H))); } catch { /* the presenter's picture */ } }
    const data = src ? await asData(src) : '';
    if (my !== token || over_) return;
    /* (written as XML, so the other window reads it as a picture: HTML's &nbsp; and the like are not XML) */
    channel.postMessage({ type: 'frame', img: data, svg: new XMLSerializer().serializeToString(svg), black, w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height });
  }
  /* the audience's screen size: its picture is drawn for that size, so text is sharp on a projector */
  let aud: { w: number; h: number } | null = null, last: { key: string; W: number; H: number } | null = null;
  if (channel) channel.onmessage = e => { const m = e.data as { type?: string; w?: unknown; h?: unknown }; if (m?.type === 'hello') void placeMedia(true); if (m?.type === 'silent') { /* (the audience's window may not make a sound yet: this one does) */ const x = media.get(String((m as { id?: unknown }).id)); if (x) x.muted = false; } if (m?.type === 'hello' || m?.type === 'size') { if (typeof m.w === 'number' && typeof m.h === 'number' && m.w > 0 && m.h > 0) aud = { w: Math.min(m.w, 8000), h: Math.min(m.h, 8000) }; void tell(); } };
  async function openAudience() {
    const N = await import('../app/native');
    if (N.isTauri()) { try { const { invoke } = await import('@tauri-apps/api/core'); await invoke('open_audience'); } catch { say(t('The audience window could not be opened.')); } return; }
    audienceWin = window.open(`${location.pathname}?audience=1`, 'pdfbrick-audience', 'popup,width=960,height=540');
    if (!audienceWin) void import('../app/dom').then(D => D.toast(t('The browser stopped the audience window from opening: allow pop-ups for this page, then press Audience window.'), 'bad'));
  }
  /** The side: the next thing to come (the next build, or the next page), the notes, the count. */
  let sideToken = 0;
  function paintSide() {
    if (!pv) return;
    const n = controller.current(o.docId).pageCount, my = ++sideToken;
    el.querySelector('.pv-count')!.textContent = t('Page {n} of {total}', { n: page + 1, total: n });
    const nts = speakerNotes(drawings.page(o.docId, page));
    const box = el.querySelector<HTMLElement>('.pv-notes')!;
    box.textContent = nts || t('No notes for this page. Notes added in Draw (or speaker notes from PowerPoint) show here.');
    box.classList.toggle('none', !nts);
    /* the next click: this page's next build, or the next page from its start */
    let np = step < builds().length ? page : page + 1;
    /* (hidden slides are not what comes next) */
    if (np !== page) while (np < n && drawings.page(o.docId, np).hidden) np++;
    const nextBuild = np === page;
    const nImg = el.querySelector<HTMLImageElement>('.pv-nstage img')!, nSvg = el.querySelector<SVGSVGElement>('.pv-nstage svg')!, nStage = el.querySelector<HTMLElement>('.pv-nstage')!;
    el.querySelector<HTMLElement>('.pv-end')!.hidden = np < n;
    nStage.hidden = np >= n;
    if (np >= n) return;
    const p = drawings.page(o.docId, np), hide = hiddenAt(buildsOf(p), nextBuild ? step + 1 : 0);
    void (async () => {
      const rev = controller.current(o.docId), base = await withoutArt(rev.bytes), key = base === rev.bytes ? o.docId : `${o.docId}#base`;
      const doc = await renderer.sync(key, rev.id, base), pg = doc.doc.pages[np]; if (!pg || my !== sideToken) return;
      /* as wide as the side, and never taller than a third of the screen (a tall page is shown narrower) */
      const W = pg.size.width, H = pg.size.height, side = el.querySelector<HTMLElement>('.pv-next')!.clientWidth || 280, k = Math.min(side / W, (innerHeight * 0.3) / H);
      Object.assign(nStage.style, { width: `${W * k}px`, height: `${H * k}px` });
      nSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      nSvg.innerHTML = toSvg(toPrims(without(p, hide), { notes: false, drawing: true }), new Set());
      const src = await renderer.page(key, np, k * (devicePixelRatio || 1));
      if (my === sideToken) nImg.src = src;
    })();
  }
  /** The time since the start (less pauses), this page's time, and the clock, each second. */
  const tick = () => {
    if (!pv) return;
    const now = Date.now(), run = (pausedAt || now) - timerStart - paused;
    el.querySelector('.pv-time')!.textContent = clock(run);
    const kept = drawings.page(o.docId, page).secs;
    el.querySelector('.pv-slide')!.textContent = t('This page {time}', { time: clock((pausedAt || now) - slideStart) }) + (kept ? ` · ${t('rehearsed {time}', { time: clock(kept * 1000) })}` : '');
    el.querySelector('.pv-clock')!.textContent = new Date().toLocaleTimeString(document.documentElement.lang || undefined, { hour: '2-digit', minute: '2-digit' });
  };
  const ticker = pv ? window.setInterval(() => { if (!document.hidden) tick(); }, 1000) : 0;
  /** The time on the page being left goes to that page (for Rehearse). */
  const leave = () => { const now = pausedAt || Date.now(); times.set(page, (times.get(page) ?? 0) + (now - slideStart)); slideStart = now; };

  const go = (d: number) => {
    // a click forward first brings in the page's next items; back takes the last ones out again
    if (d === 1 && step < builds().length) { reveal(); return; }
    if (d === -1 && step > 0) { step--; void show(); return; }
    const n = controller.current(o.docId).pageCount;
    /* hidden slides are stepped over (a link can still go to one) */
    let next = page + d; while (next >= 0 && next < n && drawings.page(o.docId, next).hidden) next += d;
    if (next >= n) say(t('End of the presentation'));
    if (next < 0 || next >= n) return;
    leave();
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
    leave();
    page = to; step = 0;
    void show().then(my => { if (my === token) arrive(); });
    say(t('Page {n} of {total}', { n: page + 1, total: n }));
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); end(); return; }
    /* (F5 during the show, the key that started it, does nothing: the reload guard never sees a key the show keeps,
       so it would reload the app at once) */
    if (e.key === 'F5') { e.preventDefault(); return; }
    /* in presenter view Space presses the button the keyboard is on, and up and down move through notes longer than their box */
    const on = pv ? e.target as HTMLElement : null, box = on?.closest?.<HTMLElement>('.pv-notes');
    if (e.key === ' ' && on?.closest?.('[data-pv]')) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && box && box.scrollHeight > box.clientHeight) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1); }
    /* (in presenter view Tab moves between its buttons: the notes never go to the audience) */
    if (e.key === 'Tab' && !pv) { e.preventDefault(); notes = !notes; void show(); say(notes ? t('Notes shown') : t('Clean screen: notes hidden')); }
    if (e.key.toLowerCase() === 'l') { laser = !laser; dot.hidden = !laser; say(laser ? t('Laser on') : t('Laser off')); }
    if (e.key.toLowerCase() === 'p' && media.ids.length && !e.ctrlKey && !e.metaKey) { e.preventDefault(); media.toggle(media.ids.find(i => !media.get(i)!.paused) ?? media.ids[0]); }
    if (pv && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleBlack(); }
  };
  const onMove = (e: PointerEvent) => {
    if (!laser) return;
    dot.hidden = false;
    dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  };
  function toggleBlack() { black = !black; el.classList.toggle('black', black); el.querySelector('[data-pv="black"]')?.setAttribute('aria-pressed', String(black)); void tell(); say(black ? t('The audience sees a black screen') : t('The audience sees the slide again')); }
  const onClick = (e: MouseEvent) => {
    if ((e.target as Element).closest('[data-close]')) { end(); return; }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pv]');
    if (b) {
      const k = b.dataset.pv;
      /* (after the mouse the keys turn the slides again; a button pressed from the keyboard keeps it) */
      if (e.detail) el.focus({ preventScroll: true });
      if (k === 'next') go(1); else if (k === 'prev') go(-1); else if (k === 'end') end(); else if (k === 'black') toggleBlack(); else if (k === 'audience') void openAudience();
      else if (k === 'small' || k === 'big') { const box = el.querySelector<HTMLElement>('.pv-notes')!, now = parseFloat(box.style.fontSize) || 18; box.style.fontSize = `${Math.max(12, Math.min(48, now + (k === 'big' ? 2 : -2)))}px`; }
      else if (k === 'pause') { if (pausedAt) { const gap = Date.now() - pausedAt; paused += gap; slideStart += gap; pausedAt = 0; b.textContent = t('Pause'); } else { pausedAt = Date.now(); b.textContent = t('Go on'); } tick(); }
      else if (k === 'restart') { timerStart = Date.now(); paused = 0; pausedAt = 0; slideStart = timerStart; times.clear(); el.querySelector('[data-pv="pause"]')!.textContent = t('Pause'); tick(); }
      return;
    }
    /* in presenter view only the slide itself turns the page */
    if (pv && !(e.target as HTMLElement).closest('.stage')) return;
    /* a video or sound: played, or held */
    const hit = document.elementsFromPoint?.(e.clientX, e.clientY).find(x => (x as HTMLElement).dataset?.media && stage.contains(x)) as HTMLElement | undefined;
    if (hit) { media.toggle(hit.dataset.media!); return; }
    // a box that links to a page goes there; anywhere else turns the page
    const r = stage.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const x = ((e.clientX - r.left) / r.width) * vb.width, y = ((e.clientY - r.top) / r.height) * vb.height;
    /* (only a box already shown: one whose build has not come in yet cannot be clicked) */
    const link = shown().boxes.find(b => b.go && Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2);
    if (link) { jump(link.go! - 1); return; }
    /* a link in a text box to a page (PowerPoint's jump to a slide) */
    const a = (e.target as Element).closest?.('a[href^="#page="]');
    if (a) { const n = Number(/^#page=(\d+)$/.exec(a.getAttribute('href') ?? '')?.[1]); if (n >= 1) { jump(n - 1); return; } }
    go(e.clientX > r.left + r.width / 3 ? 1 : -1);
  };
  const onResize = () => void show();

  function end() {
    clearTimeout(hudTimer); media.end();
    if (pv) {
      over_ = true; ++token; leave(); clearInterval(ticker);
      channel?.postMessage({ type: 'end' }); channel?.close();
      audienceWin?.close();
      void import('../app/native').then(async N => { if (N.isTauri()) { try { const { invoke } = await import('@tauri-apps/api/core'); await invoke('close_audience'); } catch { /* already closed */ } } });
      if (o.rehearse) void keepTimes();
    }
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
  /* presenter view stays a window on the presenter's screen; the slide alone goes full screen */
  if (!pv) el.requestFullscreen?.().then(() => { fsWasOn = true; }).catch(() => {});
  el.focus({ preventScroll: true });
  void show();
  if (pv) { tick(); void openAudience(); }
  say(phone ? t('Tap for the next slide') : pv ? t('Arrows change page · {b} black screen · {esc} ends', { b: 'B', esc: 'Esc' }) : t('Arrows change page · {tab} hides notes · {l} laser · {esc} ends', { tab: 'Tab', l: 'L', esc: 'Esc' }));

  /** After a rehearsal: the time each page took, kept with the pages when the person says so. */
  async function keepTimes() {
    const total = [...times.values()].reduce((a, b) => a + b, 0);
    if (total < 2000) return;
    const { ask } = await import('../app/form');
    if (!(await ask(t('The rehearsal took {time}. Keep the time each page took? Presenter view shows them next time, and a PowerPoint file saved from here turns its slides by them.', { time: clock(total) }), t('Keep')))) return;
    /* every page shown gets its time (one shown under a second loses an older one) */
    drawings.changeMany(o.docId, [...times.keys()], (p, i) => { const s = Math.round((times.get(i) ?? 0) / 1000); if (s >= 1) p.secs = s; else delete p.secs; });
  }
}
