// Draw workspace: TopoDraw on a PDF page. The page is a locked background; the drawing is
// an SVG layer in page points. Tool keys work like TopoDraw's and never animate.
import { state, controller, renderer, refresh } from '../app/state';
import { esc, $, toast } from '../app/dom';
import { icons } from '../ui/icons';
import { drawings } from '../draw/store';
import { toPrims, toSvg, linkRoute } from '../draw/display';
import { uid, bbOf, type DPage, type DBox, type Shape, type DLink } from '../draw/model';
import { smooth, snapShape, portAt, distToPolyline, type Pt } from '../draw/geometry';
import { saveDrawingsOp, withoutArt } from '../draw/pdf';
import { PDFDocument } from 'pdf-lib';

const PT = 96 / 72;
type Tool = 'select' | 'box' | 'circle' | 'router' | 'text' | 'note' | 'line' | 'pen' | 'hl' | 'arrow' | 'erase' | 'stamp';
const TOOLS: { id: Tool; key: string; label: string; svg: string }[] = [
  { id: 'select', key: 'v', label: 'Select', svg: '<path d="m4 3 7 17 2-7 7-2z"/>' },
  { id: 'box', key: 'b', label: 'Box', svg: '<rect x="4" y="6" width="16" height="12" rx="2"/>' },
  { id: 'circle', key: 'c', label: 'Circle', svg: '<circle cx="12" cy="12" r="8"/>' },
  { id: 'router', key: 'r', label: 'Router', svg: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8M14 10l2 2-2 2"/>' },
  { id: 'text', key: 't', label: 'Text', svg: '<path d="M5 5h14M12 5v14"/>' },
  { id: 'note', key: 'n', label: 'Note', svg: '<path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/>' },
  { id: 'line', key: 'l', label: 'Line', svg: '<path d="M3 5h5v5H3zM16 14h5v5h-5z"/><path d="M8 7.5h4v9h4"/>' },
  { id: 'pen', key: 'd', label: 'Pen', svg: '<path d="M3 21l3-1 12-12-2-2L4 18z"/><path d="m14 6 4 4"/>' },
  { id: 'hl', key: 'h', label: 'Highlight', svg: '<path d="m9 15 6-6 3 3-6 6H9z"/><path d="M4 21h8"/>' },
  { id: 'arrow', key: 'a', label: 'Arrow pen', svg: '<path d="M5 19 19 5M10 5h9v9"/>' },
  { id: 'erase', key: 'e', label: 'Eraser', svg: '<path d="m7 21-4-4L15 5l4 4L9 19"/><path d="M7 21h13"/>' },
  { id: 'stamp', key: 's', label: 'Stamp', svg: '<circle cx="12" cy="12" r="8"/><path d="M11 9h1.5v7"/>' },
];
const COLORS = ['#1F5FD6', '#16181D', '#5B6270', '#E5484D', '#1E8E5A', '#B54708', '#6B47D6'];

const ui = {
  tool: 'select' as Tool, sel: new Set<string>(), color: '#1F5FD6', width: 2, elbow: true,
  showDrawing: true, showNotes: true, mode: 'editable' as 'editable' | 'flatten',
};

let root: HTMLElement;
let svg: SVGSVGElement;
let unsub: (() => void) | null = null;
let pageW = 595, pageH = 842;
let keepPanel = false; // set while a panel field writes, so the field being typed in is not rebuilt

const docId = () => state.activeDoc!;
const pageIndex = () => state.currentPage;
const page = (): DPage => drawings.page(docId(), pageIndex());
const change = (fn: (p: DPage) => void) => drawings.change(docId(), pageIndex(), fn);

export function mountDraw(el: HTMLElement) {
  root = el;
  if (!state.activeDoc) {
    el.innerHTML = `<div class="empty"><div class="drop"><h1>Draw</h1><p>Open a PDF to draw on its pages, or start a blank drawing.</p>
      <button class="primary press" data-blank>New blank drawing</button></div></div>`;
    $('[data-blank]', el)!.addEventListener('click', newBlankDrawing);
    return;
  }
  el.innerHTML = `
    <div class="toolbar" role="toolbar" aria-label="Drawing tools">
      ${TOOLS.map(t => `<button class="tool press" data-tool="${t.id}" title="${t.label} (${t.key.toUpperCase()})"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${t.svg}</svg>${t.label}</button>`).join('')}
      <div class="sep"></div>
      <button class="tool press" data-act="undo" title="Ctrl+Z">${icons.undo}Undo</button>
      <button class="tool press" data-act="redo" title="Ctrl+Y">${icons.redo}Redo</button>
      <div class="sep"></div>
      <button class="tool press" data-act="blank">${icons.plus}Blank page</button>
    </div>
    <div class="body">
      <div class="drawnav"><button class="iconbtn press" data-act="prev" aria-label="Previous page">${icons.back}</button><span class="pg"></span><button class="iconbtn press" data-act="next" aria-label="Next page" style="transform:scaleX(-1)">${icons.back}</button></div>
      <main class="viewer drawstage" tabindex="0" aria-label="Drawing canvas"><div class="page drawpage"><img alt="" hidden><svg class="ink" xmlns="http://www.w3.org/2000/svg"></svg><textarea class="inplace" hidden aria-label="Edit text"></textarea></div></main>
      <aside class="panel drawpanel" aria-label="Properties and layers"></aside>
    </div>`;
  svg = $('svg.ink', root) as unknown as SVGSVGElement;

  root.querySelector('.toolbar')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.tool) { setTool(b.dataset.tool as Tool); return; }
    const a = b.dataset.act;
    if (a === 'undo') drawings.undo(docId());
    if (a === 'redo') drawings.redo(docId());
    if (a === 'blank') void addBlankPage();
  });
  root.querySelector('.drawnav')!.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    const n = controller.current(docId()).pageCount;
    if (a === 'prev' && state.currentPage > 0) { state.currentPage--; ui.sel.clear(); void loadBackground(); }
    if (a === 'next' && state.currentPage < n - 1) { state.currentPage++; ui.sel.clear(); void loadBackground(); }
    refresh('status');
  });
  wirePointer();
  wirePanel();
  unsub?.();
  unsub = drawings.on(() => {
    if (!root.isConnected) return;
    paint();
    // Don't rebuild the panel under the user's cursor while they type in a field.
    const a = document.activeElement;
    if (!keepPanel && !(a?.matches('input, textarea, select') && root.querySelector('.drawpanel')?.contains(a))) panel();
    keepPanel = false;
    refresh('chrome', 'status');
  });
  document.addEventListener('keydown', onKey, true);
  setTool(ui.tool);
  void loadBackground();
}

