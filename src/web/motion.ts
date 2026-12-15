// Web Studio's timeline: how parts of a page come in, as plain CSS (no script): each moving part is a track with a
// start, a length and points along it. Kept in a style block of its own in the page's head, with the tracks written
// beside it so they can be changed again. People who ask their computer for less movement see the page still.
import type { Editor, Component } from 'grapesjs';
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';

export interface Point { at: number; /** how much it shows (0 to 1), moved (px), size (1 as it is), turned (degrees) */ o: number; x: number; y: number; s: number; r: number }
export interface Track { id: string; points: Point[]; start: number; len: number; ease: string; when: 'load' | 'view' }
const REST: Omit<Point, 'at'> = { o: 1, x: 0, y: 0, s: 1, r: 0 };
export const EFFECTS = { fade: { o: 0 }, rise: { o: 0, y: 24 }, slide: { o: 0, x: -32 }, grow: { o: 0, s: 0.95 } } as const;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', EASES = new Set([EASE, 'linear', 'ease-out', 'ease-in-out']);
export const trackOf = (id: string, effect: keyof typeof EFFECTS, start = 0): Track => ({ id, points: [{ at: 0, ...REST, ...EFFECTS[effect] }, { at: 100, ...REST }], start, len: 500, ease: EASE, when: 'load' });

