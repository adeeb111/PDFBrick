// @vitest-environment happy-dom
// Ask, third round: what a plan is made of and which files it is for, words to write that end where the sentence goes
// on, quoted words nobody can see on the page, and answers kept by the person.
import { afterAll, describe, expect, it, beforeEach, vi } from 'vitest';
const app = vi.hoisted(() => ({ state: { activeDoc: null as string | null, workspace: 'home', atStart: false, currentPage: 0, prefs: { aiMode: 'offline', aiModel: '' } as Record<string, string>, search: { query: '', hits: [] } }, docs: [] as { id: string; name: string }[] }));
vi.mock('../src/app/state', () => ({ renderer: {}, state: app.state, controller: { list: () => app.docs, current: () => ({ id: 'r', bytes: new Uint8Array(5), pageCount: 1 }), get: () => ({}), setLowMemory: () => {} }, refresh: () => {}, onRefresh: () => {} }));
import { understand, watermarkText, wordsOf, nameSaid, propertySaid } from '../src/agent/understand';
import { namedOpen, planBefore, openFor, openCite, namesAnother, namesOthers, type OpenFile } from '../src/agent/plan-files';
import { blankAt, markUnseen, unseenIn, withoutInk, type PageLook, type Pixels } from '../src/agent/seen';
import { notEnglish } from '../src/agent/lang';
import type { Msg, Reply } from '../src/agent/chat';
import { tokens } from '../src/agent/words';

type Plan = Extract<Reply, { kind: 'plan' }>;
const plan = (steps: Plan['steps'], over: Partial<Plan> = {}): Plan => ({ kind: 'plan', name: 'Flow', asked: '', steps, labels: [], files: [], attached: false, questions: [], notes: [], fixed: [], ...over });
const chat = (p: Plan, at: number, over: Partial<Msg> = {}): Msg[] => [{ id: 'a', who: 'me', text: 'x', at }, { id: 'b', who: 'pb', reply: p, at, ...over }, { id: 'c', who: 'me', text: 'y', at }];
const KEEP = [{ step: 'pages', params: { which: '1-2' } }] as Plan['steps'];
const FLOW = [{ step: 'watermark', params: { text: 'DRAFT' } }, { step: 'compress', params: { level: 'medium' } }] as Plan['steps'];
const ids = async (q: string, last?: Plan['steps']) => (await understand(q, { last })).steps.map(s => s.step);

describe('a plan goes on from the one before only when that is plain', () => {
  const o = { now: 1_000_000, newFiles: false, open: [] as OpenFile[], front: null };
  it('is the last thing said, recent, not run, with no new files', () => {
    const p = plan(KEEP);
    expect(planBefore(chat(p, 999_000), o)?.plan).toBe(p);
    expect(planBefore(chat(p, 999_000), { ...o, newFiles: true })).toBeNull();
    expect(planBefore(chat(p, 999_000, { ran: true }), o)).toBeNull();
    expect(planBefore(chat(p, 0), { ...o, now: 3 * 86_400_000 })).toBeNull();
    const other = chat(p, 999_000); other.splice(2, 0, { id: 'd', who: 'pb', reply: { kind: 'say', text: 'Hi' }, at: 999_500 });
    expect(planBefore(other, o)).toBeNull();
  });
  it('is not carried to another open file', () => {
    const open = [{ id: '1', name: 'Lease.pdf' }, { id: '2', name: 'Plan.pdf' }], p = plan(KEEP, { files: [openCite(open[0])] });
    expect(planBefore(chat(p, 999_000), { ...o, open, front: '1' })?.plan).toBe(p);
    expect(planBefore(chat(p, 999_000), { ...o, open, front: '2' })).toBeNull();
    expect(planBefore(chat(p, 999_000), { ...o, open: [open[1]], front: '2' })).toBeNull();
  });
  it('never keeps a step that throws pages away unless the request goes on from it', async () => {
    expect(await ids('add a watermark saying DRAFT to this file', KEEP)).toEqual(['watermark']);
    expect(await ids('add a watermark', KEEP)).toEqual(['watermark']);
    expect(await ids('make it smaller', KEEP)).toEqual(['compress']);
    expect(await ids('add page numbers', FLOW)).toEqual(['numbers']);
    expect(await ids('remove page 3', FLOW)).toEqual([]);
    expect(await ids('also add page numbers', KEEP)).toContain('pages');
    expect(await ids("don't watermark it, just make it smaller", [{ step: 'numbers', params: {} }])).toEqual(['compress']);
    expect(await ids('without the watermark', FLOW)).toEqual(['compress']);
  });
});

