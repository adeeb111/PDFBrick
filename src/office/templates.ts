// Starting points: a report, a step-by-step guide, an infographic, a dashboard and a clickable
// presentation. Each opens in the editor it belongs to (Write, Slides, Sheets), ready to change.
import { STYLES, tableHtml } from '../text/word';
import type { DPage, DBox, DFrame } from '../draw/model';
import { emptyPage } from '../draw/model';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const blk = (id: string, text: string) => { const d = STYLES.find(s => s.id === id)!; return `<${d.tag} data-style="${id}" style="${d.css}">${esc(text)}</${d.tag}>`; };
let n = 0;
const id = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;
const frame = (x: number, y: number, w: number, html: string, h = 30): DFrame => ({ id: id('TF:'), x, y, w, h, html });
const text = (s: string, size: number, color = '#16181D', align = 'left', weight = 400) => `<p style="font-size:${size}px;line-height:1.15;margin:0;color:${color};text-align:${align};font-weight:${weight}">${esc(s)}</p>`;
const box = (o: Partial<DBox> & { x: number; y: number; w: number; h: number; text: string }): DBox => ({ id: id('DB:'), shape: 'box', ...o });

export const TEMPLATES = [
  { id: 'report', label: 'Report', where: 'Write', hint: 'Title, summary, findings table and next steps' },
  { id: 'guide', label: 'Step-by-step guide', where: 'Slides', hint: 'Numbered steps with room for screenshots' },
  { id: 'infographic', label: 'Infographic', where: 'Slides', hint: 'Big numbers, a chart spot and a timeline on one page' },
  { id: 'dashboard', label: 'Dashboard', where: 'Sheets', hint: 'Monthly numbers with a bar and a line chart' },
  { id: 'clickable', label: 'Clickable presentation', where: 'Slides', hint: 'A menu slide whose boxes jump to sections and back' },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]['id'];

function reportHtml(): string {
  const t = document.createElement('template');
  t.innerHTML = tableHtml(4, 3);
  const cells = [['Finding', 'Evidence', 'Impact'], ['', '', ''], ['', '', ''], ['', '', '']];
  t.content.querySelectorAll('tr').forEach((tr, r) => tr.querySelectorAll('td').forEach((td, c) => { if (cells[r][c]) td.textContent = cells[r][c]; }));
  t.content.querySelector('table')?.removeAttribute('data-new');
  return [
    blk('title', 'Report title'),
    blk('subtitle', `Prepared by your name · ${new Date().toLocaleDateString()}`),
    blk('h1', 'Summary'),
    blk('normal', 'Two or three sentences a busy reader can stop after: what happened, what it means and what you recommend.'),
    blk('h1', 'Findings'),
    t.innerHTML,
    blk('h1', 'Next steps'),
    `<ul>${['Who does what', 'By when', 'How you will know it worked'].map(s => `<li style="${STYLES[0].css}">${esc(s)}</li>`).join('')}</ul>`,
    blk('h2', 'Appendix'),
    blk('normal', 'Screenshots, charts from Sheets (save one as a brick) and supporting pages.'),
  ].join('');
}

function guide(): DPage[] {
  const W = 960;
  const cover = emptyPage();
  cover.frames.push(frame(80, 190, W - 160, text('How to …', 44, '#16181D', 'center')), frame(120, 270, W - 240, text('A step-by-step guide', 22, '#5B6270', 'center')));
  const steps = [1, 2, 3].map(k => {
    const p = emptyPage();
    p.boxes.push(box({ text: String(k), shape: 'stamp', x: 70, y: 66, w: 44, h: 44, color: '#A6321F', fs: 20 }));
    p.frames.push(frame(110, 48, W - 170, text(`Step ${k}: say what to do`, 28)), frame(110, 92, W - 170, text('One sentence on why, or what to look for.', 16, '#5B6270')));
    p.boxes.push(box({ text: 'Paste a screenshot here (Ctrl+V in Draw), then point at the button with the Arrow pen (A)', x: W / 2, y: 330, w: 720, h: 330, color: '#9AA1AD' }));
    return p;
  });
  return [cover, ...steps];
}

