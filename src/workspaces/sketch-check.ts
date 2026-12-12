// Draw's Convert: the sketch engine's check step. Every part it found on the page gets an outline and a tag ("Button",
// "Picture"…); clicking a tag corrects it (what it is, its words, where it goes) before anything is made. Then one
// click makes it a web page (real parts, or the drawing kept as drawn with real links on top), a sheet, slides, a
// document, or makes the drawing's rough shapes clean. The corrections are kept for the page while PDFBrick is open.
import type { DPage } from '../draw/model';
import { recognise, KINDS, type Kind, type Fix, type Piece } from '../draw/sketch';
import { esc, toast, replaceMenu } from '../app/dom';
import { icons } from '../ui/icons';
import { t, tn, currentLang } from '../i18n/i18n';

export interface SketchCtx {
  stage?: HTMLElement; host?: HTMLElement;
  page: () => DPage; pageCount: number; pageAt: (i: number) => DPage; index: number; sheetName: (i: number) => string;
  size: { w: number; h: number }; key: string; name: string;
  change: (fn: (p: DPage) => void) => void;
}
const LABEL: () => Record<Kind, string> = () => ({ box: t('Section'), header: t('Header'), footer: t('Footer'), picture: t('Picture'), heading: t('Heading'), text: t('Text'), button: t('Button'), link: t('Link'), table: t('Table'), skip: t('Leave out') });
const fixesBy = new Map<string, Map<string, Fix>>();
const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/** Starts the check step on the page; a second call closes it. */
export function openSketch(c: SketchCtx & { stage: HTMLElement; host: HTMLElement }) {
  if (closeSketch(c.stage)) return;
  const fixes = fixesBy.get(c.key) ?? new Map<string, Fix>(); fixesBy.set(c.key, fixes);
  const bar = document.createElement('div');
  bar.className = 'sketchbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', t('Convert the sketch'));
  bar.innerHTML = `<span class="hint" role="status"></span>
    <button class="rb wide press" data-make="web">${ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 13h8M8 16h5"/>')}${esc(t('Web page'))}</button>
    <button class="rb wide press" data-make="art">${ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 15c2-3 4 1 6-2s4 0 6-2"/>')}${esc(t('Hand-drawn page'))}</button>
    <button class="rb wide press" data-make="sheet">${ic('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M3 15h18M9 4v16"/>')}${esc(t('Sheet'))}</button>
    <button class="rb wide press" data-make="slides">${ic('<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M12 17v3M8 20h8"/>')}${esc(t('Slides'))}</button>
    <button class="rb wide press" data-make="doc">${ic('<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>')}${esc(t('Document'))}</button>
    <button class="rb wide press" data-make="tidy" title="${esc(t('Rough boxes and lines become clean ones, for a sharp PDF or SVG'))}">${ic('<rect x="4" y="4" width="10" height="10" rx="1"/><path d="M14 18h6M18 14v6"/>')}${esc(t('Tidy shapes'))}</button>
    <button class="rb press" data-x aria-label="${esc(t('Close'))}">${icons.close ?? '×'}</button>`;
  c.stage.prepend(bar);
  const layer = document.createElement('div');
  layer.className = 'sketchlayer';
  c.host.append(layer);
  let pieces: Piece[] = [];
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  const draw = () => {
    pieces = recognise(c.page(), fixes);
    const L = LABEL();
    layer.innerHTML = pieces.map(q => `<div class="skpart k-${q.kind}${q.unsure ? ' unsure' : ''}" style="left:${pct(q.x, c.size.w)};top:${pct(q.y, c.size.h)};width:${pct(q.w, c.size.w)};height:${pct(q.h, c.size.h)}"><button class="sktag press" data-piece="${esc(q.id)}" aria-label="${esc(t('{what}: change', { what: L[q.kind] }))}">${esc(L[q.kind])}${q.unsure ? '?' : ''}${q.text ? ` · ${esc(q.text.slice(0, 18))}` : ''}</button></div>`).join('');
    const said = bar.querySelector<HTMLElement>('[role="status"]')!;
    said.textContent = pieces.length ? tn(pieces.length, '{n} part found. Click a tag to change it.', '{n} parts found. Click a tag to change it.') : t('Nothing to convert yet: draw boxes, scribbled lines, an X for a picture, a grid for a table.');
  };
  draw();

  /* a tag clicked: what the part is, its words, where it goes */
  layer.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]'); if (!b) return;
    const q = pieces.find(x => x.id === b.dataset.piece); if (!q) return;
    layer.querySelector('.skpop')?.remove();
    const pop = document.createElement('form');
    pop.className = 'skpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', t('This part'));
    const L = LABEL();
    pop.innerHTML = `<div class="skkinds" role="radiogroup" aria-label="${esc(t('It is'))}">${KINDS.map(k => `<label><input type="radio" name="k" value="${k}"${k === q.kind ? ' checked' : ''}><span>${esc(L[k])}</span></label>`).join('')}</div>
      <label>${esc(t('Words'))}<input name="text" value="${esc(q.text ?? '')}" placeholder="${esc(t('What it says, also read aloud by screen readers'))}"></label>
      <label>${esc(t('Goes to'))}<input name="href" value="${esc(q.href ?? '')}" placeholder="about.html"></label>
      <div class="row"><button type="button" class="secondary press" data-reset>${esc(t('As found'))}</button><button class="primary press">${esc(t('Done'))}</button></div>`;
    b.parentElement!.append(pop);
    (pop.querySelector('input[name="text"]') as HTMLInputElement).focus();
    pop.onsubmit = ev => {
      ev.preventDefault();
      const f = new FormData(pop);
      fixes.set(q.id, { kind: String(f.get('k')) as Kind, text: String(f.get('text') ?? '').trim() || undefined, href: String(f.get('href') ?? '').trim() || undefined });
      draw();
    };
    pop.querySelector('[data-reset]')!.addEventListener('click', () => { fixes.delete(q.id); draw(); });
    pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); pop.remove(); b.focus(); } });
  });

  bar.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-make],[data-x]'); if (!b) return;
    if (b.hasAttribute('data-x')) { closeSketch(c.stage); return; }
    await make(b.dataset.make!, c, pieces, b);
    draw();
  });
  bar.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeSketch(c.stage); } });
  (bar.querySelector('[data-make]') as HTMLElement).focus();
}

