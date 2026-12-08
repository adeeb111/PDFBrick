// Slides' side lists: what is on the slide, how it comes in and what each click shows (PowerPoint's Transitions and
// Animations), and the deck's sections.
import { state, controller, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { askForm } from '../app/form';
import { drawings } from '../draw/store';
import { movePages } from '../draw/commit';
import { reorder } from '../core/ops';
import { t, tn } from '../i18n/i18n';
import type { Build, DPage, Transition } from '../draw/model';
import * as I from '../office/slide-items';

/** What the lists need from the editor. */
export interface PaneHost { root: HTMLElement; page(): DPage; change(fn: (p: DPage) => void): void; picked(): string[]; pick(id: string): void; hidden: Set<string>; redraw(): void }
const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const UP = ic('<path d="m6 14 6-6 6 6"/>'), DOWN = ic('<path d="m6 10 6 6 6-6"/>'), BIN = ic('<path d="M6 6l12 12M18 6 6 18"/>'), PEN = ic('<path d="m4 20 1-4L16 5l3 3L8 19z"/>');
const EYE = '<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/>';

/** An item's name in a list: its words, or what it is. */
export const itemName = (i: I.SlideItem) => i.words.replace(/\s+/g, ' ').trim().slice(0, 40) || ({ cover: t('Shape'), pic: t('Picture'), box: t('Shape'), table: t('Table'), frame: t('Text box'), text: t('Text box'), ink: t('Drawing') })[i.kind];

/** A list under its button, shut by a click elsewhere or Esc; drawn again after each change. */
function pane(h: PaneHost, cmd: string, title: string, draw: () => string, act: (k: string, v: string, el: HTMLElement) => void | Promise<void>) {
  const was = h.root.querySelector<HTMLElement>('.selpane'), same = was?.dataset.of === cmd;
  was?.dispatchEvent(new Event('shut'));
  /* (its own button again: shut) */
  if (same) return;
  const el = document.createElement('div');
  el.className = 'menu selpane'; el.dataset.of = cmd; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title); el.tabIndex = -1;
  const paint = () => {
    const at = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>('[data-k]'), was = at && el.contains(at) ? [at.dataset.k!, at.dataset.at ?? ''] : null;
    el.innerHTML = `<p class="mhead">${esc(title)}</p>${draw()}`;
    if (was) ([...el.querySelectorAll<HTMLElement>('[data-k]')].find(x => x.dataset.k === was[0] && (x.dataset.at ?? '') === was[1]) ?? el).focus({ preventScroll: true });
  };
  h.root.append(el); paint();
  const b = h.root.querySelector<HTMLElement>(`[data-cmd="${cmd}"]`)?.getBoundingClientRect(), host = h.root.getBoundingClientRect();
  Object.assign(el.style, { position: 'absolute', left: `${Math.max(8, Math.min((b?.left ?? 8) - host.left - 120, host.width - 340))}px`, top: `${Math.max(8, Math.min((b?.bottom ?? host.top + 80) - host.top + 4, host.height - el.offsetHeight - 8))}px`, zIndex: '20' });
  const run = (x: HTMLElement, v: string) => { void Promise.resolve(act(x.dataset.k!, v, x)).then(() => { if (el.isConnected) paint(); }); };
  el.addEventListener('click', e => { const x = (e.target as HTMLElement).closest<HTMLElement>('button[data-k]'); if (x) run(x, x.dataset.at ?? ''); });
  el.addEventListener('change', e => { const x = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-k]'); if (x) run(x, x.value); });
  const shut = () => { el.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  const away = (e: Event) => { const x = e.target as HTMLElement; if (!el.contains(x) && !x.closest?.(`[data-cmd="${cmd}"], .dialog-wrap`)) shut(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dialog-wrap')) { e.preventDefault(); e.stopPropagation(); shut(); h.root.querySelector<HTMLElement>(`[data-cmd="${cmd}"]`)?.focus(); } };
  addEventListener('pointerdown', away, true); addEventListener('keydown', key, true); el.addEventListener('shut', shut);
  if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
}

const small = (k: string, at: number | string, label: string, icon: string, off = false) => `<button class="iconbtn" data-k="${k}" data-at="${esc(String(at))}" title="${esc(label)}" aria-label="${esc(label)}"${off ? ' disabled' : ''}>${icon}</button>`;

/** Everything on the slide in a list, front to back: pick one, hide or show it while working. */
export function selectionPane(h: PaneHost) {
  pane(h, 'selpane', t('On this slide'), () => I.itemsOf(h.page()).reverse().map(i => `<div class="selrow"><button class="pitem" data-k="pick" data-at="${esc(i.id)}"${h.picked().includes(i.id) ? ' aria-current="true"' : ''}>${esc(itemName(i))}</button><button class="iconbtn" data-k="eye" data-at="${esc(i.id)}" aria-pressed="${!h.hidden.has(i.id)}" aria-label="${esc(h.hidden.has(i.id) ? t('Show') : t('Hide'))}">${ic(h.hidden.has(i.id) ? `${EYE}<path d="M4 4l16 16"/>` : `${EYE}<circle cx="12" cy="12" r="2.5"/>`)}</button></div>`).join('') || `<p class="hint">${esc(t('Nothing on this slide yet.'))}</p>`,
    (k, id) => { if (k === 'pick') h.pick(id); else { if (!h.hidden.delete(id)) h.hidden.add(id); h.redraw(); } });
}

const opts = (list: [string, string][], now: string) => list.map(([v, l]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(l)}</option>`).join('');
/* the effect last picked, for the next step too */
let effect: Build['effect'] = 'fade', dir: NonNullable<Build['dir']> = 'l';
/** How the slide comes in, and what each click brings in or takes away. */
export function animationPane(h: PaneHost) {
  const TR = (): [string, string][] => [['', t('None')], ['fade', t('Fade')], ['push', t('Push')], ['wipe', t('Wipe')], ['cover', t('Cover')], ['split', t('Split')], ['zoom', t('Zoom')], ['cut', t('Cut')]];
  const FX = (): [string, string][] => [['appear', t('Appear')], ['fade', t('Fade')], ['fly', t('Fly in')], ['zoom', t('Zoom')]];
  const DIR = (): [string, string][] => [['l', t('To the left')], ['r', t('To the right')], ['u', t('Upwards')], ['d', t('Downwards')]];
  pane(h, 'anim', t('Transition and animations'), () => {
    const p = h.page(), names = new Map(I.itemsOf(p).map(i => [i.id, itemName(i)])), tr = p.transition, steps = p.builds ?? [];
    const of = (ids: string[]) => { const n = ids.filter(i => names.has(i)); return n.length ? `${names.get(n[0])}${n.length > 1 ? ` +${n.length - 1}` : ''}` : t('something no longer on the slide'); };
    const row = (b: Build, i: number) => `<div class="selrow"><span class="pitem">${i + 1}. ${esc([b.ids.length ? t('In: {name}', { name: of(b.ids) }) : '', b.out?.length ? t('Out: {name}', { name: of(b.out) }) : ''].filter(Boolean).join(' · '))} <small>${esc(FX().find(f => f[0] === b.effect)?.[1] ?? '')}</small></span>${small('up', i, t('Earlier'), UP, !i)}${small('down', i, t('Later'), DOWN, i === steps.length - 1)}${small('drop', i, t('Remove this step'), BIN)}</div>`;
    return `<div class="selrow"><label>${esc(t('The slide comes in with'))} <select data-k="tr">${opts(TR(), tr?.kind ?? '')}</select></label>${tr && ['push', 'wipe', 'cover'].includes(tr.kind) ? `<select data-k="trdir" aria-label="${esc(t('Direction'))}">${opts(DIR(), tr.dir ?? 'l')}</select>` : ''}</div>
      <button class="pitem" data-k="trall">${esc(t('Use this transition on every slide'))}</button><hr><p class="mhead">${esc(t('Click by click'))}</p>
      ${steps.map(row).join('') || `<p class="hint">${esc(t('Everything is there from the start.'))}</p>`}<hr>
      <div class="selrow"><select data-k="fx" aria-label="${esc(t('Effect'))}">${opts(FX(), effect)}</select>${effect === 'fly' ? `<select data-k="fxdir" aria-label="${esc(t('Direction'))}">${opts(DIR(), dir)}</select>` : ''}</div>
      <button class="pitem" data-k="in">${esc(t('The next click brings in what is picked'))}</button><button class="pitem" data-k="out">${esc(t('The next click takes away what is picked'))}</button>
      ${p.slide && !p.buildEdit ? `<p class="hint">${esc(t('Changing these steps writes the slide\'s animations again: emphasis effects and motion paths made in PowerPoint are then left out.'))}</p>` : ''}`;
  }, (k, v) => {
    const i = Number(v);
    if (k === 'fx') effect = v as Build['effect'];
    else if (k === 'fxdir') dir = v as 'l';
    else if (k === 'tr') h.change(p => I.setTransition(p, v ? { kind: v as Transition['kind'], ms: p.transition?.ms ?? 500, ...(['push', 'wipe', 'cover'].includes(v) ? { dir: p.transition?.dir ?? 'l' } : {}) } : undefined));
    else if (k === 'trdir') h.change(p => { if (p.transition) I.setTransition(p, { ...p.transition, dir: v as 'l' }); });
    else if (k === 'trall') {
      const id = state.activeDoc!, n = controller.current(id).pageCount, tr = h.page().transition;
      drawings.changeMany(id, [...Array(n).keys()], p => I.setTransition(p, tr));
      toast(tn(n, 'Set on {n} slide.', 'Set on {n} slides.'));
    } else if (k === 'up' || k === 'down') h.change(p => I.moveStep(p, i, k === 'up' ? -1 : 1));
    else if (k === 'drop') h.change(p => I.dropStep(p, i));
    else {
      const ids = h.picked(), ok = new Set(I.itemsOf(h.page()).filter(I.canBuild).map(x => x.id));
      if (!ids.length) { toast(t('Pick something on the slide first.')); return; }
      if (!I.withGroups(h.page(), ids).some(x => ok.has(x))) { toast(t('That cannot be animated here.')); return; }
      h.change(p => { I.addStep(p, ids, effect, dir, k === 'out'); });
    }
  });
}

/** The deck's sections: named, moved with their slides, taken away, or a new one from the slide in view. */
export function sectionPane(h: PaneHost, startHere: () => Promise<void>) {
  const id = state.activeDoc!, count = () => controller.current(id).pageCount;
  const secs = () => I.sectionsOf([...Array(count()).keys()].map(i => drawings.page(id, i).section));
  pane(h, 'slidesec', t('Sections'), () => {
    const s = secs();
    return `${s.map((x, i) => `<div class="selrow"><button class="pitem" data-k="go" data-at="${i}"${state.currentPage >= x.at && state.currentPage < x.end ? ' aria-current="true"' : ''}>${esc(x.name)} <small>${esc(tn(x.end - x.at, '{n} slide', '{n} slides'))}</small></button>${small('name', i, t('Rename'), PEN)}${small('up', i, t('Move up'), UP, !i)}${small('down', i, t('Move down'), DOWN, i === s.length - 1)}${small('drop', i, t('Remove the section (its slides stay)'), BIN)}</div>`).join('') || `<p class="hint">${esc(t('Sections group the slides of a long deck; PowerPoint shows them in its slide list.'))}</p>`}<hr><button class="pitem" data-k="new">${esc(t('Start a section of the deck at this slide'))}</button>`;
  }, async (k, v) => {
    const s = secs(), i = Number(v), sec = s[i];
    if (k === 'new') { await startHere(); return; }
    if (!sec) return;
    if (k === 'go') { state.currentPage = sec.at; refresh('doc', 'status'); return; }
    if (k === 'drop') { drawings.change(id, sec.at, p => { delete p.section; }); return; }
    if (k === 'name') {
      const r = await askForm(t('Rename'), [{ k: 'text', id: 'name', label: t('Section name'), value: sec.name, raw: true }], t('Apply')), name = cleanName(r?.name);
      if (name) drawings.change(id, sec.at, p => { p.section = name; });
      return;
    }
    const order = I.sectionOrder(count(), s, i, k === 'up' ? -1 : 1); if (!order) return;
    const op = reorder(order, t('Moved a section')), was = state.currentPage;
    await movePages(id, op, op.pageMap!);
    state.currentPage = Math.max(0, order.indexOf(was));
    refresh('doc', 'status');
  });
}
/** A section's name as typed, made fit for the file. */
export const cleanName = (v: unknown) => String(v ?? '').trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 60);
