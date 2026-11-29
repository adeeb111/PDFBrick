// Starting points. Work: a report, a step-by-step guide, an infographic, a dashboard and a clickable presentation.
// Everyday: an invoice, a budget, a weekly planner, a to-do list, a month calendar, a resume, a letter and meeting
// notes. Each opens in the editor it belongs to (Write, Slides, Sheets), ready to change; sums are live formulas.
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
  { id: 'invoice', group: 'Everyday', label: 'Invoice', where: 'Sheets', hint: 'Items, quantities and prices; subtotal, tax and total add themselves up' },
  { id: 'budget', group: 'Everyday', label: 'Monthly budget', where: 'Sheets', hint: 'Planned against actual for each category, what is left, and a chart' },
  { id: 'planner', group: 'Everyday', label: 'Weekly planner', where: 'Sheets', hint: 'Monday to Sunday by the hour, with this week\'s priorities' },
  { id: 'todo', group: 'Everyday', label: 'To-do list', where: 'Sheets', hint: 'Task, who, when and status, with a count of what is done' },
  { id: 'calendar', group: 'Everyday', label: 'Month calendar', where: 'Write', hint: 'This month as a printable grid' },
  { id: 'resume', group: 'Everyday', label: 'Resume', where: 'Write', hint: 'Profile, experience, education and skills' },
  { id: 'letter', group: 'Everyday', label: 'Letter', where: 'Write', hint: 'Date, address, greeting, three paragraphs and a sign-off' },
  { id: 'meeting', group: 'Everyday', label: 'Meeting notes', where: 'Write', hint: 'Agenda, notes, decisions and an action table' },
  { id: 'report', group: 'Work', label: 'Report', where: 'Write', hint: 'Title, summary, findings table and next steps' },
  { id: 'guide', group: 'Work', label: 'Step-by-step guide', where: 'Slides', hint: 'Numbered steps with room for screenshots' },
  { id: 'infographic', group: 'Work', label: 'Infographic', where: 'Slides', hint: 'Big numbers, a chart spot and a timeline on one page' },
  { id: 'dashboard', group: 'Work', label: 'Dashboard', where: 'Sheets', hint: 'Monthly numbers with a bar and a line chart' },
  { id: 'clickable', group: 'Work', label: 'Clickable presentation', where: 'Slides', hint: 'A menu slide whose boxes jump to sections and back' },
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

