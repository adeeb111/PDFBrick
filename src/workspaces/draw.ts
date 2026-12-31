import { PHOTO_ACCEPT } from '../formats/registry';
import { edition } from '../core/edition';
import { ask } from '../app/form';
import { sendTo, sendButton, docName } from '../app/sendto';
// Draw workspace: TopoDraw on a PDF page. The page is a locked background; the drawing is
// an SVG layer in page points. Tool keys work like TopoDraw's and never animate.
import { hooks } from '../app/hooks';
import { GLYPH } from '../draw/glyphs';
import { deviceGroups, deviceName as nameOf, viewHasFewer } from '../draw/device-sets';
import { row } from '../ui/rows';
import { closePopupsOnOutside, showSave } from '../ui/phonetop';
const deviceName = (id: string) => nameOf(id, state.prefs);
import { viewOf } from '../ui/views';
import { state, controller, renderer, refresh } from '../app/state';
import { esc, $, toast, download, openPicker } from '../app/dom';
import { icons } from '../ui/icons';
import { brickBounds, type Brick } from '../draw/bricks';
import { chooseOwn, croppedSvg, framesAsWords, ownSize, saveForReuse, takeOwnDrops, toSave } from '../draw/own';
import { drawings } from '../draw/store';
import { NET_KIT, kitPiece, kitClip } from '../draw/netkit';
import { LINK_TYPES, LINK_GROUPS, linkType, usedTypes, PROTOCOLS, protoName, type LinkType } from '../draw/linktypes';
import { toPrims, toSvg, linkRoute, cellRect, ROW_H, type Prim } from '../draw/display';
import { uid, bbOf, mapInk, opFromPercent, setOpacity, type DPage, type DBox, type Shape, type DLink, type DTable } from '../draw/model';
import {
  copyItems, pasteClip, classifyText, makeTable, tableIntoBox, eraseStroke, lassoPick, scaleItems, formatOf, applyFormat,
  TEMPLATES, template, exportSvg, exportDrawio, drawnBounds, anchorOf, tableSize, type Clip, type Fmt, type TemplateId,
  allItems,
} from '../draw/features';
import { present } from './present';
import * as arrangeMod from '../draw/arrange';
import { myIcons, addIcons, removeIcon } from '../draw/my-icons';
import { smooth, snapShape, portAt, distToPolyline, type Pt } from '../draw/geometry';
import { withoutArt } from '../draw/pdf';
import { topLayer } from '../app/layers';
import { typing } from '../app/typing';
import type { Item } from '../app/contextmenu';
import { commitDrawings, movePages, onlySavedSince, pagesAfter, stepBack, flattenOnSave } from '../draw/commit';
import { PDFDocument } from 'pdf-lib';
import { t, tn, dateTime } from '../i18n/i18n';
import { emptyDrop } from '../ui/drop';

const PT = 96 / 72;
/** Draw ▸ Templates follows the packs as File ▸ New from template does (office/templates-views.ts DIAGRAMS): the network
 *  and software diagrams show only with their pack on. */
const TEMPLATE_PACK: Record<string, 'network' | 'dev' | 'media'> = {
  ring: 'network', 'spine-leaf': 'network', mpls: 'network', 'mobile-core': 'network', ptp: 'network', 'hub-spoke': 'network', 'dual-homed': 'network', 'wifi-floor': 'network',
  architecture: 'dev', sequence: 'dev', pipeline: 'dev', 'state-machine': 'dev', er: 'dev', storyboard: 'media',
};
/** The network shapes belong to the Network engineering pack (a box already drawn as one keeps its shape). */
const NETWORK_SHAPES = ['router', 'server', 'switch'];
/** Shape names in the chosen language, looked up when shown. */
const SHAPE_NAME: Record<string, string> = {
  get box() { return t('Box'); }, get circle() { return t('Circle'); }, get router() { return t('Router'); },
  get server() { return t('Server'); }, get switch() { return t('Switch'); }, get cloud() { return t('Cloud'); },
};
type Tool = 'select' | 'lasso' | 'box' | 'circle' | 'router' | 'device' | 'text' | 'note' | 'table' | 'line' | 'wireless' | 'pen' | 'hl' | 'arrow' | 'erase' | 'stamp' | 'paint' | 'laser';
export const TOOLS: { id: Tool; key: string; label: string; svg: string }[] = [
  { id: 'select', key: 'v', get label() { return t('Select'); }, svg: '<path d="m4 3 7 17 2-7 7-2z"/>' },
  { id: 'lasso', key: 'q', get label() { return t('Lasso'); }, svg: '<path d="M12 4c5 0 8 2.5 8 5.5S16 15 12 15s-8-2.5-8-5.5S7 4 12 4z" stroke-dasharray="3 2"/><path d="M6 13c-1 2 0 4 2 5"/>' },
  { id: 'box', key: 'b', get label() { return t('Box'); }, svg: '<rect x="4" y="6" width="16" height="12" rx="2"/>' },
  { id: 'circle', key: 'c', get label() { return t('Circle'); }, svg: '<circle cx="12" cy="12" r="8"/>' },
  { id: 'router', key: 'r', get label() { return t('Router'); }, svg: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8M14 10l2 2-2 2"/>' },
  { id: 'text', key: 't', get label() { return t('Text'); }, svg: '<path d="M5 5h14M12 5v14"/>' },
  { id: 'note', key: 'n', get label() { return t('Note'); }, svg: '<path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/>' },
  { id: 'table', key: 'g', get label() { return t('Table'); }, svg: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 14.5h18M9 5v14M15 5v14"/>' },
  { id: 'line', key: 'l', get label() { return t('Line'); }, svg: '<path d="M3 5h5v5H3zM16 14h5v5h-5z"/><path d="M8 7.5h4v9h4"/>' },
  { id: 'wireless', key: 'k', get label() { return t('Wireless'); }, svg: '<circle cx="4.5" cy="19.5" r="2"/><circle cx="19.5" cy="4.5" r="2"/><path d="M6.5 17.5c1-2.5 3.5-1 4.5-3.5s3.5-1 4.5-3.5"/>' },
  { id: 'pen', key: 'd', get label() { return t('Pen'); }, svg: '<path d="M3 21l3-1 12-12-2-2L4 18z"/><path d="m14 6 4 4"/>' },
  { id: 'hl', key: 'h', get label() { return t('Highlight'); }, svg: '<path d="m9 15 6-6 3 3-6 6H9z"/><path d="M4 21h8"/>' },
  { id: 'arrow', key: 'a', get label() { return t('Arrow pen'); }, svg: '<path d="M5 19 19 5M10 5h9v9"/>' },
  { id: 'erase', key: 'e', get label() { return t('Eraser'); }, svg: '<path d="m7 21-4-4L15 5l4 4L9 19"/><path d="M7 21h13"/>' },
  { id: 'stamp', key: 's', get label() { return t('Stamp'); }, svg: '<circle cx="12" cy="12" r="8"/><path d="M11 9h1.5v7"/>' },
  { id: 'laser', key: 'w', get label() { return t('Laser pointer'); }, svg: '<circle cx="17" cy="7" r="2.5"/><path d="M4 20c4-1 7-4 11-11"/>' },
  { id: 'paint', key: 'f', get label() { return t('Format'); }, svg: '<rect x="4" y="3" width="14" height="6" rx="1.5"/><path d="M18 6h2v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/>' },
];
const COLORS = ['#1F5FD6', '#16181D', '#5B6270', '#E5484D', '#1E8E5A', '#B54708', '#6B47D6'];

const ui = {
  tool: 'select' as Tool, sel: new Set<string>(), color: '#1F5FD6', width: 2, elbow: true,
  showDrawing: true, showNotes: true, mode: 'editable' as 'editable' | 'flatten',
  fmt: null as Fmt | null, clip: null as Clip | null, clipText: '', pasteN: 0, lastMermaid: '', device: 'pc', lt: '',
  /* a picture being marked: the next drag over it blacks out, pixelates or crops that part */
  mark: null as { k: 'redact' | 'blur' | 'crop'; id: string } | null,
};

let root: HTMLElement;
let svg: SVGSVGElement;
let unsub: (() => void) | null = null;
let pageW = 595, pageH = 842;
let keepPanel = false; /* set while a panel field writes, so the field being typed in is not rebuilt */

/* the area being marked on a picture from the keyboard (Black out, Blur, Crop) */
let markBox: { x: number; y: number; w: number; h: number } | null = null;
const docId = () => state.activeDoc!;
flattenOnSave.set('draw', () => ui.mode === 'flatten');
const pageIndex = () => state.currentPage;
/** One step back or on, showing the page it was on. */
function step(redo: boolean) {
  const id = docId(), page = stepBack(id, redo, false);
  if (page === undefined || page === state.currentPage || page >= controller.current(id).pageCount) return;
  state.currentPage = page; ui.sel.clear(); void loadBackground();
}
const page = (): DPage => drawings.page(docId(), pageIndex());
const change = (fn: (p: DPage) => void) => drawings.change(docId(), pageIndex(), fn);

/** What is selected in Draw now (for the Terminal). */
export const selection = (): ReadonlySet<string> => ui.sel;

// what was selected belongs to the document it was selected in
let drawnDoc: string | null = null;
export function mountDraw(el: HTMLElement) {
  root = el;
  if (state.activeDoc !== drawnDoc) { ui.sel.clear(); drawnDoc = state.activeDoc; }
  if (!state.activeDoc) {
    el.innerHTML = emptyDrop(t('Draw'), t('Open a PDF to draw on its pages, or start a blank drawing.'), `<button class="secondary press" data-blank>${esc(t('New blank drawing'))}</button>`);
    $('[data-blank]', el)!.addEventListener('click', () => void newBlankDrawing());
    return;
  }
  el.innerHTML = `
    <div class="phonetop" aria-label="${esc(t('Drawing'))}">
      <div class="pt-pill"><button class="iconbtn press" data-ph="back" aria-label="${esc(t('Back'))}">${icons.back}</button><span class="pt-name"></span></div>
      <div class="pt-pill"><button class="iconbtn press" data-ph="undo" aria-label="${esc(t('Undo'))}">${icons.undo}</button><button class="iconbtn press" data-ph="redo" aria-label="${esc(t('Redo'))}">${icons.redo}</button><button class="iconbtn press" data-ph="save" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('Save or download'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg></button><button class="iconbtn press" data-ph="more" aria-label="${esc(t('More'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg></button></div>
    </div>
    <div class="phsave" role="menu" aria-label="${esc(t('Save'))}" hidden>
      <button role="menuitem" data-ph="save-pdf">${row('pdf', t('Save as PDF'), t('Stays editable in PDFBrick'))}</button>
      <button role="menuitem" data-ph="save-png">${row('picture', t('Save as picture'), t('PNG, for chat and email'))}</button>
      <button role="menuitem" data-ph="save-svg">${row('picture', t('Save as SVG'), t('Sharp at any size'))}</button>
      <button role="menuitem" data-ph="add-pdf">${row('open', t('Draw on a PDF'), t('Open a PDF and draw on its pages'))}</button>
    </div>
    <div class="toolbar drawtools${moreTools() ? ' showall' : ''}" data-net="${state.prefs.packNetwork}" role="toolbar" aria-label="${esc(t('Drawing tools'))}">
      <button class="tool press phone-only" data-ph="format" aria-expanded="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>${esc(t('Style'))}</button>
      ${TOOLS.map(x => x.id === 'router' ? deviceButton() : `<button class="tool press" data-tool="${x.id}"${x.id === 'wireless' ? ' data-pack="network"' : ''} title="${esc(x.label)} (${x.key.toUpperCase()})"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${x.svg}</svg>${esc(x.label)}</button>`).join('')}
      <button class="tool press drawmore" data-act="moretools" aria-expanded="${moreTools()}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg><span class="dmore">${esc(t('More'))}</span><span class="dless">${esc(t('Fewer'))}</span></button>
      <div class="sep"></div>
      <button class="tool press" data-act="undo" title="Ctrl+Z">${icons.undo}${esc(t('Undo'))}</button>
      <button class="tool press" data-act="redo" title="Ctrl+Y">${icons.redo}${esc(t('Redo'))}</button>
      <div class="sep"></div>
      <button class="tool press" data-act="picture" title="${esc(t('Insert a picture or icon (or paste one)'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg>${esc(t('Picture'))}</button>
      ${edition.leftOut.has('draw:chart') ? '' : `<button class="tool press" data-act="chart" title="${esc(t('Chart from Excel: pick a spreadsheet, the cells and the kind of chart'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/></svg>${esc(t('Chart'))}</button>`}
      <div class="menuwrap"><button class="tool press" data-act="menu-templates" aria-haspopup="menu" aria-expanded="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M11 7 6 16M13 7l5 9M7.2 18h9.6"/></svg>${esc(t('Templates'))}</button>
        <div class="menu" role="menu" data-menu="templates" hidden>${TEMPLATES.map(x => `<button role="menuitem" data-template="${x.id}"${TEMPLATE_PACK[x.id] ? ` data-pack="${TEMPLATE_PACK[x.id]}"` : ''}>${row(x.icon, x.label, x.hint)}</button>`).join('')}<button role="menuitem" data-fromtext>${row('flow', t('From document text…'), t('Steps, dates, links or headings become a diagram'))}</button><button role="menuitem" data-pack="dev" data-mermaid>${row('code', t('From Mermaid text…'), t('A flowchart becomes boxes and links'))}</button>${kitMenu()}</div></div>
      <button class="tool press" data-act="own" aria-haspopup="dialog" aria-expanded="false" title="${esc(t('Your saved signatures, logos, banners and other drawings'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="7" y="13" width="10" height="6" rx="1"/></svg>${esc(t('Your drawings'))}</button>
      <div class="sep"></div>
      <button class="tool press" data-act="blank">${icons.plus}${esc(t('Blank page'))}</button>
      <button class="tool press" data-act="sketch" title="${esc(t('Turn the sketch into a web page, a sheet, slides or a document'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17c3-5 5 1 8-4"/><path d="M14 7h6v6"/><path d="m20 7-6 6"/><rect x="3" y="3" width="8" height="6" rx="1"/></svg>${esc(t('Convert'))}</button>
      <div class="menuwrap"><button class="tool press" data-act="menu-export" aria-haspopup="menu" aria-expanded="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6h14v-6"/></svg>${esc(t('Export'))}</button>
        <div class="menu" role="menu" data-menu="export" hidden>
          <button role="menuitem" data-reuse>${row('stamp', t('Save for reuse…'), t('As a signature, logo, banner or word art'))}</button>
          <button role="menuitem" data-export="svg">${row('picture', t('SVG picture'), t('Sharp at any size'))}</button>
          <button role="menuitem" data-export="png">${row('picture', t('PNG picture'), t('For chat and email'))}</button>
          <button role="menuitem" data-export="drawio">${row('project', t('draw.io file'), t('Opens in diagrams.net'))}</button>
          <button role="menuitem" data-export="vsdx">${row('project', t('Visio file'), t('This page, its lines still joined'))}</button>
          <button role="menuitem" data-look>${row('draw', t('Picture in a look…'), t('Pencil, whiteboard, blueprint'))}</button></div></div>
      <button class="tool press" data-act="present" aria-haspopup="menu" title="${esc(t('Present: full screen, presenter view with notes and timer, rehearse, check slides'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><circle cx="14" cy="10" r="1.6" fill="currentColor"/></svg>${esc(t('Present'))}</button>
    </div>
    <div class="body">
      <div class="drawnav"><div class="dn-head"><button class="iconbtn press" data-act="prev" aria-label="${esc(t('Previous page'))}">${icons.back}</button><span class="pg"></span><button class="iconbtn press" data-act="next" aria-label="${esc(t('Next page'))}">${icons.forward}</button></div>
        <section class="dn-sec" aria-label="${esc(t('Drawing sheets'))}"><h3>${esc(t('Drawing sheets'))}</h3><ol class="sheets" data-sheets></ol><button class="lnk dn-add" data-act="blank">+ ${esc(t('Add sheet'))}</button></section>
        <section class="dn-sec" aria-label="${esc(t('States'))}"><h3>${esc(t('States'))}</h3><button class="secondary press dn-cap" data-act="capture" title="${esc(t('Keeps every sheet as it is now, in the file; go back to it any time'))}">${esc(t('Capture this state'))}</button><ol class="states" data-states></ol></section></div>
      <main class="viewer drawstage" tabindex="0" aria-label="${esc(t('Drawing canvas'))}"><div class="page drawpage"><img alt="" hidden><svg class="ink" xmlns="http://www.w3.org/2000/svg"></svg><textarea class="inplace" hidden aria-label="${esc(t('Edit text'))}"></textarea></div></main>
      <aside class="panel drawpanel" aria-label="${esc(t('Properties and layers'))}"></aside>
    </div>`;
  svg = $('svg.ink', root) as unknown as SVGSVGElement;

  // the Device list's switch: arrow keys move between its two choices, as in any radio group
  root.querySelector('.devmenu')?.addEventListener('keydown', e => {
    const k = (e as KeyboardEvent).key, at = (e.target as HTMLElement).closest<HTMLElement>('.devscope [data-devall]');
    if (!at || !['ArrowLeft', 'ArrowRight'].includes(k)) return;
    e.preventDefault(); e.stopPropagation();
    root.querySelector<HTMLElement>(`.devscope [data-devall="${at.dataset.devall === '1' ? '' : '1'}"]`)?.click();
  });
  // the phone layout's own buttons: back, undo, redo, more (the full menus) and Format (the properties as a sheet)
  closePopupsOnOutside();
  root.addEventListener('click', e => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-ph]')?.dataset.ph; if (!p) return;
    e.stopPropagation();
    if (p === 'undo' || p === 'redo') step(p === 'redo');
    if (p === 'format') { const on = document.body.classList.toggle('ph-format'); root.querySelector('[data-ph="format"]')?.setAttribute('aria-expanded', String(on)); }
    if (p === 'more') void import('../ui/phonetop').then(m => m.phoneMore([
      ['page', 'page', t('Add a page'), t('A blank page after this one'), () => void addBlankPage()],
      ['present', 'slides', t('Present'), t('This page full screen'), () => root.querySelector<HTMLElement>('[data-act="present"]')?.click()],
    ]));
    const sheet = root.querySelector<HTMLElement>('.phsave')!;
    if (p === 'save') { showSave(sheet, !!sheet.hidden); return; }
    showSave(sheet, false);
    if (p === 'save-pdf') void import('../app/actions').then(m => m.saveActive());
    if (p === 'save-png') void exportAs('png');
    if (p === 'save-svg') void exportAs('svg');
    if (p === 'add-pdf') void import('../app/actions').then(async m => { await m.openFiles(); state.workspace = 'draw'; refresh('chrome', 'workspace', 'status'); });
    if (p === 'back') void import('../ui/phonetop').then(m => m.goBackOut());
  }, true);
  root.querySelector('.pt-name')!.textContent = controller.list().find(d => d.id === docId())?.name ?? t('Drawing');
  root.querySelector('.toolbar')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.tool) { setTool(b.dataset.tool as Tool); return; }
    const a = b.dataset.act;
    if (a === 'moretools') { const on = !moreTools(); try { localStorage.setItem(MORE_KEY, on ? '1' : ''); } catch { /* this session */ } b.closest('.drawtools')!.classList.toggle('showall', on); b.setAttribute('aria-expanded', String(on)); return; }
    if (b.dataset.devall !== undefined) { const all = b.dataset.devall === '1', m = root.querySelector<HTMLElement>('.devmenu')!; m.innerHTML = deviceList(all); m.scrollTop = 0; m.querySelector<HTMLElement>(`[data-devall="${all ? '1' : ''}"]`)?.focus(); return; }
    if (b.hasAttribute('data-myicon-add')) {
      closeMenus();
      void (async () => {
      const { chooseFiles } = await import('../app/dom');
      const files = await chooseFiles('.svg,.png,.jpg,.jpeg', true); if (!files.length) return;
      const r = await addIcons(files);
      toast(r.full ? t('This computer has no room for more icons. Remove some first.') : tn(r.added, 'Added {n} icon. It is under Your icons.', 'Added {n} icons. They are under Your icons.') + (r.unread ? ` ${tn(r.unread, '{n} could not be added (over 2 MB, or the list is full).', '{n} could not be added (over 2 MB, or the list is full).')}` : ''), r.full ? 'bad' : 'ok');
      root.querySelectorAll('.devmenu').forEach(m => { m.innerHTML = deviceList(false); });
      })();
      return;
    }
    if (b.dataset.myiconDel) { removeIcon(b.dataset.myiconDel); root.querySelectorAll('.devmenu').forEach(m => { m.innerHTML = deviceList(false); }); return; }
    if (b.dataset.device) { closeMenus(); ui.device = b.dataset.device; refreshDeviceButton(); setTool('device'); return; }
    if (b.dataset.template) { closeMenus(); insertTemplate(b.dataset.template as TemplateId); return; }
    if (b.dataset.kit) { closeMenus(); insertKit(b.dataset.kit); return; }
    if (b.hasAttribute('data-mermaid')) { closeMenus(); void askMermaid(); return; }
    if (b.hasAttribute('data-fromtext')) { closeMenus(); void askFromText(); return; }
    if (b.dataset.export) { closeMenus(); void exportAs(b.dataset.export as 'svg' | 'png' | 'drawio' | 'vsdx'); return; }
    if (b.dataset.look !== undefined) { closeMenus(); void import('../draw/look-dialog').then(m => m.openLooks(page(), pageW, pageH, (controller.list().find(d => d.id === docId())?.name ?? 'drawing').replace(/\.pdf$/i, ''))); return; }
    if (b.dataset.reuse !== undefined) { closeMenus(); saveOwn(); return; }
    if (a?.startsWith('menu-')) { toggleMenu(a.slice(5), b); return; }
    closeMenus();
    if (a === 'own') void openOwn(b);
    if (a === 'picture') void pickPicture();
    if (a === 'chart') void insertChart();
    if (a === 'present') { void presentMenu(b); return; }
    if (a === 'undo' || a === 'redo') step(a === 'redo');
    if (a === 'blank') void addBlankPage();
    if (a === 'sketch') void convert();
  });
  root.querySelector('.drawnav')!.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    const n = controller.current(docId()).pageCount;
    if (a === 'prev' && state.currentPage > 0) { state.currentPage--; ui.sel.clear(); void loadBackground(); }
    if (a === 'next' && state.currentPage < n - 1) { state.currentPage++; ui.sel.clear(); void loadBackground(); }
    if (a === 'blank') void addBlankPage();
    if (a === 'capture') void captureState();
    const go = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    if (go != null && Number(go) !== state.currentPage) { state.currentPage = Number(go); ui.sel.clear(); void loadBackground(); }
    const use = (e.target as HTMLElement).closest<HTMLElement>('[data-use]')?.dataset.use, del = (e.target as HTMLElement).closest<HTMLElement>('[data-sdel]')?.dataset.sdel;
    if (use) void ask(t('Make this state the drawing again? Ctrl+Z goes back.')).then(yes => { if (yes) { drawings.restoreState(docId(), use); toast(t('The drawing is back as it was in that state. Ctrl+Z undoes it.')); refresh('status'); } });
    if (del) void ask(t('Delete this captured state?'), 'OK', { cancelFirst: true }).then(yes => { if (yes) { drawings.deleteState(docId(), del); refresh('status'); } });
    refresh('status');
  });
  root.querySelector('.drawnav')!.addEventListener('dblclick', e => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    if (i != null) void renameSheet(Number(i));
  });
  wirePointer();
  const stage = root.querySelector<HTMLElement>('.drawstage')!;
  takeOwnDrops(stage, (b, e) => { const r = svg.getBoundingClientRect(); insertOwn(b, { x: ((e.clientX - r.left) / r.width) * pageW, y: ((e.clientY - r.top) / r.height) * pageH }); });
  stage.addEventListener('pb-menu', e => { if (ui.sel.size) (e as CustomEvent<Item[]>).detail.push({ label: t('Save for reuse…'), rule: true, run: saveOwn }); });
  wirePanel();
  unsub?.();
  unsub = drawings.on(() => {
    if (!root.isConnected) return;
    paint();
    // Don't rebuild the panel under the user's cursor while they type in a field.
    const a = document.activeElement;
    if (!keepPanel && !(a?.matches('input, textarea, select') && root.querySelector('.drawpanel')?.contains(a))) panel();
    keepPanel = false;
    navLists();
    refresh('chrome', 'status');
  });
  document.addEventListener('keydown', onKey, true);
  hooks.drawSelection = () => ui.sel.size;
  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCut);
  document.addEventListener('paste', onPaste);
  document.addEventListener('pointerdown', outsideMenu, true);
  root.querySelector('.drawtools')?.addEventListener('scroll', closeMenus, { passive: true }); addEventListener('resize', closeMenus);
  setTool(ui.tool);
  void loadBackground();
}

/** A save puts the drawing into the PDF, which changes nothing here: Draw stays as it is, the words being typed and what
 *  is selected with it, and only the page under it is brought up to date. False when Draw has to be drawn again. */
export function keepsUp(): boolean {
  const id = state.activeDoc;
  if (!id || !root?.isConnected || !onlySavedSince(id, shownRev)) return false;
  void loadBackground(true).catch(e => console.warn('[PDFBrick] the page under the drawing', e));
  return true;
}
/** The version of the file Draw shows. */
let shownRev: number | null = null;
/** Keeps the words in the open field now, and leaves it open (a save, a look at what is unsaved, closing). */
let keepField: (() => void) | null = null;
typing.add(() => { if (keepField && root?.isConnected) keepField(); });
/** Save, Print and the next file work while words are typed: the app sees those keys; every other key is the field's. */
const appKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && /^(s|p|tab)$/i.test(e.key);

export function unmountDraw() {
  keepField = null; shownRev = null;
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('copy', onCopy);
  document.removeEventListener('cut', onCut);
  document.removeEventListener('paste', onPaste);
  document.removeEventListener('pointerdown', outsideMenu, true);
  removeEventListener('resize', closeMenus);
  unsub?.(); unsub = null;
}

let fitted = '';
async function loadBackground(kept = false) {
  /* the check step belongs to the page it was opened on */
  const st = root && $('.drawstage', root); if (!kept && st?.querySelector('.sketchbar')) void import('./sketch-check').then(m => m.closeSketch(st));
  const id = docId(), rev = controller.current(id); shownRev = rev.id;
  // Show the page without PDFBrick's earlier drawn art; the editable drawing sits on top. A PDF with no art is the
  // same file, so its own copy in the page renderer is used rather than a second one
  const base = await withoutArt(rev.bytes), key = base === rev.bytes ? id : `${id}#base`;
  const l = await renderer.sync(key, rev.id, base);
  if (state.activeDoc !== id) return;
  /* (the page shown may be gone: the blank one added last was undone) */
  if (state.currentPage >= l.doc.pages.length) { state.currentPage = Math.max(0, l.doc.pages.length - 1); refresh('status'); }
  const pg = l.doc.pages[pageIndex()];
  pageW = pg.size.width; pageH = pg.size.height;
  /* (a small screen: a page wider than it is shown whole across when its file opens) */
  if (fitted !== id && edition.small) { fitted = id; state.zoom = Math.max(0.25, Math.min(1, Math.floor($('.drawstage', root)!.clientWidth / (pageW * PT) * 100) / 100)); }
  const box = $('.drawpage', root)!;
  Object.assign(box.style, { width: `${pageW * PT * state.zoom}px`, height: `${pageH * PT * state.zoom}px` });
  svg.setAttribute('viewBox', `0 0 ${pageW} ${pageH}`);
  const img = $<HTMLImageElement>('img', box)!;
  img.src = await renderer.page(key, pageIndex(), state.zoom * PT * (window.devicePixelRatio || 1));
  img.hidden = false;
  $('.pg', root)!.textContent = t('{page} of {count}', { page: pageIndex() + 1, count: rev.pageCount });
  /* (after a save, a field being typed in at the side is left alone) */
  paint(); if (!kept || !root.querySelector('.drawpanel')?.contains(document.activeElement)) panel(); navLists();
}

function setTool(to: Tool) {
  ui.tool = to;
  if (to !== 'line') ui.lt = '';
  root.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === to)));
  root.querySelector('[data-tool-like="device"]')?.setAttribute('aria-pressed', String(to === 'device'));
  svg.style.cursor = to === 'select' ? 'default' : to === 'erase' ? 'cell' : to === 'paint' ? 'copy' : 'crosshair';
  if (to === 'paint') {
    // With something selected, its format is picked up straight away.
    const one = ui.sel.size === 1 ? formatOf(page(), [...ui.sel][0]) : null;
    ui.fmt = one;
    toast(one ? t('Format picked up. Click items to paint it on; Esc stops.') : t('Click an item to pick up its format, then click others to paint it on.'));
  }
  if (root.querySelector('.drawpanel')) panel();
}