describe('words to write end where the sentence goes on', () => {
  const mark = (s: string) => watermarkText(s, tokens(s).map(t => t.word));
  it('watermark', () => {
    expect(mark('add a watermark saying DRAFT and compress it')).toBe('DRAFT');
    expect(mark('add a watermark saying DRAFT to this file')).toBe('DRAFT');
    expect(mark('add a watermark saying DRAFT on every page')).toBe('DRAFT');
    expect(mark('watermark it with the text Internal in red')).toBe('INTERNAL');
    expect(mark('add a watermark saying "Draft and compress it"')).toBe('DRAFT AND COMPRESS IT');
    expect(mark('add a watermark saying Sales and Marketing')).toBe('SALES AND MARKETING');
    expect(mark('add a watermark saying Do not copy')).toBe('DO NOT COPY');
  });
  it('"and" belongs to the words unless a step really follows', async () => {
    for (const [said, words] of [['Read and sign', 'READ AND SIGN'], ['Name and title', 'NAME AND TITLE'], ['Print and sign here', 'PRINT AND SIGN HERE'], ['Cut and split', 'CUT AND SPLIT'], ['Checked and numbered', 'CHECKED AND NUMBERED'], ['Lock and key', 'LOCK AND KEY'], ['Signed and stamped', 'SIGNED AND STAMPED'], ['Read and do not share', 'READ AND DO NOT SHARE']]) {
      expect(mark(`add a watermark saying ${said}`)).toBe(words);
      expect(await ids(`add a watermark saying ${said}`)).toEqual(['watermark']);
    }
    for (const rest of ['and compress it', 'and rotate the pages', 'and save', 'and save it as a copy', 'and add page numbers', 'and make it smaller', 'and set the title to Lease', 'then password protect it', 'plus page numbers', 'and compres it']) expect(mark(`add a watermark saying Read and sign ${rest}`)).toBe('READ AND SIGN');
    expect(await ids('add a watermark saying Read and sign and compress it')).toEqual(expect.arrayContaining(['watermark', 'compress']));
    expect(nameSaid('combine them, called Name and title')).toBe('Name and title');
  });
  it('asks for the step after it, and nothing the words themselves say', async () => {
    expect(await ids('add a watermark saying DRAFT and compress it')).toEqual(expect.arrayContaining(['watermark', 'compress']));
    expect(await ids('add a watermark saying "Do not compress"')).toEqual(['watermark']);
  });
  it('names, titles and authors', () => {
    expect(nameSaid('combine them, called Receipts 2026 and compress it')).toBe('Receipts 2026');
    expect(nameSaid('combine them, called "Rent and add ons"')).toBe('Rent and add ons');
    expect(propertySaid('set the title to Lease 2026 and add page numbers', 'title')).toBe('Lease 2026');
    expect(wordsOf('Paid on every page')).toBe('Paid');
  });
});

describe('what was said is done, or said not to be', () => {
  const step = async (q: string, id: string) => { const u = await understand(q); return { p: u.steps.find(s => s.step === id)?.params, asks: u.questions.join(' ') }; };
  it('page numbers: the first number and the place', async () => {
    expect((await step('add page numbers starting at 5', 'numbers')).p).toMatchObject({ start: 5 });
    expect((await step('add page numbers at the top right', 'numbers')).p).toMatchObject({ pos: 'tr' });
    expect((await step('add a watermark saying DRAFT and page numbers at the top right', 'numbers')).p).toMatchObject({ pos: 'tr' });
    expect((await step('add a watermark saying DRAFT and page numbers at the top right', 'watermark')).p).toMatchObject({ layout: 'diagonal' });
    expect((await step('add page numbers from page 3', 'numbers')).asks).toMatch(/every page/i);
  });
  it('a watermark colour, and a size Compress cannot aim at', async () => {
    expect((await step('add a watermark saying DRAFT in blue', 'watermark')).p).toMatchObject({ text: 'DRAFT', color: '#2563EB' });
    const c = await step('compress this file to 1 MB', 'compress');
    expect(c.p).toMatchObject({ level: 'medium' }); expect(c.asks).toMatch(/Not part of this plan: a size of 1 MB/);
  });
});