// ---------------------------------------------------------------- everyday
type Cell = string | [string, Style?];
type Style = import('./sheet-io').Style;
async function sheetFrom(name: string, rows: Cell[][], widths: number[], extra?: (s: import('./sheet-io').Sheet) => void) {
  const io = await import('./sheet-io');
  const s = io.newSheet(name);
  rows.forEach((r, ri) => r.forEach((v, ci) => {
    const [raw, st] = Array.isArray(v) ? v : [v];
    if (raw) s.cells.set(io.key(ri, ci), raw);
    if (st) s.styles.set(io.key(ri, ci), st);
  }));
  widths.forEach((w, c) => s.colW.set(c, w));
  extra?.(s);
  (await import('./sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name, book: [s] });
}
const B: Style = { b: true }, HEAD: Style = { b: true, fill: '#EEF1F5' }, MONEY: Style = { fmt: 'currency' };

function invoice() {
  const item = (r: number, d = '', q = '', p = ''): Cell[] => [d, q, p ? [p, MONEY] : ['', MONEY], [`=IF(B${r}*C${r}=0,"",B${r}*C${r})`, MONEY]];
  return sheetFrom('Invoice', [
    [['Invoice', { b: true }], '', ['Invoice no.', { align: 'right' }], ['INV-0001', { align: 'right' }]],
    ['Your business name', '', ['Date', { align: 'right' }], ['=TODAY()', { fmt: 'date' }]],
    ['Street, city, email, phone', '', ['Due', { align: 'right' }], ['=D2+30', { fmt: 'date' }]],
    [],
    [['Bill to', B]],
    ['Client name'],
    ['Client address'],
    [],
    [['Description', HEAD], ['Qty', HEAD], ['Unit price', HEAD], ['Amount', HEAD]],
    item(10, 'Work or item', '2', '150'), item(11, 'Another item', '1', '80'), item(12), item(13), item(14), item(15),
    [],
    ['', '', ['Subtotal', { align: 'right' }], ['=SUM(D10:D15)', MONEY]],
    ['', '', ['Tax rate', { align: 'right' }], ['0.13', { fmt: 'percent' }]],
    ['', '', ['Tax', { align: 'right' }], ['=D17*D18', MONEY]],
    ['', '', ['Total', { b: true, align: 'right' }], ['=D17+D19', { b: true, fmt: 'currency' }]],
    [],
    ['Thank you. Payment by bank transfer or cheque within 30 days.'],
  ], [280, 70, 110, 120]);
}

function budget() {
  const cats = ['Rent or mortgage', 'Groceries', 'Transport', 'Utilities', 'Phone and internet', 'Insurance', 'Eating out', 'Savings', 'Other'];
  const plan = ['1600', '500', '250', '180', '120', '150', '200', '400', '100'], actual = ['1600', '540', '210', '165', '120', '150', '260', '400', '75'];
  const last = cats.length + 1;
  return sheetFrom('Budget', [
    [['Category', HEAD], ['Planned', HEAD], ['Actual', HEAD], ['Difference', HEAD]],
    ...cats.map((c, i): Cell[] => [c, [plan[i], MONEY], [actual[i], MONEY], [`=B${i + 2}-C${i + 2}`, MONEY]]),
    [['Total', B], [`=SUM(B2:B${last})`, { b: true, fmt: 'currency' }], [`=SUM(C2:C${last})`, { b: true, fmt: 'currency' }], [`=B${last + 1}-C${last + 1}`, { b: true, fmt: 'currency' }]],
    [],
    [['Income this month', B], ['4000', MONEY]],
    [['Left after spending', B], [`=B${last + 3}-C${last + 1}`, { b: true, fmt: 'currency' }]],
  ], [170, 100, 100, 100], s => {
    s.freeze = true;
    s.charts = [{ id: 'C1', type: 'bar', title: 'Planned and actual', range: { r: 0, c: 0, r2: cats.length, c2: 2 }, x: 500, y: 0, w: 440, h: 280 }];
  });
}

function planner() {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const hours = Array.from({ length: 15 }, (_, i) => `${i + 7}:00`);
  return sheetFrom('Weekly planner', [
    [['', HEAD], ...days.map((d): Cell => [d, { ...HEAD, align: 'center' }])],
    ...hours.map((h): Cell[] => [[h, { align: 'right' }]]),
    [],
    [['Week of', B], ['=TODAY()-WEEKDAY(TODAY(),3)', { fmt: 'date', align: 'left' }]],
    [['Priorities this week', B]],
    ['1.'], ['2.'], ['3.'],
  ], [70, 120, 120, 120, 120, 120, 120, 120], s => { s.freeze = true; });
}

function todo() {
  const rows: Cell[][] = [
    [['Task', HEAD], ['Who', HEAD], ['Due', HEAD], ['Status', HEAD], ['Notes', HEAD]],
    ['Write the first task here', 'Me', ['=TODAY()+2', { fmt: 'date' }], 'Not started', ''],
    ['A task that is under way', '', ['=TODAY()+7', { fmt: 'date' }], 'In progress', ''],
    ['A finished one', '', '', 'Done', 'Type Done in Status and the count below moves'],
  ];
  while (rows.length < 21) rows.push([]);
  rows.push([], [['Done', B], ['=COUNTIF(D2:D21,"Done")&" of "&COUNTA(A2:A21)', { align: 'left' }]]);
  return sheetFrom('To-do', rows, [260, 100, 100, 110, 260], s => { s.freeze = true; });
}

function calendarHtml(): string {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), weeks = Math.ceil((first + days) / 7);
  const t = document.createElement('template');
  t.innerHTML = tableHtml(weeks + 1, 7, 'light');
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  t.content.querySelectorAll('tr').forEach((tr, r) => tr.querySelectorAll('td').forEach((td, c) => {
    if (r === 0) { td.textContent = names[c]; return; }
    const d = (r - 1) * 7 + c - first + 1;
    td.innerHTML = d >= 1 && d <= days ? `${d}<br><br><br>` : '<br><br><br>';
    td.style.verticalAlign = 'top'; td.style.width = '14.28%';
  }));
  t.content.querySelector('table')?.removeAttribute('data-new');
  return [blk('title', now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), t.innerHTML, blk('h2', 'Notes'), blk('normal', 'Birthdays, bills, appointments.')].join('');
}

const list = (items: string[]) => `<ul>${items.map(s => `<li style="${STYLES[0].css}">${esc(s)}</li>`).join('')}</ul>`;

function resumeHtml(): string {
  const job = (role: string, when: string) => [blk('h2', role), blk('nospacing', when), list(['What you did, with a number if you can (cut handling time by 30%)', 'A second result', 'A tool or skill this job used'])];
  return [
    blk('title', 'Your Name'),
    blk('subtitle', 'City · email@example.com · phone · link'),
    blk('h1', 'Profile'),
    blk('normal', 'Two sentences: what you do, for whom, and the one thing you are best at.'),
    blk('h1', 'Experience'),
    ...job('Job title, Company', 'Month year to present'),
    ...job('Job title, Company', 'Month year to month year'),
    blk('h1', 'Education'),
    blk('h2', 'Degree or certificate, School'),
    blk('normal', 'Year'),
    blk('h1', 'Skills'),
    blk('normal', 'Skill, skill, skill, language, certification'),
  ].join('');
}

function letterHtml(): string {
  return [
    blk('nospacing', 'Your name'), blk('nospacing', 'Street address'), blk('normal', 'City, postal code'),
    blk('normal', new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })),
    blk('nospacing', 'Recipient name'), blk('nospacing', 'Organisation'), blk('normal', 'Street address, city'),
    blk('normal', 'Dear Recipient,'),
    blk('normal', 'Say why you are writing in the first sentence.'),
    blk('normal', 'Give the details: what happened, what you have done so far, and anything they need to know.'),
    blk('normal', 'Say what you would like them to do, and by when. Thank them.'),
    blk('nospacing', 'Yours sincerely,'), blk('normal', ''), blk('normal', 'Your name'),
  ].join('');
}