function paint() {
  const p = page();
  let s = toSvg(toPrims(p, { notes: ui.showNotes, drawing: ui.showDrawing }), ui.sel);
  // resize handles for one selected box
  const oneId = ui.sel.size === 1 ? [...ui.sel][0] : '';
  const ob = p.boxes.find(b => b.id === oneId), op = p.pics.find(i => i.id === oneId);
  const one = ob && !ob.lock ? bbOf(ob) : op && !op.lock ? { left: op.x, right: op.x + op.w, top: op.y, bottom: op.y + op.h } : null;
  if (ui.sel.size > 1) {
    // dashed frame round a group selection, so a lasso pick is visible
    const ids = [...ui.sel].map(id => anchorOf(p, id)).filter(Boolean);
    if (ids.length > 1) {
      const sub: DPage = { ...p, boxes: p.boxes.filter(b => ui.sel.has(b.id)), texts: p.texts.filter(b => ui.sel.has(b.id)), notes: [], links: [], ink: p.ink.filter(b => ui.sel.has(b.id)), tables: p.tables.filter(b => ui.sel.has(b.id)), pics: p.pics.filter(b => ui.sel.has(b.id)) };
      const g = drawnBounds(sub, { notes: true, drawing: true });
      if (g) s += `<rect class="marquee" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" pointer-events="none"/>`;
    }
  }
  if (one && ui.tool === 'select') {
    const bb = one, r = 4 / state.zoom;
    s += [[bb.left, bb.top], [bb.right, bb.top], [bb.left, bb.bottom], [bb.right, bb.bottom]]
      .map(([x, y], i) => `<rect class="handle" data-handle="${i}" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`).join('');
  }
  /* one line picked: a handle at each end, to drag that end onto another box */
  const ln = ui.tool === 'select' && oneId ? p.links.find(l => l.id === oneId) : undefined;
  if (ln) { const r = linkRoute(p, ln); if (r) { const R = 5 / state.zoom, [a, z] = [r.pts[0], r.pts[r.pts.length - 1]]; s += [[a, 'a'], [z, 'b']].map(([q, e]) => `<circle class="handle lend" data-lend="${e}" cx="${(q as Pt).x}" cy="${(q as Pt).y}" r="${R}"/>`).join(''); } }
  if (ui.mark && markBox) s += `<rect class="marquee mark-${ui.mark.k}" x="${markBox.x}" y="${markBox.y}" width="${markBox.w}" height="${markBox.h}" pointer-events="none"/>`;
  // a change somewhere else (another page or file, a panel field) leaves this page's picture as it is
  if (s === shown && svg.childElementCount) return;
  shown = s; svg.innerHTML = s;
}
let shown = '';

// ---------------------------------------------------------------- pointer handling
type Drag =
  | { k: 'laser' }
  | { k: 'lend'; id: string; end: 'a' | 'b'; el: SVGLineElement; from: Pt }
  | { k: 'mark'; start: Pt; el: SVGRectElement }
  | { k: 'move'; start: Pt; orig: DPage; moved: boolean }
  | { k: 'resize'; id: string; corner: number; bb: { left: number; right: number; top: number; bottom: number }; pic: boolean }
  | { k: 'lasso'; pts: Pt[]; el: SVGPolygonElement }
  | { k: 'marquee'; start: Pt; el: SVGRectElement }
  | { k: 'newbox'; shape: 'box' | 'circle' | 'router'; start: Pt; el: SVGRectElement }
  | { k: 'ink'; pts: [number, number, number][]; el: SVGPolylineElement; timer: number; snapped: boolean }
  | { k: 'link'; from: DBox; start: Pt; el: SVGLineElement }
  | { k: 'erase' };
let drag: Drag | null = null;
let penAt = -1e9;

/* the laser pointer: a red trail that fades in a second and a half, for pointing at things while presenting or on a
   call; never saved, never in the drawing */
const LASER_MS = 1500;
let trail: { x: number; y: number; t: number; gap?: boolean }[] = [], laserFrame = 0;
function laser(pt: Pt, start: boolean) {
  trail.push({ x: pt.x, y: pt.y, t: performance.now(), ...(start ? { gap: true } : {}) });
  if (!laserFrame) laserFrame = requestAnimationFrame(laserTick);
}
function laserTick() {
  laserFrame = 0;
  const now = performance.now();
  trail = trail.filter(q => now - q.t < LASER_MS);
  let g = svg.querySelector<SVGGElement>('g.laser');
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'laser'); g.setAttribute('pointer-events', 'none'); svg.append(g); }
  let d = '';
  trail.forEach((q, i) => { d += `${i === 0 || q.gap ? 'M' : 'L'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; });
  const last = trail[trail.length - 1], fade = last ? 1 - (now - last.t) / LASER_MS : 0;
  g.innerHTML = trail.length ? `<path d="${d}" fill="none" stroke="#E5484D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="${Math.max(0, fade).toFixed(2)}"/><circle cx="${last.x}" cy="${last.y}" r="5" fill="#E5484D" opacity="${Math.max(0, fade).toFixed(2)}"/>` : '';
  if (trail.length) laserFrame = requestAnimationFrame(laserTick);
}

function toPage(e: PointerEvent | MouseEvent): Pt {
  const r = svg.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * pageW, y: ((e.clientY - r.top) / r.height) * pageH };
}

function hitBox(p: DPage, pt: Pt): DBox | undefined {
  return [...p.boxes].reverse().find(b => { const bb = bbOf(b); return pt.x >= bb.left - 3 && pt.x <= bb.right + 3 && pt.y >= bb.top - 3 && pt.y <= bb.bottom + 3; });
}

