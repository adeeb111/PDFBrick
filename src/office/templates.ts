// Starting points. Work: a report, a step-by-step guide, an infographic, a dashboard, a clickable presentation, a
// quote, a purchase order, a timesheet, an expense report, a project plan and a memo. Everyday: an invoice, a budget,
// a weekly planner, a to-do list, a month calendar, a resume, a letter, meeting notes, a receipt, a grocery list, a
// habit tracker, a cover letter, a certificate and a lesson plan. Posters and flyers (templates-posters.ts): an event
// poster, a sale flyer, a notice, a lost sign, a menu, a workshop flyer, business cards and a folded card. Each opens in the editor it belongs to (Write, Slides, Sheets), ready to change; sums are live formulas.
import { STYLES, tableHtml } from '../text/word';
import type { DPage, DBox, DFrame } from '../draw/model';
import { emptyPage } from '../draw/model';
import { t } from '../i18n/i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const blk = (id: string, text: string) => { const d = STYLES.find(s => s.id === id)!; return `<${d.tag} data-style="${id}" style="${d.css}">${esc(text)}</${d.tag}>`; };
let n = 0;
export const id = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;
export const frame = (x: number, y: number, w: number, html: string, h = 30): DFrame => ({ id: id('TF:'), x, y, w, h, html });
export const text = (s: string, size: number, color = '#16181D', align = 'left', weight = 400) => `<p style="font-size:${size}px;line-height:1.15;margin:0;color:${color};text-align:${align};font-weight:${weight}">${esc(s)}</p>`;
export const box = (o: Partial<DBox> & { x: number; y: number; w: number; h: number; text: string }): DBox => ({ id: id('DB:'), shape: 'box', ...o });

export const TEMPLATES = [
  { id: 'invoice', group: 'Everyday', label: 'Invoice', where: 'Sheets', hint: 'Items, quantities and prices; subtotal, tax and total add themselves up' },
  { id: 'budget', group: 'Everyday', label: 'Monthly budget', where: 'Sheets', hint: 'Planned against actual for each category, what is left, and a chart' },
  { id: 'planner', group: 'Everyday', label: 'Weekly planner', where: 'Sheets', hint: 'Monday to Sunday by the hour, with this week\'s priorities' },
  { id: 'todo', group: 'Everyday', label: 'To-do list', where: 'Sheets', hint: 'Task, who, when and status, with a count of what is done' },
  { id: 'calendar', group: 'Everyday', label: 'Month calendar', where: 'Write', hint: 'This month as a printable grid' },
  { id: 'resume', group: 'Everyday', label: 'Resume', where: 'Write', hint: 'Profile, experience, education and skills' },
  { id: 'letter', group: 'Everyday', label: 'Letter', where: 'Write', hint: 'Date, address, greeting, three paragraphs and a sign-off' },
  { id: 'meeting', group: 'Everyday', label: 'Meeting notes', where: 'Write', hint: 'Agenda, notes, decisions and an action table' },
  { id: 'receipt', group: 'Everyday', label: 'Receipt', where: 'Sheets', hint: 'What was paid for, how and when; the total adds itself up' },
  { id: 'grocery', group: 'Everyday', label: 'Grocery list', where: 'Sheets', hint: 'By aisle, with a tick column and a rough total' },
  { id: 'habits', group: 'Everyday', label: 'Habit tracker', where: 'Sheets', hint: 'Habits down the side, the days of the month across, a count of each' },
  { id: 'cover-letter', group: 'Everyday', label: 'Cover letter', where: 'Write', hint: 'Why this job, what you bring, and a short close' },
  { id: 'certificate', group: 'Everyday', label: 'Certificate', where: 'Slides', hint: 'A landscape award with name, reason, date and signature lines' },
  { id: 'lesson', group: 'Everyday', label: 'Lesson plan', where: 'Write', hint: 'Goals, materials, timed steps and how to check learning' },
  { id: 'presentation', group: 'Work', label: 'Presentation', where: 'Slides', hint: 'Cover, agenda, points, numbers, a plan table and a closing slide' },
  { id: 'report', group: 'Work', label: 'Report', where: 'Write', hint: 'Title, summary, findings table and next steps' },
  { id: 'guide', group: 'Work', label: 'Step-by-step guide', where: 'Slides', hint: 'Numbered steps with room for screenshots' },
  { id: 'infographic', group: 'Work', label: 'Infographic', where: 'Slides', hint: 'Big numbers, a chart spot and a timeline on one page' },
  { id: 'dashboard', group: 'Work', label: 'Dashboard', where: 'Sheets', hint: 'Monthly numbers with a bar and a line chart' },
  { id: 'clickable', group: 'Work', label: 'Clickable presentation', where: 'Slides', hint: 'A menu slide whose boxes jump to sections and back' },
  { id: 'quote', group: 'Work', label: 'Quote', where: 'Sheets', hint: 'Prices for a job before it starts, valid for 30 days, with tax and total' },
  { id: 'po', group: 'Work', label: 'Purchase order', where: 'Sheets', hint: 'What you are ordering from a supplier, with delivery and totals' },
  { id: 'timesheet', group: 'Work', label: 'Timesheet', where: 'Sheets', hint: 'Start, finish and breaks each day; hours and pay work themselves out' },
  { id: 'expenses', group: 'Work', label: 'Expense report', where: 'Sheets', hint: 'Date, what, category and amount; totals by category' },
  { id: 'project', group: 'Work', label: 'Project plan', where: 'Sheets', hint: 'Tasks with owners, start and end dates, days and status' },
  { id: 'sales', group: 'Work', label: 'Sales summary', where: 'Sheets', hint: 'Sales by row; totals by region and the top sales work themselves out and spill' },
  { id: 'grades', group: 'Everyday', label: 'Grade book', where: 'Sheets', hint: 'Scores, averages and letter grades; who needs help is listed by itself' },
  { id: 'memo', group: 'Work', label: 'Memo', where: 'Write', hint: 'To, from, date, subject, then the point first' },
  { id: 'poster-event', group: 'Posters and flyers', label: 'Event poster', where: 'Slides', hint: 'A big photo, the name, when and where' },
  { id: 'flyer-sale', group: 'Posters and flyers', label: 'Sale flyer', where: 'Slides', hint: 'A big offer, a product photo and the dates' },
  { id: 'notice', group: 'Posters and flyers', label: 'Notice', where: 'Slides', hint: 'For a building, office or school wall' },
  { id: 'lost-sign', group: 'Posters and flyers', label: 'Lost sign', where: 'Slides', hint: 'A photo and tear-off strips with your number' },
  { id: 'menu', group: 'Posters and flyers', label: 'Menu', where: 'Slides', hint: 'Sections, dishes and prices lined up' },
  { id: 'workshop', group: 'Posters and flyers', label: 'Workshop flyer', where: 'Slides', hint: 'With a QR code to sign up' },
  { id: 'business-cards', group: 'Posters and flyers', label: 'Business cards', where: 'Slides', hint: 'Ten to a sheet, ready to cut' },
  { id: 'folded-card', group: 'Posters and flyers', label: 'Folded card', where: 'Slides', hint: 'Thank you or invitation, folded in half' },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]['id'];