/** Closes the check step; false when it was not open. */
export function closeSketch(stage: HTMLElement): boolean {
  const bar = stage.querySelector('.sketchbar'); if (!bar) return false;
  bar.remove(); stage.querySelector('.sketchlayer')?.remove(); return true;
}

/** The parts of a page with the corrections made in its check step (for the Terminal's sketch command). */
export const piecesOf = (c: Pick<SketchCtx, 'key' | 'page'>) => recognise(c.page(), fixesBy.get(c.key) ?? new Map());

/** Makes one output from the parts; `anchor` is where the phone-drawing choice opens (without one, `phone` says). */
export async function make(what: string, c: SketchCtx, pieces: Piece[], anchor?: HTMLElement, phone: number | null = null) {
  const O = await import('../draw/sketch-out');
  const lang = currentLang(), title = c.name.replace(/\.[^.]+$/, '');
  const real = pieces.filter(q => q.kind !== 'skip');
  if (what === 'tidy') {
    const r = O.tidy(c.page());
    if (!r.changed) { toast(t('Nothing to tidy: no rough boxes or lines on this page.')); return; }
    c.change(p => { p.boxes = r.page.boxes; p.ink = r.page.ink; });
    toast(tn(r.changed, '{n} shape made clean. Ctrl+Z gives the rough one back.', '{n} shapes made clean. Ctrl+Z gives the rough ones back.'));
    return;
  }
  if (!real.length) { toast(t('Nothing to convert yet: draw boxes, scribbled lines, an X for a picture, a grid for a table.'), 'bad'); return; }
  if (what === 'web') {
    const W = await import('../web/studio'), into = W.sketchTarget();
    /* sketched for a page in Web Studio (Sketch a part): the part goes back into that page */
    if (into) { const part = O.toWebPart(real, t); into(part.html, part.css); return; }
    await W.openStudio({ name: 'sketch.html', src: O.toWeb(real, t, { lang }) }); return;
  }
  if (what === 'art') {
    const ph = anchor && c.pageCount > 1 ? await pickPhone(c, anchor) : phone;
    if (ph === undefined) return;
    const wide = await artOf(c.page(), real);
    if (!wide) return;
    const phoneArt = ph == null ? undefined : await artOf(c.pageAt(ph), recognise(c.pageAt(ph), fixesBy.get(`${c.key.replace(/:\d+$/, '')}:${ph}`) ?? new Map()).filter(q => q.kind !== 'skip'));
    const { openStudio } = await import('../web/studio');
    await openStudio({ name: 'drawn.html', src: O.toArt(wide, t, { title, lang, phone: phoneArt ?? undefined }) });
    return;
  }
  if (what === 'sheet') {
    const csv = O.toCsv(real);
    if (!csv) { toast(t('No table found. Draw a grid: lines across and down, or a box with lines inside.'), 'bad'); return; }
    const { newSpreadsheet } = await import('../office/newfile');
    await newSpreadsheet({ name: `${title}.csv`, bytes: new TextEncoder().encode(csv) });
    return;
  }
  const NF = await import('../office/newfile');
  if (what === 'slides') await NF.newPresentation([O.toSlide(real, t)], undefined, `${title}.pdf`);
  if (what === 'doc') await NF.newDocument(undefined, O.toDoc(real, t), `${title}.pdf`);
}