describe('the files a request is for', () => {
  const A = { id: '1', name: 'Lease.pdf' }, B = { id: '2', name: 'Amendment.pdf' }, open = [A, B];
  it('this file, these files, and files by name', () => {
    expect(openFor('compress this file', open, '2')).toEqual([B]);
    expect(openFor('merge these two files', open, '2', true)).toEqual(open);
    expect(openFor('combine lease and amendment', open, '2', true)).toEqual(open);
    expect(openFor('add page numbers to the lease', open, '2')).toEqual([A]);
    expect(openFor('compress it', [A], '1')).toEqual([A]);
  });
  it('a plan before is not added to for another file', () => {
    expect(namesAnother('also number the lease', plan(FLOW, { files: [openCite(B)] }), open)).toBe(true);
    expect(namesAnother('also number the pages', plan(FLOW, { files: [openCite(B)] }), open)).toBe(false);
  });
  it('a short file name counts only when it is said whole, with its ending', () => {
    const a = { id: '3', name: 'a.pdf' }, w = { id: '4', name: 'Watermark.pdf' }, all = [A, a, w];
    expect(namedOpen('make a pdf smaller', all)).toEqual([]);
    expect(namedOpen('add a watermark', all)).toEqual([]);
    expect(namedOpen('compress a.pdf', all)).toEqual([a]);
    expect(namedOpen('compress data.pdf', all)).toEqual([]);
    expect(namedOpen('number the lease', all)).toEqual([A]);
    expect(openFor('add a watermark', all, '1')).toEqual([A]);
  });
  it('leaves files it cannot know alone', () => {
    expect(namesOthers('combine the March invoices')).toBe(true);
    expect(openFor('combine the March invoices', open, '1', true)).toEqual([]);
    expect(openFor('compress this file', [], null)).toEqual([]);
  });
});

describe('words a reader cannot see', () => {
  const W = 200, H = 100;
  const page = (ink: (x: number, y: number) => number): Pixels => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([ink(x, y), ink(x, y), ink(x, y), 255], (y * W + x) * 4); return { data, width: W, height: H }; };
  const px = page((x, y) => (y >= 10 && y < 20 && x % 3 === 0 ? 0 : 255));
  const pieces = [{ text: 'Rent is 900', box: { x: 10, y: 10, w: 80, h: 10 } }, { text: 'Rent is 5', box: { x: 10, y: 50, w: 80, h: 10 } }, { text: 'Fee is 70', box: { x: 400, y: 10, w: 80, h: 10 } }];
  const look = (layer = false): PageLook => ({ pieces: pieces.map(p => ({ ...p, layer })), px, scale: 1 });
  const answer = (path: string, quote: string): Reply => ({ kind: 'answer', text: quote, cites: [{ path, name: 'A.pdf', where: 'Page 1', page: 1, quote }], from: 'files', fixed: [] });
  it('are one flat colour on the page, or off it', () => {
    expect(blankAt(px, pieces[0].box, 1)).toBe(false);
    expect(blankAt(px, pieces[1].box, 1)).toBe(true);
    expect(blankAt(px, pieces[2].box, 1)).toBe(true);
    expect(unseenIn('Rent is 900', pieces, p => blankAt(px, p.box, 1))).toEqual([]);
  });
  it('pale grey is seen, all but white is not', () => {
    const at = (v: number) => blankAt(page((x, y) => (y >= 10 && y < 20 && x % 3 === 0 ? v : 255)), pieces[0].box, 1);
    expect(at(242)).toBe(false); expect(at(252)).toBe(true);
  });
  it('words without ink are told from white ones by where each text starts, turned pages too', async () => {
    const { PDFDocument, StandardFonts, PDFOperator, PDFOperatorNames, PDFNumber, degrees, rgb } = await import('pdf-lib'), { textStarts } = await import('../src/agent/text-starts');
    for (const turn of [0, 90]) {
      const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([400, 300]);
      const mode = (n: number) => p.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextRenderingMode, [PDFNumber.of(n)]));
      mode(3); p.drawText('layer words', { x: 50, y: 200, size: 12, font: f }); mode(0);
      p.drawText('white words', { x: 50, y: 100, size: 12, font: f, color: rgb(1, 1, 1) });
      p.setRotation(degrees(turn));
      const starts = textStarts(d, p), box = (y: number) => (turn ? { x: y - 2, y: 50, w: 12, h: 60 } : { x: 50, y: 300 - y - 10, w: 60, h: 12 });
      expect(starts).toHaveLength(2);
      expect(withoutInk(box(200), starts)).toBe(true);
      expect(withoutInk(box(100), starts)).toBe(false);
    }
  });
  it('are marked on the source, whatever the file is called there', async () => {
    for (const path of ['open:A.pdf', 'tab:1', 'C:/x/A.pdf']) {
      const r = answer(path, 'Fee is 70') as Extract<Reply, { kind: 'answer' }>;
      expect(await markUnseen(r, async () => look())).toBe(1); expect(r.cites[0].hidden).toBe('unseen');
    }
    expect(await markUnseen(answer('tab:1', 'Rent is 900'), async () => look())).toBe(0);
  });
  it('the search layer of a scan is not such text', async () => {
    expect(await markUnseen(answer('tab:1', 'Fee is 70'), async () => look(true))).toBe(0);
  });
});