const POSTER_IDS = Object.fromEntries(TEMPLATES.filter(t => t.group === 'Posters and flyers').map(t => [t.id, true]));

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
  p.boxes.push(box({ text: 'Your chart goes here: in Sheets select the cells › Chart › Brick, then in Draw › Your drawings', x: W / 2, y: 445, w: W - 100, h: 190, color: '#9AA1AD' }));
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
export type Cell = string | [string, Style?];
type Style = import('./sheet-io').Style;
export async function sheetFrom(name: string, rows: Cell[][], widths: number[], extra?: (s: import('./sheet-io').Sheet) => void) {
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
export const B: Style = { b: true }, HEAD: Style = { b: true, fill: '#EEF1F5' }, MONEY: Style = { fmt: 'currency' };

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
    s.charts = [{ id: 'C1', type: 'bar', title: 'Planned and actual', range: { r: 0, c: 0, r2: cats.length, c2: 2 }, x: 0, y: (cats.length + 6) * 24, w: 440, h: 280 }];
    /* (below the table, so it prints within the page's width in Excel too) */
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

export const list = (items: string[]) => `<ul>${items.map(s => `<li style="${STYLES[0].css}">${esc(s)}</li>`).join('')}</ul>`;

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

// ---------------------------------------------------------------- more everyday and work
/** A priced document (quote, purchase order, receipt): heading block, item rows with live amounts, totals. */
function priced(name: string, top: Cell[][], heads: string[], rows: string[][], foot: string) {
  const first = top.length + 3, n = 8, last = first + n - 1;   /* 1-based: the top rows, a blank row, the headings */
  const items = Array.from({ length: n }, (_, i): Cell[] => {
    const r = first + i, x = rows[i] ?? [];
    return [x[0] ?? '', x[1] ?? '', [x[2] ?? '', MONEY], [`=IF(B${r}*C${r}=0,"",B${r}*C${r})`, MONEY]];
  });
  return sheetFrom(name, [
    ...top, [],
    heads.map((h): Cell => [h, HEAD]),
    ...items, [],
    ['', '', ['Subtotal', { align: 'right' }], [`=SUM(D${first}:D${last})`, MONEY]],
    ['', '', ['Tax rate', { align: 'right' }], ['0.13', { fmt: 'percent' }]],
    ['', '', ['Tax', { align: 'right' }], [`=D${last + 2}*D${last + 3}`, MONEY]],
    ['', '', ['Total', { b: true, align: 'right' }], [`=D${last + 2}+D${last + 4}`, { b: true, fmt: 'currency' }]],
    [], [foot],
  ], [280, 70, 110, 120]);
}
const quote = () => priced('Quote', [
  [['Quote', { b: true }], '', ['Quote no.', { align: 'right' }], ['Q-0001', { align: 'right' }]],
  ['Your business name', '', ['Date', { align: 'right' }], ['=TODAY()', { fmt: 'date' }]],
  ['Street, city, email, phone', '', ['Valid until', { align: 'right' }], ['=D2+30', { fmt: 'date' }]],
  [], [['Prepared for', B]], ['Client name and address'],
], ['Description', 'Qty', 'Unit price', 'Amount'], [['Work or item', '1', '500'], ['Materials', '3', '40']], 'Prices are valid until the date above. Reply to accept and we will book the work.');
const purchaseOrder = () => priced('Purchase order', [
  [['Purchase order', { b: true }], '', ['PO no.', { align: 'right' }], ['PO-0001', { align: 'right' }]],
  ['Your company', '', ['Date', { align: 'right' }], ['=TODAY()', { fmt: 'date' }]],
  ['Billing address', '', ['Deliver by', { align: 'right' }], ['=D2+14', { fmt: 'date' }]],
  [], [['Supplier', B], '', ['Ship to', B]], ['Supplier name and address', '', 'Delivery address'],
], ['Item and part number', 'Qty', 'Unit price', 'Amount'], [['Item, part no.', '10', '12.50']], 'Please quote the PO number on the invoice and the delivery note.');
const receipt = () => priced('Receipt', [
  [['Receipt', { b: true }], '', ['Receipt no.', { align: 'right' }], ['R-0001', { align: 'right' }]],
  ['Your business name', '', ['Date paid', { align: 'right' }], ['=TODAY()', { fmt: 'date' }]],
  ['Street, city, phone', '', ['Paid by', { align: 'right' }], ['Card', { align: 'right' }]],
  [], [['Received from', B]], ['Customer name'],
], ['Description', 'Qty', 'Price', 'Amount'], [['Item or service', '1', '45']], 'Thank you. Keep this receipt for your records.');

/** Sales summary: a table of sales, and beside it the regions (UNIQUE), each one's total and the top five (SORT,
 *  TAKE): blocks that grow and shrink with the table. */
export function sales() {
  const data = [['North', 'Laptops', 1200], ['South', 'Phones', 640], ['East', 'Laptops', 980], ['North', 'Phones', 410], ['West', 'Tablets', 530], ['South', 'Laptops', 1500], ['East', 'Tablets', 290], ['West', 'Phones', 720], ['North', 'Tablets', 350], ['East', 'Phones', 610], ['South', 'Tablets', 220], ['West', 'Laptops', 1100]];
  const rows: Cell[][] = [
    [['Sales summary', { b: true }]], [],
    [['Date', HEAD], ['Region', HEAD], ['Product', HEAD], ['Amount', HEAD], '', ['Region', HEAD], ['Total', HEAD], '', ['Top five: product', HEAD], ['Amount', HEAD]],
    ...data.map(([r, p, a], i): Cell[] => [[`=TODAY()-${30 - i * 2}`, { fmt: 'date' }], r as string, p as string, [String(a), MONEY], '',
      ...(i === 0 ? [['=SORT(UNIQUE(B4:B15))'] as Cell, ['=SUMIF(B4:B15,F4#,D4:D15)', MONEY] as Cell, '', ['=TAKE(SORTBY(C4:D15,D4:D15,-1),5)'] as Cell] : [])]),
    [],
    [['Total', B], '', '', ['=SUM(D4:D15)', { b: true, fmt: 'currency' }]],
  ];
  return sheetFrom('Sales summary', rows, [100, 90, 90, 100, 24, 90, 100, 24, 120, 100], s => {
    s.freeze = true;
    s.charts = [{ id: 'C1', type: 'bar', title: 'Sales by region', /* (down to the table's last row: there can be no more regions than rows) */ range: { r: 2, c: 5, r2: 14, c2: 6 }, x: 0, y: 19 * 24, w: 420, h: 260 }];
  });
}
/** Grade book: scores, each student's average and letter (XLOOKUP on the scale, nearest below), and the students
 *  under 60 listed by themselves (FILTER). */
export function grades() {
  const names = ['Ana', 'Ben', 'Chen', 'Dina', 'Eli', 'Farah', 'Gus', 'Hana'];
  const scores = [[88, 92, 79], [54, 61, 48], [95, 89, 99], [72, 68, 75], [61, 55, 59], [83, 90, 86], [45, 52, 60], [78, 81, 74]];
  return sheetFrom('Grade book', [
    [['Grade book', { b: true }]], [],
    [['Student', HEAD], ['Test 1', HEAD], ['Test 2', HEAD], ['Test 3', HEAD], ['Average', HEAD], ['Grade', HEAD], '', ['From', HEAD], ['Grade', HEAD]],
    ...names.map((n, i): Cell[] => {
      const r = i + 4, scale = [['0', 'F'], ['60', 'D'], ['70', 'C'], ['80', 'B'], ['90', 'A']][i];
      return [n, ...scores[i].map(v => String(v)), [`=ROUND(AVERAGE(B${r}:D${r}),1)`, { b: true }], `=XLOOKUP(E${r},$H$4:$H$8,$I$4:$I$8,"",-1)`, '', ...(scale ? [scale[0], scale[1]] : [])];
    }),
    [],
    [['Needs help (under 60)', HEAD]],
    ['=FILTER(A4:A11,E4:E11<60,"No one")'],
  ], [150, 70, 70, 70, 80, 70, 24, 60, 60], s => { s.freeze = true; });
}

function timesheet() {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  // times as hours of the day (9 is 9:00, 17.5 is 17:30): plain numbers anyone can type and the sums stay simple
  const h = (r: number) => `=IF(C${r}="","",ROUND(C${r}-B${r}-D${r}/60,2))`;
  return sheetFrom('Timesheet', [
    [['Name', B], 'Your name', ['Week starting', B], ['=TODAY()-WEEKDAY(TODAY(),3)', { fmt: 'date' }]],
    [['Hourly rate', B], ['25', MONEY]],
    [],
    [['Day', HEAD], ['Start (9.5 = 9:30)', HEAD], ['Finish', HEAD], ['Break (min)', HEAD], ['Hours', HEAD]],
    ...days.map((d, i): Cell[] => [d, i < 5 ? '9' : '', i < 5 ? '17' : '', i < 5 ? '30' : '', h(i + 5)]),
    [],
    [['Total hours', B], '', '', '', ['=SUM(E5:E11)', B]],
    [['Pay', B], '', '', '', ['=E13*B2', { b: true, fmt: 'currency' }]],
  ], [120, 130, 90, 100, 90], s => { s.freeze = true; });
}

function expenses() {
  const cats = ['Travel', 'Meals', 'Lodging', 'Supplies', 'Other'];
  const rows: Cell[][] = [
    [['Expense report', { b: true }], '', ['Name', B], 'Your name'],
    ['', '', ['Period', B], 'Month, year'],
    [],
    [['Date', HEAD], ['What', HEAD], ['Category', HEAD], ['Amount', HEAD], ['Receipt', HEAD]],
    [['=TODAY()-3', { fmt: 'date' }], 'Taxi to client', 'Travel', ['32.40', MONEY], 'yes'],
    [['=TODAY()-3', { fmt: 'date' }], 'Lunch with client', 'Meals', ['48.00', MONEY], 'yes'],
  ];
  while (rows.length < 24) rows.push([['', { fmt: 'date' }], '', '', ['', MONEY]]);
  rows.push([], [['By category', B]], ...cats.map((c): Cell[] => [c, '', '', [`=SUMIF(C5:C24,"${c}",D5:D24)`, MONEY]]), [['Total', B], '', '', ['=SUM(D5:D24)', { b: true, fmt: 'currency' }]]);
  return sheetFrom('Expenses', rows, [100, 240, 110, 100, 80], s => { s.freeze = true; });
}

function project() {
  const tasks: [string, string, number, number, string][] = [['Agree the goal and scope', 'Me', 0, 3, 'Done'], ['Plan the work', '', 3, 5, 'In progress'], ['Build or do it', '', 8, 15, 'Not started'], ['Check and fix', '', 23, 5, 'Not started'], ['Hand over', '', 28, 2, 'Not started']];
  const rows: Cell[][] = [[['Task', HEAD], ['Owner', HEAD], ['Start', HEAD], ['End', HEAD], ['Days', HEAD], ['Status', HEAD]]];
  tasks.forEach(([t, o, st, d, s], i) => rows.push([t, o, [`=TODAY()+${st}`, { fmt: 'date' }], [`=C${i + 2}+${d}`, { fmt: 'date' }], `=D${i + 2}-C${i + 2}`, s]));
  while (rows.length < 16) rows.push([]);
  rows.push([], [['Done', B], ['=COUNTIF(F2:F16,"Done")&" of "&COUNTA(A2:A16)', { align: 'left' }]], [['Finishes', B], ['=MAX(D2:D16)', { fmt: 'date', align: 'left' }]]);
  return sheetFrom('Project plan', rows, [240, 100, 100, 100, 60, 110], s => { s.freeze = true; });
}

function grocery() {
  const aisles: [string, string[]][] = [['Fruit and vegetables', ['Bananas', 'Onions', 'Tomatoes']], ['Dairy', ['Milk', 'Yogurt']], ['Bakery', ['Bread']], ['Pantry', ['Rice', 'Lentils', 'Oil']], ['Frozen', []], ['Household', ['Dish soap']]];
  const rows: Cell[][] = [[['Item', HEAD], ['Qty', HEAD], ['Rough price', HEAD], ['Got it', HEAD]]];
  for (const [a, items] of aisles) { rows.push([[a, { b: true, fill: '#F6F7F9' }]]); for (const it of [...items, '']) rows.push([it, it ? '1' : '', ['', MONEY], '']); }
  const end = rows.length;
  rows.push([], [['Rough total', B], '', [`=SUMPRODUCT(B2:B${end},C2:C${end})`, { b: true, fmt: 'currency' }]], [['Still to get', B], [`=COUNTA(A2:A${end})-${aisles.length}-COUNTIF(D2:D${end},"x")`, { align: 'left' }]], ['Put an x in Got it as you shop.']);
  return sheetFrom('Grocery list', rows, [220, 60, 110, 70], s => { s.freeze = true; });
}

function habits() {
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1)), list = ['Walk 30 minutes', 'Read 20 pages', 'Water 8 glasses', 'No phone after 10 pm', 'Sleep by 11 pm'];
  const col = (c: number) => { let s = ''; c++; while (c) { s = String.fromCharCode(65 + ((c - 1) % 26)) + s; c = Math.floor((c - 1) / 26); } return s; };
  return sheetFrom('Habit tracker', [
    [['Habit', HEAD], ...days.map((d): Cell => [d, { ...HEAD, align: 'center' }]), ['Days done', HEAD]],
    ...list.map((h, i): Cell[] => [h, ...days.map((): Cell => ''), [`=COUNTIF(B${i + 2}:${col(31)}${i + 2},"x")`, { align: 'center' }]]),
    [], ['Put an x on each day you kept the habit.'],
  ], [180, ...days.map(() => 30), 90], s => { s.freeze = true; });
}