/** The drawing as it looks (an SVG picture) and the area it covers. */
async function artOf(p: DPage, pieces: Piece[]) {
  const F = await import('../draw/features');
  const svg = F.exportSvg(p, { notes: false, drawing: true }), box = F.drawnBounds(p, { notes: false, drawing: true });
  if (!svg || !box) { toast(t('This page has nothing drawn on it.'), 'bad'); return null; }
  const img = await png(svg, box.w, box.h);
  if (!img) { toast(t('The drawing could not be made into a picture.'), 'bad'); return null; }
  return { img, box, pieces };
}
/** An SVG drawn into a PNG twice its size (sharp on fine screens), at most 4000 px across. */
async function png(svg: string, w: number, h: number): Promise<string | null> {
  const k = Math.min(2, 4000 / Math.max(w, h, 1)), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const im = new Image(); im.src = url; await im.decode();
    const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const g = cv.getContext('2d'); if (!g) return null;
    g.drawImage(im, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

/** Which other page (if any) is the drawing for phones: null for none, undefined when the choice was dismissed. */
export function pickPhone(c: SketchCtx, anchor: HTMLElement): Promise<number | null | undefined> {
  return new Promise(res => {
    const m = document.createElement('div');
    m.className = 'menu skphone'; m.setAttribute('role', 'menu');
    const others = Array.from({ length: c.pageCount }, (_, i) => i).filter(i => i !== c.index).slice(0, 30);
    m.innerHTML = `<button role="menuitem" data-ph="none"><b>${esc(t('One drawing for every screen'))}</b></button>${others.map(i => `<button role="menuitem" data-ph="${i}"><b>${esc(t('On phones: {sheet}', { sheet: c.sheetName(i) }))}</b></button>`).join('')}`;
    anchor.parentElement!.append(m);
    const r = anchor.getBoundingClientRect(), pr = anchor.parentElement!.getBoundingClientRect();
    m.style.left = `${r.left - pr.left}px`; m.style.top = `${r.bottom - pr.top + 4}px`;
    const done = (v: number | null | undefined) => { m.remove(); document.removeEventListener('pointerdown', away, true); res(v); };
    const away = (e: Event) => { if (!m.contains(e.target as Node)) done(undefined); };
    /* (a menu opened over this one settles this one as dismissed) */
    replaceMenu('.skphone', m, () => done(undefined));
    document.addEventListener('pointerdown', away, true);
    m.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ph]'); if (b) done(b.dataset.ph === 'none' ? null : Number(b.dataset.ph)); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(undefined); } });
    (m.querySelector('button') as HTMLElement).focus();
  });
}