export function unmountDraw() {
  document.removeEventListener('keydown', onKey, true);
  unsub?.(); unsub = null;
}

async function loadBackground() {
  const id = docId(), rev = controller.current(id);
  const key = `${id}#base`;
  // Show the page without orkpdf's earlier drawn art; the editable drawing sits on top.
  const base = await withoutArt(rev.bytes);
  const l = await renderer.sync(key, rev.id, base);
  if (state.activeDoc !== id) return;
  const pg = l.doc.pages[pageIndex()];
  pageW = pg.size.width; pageH = pg.size.height;
  const box = $('.drawpage', root)!;
  Object.assign(box.style, { width: `${pageW * PT * state.zoom}px`, height: `${pageH * PT * state.zoom}px` });
  svg.setAttribute('viewBox', `0 0 ${pageW} ${pageH}`);
  const img = $<HTMLImageElement>('img', box)!;
  img.src = await renderer.page(key, pageIndex(), state.zoom * PT * (window.devicePixelRatio || 1));
  img.hidden = false;
  $('.pg', root)!.textContent = `Page ${pageIndex() + 1} of ${rev.pageCount}`;
  paint(); panel();
}

function setTool(t: Tool) {
  ui.tool = t;
  root.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  svg.style.cursor = t === 'select' ? 'default' : t === 'erase' ? 'cell' : 'crosshair';
}

function paint() {
  const p = page();
  let s = toSvg(toPrims(p, { notes: ui.showNotes, drawing: ui.showDrawing }), ui.sel);
  // resize handles for one selected box
  const one = ui.sel.size === 1 ? p.boxes.find(b => ui.sel.has(b.id)) : null;
  if (one && ui.tool === 'select') {
    const bb = bbOf(one), r = 4 / state.zoom;
    s += [[bb.left, bb.top], [bb.right, bb.top], [bb.left, bb.bottom], [bb.right, bb.bottom]]
      .map(([x, y], i) => `<rect class="handle" data-handle="${i}" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`).join('');
  }
  svg.innerHTML = s;
}