function coverLetterHtml(): string {
  return [
    blk('nospacing', 'Your name'), blk('nospacing', 'email@example.com · phone'), blk('normal', 'City'),
    blk('normal', new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })),
    blk('nospacing', 'Hiring manager’s name'), blk('normal', 'Company'),
    blk('normal', 'Dear Hiring manager’s name,'),
    blk('normal', 'I am applying for the role of Job title. In one sentence, why this company and this role.'),
    blk('normal', 'What you bring: two or three results from your work that match what the job asks for, with numbers where you have them.'),
    blk('normal', 'Why you would fit in: something you know about the team or the product, and how you work.'),
    blk('normal', 'I would welcome the chance to talk. Thank you for your time.'),
    blk('nospacing', 'Kind regards,'), blk('normal', ''), blk('normal', 'Your name'),
  ].join('');
}

function memoHtml(): string {
  const row = (k: string, v: string) => blk('nospacing', `${k}: ${v}`);
  return [
    blk('title', 'Memo'),
    row('To', 'Names or team'), row('From', 'Your name'), row('Date', new Date().toLocaleDateString()), blk('normal', 'Subject: what this is about, in a few words'),
    blk('h2', 'The point'), blk('normal', 'What you need the reader to know or do, first.'),
    blk('h2', 'Background'), blk('normal', 'Only what they need to act on it.'),
    blk('h2', 'What happens next'), list(['Action, who, by when']),
  ].join('');
}