/* A pointer that has already gone (or a synthetic one) cannot be captured; drawing still works without it. */
function captureOn(svg: SVGSVGElement, id: number): void { try { svg.setPointerCapture(id); } catch { /* not capturable */ } }
function wirePointer() {
  // Keep focus where the tool put it (the text being typed), not on the canvas behind it.
  // (no text selection on the canvas; the canvas itself takes focus, so Tab and the arrows work after a click)
  // (not while words are being typed: the press that opened the text field would close it again)
  svg.addEventListener('mousedown', e => { e.preventDefault(); if ($('.inplace', root)?.hidden !== false) $('.drawstage', root)?.focus({ preventScroll: true }); });
  // A pen near the screen hovers before it touches; remember when, for palm rejection.
  svg.addEventListener('pointermove', e => { if (e.pointerType === 'pen') penAt = e.timeStamp; }, { passive: true });
  svg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') penAt = e.timeStamp;
    // Palm rejection: while a pen is in use, a resting hand or finger does not draw.
    if (e.pointerType === 'touch' && e.timeStamp - penAt < 1500) return;
    // The pen's eraser end, or its barrel button, erases.
    if (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0)) { captureOn(svg, e.pointerId); drag = { k: 'erase' }; eraseAt(toPage(e)); return; }
    if (e.button !== 0) return;
    /* a press beside the words being typed ends them (they are kept), before this press does its own work */
    const typed = $('.inplace', root); if (typed && !typed.hidden) $('.drawstage', root)?.focus({ preventScroll: true });
    const pt = toPage(e), p = page(), target = (e.target as Element).closest('[data-id], [data-handle]') as SVGElement | null;
    captureOn(svg, e.pointerId);
    const tl = ui.tool;
    if (tl === 'select' && ui.mark) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      el.setAttribute('class', `marquee mark-${ui.mark.k}`); svg.append(el);
      drag = { k: 'mark', start: pt, el }; return;
    }
    const lend = (e.target as Element).closest('[data-lend]')?.getAttribute('data-lend') as 'a' | 'b' | null;
    if (tl === 'select' && lend && ui.sel.size === 1) {
      const id = [...ui.sel][0], c = e.target as SVGCircleElement, from = { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) };
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'line'); el.setAttribute('class', 'marquee');
      for (const [k, v] of Object.entries({ x1: from.x, y1: from.y, x2: pt.x, y2: pt.y })) el.setAttribute(k, String(v));
      svg.append(el); drag = { k: 'lend', id, end: lend, el, from }; return;
    }
    if (tl === 'select') {
      const h = target?.getAttribute('data-handle');
      if (h != null) {
        const id = [...ui.sel][0], b = p.boxes.find(x => x.id === id), pic = p.pics.find(x => x.id === id);
        const bb = b ? bbOf(b) : { left: pic!.x, right: pic!.x + pic!.w, top: pic!.y, bottom: pic!.y + pic!.h };
        drag = { k: 'resize', id, corner: Number(h), bb, pic: !!pic }; return;
      }
      const id = target?.getAttribute('data-id');
      if (id) {
        if (e.shiftKey) ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
        else if (!ui.sel.has(id)) { ui.sel.clear(); ui.sel.add(id); }
        drag = { k: 'move', start: pt, orig: structuredClone(p), moved: false };
      } else {
        if (!e.shiftKey) ui.sel.clear();
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        el.setAttribute('class', 'marquee'); svg.append(el);
        drag = { k: 'marquee', start: pt, el };
      }
      paint(); panel(); return;
    }
    if (tl === 'laser') { laser(pt, true); drag = { k: 'laser' }; return; }
    if (tl === 'lasso') {
      // a polygon whose point list grows by one per move: the outline is never rebuilt as a string
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      el.points.appendItem(point(pt.x, pt.y));
      el.setAttribute('class', 'marquee'); svg.append(el);
      ui.sel.clear();
      drag = { k: 'lasso', pts: [pt], el };
      return;
    }
    if (tl === 'paint') {
      const id = target?.getAttribute('data-id');
      if (!id) return;
      if (!ui.fmt) { ui.fmt = formatOf(p, id); toast(ui.fmt ? t('Format picked up. Click items to paint it on; Esc stops.') : t('That item has no format to copy.')); return; }
      const f = ui.fmt;
      let ok = false;
      change(q => { ok = applyFormat(q, id, f); });
      if (!ok) toast(t('That item is locked, so its format was left alone.'));
      return;
    }
    if (tl === 'table') {
      const tb = makeTable([[t('Name'), t('Value'), ''], ['', '', ''], ['', '', '']], pt.x, pt.y);
      tb.cols = [90, 90, 90];
      change(q => q.tables.push(tb));
      setTool('select'); select(tb.id); editCell(tb.id, 0, 0);
      return;
    }
    if (tl === 'box' || tl === 'circle' || tl === 'router') {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      el.setAttribute('class', 'marquee'); svg.append(el);
      drag = { k: 'newbox', shape: tl, start: pt, el };
      return;
    }
    if (tl === 'device') { placeDevice(pt); return; }
    if (tl === 'stamp') {
      const n = p.boxes.filter(b => b.shape === 'stamp').length + 1;
      const id = uid('DB:');
      change(q => q.boxes.push({ id, text: String(n), shape: 'stamp', x: pt.x, y: pt.y, w: 22, h: 22, color: ui.color, fs: 11 }));
      return;
    }
    if (tl === 'text') { const id = uid('DT:'); change(q => q.texts.push({ id, text: '', x: pt.x, y: pt.y, size: 12, color: ui.color === '#1F5FD6' ? '#16181D' : ui.color })); select(id); editText(id, true); return; }
    if (tl === 'note') { const id = uid('DN:'); change(q => q.notes.push({ id, text: '', x: pt.x, y: pt.y })); select(id); editText(id, true); return; }
    if (tl === 'line' || tl === 'wireless') {
      const from = hitBox(p, pt);
      if (!from) { toast(tl === 'wireless' ? t('Start the wireless link on a box (a tower, a phone, a router).') : t('Start the line on a box.')); return; }
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      el.setAttribute('class', 'rubber'); svg.append(el);
      drag = { k: 'link', from, start: pt, el };
      return;
    }
    if (tl === 'erase') { drag = { k: 'erase' }; eraseAt(pt); return; }
    // pens
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    el.setAttribute('class', 'live'); el.setAttribute('fill', 'none'); el.setAttribute('stroke', ui.color);
    el.points.appendItem(point(+pt.x.toFixed(1), +pt.y.toFixed(1)));
    el.setAttribute('stroke-width', String(tl === 'hl' ? 12 : ui.width));
    if (tl === 'hl') el.setAttribute('stroke-opacity', '0.35');
    svg.append(el);
    drag = { k: 'ink', pts: [[+pt.x.toFixed(1), +pt.y.toFixed(1), widthFor(e)]], el, timer: 0, snapped: false };
  });

  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const pt = toPage(e);
    if (drag.k === 'laser') { laser(pt, false); return; }
    if (drag.k === 'lend') { drag.el.setAttribute('x2', String(pt.x)); drag.el.setAttribute('y2', String(pt.y)); return; }
    if (drag.k === 'mark') { const r = norm(drag.start, pt); for (const [k, v] of Object.entries({ x: r.x, y: r.y, width: r.w, height: r.h })) drag.el.setAttribute(k, String(v)); return; }
    if (drag.k === 'move') {
      const dx = pt.x - drag.start.x, dy = pt.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      drag.moved = true;
      movePreview(drag.orig, dx, dy);
    } else if (drag.k === 'resize') {
      const rz = drag, bb = rz.bb;
      let left = drag.corner % 2 === 0 ? Math.min(pt.x, bb.right - 12) : bb.left, right = drag.corner % 2 === 1 ? Math.max(pt.x, bb.left + 12) : bb.right;
      let top = drag.corner < 2 ? Math.min(pt.y, bb.bottom - 10) : bb.top, bottom = drag.corner >= 2 ? Math.max(pt.y, bb.top + 10) : bb.bottom;
      // only the box or picture being resized is copied; everything else is shared with the page as it is
      const base = page(), prev: DPage = { ...base, boxes: base.boxes.map(x => (x.id === rz.id ? { ...x } : x)), pics: base.pics.map(x => (x.id === rz.id ? { ...x } : x)) };
      if (rz.pic) {
        // pictures keep their shape unless Shift is held
        const pic = prev.pics.find(x => x.id === rz.id)!;
        if (!e.shiftKey) {
          const ratio = (bb.bottom - bb.top) / (bb.right - bb.left), w = right - left, h = w * ratio;
          if (rz.corner < 2) top = bottom - h; else bottom = top + h;
        }
        Object.assign(pic, { x: left, y: top, w: right - left, h: bottom - top });
      } else {
        const b = prev.boxes.find(x => x.id === rz.id)!;
        Object.assign(b, { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top });
      }
      livePreview(prev);
    } else if (drag.k === 'lasso') {
      drag.pts.push(pt);
      drag.el.points.appendItem(point(pt.x, pt.y));
    } else if (drag.k === 'marquee' || drag.k === 'newbox') {
      const x = Math.min(pt.x, drag.start.x), y = Math.min(pt.y, drag.start.y);
      const m = drag;
      Object.entries({ x, y, width: Math.abs(pt.x - m.start.x), height: Math.abs(pt.y - m.start.y) }).forEach(([k, v]) => m.el.setAttribute(k, String(v)));
    } else if (drag.k === 'link') {
      const a = drag.start;
      Object.entries({ x1: a.x, y1: a.y, x2: pt.x, y2: pt.y }).forEach(([k, v]) => (drag as { el: SVGLineElement }).el.setAttribute(k, String(v)));
    } else if (drag.k === 'erase') eraseAt(pt);
    else if (drag.k === 'ink') {
      const last = drag.pts[drag.pts.length - 1];
      if (Math.hypot(pt.x - last[0], pt.y - last[1]) < 0.8) return;
      drag.pts.push([+pt.x.toFixed(1), +pt.y.toFixed(1), widthFor(e)]);
      // the line grows by one point; it is not rebuilt from the whole stroke each time
      const q = drag.pts[drag.pts.length - 1];
      drag.el.points.appendItem(point(q[0], q[1]));
      // Hold still for half a second at the end: a rough box, circle or line becomes a real one.
      clearTimeout(drag.timer);
      if (ui.tool === 'pen') drag.timer = window.setTimeout(() => { if (drag?.k === 'ink') drag.snapped = trySnap(drag.pts); }, 500);
    }
  });

  const end = async (e: PointerEvent) => {
    if (!drag) return;
    const d = drag; drag = null;
    const pt = toPage(e);
    if (d.k === 'laser') return;
    if (d.k === 'lend') {
      /* the end dropped on another box joins that box (not the box at its other end) */
      d.el.remove();
      const p = page(), l = p.links.find(x => x.id === d.id), to = hitBox(p, pt);
      if (l && to && to.id !== (d.end === 'a' ? l.b : l.a) && to.id !== (d.end === 'a' ? l.a : l.b)) change(q => { const x = q.links.find(y => y.id === d.id); if (!x) return; if (d.end === 'a') { x.a = to.id; delete x.ja; } else { x.b = to.id; delete x.jb; } });
      paint(); panel(); return;
    }
    if (d.k === 'mark') { d.el.remove(); const m = ui.mark; ui.mark = null; markBox = null; if (m) await markPicture(m, norm(d.start, pt)); paint(); panel(); return; }
    /* pressed and dragged: as large as drawn; a click: the usual size */
    if (d.k === 'newbox') { d.el.remove(); const r = norm(d.start, pt); placeBox(d.shape, d.start, r.w >= 12 && r.h >= 12 ? r : undefined); return; }
    if (d.k === 'move') { endMovePreview(); if (d.moved) { const dx = pt.x - d.start.x, dy = pt.y - d.start.y; change(q => Object.assign(q, movedCopy(q, dx, dy))); } else paint(); }
    else if (d.k === 'resize') {
      const live = livePage; livePage = null;
      if (live) change(q => {
        const b = q.boxes.find(x => x.id === d.id) ?? q.pics.find(x => x.id === d.id);
        const n = live.boxes.find(x => x.id === d.id) ?? live.pics.find(x => x.id === d.id);
        if (b && n) Object.assign(b, { x: n.x, y: n.y, w: n.w, h: n.h });
      });
    }
    else if (d.k === 'lasso') {
      d.el.remove();
      if (d.pts.length > 4) ui.sel = lassoPick(page(), d.pts);
      setTool('select'); paint(); panel();
    }
    else if (d.k === 'marquee') {
      const x1 = Math.min(pt.x, d.start.x), x2 = Math.max(pt.x, d.start.x), y1 = Math.min(pt.y, d.start.y), y2 = Math.max(pt.y, d.start.y);
      const p = page(), inside = (x: number, y: number) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
      p.boxes.forEach(b => inside(b.x, b.y) && ui.sel.add(b.id));
      p.texts.forEach(t => inside(t.x, t.y) && ui.sel.add(t.id));
      p.notes.forEach(n => inside(n.x, n.y) && ui.sel.add(n.id));
      p.ink.forEach(k => k.pts.every(q => inside(q[0], q[1])) && ui.sel.add(k.id));
      [...p.tables, ...p.pics, ...(p.frames ?? [])].forEach(x => { const a = anchorOf(p, x.id); if (a && inside(a.x, a.y)) ui.sel.add(x.id); });
      // links between boxes that are in the frame come with them
      p.links.forEach(l => ui.sel.has(l.a) && ui.sel.has(l.b) && ui.sel.add(l.id));
      d.el.remove(); paint(); panel();
    } else if (d.k === 'link') {
      d.el.remove();
      const to = hitBox(page(), pt);
      if (!to || to.id === d.from.id) { paint(); return; }
      const near = (b: DBox, q: Pt) => { const bb = bbOf(b); return Math.min(Math.abs(q.x - bb.left), Math.abs(q.x - bb.right), Math.abs(q.y - bb.top), Math.abs(q.y - bb.bottom)) < 6; };
      const id = uid('DL:');
      const link: DLink = ui.tool === 'wireless' ? { id, a: d.from.id, b: to.id, radio: true, color: ui.color }
        : ui.lt ? { id, a: d.from.id, b: to.id, curve: ui.elbow && !linkType(ui.lt)?.curved ? 'elbow' : '', lt: ui.lt }
        : { id, a: d.from.id, b: to.id, curve: ui.elbow ? 'elbow' : '', color: ui.color === '#1F5FD6' ? '#16181D' : ui.color, width: 1.5 };
      if (near(d.from, d.start)) link.ja = portAt(d.from, d.start);
      if (near(to, pt)) link.jb = portAt(to, pt);
      change(q => q.links.push(link));
      select(id);
    } else if (d.k === 'ink') {
      clearTimeout(d.timer);
      d.el.remove();
      if (d.snapped || d.pts.length < 2) { paint(); return; }
      const id = uid('K:'), kind = ui.tool === 'hl' ? 'hl' : ui.tool === 'arrow' ? 'arrow' : 'pen';
      const pts = smooth(d.pts, 'low');
      change(q => q.ink.push({ id, col: ui.color, kind, pts }));
    }
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('dblclick', e => {
    /* (the press is captured by the canvas, so the event names the canvas: what is under the pointer is looked up) */
    const id = [e.target as Element, ...document.elementsFromPoint?.(e.clientX, e.clientY) ?? []].map(x => (svg.contains(x) ? x.closest('[data-id]')?.getAttribute('data-id') : null)).find(Boolean);
    if (!id) return;
    const tb = page().tables.find(t => t.id === id);
    if (tb) { const pt = toPage(e), c = cellAt(tb, pt); if (c) editCell(id, c.r, c.c); return; }
    editText(id);
  });
}

let livePage: DPage | null = null;
// While dragging, the page is drawn at most once a frame (pointer events can come 120+ times a second).
let previewFrame = 0;
function livePreview(p: DPage) {
  livePage = p;
  if (previewFrame) return;
  previewFrame = requestAnimationFrame(previewTick);
}
function previewTick() {
  previewFrame = 0;
  if (liveMove) { moveTick(liveMove); return; }
  if (livePage) { shown = ''; svg.innerHTML = toSvg(toPrims(livePage, { notes: ui.showNotes, drawing: ui.showDrawing }), ui.sel); }
}

/* Moving the selection: the page is drawn once, when the move starts, with the items being moved in groups of their
   own; each frame after that only shifts those groups. Rebuilding a page of a few thousand pen strokes every frame
   dropped frames. The groups follow the page's own drawing order, so nothing jumps above or below anything else while
   it moves. Lines between boxes are worked out again each frame when something they go to or round moves (boxes,
   tables, pictures, text frames), as before; only they are redrawn. The page is drawn in full again on letting go. */
let liveMove: { orig: DPage; dx: number; dy: number } | null = null;
let moveLayer: { orig: DPage; groups: SVGGElement[]; links: SVGGElement | null; linkIds: Set<string>; lastDx: number; lastDy: number } | null = null;
function movePreview(orig: DPage, dx: number, dy: number) {
  liveMove = { orig, dx, dy };
  if (previewFrame) return;
  previewFrame = requestAnimationFrame(previewTick);
}
/** The move is over (let go, or cancelled): no frame still to come may draw over the page drawn for its end. */
function endMovePreview() {
  liveMove = null; moveLayer = null; livePage = null;
  if (previewFrame) { cancelAnimationFrame(previewFrame); previewFrame = 0; }
}
/** What a move takes along: the same items movedView moves (selected and not locked; covers by selection alone). */
function movingIds(p: DPage): Set<string> {
  const ids = new Set<string>();
  for (const x of [...p.boxes, ...p.texts, ...p.notes, ...p.ink, ...p.tables, ...p.pics, ...p.frames]) if (ui.sel.has(x.id) && !x.lock) ids.add(x.id);
  for (const v of p.covers ?? []) if (ui.sel.has(v.id)) ids.add(v.id);
  return ids;
}
/** The lines of a page with the selection moved, as drawn: the page without what lines never depend on (pen strokes,
 *  free text, notes, the legend), so working them out costs no more than it must. */