// ---------------------------------------------------------------- pointer handling
type Drag =
  | { k: 'move'; start: Pt; orig: DPage; moved: boolean }
  | { k: 'resize'; id: string; corner: number; orig: DBox }
  | { k: 'marquee'; start: Pt; el: SVGRectElement }
  | { k: 'ink'; pts: [number, number, number][]; el: SVGPathElement; timer: number; snapped: boolean }
  | { k: 'link'; from: DBox; start: Pt; el: SVGLineElement }
  | { k: 'erase' };
let drag: Drag | null = null;

function toPage(e: PointerEvent | MouseEvent): Pt {
  const r = svg.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * pageW, y: ((e.clientY - r.top) / r.height) * pageH };
}

function hitBox(p: DPage, pt: Pt): DBox | undefined {
  return [...p.boxes].reverse().find(b => { const bb = bbOf(b); return pt.x >= bb.left - 3 && pt.x <= bb.right + 3 && pt.y >= bb.top - 3 && pt.y <= bb.bottom + 3; });
}

function wirePointer() {
  // Keep focus where the tool put it (the text being typed), not on the canvas behind it.
  svg.addEventListener('mousedown', e => e.preventDefault());
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const pt = toPage(e), p = page(), target = (e.target as Element).closest('[data-id], [data-handle]') as SVGElement | null;
    svg.setPointerCapture(e.pointerId);
    const t = ui.tool;
    if (t === 'select') {
      const h = target?.getAttribute('data-handle');
      if (h != null) { const b = p.boxes.find(x => ui.sel.has(x.id))!; drag = { k: 'resize', id: b.id, corner: Number(h), orig: structuredClone(b) }; return; }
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
    if (t === 'box' || t === 'circle' || t === 'router') { placeBox(t === 'router' ? 'router' : t, pt); return; }
    if (t === 'stamp') {
      const n = p.boxes.filter(b => b.shape === 'stamp').length + 1;
      const id = uid('DB:');
      change(q => q.boxes.push({ id, text: String(n), shape: 'stamp', x: pt.x, y: pt.y, w: 22, h: 22, color: ui.color, fs: 11 }));
      return;
    }
    if (t === 'text') { const id = uid('DT:'); change(q => q.texts.push({ id, text: '', x: pt.x, y: pt.y, size: 12, color: ui.color === '#1F5FD6' ? '#16181D' : ui.color })); select(id); editText(id); return; }
    if (t === 'note') { const id = uid('DN:'); change(q => q.notes.push({ id, text: '', x: pt.x, y: pt.y })); select(id); editText(id); return; }
    if (t === 'line') {
      const from = hitBox(p, pt);
      if (!from) { toast('Start the line on a box.'); return; }
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      el.setAttribute('class', 'rubber'); svg.append(el);
      drag = { k: 'link', from, start: pt, el };
      return;
    }
    if (t === 'erase') { drag = { k: 'erase' }; eraseAt(pt); return; }
    // pens
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    el.setAttribute('class', 'live'); el.setAttribute('stroke', ui.color);
    el.setAttribute('stroke-width', String(t === 'hl' ? 12 : ui.width));
    if (t === 'hl') el.setAttribute('stroke-opacity', '0.35');
    svg.append(el);
    drag = { k: 'ink', pts: [[+pt.x.toFixed(1), +pt.y.toFixed(1), widthFor(e)]], el, timer: 0, snapped: false };
  });

  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const pt = toPage(e);
    if (drag.k === 'move') {
      const dx = pt.x - drag.start.x, dy = pt.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      drag.moved = true;
      livePreview(movedCopy(drag.orig, dx, dy));
    } else if (drag.k === 'resize') {
      const o = drag.orig, bb = bbOf(o);
      const left = drag.corner % 2 === 0 ? Math.min(pt.x, bb.right - 12) : bb.left, right = drag.corner % 2 === 1 ? Math.max(pt.x, bb.left + 12) : bb.right;
      const top = drag.corner < 2 ? Math.min(pt.y, bb.bottom - 10) : bb.top, bottom = drag.corner >= 2 ? Math.max(pt.y, bb.top + 10) : bb.bottom;
      const prev = structuredClone(page());
      const b = prev.boxes.find(x => x.id === o.id)!;
      Object.assign(b, { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top });
      livePreview(prev);
    } else if (drag.k === 'marquee') {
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
      drag.el.setAttribute('d', 'M' + drag.pts.map(q => `${q[0]} ${q[1]}`).join(' L'));
      // Hold still for half a second at the end: a rough box, circle or line becomes a real one.
      clearTimeout(drag.timer);
      if (ui.tool === 'pen') drag.timer = window.setTimeout(() => { if (drag?.k === 'ink') drag.snapped = trySnap(drag.pts); }, 500);
    }
  });

  const end = (e: PointerEvent) => {
    if (!drag) return;
    const d = drag; drag = null;
    const pt = toPage(e);
    if (d.k === 'move') { if (d.moved) { const dx = pt.x - d.start.x, dy = pt.y - d.start.y; change(q => Object.assign(q, movedCopy(q, dx, dy))); } else paint(); }
    else if (d.k === 'resize') { const live = livePage; livePage = null; if (live) change(q => { const b = q.boxes.find(x => x.id === d.id); const n = live.boxes.find(x => x.id === d.id); if (b && n) Object.assign(b, { x: n.x, y: n.y, w: n.w, h: n.h }); }); }
    else if (d.k === 'marquee') {
      const x1 = Math.min(pt.x, d.start.x), x2 = Math.max(pt.x, d.start.x), y1 = Math.min(pt.y, d.start.y), y2 = Math.max(pt.y, d.start.y);
      const p = page(), inside = (x: number, y: number) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
      p.boxes.forEach(b => inside(b.x, b.y) && ui.sel.add(b.id));
      p.texts.forEach(t => inside(t.x, t.y) && ui.sel.add(t.id));
      p.notes.forEach(n => inside(n.x, n.y) && ui.sel.add(n.id));
      p.ink.forEach(k => k.pts.every(q => inside(q[0], q[1])) && ui.sel.add(k.id));
      d.el.remove(); paint(); panel();
    } else if (d.k === 'link') {
      d.el.remove();
      const to = hitBox(page(), pt);
      if (!to || to.id === d.from.id) { paint(); return; }
      const near = (b: DBox, q: Pt) => { const bb = bbOf(b); return Math.min(Math.abs(q.x - bb.left), Math.abs(q.x - bb.right), Math.abs(q.y - bb.top), Math.abs(q.y - bb.bottom)) < 6; };
      const id = uid('DL:');
      const link: DLink = { id, a: d.from.id, b: to.id, curve: ui.elbow ? 'elbow' : '', color: ui.color === '#1F5FD6' ? '#16181D' : ui.color, width: 1.5 };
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
    const id = (e.target as Element).closest('[data-id]')?.getAttribute('data-id');
    if (id) editText(id);
  });
}