function lessonHtml(): string {
  const t = document.createElement('template');
  t.innerHTML = tableHtml(5, 3, 'light');
  const cells = [['Time', 'What happens', 'Students do'], ['5 min', 'Warm-up question', 'Think and share'], ['15 min', 'Teach the idea with an example', 'Take notes'], ['20 min', 'Practice', 'Work in pairs'], ['5 min', 'Check: exit question', 'Answer on a card']];
  t.content.querySelectorAll('tr').forEach((tr, r) => tr.querySelectorAll('td').forEach((td, c) => { td.textContent = cells[r][c]; }));
  t.content.querySelector('table')?.removeAttribute('data-new');
  return [
    blk('title', 'Lesson title'),
    blk('subtitle', `Subject · Grade or level · ${new Date().toLocaleDateString()}`),
    blk('h1', 'By the end, students can'), list(['First goal, as something they can show', 'Second goal']),
    blk('h1', 'Materials'), list(['What to print or prepare', 'Links or files']),
    blk('h1', 'Steps'), t.innerHTML,
    blk('h1', 'Checking learning'), blk('normal', 'How you will know each goal was met.'),
    blk('h1', 'Notes for next time'), blk('normal', ''),
  ].join('');
}

function certificate(): DPage[] {
  const W = 842, H = 595, p = emptyPage();
  p.boxes.push(box({ text: '', x: W / 2, y: H / 2, w: W - 60, h: H - 60, color: '#A6321F' }), box({ text: '', x: W / 2, y: H / 2, w: W - 80, h: H - 80, color: '#D9B9AF' }));
  p.frames.push(
    frame(80, 90, W - 160, text('Certificate of achievement', 34, '#16181D', 'center', 700)),
    frame(80, 160, W - 160, text('This is presented to', 15, '#5B6270', 'center')),
    frame(80, 205, W - 160, text('Full Name', 40, '#A6321F', 'center', 700), 50),
    frame(120, 280, W - 240, text('for what they did: completing the course, an outstanding year, or a job well done.', 15, '#3F4652', 'center'), 44),
    frame(120, 440, 220, text(new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), 13, '#16181D', 'center')),
    frame(120, 468, 220, text('Date', 11, '#5B6270', 'center')),
    frame(W - 340, 468, 220, text('Signature, name and title', 11, '#5B6270', 'center')),
  );
  p.ink.push({ id: id('K:'), col: '#9AA1AD', kind: 'pen', straight: true, pts: [[130, 462, 1], [330, 462, 1]] }, { id: id('K:'), col: '#9AA1AD', kind: 'pen', straight: true, pts: [[W - 330, 462, 1], [W - 130, 462, 1]] });
  return [p];
}