const BLOCK = /\n?<style data-pb-motion="([^"]*)">[\s\S]*?<\/style>/i, n2 = (n: number) => String(Math.round(n * 1000) / 1000);
const frame = (p: Point) => ({ opacity: n2(p.o), transform: `translate(${n2(p.x)}px, ${n2(p.y)}px) scale(${n2(p.s)}) rotate(${n2(p.r)}deg)` });
export function motionCss(tracks: Track[]): string {
  const one = (k: Track) => `[data-motion="${k.id}"] { animation: pb-${k.id} ${Math.round(k.len)}ms ${k.ease} ${Math.round(k.start)}ms both; }`;
  const load = tracks.filter(k => k.when === 'load'), view = tracks.filter(k => k.when === 'view');
  return [...tracks.map(k => `@keyframes pb-${k.id} { ${[...k.points].sort((a, b) => a.at - b.at).map(p => { const f = frame(p); return `${n2(p.at)}% { opacity: ${f.opacity}; transform: ${f.transform}; }`; }).join(' ')} }`),
    ...(load.length ? [`@media (prefers-reduced-motion: no-preference) {\n  ${load.map(one).join('\n  ')}\n}`] : []),
    /* (a browser that cannot tie movement to scrolling shows the part as it is) */
    ...(view.length ? [`@supports (animation-timeline: view()) { @media (prefers-reduced-motion: no-preference) {\n  ${view.map(k => `[data-motion="${k.id}"] { animation: pb-${k.id} linear both; animation-timeline: view(); animation-range: entry 0% entry 80%; }`).join('\n  ')}\n} }`] : [])].join('\n');
}
/** A page's tracks, and the page without their block. What is not one of these tracks is left out. */
export function takeMotion(html: string): { html: string; tracks: Track[] } {
  const m = BLOCK.exec(html); if (!m) return { html, tracks: [] };
  const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && v >= a && v <= b; let l: unknown = [];
  try { l = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&')); } catch { /* written by somebody else */ }
  const tracks = (Array.isArray(l) ? l : []).filter((k): k is Track => !!k && typeof k.id === 'string' && /^m\d{1,6}$/.test(k.id) && num(k.start, 0, 60_000) && num(k.len, 0, 60_000) && EASES.has(k.ease) && (k.when === 'load' || k.when === 'view') && Array.isArray(k.points) && k.points.length > 1 && k.points.length <= 50 && k.points.every((p: Point) => p && num(p.at, 0, 100) && num(p.o, 0, 1) && num(p.x, -5000, 5000) && num(p.y, -5000, 5000) && num(p.s, 0, 20) && num(p.r, -3600, 3600)));
  return { html: html.slice(0, m.index) + html.slice(m.index + m[0].length), tracks };
}
/** The page with its tracks written in, at the end of its head. */
export function putMotion(html: string, tracks: Track[]): string {
  const used = tracks.filter(k => new RegExp(`data-motion="${k.id}"`).test(html)); if (!used.length) return html;
  const block = `<style data-pb-motion="${JSON.stringify(used).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">\n${motionCss(used)}\n</style>`, end = /\n?[ \t]*<\/head\s*>/i.exec(html), at = end?.index ?? 0;
  return `${html.slice(0, at)}\n${block}${html.slice(at)}`;
}

/** The timeline under the page. `changed` hears of every change. */
export function openTimeline(editor: Editor, host: HTMLElement, tracks: Track[], changed: () => void): () => void {
  const find = (id: string) => editor.getWrapper()!.find(`[data-motion="${id}"]`)[0] as Component | undefined;
  let span = Math.max(2000, ...tracks.map(k => k.start + k.len + 400)), picked = tracks[0]?.id ?? '', point = 0, live: Animation[] = [], ticking = 0, shown = 0;
  const name = (k: Track) => { const c = find(k.id), e = c?.getEl(), w = (e?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28); return w || String(c?.get('tagName') ?? k.id); };
  const stop = () => { cancelAnimationFrame(ticking); for (const a of live) a.cancel(); live = []; };
  const make = () => { stop(); live = tracks.flatMap(k => { const e = find(k.id)?.getEl(); if (!e) return []; const a = e.animate([...k.points].sort((x, y) => x.at - y.at).map(p => ({ offset: p.at / 100, ...frame(p) })), { delay: k.start, duration: Math.max(1, k.len), easing: 'linear', fill: 'both' }); if (k.ease !== 'linear') a.effect!.updateTiming({ easing: k.ease }); a.pause(); return [a]; }); };
  const seek = (ms: number) => { shown = Math.max(0, Math.min(span, ms)); if (!live.length) make(); for (const a of live) a.currentTime = shown; const h = host.querySelector<HTMLElement>('.wmhead'); if (h) h.style.insetInlineStart = `${(shown / span) * 100}%`; };
  const play = () => { make(); const end = Math.max(0, ...tracks.map(k => k.start + k.len)), from = performance.now(); const tick = () => { const now = performance.now() - from; seek(now); if (now < end) ticking = requestAnimationFrame(tick); else { stop(); seek0(); } }; tick(); };
  const seek0 = () => { shown = 0; const h = host.querySelector<HTMLElement>('.wmhead'); if (h) h.style.insetInlineStart = '0'; };
  const edit = () => { stop(); changed(); };
  const field = (k: keyof Omit<Point, 'at'>, label: string, unit: string, mul = 1, step = 1) => { const p = tracks.find(x => x.id === picked)?.points[point]; return p ? `<label>${esc(label)}<span><input type="number" data-f="${k}" data-mul="${mul}" step="${step}" value="${Math.round(p[k] * mul * 100) / 100}">${unit}</span></label>` : ''; };
  const paint = () => {
    const k = tracks.find(x => x.id === picked), ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    host.innerHTML = `<div class="wmbar"><button class="secondary press" data-m="play"${tracks.length ? '' : ' disabled'}>${ic('<path d="M8 5v14l11-7z"/>')}${esc(t('Play'))}</button>
      <span class="wmadd">${esc(t('Selected part:'))} ${([['fade', t('Fade in')], ['rise', t('Rise')], ['slide', t('Slide in')], ['grow', t('Grow in')]] as const).map(([id, n]) => `<button class="secondary press" data-add="${id}">${esc(n)}</button>`).join('')}</span>
      <span class="spacer"></span><button class="rb press" data-m="close" aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      ${tracks.length ? `<div class="wmgrid"><div class="wmrule" data-rule role="slider" tabindex="0" aria-label="${esc(t('Time'))}" aria-valuemin="0" aria-valuemax="${span}" aria-valuenow="${Math.round(shown)}">${Array.from({ length: Math.floor(span / 500) + 1 }, (_, i) => `<i style="inset-inline-start:${((i * 500) / span) * 100}%">${i / 2}s</i>`).join('')}<b class="wmhead" style="inset-inline-start:${(shown / span) * 100}%"></b></div>
      ${tracks.map(x => `<div class="wmrow${x.id === picked ? ' on' : ''}"><button class="link press" data-pick="${x.id}" dir="auto">${esc(name(x))}</button><div class="wmlane"><div class="wmtrack" data-move="${x.id}" tabindex="0" role="slider" aria-label="${esc(t('Start of {name}', { name: name(x) }))}" aria-valuemin="0" aria-valuemax="${span}" aria-valuenow="${x.start}" style="inset-inline-start:${(x.start / span) * 100}%;width:${(x.len / span) * 100}%">${x.points.map((p, i) => `<button class="wmpoint${x.id === picked && i === point ? ' on' : ''}" data-point="${x.id}:${i}" style="inset-inline-start:${p.at}%" aria-label="${esc(t('Point at {n}%', { n: Math.round(p.at) }))}"></button>`).join('')}<span class="wmend" data-len="${x.id}"></span></div></div><button class="rb press" data-gone="${x.id}" aria-label="${esc(t('Remove'))}" title="${esc(t('Remove'))}">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`).join('')}</div>` : `<p class="hint">${esc(t('Pick a part of the page, then how it comes in.'))}</p>`}
      ${k ? `<div class="wmfields"><label>${esc(t('Starts'))}<select data-k="when"><option value="load"${k.when === 'load' ? ' selected' : ''}>${esc(t('When the page opens'))}</option><option value="view"${k.when === 'view' ? ' selected' : ''}>${esc(t('When scrolled to'))}</option></select></label><label>${esc(t('After'))}<span><input type="number" data-k="start" min="0" step="50" value="${Math.round(k.start)}">ms</span></label><label>${esc(t('Lasts'))}<span><input type="number" data-k="len" min="50" step="50" value="${Math.round(k.len)}">ms</span></label><b>${esc(t('At {n}%', { n: Math.round(k.points[point]?.at ?? 0) }))}</b>${field('o', t('Shows'), '%', 100, 5)}${field('x', t('Across'), 'px')}${field('y', t('Down'), 'px')}${field('s', t('Size'), '%', 100, 5)}${field('r', t('Turn'), '°')}<button class="secondary press" data-m="point">${esc(t('Add a point'))}</button>${k.points.length > 2 && point > 0 && point < k.points.length - 1 ? `<button class="secondary press" data-m="unpoint">${esc(t('Remove point'))}</button>` : ''}</div>` : ''}`;
  };
  host.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; const k = tracks.find(x => x.id === picked);
    if (b.dataset.add) {
      const c = editor.getSelected(); if (!c || c === editor.getWrapper() || c.get('type') === 'pb-keep') { toast(t('Pick a part of the page first.')); return; }
      let id = String(c.getAttributes()['data-motion'] ?? ''); const had = tracks.find(x => x.id === id), fresh = trackOf('', b.dataset.add as keyof typeof EFFECTS, had?.start ?? Math.min(3000, 80 * tracks.length));
      if (had) had.points = fresh.points; else { let n = 1; while (tracks.some(x => x.id === `m${n}`)) n++; id = `m${n}`; c.addAttributes({ 'data-motion': id }); tracks.push({ ...fresh, id }); }
      picked = id; point = 0; edit(); paint(); play(); return;
    }
    if (b.dataset.pick) { picked = b.dataset.pick; point = 0; const c = find(picked); if (c) editor.select(c); paint(); return; }
    if (b.dataset.point) { const [id, i] = b.dataset.point.split(':'); picked = id; point = Number(i); const x = tracks.find(y => y.id === id)!; paint(); seek(x.start + (x.len * x.points[point].at) / 100); return; }
    if (b.dataset.gone) { const i = tracks.findIndex(x => x.id === b.dataset.gone); find(b.dataset.gone)?.removeAttributes('data-motion'); tracks.splice(i, 1); picked = tracks[0]?.id ?? ''; point = 0; edit(); paint(); return; }
    if (b.dataset.m === 'play') play();
    if (b.dataset.m === 'close') close();
    if (b.dataset.m === 'point' && k) { const a = k.points[point], z = k.points[point + 1] ?? k.points[point - 1], mid = (p: 'at' | 'o' | 'x' | 'y' | 's' | 'r') => (a[p] + z[p]) / 2; k.points.push({ at: mid('at'), o: mid('o'), x: mid('x'), y: mid('y'), s: mid('s'), r: mid('r') }); const at = mid('at'); k.points.sort((x, y) => x.at - y.at); point = k.points.findIndex(p => p.at === at); edit(); paint(); }
    if (b.dataset.m === 'unpoint' && k) { k.points.splice(point, 1); point--; edit(); paint(); }
  };
  host.onchange = e => {
    const f = e.target as HTMLInputElement, k = tracks.find(x => x.id === picked); if (!k) return; const v = Number(f.value);
    if (f.dataset.k === 'when') k.when = f.value as Track['when']; else if (!Number.isFinite(v)) { paint(); return; }
    else if (f.dataset.k === 'start') k.start = Math.max(0, Math.min(20_000, v)); else if (f.dataset.k === 'len') k.len = Math.max(50, Math.min(20_000, v));
    else if (f.dataset.f) { const p = k.points[point], q = f.dataset.f as keyof Omit<Point, 'at'>, x = v / Number(f.dataset.mul); p[q] = q === 'o' ? Math.max(0, Math.min(1, x)) : q === 's' ? Math.max(0, Math.min(20, x)) : Math.max(-3600, Math.min(3600, x)); }
    span = Math.max(span, k.start + k.len + 400); edit(); paint(); if (f.dataset.f) seek(k.start + (k.len * k.points[point].at) / 100);
  };
  /* dragging a track, its end, one of its points, or along the ruler */
  host.onpointerdown = e => {
    const el = e.target as HTMLElement, rule = el.closest<HTMLElement>('[data-rule]'), lane = rule ?? el.closest<HTMLElement>('.wmlane'); if (!lane || e.button) return;
    const box = lane.getBoundingClientRect(), rtl = getComputedStyle(lane).direction === 'rtl', ms = (x: number) => ((rtl ? box.right - x : x - box.left) / box.width) * span, from = ms(e.clientX);
    const pt = el.dataset.point?.split(':'), id = pt?.[0] ?? el.dataset.len ?? el.closest<HTMLElement>('[data-move]')?.dataset.move, k = tracks.find(x => x.id === id); if (!rule && !k) return;
    const was = k && { start: k.start, len: k.len, at: pt ? k.points[Number(pt[1])].at : 0 }, track = el.closest<HTMLElement>('[data-move]'); let moved = false; if (rule) { make(); seek(from); }
    const snap = (v: number) => Math.round(v / 50) * 50;
    const go = (m: PointerEvent) => {
      const d = ms(m.clientX) - from; if (rule) { seek(ms(m.clientX)); return; } if (Math.abs(d) < 15 && !moved) return; moved = true;
      if (pt) { const i = Number(pt[1]), p = k!.points; if (i > 0 && i < p.length - 1) { p[i].at = Math.max(p[i - 1].at + 1, Math.min(p[i + 1].at - 1, Math.round(was!.at + (d / k!.len) * 100))); el.style.insetInlineStart = `${p[i].at}%`; } }
      else if (el.dataset.len) { k!.len = Math.max(50, Math.min(span - k!.start, snap(was!.len + d))); track!.style.width = `${(k!.len / span) * 100}%`; } else { k!.start = Math.max(0, Math.min(span - k!.len, snap(was!.start + d))); track!.style.insetInlineStart = `${(k!.start / span) * 100}%`; }
    };
    const end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (moved) { picked = k!.id; edit(); paint(); } };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  host.onkeydown = e => {
    const el = e.target as HTMLElement, d = (e.key === 'ArrowRight' ? 50 : e.key === 'ArrowLeft' ? -50 : 0) * (getComputedStyle(host).direction === 'rtl' ? -1 : 1); if (!d) return;
    if (el.hasAttribute('data-rule')) { e.preventDefault(); seek(shown + d); return; }
    const k = tracks.find(x => x.id === el.dataset.move); if (!k) return; e.preventDefault(); if (e.shiftKey) k.len = Math.max(50, k.len + d); else k.start = Math.max(0, k.start + d); picked = k.id; span = Math.max(span, k.start + k.len + 400); edit(); paint(); host.querySelector<HTMLElement>(`[data-move="${k.id}"]`)?.focus();
  };
  const close = () => { stop(); host.hidden = true; host.innerHTML = ''; };
  host.hidden = false; paint(); return close;
}