let livePage: DPage | null = null;
function livePreview(p: DPage) { livePage = p; svg.innerHTML = toSvg(toPrims(p, { notes: ui.showNotes, drawing: ui.showDrawing }), ui.sel); }

const widthFor = (e: PointerEvent) => {
  const base = ui.tool === 'hl' ? 12 : ui.width;
  // Pen pressure changes the width; a mouse reports 0.5.
  return +(base * (e.pointerType === 'pen' && e.pressure ? 0.5 + e.pressure : 1)).toFixed(2);
};

function movedCopy(src: DPage, dx: number, dy: number): DPage {
  const p = structuredClone(src);
  for (const b of p.boxes) if (ui.sel.has(b.id) && !b.lock) { b.x += dx; b.y += dy; }
  for (const t of p.texts) if (ui.sel.has(t.id)) { t.x += dx; t.y += dy; }
  for (const n of p.notes) if (ui.sel.has(n.id)) { n.x += dx; n.y += dy; }
  for (const k of p.ink) if (ui.sel.has(k.id)) k.pts = k.pts.map(q => [q[0] + dx, q[1] + dy, q[2]]);
  return p;
}

function trySnap(pts: [number, number, number][]): boolean {
  const s = snapShape(pts, 18);
  if (!s) return false;
  if (s.k === 'line') { const id = uid('K:'); change(q => q.ink.push({ id, col: ui.color, kind: 'pen', pts: [[s.a.x, s.a.y, ui.width], [s.z.x, s.z.y, ui.width]] })); }
  else { const id = uid('DB:'); change(q => q.boxes.push({ id, text: '', shape: s.k, x: s.x, y: s.y, w: s.w, h: s.h, color: ui.color })); }
  if (drag?.k === 'ink') { drag.el.remove(); }
  toast(`Made a clean ${s.k} from your sketch. Ctrl+Z takes it away.`);
  return true;
}