export async function useTemplate(which: TemplateId) {
  const nf = await import('./newfile');
  const { toast } = await import('../app/dom');
  if (which === 'invoice') { await invoice(); toast(t('Invoice: fill in the items; Amount, Subtotal, Tax and Total work themselves out. Save as › PDF to send it.')); }
  if (which === 'budget') { await budget(); toast(t('Budget: change Planned and Actual; the totals, what is left and the chart follow.')); }
  if (which === 'planner') { await planner(); toast(t('Weekly planner: type in any hour. Save as › PDF to print it.')); }
  if (which === 'todo') { await todo(); toast(t('To-do list: type Done in Status and the count at the bottom moves.')); }
  if (which === 'calendar') { await nf.newDocument(undefined, calendarHtml(), 'Calendar.pdf'); toast(t('Calendar for this month. Click any line to change it.')); }
  if (which === 'resume') { await nf.newDocument(undefined, resumeHtml(), 'Resume.pdf'); toast(t('Resume. Click any line to change it.')); }
  if (which === 'letter') { await nf.newDocument(undefined, letterHtml(), 'Letter.pdf'); toast(t('Letter. Click any line to change it.')); }
  if (which === 'meeting') { await nf.newDocument(undefined, meetingHtml(), 'Meeting notes.pdf'); toast(t('Meeting notes. Click any line to change it.')); }
  if (which === 'report') { await nf.newDocument(undefined, reportHtml(), 'Report.pdf'); toast(t('Report template: click any line to change it.')); }
  if (which === 'presentation') { const { presentation } = await import('./templates-decks'); await nf.newPresentation(presentation(), { w: 960, h: 540 }, 'Presentation.pdf'); }
  if (which === 'guide') await nf.newPresentation(guide(), { w: 960, h: 540 }, 'Guide.pdf');
  if (which === 'infographic') await nf.newPresentation(infographic(), { w: 595, h: 842 }, 'Infographic.pdf');
  if (which === 'clickable') { await nf.newPresentation(clickable(), { w: 960, h: 540 }, 'Clickable presentation.pdf'); toast(t('Each box has Goes to page set (in Draw, select a box). Present, or save the PDF, and click them.')); }
  if (which === 'quote') { await quote(); toast(t('Quote: fill in the items; amounts and the total work themselves out.')); }
  if (which === 'po') { await purchaseOrder(); toast(t('Purchase order: fill in the items; amounts and the total work themselves out.')); }
  if (which === 'receipt') { await receipt(); toast(t('Receipt: fill in what was paid for; the total works itself out.')); }
  if (which === 'sales') { await sales(); toast(t('Sales summary: add or change sales in the table; the regions, totals and top five follow.')); }
  if (which === 'grades') { await grades(); toast(t('Grade book: change any score; the averages, grades and the help list follow.')); }
  if (which === 'timesheet') { await timesheet(); toast(t('Timesheet: change the start and finish times; hours and pay follow.')); }
  if (which === 'expenses') { await expenses(); toast(t('Expense report: add a row per expense; the totals by category follow.')); }
  if (which === 'project') { await project(); toast(t('Project plan: change the dates and status; the days, count and finish date follow.')); }
  if (which === 'grocery') { await grocery(); toast(t('Grocery list: put an x in Got it as you shop.')); }
  if (which === 'habits') { await habits(); toast(t('Habit tracker: put an x on each day you kept a habit.')); }
  if (which === 'cover-letter') { await nf.newDocument(undefined, coverLetterHtml(), 'Cover letter.pdf'); toast(t('Cover letter. Click any line to change it.')); }
  if (which in POSTER_IDS) {
    const { POSTERS } = await import('./templates-posters'), d = POSTERS[which as keyof typeof POSTERS];
    await nf.newPresentation(d.make(), d.size, `${d.name}.pdf`);
    const { printActive } = await import('../app/print');
    toast(t('{name}: click any text to change it; paste a picture onto a photo spot.', { name: t(d.name) }), 'ok', { label: t('Print'), run: () => void printActive() });
    return;
  }
  if (which === 'memo') { await nf.newDocument(undefined, memoHtml(), 'Memo.pdf'); toast(t('Memo. Click any line to change it.')); }
  if (which === 'lesson') { await nf.newDocument(undefined, lessonHtml(), 'Lesson plan.pdf'); toast(t('Lesson plan. Click any line to change it.')); }
  if (which === 'certificate') { await nf.newPresentation(certificate(), { w: 842, h: 595 }, 'Certificate.pdf'); toast(t('Certificate: click the name and the lines to change them; Save as › PDF to print.')); }
  if (which === 'dashboard') { await dashboard(); toast(t('Dashboard template: change the numbers and the charts follow. Save as › PDF makes the report.')); }
}