function linkPrims(p: DPage, linkIds: Set<string>): Prim[] {
  const lite: DPage = { ...p, ink: [], texts: [], notes: [], legend: undefined };
  return toPrims(lite, { notes: ui.showNotes, drawing: ui.showDrawing }).filter(q => linkIds.has(q.id));
}
function buildMoveLayer(orig: DPage): NonNullable<typeof moveLayer> {
  const prims = toPrims(orig, { notes: ui.showNotes, drawing: ui.showDrawing });
  const moving = movingIds(orig), linkIds = new Set(orig.links.map(l => l.id));
  /* lines are routed by the boxes at their ends and round boxes, tables, pictures and text frames on the way; a
     wireless line's words also go by where the boxes are */
  const follow = linkIds.size > 0 && [...orig.boxes, ...orig.tables, ...orig.pics, ...orig.frames].some(x => moving.has(x.id));
  /* toPrims draws covers, pictures and highlighter strokes, then the lines, then everything else: the lines' place is
     after the first of the rest */
  const under = new Set<string>([...(orig.covers ?? []).map(c => c.id), ...orig.pics.map(i => i.id), ...orig.ink.filter(k => k.kind === 'hl').map(k => k.id)]);
  let at = prims.findIndex(q => !under.has(q.id));
  if (at < 0) at = prims.length;
  let html = '', run: Prim[] = [], runMoves = false;
  const flush = () => { if (run.length) html += runMoves ? `<g data-moving="">${toSvg(run, ui.sel)}</g>` : toSvg(run, ui.sel); run = []; };
  prims.forEach((q, i) => {
    if (follow && i === at) { flush(); html += `<g data-links=""></g>`; }
    if (follow && linkIds.has(q.id)) return;
    const m = moving.has(q.id);
    if (m !== runMoves) { flush(); runMoves = m; }
    run.push(q);
  });
  flush();
  if (follow && at >= prims.length) html += `<g data-links=""></g>`;
  shown = ''; svg.innerHTML = html;
  return {
    orig, groups: [...svg.querySelectorAll<SVGGElement>(':scope > g[data-moving]')],
    links: follow ? svg.querySelector<SVGGElement>(':scope > g[data-links]') : null, linkIds, lastDx: NaN, lastDy: NaN,
  };
}
function moveTick(m: { orig: DPage; dx: number; dy: number }) {
  let L = moveLayer;
  /* drawn again when the page was redrawn under the move (a paint() from elsewhere replaces the groups) */
  if (!L || L.orig !== m.orig || !L.groups.every(g => g.isConnected) || (L.links && !L.links.isConnected)) L = moveLayer = buildMoveLayer(m.orig);
  /* the pointer moved less than reaches the screen since the last frame: nothing to redo */
  if (m.dx === L.lastDx && m.dy === L.lastDy) return;
  L.lastDx = m.dx; L.lastDy = m.dy;
  const tr = `translate(${m.dx} ${m.dy})`;
  for (const g of L.groups) g.setAttribute('transform', tr);
  if (L.links) L.links.innerHTML = toSvg(linkPrims(movedView(m.orig, m.dx, m.dy), L.linkIds), ui.sel);
}