function meetingHtml(): string {
  const t = document.createElement('template');
  t.innerHTML = tableHtml(4, 3, 'light');
  t.content.querySelectorAll('tr')[0].querySelectorAll('td').forEach((td, c) => { td.textContent = ['Action', 'Who', 'By when'][c]; });
  t.content.querySelector('table')?.removeAttribute('data-new');
  return [
    blk('title', 'Meeting name'),
    blk('subtitle', `${new Date().toLocaleDateString()} · Attendees: names`),
    blk('h1', 'Agenda'), list(['First topic', 'Second topic', 'Anything else']),
    blk('h1', 'Notes'), blk('normal', 'What was said, briefly, under each topic.'),
    blk('h1', 'Decisions'), list(['What was agreed']),
    blk('h1', 'Actions'), t.innerHTML,
  ].join('');
}

export async function useTemplate(t: TemplateId) {
  const nf = await import('./newfile');
  const { toast } = await import('../app/dom');
  const tip = 'Click any line to change it.';
  if (t === 'invoice') { await invoice(); toast('Invoice: fill in the items; Amount, Subtotal, Tax and Total work themselves out. Save as › PDF to send it.'); }
  if (t === 'budget') { await budget(); toast('Budget: change Planned and Actual; the totals, what is left and the chart follow.'); }
  if (t === 'planner') { await planner(); toast('Weekly planner: type in any hour. Save as › PDF to print it.'); }
  if (t === 'todo') { await todo(); toast('To-do list: type Done in Status and the count at the bottom moves.'); }
  if (t === 'calendar') { await nf.newDocument(undefined, calendarHtml(), 'Calendar.pdf'); toast(`Calendar for this month. ${tip}`); }
  if (t === 'resume') { await nf.newDocument(undefined, resumeHtml(), 'Resume.pdf'); toast(`Resume. ${tip}`); }
  if (t === 'letter') { await nf.newDocument(undefined, letterHtml(), 'Letter.pdf'); toast(`Letter. ${tip}`); }
  if (t === 'meeting') { await nf.newDocument(undefined, meetingHtml(), 'Meeting notes.pdf'); toast(`Meeting notes. ${tip}`); }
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
    ${(['Everyday', 'Work'] as const).map(g => `<h3 class="tplgrp">${g}</h3><div class="tplgrid">${TEMPLATES.filter(t => t.group === g).map(t => `<button class="pitem" data-tpl="${t.id}"><b>${t.label}</b><small>${t.hint}. Opens in ${t.where}.</small></button>`).join('')}</div>`).join('')}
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