export type TplKind = 'all' | 'Write' | 'Sheets' | 'Slides' | 'Draw' | 'Web';
// made when shown, so the words follow the language chosen (Word, Excel and PowerPoint are names of formats)
const KINDS = (): [TplKind, string][] => [['all', t('All')], ['Write', 'Word'], ['Sheets', 'Excel'], ['Slides', 'PowerPoint'], ['Draw', t('Diagrams')], ['Web', t('Web pages')]];
/** The editor a template opens in, in the chosen language. */
const editorName = (w: string) => (w === 'Write' ? t('Write') : w === 'Sheets' ? t('Sheets') : w === 'Slides' ? t('Slides') : w === 'Draw' ? t('Draw') : w === 'Web' ? t('Web Studio') : w);
let lastKind: TplKind = 'all';

/** The template gallery, drawn into `host`: a row of file kinds (All, Word, Excel, PowerPoint), the view's own
 *  templates first (root cause analysis for network engineers, a design doc for developers, a multiple-choice test for
 *  students…), then Everyday and Work. "Everything" lists every view's templates. Used on the start screen's Templates
 *  page and in the New menu's dialog. */
export async function templateGallery(host: HTMLElement, o: { all?: boolean; kind?: TplKind; title?: string; lead?: string; picked?: () => void; focus?: string }) {
  const [{ VIEW_TEMPLATES, DIAGRAMS, openDiagram }, { state }, { viewOf }, { TEMPLATES: WEB }] = await Promise.all([import('./templates-views'), import('../app/state'), import('../ui/views'), import('../web/template-list')]);
  // diagrams for everyone, led by the one-click dashboard made from a spreadsheet
  // labels, hints and group names are kept in English in the tables and said in the chosen language when shown
  const general = [{ id: 'dash-data', label: 'Dashboard from your data', hint: 'Pick a spreadsheet or CSV: totals, charts and a top-five table in one click', where: 'Draw' }, ...DIAGRAMS.filter(d => !d.pack).map(d => ({ id: `dg-${d.id}`, label: d.label, hint: d.hint, where: 'Draw' }))];
  const all = !!o.all, kind = o.kind ?? lastKind;
  lastKind = kind;
  const on = (t: { pack: string }) => all || (state.prefs as unknown as Record<string, string>)[t.pack] === 'on';
  const fits = (t: { where: string }) => kind === 'all' || t.where === kind;
  const mine = VIEW_TEMPLATES.filter(t => on(t) && fits(t));
  const hasOthers = VIEW_TEMPLATES.some(t => !on(t));
  const viewName = t(viewOf(state.prefs.view).name);
  const item = (id: string, label: string, hint: string, where: string) => `<button class="pitem" data-tpl="${id}"><b>${t(label)}</b><small>${t(hint)}. ${t('Opens in {editor}.', { editor: editorName(where) })}</small></button>`;
  const sections = [
    ...[...new Set(mine.map(t => t.group))].map(g => [g, mine.filter(t => t.group === g)] as const),
    ...(['Everyday', 'Posters and flyers', 'Work'] as const).map(g => [g, TEMPLATES.filter(t => t.group === g && fits(t))] as const),
    [t('Diagrams'), general.filter(fits)] as const,
    /* web pages (already in the chosen language), opened in Web Studio */
    [t('Web pages'), WEB().map(w => ({ id: `web-${w.id}`, label: w.name, hint: w.what, where: 'Web' })).filter(fits)] as const,
  ].filter(([, ts]) => ts.length);
  const radios = (cls: string, label: string, opts: [string, string, boolean][]) => `<div class="${cls}" role="radiogroup" aria-label="${label}">${opts.map(([v, l, c]) => `<button role="radio" aria-checked="${c}" tabindex="${c ? 0 : -1}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const kinds = KINDS();
  host.innerHTML = `<div class="tplhead">${o.lead ?? ''}<h2>${o.title ?? t('Start from a template')}</h2>
      ${hasOthers || all ? radios('tplscope', t('Which templates'), [['', viewName, !all], ['1', t('Everything'), all]]) : ''}</div>
    ${radios('tplscope tplkind', t('File kind'), kinds.map(([v, l]) => [v, l, v === kind]))}
    ${sections.map(([g, ts]) => `<h3 class="tplgrp">${t(g)}</h3><div class="tplgrid">${ts.map(x => item(x.id, x.label, x.hint, x.where)).join('')}</div>`).join('') || `<p class="hint" style="padding:10px">${t('No {kind} templates for this view. Try Everything.', { kind: kinds.find(k => k[0] === kind)![1] })}</p>`}`;
  const again = (p: { all?: boolean; kind?: TplKind }, focus: string) => void templateGallery(host, { ...o, all, kind, ...p, focus });
  host.onkeydown = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.tplscope [data-v]');
    if (!b || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const sibs = [...b.parentElement!.children] as HTMLElement[], n = sibs[(sibs.indexOf(b) + (e.key === 'ArrowRight' ? 1 : sibs.length - 1)) % sibs.length];
    n.click();
  };
  host.onclick = e => {
    const el = e.target as HTMLElement, r = el.closest<HTMLElement>('.tplscope [data-v]');
    if (r) {
      const v = r.dataset.v!, isKind = !!r.closest('.tplkind');
      if (isKind ? v !== kind : (v === '1') !== all) again(isKind ? { kind: v as TplKind } : { all: v === '1' }, `.${isKind ? 'tplkind' : 'tplscope:not(.tplkind)'} [data-v="${v}"]`);
      return;
    }
    const tpl = el.closest<HTMLElement>('[data-tpl]')?.dataset.tpl;
    if (!tpl) return;
    o.picked?.();
    const v = VIEW_TEMPLATES.find(x => x.id === tpl);
    if (tpl === 'dash-data') { void import('./dashboard').then(m => m.dashboardFromFile()); return; }
    if (tpl.startsWith('web-')) { void import('../web/studio').then(m => m.openStudio({ template: tpl.slice(4) })); return; }
    const dg = !v && tpl.startsWith('dg-') ? DIAGRAMS.find(d => `dg-${d.id}` === tpl) : undefined;
    void (v ? v.make() : dg ? openDiagram(dg.id, dg.label) : useTemplate(tpl as TemplateId));
  };
  host.querySelector<HTMLElement>(o.focus ?? '[data-tpl]')?.focus();
}

/** The template picker as a dialog, for the New menu inside a workspace. The start screen has its own page. */
export async function pickTemplate(all = false) {
  document.querySelector('.tplpick-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap tplpick-wrap';
  wrap.innerHTML = `<div class="dialog wide tplpick" role="dialog" aria-modal="true" aria-label="${esc(t('Start from a template'))}"><div class="tplbody"></div><div class="row"><button class="secondary press" data-x>${esc(t('Cancel'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close(); });
  await templateGallery(wrap.querySelector<HTMLElement>('.tplbody')!, { all, picked: close });
}