/** The page with the selection moved, for drawing during a drag: only the moved items are copied. */
function movedView(src: DPage, dx: number, dy: number): DPage {
  const on = (x: { id: string; lock?: boolean }) => ui.sel.has(x.id) && !x.lock;
  return {
    ...src,
    boxes: src.boxes.map(b => (on(b) ? { ...b, x: b.x + dx, y: b.y + dy } : b)),
    texts: src.texts.map(t => (on(t) ? { ...t, x: t.x + dx, y: t.y + dy } : t)),
    notes: src.notes.map(n => (on(n) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
    ink: src.ink.map(k => { if (!on(k)) return k; const c = { ...k }; mapInk(c, q => [q[0] + dx, q[1] + dy, q[2]]); return c; }),
    tables: src.tables.map(t => (on(t) ? { ...t, x: t.x + dx, y: t.y + dy } : t)),
    pics: src.pics.map(i => (on(i) ? { ...i, x: i.x + dx, y: i.y + dy } : i)),
    frames: src.frames.map(f => (on(f) ? { ...f, x: f.x + dx, y: f.y + dy } : f)),
    covers: (src.covers ?? []).map(v => (ui.sel.has(v.id) ? { ...v, x: v.x + dx, y: v.y + dy } : v)),
  };
}

const widthFor = (e: PointerEvent) => {
  const base = ui.tool === 'hl' ? 12 : ui.width;
  // Pen pressure changes the width; a mouse reports 0.5.
  return +(base * (e.pointerType === 'pen' && e.pressure ? 0.5 + e.pressure : 1)).toFixed(2);
};

function movedCopy(src: DPage, dx: number, dy: number): DPage {
  const p = structuredClone(src);
  for (const b of p.boxes) if (ui.sel.has(b.id) && !b.lock) { b.x += dx; b.y += dy; }
  for (const t of p.texts) if (ui.sel.has(t.id) && !t.lock) { t.x += dx; t.y += dy; }
  for (const n of p.notes) if (ui.sel.has(n.id) && !n.lock) { n.x += dx; n.y += dy; }
  for (const k of p.ink) if (ui.sel.has(k.id) && !k.lock) mapInk(k, q => [q[0] + dx, q[1] + dy, q[2]]);
  for (const t of p.tables) if (ui.sel.has(t.id) && !t.lock) { t.x += dx; t.y += dy; }
  for (const i of p.pics) if (ui.sel.has(i.id) && !i.lock) { i.x += dx; i.y += dy; }
  for (const f of p.frames) if (ui.sel.has(f.id) && !f.lock) { f.x += dx; f.y += dy; }
  // covers (made by Edit PDF text) move like anything else
  for (const v of p.covers ?? []) if (ui.sel.has(v.id)) { v.x += dx; v.y += dy; }
  return p;
}

/** One SVG point, for a live line's point list. */
let pointer: SVGSVGElement | null = null;
function point(x: number, y: number) { pointer ??= document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const p = pointer.createSVGPoint(); p.x = x; p.y = y; return p; }

function trySnap(pts: [number, number, number][]): boolean {
  const s = snapShape(pts, 18);
  if (!s) return false;
  if (s.k === 'line') { const id = uid('K:'); change(q => q.ink.push({ id, col: ui.color, kind: 'pen', pts: [[s.a.x, s.a.y, ui.width], [s.z.x, s.z.y, ui.width]] })); }
  else { const id = uid('DB:'); change(q => q.boxes.push({ id, text: '', shape: s.k, x: s.x, y: s.y, w: s.w, h: s.h, color: ui.color })); }
  if (drag?.k === 'ink') { drag.el.remove(); }
  toast(s.k === 'line' ? t('Made a clean line from your sketch. Ctrl+Z takes it away.') : s.k === 'circle' ? t('Made a clean circle from your sketch. Ctrl+Z takes it away.') : t('Made a clean box from your sketch. Ctrl+Z takes it away.'));
  return true;
}

function eraseAt(pt: Pt) {
  const p = page(), r = 6;
  const hit = p.ink.find(k => !k.lock && distToPolyline(pt, k.pts) < r + 4);
  if (!hit) return;
  const parts = eraseStroke(hit, pt, r);
  if (parts) change(q => { const i = q.ink.findIndex(k => k.id === hit.id); if (i >= 0) q.ink.splice(i, 1, ...parts); });
}

// ---------------------------------------------------------------- devices (TopoDraw's icons)
const glyph = (g: string, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[g]}"/></svg>`;
/** The Device list for this view's packs (device-sets.ts), or every icon. */
function deviceList(all: boolean) {
  const v = viewOf(state.prefs.view).name;
  // the switch only when the two lists differ (in the Everything view, or with every pack on, they are the same)
  return (viewHasFewer(state.prefs) ? `<div class="devscope" role="radiogroup" aria-label="${esc(t('Which icons'))}"><button role="radio" aria-checked="${!all}" tabindex="${all ? -1 : 0}" data-devall="">${esc(v)}</button><button role="radio" aria-checked="${all}" tabindex="${all ? 0 : -1}" data-devall="1">${esc(t('Everything'))}</button></div>` : '')
    + `<p class="devgrp">${esc(t('Your icons'))}</p><div class="devgrid myicons">${myIcons().map(x => `<span class="myicon"><button role="menuitem" data-device="my:${esc(x.id)}" title="${esc(x.name)}"><img src="${x.src}" alt="" class="ico devico"><span>${esc(x.name)}</span></button><button class="myx" data-myicon-del="${esc(x.id)}" aria-label="${esc(t('Remove {name}', { name: x.name }))}" title="${esc(t('Remove {name}', { name: x.name }))}">×</button></span>`).join('')}<button role="menuitem" data-myicon-add title="${esc(t('SVG, PNG or JPG from this PC'))}"><svg class="ico devico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>${esc(t('Import…'))}</span></button></div>`
    + deviceGroups(state.prefs, all).map(([g, list]) => `<p class="devgrp">${g}</p><div class="devgrid">${list.map(([id, nm]) => `<button role="menuitem" data-device="${id}" title="${nm}">${glyph(id, 'ico devico')}<span>${nm}</span></button>`).join('')}</div>`).join('');
}
/* The toolbar shows the everyday tools; More shows the rest in the same row (UI redesign 1.1). Their keys work either
   way, and a tool in use always shows. */
const MORE_KEY = 'pdfbrick.draw.more';
function moreTools() { try { return localStorage.getItem(MORE_KEY) === '1'; } catch { return false; } }

function deviceButton() {
  return `<div class="menuwrap"><button class="tool press" data-act="menu-devices" data-tool-like="device" aria-haspopup="menu" aria-expanded="false" title="${esc((state.prefs.packNetwork === 'on' ? t('Add a router, switch or any other device, place, vehicle, marker or flow icon (P; R draws a router)') : t('Add a device, place, vehicle, marker or icon (P)')))}">${glyph(ui.device)}<span data-devname>${esc(t('Devices'))}</span></button>
    <div class="menu devmenu" role="menu" data-menu="devices" hidden>${deviceList(false)}</div></div>`;
}
function refreshDeviceButton() {
  const b = root.querySelector<HTMLElement>('[data-act="menu-devices"]');
  if (!b) return;
  const mine = ui.device.startsWith('my:') ? myIcons().find(x => `my:${x.id}` === ui.device) : undefined;
  const now = b.querySelector('svg, img.myic');
  if (mine) { if (now) now.outerHTML = `<img class="ico myic" src="${mine.src}" alt="">`; }
  else if (now) now.outerHTML = glyph(ui.device);
  b.title = t('{device}: click the page to add one (P). Open the list for others.', { device: mine ? mine.name : deviceName(ui.device) });
}
function placeDevice(pt: Pt) {
  /* one of your own icons: a picture in the drawing (so it shows anywhere the drawing goes) */
  if (ui.device.startsWith('my:')) {
    const ic = myIcons().find(x => `my:${x.id}` === ui.device); if (!ic) { toast(t('That icon is no longer in your icons.'), 'bad'); return; }
    const pid = uid('DP:'); change(q => q.pics.push({ id: pid, x: pt.x - 20, y: pt.y - 20, w: 40, h: 40, src: ic.src })); select(pid); return;
  }
  const id = uid('DB:'), name = deviceName(ui.device).split(' /')[0];
  change(q => q.boxes.push({ id, text: /^(Arrow|Two-way|Loop|Split|Merge|Packet|Dropped|Opposite)/.test(name) ? '' : name, shape: 'box', icon: ui.device, x: pt.x, y: pt.y, w: 40, h: 40, color: ui.color }));
  select(id);
}

async function buildFromPicture(id: string, btn: HTMLButtonElement) {
  const pic = page().pics.find(x => x.id === id);
  if (!pic) return;
  btn.disabled = true; btn.textContent = t('Reading the picture…');
  const { computePicture } = await import('../draw/compute');
  const q = page(), pageText = [...q.boxes.map(x => x.text), ...q.texts.map(x => x.text), ...q.notes.map(x => x.text)].filter(Boolean).join('\n');
  const r = await computePicture(pic, pageText);
  if ('error' in r) { toast(r.error, 'bad'); panel(); return; }
  let ids: string[] = [];
  change(q => { ids = pasteClip(q, r.clip, 0, 0); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
  toast(r.note);
}

function placeBox(shape: Shape, pt: Pt, drawn?: { x: number; y: number; w: number; h: number }) {
  const id = uid('DB:');
  const size = drawn ? { x: drawn.x + drawn.w / 2, y: drawn.y + drawn.h / 2, w: drawn.w, h: drawn.h } : shape === 'circle' ? { w: 70, h: 70 } : shape === 'router' ? { w: 120, h: 44 } : { w: 120, h: 50 };
  change(q => q.boxes.push({ id, text: shape === 'router' ? t('Router') : '', shape, x: pt.x, y: pt.y, ...size, color: ui.color }));
  select(id); editText(id);
}

function select(id: string) { ui.sel.clear(); ui.sel.add(id); paint(); panel(); }

// ---------------------------------------------------------------- inline text editing
/** fresh: the text or note was just made for this edit; left empty, it goes again with no undo step. */
function editText(id: string, fresh = false) {
  const p = page();
  /* (the words belong to the drawing they were typed in, also when another file has come to the front meanwhile) */
  const doc = docId(), at = pageIndex(), changeHere = (fn: (q: DPage) => void) => drawings.change(doc, at, fn);
  const bx = p.boxes.find(b => b.id === id), lk = p.links.find(l => l.id === id);
  const item = bx ?? p.texts.find(t => t.id === id) ?? p.notes.find(n => n.id === id) ?? lk;
  if (!item) return;
  const ta = $<HTMLTextAreaElement>('.inplace', root)!;
  const f = PT * state.zoom;
  let x = 0, y = 0, w = 160;
  if (bx) { x = bx.x - bx.w / 2; y = bx.y - 10; w = Math.max(bx.w, 100); }
  else if (lk) { const r = linkRoute(p, lk); x = (r?.mid.x ?? 0) - 60; y = (r?.mid.y ?? 0) - 10; w = 120; }
  else { x = (item as { x: number }).x; y = (item as { y: number }).y - 12; w = 180; }
  Object.assign(ta.style, { left: `${x * f}px`, top: `${y * f}px`, width: `${w * f}px` });
  let before = lk ? lk.label ?? '' : (item as { text: string }).text;
  ta.value = before;
  ta.hidden = false; ta.focus({ preventScroll: true }); ta.select();
  const done = (save: boolean) => {
    /* (hiding the field takes the focus from it, which would end it a second time: Escape kept the words it lets go) */
    ta.onblur = null; ta.onkeydown = null; keepField = null;
    ta.hidden = true;
    const v = ta.value;
    if (fresh && (!save || !v.trim())) { drawings.discard(doc); ui.sel.delete(id); return; }
    if (!save) return;
    // nothing changed: no undo step, and the drawing is not marked as changed
    if ((lk ? v.trim() : v) === before) return;
    changeHere(q => {
      const it = q.boxes.find(b => b.id === id) ?? q.texts.find(t => t.id === id) ?? q.notes.find(n => n.id === id) ?? q.links.find(l => l.id === id);
      if (!it) return;
      if ('a' in it) it.label = v.trim(); else it.text = v;
      // an empty text or note is removed rather than left invisible
      if (!v.trim()) { q.texts = q.texts.filter(t => t.id !== id); q.notes = q.notes.filter(n => n.id !== id); }
    });
  };
  /* (empty for now is not kept: leaving the field is what takes an empty text away) */
  keepField = () => {
    const v = ta.value;
    if (!v.trim() || (lk ? v.trim() : v) === before) return;
    before = lk ? v.trim() : v; fresh = false;
    changeHere(q => { const it = q.boxes.find(b => b.id === id) ?? q.texts.find(t => t.id === id) ?? q.notes.find(n => n.id === id) ?? q.links.find(l => l.id === id); if (it) { if ('a' in it) it.label = v.trim(); else it.text = v; } });
  };
  ta.onblur = () => done(true);
  ta.onkeydown = e => {
    if (appKey(e)) return;
    e.stopPropagation();
    if (e.key === 'Escape') done(false);
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.blur(); }
  };
}

function cellAt(t: DTable, pt: Pt) {
  const r = Math.floor((pt.y - t.y) / ROW_H(t));
  let x = t.x, c = -1;
  for (let i = 0; i < t.cols.length; i++) { if (pt.x >= x && pt.x < x + t.cols[i]) { c = i; break; } x += t.cols[i]; }
  return r >= 0 && r < t.rows.length && c >= 0 ? { r, c } : null;
}

/** Edits one table cell in place. Tab moves to the next cell, Enter to the cell below. */
function editCell(id: string, r: number, c: number) {
  const t = page().tables.find(x => x.id === id);
  if (!t || t.lock) return;
  const ta = $<HTMLTextAreaElement>('.inplace', root)!, f = PT * state.zoom, box = cellRect(t, r, c);
  Object.assign(ta.style, { left: `${box.x * f}px`, top: `${box.y * f}px`, width: `${Math.max(box.w, 60) * f}px` });
  ta.value = t.rows[r][c]; ta.hidden = false; ta.focus({ preventScroll: true }); ta.select();
  let was = t.rows[r][c];
  const keep = () => { const v = ta.value.replace(/\n/g, ' '); if (v === was) return; was = v; change(q => { const x = q.tables.find(y => y.id === id); if (x) x.rows[r][c] = v; }); };
  const done = (save: boolean, next?: { r: number; c: number }) => {
    ta.onblur = null; ta.onkeydown = null; keepField = null; ta.hidden = true;
    if (save) keep();
    if (next) editCell(id, next.r, next.c);
  };
  keepField = keep;
  ta.onblur = () => done(true);
  ta.onkeydown = e => {
    if (appKey(e)) return;
    e.stopPropagation();
    if (e.key === 'Escape') done(false);
    else if (e.key === 'Tab') { e.preventDefault(); const n = c + (e.shiftKey ? -1 : 1); const nr = n >= t.cols.length ? r + 1 : n < 0 ? r - 1 : r, nc = (n + t.cols.length) % t.cols.length; done(true, nr >= 0 && nr < t.rows.length ? { r: nr, c: nc } : undefined); }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true, r + 1 < t.rows.length ? { r: r + 1, c } : undefined); }
  };
}

// ---------------------------------------------------------------- clipboard: drawn items, Excel tables, CLI text, pictures
const typingIn = (t: EventTarget | null) => !!(t as HTMLElement | null)?.matches?.('input, textarea, select, [contenteditable]');
const active = () => state.workspace === 'draw' && !!state.activeDoc && root?.isConnected;

function onCopy(e: ClipboardEvent) {
  if (!active() || typingIn(e.target) || !ui.sel.size) return;
  e.preventDefault();
  ui.clip = { ...copyItems(page(), ui.sel), from: `${state.activeDoc}#${pageIndex()}` }; ui.pasteN = 0;
  // other apps get the words; PDFBrick keeps the items themselves
  ui.clipText = clipWords(ui.clip);
  e.clipboardData?.setData('text/plain', ui.clipText);
}
function onCut(e: ClipboardEvent) {
  if (!active() || typingIn(e.target) || !ui.sel.size) return;
  onCopy(e); deleteSelected();
}
const clipWords = (c: Clip) => [...c.page.boxes.map(b => b.text), ...c.page.texts.map(t => t.text), ...c.page.tables.map(t => t.rows.map(r => r.join('\t')).join('\n'))].filter(Boolean).join('\n') || ' ';

async function onPaste(e: ClipboardEvent) {
  if (!active() || typingIn(e.target)) return;
  const dt = e.clipboardData;
  if (!dt) return;
  e.preventDefault();
  const at = pasteSpot();
  const img = [...dt.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
  if (img) { await addPicture(img, at); return; }
  const text = dt.getData('text/plain');
  if (ui.clip && text === ui.clipText) {
    const n = ++ui.pasteN, clip = ui.clip;
    let ids: string[] = [];
    change(q => { ids = pasteClip(q, clip, 16 * n, 16 * n, `${state.activeDoc}#${pageIndex()}`); });
    ui.sel = new Set(ids); paint(); panel();
    return;
  }
  if (!text.trim()) return;
  const { looksLikeMermaid } = await import('../draw/mermaid');
  if (state.prefs.packDev === 'on' && looksLikeMermaid(text)) { await insertMermaid(text); return; }
  pasteText(text, at);
}

function pasteText(text: string, at: Pt) {
  const kind = classifyText(text);
  const selBox = ui.sel.size === 1 ? page().boxes.find(b => ui.sel.has(b.id) && !b.lock) : undefined;
  if (kind.k === 'table') {
    const t = makeTable(kind.rows, at.x, at.y, 10, pageW - 40);
    if (kind.cut) toast(kind.cut);
    change(q => { const b = selBox && q.boxes.find(x => x.id === selBox.id); if (b) tableIntoBox(t, b); q.tables.push(t); });
    select(t.id);
  } else {
    const id = uid('DT:'), mono = kind.k === 'cli';
    change(q => q.texts.push({ id, text: kind.text, x: at.x, y: at.y, size: mono ? 8 : 12, mono, color: '#16181D' }));
    select(id);
    if (mono) toast(t('Pasted as command output in a fixed-width font, so the columns stay lined up.'));
  }
}

/** Pastes land near the middle of the visible part of the page. */
function pasteSpot(): Pt {
  const v = $('.drawstage', root)!.getBoundingClientRect(), r = svg.getBoundingClientRect();
  const cx = Math.max(r.left, Math.min(r.right, v.left + v.width / 3)), cy = Math.max(r.top, Math.min(r.bottom, v.top + v.height / 3));
  const at = { x: ((cx - r.left) / r.width) * pageW, y: ((cy - r.top) / r.height) * pageH };
  // step below anything already sitting there, so two pastes never land on top of each other
  const p = page(), one = (id: string): DPage => ({ ...p, boxes: p.boxes.filter(x => x.id === id), texts: p.texts.filter(x => x.id === id), notes: [], links: [], ink: [], tables: p.tables.filter(x => x.id === id), pics: p.pics.filter(x => x.id === id) });
  const ids = [...p.boxes, ...p.texts, ...p.tables, ...p.pics].map(x => x.id);
  for (let guard = 0; guard < 30; guard++) {
    const hit = ids.map(id => drawnBounds(one(id), { notes: true, drawing: true })).find(g => g && at.x >= g.x - 4 && at.x <= g.x + g.w && at.y >= g.y - 4 && at.y <= g.y + g.h + 4);
    if (!hit) break;
    at.y = hit.y + hit.h + 14;
  }
  return at;
}

// ---------------------------------------------------------------- pictures and icons
const MAX_PIC_BYTES = 8 * 1024 * 1024;
function pickPicture() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = `${PHOTO_ACCEPT},image/svg+xml,.svg`;
  input.onchange = () => { const f = input.files?.[0]; if (f) void addPicture(f, pasteSpot()); };
  openPicker(input);
}

/** A chart from Visualization Studio on the page: live (kept up to date) when its data is in the project. */
async function insertChart() {
  const at = pasteSpot();
  const { openViz } = await import('../viz/studio');
  await openViz({ insert: { label: t('Insert'), run: m => {
    const k = Math.min(0.75, (pageW * 0.7) / m.w), w = m.w * k, h = m.h * k, id = uid('DP:');
    change(q => q.pics.push({ id, x: Math.max(10, Math.min(pageW - w - 10, at.x)), y: Math.max(10, Math.min(pageH - h - 10, at.y)), w, h, src: m.src, ...(m.ref ? { live: m.ref } : {}) }));
    setTool('select'); select(id);
  } } });
}

async function addPicture(file: Blob, at: Pt) {
  let src: string, w: number, h: number, said = '';
  try {
    /* (its size as it goes in: a RAW or TIFF photo becomes a small JPEG) */
    const kept = await (await import('../core/photo')).toKeep(file, 2400, s => { said = s; });
    if (kept.size > MAX_PIC_BYTES) { toast(t('That picture is larger than 8 MB. Make it smaller and try again.'), 'bad'); return; }
    ({ src, w, h } = await toEmbeddable(kept));
  }
  catch { toast(t('That picture could not be read.'), 'bad'); return; }
  // fit within a third of the page, keep its shape
  const max = Math.min(pageW, pageH) / 2.5, k = Math.min(1, max / Math.max(w, h));
  const id = uid('DP:');
  change(q => q.pics.push({ id, x: at.x, y: at.y, w: w * k, h: h * k, src }));
  setTool('select'); select(id); if (said) toast(said, 'bad');
}

/** PDFs take PNG and JPEG directly; other formats (SVG icons, WebP, GIF) are drawn to PNG first. */
async function toEmbeddable(file: Blob): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    let w = img.naturalWidth || 256, h = img.naturalHeight || 256;
    if (file.type === 'image/png' || file.type === 'image/jpeg') {
      const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
      return { src, w: w * 0.75, h: h * 0.75 };
    }
    const scale = Math.min(4, 1024 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { src: c.toDataURL('image/png'), w: w * 0.75, h: h * 0.75 };
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- your drawings (saved to use again)
const saveOwn = () => void saveForReuse(toSave(page(), ui.sel, { notes: ui.showNotes, drawing: ui.showDrawing }));
async function openOwn(b: HTMLElement) {
  const pick = await chooseOwn(b, { save: saveOwn, drag: true });
  if (pick && active()) insertOwn(pick);
}
/** A saved drawing on the page as drawing items, so it can still be changed: in the middle, or where it was let go. */
function insertOwn(b: Brick, at: Pt = { x: pageW / 2, y: pageH / 2 }) {
  const c = croppedSvg(b.clip), bb = brickBounds(b.clip); if (!c) return;
  const k = ownSize(b.kind, c.w, c.h, pageW * 0.9, pageH * 0.9).w / c.w;
  let ids: string[] = [];
  change(q => { ids = pasteClip(q, b.clip, at.x - (bb.x + bb.w / 2), at.y - (bb.y + bb.h / 2)); if (k < 1) scaleItems(q, new Set(ids), at, k); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
}

// ---------------------------------------------------------------- templates, exports, menus
function insertTemplate(id: TemplateId) {
  const clip = template(id, pageW / 2, pageH / 2, ui.color);
  let ids: string[] = [];
  change(q => { ids = pasteClip(q, clip, 0, 0); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
  toast(t('{name} added. Double-click any box to rename it.', { name: TEMPLATES.find(x => x.id === id)?.label ?? '' }));
}

// TopoDraw's network kit (Network pack): whole pieces with their devices, link types and interface names
const kitMenu = () => `<div data-pack="network" class="kitmenu">${LINK_GROUPS.map(g => `<p class="devgrp">${esc(t('Network kit: {group}', { group: g }))}</p>${NET_KIT.filter(k => k.group === g).map(k => `<button role="menuitem" data-kit="${esc(k.id)}"><b>${esc(k.name)}</b><span>${esc(k.hint)}</span></button>`).join('')}`).join('')}</div>`;
function insertKit(id: string) {
  const piece = kitPiece(id);
  if (!piece) return;
  const clip = kitClip(piece, pageW / 2, pageH * 0.42, pageW - 40, pageH * 0.7);
  let ids: string[] = [];
  let legend = false;
  change(q => { ids = pasteClip(q, clip, 0, 0); legend = usedTypes(q).length > 0; if (legend && !q.legend) q.legend = legendSpot(q, 'bl'); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
  toast(legend ? t('{name} added, with a legend of its link types. Double-click a name or a line to change it; one Undo takes it all back.', { name: piece.name }) : t('{name} added. Double-click a name or a line to change it; one Undo takes it all back.', { name: piece.name }));
}

async function askFromText() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Diagram from text'), [{ k: 'area', id: 'src', label: t('Text'), rows: 12, placeholder: '1. Unplug the router\n2. If the light is red, wait\n3. Plug it back in' }], t('Next'),
    t('Paste text with numbered steps, dates, lines like "A sends to B", # headings, or a Mermaid flowchart. Each box holds words from it.'));
  if (v) await (await import('../draw/fromdoc-ui')).openDocDiagram(String(v.src), t('Diagram'));
}
async function askMermaid() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Diagram from Mermaid'), [{ k: 'area', id: 'src', label: t('Mermaid text'), rows: 10, mono: true, value: ui.lastMermaid, placeholder: 'graph TD\n  A[Start] --> B{Check}\n  B -->|yes| C[Done]' }], t('Add to page'),
    t('Paste a Mermaid flowchart or sequence diagram. Each box and link becomes a drawing item you can move and edit. Pasting Mermaid text straight onto the page works too.'),
    { show: async (value, stop) => (await import('../draw/picture-ui')).mermaidPicture(value('src'), stop) });
  if (v) await insertMermaid(String(v.src));
}
async function insertMermaid(text: string) {
  const { mermaidDrawing, looksLikeMermaid, parseMermaid } = await import('../draw/mermaid');
  ui.lastMermaid = text;
  let clip: ReturnType<typeof mermaidDrawing>;
  try { if (!looksLikeMermaid(text)) parseMermaid(text); clip = mermaidDrawing(text, pageW / 2, pageH / 2, ui.color); } catch (e) { toast((e as Error).message, 'bad'); return; }
  let ids: string[] = [];
  change(q => { ids = pasteClip(q, clip, 0, 0); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
  toast(t('Diagram added: {boxes} boxes, {links} links. Everything is selected, so you can move it at once.', { boxes: clip.page.boxes.length, links: clip.page.links.length }) + (clip.told ? ` ${clip.told}` : ''));
}

async function exportAs(kind: 'svg' | 'png' | 'drawio' | 'vsdx') {
  const p = await (await import('../draw/clean-pics')).uprightPage(page()), opts = { notes: ui.showNotes, drawing: ui.showDrawing };
  const base = (controller.list().find(d => d.id === docId())?.name ?? 'drawing').replace(/\.pdf$/i, '') + `-p${pageIndex() + 1}`;
  const enc = (s: string) => new TextEncoder().encode(s);
  /* (said before a Save window opens, whatever the kind) */
  if (!exportSvg(p, opts)) { toast(t('Nothing visible to export on this page.')); return; }
  if (kind === 'drawio') { download(`${base}.drawio`, enc(exportDrawio(p, opts, base)), 'application/xml'); return; }
  if (kind === 'vsdx') {
    try { const left = { pics: 0 }; download(`${base}.vsdx`, await (await import('../draw/visio-out')).writeVsdx(p, opts, { w: pageW, h: pageH }, base, left), 'application/vnd.ms-visio.drawing'); if (left.pics) toast(tn(left.pics, '{n} picture could not be put in the Visio file.', '{n} pictures could not be put in the Visio file.'), 'bad'); } catch (e) { toast(t('That could not be made: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad'); }
    return;
  }
  let s = exportSvg(p, opts)!;
  if (kind === 'svg') { download(`${base}.svg`, enc(s), 'image/svg+xml'); return; }
  // a picture holding HTML (a text box) cannot be turned into a PNG, so text boxes are drawn as words, as in the PDF
  const shown = p.frames.filter(f => (f.layer === 'notes' ? opts.notes : opts.drawing));
  if (shown.length) s = exportSvg(p, opts, await framesAsWords(shown)) ?? s;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
  try {
    await img.decode();
    const k = 3, c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
    if (blob) download(`${base}.png`, new Uint8Array(await blob.arrayBuffer()), 'image/png');
  } catch { toast(t('The PNG could not be made. The SVG export still works.'), 'bad'); }
  finally { URL.revokeObjectURL(img.src); }
}

function toggleMenu(name: string, btn: HTMLElement) {
  const m = root.querySelector<HTMLElement>(`[data-menu="${name}"]`)!, open = m.hidden;
  closeMenus();
  m.hidden = !open; btn.setAttribute('aria-expanded', String(open));
  // the tool row scrolls sideways (overflow), which would cut a menu off under it: menus there sit over the page,
  // placed under their button and kept on screen
  if (open && btn.closest('.toolbar')) {
    const r = btn.getBoundingClientRect();
    m.style.position = 'fixed'; m.style.top = `${Math.round(r.bottom + 4)}px`;
    m.style.left = `${Math.round(Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)))}px`;
  }
  if (open) m.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  // arrow keys, Home and End move through the menu; Esc closes it and goes back to its button
  m.onkeydown = e => {
    const items = [...m.querySelectorAll<HTMLElement>('button:not(:disabled), [role="menuitem"]')].filter(x => x.offsetParent !== null);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); e.stopPropagation(); items[(i + items.length) % items.length]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1); else if (e.key === 'ArrowUp') go(at - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(); btn.focus(); }
  };
}
function closeMenus() {
  root?.querySelectorAll<HTMLElement>('.menu').forEach(m => (m.hidden = true));
  root?.querySelectorAll('[aria-haspopup]').forEach(b => b.setAttribute('aria-expanded', 'false'));
}
const outsideMenu = (e: Event) => { if (!(e.target as Element).closest?.('.menuwrap')) closeMenus(); };

// ---------------------------------------------------------------- handwriting to text (where the system offers it)
type Recognizer = { startDrawing(h?: object): { addStroke(s: unknown): void; getPrediction(): Promise<{ text: string }[]>; clear(): void }; finish(): void };
const hwSupported = () => typeof (navigator as unknown as { createHandwritingRecognizer?: unknown }).createHandwritingRecognizer === 'function';
async function handwritingToText() {
  const p = page(), strokes = p.ink.filter(k => ui.sel.has(k.id) && k.kind === 'pen');
  if (!strokes.length) return;
  try {
    const nav = navigator as unknown as { createHandwritingRecognizer(c: object): Promise<Recognizer> };
    const rec = await nav.createHandwritingRecognizer({ languages: ['en'] });
    const drawing = rec.startDrawing({ recognitionType: 'text' });
    const W = window as unknown as { HandwritingStroke: new () => { addPoint(p: { x: number; y: number; t: number }): void } };
    let tm = 0;
    for (const k of strokes) { const s = new W.HandwritingStroke(); for (const q of k.pts) s.addPoint({ x: q[0], y: q[1], t: (tm += 8) }); drawing.addStroke(s); }
    const text = (await drawing.getPrediction())[0]?.text?.trim();
    rec.finish();
    if (!text) { toast(t('The handwriting could not be read. Try writing a little larger.')); return; }
    const xs = strokes.flatMap(k => k.pts.map(q => q[0])), ys = strokes.flatMap(k => k.pts.map(q => q[1]));
    const id = uid('DT:'), size = Math.max(9, Math.min(28, (Math.max(...ys) - Math.min(...ys)) * 0.7));
    const ids = new Set(strokes.map(k => k.id));
    change(q => { q.ink = q.ink.filter(k => !ids.has(k.id)); q.texts.push({ id, text, x: Math.min(...xs), y: Math.max(...ys), size, color: strokes[0].col }); });
    select(id);
  } catch { toast(t('Handwriting recognition is not available on this computer.'), 'bad'); }
}

// ---------------------------------------------------------------- keyboard (instant, never animated)
function onKey(e: KeyboardEvent) {
  // a dialog or full-window view over Draw (Sheets, Story, Redact, Present...) keeps its keys: Ctrl+Z there once undid
  // the drawing behind it instead, and Delete took away what was selected in the drawing
  if (state.workspace !== 'draw' || !state.activeDoc || topLayer()) return;
  const typing = (e.target as HTMLElement).matches('input, textarea, select');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !typing && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
    e.preventDefault(); e.stopImmediatePropagation();
    step(e.key.toLowerCase() === 'y' || e.shiftKey);
    return;
  }
  /* marking a picture from the keyboard: arrows move the area, Alt+arrows change its size (Shift: further), Enter
     marks it, Esc stops */
  if (ui.mark && !typing && markBox && (e.key.startsWith('Arrow') || e.key === 'Enter')) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Enter') { const m = ui.mark, r = markBox; ui.mark = null; markBox = null; void markPicture(m, r).then(() => { paint(); panel(); }); return; }
    const k = e.shiftKey ? 20 : 4, dx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0, dy = e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0;
    if (e.altKey) { markBox.w = Math.max(8, markBox.w + dx); markBox.h = Math.max(8, markBox.h + dy); } else { markBox.x += dx; markBox.y += dy; }
    paint(); return;
  }
  if (mod && !typing && !e.altKey && e.key.toLowerCase() === 'a') {
    /* everything on the page that is not locked or hidden */
    e.preventDefault(); e.stopImmediatePropagation();
    ui.sel = new Set(arrangeMod.everything(page())); paint(); panel(); return;
  }
  if (mod && !typing && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopImmediatePropagation(); findBar(); return; }
  /* Arrange (TopoDraw's keys): Ctrl+] front, Ctrl+[ back; Ctrl+2 lock, Ctrl+3 hide; Ctrl+Alt+2 unlock all, Ctrl+Alt+3
     show all (by the key's place, so it works on every keyboard layout) */
  if (mod && !typing) {
    const A = arrangeMod;
    const code = e.code;
    if (code === 'BracketRight' || code === 'BracketLeft') { if (!ui.sel.size) return; e.preventDefault(); change(q => A.restack(q, new Set(ui.sel), code === 'BracketRight' ? 'front' : 'back')); return; }
    if (code === 'Digit2' || code === 'Digit3') {
      e.preventDefault();
      const flag = code === 'Digit2' ? 'lock' : 'hide';
      if (e.altKey) { change(q => A.setFlag(q, 'all', flag, false)); toast(flag === 'lock' ? t('Everything on the page is unlocked.') : t('Everything on the page is shown.')); return; }
      if (!ui.sel.size) return;
      change(q => A.setFlag(q, new Set(ui.sel), flag, true));
      if (flag === 'hide') { ui.sel.clear(); toast(t('Hidden. Ctrl+Alt+3 shows everything again.')); }
      return;
    }
  }
  if (typing || mod || e.altKey) return;
  /* a key pressed while a Draw menu is open is for the menu, not the drawing: Delete there once took away what was
     selected behind the menu, and a letter changed the tool (Esc, below, still closes the menu) */
  if (e.key !== 'Escape' && document.querySelector('.drawapp .menu:not([hidden]), .menu.open, [role="menu"]:not([hidden])')) return;
  /* Shift+2 zooms to what is selected, Shift+1 shows the whole page (by the key's place); ? shows the keys */
  if (e.shiftKey && (e.code === 'Digit1' || e.code === 'Digit2')) { e.preventDefault(); zoomTo(e.code === 'Digit2'); return; }
  if (e.key === '?') { e.preventDefault(); keysSheet(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel.size) { e.preventDefault(); deleteSelected(); return; }
  // Keyboard only: Tab picks the next item on the canvas, arrows move it (Shift: 10 at a time).
  const onCanvas = !!$('.drawstage', root)?.contains(document.activeElement);
  if (e.key === 'Tab' && onCanvas) {
    // every kind of item is reached by Tab: links, text frames and covers too
    const p = page(), ids = [...p.boxes, ...p.links, ...p.texts, ...p.notes, ...p.tables, ...p.pics, ...(p.frames ?? []), ...(p.covers ?? []), ...p.ink].map(x => x.id);
    if (!ids.length) return;
    e.preventDefault();
    const at = ids.indexOf([...ui.sel][0] ?? ''), next = ids[(at + (e.shiftKey ? -1 : 1) + ids.length) % ids.length];
    select(next); return;
  }
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[e.key] && ui.sel.size && onCanvas) {
    e.preventDefault();
    const [dx, dy] = arrows[e.key], k = e.shiftKey ? 10 : 1;
    change(q => Object.assign(q, movedCopy(q, dx * k, dy * k)));
    return;
  }
  if (e.key === 'Escape') { closeMenus(); ui.fmt = null; ui.mark = null; markBox = null; ui.sel.clear(); setTool('select'); paint(); panel(); return; }
  if (!mod && !typing && e.key.toLowerCase() === 'p') { e.preventDefault(); setTool('device'); return; }
  if (!mod && !typing && e.key.toLowerCase() === 'o' && state.prefs.packNetwork === 'on') { e.preventDefault(); protocols(); return; }
  const tool = TOOLS.find(x => x.key === e.key.toLowerCase());
  /* the radio link is the Network engineering pack's, like its button */
  /* routers and radio links are the Network pack's: without it their keys do nothing */
  if (tool && !((tool.id === 'wireless' || tool.id === 'router') && state.prefs.packNetwork !== 'on')) { e.preventDefault(); setTool(tool.id); }
  if (e.key === '[') ui.width = Math.max(1, ui.width - 1);
  if (e.key === ']') ui.width = Math.min(12, ui.width + 1);
}

const norm = (a: Pt, b: Pt) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });

/** A part of a picture blacked out, pixelated (coarse blocks: nothing under them can be read back) or cropped to,
 *  changed in the picture itself (Ctrl+Z gives the picture back). */
async function markPicture(m: { k: 'redact' | 'blur' | 'crop'; id: string }, r: { x: number; y: number; w: number; h: number }) {
  const pic = page().pics.find(x => x.id === m.id); if (!pic || pic.lock) return;
  const x0 = Math.max(pic.x, r.x), y0 = Math.max(pic.y, r.y), x1 = Math.min(pic.x + pic.w, r.x + r.w), y1 = Math.min(pic.y + pic.h, r.y + r.h);
  if (x1 - x0 < 2 || y1 - y0 < 2) { toast(t('Drag over the part of the picture.')); return; }
  const img = new Image(); img.src = pic.src; await img.decode();
  const sx = img.naturalWidth / pic.w, sy = img.naturalHeight / pic.h;
  const R = { x: Math.round((x0 - pic.x) * sx), y: Math.round((y0 - pic.y) * sy), w: Math.round((x1 - x0) * sx), h: Math.round((y1 - y0) * sy) };
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  if (m.k === 'crop') { c.width = R.w; c.height = R.h; g.drawImage(img, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h); }
  else {
    c.width = img.naturalWidth; c.height = img.naturalHeight; g.drawImage(img, 0, 0);
    if (m.k === 'redact') { g.fillStyle = '#000'; g.fillRect(R.x, R.y, R.w, R.h); }
    else {
      /* coarse blocks, each one colour: the words or face under them are gone, not hidden */
      const b = Math.max(8, Math.round(Math.min(R.w, R.h) / 6)), d = g.getImageData(R.x, R.y, R.w, R.h);
      for (let y = 0; y < R.h; y += b) for (let x = 0; x < R.w; x += b) {
        let rr = 0, gg = 0, bb = 0, n = 0;
        for (let yy = y; yy < Math.min(y + b, R.h); yy++) for (let xx = x; xx < Math.min(x + b, R.w); xx++) { const i = (yy * R.w + xx) * 4; rr += d.data[i]; gg += d.data[i + 1]; bb += d.data[i + 2]; n++; }
        g.fillStyle = `rgb(${rr / n | 0},${gg / n | 0},${bb / n | 0})`; g.fillRect(R.x + x, R.y + y, Math.min(b, R.w - x), Math.min(b, R.h - y));
      }
    }
  }
  const src = /^data:image\/jpeg/.test(pic.src) ? c.toDataURL('image/jpeg', 0.92) : c.toDataURL('image/png');
  change(q => { const p2 = q.pics.find(x => x.id === m.id); if (!p2) return; p2.src = src; if (m.k === 'crop') Object.assign(p2, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); });
  toast(m.k === 'redact' ? t('Blacked out in the picture itself. Ctrl+Z gives it back.') : m.k === 'blur' ? t('Pixelated in the picture itself. Ctrl+Z gives it back.') : t('Cropped. Ctrl+Z gives the whole picture back.'));
}

/** Protocols between picked devices (TopoDraw's key O): one curved line per protocol, its name on it; dotted when both
 *  ends run it, dashed when only one does, red when down. Picking the same two again shows what they have. */
function protocols() {
  const p = page(), ids = [...ui.sel].filter(id => p.boxes.some(b => b.id === id));
  if (ids.length < 2) { toast(t('Pick the two ends first (click one, Shift-click the other), then O for protocols.')); return; }
  const name = (id: string) => (p.boxes.find(b => b.id === id)?.text || t('Box')).split('\n')[0].slice(0, 30);
  const between = (q: DPage, a: string, b: string) => q.links.filter(l => l.proto && ((l.a === a && l.b === b) || (l.a === b && l.b === a)));
  const two = ids.length === 2, have = two ? between(p, ids[0], ids[1]) : [];
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<form class="dialog protodlg" role="dialog" aria-modal="true" aria-labelledby="proto-h"><h2 id="proto-h">${esc(two ? t('Protocols between {a} and {b}', { a: name(ids[0]), b: name(ids[1]) }) : tn(ids.length, 'Protocols between the {n} picked', 'Protocols between the {n} picked'))}</h2>
    <div class="protogrid">${PROTOCOLS.map(([k, n, c]) => `<label><input type="checkbox" name="p" value="${k}"${have.some(l => l.proto === k) ? ' checked' : ''}><i style="border-bottom:2px dotted ${c}"></i>${esc(n)}</label>`).join('')}</div>
    ${two ? `<label class="frow">${esc(t('Runs on'))} <select name="end"><option value="">${esc(t('Both ends'))}</option><option value="a">${esc(t('Only {name}', { name: name(ids[0]) }))}</option><option value="b">${esc(t('Only {name}', { name: name(ids[1]) }))}</option></select></label>` : `<label class="frow">${esc(t('Between'))} <select name="how"><option value="chain">${esc(t('Each and the next'))}</option><option value="all">${esc(t('Every pair'))}</option></select></label>`}
    <label class="layer"><input type="checkbox" name="down"${have.some(l => l.pdown) ? ' checked' : ''}> ${esc(t('Down'))}</label>
    <div class="row"><span class="grow"></span><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press">${esc(t('Done'))}</button></div></form>`;
  document.body.append(wrap);
  const form = wrap.querySelector('form')!;
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', key, true);
  form.querySelector('[data-x]')!.addEventListener('click', close);
  form.onsubmit = e => {
    e.preventDefault();
    const on = new Set([...form.querySelectorAll<HTMLInputElement>('[name="p"]:checked')].map(x => x.value));
    const end = (form.elements.namedItem('end') as HTMLSelectElement | null)?.value ?? '', how = (form.elements.namedItem('how') as HTMLSelectElement | null)?.value ?? 'chain';
    const down = (form.elements.namedItem('down') as HTMLInputElement).checked;
    const pairs: [string, string][] = [];
    if (two || how === 'chain') for (let i = 0; i + 1 < ids.length; i++) pairs.push([ids[i], ids[i + 1]]);
    else for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
    change(q => {
      for (const [a, b] of pairs) {
        const now = between(q, a, b);
        q.links = q.links.filter(l => !(now.includes(l) && !on.has(l.proto!)));
        for (const k of on) {
          let l = now.find(x => x.proto === k);
          if (!l) { l = { id: uid('DL:'), a, b, proto: k }; q.links.push(l); }
          const pend = end === 'a' ? (l.a === a ? 'a' : 'b') : end === 'b' ? (l.b === b ? 'b' : 'a') : undefined;
          if (pend) l.pend = pend; else delete l.pend;
          if (down) l.pdown = true; else delete l.pdown;
          l.label = `${protoName(k)}${pend ? ` · ${t('only on {name}', { name: name(pend === 'a' ? l.a : l.b) })}` : ''}${down ? ` · ${t('down')}` : ''}`;
        }
      }
    });
    close(); paint(); panel();
  };
  form.querySelector<HTMLInputElement>('input')!.focus();
}

/** Zooms so what is selected fills the canvas (`sel`), or so the whole page shows. */
async function zoomTo(sel: boolean) {
  const stage = $('.drawstage', root); if (!stage) return;
  const p = page();
  let bb: [number, number, number, number] = [0, 0, pageW, pageH];
  if (sel) {
    const all = [...ui.sel].map(id => arrangeMod.boundsOf(p, id)).filter((x): x is [number, number, number, number] => !!x);
    if (!all.length) { toast(t('Select something first: Shift+2 zooms to it, Shift+1 shows the whole page.')); return; }
    bb = [Math.min(...all.map(x => x[0])), Math.min(...all.map(x => x[1])), Math.max(...all.map(x => x[2])), Math.max(...all.map(x => x[3]))];
  }
  const w = Math.max(40, bb[2] - bb[0]), h = Math.max(40, bb[3] - bb[1]);
  state.zoom = Math.min(4, Math.max(0.25, Math.round(Math.min(stage.clientWidth * 0.85 / (w * PT), stage.clientHeight * 0.85 / (h * PT)) * 100) / 100));
  await loadBackground(); paint();
  const f = PT * state.zoom, pg = $('.drawpage', root)!;
  stage.scrollTo({ left: pg.offsetLeft + ((bb[0] + bb[2]) / 2) * f - stage.clientWidth / 2, top: pg.offsetTop + ((bb[1] + bb[3]) / 2) * f - stage.clientHeight / 2 });
  refresh('status');
}

/** Find in the drawing: names, texts, notes, line words and table cells on every page; each hit picked and shown. */
function findBar() {
  $('.drawfind', root)?.remove();
  const bar = document.createElement('form');
  bar.className = 'drawfind';
  bar.innerHTML = `<input type="search" aria-label="${esc(t('Find in the drawing'))}" placeholder="${esc(t('Find in the drawing'))}"><span class="hint" role="status"></span><button type="button" class="rb press" data-x aria-label="${esc(t('Close'))}">${icons.close}</button>`;
  $('.drawstage', root)!.prepend(bar);
  const input = bar.querySelector('input')!, said = bar.querySelector<HTMLElement>('[role="status"]')!;
  let hits: { page: number; id: string }[] = [], at = -1;
  const words = (x: { text?: string; label?: string; rows?: string[][]; props?: Record<string, string> }) => [x.text ?? '', x.label ?? '', ...(x.rows ?? []).flat(), ...Object.values(x.props ?? {})].join(' ').toLowerCase();
  const run = () => {
    const q = input.value.trim().toLowerCase(); hits = []; at = -1;
    if (!q) { said.textContent = ''; return; }
    for (const [i, pg] of drawings.allPages(docId())) for (const x of [...pg.boxes, ...pg.texts, ...pg.notes, ...pg.links, ...pg.tables]) if (words(x as never).includes(q)) hits.push({ page: i, id: x.id });
    said.textContent = hits.length ? tn(hits.length, '{n} found', '{n} found') : t('Not found');
  };
  input.oninput = run;
  bar.onsubmit = async e => {
    e.preventDefault(); if (!hits.length) return;
    at = (at + 1) % hits.length;
    const h = hits[at];
    if (h.page !== pageIndex()) { state.currentPage = h.page; refresh('doc'); await new Promise(r => setTimeout(r, 120)); }
    ui.sel = new Set([h.id]); paint(); panel(); void zoomTo(true);
    said.textContent = t('{at} of {n}', { at: at + 1, n: hits.length });
  };
  bar.querySelector('[data-x]')!.addEventListener('click', () => bar.remove());
  bar.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); bar.remove(); $('.drawstage', root)?.focus(); } });
  input.focus();
}

