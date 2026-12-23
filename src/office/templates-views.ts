// Templates for each view (Adeeb 2026-11-29): the picker shows the ones for the view's packs first. Network and
// operations (root cause analysis, change plan, incident notice, site survey, acceptance tests, IP plan), software
// (design doc, decision record, bug report, release notes, runbook), office (proposal, agenda, SOP, press release, job
// description), money (profit and loss, loan schedule, invoice tracker), study and research (multiple-choice test with
// an answer key, lab report, research paper, essay outline) and media (video script, content calendar, shot list).
// Write ones open as documents, Sheets ones with live formulas. Placeholder text says what goes where.
import { STYLES, tableHtml } from '../text/word';
import { blk, list, sheetFrom, B, HEAD, MONEY, type Cell } from './templates';
import type { PackKey } from '../ui/views';
import { DECK_TEMPLATES } from './templates-decks';
import { TEMPLATES as DRAW_TEMPLATES, type TemplateId as DiagramId } from '../draw/features';

/** Diagrams open as a new drawing (A4 landscape) in Draw. Those with a pack show first in that pack's views; the rest
 *  are for everyone. */
export const DIAGRAMS: { id: DiagramId; pack: PackKey | null; label: string; hint: string }[] = ([
  ['flowchart', null], ['org-chart', null], ['mind-map', null], ['timeline', null], ['swot', null], ['fishbone', null],
  ['ring', 'packNetwork'], ['spine-leaf', 'packNetwork'], ['mpls', 'packNetwork'], ['mobile-core', 'packNetwork'], ['ptp', 'packNetwork'], ['hub-spoke', 'packNetwork'], ['dual-homed', 'packNetwork'], ['wifi-floor', 'packNetwork'],
  ['architecture', 'packDev'], ['sequence', 'packDev'], ['pipeline', 'packDev'], ['state-machine', 'packDev'], ['er', 'packDev'],
  ['dashboard', 'packOffice'], ['process-map', 'packOffice'], ['roadmap', 'packOffice'], ['journey', 'packOffice'],
  ['funnel', 'packFinance'], ['canvas', 'packFinance'],
  ['experiment', 'packResearch'], ['storyboard', 'packMedia'],
] as [DiagramId, PackKey | null][]).map(([id, pack]) => { const t = DRAW_TEMPLATES.find(x => x.id === id)!; return { id, pack, label: t.label, hint: t.hint }; });
const GROUP: Partial<Record<PackKey, string>> = { packNetwork: 'Network and operations', packDev: 'Software', packOffice: 'Office', packFinance: 'Money', packResearch: 'Study and research', packMedia: 'Media' };