function infographic(): DPage[] {
  const W = 595, p = emptyPage();
  p.frames.push(frame(40, 48, W - 80, text('The headline in one line', 30, '#16181D', 'center')), frame(60, 96, W - 120, text('What the numbers below are about', 14, '#5B6270', 'center')));
  [['42%', 'of something'], ['1,200', 'people reached'], ['3×', 'faster than before']].forEach(([big, small], i) => {
    const x = 105 + i * 192;
    p.boxes.push(box({ text: big, shape: 'circle', x, y: 205, w: 120, h: 120, color: '#A6321F', fill: '#FBEDE9', fs: 26 }));
    p.frames.push(frame(x - 80, 275, 160, text(small, 13, '#3F4652', 'center')));
  });
  p.boxes.push(box({ text: 'Your chart goes here: in Sheets select the cells › Chart › Brick, then in Draw › Bricks', x: W / 2, y: 445, w: W - 100, h: 190, color: '#9AA1AD' }));
  const stops = ['Start', 'Milestone', 'Milestone', 'Today'];
  const ids = stops.map((s, i) => { const b = box({ text: s, x: 90 + i * 138, y: 680, w: 96, h: 40, color: '#3F6E95', fill: '#EAF1F8', fs: 11 }); p.boxes.push(b); return b.id; });
  ids.slice(1).forEach((b, i) => p.links.push({ id: id('DL:'), a: ids[i], b, arrow: 'to' }));
  p.frames.push(frame(40, 760, W - 80, text('Source: where the numbers come from', 10, '#5B6270', 'center')));
  return [p];
}

function clickable(): DPage[] {
  const W = 960, sections = ['Section one', 'Section two', 'Section three'];
  const menu = emptyPage();
  menu.frames.push(frame(80, 70, W - 160, text('Choose a topic', 40, '#16181D', 'center')), frame(120, 130, W - 240, text('Click a box while presenting, or in the saved PDF', 16, '#5B6270', 'center')));
  sections.forEach((s, i) => menu.boxes.push(box({ text: s, x: 200 + i * 280, y: 320, w: 220, h: 120, color: '#3F6E95', fill: '#EAF1F8', fs: 18, go: i + 2 })));
  const pages = sections.map(s => {
    const p = emptyPage();
    p.frames.push(frame(80, 60, W - 160, text(s, 36)), frame(80, 120, W - 160, text('Your points here. Add pictures, tables and drawings in Draw.', 18, '#3F4652')));
    p.boxes.push(box({ text: 'Back to the menu', x: W - 130, y: 480, w: 180, h: 44, color: '#5B6270', fs: 13, go: 1 }));
    return p;
  });
  return [menu, ...pages];
}

async function dashboard() {
  const io = await import('./sheet-io');
  const s = io.newSheet('Dashboard');
  const rows = [['Month', 'Sales', 'Costs'], ['Jan', '1200', '800'], ['Feb', '1350', '820'], ['Mar', '1500', '900'], ['Apr', '1420', '870'], ['May', '1680', '950'], ['Jun', '1900', '1010']];
  rows.forEach((r, ri) => r.forEach((v, ci) => s.cells.set(io.key(ri, ci), v)));
  [0, 1, 2].forEach(c => s.styles.set(io.key(0, c), { b: true }));
  s.freeze = true;
  s.charts = [
    { id: 'C1', type: 'bar', title: 'Sales and costs', range: { r: 0, c: 0, r2: 6, c2: 2 }, x: 320, y: 0, w: 440, h: 250 },
    { id: 'C2', type: 'line', title: 'Sales trend', range: { r: 0, c: 0, r2: 6, c2: 1 }, x: 320, y: 270, w: 440, h: 230 },
  ];
  (await import('./sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: 'Dashboard', book: [s] });
}

export async function useTemplate(t: TemplateId) {
  const nf = await import('./newfile');
  const { toast } = await import('../app/dom');
  if (t === 'report') { await nf.newDocument(undefined, reportHtml(), 'Report.pdf'); toast('Report template: click any line to change it.'); }
  if (t === 'guide') await nf.newPresentation(guide(), { w: 960, h: 540 }, 'Guide.pdf');
  if (t === 'infographic') await nf.newPresentation(infographic(), { w: 595, h: 842 }, 'Infographic.pdf');
  if (t === 'clickable') { await nf.newPresentation(clickable(), { w: 960, h: 540 }, 'Clickable presentation.pdf'); toast('Each box has Goes to page set (in Draw, select a box). Present, or save the PDF, and click them.'); }
  if (t === 'dashboard') { await dashboard(); toast('Dashboard template: change the numbers and the charts follow. Save as › PDF makes the report.'); }
}

/** The template picker (from the New menu and the start screen). */
export function pickTemplate() {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide tplpick" role="dialog" aria-modal="true" aria-label="Start from a template"><h2>Start from a template</h2>
    ${TEMPLATES.map(t => `<button class="pitem" data-tpl="${t.id}"><b>${t.label}</b><small>${t.where} · ${t.hint}</small></button>`).join('')}
    <div class="row"><button class="secondary press" data-x>Cancel</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tpl]')?.dataset.tpl as TemplateId | undefined;
    if (t) { close(); void useTemplate(t); } else if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close();
  });
  wrap.querySelector<HTMLElement>('[data-tpl]')!.focus();
}