/** A line's end moved to another box from its list in the panel. */
function lineEndTo(sel: HTMLSelectElement) {
  const id = [...ui.sel][0], end = sel.dataset.lendTo as 'a' | 'b', to = sel.value;
  const l = page().links.find(x => x.id === id); if (!l) return;
  if (to === l[end === 'a' ? 'b' : 'a']) { toast(t('A line needs two different boxes.'), 'bad'); panel(); return; }
  change(q => { const x = q.links.find(y => y.id === id); if (x) { x[end] = to; delete x[end === 'a' ? 'ja' : 'jb']; } });
}

/** A picture traced into filled shapes, put where it was (Ctrl+Z gives the picture back). */
async function tracePic(id: string) {
  const pic = page().pics.find(x => x.id === id); if (!pic) return;
  toast(t('Tracing the picture…'));
  const { tracePicture } = await import('../draw/trace');
  const shapes = await tracePicture(pic.src, { x: pic.x, y: pic.y, w: pic.w, h: pic.h }, () => uid('K:'));
  if (!shapes?.length) { toast(t('This picture could not be traced.'), 'bad'); return; }
  change(q => { q.pics = q.pics.filter(x => x.id !== id); q.ink.push(...shapes); });
  ui.sel = new Set(shapes.map(x => x.id)); paint(); panel();
  toast(tn(shapes.length, 'Traced into {n} shape. Ctrl+Z gives the picture back.', 'Traced into {n} shapes. Ctrl+Z gives the picture back.'));
}

/** Convert: the sketch engine's check step on this page (a second click closes it). */
async function convert() {
  const { openSketch } = await import('./sketch-check');
  const stage = $('.drawstage', root)!, host = $('.drawpage', root)!;
  openSketch({ stage, host, page, pageCount: controller.current(docId()).pageCount, pageAt: i => drawings.page(docId(), i), index: pageIndex(), sheetName, size: { w: pageW, h: pageH }, key: `${docId()}:${pageIndex()}`, name: controller.list().find(d => d.id === docId())?.name ?? t('Drawing'), change });
}

/** The keys, on one sheet (?). */
function keysSheet() {
  const row = (k: string, what: string) => `<tr><th><kbd>${esc(k)}</kbd></th><td>${esc(what)}</td></tr>`;
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog keysdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Keys'))}"><h2>${esc(t('Keys'))}</h2><div class="keycols">
    <table><caption>${esc(t('Tools'))}</caption>${TOOLS.filter(x => state.prefs.packNetwork === 'on' || (x.id !== 'router' && x.id !== 'wireless')).map(x => row(x.key.toUpperCase(), x.label)).join('')}${row('P', t('Device or icon'))}</table>
    <table><caption>${esc(t('Working'))}</caption>${row('Ctrl+A', t('Select everything'))}${row(t('Arrow keys'), t('Nudge (Shift: more)'))}${row('Ctrl+C / X / V', t('Copy, cut, paste'))}${row('Ctrl+Z / Y', t('Undo, redo'))}${row('Delete', t('Remove the selection'))}${row('[ / ]', t('Thinner, thicker pen'))}${row('Tab', t('Next item'))}${row('Esc', t('Stop, pick nothing'))}</table>
    <table><caption>${esc(t('Arrange and find'))}</caption>${row('Ctrl+] / Ctrl+[', t('Bring to front, send to back'))}${row('Ctrl+2 / Ctrl+3', t('Lock, hide'))}${row('Ctrl+Alt+2 / 3', t('Unlock all, show all'))}${row('Ctrl+F', t('Find in the drawing'))}${row('Shift+2', t('Zoom to the selection'))}${row('Shift+1', t('Show the whole page'))}${row('?', t('These keys'))}</table>
  </div><div class="row"><span class="grow"></span><button class="secondary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', key, true);
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close(); });
  wrap.querySelector<HTMLElement>('[data-x]')!.focus();
}