function eraseAt(pt: Pt) {
  const p = page();
  const hit = p.ink.find(k => distToPolyline(pt, k.pts) < 6);
  if (hit) change(q => { q.ink = q.ink.filter(k => k.id !== hit.id); });
}

function placeBox(shape: Shape, pt: Pt) {
  const id = uid('DB:');
  const size = shape === 'circle' ? { w: 70, h: 70 } : shape === 'router' ? { w: 120, h: 44 } : { w: 120, h: 50 };
  change(q => q.boxes.push({ id, text: shape === 'router' ? 'Router' : '', shape, x: pt.x, y: pt.y, ...size, color: ui.color }));
  select(id); editText(id);
}

function select(id: string) { ui.sel.clear(); ui.sel.add(id); paint(); panel(); }

// ---------------------------------------------------------------- inline text editing
function editText(id: string) {
  const p = page();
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
  ta.value = lk ? lk.label ?? '' : (item as { text: string }).text;
  ta.hidden = false; ta.focus({ preventScroll: true }); ta.select();
  const done = (save: boolean) => {
    ta.hidden = true;
    ta.onblur = null; ta.onkeydown = null;
    const v = ta.value;
    if (!save) return;
    change(q => {
      const it = q.boxes.find(b => b.id === id) ?? q.texts.find(t => t.id === id) ?? q.notes.find(n => n.id === id) ?? q.links.find(l => l.id === id);
      if (!it) return;
      if ('a' in it) it.label = v.trim(); else it.text = v;
      // an empty text or note is removed rather than left invisible
      if (!v.trim()) { q.texts = q.texts.filter(t => t.id !== id); q.notes = q.notes.filter(n => n.id !== id); }
    });
  };
  ta.onblur = () => done(true);
  ta.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') done(false);
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.blur(); }
  };
}

// ---------------------------------------------------------------- keyboard (instant, never animated)
function onKey(e: KeyboardEvent) {
  if (state.workspace !== 'draw' || !state.activeDoc) return;
  const typing = (e.target as HTMLElement).matches('input, textarea, select');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !typing && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
    e.preventDefault(); e.stopImmediatePropagation();
    (e.key.toLowerCase() === 'y' || e.shiftKey) ? drawings.redo(docId()) : drawings.undo(docId());
    return;
  }
  if (typing || mod || e.altKey) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel.size) { e.preventDefault(); deleteSelected(); return; }
  if (e.key === 'Escape') { ui.sel.clear(); setTool('select'); paint(); panel(); return; }
  const t = TOOLS.find(x => x.key === e.key.toLowerCase());
  if (t) { e.preventDefault(); setTool(t.id); }
  if (e.key === '[') ui.width = Math.max(1, ui.width - 1);
  if (e.key === ']') ui.width = Math.min(12, ui.width + 1);
}

function deleteSelected() {
  const s = new Set(ui.sel);
  change(q => {
    q.boxes = q.boxes.filter(b => !s.has(b.id) || b.lock);
    const left = new Set(q.boxes.map(b => b.id));
    q.links = q.links.filter(l => !s.has(l.id) && left.has(l.a) && left.has(l.b));
    q.texts = q.texts.filter(t => !s.has(t.id));
    q.notes = q.notes.filter(n => !s.has(n.id));
    q.ink = q.ink.filter(k => !s.has(k.id));
  });
  ui.sel.clear();
}

