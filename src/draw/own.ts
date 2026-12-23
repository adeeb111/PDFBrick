// Your drawings: what was drawn once and saved from Draw (Export, Save for reuse) as a signature, a logo, a banner or word
// art, shown as thumbnails wherever something can be put in. They are kept with the saved drawings (bricks.ts), on this
// computer only, as drawing items: the sharp picture (SVG) and the PNG are made from them when they are needed.
import { listBricks, loadBricks, saveBrick, renameBrick, deleteBrick, OWN_KINDS, type Brick, type OwnKind } from './bricks';
import { allItems, copyItems, exportSvg, type Clip } from './features';
import { withoutHidden, type Prim } from './display';
import type { DFrame, DPage } from './model';
import { esc, toast, replaceMenu } from '../app/dom';
import { icons } from '../ui/icons';
import { t } from '../i18n/i18n';

export type { OwnKind } from './bricks';
export interface OwnDrawing { name: string; kind?: OwnKind; svg: string; png: Uint8Array; /** the PNG as a data: address */ src: string; /** its size in points, as it was drawn */ w: number; h: number }

const HEADS: [OwnKind | '', () => string][] = [
  ['signature', () => t('Signatures')], ['logo', () => t('Logos')], ['banner', () => t('Banners')], ['wordart', () => t('Word art')], ['', () => t('Other drawings')],
];
const kindName = (k: OwnKind | '') => ({ signature: t('Signature'), logo: t('Logo'), banner: t('Banner'), wordart: t('Word art'), '': t('Other drawing') })[k];

/** What Save for reuse takes: the picked items, or everything shown on the page. The page colour and a document's own
 *  running text are not part of a drawing. */
export function toSave(p: DPage, sel: ReadonlySet<string>, shown = { notes: true, drawing: true }): Clip | null {
  const seen = withoutHidden(p), flow = new Set(p.frames.filter(f => f.flow).map(f => f.id));
  const ids = allItems(seen).filter(x => !flow.has(x.id) && (sel.size ? sel.has(x.id) : ((x as { layer?: string }).layer === 'notes' ? shown.notes : shown.drawing))).map(x => x.id);
  const clip = copyItems(seen, new Set(ids));
  clip.page.covers = [];
  return croppedSvg(clip) ? clip : null;
}