describe('an answer kept by the person', () => {
  beforeEach(() => localStorage.clear());
  it('is given for the same question about the same file only', async () => {
    const { pin, pinnedFor, answersAgain } = await import('../src/agent/memory');
    pin({ q: 'What is the deposit?', text: '900', cites: [], at: 1, on: 'Lease.pdf:10' });
    expect(pinnedFor('what is the deposit', 'Lease.pdf:10')?.text).toBe('900');
    expect(pinnedFor('what is the deposit', 'Lease.pdf:11')).toBeNull();
    expect(pinnedFor('what is the rent', 'Lease.pdf:10')).toBeNull();
    expect(answersAgain('and the deposit?')).toBe(false);
  });
});

describe('Find and other languages', () => {
  it('Find in the open file is run when the engine asks for it', async () => {
    const { remoteFrom } = await import('../src/mindbot/remote'), hit = [{ k: 0, page: 1, before: '', match: 'rent', after: '' }];
    const looked: string[] = [], r = remoteFrom({ docs: async () => [], attached: [], model: false, findHere: async q => { looked.push(q); return hit; } });
    expect(await r.findHere('rent')).toEqual(hit); expect(looked).toEqual(['rent']);
    expect((await import('node:fs')).readFileSync('src/mindbot/client.ts', 'utf8')).not.toContain('hits ?? new Map()');
  });
  it('knows a question that is not English', () => {
    expect(notEnglish('Quel est le montant du loyer ?')).toBe(true);
    expect(notEnglish('¿Cuánto es el alquiler?')).toBe(true);
    expect(notEnglish('كم الإيجار؟')).toBe(true);
    expect(notEnglish('What is the rent in the lease?')).toBe(false);
    expect(notEnglish('who signed en route to La Paz')).toBe(false);
  });
});