function deleteSelected() {
  const s = new Set(ui.sel);
  change(q => {
    q.boxes = q.boxes.filter(b => !s.has(b.id) || b.lock);
    const left = new Set(q.boxes.map(b => b.id));
    q.links = q.links.filter(l => !s.has(l.id) && left.has(l.a) && left.has(l.b));
    q.texts = q.texts.filter(t => !s.has(t.id) || t.lock);
    q.notes = q.notes.filter(n => !s.has(n.id) || n.lock);
    q.ink = q.ink.filter(k => !s.has(k.id) || k.lock);
    q.tables = q.tables.filter(t => !s.has(t.id) || t.lock);
    q.pics = q.pics.filter(i => !s.has(i.id) || i.lock);
    q.frames = q.frames.filter(i => !s.has(i.id) || i.lock);
    q.covers = (q.covers ?? []).filter(i => !s.has(i.id));
  });
  ui.sel.clear();
}

// ---------------------------------------------------------------- properties, layers, saving
// TopoDraw link types (Network pack): pick one, then draw lines; or select lines and pick one to change them
function ltPicker(cur: string | undefined, forNew: boolean) {
  const swatch = (t: LinkType) => `<i class="ltsw" style="border-bottom:${t.double ? '5px double' : t.dash === 'dot' ? '2px dotted' : t.dash ? '2px dashed' : `${Math.min(3, t.width)}px solid`} ${t.color}"></i>`;
  const p = page(), used = usedTypes(p).length;
  return `<div class="ltpick" data-pack="network"><h3>${esc(t('Link type'))}</h3>
    <p class="hint">${esc(forNew ? t('Pick one, then draw lines between boxes. Pick it again to go back to plain lines.') : t('What this line carries. Its colour, dash and weight follow.'))}</p>
    ${LINK_GROUPS.map(g => `<p class="ltgrp">${g}</p><div class="ltgrid">${LINK_TYPES.filter(t => t.group === g).map(t => `<button class="ltbtn" data-lt="${t.id}" aria-pressed="${cur === t.id}">${swatch(t)}<span>${esc(t.name)}</span></button>`).join('')}</div>`).join('')}
    ${!forNew && cur ? `<button class="lnk ltclear" data-lt="">${esc(t('Plain line'))}</button>` : ''}
    ${used ? legendControls(p) : ''}</div>`;
}
const legendControls = (p: DPage) => `<label class="layer"><input type="checkbox" data-legend ${p.legend ? 'checked' : ''}> ${esc(t('Legend of link types on the page'))}</label>${p.legend ? `<div class="frow">${esc(t('Legend at'))} <div class="seg" role="radiogroup">${([['bl', t('Left'), t('Bottom left corner')], ['br', t('Right'), t('Bottom right corner')], ['tr', t('Top'), t('Top right corner')]] as const).map(([v, l, tip]) => `<button role="radio" data-legat="${v}" title="${esc(tip)}" aria-label="${esc(tip)}" aria-checked="${legendCorner(p) === v}">${esc(l)}</button>`).join('')}</div></div>` : ''}`;
const LEG_W = 170;
const legendSpot = (p: DPage, at: 'bl' | 'br' | 'tr') => {
  const h = 12 + usedTypes(p).length * 18, m = 28;
  return { x: at === 'bl' ? m : pageW - LEG_W - m, y: at === 'tr' ? m : pageH - h - m };
};
const legendCorner = (p: DPage) => !p.legend ? '' : p.legend.y < pageH / 2 ? 'tr' : p.legend.x < pageW / 2 ? 'bl' : 'br';

function panel() {
  const el = $('.drawpanel', root);
  if (!el) return;
  const p = page();
  const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
  const box = one ? p.boxes.find(b => b.id === one) : undefined;
  const link = one ? p.links.find(l => l.id === one) : undefined;
  const table = one ? p.tables.find(t => t.id === one) : undefined;
  const pic = one ? p.pics.find(i => i.id === one) : undefined;
  const inkSel = p.ink.filter(k => ui.sel.has(k.id) && k.kind === 'pen');
  /* how solid the picked boxes, lines, words or strokes are, as a percent */
  const opRow = (op: number | undefined) => `<label class="frow">${esc(t('Opacity'))} <span><input data-f="op" type="number" min="0" max="100" step="5" value="${Math.round((op ?? 1) * 100)}" style="width:72px"> %</span></label>`;
  const opItem = [...p.texts, ...p.ink].find(x => ui.sel.has(x.id));
  const lockRow = (locked: boolean | undefined) => `<label class="layer"><input type="checkbox" data-lock ${locked ? 'checked' : ''}> ${esc(t('Lock in place'))}</label>`;
  const sw = (cur: string | undefined) => `<div class="swatches">${COLORS.map(c => `<button class="swatch-sm press" data-color="${c}" aria-label="${esc(t('Colour {colour}', { colour: c }))}" aria-pressed="${(cur || '').toLowerCase() === c.toLowerCase()}" style="background:${c}"></button>`).join('')}</div>`;
  let props = '';
  if (box) {
    const rows = Object.entries(box.props || {});
    props = `<section><h2>${esc(box.text || t('Box'))}</h2>
      <label class="frow">${esc(t('Shape'))} <select data-f="shape">${(['box', 'circle', 'router', 'server', 'switch', 'cloud'] as Shape[]).filter(s => !NETWORK_SHAPES.includes(s) || state.prefs.packNetwork === 'on' || box.shape === s).map(s => `<option value="${s}" ${box.shape === s ? 'selected' : ''}>${SHAPE_NAME[s]}</option>`).join('')}</select></label>
      <div class="frow">${esc(t('Colour'))} ${sw(box.color)}</div>
      <label class="frow" title="${esc(t('Clicking this box goes to that page: when presenting, and in the saved PDF'))}">${esc(t('Goes to page'))} <input data-f="go" type="number" min="1" max="${controller.current(docId()).pageCount}" step="1" value="${box.go ?? ''}" placeholder="${esc(t('none'))}" style="width:72px"></label>
      ${opRow(box.op)}
      <h3>${esc(t('Fields'))}</h3><p class="hint">${esc((state.prefs.packNetwork === 'on' ? t('Facts that belong to this object: interfaces, addresses, part numbers. They stay with it when it moves.') : t('Facts that belong to this object, such as a name, a price or a date. They stay with it when it moves.')))}</p>
      <div class="fields">${rows.map(([k, v], i) => `<div class="field"><input data-pk="${i}" value="${esc(k)}" aria-label="${esc(t('Field name'))}"><input data-pv="${i}" value="${esc(v)}" aria-label="${esc(t('Field value'))}"><button class="iconbtn" data-pdel="${i}" aria-label="${esc(t('Remove field'))}">${icons.close}</button></div>`).join('')}</div>
      <button class="secondary press" data-padd>${esc(t('Add field'))}</button>${lockRow(box.lock)}</section>`;
  } else if (table) {
    const s = tableSize(table);
    props = `<section><h2>${esc(t('Table'))}</h2>
      <div class="frow">${esc(t('Rows'))} <span class="stepper"><button class="iconbtn press" data-trow="-1" aria-label="${esc(t('Remove last row'))}">−</button><b>${table.rows.length}</b><button class="iconbtn press" data-trow="1" aria-label="${esc(t('Add row'))}">+</button></span></div>
      <div class="frow">${esc(t('Columns'))} <span class="stepper"><button class="iconbtn press" data-tcol="-1" aria-label="${esc(t('Remove last column'))}">−</button><b>${table.cols.length}</b><button class="iconbtn press" data-tcol="1" aria-label="${esc(t('Add column'))}">+</button></span></div>
      <label class="layer"><input type="checkbox" data-theader ${table.header ? 'checked' : ''}> ${esc(t('First row is a header'))}</label>
      ${lockRow(table.lock)}
      <div class="row">${sendButton('data-sendthing="table"')}</div>
      <p class="hint">${esc(t('Double-click a cell to type; Tab moves to the next one. Paste cells from Excel to make a table (up to 200 rows and 30 columns). {w} × {h} pt.', { w: Math.round(s.w), h: Math.round(s.h) }))}</p></section>`;
  } else if (pic) {
    props = `<section><h2>${esc(t('Picture'))}</h2>${lockRow(pic.lock)}
      <div class="arrrow">${(['redact', 'blur', 'crop'] as const).map(k => `<button class="secondary press" data-mark="${k}" aria-pressed="${ui.mark?.k === k}">${esc(k === 'redact' ? t('Black out') : k === 'blur' ? t('Blur') : t('Crop'))}</button>`).join('')}</div>
      ${ui.mark ? `<p class="hint">${esc(t('Drag over the part of the picture, or move the box with the arrow keys (Alt+arrows: its size) and press Enter. Esc stops.'))}</p>` : ''}
      <button class="secondary press" data-compute title="${esc(t('Reads the boxes, lines and text in this picture and lays editable ones over it'))}">${esc(t('Build from picture'))}</button>
      <div class="row">${sendButton('data-sendthing="pic"')}</div>
      <button class="secondary press" data-trace title="${esc(t('Turns the picture into filled shapes, sharp at any size (a painting, a drawing on paper)'))}">${esc(t('Trace into shapes'))}</button>
      <p class="hint">${esc(t('A picture of a diagram can become boxes, lines and text you can edit: Build from picture. Drag a corner to resize; it keeps its shape unless you hold Shift.'))}</p></section>`;
  } else if (link) {
    /* the line's two ends, as lists: what dragging an end does, for the keyboard and for touch */
    const boxName = (b: DBox, i: number) => b.text.split('\n')[0].trim() || t('Box {n}', { n: i + 1 });
    const ends = (['a', 'b'] as const).map(e => `<label class="frow">${esc(e === 'a' ? t('From') : t('To'))} <select data-lend-to="${e}">${p.boxes.map((b, i) => `<option value="${esc(b.id)}"${link[e] === b.id ? ' selected' : ''}>${esc(boxName(b, i))}</option>`).join('')}</select></label>`).join('');
    const kindRow = `<div class="frow">${esc(t('Kind'))} <div class="seg" role="radiogroup"><button role="radio" data-radio="0" aria-checked="${!link.radio}">${esc(t('Wired'))}</button><button role="radio" data-radio="1" aria-checked="${!!link.radio}">${esc(t('Wireless'))}</button></div></div>${ends}`;
    if (link.radio) props = `<section><h2>${esc(t('Wireless link'))}</h2>${kindRow}
      <div class="frow">${esc(t('Colour'))} ${sw(link.color)}</div>${opRow(link.op)}
      <p class="hint">${esc(t('A radio hop: drawn as waves with broadcast arcs at each end. Double-click it to give it words (LTE-Uu, Wi-Fi, microwave).'))}</p></section>`;
    else props = `<section><h2>${esc(t('Line'))}</h2>${kindRow}
      <div class="frow">${esc(t('Route'))} <div class="seg" role="radiogroup"><button role="radio" data-route="" aria-checked="${!link.curve}">${esc(t('Straight'))}</button><button role="radio" data-route="elbow" aria-checked="${link.curve === 'elbow'}">${esc(t('Right-angle'))}</button></div></div>
      <div class="frow">${esc(t('Arrow'))} <div class="seg" role="radiogroup">${([['', t('None')], ['to', t('End')], ['both', t('Both')]] as const).map(([v, l]) => `<button role="radio" data-arrow="${v}" aria-checked="${(link.arrow || '') === v}">${esc(l)}</button>`).join('')}</div></div>
      <div class="frow">${esc(t('Style'))} <div class="seg" role="radiogroup">${([['', t('Solid')], ['dash', t('Dashed')], ['dot', t('Dotted')]] as const).map(([v, l]) => `<button role="radio" data-dash="${v}" aria-checked="${(link.dash || '') === v}">${esc(l)}</button>`).join('')}</div></div>
      <div class="frow">${esc(t('Colour'))} ${sw(link.color)}</div>${opRow(link.op)}
      <p class="hint">${esc(t('Double-click the line to give it words.'))}</p>${ltPicker(link.lt, false)}</section>`;
  } else {
    props = `<section><h2>${esc(TOOLS.find(x => x.id === ui.tool)?.label ?? '')}</h2><div class="frow">${esc(t('Colour'))} ${sw(ui.color)}</div>${opItem ? opRow(opItem.op) : ''}
      <div class="frow">${esc(t('New lines'))} <div class="seg" role="radiogroup"><button role="radio" data-newroute="0" aria-checked="${!ui.elbow}">${esc(t('Straight'))}</button><button role="radio" data-newroute="1" aria-checked="${ui.elbow}">${esc(t('Right-angle'))}</button></div></div>
      ${ui.sel.size > 1 ? `<div class="frow">${esc(t('Size'))} <span class="stepper"><button class="secondary press" data-scale="0.9">${esc(t('Smaller'))}</button><button class="secondary press" data-scale="1.1">${esc(t('Larger'))}</button></span></div>` : ''}
      ${inkSel.length ? `<button class="secondary press" data-hw ${hwSupported() ? '' : 'disabled'}>${esc(t('Turn handwriting into text'))}</button>${hwSupported() ? '' : `<p class="hint">${esc(t('Handwriting recognition is not offered by this computer.'))}</p>`}` : ''}
      ${ui.tool === 'line' ? ltPicker(ui.lt, true) : ui.sel.size > 1 && p.links.some(l => ui.sel.has(l.id)) ? ltPicker(undefined, false) : usedTypes(p).length ? `<div class="ltpick" data-pack="network">${legendControls(p)}</div>` : ''}
      <p class="hint">${esc(ui.sel.size > 1 ? tn(ui.sel.size, '{n} item selected. Drag to move it; Delete removes it.', '{n} items selected. Drag to move them; Delete removes them.') : ui.tool === 'paint' ? (ui.fmt ? t('Click items to paint the picked-up format on. Locked items are skipped. Esc stops.') : t('Click an item to pick up its format.')) : (document.body.classList.contains('mobile') ? t('Hold the pen still at the end of a stroke to turn a rough shape into a clean one.') : t('Press ? for every key.')))}</p></section>`;
  }
  const dirty = drawings.isDirty(docId());
  const hasArt = [...drawings.allPages(docId()).values()].some(p => allItems(p).length > 0);
  /* Arrange: one row of small icons, the keys in each tooltip */
  const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ab = (id: string, label: string, keys: string, d: string) => `<button class="iconbtn press" data-arr="${id}" title="${esc(keys ? `${label} (${keys})` : label)}" aria-label="${esc(label)}">${I(d)}</button>`;
  const hiddenN = arrangeMod.hiddenCount(p), n = ui.sel.size;
  const arrange = n || hiddenN ? `<section class="arrange"><h2>${esc(t('Arrange'))}</h2>
    ${n ? `<div class="arrrow">${ab('front', t('Bring to front'), 'Ctrl+]', '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V4h12"/>')}${ab('back', t('Send to back'), 'Ctrl+[', '<rect x="4" y="4" width="12" height="12" rx="1"/><path d="M20 8v12H8"/>')}${ab('lock', t('Lock'), 'Ctrl+2', '<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')}${ab('hide', t('Hide'), 'Ctrl+3', '<path d="M3 3l18 18M10.6 6.1A9 9 0 0 1 21 12a13 13 0 0 1-2.2 2.9M6.6 6.6A13 13 0 0 0 3 12s3.5 6 9 6a8.7 8.7 0 0 0 4-.9"/>')}</div>` : ''}
    ${n > 1 ? `<div class="arrrow">${ab('left', t('Align left'), '', '<path d="M4 3v18M8 7h10M8 12h6M8 17h12"/>')}${ab('centre', t('Align centres'), '', '<path d="M12 3v18M6 7h12M8 12h8M5 17h14"/>')}${ab('right', t('Align right'), '', '<path d="M20 3v18M6 7h10M10 12h6M4 17h12"/>')}${ab('top', t('Align tops'), '', '<path d="M3 4h18M7 8v10M12 8v6M17 8v12"/>')}${ab('middle', t('Align middles'), '', '<path d="M3 12h18M7 6v12M12 8v8M17 5v14"/>')}${ab('bottom', t('Align bottoms'), '', '<path d="M3 20h18M7 6v10M12 10v6M17 4v12"/>')}</div>` : ''}
    ${n > 2 ? `<div class="arrrow">${ab('spacex', t('Space evenly across'), '', '<path d="M4 4v16M20 4v16"/><rect x="9" y="8" width="6" height="8" rx="1"/>')}${ab('spacey', t('Space evenly down'), '', '<path d="M4 4h16M4 20h16"/><rect x="8" y="9" width="8" height="6" rx="1"/>')}</div>` : ''}
    ${hiddenN ? `<button class="lnk" data-arr="showall">${esc(tn(hiddenN, 'Show the hidden item (Ctrl+Alt+3)', 'Show the {n} hidden items (Ctrl+Alt+3)'))}</button>` : ''}</section>` : '';
  el.innerHTML = `${props}${arrange}
    <section><h2>${esc(t('Layers'))}</h2>
      <label class="layer"><input type="checkbox" data-layer="drawing" ${ui.showDrawing ? 'checked' : ''}> ${esc(t('Drawing'))}</label>
      <label class="layer"><input type="checkbox" data-layer="notes" ${ui.showNotes ? 'checked' : ''}> ${esc(t('Notes'))}</label>
      <div class="layer locked">${icons.save.replace('class="ico"', 'class="ico sm"')} ${esc(t('PDF page · locked'))}</div></section>
    <section><h2>${esc(t('When saving'))}</h2>
      <div class="seg" role="radiogroup" aria-label="${esc(t('When saving'))}"><button role="radio" data-mode="editable" aria-checked="${ui.mode === 'editable'}">${esc(t('Keep editable'))}</button><button role="radio" data-mode="flatten" aria-checked="${ui.mode === 'flatten'}">${esc(t('Flatten into page'))}</button></div>
      <p class="hint">${esc(ui.mode === 'editable' ? t('Other PDF readers show the drawing as normal vector art; PDFBrick can reopen and change it.') : t('The drawing becomes part of the page for good and can no longer be edited.'))}</p>
      <button class="primary press" data-savedraw ${dirty || (ui.mode === 'flatten' && hasArt) ? '' : 'disabled'}>${esc(dirty ? t('Put drawing into the PDF') : ui.mode === 'flatten' && hasArt ? t('Flatten the drawing into the page') : t('Drawing is in the PDF'))}</button></section>`;
}