export async function openDiagram(id: DiagramId, label: string) {
  const { template } = await import('../draw/features');
  const W = 842, H = 595;
  await (await import('./newfile')).openDrawingPages(`${label}.pdf`, [{ w: W, h: H, page: template(id, W / 2, H / 2).page }]);
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const today = () => new Date().toLocaleDateString();
/** A table with the given text (first row is the header). */
function grid(rows: string[][], style = 'light'): string {
  const t = document.createElement('template');
  t.innerHTML = tableHtml(rows.length, rows[0].length, style);
  t.content.querySelectorAll('tr').forEach((tr, r) => tr.querySelectorAll('td').forEach((td, c) => { if (rows[r]?.[c]) td.textContent = rows[r][c]; }));
  t.content.querySelector('table')?.removeAttribute('data-new');
  return t.innerHTML;
}
/** Label and value rows (no header row). */
const kv = (rows: string[][]) => grid(rows, 'grid');
const ol = (items: string[]) => `<ol>${items.map(s => `<li style="${STYLES[0].css}">${esc(s)}</li>`).join('')}</ol>`;
const field = (k: string, v: string) => blk('nospacing', `${k}: ${v}`);
/** A paragraph that starts a new page. */
const newPage = (id: string, text: string) => blk(id, text).replace(/^<(\w+) /, '<$1 data-break="1" ');

export interface ViewTemplate { id: string; pack: PackKey; group: string; label: string; where: 'Write' | 'Sheets' | 'Slides' | 'Draw'; hint: string; make: () => Promise<void> }
const doc = (html: () => string, file: string) => async () => { await (await import('./newfile')).newDocument(undefined, html(), file); };

// ---------------------------------------------------------------- network and operations
const rca = () => [
  blk('title', 'Root cause analysis'),
  blk('subtitle', `Incident or case number · ${today()} · Prepared by your name`),
  blk('h1', 'Summary'), blk('normal', 'In two or three sentences: what failed, for how long, who was affected, and the root cause in plain words.'),
  blk('h1', 'Impact'), grid([['What', 'Detail'], ['Services or sites affected', ''], ['Users or customers affected', ''], ['Start and end (with time zone)', ''], ['Duration', '']]),
  blk('h1', 'Timeline'), grid([['Time', 'What happened', 'Source (log, alarm, person)'], ['', 'First sign of the problem', ''], ['', 'Detected / reported', ''], ['', 'Work-around in place', ''], ['', 'Fixed and verified', '']]),
  blk('h1', 'Why it happened (5 whys)'), ol(['Why did the service fail?', 'Why did that happen?', 'Why was that possible?', 'Why was it not caught earlier?', 'Why did the process allow it? (this is usually the root cause)']),
  blk('h1', 'Root cause'), blk('normal', 'The one cause that, removed, stops this from happening again.'),
  blk('h2', 'Contributing factors'), list(['Something that made it worse or slower to find']),
  blk('h1', 'Corrective actions'), grid([['Action', 'Type', 'Owner', 'Due', 'Status'], ['', 'Immediate fix', '', '', ''], ['', 'Permanent fix', '', '', ''], ['', 'Prevent / detect sooner', '', '', '']]),
  blk('h1', 'Lessons learned'), list(['What went well', 'What to do differently']),
].join('');

const mop = () => [
  blk('title', 'Change plan (method of procedure)'),
  blk('subtitle', `Change number · window: date, start to end, time zone · ${today()}`),
  blk('h1', 'What changes and why'), blk('normal', 'One paragraph: the change, the reason, and what users will notice.'),
  blk('h1', 'Risk and impact'), kv([['Risk level', 'Low / Medium / High'], ['Expected outage', 'None / minutes'], ['Devices or services touched', ''], ['Who is told before', '']]),
  blk('h1', 'Before you start'), list(['Back up the configuration', 'Confirm the rollback steps work', 'Note the current state (alarms, routes, sessions)', 'Tell the people on the list above']),
  blk('h1', 'Steps'), grid([['Step', 'Action or command', 'Expected result', 'Done'], ['1', '', '', ''], ['2', '', '', ''], ['3', '', '', ''], ['4', '', '', '']]),
  blk('h1', 'Check it worked'), list(['What to look at, and what good looks like']),
  blk('h1', 'Roll back'), blk('normal', 'When to roll back (for example: not working by a set time), then the steps:'), ol(['First rollback step', 'Check the old state is back']),
  blk('h1', 'Approvals'), grid([['Role', 'Name', 'Date'], ['Change owner', '', ''], ['Approver', '', ''], ['Customer (if needed)', '', '']]),
].join('');

const incident = () => [
  blk('title', 'Service incident notice'),
  blk('subtitle', `Status: Investigating / Fixed · updated ${today()}`),
  blk('h1', 'What happened'), blk('normal', 'Plain words, no jargon: what stopped working and since when.'),
  blk('h1', 'Who is affected'), blk('normal', 'Areas, services or customers, and what they will notice.'),
  blk('h1', 'What we are doing'), list(['What has been done so far', 'What happens next and when you will hear from us again']),
  blk('h1', 'What you can do'), blk('normal', 'Any work-around, or "nothing: it will come back on its own".'),
  blk('h1', 'Timeline'), grid([['Time', 'Update'], ['', ''], ['', '']]),
  blk('normal', 'Questions: contact name, email or phone.'),
].join('');

const siteSurvey = () => [
  blk('title', 'Site survey'),
  blk('subtitle', `Site name and address · ${today()} · Surveyed by`),
  blk('h1', 'Site'), kv([['Contact on site', ''], ['Access hours and keys', ''], ['GPS / location', '']]),
  blk('h1', 'Checklist'), grid([['Item', 'OK', 'Not OK', 'Notes'], ['Rack space (U free)', '', '', ''], ['Power (circuits, UPS)', '', '', ''], ['Grounding / earthing', '', '', ''], ['Cooling', '', '', ''], ['Fibre / copper entry', '', '', ''], ['Cable paths and trays', '', '', ''], ['Antenna or roof access', '', '', ''], ['Mobile coverage for remote help', '', '', '']]),
  blk('h1', 'Photos'), blk('normal', 'Paste photos here: rack, power panel, cable entry, and the room from the door.'),
  blk('h1', 'What is needed before install'), list(['Item, who provides it, by when']),
].join('');

const testPlan = () => [
  blk('title', 'Acceptance test plan'),
  blk('subtitle', `System or service · version · ${today()}`),
  blk('h1', 'Scope'), blk('normal', 'What is tested, what is not, and on which setup.'),
  blk('h1', 'Tests'), grid([['ID', 'Test', 'Steps', 'Expected result', 'Result'], ['T1', '', '', '', 'Pass / Fail'], ['T2', '', '', '', ''], ['T3', '', '', '', ''], ['T4', '', '', '', '']]),
  blk('h1', 'Issues found'), grid([['Test', 'Issue', 'Severity', 'Owner'], ['', '', '', '']]),
  blk('h1', 'Sign-off'), grid([['Role', 'Name', 'Date', 'Accepted'], ['Tested by', '', '', ''], ['Accepted by', '', '', '']]),
].join('');

const ipPlan = () => sheetFrom('IP plan', [
  [['IP address plan', { b: true }]], ['Site or network name'], [],
  (['Subnet', 'Prefix', 'VLAN', 'Gateway', 'Purpose', 'Addresses', 'Used', 'Free'] as string[]).map((h): Cell => [h, HEAD]),
  ...[['10.0.10.0', '24', '10', '10.0.10.1', 'Users', '', '40'], ['10.0.20.0', '24', '20', '10.0.20.1', 'Voice', '', '12'], ['10.0.30.0', '26', '30', '10.0.30.1', 'Management', '', '8'], ['10.0.99.0', '30', '', '10.0.99.1', 'Uplink', '', '2']]
    .map((r, i): Cell[] => { const row = 5 + i; return [...r.slice(0, 5), `=IF(B${row}="","",IF(B${row}>=31,2^(32-B${row}),2^(32-B${row})-2))`, r[6], `=IF(F${row}="","",F${row}-G${row})`]; }),
  ...Array.from({ length: 6 }, (_, i): Cell[] => { const row = 9 + i; return ['', '', '', '', '', `=IF(B${row}="","",IF(B${row}>=31,2^(32-B${row}),2^(32-B${row})-2))`, '', `=IF(F${row}="","",F${row}-G${row})`]; }),
  [], ['', '', '', '', ['Total', B], '=SUM(F5:F14)', '=SUM(G5:G14)', '=SUM(H5:H14)'],
], [110, 60, 60, 110, 150, 90, 70, 70]);

const maintenance = () => [
  blk('title', 'Planned maintenance notice'),
  blk('subtitle', `Reference number · sent ${today()}`),
  blk('h1', 'When'), kv([['Start', 'Date and time, time zone'], ['End', 'Date and time, time zone'], ['Expected outage', 'None / up to N minutes']]),
  blk('h1', 'What we are doing'), blk('normal', 'One or two sentences in plain words, and why it helps the customer.'),
  blk('h1', 'What you may notice'), list(['Services or sites affected', 'What to do if something is still wrong afterwards']),
  blk('h1', 'Contact'), blk('normal', 'Name, phone and email, and the reference number to quote.'),
].join('');

const inventory = () => sheetFrom('Equipment inventory', [
  [['Equipment inventory', { b: true }]], ['Site or network name'], [],
  (['Device', 'Model', 'Serial', 'Software', 'Site', 'Support ends', 'Status'] as string[]).map((h): Cell => [h, HEAD]),
  ...Array.from({ length: 20 }, (_, i): Cell[] => {
    const r = 5 + i, ex = i === 0 ? ['router-1', 'Model', 'SN0001', 'v24.3', 'Site A', '=TODAY()+400'] : i === 1 ? ['switch-1', 'Model', 'SN0002', 'v24.3', 'Site A', '=TODAY()+90'] : ['', '', '', '', '', ''];
    return [...ex.slice(0, 5), [ex[5], { fmt: 'date' }], `=IF(A${r}="","",IF(F${r}="","",IF(F${r}<TODAY(),"Ended",IF(F${r}-TODAY()<180,"Ends soon","OK"))))`];
  }),
  [], ['', '', '', '', '', ['Ending soon or ended', B], '=COUNTIF(G5:G24,"Ends soon")+COUNTIF(G5:G24,"Ended")'],
], [110, 110, 100, 80, 100, 100, 90]);

// ---------------------------------------------------------------- software
const designDoc = () => [
  blk('title', 'Design: feature or system name'),
  blk('subtitle', `Author · reviewers · status: Draft · ${today()}`),
  blk('h1', 'Context'), blk('normal', 'What exists today and the problem, with numbers if you have them.'),
  blk('h1', 'Goals'), list(['What this must do']), blk('h2', 'Not goals'), list(['What it deliberately will not do']),
  blk('h1', 'Proposal'), blk('normal', 'How it works. A diagram helps: draw one in Draw and paste it here.'),
  blk('h2', 'Data and interfaces'), blk('code', 'GET /example/{id}  →  { "id": "…", "status": "…" }'),
  blk('h1', 'Alternatives considered'), grid([['Option', 'Why not'], ['', '']]),
  blk('h1', 'Risks and open questions'), list(['Risk, and how it is handled']),
  blk('h1', 'Rollout'), list(['Behind a switch first', 'Who tries it, how long', 'How to turn it off']),
].join('');

const adr = () => [
  blk('title', 'Decision: short title'),
  field('Status', 'Proposed / Accepted / Replaced by …'), field('Date', today()), field('Deciders', 'names'),
  blk('h1', 'Context'), blk('normal', 'The forces at play: what needs deciding and why now.'),
  blk('h1', 'Decision'), blk('normal', 'We will …'),
  blk('h1', 'Options'), grid([['Option', 'Good', 'Bad'], ['Chosen option', '', ''], ['Other option', '', '']]),
  blk('h1', 'Consequences'), list(['What becomes easier', 'What becomes harder', 'What to watch']),
].join('');

const bugReport = () => [
  blk('title', 'Bug: what goes wrong, in one line'),
  field('Severity', 'Blocker / Major / Minor'), field('Reported', today()), field('Version', ''),
  blk('h1', 'Steps to reproduce'), ol(['Start from …', 'Do …', 'See …']),
  blk('h1', 'Expected'), blk('normal', 'What should happen.'),
  blk('h1', 'Actual'), blk('normal', 'What happens instead (paste a screenshot).'),
  blk('h1', 'Environment'), kv([['Operating system', ''], ['Browser or app version', ''], ['Device', '']]),
  blk('h1', 'Logs'), blk('code', 'Paste the error or log lines here'),
].join('');

const releaseNotes = () => [
  blk('title', 'Release notes: version 1.0'),
  blk('subtitle', `${today()}`),
  blk('h1', 'New'), list(['What people can do now that they could not before']),
  blk('h1', 'Better'), list(['What got faster, clearer or easier']),
  blk('h1', 'Fixed'), list(['What no longer goes wrong']),
  blk('h1', 'Known issues'), list(['What is still being worked on, and a work-around']),
  blk('h1', 'Upgrading'), blk('normal', 'Anything people need to do, or "nothing: it updates itself".'),
].join('');

const runbook = () => [
  blk('title', 'Runbook: service or alert name'),
  blk('subtitle', `Owner team · on-call contact · last checked ${today()}`),
  blk('h1', 'When to use this'), blk('normal', 'The alert, symptom or request that brings you here.'),
  blk('h1', 'Check first'), ol(['Is it real? (dashboard, health check)', 'How many users? (scope)', 'What changed recently?']),
  blk('h1', 'Fix'), grid([['Step', 'Command or action', 'What you should see'], ['1', '', ''], ['2', '', ''], ['3', '', '']]),
  blk('h1', 'If that did not work'), blk('normal', 'Who to call (escalation) and what to tell them.'),
  blk('h1', 'Afterwards'), list(['Write a note in the incident log', 'Open a root cause analysis if users were affected']),
].join('');

// ---------------------------------------------------------------- office
const proposal = () => [
  blk('title', 'Proposal: what you are offering'),
  blk('subtitle', `For client name · from your company · ${today()}`),
  blk('h1', 'The need'), blk('normal', 'Their problem, in their words.'),
  blk('h1', 'What we propose'), blk('normal', 'The solution and the result they will get.'),
  blk('h1', 'Scope'), list(['Included', 'Not included']),
  blk('h1', 'Timeline'), grid([['Stage', 'What happens', 'When'], ['1', '', ''], ['2', '', ''], ['3', '', '']]),
  blk('h1', 'Price'), grid([['Item', 'Amount'], ['', ''], ['', ''], ['Total', '']]),
  blk('h1', 'Next step'), blk('normal', 'How to say yes, and until when this offer stands.'),
].join('');

const agenda = () => [
  blk('title', 'Meeting agenda'),
  blk('subtitle', `Meeting name · ${today()}, start to end · place or link`),
  blk('normal', 'Goal of the meeting: the decision or result we want by the end.'),
  grid([['Time', 'Topic', 'Who leads', 'Outcome wanted'], ['5 min', 'Welcome and goal', '', ''], ['15 min', '', '', 'Decision'], ['15 min', '', '', 'Update'], ['5 min', 'Actions and next meeting', '', '']]),
  blk('h1', 'Before the meeting'), list(['Read or bring']),
  blk('h1', 'Attendees'), list(['Names']),
].join('');

const sop = () => [
  blk('title', 'Standard operating procedure: task name'),
  blk('subtitle', `Document number · version 1 · effective ${today()}`),
  blk('h1', 'Purpose'), blk('normal', 'Why this procedure exists, in one sentence.'),
  blk('h1', 'Scope'), blk('normal', 'Who and what it applies to.'),
  blk('h1', 'Responsibilities'), grid([['Role', 'Responsible for'], ['', ''], ['', '']]),
  blk('h1', 'Procedure'), ol(['First step', 'Second step', 'Third step']),
  blk('h1', 'Records'), blk('normal', 'What is kept, where, and for how long.'),
  blk('h1', 'Changes'), grid([['Version', 'Date', 'What changed', 'Approved by'], ['1', today(), 'First issue', '']]),
].join('');

const pressRelease = () => [
  blk('subtitle', 'FOR IMMEDIATE RELEASE'),
  blk('title', 'Headline: what happened, in one line'),
  blk('h2', 'A one-sentence summary that adds the most important detail'),
  blk('normal', `CITY, ${today()}: The first paragraph answers who, what, when, where and why.`),
  blk('normal', 'The second paragraph gives the detail and why it matters to readers.'),
  blk('quote', '"A quote from a person, saying something the facts cannot," said Name, Role.'),
  blk('normal', 'Availability, price or next steps.'),
  blk('h2', 'About the company'), blk('normal', 'Two or three sentences.'),
  blk('h2', 'Media contact'), blk('nospacing', 'Name · email · phone'),
].join('');

const jobDescription = () => [
  blk('title', 'Job title'),
  blk('subtitle', 'Team · location (on site, hybrid or remote) · full or part time'),
  blk('h1', 'About the role'), blk('normal', 'What this person will do and why it matters.'),
  blk('h1', 'What you will do'), list(['Main responsibility', 'Second responsibility', 'Third responsibility']),
  blk('h1', 'What you bring'), list(['Must have', 'Must have']), blk('h2', 'Nice to have'), list(['Bonus skill']),
  blk('h1', 'What we offer'), list(['Pay range', 'Benefits', 'Growth']),
  blk('h1', 'How to apply'), blk('normal', 'Send … to … by date.'),
].join('');

// ---------------------------------------------------------------- money
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const col = (c: number) => String.fromCharCode(65 + c);
const pnl = () => {
  const inc = ['Sales', 'Services', 'Other income'], exp = ['Rent', 'Wages', 'Supplies', 'Marketing', 'Software', 'Other costs'];
  const rows: Cell[][] = [[['Profit and loss', { b: true }]], ['Business name, this year'], [], [['', HEAD], ...MONTHS.map((m): Cell => [m, HEAD]), ['Year', HEAD]]];
  const line = (name: string, r: number): Cell[] => [name, ...MONTHS.map((): Cell => ['', MONEY]), [`=SUM(B${r}:M${r})`, MONEY]];
  rows.push([['Income', B]]);
  const i0 = rows.length + 1; inc.forEach((n, k) => rows.push(line(n, i0 + k)));
  const iT = rows.length + 1; rows.push([['Total income', B], ...MONTHS.map((_, c): Cell => [`=SUM(${col(c + 1)}${i0}:${col(c + 1)}${iT - 1})`, { ...MONEY, b: true }]), [`=SUM(N${i0}:N${iT - 1})`, { ...MONEY, b: true }]]);
  rows.push([], [['Costs', B]]);
  const e0 = rows.length + 1; exp.forEach((n, k) => rows.push(line(n, e0 + k)));
  const eT = rows.length + 1; rows.push([['Total costs', B], ...MONTHS.map((_, c): Cell => [`=SUM(${col(c + 1)}${e0}:${col(c + 1)}${eT - 1})`, { ...MONEY, b: true }]), [`=SUM(N${e0}:N${eT - 1})`, { ...MONEY, b: true }]]);
  rows.push([], [['Profit', { b: true }], ...MONTHS.map((_, c): Cell => [`=${col(c + 1)}${iT}-${col(c + 1)}${eT}`, { ...MONEY, b: true }]), [`=N${iT}-N${eT}`, { ...MONEY, b: true }]]);
  return sheetFrom('Profit and loss', rows, [150, ...MONTHS.map(() => 80), 100]);
};

const loan = () => {
  const N = 60, first = 9;
  const rows: Cell[][] = [
    [['Loan payment schedule', { b: true }]],
    ['Amount borrowed', ['25000', MONEY]],
    ['Yearly interest rate', ['0.065', { fmt: 'percent' }]],
    ['Years (up to 5 shown)', '5'],
    ['Monthly payment', [`=IF(B3=0,B2/(B4*12),B2*(B3/12)/(1-(1+B3/12)^(-B4*12)))`, { ...MONEY, b: true }]],
    ['Total interest', [`=B5*B4*12-B2`, MONEY]],
    [],
    (['Month', 'Payment', 'Interest', 'Principal', 'Balance'] as string[]).map((h): Cell => [h, HEAD]),
  ];
  for (let k = 0; k < N; k++) {
    const r = first + k, prev = k ? `E${r - 1}` : 'B2';
    rows.push([String(k + 1), [`=IF(${prev}<=0.005,"",MIN(B$5,${prev}*(1+B$3/12)))`, MONEY], [`=IF(B${r}="","",${prev}*B$3/12)`, MONEY], [`=IF(B${r}="","",B${r}-C${r})`, MONEY], [`=IF(B${r}="","",${prev}-D${r})`, MONEY]]);
  }
  return sheetFrom('Loan schedule', rows, [170, 110, 100, 110, 120]);
};

const invoiceTracker = () => sheetFrom('Invoice tracker', [
  [['Invoices sent', { b: true }]], ['Owed to you now', [`=SUMIF(G5:G24,"<>Paid",E5:E24)`, { ...MONEY, b: true }], 'Overdue', [`=COUNTIF(G5:G24,"Overdue")`, B]], [],
  (['Invoice no.', 'Client', 'Sent', 'Due', 'Amount', 'Paid on', 'Status'] as string[]).map((h): Cell => [h, HEAD]),
  ...Array.from({ length: 20 }, (_, i): Cell[] => {
    const r = 5 + i, ex = i === 0 ? ['INV-0001', 'Client name', '=TODAY()-40', '', '1200'] : i === 1 ? ['INV-0002', 'Client name', '=TODAY()-10', '', '450'] : ['', '', '', '', ''];
    return [ex[0], ex[1], [ex[2], { fmt: 'date' }], [`=IF(C${r}="","",C${r}+30)`, { fmt: 'date' }], [ex[4], MONEY], ['', { fmt: 'date' }], `=IF(A${r}="","",IF(F${r}<>"","Paid",IF(TODAY()>D${r},"Overdue","Open")))`];
  }),
], [100, 170, 100, 100, 110, 100, 90]);

// ---------------------------------------------------------------- study and research
const mcq = () => {
  const qs = Array.from({ length: 10 }, (_, i) => i + 1);
  // the options indented under their question, each with a circle to fill in
  const opts = (n: number) => ['A', 'B', 'C', 'D'].map((l, k) => blk('nospacing', `○  ${l}.  Option ${l.toLowerCase()} for question ${n}`).replace('style="', () => `style="margin-left:22px;${k === 3 ? 'margin-bottom:6px;' : ''}line-height:1.5;`)).join('');
  return [
    blk('title', 'Multiple-choice test'),
    blk('subtitle', 'Subject · class · time allowed'),
    kv([['Name', '', 'Date', ''], ['Score', '      / 10', 'Class', '']]),
    blk('normal', 'Fill in one circle for each question. Each question is worth 1 mark.'),
    ...qs.map(n => blk('h2', `${n}.  Write question ${n} here?`) + opts(n)),
    newPage('title', 'Answer key'),
    blk('subtitle', 'For the teacher: remove this page before printing for students.'),
    grid([['Question', 'Answer', 'Why'], ...qs.map(n => [String(n), '', ''])]),
  ].join('');
};

const labReport = () => [
  blk('title', 'Lab report: experiment title'),
  blk('subtitle', `Your name · lab partners · ${today()}`),
  blk('h1', 'Aim'), blk('normal', 'What the experiment sets out to find.'),
  blk('h1', 'Hypothesis'), blk('normal', 'If …, then …, because …'),
  blk('h1', 'Materials'), list(['Equipment and amounts']),
  blk('h1', 'Method'), ol(['First step', 'Second step', 'Third step']),
  blk('h1', 'Results'), grid([['Trial', 'Measurement', 'Unit', 'Notes'], ['1', '', '', ''], ['2', '', '', ''], ['3', '', '', ''], ['Average', '', '', '']]),
  blk('normal', 'Add a chart: put the numbers in Sheets, make a chart, and paste it here.'),
  blk('h1', 'Discussion'), blk('normal', 'What the results show, how sure you are, and what went wrong.'),
  blk('h1', 'Conclusion'), blk('normal', 'Was the hypothesis right? One or two sentences.'),
  blk('h1', 'References'), list(['Author, title, year']),
].join('');

const paper = () => [
  blk('title', 'Paper title'),
  blk('subtitle', 'Author names · affiliation · email'),
  blk('h2', 'Abstract'), blk('normal', 'About 150–250 words: the question, the method, the main result and why it matters.'),
  blk('nospacing', 'Keywords: one, two, three'),
  blk('h1', '1. Introduction'), blk('normal', 'Background, the gap, and the question this paper answers.'),
  blk('h1', '2. Methods'), blk('normal', 'Enough detail that someone else could repeat it.'),
  blk('h1', '3. Results'), grid([['Measure', 'Group A', 'Group B'], ['', '', ''], ['', '', '']]),
  blk('h1', '4. Discussion'), blk('normal', 'What the results mean, limits, and what comes next.'),
  blk('h1', '5. Conclusion'), blk('normal', 'The answer to the question, in a few sentences.'),
  blk('h1', 'References'), blk('normal', 'Open a .bib or .ris file in PDFBrick to turn your references into a list.'),
].join('');

const essay = () => [
  blk('title', 'Essay outline'),
  blk('subtitle', 'Topic or question · word count'),
  blk('h1', 'Thesis'), blk('normal', 'Your answer to the question, in one sentence you can argue for.'),
  blk('h1', 'Introduction'), list(['Hook', 'Background', 'Thesis']),
  ...[1, 2, 3].map(n => blk('h1', `Body paragraph ${n}`) + list(['Point', 'Evidence (quote, number, example)', 'Why it supports the thesis'])),
  blk('h1', 'Counter-argument'), list(['What someone might say against it', 'Your reply']),
  blk('h1', 'Conclusion'), list(['Thesis again, in new words', 'Why it matters']),
].join('');

// ---------------------------------------------------------------- media
const videoScript = () => [
  blk('title', 'Video script: title'),
  blk('subtitle', 'Length · audience · where it will be posted'),
  blk('normal', 'Hook in the first 5 seconds: what will people get from watching?'),
  grid([['Time', 'On screen', 'Said (voice)'], ['0:00', 'Opening shot', 'Hook'], ['0:05', '', 'What this video covers'], ['0:20', '', 'First point'], ['1:00', '', 'Second point'], ['1:40', '', 'Call to action: subscribe, link, next video']]),
  blk('h1', 'Notes'), list(['Music', 'B-roll to film', 'Captions']),
].join('');

const contentCalendar = () => sheetFrom('Content calendar', [
  [['Content calendar', { b: true }]], ['Month and year'], [],
  (['Date', 'Platform', 'Topic', 'Format', 'Status', 'Link'] as string[]).map((h): Cell => [h, HEAD]),
  ...Array.from({ length: 20 }, (_, i): Cell[] => [[`=TODAY()+${i * 2}`, { fmt: 'date' }], i === 0 ? 'YouTube' : '', i === 0 ? 'Idea' : '', i === 0 ? 'Video' : '', i === 0 ? 'Planned' : '', '']),
  [], ['Posted', `=COUNTIF(E5:E24,"Posted")`, 'Planned', `=COUNTIF(E5:E24,"Planned")`],
], [100, 110, 240, 90, 90, 200]);

const shotList = () => sheetFrom('Shot list', [
  [['Shot list', { b: true }]], ['Project · shoot date · location'], [],
  (['Shot', 'Scene', 'What we see', 'Angle', 'Lens', 'Location', 'Done'] as string[]).map((h): Cell => [h, HEAD]),
  ...Array.from({ length: 15 }, (_, i): Cell[] => [String(i + 1), i < 3 ? '1' : '', i === 0 ? 'Wide of the room' : i === 1 ? 'Close-up of hands' : '', i === 0 ? 'Wide' : i === 1 ? 'Close' : '', '', '', '']),
  [], ['Done', `=COUNTIF(G5:G19,"x")`, ['of', { align: 'right' }], `=COUNTA(C5:C19)`],
], [50, 60, 240, 80, 70, 120, 60]);

export const VIEW_TEMPLATES: ViewTemplate[] = [
  { id: 'rca', pack: 'packNetwork', group: 'Network and operations', label: 'Root cause analysis', where: 'Write', hint: 'Impact, timeline, five whys, root cause and actions with owners', make: doc(rca, 'Root cause analysis.pdf') },
  { id: 'mop', pack: 'packNetwork', group: 'Network and operations', label: 'Change plan (MOP)', where: 'Write', hint: 'Risk, pre-checks, numbered steps, checks, rollback and approvals', make: doc(mop, 'Change plan.pdf') },
  { id: 'incident', pack: 'packNetwork', group: 'Network and operations', label: 'Incident notice', where: 'Write', hint: 'For customers: what happened, who is affected, what is being done', make: doc(incident, 'Incident notice.pdf') },
  { id: 'site-survey', pack: 'packNetwork', group: 'Network and operations', label: 'Site survey', where: 'Write', hint: 'Power, rack space, grounding, cooling and cable entry checklist', make: doc(siteSurvey, 'Site survey.pdf') },
  { id: 'test-plan', pack: 'packNetwork', group: 'Network and operations', label: 'Acceptance test plan', where: 'Write', hint: 'Tests with steps, expected results, pass or fail, and sign-off', make: doc(testPlan, 'Acceptance test plan.pdf') },
  { id: 'maintenance', pack: 'packNetwork', group: 'Network and operations', label: 'Maintenance notice', where: 'Write', hint: 'For customers: when, what changes, what they may notice, who to call', make: doc(maintenance, 'Maintenance notice.pdf') },
  { id: 'inventory', pack: 'packNetwork', group: 'Network and operations', label: 'Equipment inventory', where: 'Sheets', hint: 'Device, model, serial, software and site; flags support that ends soon', make: inventory },
  { id: 'ip-plan', pack: 'packNetwork', group: 'Network and operations', label: 'IP address plan', where: 'Sheets', hint: 'Subnets, VLANs and gateways; addresses and free counts work out', make: ipPlan },
  { id: 'design-doc', pack: 'packDev', group: 'Software', label: 'Design document', where: 'Write', hint: 'Context, goals, proposal, alternatives, risks and rollout', make: doc(designDoc, 'Design document.pdf') },
  { id: 'adr', pack: 'packDev', group: 'Software', label: 'Decision record', where: 'Write', hint: 'Context, the decision, options weighed and what follows', make: doc(adr, 'Decision record.pdf') },
  { id: 'bug-report', pack: 'packDev', group: 'Software', label: 'Bug report', where: 'Write', hint: 'Steps to reproduce, expected and actual, environment and logs', make: doc(bugReport, 'Bug report.pdf') },
  { id: 'release-notes', pack: 'packDev', group: 'Software', label: 'Release notes', where: 'Write', hint: 'New, better, fixed and known issues', make: doc(releaseNotes, 'Release notes.pdf') },
  { id: 'runbook', pack: 'packDev', group: 'Software', label: 'Runbook', where: 'Write', hint: 'When to use it, checks, fix steps and who to call', make: doc(runbook, 'Runbook.pdf') },
  { id: 'proposal', pack: 'packOffice', group: 'Office', label: 'Proposal', where: 'Write', hint: 'The need, what you offer, scope, timeline and price', make: doc(proposal, 'Proposal.pdf') },
  { id: 'agenda', pack: 'packOffice', group: 'Office', label: 'Meeting agenda', where: 'Write', hint: 'Goal, timed topics with leads and outcomes', make: doc(agenda, 'Agenda.pdf') },
  { id: 'sop', pack: 'packOffice', group: 'Office', label: 'Standard procedure (SOP)', where: 'Write', hint: 'Purpose, scope, roles, numbered steps and change history', make: doc(sop, 'Procedure.pdf') },
  { id: 'press-release', pack: 'packOffice', group: 'Office', label: 'Press release', where: 'Write', hint: 'Headline, the five Ws, a quote and a media contact', make: doc(pressRelease, 'Press release.pdf') },
  { id: 'job-description', pack: 'packOffice', group: 'Office', label: 'Job description', where: 'Write', hint: 'The role, what they do, what they bring and how to apply', make: doc(jobDescription, 'Job description.pdf') },
  { id: 'pnl', pack: 'packFinance', group: 'Money', label: 'Profit and loss', where: 'Sheets', hint: 'Income and costs by month; totals and profit work out', make: pnl },
  { id: 'loan', pack: 'packFinance', group: 'Money', label: 'Loan schedule', where: 'Sheets', hint: 'Payment, interest and balance each month from amount, rate and years', make: loan },
  { id: 'invoice-tracker', pack: 'packFinance', group: 'Money', label: 'Invoice tracker', where: 'Sheets', hint: 'Due dates, paid or overdue, and what you are owed', make: invoiceTracker },
  { id: 'mcq', pack: 'packResearch', group: 'Study and research', label: 'Multiple-choice test', where: 'Write', hint: 'Ten questions with A–D options and an answer key page', make: doc(mcq, 'Multiple-choice test.pdf') },
  { id: 'lab-report', pack: 'packResearch', group: 'Study and research', label: 'Lab report', where: 'Write', hint: 'Aim, hypothesis, method, results table and conclusion', make: doc(labReport, 'Lab report.pdf') },
  { id: 'paper', pack: 'packResearch', group: 'Study and research', label: 'Research paper', where: 'Write', hint: 'Abstract, introduction, methods, results, discussion, references', make: doc(paper, 'Research paper.pdf') },
  { id: 'essay', pack: 'packResearch', group: 'Study and research', label: 'Essay outline', where: 'Write', hint: 'Thesis, three body paragraphs, counter-argument, conclusion', make: doc(essay, 'Essay outline.pdf') },
  { id: 'video-script', pack: 'packMedia', group: 'Media', label: 'Video script', where: 'Write', hint: 'Time, on screen and voice in columns, with a hook and a close', make: doc(videoScript, 'Video script.pdf') },
  { id: 'content-calendar', pack: 'packMedia', group: 'Media', label: 'Content calendar', where: 'Sheets', hint: 'Date, platform, topic, format and status, with counts', make: contentCalendar },
  { id: 'shot-list', pack: 'packMedia', group: 'Media', label: 'Shot list', where: 'Sheets', hint: 'Shots by scene with angle, lens, place and a done count', make: shotList },
  ...DECK_TEMPLATES.map(t => ({ ...t, where: 'Slides' as const })),
  ...DIAGRAMS.filter(d => d.pack).map(d => ({ id: `dg-${d.id}`, pack: d.pack!, group: GROUP[d.pack!] ?? 'Diagrams', label: d.label, where: 'Draw' as const, hint: d.hint, make: () => openDiagram(d.id, d.label) })),
];