describe('in the chat window', () => {
  const A = { id: '1', name: 'Lease.pdf' }, B = { id: '2', name: 'Amendment.pdf' }, ASKS = 'Which files? Attach them with +, or name them (for example "the March invoices").';
  it('a plan for the open file says so, can be run, and names what came from before', async () => {
    const { readyPlan } = await import('../src/agent/chat-ui');
    const p = plan([{ step: 'compress', params: {} }] as Plan['steps'], { questions: [ASKS] });
    await readyPlan(p, 'compress this file', { open: [A, B], front: '2', last: null, attached: false });
    expect(p.files.map(f => [f.path, f.name])).toEqual([['tab:2', 'Amendment.pdf']]);
    expect(p.questions).toEqual([]); expect(p.before).toBeUndefined();
    const last = { id: 'b', plan: plan(KEEP, { attached: true }) }, on = plan([...KEEP, { step: 'numbers', params: {} }] as Plan['steps']);
    expect(await readyPlan(on, 'also add page numbers', { open: [], front: null, last, attached: false })).toMatchObject({ from: 'b' });
    expect(on.before).toHaveLength(1); expect(on.before![0]).toContain('1-2');
  });
  it('a source is tied to the file it was read from', async () => {
    const { tieToTabs } = await import('../src/agent/chat-ui');
    const r: Reply = { kind: 'answer', text: 'x', cites: [{ path: 'open:Lease.pdf', name: 'Lease.pdf', where: 'Page 1', page: 1 }], from: 'files', fixed: [] };
    tieToTabs(r, { open: [A, B], front: '1' });
    expect(r.cites[0].path).toBe('tab:1');
  });
  it('a reply from before PDFBrick was started again finds its file by name', async () => {
    const { tabNow } = await import('../src/agent/chat-ui');
    expect(tabNow('1', 'Amendment.pdf', 0, [A, B])).toBe('2');
    expect(tabNow('1', 'Gone.pdf', 0, [A, B])).toBeNull();
    expect(tabNow('1', 'Renamed.pdf', Date.now(), [A, B])).toBe('1');
  });
  it('"remove page 3" offers the tool that does it', async () => {
    const { createEngine } = await import('../src/mindbot/engine'), { remoteFrom, askFrom } = await import('../src/mindbot/remote');
    const src = { docs: async () => [], attached: [], model: false, tools: async () => [{ id: 'delete-pages', label: 'Remove pages', about: '' }] };
    const { reply } = await createEngine(remoteFrom(src as never)).respond(askFrom('remove page 3', src as never));
    expect(reply).toMatchObject({ kind: 'tools', tools: [{ id: 'delete-pages' }] });
  }, 60_000);
  it('keeps a half typed question, and a press brings a covered panel to the front', async () => {
    const C = await import('../src/agent/chat-ui'), box = () => document.querySelector<HTMLInputElement>('.askpanel [data-say]')!;
    const S = await import('../src/ai/switch'); await S.setAiSwitch('ask');
    const wait = () => new Promise(r => setTimeout(r, 60));
    C.openChat(); await wait(); box().value = 'half typed';
    const panel = document.querySelector<HTMLElement>('.askpanel')!; panel.style.visibility = 'hidden';
    document.body.append(document.createElement('main'));
    C.toggleChat(); expect(panel.classList.contains('open')).toBe(true); expect(document.body.lastElementChild).toBe(panel);
    panel.style.visibility = '';
    C.toggleChat(); await wait(); expect(document.querySelector('.askpanel.open')).toBeNull();
    C.openChat(); await wait(); expect(box().value).toBe('half typed');
  }, 60_000);
  afterAll(async () => { await new Promise(r => setTimeout(r, 500)); });
});

it('an answer pinned for a file is not given for another of the same name and size; one kept before still is', async () => {
  const { pin, pinnedFor, pinnedAny } = await import('../src/agent/memory');
  pin({ q: 'what is the parking fee', text: '40', cites: [], at: 1, on: 'Plan.pdf:10#aa' });
  expect(pinnedFor('what is the parking fee', 'Plan.pdf:10#aa')?.text).toBe('40');
  expect(pinnedFor('what is the parking fee', 'Plan.pdf:10#bb')).toBeNull();
  pin({ q: 'what is the storage fee', text: '12', cites: [], at: 2, on: 'Plan.pdf:10' });
  expect(pinnedFor('what is the storage fee', 'Plan.pdf:10#bb')?.text).toBe('12');
  expect(pinnedFor('what is the storage fee', 'Plan.pdf:100#bb')).toBeNull();
  expect(pinnedAny('what is the storage fee')).toBe(true); expect(pinnedAny('what is the garden fee')).toBe(false);
});