function wirePanel() {
  const el = $('.drawpanel', root)!;
  el.addEventListener('click', e => {
    const tg = e.target as HTMLElement;
    const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
    const mk = tg.closest<HTMLElement>('[data-mark]')?.dataset.mark as 'redact' | 'blur' | 'crop' | undefined;
    if (mk && one) {
      ui.mark = ui.mark?.k === mk ? null : { k: mk, id: one };
      const pic = page().pics.find(x => x.id === one);
      markBox = ui.mark && pic ? { x: pic.x + pic.w / 4, y: pic.y + pic.h / 4, w: pic.w / 2, h: pic.h / 2 } : null;
      paint(); panel(); return;
    }
    if (tg.closest('[data-trace]') && one) { void tracePic(one); return; }
    const st = tg.closest<HTMLElement>('[data-sendthing]');
    if (st && one) {
      const p = page(), name = docName(docId()), tb = p.tables.find(x => x.id === one), pic = p.pics.find(x => x.id === one);
      if (st.dataset.sendthing === 'table' && tb) sendTo(st, { kind: 'table', rows: tb.rows, name });
      if (st.dataset.sendthing === 'pic' && pic) sendTo(st, { kind: 'picture', src: pic.src, name });
      return;
    }
    const arr = tg.closest<HTMLElement>('[data-arr]')?.dataset.arr;
    if (arr) {
      const ids = [...ui.sel], A = arrangeMod;
      if (arr === 'front' || arr === 'back') change(q => A.restack(q, new Set(ids), arr));
      else if (arr === 'lock') change(q => A.setFlag(q, new Set(ids), 'lock', !A.allFlagged(q, ids, 'lock')));
      else if (arr === 'hide') { change(q => A.setFlag(q, new Set(ids), 'hide', true)); ui.sel.clear(); }
      else if (arr === 'showall') change(q => A.setFlag(q, 'all', 'hide', false));
      else if (arr === 'spacex' || arr === 'spacey') change(q => A.spaceEvenly(q, ids, arr === 'spacex' ? 'x' : 'y'));
      else change(q => A.align(q, ids, arr as Parameters<typeof A.align>[2]));
      paint(); panel(); return;
    }
    const c = tg.closest<HTMLElement>('[data-color]')?.dataset.color;
    if (c) {
      ui.color = c;
      if (ui.sel.size) change(q => {
        q.boxes.forEach(b => ui.sel.has(b.id) && (b.color = c)); q.links.forEach(l => ui.sel.has(l.id) && (l.color = c));
        q.ink.forEach(k => ui.sel.has(k.id) && (k.col = c)); q.texts.forEach(x => ui.sel.has(x.id) && (x.color = c));
      }); else panel();
      return;
    }
    const ds = tg.closest<HTMLElement>('button')?.dataset ?? {};
    if (ds.route !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.curve = ds.route as DLink['curve']; });
    if (ds.arrow !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.arrow = ds.arrow as DLink['arrow']; });
    if (ds.dash !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.dash = ds.dash as DLink['dash']; });
    if (ds.radio !== undefined && one) { change(q => { const l = q.links.find(x => x.id === one); if (!l) return; if (ds.radio === '1') { l.radio = true; delete l.lt; l.curve = ''; } else delete l.radio; }); return; }
    if (ds.lt !== undefined) {
      const links = page().links.filter(l => ui.sel.has(l.id));
      if (links.length) change(q => q.links.forEach(l => { if (!ui.sel.has(l.id)) return; if (ds.lt) { l.lt = ds.lt; delete l.color; delete l.dash; delete l.width; if (linkType(ds.lt)?.curved && l.curve === 'elbow') l.curve = ''; } else { delete l.lt; l.width = 1.5; } }));
      else { ui.lt = ui.lt === ds.lt ? '' : ds.lt!; if (ui.lt) toast(t('{type}: draw lines between boxes. Esc goes back to Select.', { type: linkType(ui.lt)!.name })); panel(); }
      return;
    }
    if (ds.legat) { const at = ds.legat as 'bl' | 'br' | 'tr'; change(q => { q.legend = legendSpot(q, at); }); return; }
    if (ds.newroute !== undefined) { ui.elbow = ds.newroute === '1'; panel(); }
    if (ds.mode) { ui.mode = ds.mode as typeof ui.mode; panel(); }
    if (ds.compute !== undefined && one) { void buildFromPicture(one, tg.closest('button') as HTMLButtonElement); return; }
    if (ds.padd !== undefined && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.props = { ...(b.props || {}), [t('Field {n}', { n: Object.keys(b.props || {}).length + 1 })]: '' }; });
    if (ds.pdel !== undefined && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b?.props) { const k = Object.keys(b.props)[Number(ds.pdel)]; delete b.props[k]; } });
    if (tg.closest('[data-savedraw]')) void saveDrawing();
    if (ds.hw !== undefined) void handwritingToText();
    if (ds.scale) { const f = Number(ds.scale), sel = new Set(ui.sel); change(q => { const g = drawnBounds({ ...q, boxes: q.boxes.filter(b => sel.has(b.id)), texts: q.texts.filter(b => sel.has(b.id)), notes: [], links: [], ink: q.ink.filter(b => sel.has(b.id)), tables: q.tables.filter(b => sel.has(b.id)), pics: q.pics.filter(b => sel.has(b.id)), frames: q.frames.filter(b => sel.has(b.id)), covers: q.covers.filter(b => sel.has(b.id)) }, { notes: true, drawing: true }); if (g) scaleItems(q, sel, { x: g.x + g.w / 2, y: g.y + g.h / 2 }, f); }); }
    if (ds.trow && one) change(q => { const x = q.tables.find(y => y.id === one); if (!x) return; if (ds.trow === '1' && x.rows.length < 200) x.rows.push(x.cols.map(() => '')); else if (ds.trow === '-1' && x.rows.length > 1) x.rows.pop(); });
    if (ds.tcol && one) change(q => { const x = q.tables.find(y => y.id === one); if (!x) return; if (ds.tcol === '1' && x.cols.length < 30) { x.cols.push(80); x.rows.forEach(r => r.push('')); } else if (ds.tcol === '-1' && x.cols.length > 1) { x.cols.pop(); x.rows.forEach(r => r.pop()); } });
  });
  el.addEventListener('change', e => {
    const endSel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-lend-to]');
    if (endSel && ui.sel.size === 1) { lineEndTo(endSel); return; }
    const t = e.target as HTMLInputElement;
    const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
    if (t.dataset.layer) { if (t.dataset.layer === 'drawing') ui.showDrawing = t.checked; else ui.showNotes = t.checked; paint(); return; }
    if (t.dataset.legend !== undefined) { change(q => { if (t.checked) q.legend = legendSpot(q, 'bl'); else delete q.legend; }); return; }
    if (t.dataset.lock !== undefined && one) { change(q => { const it = [...q.boxes, ...q.tables, ...q.pics].find(x => x.id === one); if (it) it.lock = t.checked; }); return; }
    if (t.dataset.theader !== undefined && one) { change(q => { const x = q.tables.find(y => y.id === one); if (x) x.header = t.checked; }); return; }
    if (t.dataset.f === 'shape' && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.shape = t.value as Shape; });
    if (t.dataset.f === 'go' && one) { const n = Math.round(Number(t.value)); change(q => { const b = q.boxes.find(x => x.id === one); if (b) { if (n >= 1) b.go = Math.min(n, controller.current(docId()).pageCount); else delete b.go; } }); }
    if (t.dataset.f === 'op' && ui.sel.size) { const op = opFromPercent(t.value), ids = new Set(ui.sel); change(q => setOpacity(q, ids, op)); }
    if ((t.dataset.pk || t.dataset.pv) && one) {
      const rows = [...el.querySelectorAll<HTMLElement>('.field')].map(r => [(r.querySelector('[data-pk]') as HTMLInputElement).value.trim(), (r.querySelector('[data-pv]') as HTMLInputElement).value] as const);
      keepPanel = true;
      change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.props = Object.fromEntries(rows.filter(([k]) => k)); });
    }
  });
}

async function saveDrawing() {
  if (await commitDrawings(docId(), ui.mode)) void loadBackground();
}

// ---------------------------------------------------------------- sheets and captured states (TopoDraw)
const sheetName = (i: number) => drawings.page(docId(), i).title || t('Sheet {n}', { n: i + 1 });
function navLists() {
  const sh = root?.querySelector<HTMLElement>('[data-sheets]'), st = root?.querySelector<HTMLElement>('[data-states]');
  if (!sh || !st || !state.activeDoc) return;
  const n = controller.current(docId()).pageCount;
  // the first 200 sheets are listed; more are said, and reached with the page arrows
  sh.innerHTML = Array.from({ length: Math.min(n, 200) }, (_, i) => `<li><button data-sheet="${i}" aria-current="${i === pageIndex()}" title="${esc(t('Click to open; double-click to rename'))}">${esc(sheetName(i))}</button></li>`).join('') + (n > 200 ? `<li class="hint">${esc(tn(n - 200, '{n} more page: use the page arrows', '{n} more pages: use the page arrows'))}</li>` : '');
  const list = drawings.states(docId());
  st.innerHTML = list.length ? [...list].reverse().map(x => `<li><div class="st-thumb">${stateThumb(x.pages)}</div><div class="st-meta"><b title="${esc(x.label)}">${esc(x.label)}</b><small>${dateTime(x.at, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
      <span><button class="lnk" data-use="${x.id}" title="${esc(t('Make the drawing as it was in this state (Ctrl+Z undoes it)'))}">${esc(t('Use'))}</button><button class="lnk dn-del" data-sdel="${x.id}" aria-label="${esc(t('Delete this state'))}">${esc(t('Delete'))}</button></span></div></li>`).join('')
    : `<li class="hint">${esc(t('None yet. A captured state travels inside the file.'))}</li>`;
}
function stateThumb(pages: [number, DPage][]) {
  const pg = pages.find(([i]) => i === pageIndex())?.[1] ?? pages[0]?.[1];
  if (!pg) return '';
  // framed on what is drawn, not the whole page, so a few icons stay readable at this size
  const bb = drawnBounds(pg, { notes: true, drawing: true }) ?? { x: 0, y: 0, w: pageW, h: pageH };
  return `<svg viewBox="${bb.x} ${bb.y} ${bb.w} ${bb.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${toSvg(toPrims(pg))}</svg>`;
}
async function captureState() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Capture this state'), [{ k: 'text', id: 'label', label: t('Name'), value: t('State {n}', { n: drawings.states(docId()).length + 1 }), required: true }], t('Capture'),
    t('Every sheet is kept as it is now, inside the drawing\'s file. You can go back to it later; the drawing itself is not changed.'));
  if (!v) return;
  drawings.capture(docId(), String(v.label));
  toast(t('State captured. It is saved with the file next time you save.'));
}
async function renameSheet(i: number) {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Rename sheet'), [{ k: 'text', id: 'name', label: t('Name'), value: sheetName(i), required: true }], t('Rename'));
  if (!v) return;
  drawings.change(docId(), i, q => { q.title = String(v.name).trim().slice(0, 60); });
}

async function addBlankPage() {
  const id = docId();
  const at = state.currentPage + 1;
  /* (the drawings after it move down one page, and Undo brings them back to their own) */
  await movePages(id, {
    kind: 'insert-blank', label: t('Added a blank drawing page'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      (await import('../core/page-size')).insertPageLike(doc, at, doc.getPage(Math.min(state.currentPage, doc.getPageCount() - 1)));
      return doc.save();
    },
  }, pagesAfter(at));
  state.currentPage = at;
  void loadBackground();
}

/** Picks an item just put on the page and brings it into view: a signature lands low on the page, often below the window. */
export async function showItem(id: string) {
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const b = root?.isConnected && state.workspace === 'draw' && state.activeDoc ? arrangeMod.boundsOf(page(), id) : undefined;
  if (!b) return;
  setTool('select'); select(id);
  await loadBackground();
  const stage = $('.drawstage', root), pg = $('.drawpage', root); if (!stage || !pg) return;
  const f = PT * state.zoom, top = pg.offsetTop + b[1] * f, low = pg.offsetTop + b[3] * f;
  if (top < stage.scrollTop || low > stage.scrollTop + stage.clientHeight) stage.scrollTo({ top: (top + low) / 2 - stage.clientHeight / 2 });
}

/** Puts ready-made items (a packet drawn as boxes, for one) in the middle of the drawing in view, as one undo step;
 * a new drawing is made when none is open. */
export async function placeClip(clip: Clip, message: string, fresh?: string) {
  // a Word-style document is not a canvas: ready-made items go onto a new drawing instead; `fresh` (its name) always
  // starts a new drawing, so a whole diagram never lands on the page being worked on
  if (fresh || !state.activeDoc || drawings.page(state.activeDoc, 0)?.frames.some(f => f.flow)) await newBlankDrawing(fresh);
  else { state.workspace = 'draw'; refresh('chrome', 'workspace', 'doc'); }
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  let ids: string[] = [];
  change(q => { ids = pasteClip(q, clip, pageW / 2, pageH / 2); });
  setTool('select'); ui.sel = new Set(ids); paint(); panel();
  if (message) toast(message);
}

export async function newBlankDrawing(name = 'Drawing') {
  /* A4 landscape suits diagrams; on a small screen the page is the part of the screen drawn on, all of it in view */
  const doc = await PDFDocument.create(), small = edition.small, wide = innerWidth > innerHeight;
  doc.addPage(small ? [(innerWidth - (wide ? 76 : 0)) * 0.75, (innerHeight - (wide ? 60 : 136)) * 0.75] : [842, 595]);
  const { openFiles } = await import('../app/actions');
  for (const id of await openFiles([{ name: `${name}.pdf`, bytes: await doc.save() }])) controller.get(id).savedRevisionId = null;
  /* a phone draws with a finger first; Select is one tap away */
  if (document.body.classList.contains('mobile')) ui.tool = 'pen';
  state.workspace = 'draw';
  refresh('chrome', 'workspace', 'status');
}

/** Present: full screen, presenter view (slide, next, notes and time; the audience's own window), rehearse, or check
 *  the slides first. */
async function presentMenu(b: HTMLElement) {
  const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${k}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
  const F = await import('../office/finish');
  F.menu(b, [
    item('full', t('From this page'), t('Full screen; Tab hides notes, arrows change page, Esc ends')),
    item('presenter', t('Presenter view'), t('You see the next page, your notes and the time; the audience sees only the slide')),
    item('rehearse', t('Rehearse'), t('Presenter view that keeps how long each page took')),
    item('check', t('Check slides'), t('Text off the slide or too small, items nearly lined up, colours hard to read')),
  ].join(''), k => {
    if (k === 'full') present({ docId: docId(), page: pageIndex(), notes: ui.showNotes });
    else if (k === 'presenter' || k === 'rehearse') present({ docId: docId(), page: k === 'rehearse' ? 0 : pageIndex(), notes: false, presenter: true, rehearse: k === 'rehearse' });
    else void checkDeck();
  });
}

async function checkDeck() {
  const id = docId(), rev = controller.current(id);
  const base = await withoutArt(rev.bytes), key = base === rev.bytes ? id : `${id}#base`;
  const l = await renderer.sync(key, rev.id, base);
  const C = await import('./slide-check');
  const pages = Array.from({ length: rev.pageCount }, (_, i) => drawings.page(id, i));
  const issues = C.checkSlides(pages, i => ({ w: l.doc.pages[i]?.size.width ?? pageW, h: l.doc.pages[i]?.size.height ?? pageH }));
  const { askForm } = await import('../app/form');
  if (!issues.length) { await askForm(t('Check slides'), [{ k: 'note', text: t('Nothing to fix: no text off a slide or too small, nothing nearly lined up, every text easy to read.') }], t('Close')); return; }
  const say = (x: (typeof issues)[number]) => x.kind === 'off' ? t('Page {n}: an item runs off the slide.', { n: x.page + 1 })
    : x.kind === 'small' ? t('Page {n}: text at {size} pt is hard to read from the back of a room (12 or more is better).', { n: x.page + 1, size: x.detail ?? 0 })
    : x.kind === 'contrast' ? t('Page {n}: text with too little contrast ({ratio} to 1; 4.5 or more reads well, 3 for large words).', { n: x.page + 1, ratio: x.detail ?? 0 })
    : t('Page {n}: an item is nearly, not quite, lined up with another.', { n: x.page + 1 });
  const align = issues.filter(x => x.kind === 'align');
  const v = await askForm(t('Check slides'), [...issues.slice(0, 60).map(x => ({ k: 'note' as const, text: say(x) })), ...(issues.length > 60 ? [{ k: 'note' as const, text: tn(issues.length - 60, 'And {n} more.', 'And {n} more.') }] : [])],
    align.length ? tn(align.length, 'Line up {n} item', 'Line up {n} items') : t('Close'));
  if (!v || !align.length) return;
  drawings.changeMany(id, [...new Set(align.map(x => x.page))], (p, i) => { C.lineUp(p, align.filter(x => x.page === i)); });
  toast(tn(align.length, '{n} item lined up.', '{n} items lined up.'));
}