/** A drawing cut to what is drawn, with nothing behind it. */
export function croppedSvg(clip: Clip, frames?: Map<string, Prim[]>): { svg: string; w: number; h: number } | null {
  const svg = exportSvg(clip.page, { notes: true, drawing: true }, frames, false);
  const box = svg && /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(svg); if (!svg || !box) return null;
  let [x, y, w, h] = box.slice(1).map(Number);
  /* pen strokes are measured exactly, so they need only a hair of room (words are measured roughly and keep more) */
  const p = clip.page, penOnly = p.ink.length > 0 && allItems(p).length === p.ink.length;
  if (penOnly) { x += 6; y += 6; w -= 12; h -= 12; }
  return { svg: svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"`), w, h };
}

/** Text boxes laid out as words: a picture holding HTML cannot be turned into a PNG. */
export async function framesAsWords(frames: DFrame[]): Promise<Map<string, Prim[]> | undefined> {
  if (!frames.length) return undefined;
  const { layoutFrame } = await import('../text/layout'), out = new Map<string, Prim[]>();
  for (const f of frames) out.set(f.id, (await layoutFrame(f, face => face.key)).filter(q => q.id !== '__break' && !q.id.startsWith('__rep:')));
  return out;
}

/** The size it is put in at, in points: as it was drawn, made smaller only when it is too big for what it is or for the
 *  room there is. A signature stays the size of a signature; a banner may fill the width. */
export function ownSize(kind: OwnKind | undefined, w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  const [bw, bh] = ({ signature: [150, 75], logo: [160, 110], banner: [Infinity, 220], wordart: [360, 220] } as Record<string, [number, number]>)[kind ?? ''] ?? [Infinity, Infinity];
  const k = Math.min(1, bw / w, bh / h, maxW / w, maxH / h);
  return { w: w * k, h: h * k };
}

/** The saved drawing as SVG and as a sharp PNG with a see-through background. */
export async function drawingOf(b: Brick): Promise<OwnDrawing | null> {
  const c = croppedSvg(b.clip, await framesAsWords(b.clip.page.frames)); if (!c) return null;
  const url = URL.createObjectURL(new Blob([c.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const long = Math.max(c.w, c.h), k = Math.max(800, Math.min(2400, long * 4)) / long;
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(c.w * k)); cv.height = Math.max(1, Math.round(c.h * k));
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    const src = cv.toDataURL('image/png'), bin = atob(src.slice(src.indexOf(',') + 1));
    return { name: b.name, kind: b.kind, svg: c.svg, png: Uint8Array.from(bin, ch => ch.charCodeAt(0)), src, w: c.w, h: c.h };
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}

/** Asks what it is and its name, and saves it. */
export async function saveForReuse(clip: Clip | null): Promise<Brick | null> {
  if (!clip) { toast(t('Nothing to save yet. Draw something first.')); return null; }
  const c = croppedSvg(clip)!, pen = clip.page.ink.length > 0 && allItems(clip.page).length === clip.page.ink.length;
  const guess: OwnKind = c.w > c.h * 5 ? 'banner' : pen ? 'signature' : 'logo';
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Save for reuse'), [
    { k: 'select', id: 'kind', label: t('Save it as'), value: guess, options: ([...OWN_KINDS, ''] as const).map(k => [k, kindName(k)] as [string, string]), raw: true },
    { k: 'text', id: 'name', label: t('Name (optional)'), value: '', raw: true },
  ], t('Save'), t('It is cut to what you drew, without the page behind it, and kept on this computer.'));
  if (!v) return null;
  const kind = OWN_KINDS.find(k => k === v.kind);
  try {
    const names = new Set((await loadBricks()).map(b => b.name));
    let name = String(v.name).trim();
    if (!name) { name = kindName(kind ?? ''); for (let n = 2; names.has(name); n++) name = `${kindName(kind ?? '')} ${n}`; }
    const b = await saveBrick(name, clip, kind);
    toast(kind === 'signature' ? t('"{name}" is saved. Sign offers it now, and it is under Your drawings.', { name: b.name }) : t('"{name}" is saved. It is under Your drawings in Write, Slides, Notes, Edit and Draw.', { name: b.name }), 'ok');
    return b;
  } catch (e) { toast(t('Not saved: {reason}', { reason: (e as Error)?.message ?? String(e) }), 'bad'); return null; }
}

const MIME = 'text/x-pdfbrick-own';
/** Lets a drawing be dragged from Your drawings onto `el`. */
export function takeOwnDrops(el: HTMLElement, put: (b: Brick, e: DragEvent) => void) {
  el.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes(MIME)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
  el.addEventListener('drop', e => {
    const id = e.dataTransfer?.getData(MIME); if (!id) return;
    e.preventDefault(); e.stopPropagation();
    void listBricks().then(l => { const b = l.find(x => x.id === id); if (b) put(b, e); });
  });
}

const uri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const PENCIL = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';

/** The list of thumbnails under `anchor` (or in the middle of the window). Resolves to the one clicked, or null.
 *  `save`: a button that saves what is drawn now. `drag`: they can be dragged onto what is behind the list. */
export function chooseOwn(anchor?: HTMLElement | null, opts: { save?: () => void; drag?: boolean } = {}): Promise<Brick | null> {
  return new Promise(resolve => {
    const m = document.createElement('div');
    m.className = 'menu newmenu finishmenu owndraw'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', t('Your drawings')); m.tabIndex = -1;
    let list: Brick[] = [], done = false;
    const end = (b: Brick | null, focus = true) => {
      if (done) return; done = true;
      m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true);
      anchor?.setAttribute('aria-expanded', 'false');
      if (focus && !b) anchor?.focus({ preventScroll: true });
      resolve(b);
    };
    const asking = () => !!document.querySelector('.dialog-wrap');
    const out = (e: Event) => { if (!m.contains(e.target as Node) && !(e.target as Element).closest?.('.dialog-wrap')) end(null, false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !asking()) { e.preventDefault(); e.stopImmediatePropagation(); end(null); } };
    const place = () => {
      const r = anchor?.isConnected ? anchor.getBoundingClientRect() : null, w = m.offsetWidth, h = m.offsetHeight;
      const x = r ? (document.documentElement.dir === 'rtl' ? r.right - w : r.left) : (innerWidth - w) / 2;
      const y = r ? (r.bottom + 4 + h > innerHeight - 8 && r.top > innerHeight / 2 ? r.top - 4 - h : r.bottom + 4) : (innerHeight - h) / 2;
      Object.assign(m.style, { position: 'fixed', left: `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`, top: `${Math.max(8, Math.min(y, innerHeight - h - 8))}px` });
    };
    const tile = (b: Brick) => {
      const c = croppedSvg(b.clip), n = esc(b.name);
      return `<div class="owntile" data-drag="${esc(b.id)}" draggable="${!!opts.drag}"><button class="ownpick" data-own="${esc(b.id)}" title="${n}">${c ? `<img src="${uri(c.svg)}" alt="" draggable="false">` : '<i></i>'}<b dir="auto">${n}</b></button><div class="ownacts"><button class="iconbtn" data-ownname="${esc(b.id)}" title="${esc(t('Rename'))}" aria-label="${esc(t('Rename {name}', { name: b.name }))}">${PENCIL}</button><button class="iconbtn" data-owndel="${esc(b.id)}" title="${esc(t('Delete'))}" aria-label="${esc(t('Delete {name}', { name: b.name }))}">${icons.close.replace('class="ico"', 'class="ico sm"')}</button></div></div>`;
    };
    const fill = async () => {
      let bad = false;
      try { list = await loadBricks(); } catch { bad = true; }
      if (done) return;
      const kindOf = (b: Brick) => (OWN_KINDS.find(k => k === b.kind) ?? '');
      m.innerHTML = `<div class="ownhead"><h2>${esc(t('Your drawings'))}</h2>${opts.save ? `<button class="secondary press" data-ownsave>${esc(t('Save for reuse…'))}</button>` : ''}</div>`
        + (bad ? `<p class="hint">${esc(t('Your saved drawings could not be read. Close PDFBrick, open it again and try once more.'))}</p>`
          : !list.length ? `<p class="hint">${esc(t('Nothing saved yet. In Draw, draw a signature, a logo or a banner, then choose Export, Save for reuse.'))}</p>`
          : HEADS.map(([k, name]) => { const l = list.filter(b => kindOf(b) === k); return l.length ? `<h3>${esc(name())}</h3><div class="owngrid" data-kind="${k}">${l.map(tile).join('')}</div>` : ''; }).join('')
            + `<p class="hint">${esc(opts.drag ? t('Click one to put it in, or drag it to its place.') : t('Click one to put it in.'))}</p>`);
      place();
    };
    m.addEventListener('click', e => {
      const at = e.target as HTMLElement, by = (k: string) => { const id = at.closest<HTMLElement>(`[data-${k}]`)?.dataset[k]; return id ? list.find(b => b.id === id) : undefined; };
      if (at.closest('[data-ownsave]')) { end(null, false); opts.save!(); return; }
      const pick = by('own'), name = by('ownname'), del = by('owndel');
      if (pick) end(pick);
      if (name || del) void (async () => {
        const F = await import('../app/form');
        try {
          if (name) { const v = (await F.askText(t('Name'), name.name))?.trim(); if (!v) return; await renameBrick(name.id, v); }
          if (del) { if (!await F.ask(t('Delete "{name}"? Pages that already use it keep their copy.', { name: del.name }), t('Delete'), { cancelFirst: true })) return; await deleteBrick(del.id); }
        } catch (err) { toast(t('That did not work: {reason}', { reason: (err as Error)?.message ?? String(err) }), 'bad'); }
        await fill(); m.focus({ preventScroll: true });
      })();
    });
    m.addEventListener('dragstart', e => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-drag]')?.dataset.drag; if (!id || !e.dataTransfer) return;
      e.dataTransfer.setData(MIME, id); e.dataTransfer.effectAllowed = 'copy';
      /* out of the way while one is carried, so it can be let go on what the list covers */
      setTimeout(() => m.classList.add('away'));
    });
    m.addEventListener('dragend', e => { m.classList.remove('away'); if (e.dataTransfer?.dropEffect !== 'none') end(null, false); });
    document.body.append(m);
    replaceMenu('.newmenu', m, () => end(null, false));
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true);
    anchor?.setAttribute('aria-expanded', 'true');
    void fill().then(() => (m.querySelector<HTMLElement>('.ownpick') ?? m).focus({ preventScroll: true }));
  });
}

/** Your drawings, for any place that takes a picture: shows them and gives the one clicked, or null. */
export async function pickOwnDrawing(anchor?: HTMLElement | null): Promise<OwnDrawing | null> {
  const b = await chooseOwn(anchor); if (!b) return null;
  const d = await drawingOf(b);
  if (!d) toast(t('That drawing could not be made into a picture.'), 'bad');
  return d;
}