// ---------------------------------------------------------------- properties, layers, saving
function panel() {
  const el = $('.drawpanel', root);
  if (!el) return;
  const p = page();
  const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
  const box = one ? p.boxes.find(b => b.id === one) : undefined;
  const link = one ? p.links.find(l => l.id === one) : undefined;
  const sw = (cur: string | undefined) => `<div class="swatches">${COLORS.map(c => `<button class="swatch-sm press" data-color="${c}" aria-label="Colour ${c}" aria-pressed="${(cur || '').toLowerCase() === c.toLowerCase()}" style="background:${c}"></button>`).join('')}</div>`;
  let props = '';
  if (box) {
    const rows = Object.entries(box.props || {});
    props = `<section><h2>${esc(box.text || 'Box')}</h2>
      <label class="frow">Shape <select data-f="shape">${(['box', 'circle', 'router', 'server', 'switch'] as Shape[]).map(s => `<option ${box.shape === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <div class="frow">Colour ${sw(box.color)}</div>
      <h3>Fields</h3><p class="hint">Facts that belong to this object: interfaces, addresses, part numbers. They stay with it when it moves.</p>
      <div class="fields">${rows.map(([k, v], i) => `<div class="field"><input data-pk="${i}" value="${esc(k)}" aria-label="Field name"><input data-pv="${i}" value="${esc(v)}" aria-label="Field value"><button class="iconbtn" data-pdel="${i}" aria-label="Remove field">${icons.close}</button></div>`).join('')}</div>
      <button class="secondary press" data-padd>Add field</button></section>`;
  } else if (link) {
    props = `<section><h2>Line</h2>
      <div class="frow">Route <div class="seg" role="radiogroup"><button role="radio" data-route="" aria-checked="${!link.curve}">Straight</button><button role="radio" data-route="elbow" aria-checked="${link.curve === 'elbow'}">Right-angle</button></div></div>
      <div class="frow">Arrow <div class="seg" role="radiogroup">${([['', 'None'], ['to', 'End'], ['both', 'Both']] as const).map(([v, l]) => `<button role="radio" data-arrow="${v}" aria-checked="${(link.arrow || '') === v}">${l}</button>`).join('')}</div></div>
      <div class="frow">Style <div class="seg" role="radiogroup">${([['', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']] as const).map(([v, l]) => `<button role="radio" data-dash="${v}" aria-checked="${(link.dash || '') === v}">${l}</button>`).join('')}</div></div>
      <div class="frow">Colour ${sw(link.color)}</div>
      <p class="hint">Double-click the line to give it words.</p></section>`;
  } else {
    props = `<section><h2>${TOOLS.find(t => t.id === ui.tool)?.label}</h2><div class="frow">Colour ${sw(ui.color)}</div>
      <div class="frow">New lines <div class="seg" role="radiogroup"><button role="radio" data-newroute="0" aria-checked="${!ui.elbow}">Straight</button><button role="radio" data-newroute="1" aria-checked="${ui.elbow}">Right-angle</button></div></div>
      <p class="hint">${ui.sel.size > 1 ? `${ui.sel.size} items selected. Drag to move them; Delete removes them.` : 'Tool keys: V select, B box, R router, T text, N note, L line, D pen, H highlight, E eraser, S stamp. Hold the pen still at the end of a stroke to turn a rough shape into a clean one.'}</p></section>`;
  }
  const dirty = drawings.isDirty(docId());
  el.innerHTML = `${props}
    <section><h2>Layers</h2>
      <label class="layer"><input type="checkbox" data-layer="drawing" ${ui.showDrawing ? 'checked' : ''}> Drawing</label>
      <label class="layer"><input type="checkbox" data-layer="notes" ${ui.showNotes ? 'checked' : ''}> Notes</label>
      <div class="layer locked">${icons.save.replace('class="ico"', 'class="ico sm"')} PDF page · locked</div></section>
    <section><h2>When saving</h2>
      <div class="seg" role="radiogroup" aria-label="When saving"><button role="radio" data-mode="editable" aria-checked="${ui.mode === 'editable'}">Keep editable</button><button role="radio" data-mode="flatten" aria-checked="${ui.mode === 'flatten'}">Flatten into page</button></div>
      <p class="hint">${ui.mode === 'editable' ? 'Other PDF readers show the drawing as normal vector art; orkpdf can reopen and change it.' : 'The drawing becomes part of the page for good and can no longer be edited.'}</p>
      <button class="primary press" data-savedraw ${dirty || ui.mode === 'flatten' ? '' : 'disabled'}>${dirty ? 'Put drawing into the PDF' : 'Drawing is in the PDF'}</button></section>`;
}

function wirePanel() {
  const el = $('.drawpanel', root)!;
  el.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
    const c = t.closest<HTMLElement>('[data-color]')?.dataset.color;
    if (c) {
      ui.color = c;
      if (ui.sel.size) change(q => {
        q.boxes.forEach(b => ui.sel.has(b.id) && (b.color = c)); q.links.forEach(l => ui.sel.has(l.id) && (l.color = c));
        q.ink.forEach(k => ui.sel.has(k.id) && (k.col = c)); q.texts.forEach(x => ui.sel.has(x.id) && (x.color = c));
      }); else panel();
      return;
    }
    const ds = t.closest<HTMLElement>('button')?.dataset ?? {};
    if (ds.route !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.curve = ds.route as DLink['curve']; });
    if (ds.arrow !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.arrow = ds.arrow as DLink['arrow']; });
    if (ds.dash !== undefined && one) change(q => { const l = q.links.find(x => x.id === one); if (l) l.dash = ds.dash as DLink['dash']; });
    if (ds.newroute !== undefined) { ui.elbow = ds.newroute === '1'; panel(); }
    if (ds.mode) { ui.mode = ds.mode as typeof ui.mode; panel(); }
    if (ds.padd !== undefined && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.props = { ...(b.props || {}), [`Field ${Object.keys(b.props || {}).length + 1}`]: '' }; });
    if (ds.pdel !== undefined && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b?.props) { const k = Object.keys(b.props)[Number(ds.pdel)]; delete b.props[k]; } });
    if (t.closest('[data-savedraw]')) void saveDrawing();
  });
  el.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    const one = ui.sel.size === 1 ? [...ui.sel][0] : null;
    if (t.dataset.layer) { if (t.dataset.layer === 'drawing') ui.showDrawing = t.checked; else ui.showNotes = t.checked; paint(); return; }
    if (t.dataset.f === 'shape' && one) change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.shape = t.value as Shape; });
    if ((t.dataset.pk || t.dataset.pv) && one) {
      const rows = [...el.querySelectorAll<HTMLElement>('.field')].map(r => [(r.querySelector('[data-pk]') as HTMLInputElement).value.trim(), (r.querySelector('[data-pv]') as HTMLInputElement).value] as const);
      keepPanel = true;
      change(q => { const b = q.boxes.find(x => x.id === one); if (b) b.props = Object.fromEntries(rows.filter(([k]) => k)); });
    }
  });
}

async function saveDrawing() {
  const id = docId();
  const all = new Map(drawings.allPages(id));
  if (ui.mode === 'flatten' && !confirm('Flatten the drawing into the pages? It can no longer be edited afterwards (Undo still works until you close the file).')) return;
  try {
    await controller.apply(id, saveDrawingsOp(all, ui.mode));
    if (ui.mode === 'flatten') drawings.load(id, new Map()); else drawings.markSaved(id);
    toast(ui.mode === 'flatten' ? 'Drawing flattened into the pages. Save the file to keep it.' : 'Drawing is in the PDF. Save the file to keep it.');
    void loadBackground();
  } catch (e) { toast(`The drawing was not put into the PDF: ${(e as Error).message}`, 'bad'); }
}

async function addBlankPage() {
  const id = docId();
  const at = state.currentPage + 1;
  await controller.apply(id, {
    kind: 'insert-blank', label: 'Added a blank drawing page',
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      const ref = doc.getPage(Math.min(state.currentPage, doc.getPageCount() - 1)).getSize();
      doc.insertPage(at, [ref.width, ref.height]);
      return doc.save();
    },
  });
  // drawings after the insert point move down one page
  const map: number[] = [];
  for (const i of drawings.allPages(id).keys()) map[i] = i >= at ? i + 1 : i;
  drawings.remap(id, map);
  state.currentPage = at;
  void loadBackground();
}

async function newBlankDrawing() {
  const doc = await PDFDocument.create();
  doc.addPage([842, 595]); // A4 landscape suits diagrams
  const { openFiles } = await import('../app/actions');
  await openFiles([{ name: 'Drawing.pdf', bytes: await doc.save() }]);
  const d = controller.list().at(-1);
  if (d) d.savedRevisionId = null;
  state.workspace = 'draw';
  refresh('chrome', 'workspace', 'status');
}

