// A file's text and facts, as Terminal commands: `text` (a file's text page by page, Word, Excel and PowerPoint too, a
// scan said to be one) and the facts `info` gives of a PDF (pages, sizes, locked, signed, form fields, links,
// attachments, words, scans). The text is read by the reader Ask's index uses (search/folders), so a page reads the
// same here, in Ask and for an AI agent. Nothing here writes a file.
import { ShError, type Shell, type Def } from './sh';

const ext = (p: string) => (/\.([a-z0-9]+)$/i.exec(p)?.[1] ?? '').toLowerCase();
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** "2-5", "1,3,7-9" as page numbers (1-based), within the file's pages. */
export function pagesOf(spec: unknown, total: number): number[] {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  if (spec === undefined || spec === null || spec === '') return all;
  const out = new Set<number>();
  for (const part of String(spec).split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)?\s*)?$/.exec(part);
    if (!m) throw new ShError(`pages: "${part.trim()}" is not a page or a range such as 2-5`);
    const a = +m[1], b = m[2] ? +m[2] : part.includes('-') ? total : a;
    for (let p = Math.max(1, a); p <= Math.min(total, b); p++) out.add(p);
  }
  return [...out].sort((x, y) => x - y);
}
/** A file's text, page by page: a PDF by the index's reader (its lines kept), any other file as the index reads it. */
export async function textFrom(path: string, bytes: Uint8Array): Promise<{ pages: { page: number; text: string }[]; total: number; pdf: boolean }> {
  const F = await import('../search/folders');
  if (ext(path) === 'pdf') {
    const units = await F.pdfUnits(`terminal:${path}`, bytes), total = units.pages ?? units.length;
    const by = new Map(units.filter(u => u.page).map(u => [u.page!, u.text]));
    return { pages: Array.from({ length: total }, (_, i) => ({ page: i + 1, text: by.get(i + 1) ?? '' })), total, pdf: true };
  }
  const units = await F.unitsOf(path, bytes, 20_000);
  return { pages: units.map((u, i) => ({ page: u.page ?? i + 1, text: `${u.where && !/^page \d+$/i.test(u.where) ? `## ${u.where}\n` : ''}${u.text}` })), total: units.length, pdf: false };
}
/** Files that are not text on disk but that the index reads (Word, Excel, PowerPoint, mail, books). */
export const READ_AS_TEXT = /\.(docx|xlsx|xlsm|pptx|eml|epub|odt|ods|odp)$/i;
/** Such a file's text, a page (or sheet, or slide) after another, a form feed between them, as cat shows a PDF. */
export async function officeText(name: string, bytes: Uint8Array): Promise<string> { return (await textFrom(name, bytes)).pages.map(p => p.text.replace(/\s+$/, '') + '\n').join('\f'); }
/** A line of a page that looks like a table row (cells two spaces or a tab apart) as a Markdown row. */
const rowOf = (l: string) => { const cells = l.trim().split(/\s{2,}|\t/); return cells.length >= 3 ? `| ${cells.join(' | ')} |` : l; };

export interface PdfFacts { file: string; bytes: number; pages: number; sizes: string[]; title?: string; author?: string; subject?: string; created?: string; modified?: string; encrypted: boolean; signed: boolean; fields: { name: string; type: string; value?: string }[]; links: number; attachments: number; words?: number; scans: number[] }
/** A PDF's facts, from its bytes: `info`, and Ask's facts of a named file (Host.fileFacts). */
export async function pdfFacts(file: string, bytes: Uint8Array): Promise<{ text: string; data: PdfFacts }> {
  const { PDFDocument, PDFName, PDFDict, PDFArray } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const encrypted = doc.isEncrypted, pages = doc.getPageCount();
  const inch = (n: number) => Math.round(n / 72 * 100) / 100;
  const { shownSizeSafe } = await import('../core/page-size');
  /* (the size a page shows at: its crop box, turned) */
  const sizes = [...new Set(doc.getPages().map(p => { const { w, h } = shownSizeSafe(p); return `${inch(w)} × ${inch(h)} in`; }))];
  let links = 0;
  for (const p of doc.getPages()) { const an = p.node.lookup(PDFName.of('Annots')); if (an instanceof PDFArray) for (let i = 0; i < an.size(); i++) { const d = an.lookup(i); if (d instanceof PDFDict && d.lookup(PDFName.of('Subtype'))?.toString() === '/Link') links++; } }
  let fields: { name: string; type: string; value?: string }[] = [], signed = false;
  try {
    fields = doc.getForm().getFields().map(f => {
      const type = f.constructor.name.replace(/^PDF/, '').toLowerCase();
      if (type === 'signature') { const v = f.acroField.dict.lookup(PDFName.of('V')); if (v) signed = true; }
      const g = f as unknown as { getText?: () => string | undefined; isChecked?: () => boolean; getSelected?: () => string[] };
      const value = g.getText?.() ?? (g.isChecked ? String(g.isChecked()) : g.getSelected?.().join(', '));
      return { name: f.getName(), type, ...(value ? { value } : {}) };
    });
  } catch { /* no form */ }
  const names = doc.catalog.lookup(PDFName.of('Names')), ef = names instanceof PDFDict ? names.lookup(PDFName.of('EmbeddedFiles')) : undefined;
  const attachments = ef instanceof PDFDict ? ((ef.lookup(PDFName.of('Names')) as { size(): number } | undefined)?.size() ?? 0) / 2 : 0;
  const t = await textFrom(file, bytes).catch(() => null), scans = t ? t.pages.filter(p => !p.text.trim()).map(p => p.page) : [];
  const words = t ? t.pages.reduce((n, p) => n + (p.text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0), 0) : undefined;
  const day = (d?: Date) => (d ? d.toISOString().slice(0, 10) : undefined);
  const data: PdfFacts = { file, bytes: bytes.length, pages, sizes, title: doc.getTitle() || undefined, author: doc.getAuthor() || undefined, subject: doc.getSubject() || undefined, created: day(doc.getCreationDate()), modified: day(doc.getModificationDate()), encrypted, signed, fields, links, attachments, ...(words !== undefined ? { words } : {}), scans };
  const text = [`${base(file)}: ${pages} page${pages === 1 ? '' : 's'}, ${(bytes.length / 1024).toFixed(0)} KB, ${sizes.join('; ')}.`, data.title ? `Title: ${data.title}.` : '', data.author ? `Author: ${data.author}.` : '', encrypted ? 'Locked (encrypted).' : '', signed ? 'Signed.' : 'Not signed.', fields.length ? `A form with ${fields.length} field${fields.length === 1 ? '' : 's'}.` : '', links ? `${links} link${links === 1 ? '' : 's'}.` : '', attachments ? `${attachments} attachment${attachments === 1 ? '' : 's'}.` : '', words !== undefined ? `${words} words.` : '', scans.length ? `No text on page${scans.length === 1 ? '' : 's'} ${scans.join(', ')} (scans: ocr makes them searchable).` : ''].filter(Boolean).join(' ');
  return { text, data };
}

/** A file's own bytes in the Terminal: an open file (/files) or one in a folder (/mnt). */
export async function bytesAt(sh: Shell, word: string): Promise<{ path: string; bytes: Uint8Array }> {
  const p = sh.path(word);
  const b = await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p);
  if (!b) throw new ShError(`${word}: no such file${sh.places ? ' in the agents\' folders (ls /mnt lists them)' : ' (an open file in /files, or one in a mounted folder in /mnt)'}`);
  return { path: p, bytes: b };
}

/** The files of the index (the folders Ask reads), newest first, by words in their names and by type: `search`, and
 *  an agent's list_files (the door keeps those to the agents' folders). */
export async function indexedFiles(o: { words?: string; type?: string; limit: number; from?: string; kind?: string }): Promise<{ name: string; path: string; type: string; size?: number; modified?: number; pages?: number; text?: boolean; kind?: string; from?: string; date?: string; due?: string; amount?: number }[]> {
  const F = await import('../search/folders'), words = (o.words ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  /* (by sender or kind: as Your files sorts them, the sender as read or as the person set it) */
  const sorted = o.from || o.kind ? new Map((await (await import('../library/files')).sortedFiles()).map(f => [f.e.path, f.s] as const)) : null;
  const from = (o.from ?? '').toLowerCase().trim(), kind = (o.kind ?? '').toLowerCase().trim();
  const fits = (path: string) => { if (!sorted) return true; const s = sorted.get(path); if (!s) return false; return (!from || (s.facts.party ?? '').toLowerCase().includes(from)) && (!kind || s.cat === kind); };
  const more = (path: string) => { const s = sorted?.get(path); return s ? { kind: s.cat, ...(s.facts.party ? { from: s.facts.party } : {}), ...(s.facts.date ? { date: s.facts.date } : {}), ...(s.facts.due ? { due: s.facts.due } : {}), ...(s.facts.amount !== undefined ? { amount: s.facts.amount } : {}) } : {}; };
  return (await F.indexed())
    .filter(e => (!o.type || ext(e.path) === o.type) && words.every(w => e.name.toLowerCase().includes(w)) && fits(e.path))
    .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0))
    .slice(0, o.limit * 4)
    .map(e => { const x = e as unknown as { pages?: number; units?: { text: string }[] }; return { name: e.name, path: e.path.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, ''), type: ext(e.path), size: e.size, modified: e.modified, ...(x.pages ? { pages: x.pages } : {}), ...(x.units ? { text: x.units.some(u => u.text.trim()) } : {}), ...more(e.path) }; });
}

const MAX = 200_000;
/** The words and the file named by them, for a command that reads one file and may take --json. */
async function oneFile(a: string[], sh: Shell, usage: string) {
  const json = a.includes('--json'), opt = new Map<string, string>(), w: string[] = [];
  for (let i = 0; i < a.length; i++) { const m = /^--([a-z]+)(?:=(.*))?$/.exec(a[i]); if (m && m[1] !== 'json') opt.set(m[1], m[2] ?? a[++i] ?? ''); else if (a[i] !== '--json') w.push(a[i]); }
  if (w.length !== 1) throw new ShError(`name one file: ${usage}`);
  return { json, opt, ...(await bytesAt(sh, w[0])) };
}
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function registerFileCommands(def: Def) {
  /* Inspect's checks, as commands: each runs the engine its view runs, on the file's bytes */
  def('preflight', 'preflight FILE [--profile print|archive|screen] [--json]', 'Inspect\'s Preflight: whether a PDF is ready to print, archive or show on screen; each check ok, info, warn or fail, with its pages (exit 1 when one fails).', async (a, io, sh) => {
    const f = await oneFile(a, sh, 'preflight /mnt/Docs/a.pdf --profile print'), profile = (f.opt.get('profile') ?? 'print') as 'print' | 'archive' | 'screen';
    if (!['print', 'archive', 'screen'].includes(profile)) throw new ShError('--profile is print, archive or screen');
    const r = await (await import('../inspect/preflight')).preflight(f.bytes, profile), failed = r.checks.some(c => c.level === 'fail');
    const bad = r.checks.filter(c => c.level === 'fail');
    io.out(f.json ? JSON.stringify({ file: f.path, profile, ...r, verdict: bad.length ? `${base(f.path)} is not ready for ${profile}: ${bad.map(c => c.id).join(', ')}` : `${base(f.path)} is ready for ${profile}`, level: bad.length ? 'bad' : 'ok' }) + '\n' : `${base(f.path)}: ${r.pages} pages, for ${profile}\n${r.checks.map(c => `  ${c.level.padEnd(5)} ${c.id}${c.pages.length ? ` (pages ${c.pages.slice(0, 12).join(', ')}${c.pages.length > 12 ? '…' : ''})` : ''}`).join('\n')}\n`);
    return failed ? 1 : 0;
  });
  def('fonts', 'fonts FILE [--json]', 'The fonts a PDF uses: whether each is embedded, a subset or one of the standard 14 (a font not embedded shows as a stand-in elsewhere).', async (a, io, sh) => {
    const f = await oneFile(a, sh, 'fonts /mnt/Docs/a.pdf'), m = await (await import('../inspect/font-doctor')).fontsOf(f.bytes);
    const list = [...m].map(([name, x]) => ({ name, ...x }));
    io.out(f.json ? list.map(x => JSON.stringify(x)).join('\n') + (list.length ? '\n' : '') : list.length ? list.map(x => `  ${x.name.padEnd(32)}${x.kind}${x.embedded ? (x.subset ? ', embedded (subset)' : ', embedded') : x.standard ? ', standard 14' : ', NOT embedded'}`).join('\n') + '\n' : 'no fonts: the pages have no text (scans or pictures)\n');
    return 0;
  });
  def('size', 'size FILE [--json]', 'What takes the room in a PDF: pictures, fonts, page content, forms, attachments, earlier versions… and the biggest pictures with what Compress would save.', async (a, io, sh) => {
    const f = await oneFile(a, sh, 'size /mnt/Docs/a.pdf'), r = await (await import('../inspect/size')).sizeOfFile(f.bytes);
    if (f.json) { io.out(JSON.stringify({ file: f.path, ...r }) + '\n'); return 0; }
    io.out(`${base(f.path)}: ${kb(r.total)}${r.locked ? ' (locked: measured, not changed)' : ''}\n${Object.entries(r.parts).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).map(([k, n]) => `  ${k.padEnd(12)}${kb(n).padStart(9)}`).join('\n')}\n${r.pictures.slice(0, 5).map(p => `  picture ${p.w}×${p.h} ${kb(p.bytes)} on page ${p.pages.join(', ')}${p.saves ? `, Compress saves about ${kb(p.saves)}` : ''}`).join('\n')}${r.pictures.length ? '\n' : ''}`);
    return 0;
  });
  def('detective', 'detective FILE [--json]', 'Inspect\'s Detective: what a PDF hides or does (scripts, links, hidden text, attachments, earlier versions, metadata), each finding with its level.', async (a, io, sh) => {
    const f = await oneFile(a, sh, 'detective /mnt/Docs/a.pdf');
    const { renderer } = await import('../app/state'), r = await (await import('../inspect/detective')).investigate(f.bytes, renderer);
    io.out(f.json ? JSON.stringify({ file: f.path, sections: r }) + '\n' : r.map(x => `${x.title}\n${x.findings.map(g => `  ${g.level.padEnd(5)} ${g.title}${g.detail ? `: ${g.detail}` : ''}`).join('\n') || '  nothing found'}`).join('\n') + '\n');
    return 0;
  });
  def('search', 'search [WORDS…] [--from SENDER] [--kind invoice|receipt|statement|contract|letter|…] [--type pdf] [--limit N] [--json]', 'Finds files in the folders Ask reads (the index), newest first: by words in their names, by who they are from (--from, as Your files reads the sender) and by kind (--kind, as Your files sorts them); with nothing given, the newest (--json: one line each: name, path, type, size, modified, pages, and kind, from, date, due and amount when known).', async (a, io, sh) => {
    const json = a.includes('--json'), words: string[] = [], opt = new Map<string, string>();
    for (let i = 0; i < a.length; i++) { const m = /^--(type|limit|from|kind)(?:=(.*))?$/.exec(a[i]); if (m) opt.set(m[1], m[2] ?? a[++i] ?? ''); else if (a[i] !== '--json') words.push(a[i]); }
    const limit = Math.min(500, Math.max(1, Number(opt.get('limit')) || 50));
    let list = await indexedFiles({ words: words.join(' '), type: opt.get('type')?.replace(/^\./, '').toLowerCase(), limit: opt.has('from') || opt.has('kind') ? 100_000 : limit, from: opt.get('from'), kind: opt.get('kind') });
    /* (a shell with no window sees only its own folders, by their /mnt names) */
    if (sh.places) list = list.flatMap(f => { const m = sh.places!.mntOf?.(f.path); return m ? [{ ...f, path: m }] : []; });
    list = list.slice(0, limit);
    for (const f of list) io.out(json ? JSON.stringify(f) + '\n' : `${f.path}${f.pages ? `  (${f.pages} page${f.pages === 1 ? '' : 's'})` : ''}\n`);
    if (!list.length && !json) io.err('no file found (the index holds the folders Ask reads; status says whether it is still reading)\n');
    return list.length ? 0 : 1;
  });
  def('ask', 'ask "QUESTION" [--json]', 'Asks MindBot (Ask) in plain words about the files in the folders Ask reads (a shell with no window: only its own folders): the answer, then each source as file, page and quoted line; known false when the files don\'t say.', async (a, io, sh) => {
    const json = a.includes('--json'), q = a.filter(x => x !== '--json').join(' ').trim();
    if (!q) throw new ShError('write the question, for example ask "when is invoice 7731 due"');
    if (q.length > 1000) throw new ShError('the question is too long (1,000 characters at most)');
    const folders = sh.places ? sh.places.roots?.() ?? [] : (await (await import('../search/folders')).indexFolders()).folders;
    const [{ agentAsk }, { askResult }] = await Promise.all([import('../agent/chat-ui'), import('mindbot/agents')]);
    const r = askResult(await agentAsk(q, folders) as never);
    io.out(json ? JSON.stringify(r.data) + '\n' : `${r.text}\n`);
    return 0;
  });
  def('status', 'status [--json]', 'Whether the index of the folders Ask reads is ready or still reading (and how far), and how many files it holds.', async (a, io, sh) => {
    const F = await import('../search/folders'), p = F.indexProgress();
    let files = await F.indexed();
    if (sh.places) files = files.filter(f => sh.places!.mntOf?.(f.path.replace(/^\\\\\?\\(UNC\\)?/i, (_x, unc) => unc ? '\\\\' : '')));
    const s = { ready: !p, reading: p ? { done: p.done, total: p.total } : null, files: files.length };
    io.out(a.includes('--json') ? JSON.stringify(s) + '\n' : `${s.ready ? 'ready' : `still reading: ${p!.done} of ${p!.total}`}; ${s.files} file${s.files === 1 ? '' : 's'} in the index\n`);
    return 0;
  });
  /* (one compare: Your files' lineage (library/lineage.ts changes), what changed between two versions, lines and the
     numbers that moved, money first; the same for the person, Ask and the agents) */
  def('compare', 'compare OLD NEW [--most N] [--json]', 'What changed between two files\' text, as Your files\' History shows it: lines changed (and the numbers that moved, money first), added and taken out; the exit code is 1 when they differ (--json: same, changes with kind, from, to and nums, and a verdict).', async (a, io, sh) => {
    const json = a.includes('--json'), mi = a.indexOf('--most'), most = mi >= 0 ? Math.max(1, Math.min(500, Number(a[mi + 1]) || 60)) : 60, w = a.filter((x, k) => x !== '--json' && k !== mi && (mi < 0 || k !== mi + 1));
    if (w.length !== 2) throw new ShError('name two files, for example compare /mnt/Docs/v1.pdf /mnt/Docs/v2.pdf');
    const [f, g] = await Promise.all(w.map(x => bytesAt(sh, x)));
    const [x, y, { changes }] = await Promise.all([textFrom(f.path, f.bytes), textFrom(g.path, g.bytes), import('../library/lineage')]);
    const all = (t: typeof x) => t.pages.map(p => p.text).join('\n'), list = changes(all(x), all(y), most), same = !list.length && x.total === y.total;
    const verdict = same ? 'the same text' : `${list.length} change${list.length === 1 ? '' : 's'}${x.total !== y.total ? `; ${x.total} and ${y.total} pages` : ''}`;
    if (json) { io.out(JSON.stringify({ first: f.path, second: g.path, same, pagesFirst: x.total, pagesSecond: y.total, changes: list, verdict, level: 'fine' }) + '\n'); return same ? 0 : 1; }
    io.out(`${x.total !== y.total ? `Pages: ${x.total} and ${y.total}.\n` : ''}${list.length ? list.map(c => c.kind === 'changed' ? `~ ${c.from}\n  ${c.to}${c.nums?.length ? `  (${c.nums.map(([p, q]) => `${p} → ${q}`).join(', ')})` : ''}` : c.kind === 'added' ? `+ ${c.to}` : `- ${c.from}`).join('\n') : `No differences in their text (${x.total} and ${y.total} pages).`}\n`);
    return same ? 0 : 1;
  });
  def('versions', 'versions FILE [--json]', 'A document\'s history, as Your files\' History shows it: its versions oldest first, what changed at each step (the numbers that moved, money first), and the other documents from the same sender (a file in the folders Ask reads).', async (a, io, sh) => {
    const json = a.includes('--json'), w = a.filter(x => x !== '--json');
    if (w.length !== 1) throw new ShError('name one file, for example versions /mnt/Docs/lease.pdf');
    const p = sh.path(w[0]), m = /^\/mnt\/([^/]+)\/(.+)$/.exec(p), place = m ? (sh.places ? null : (await import('./mounts')).mounts().find(x => x.name === m[1])) : null;
    const root = m ? (sh.places?.roots?.().find(r => sh.places!.mntOf?.(`${r.replace(/[\\/]+$/, '')}\\${m[2]}`) === p) ?? place?.path) : undefined;
    if (!m || !root) throw new ShError(`${w[0]}: name a file in a folder (/mnt/NAME/file)`);
    const full = `${root.replace(/[\\/]+$/, '')}\\${m[2].replace(/\//g, '\\')}`.toLowerCase();
    const [{ sortedFiles }, H, L] = await Promise.all([import('../library/files'), import('../library/history'), import('../library/lineage')]);
    const all = await sortedFiles(), me = all.find(f => f.e.path.replace(/^\\\\\?\\/, '').toLowerCase() === full);
    if (!me) throw new ShError(`${w[0]}: not in the index yet (status says whether it is still reading)`);
    const docs = await H.candidates(me, all), meDoc = docs.find(d => d.f === me)!, { versions, family } = L.lineageOf(meDoc, docs);
    const name = (d: { path: string }) => sh.places?.mntOf?.(d.path) ?? d.path, day = (d: Parameters<typeof L.whenOf>[0]) => new Date(L.whenOf(d)).toISOString().slice(0, 10);
    const steps = versions.slice(1).map((v, i) => ({ from: name(versions[i]), to: name(v), changes: L.changes(versions[i].text, v.text, 20) }));
    if (json) { io.out(JSON.stringify({ file: p, versions: versions.map(v => ({ file: name(v), date: day(v) })), steps, family: family.slice(0, 20).map(d => ({ file: name(d), date: day(d), kind: d.cat })) }) + '\n'); return 0; }
    io.out(`Versions (oldest first):\n${versions.map(v => `  ${day(v)}  ${name(v)}`).join('\n')}\n${steps.map(s => `${s.from} → ${s.to}:\n${s.changes.map(c => c.kind === 'changed' ? `  ~ ${c.to}${c.nums?.length ? ` (${c.nums.map(([x, y]) => `${x} → ${y}`).join(', ')})` : ''}` : c.kind === 'added' ? `  + ${c.to}` : `  - ${c.from}`).join('\n') || '  no change in the text'}`).join('\n')}${steps.length ? '\n' : ''}${family.length ? `From the same sender:\n${family.slice(0, 20).map(d => `  ${day(d)}  ${name(d)}`).join('\n')}\n` : ''}`);
    return 0;
  });
  def('text', 'text FILE [--pages 2-5] [--from N] [--max N] [--json]', 'A file\'s text page by page (PDF, Word, Excel, PowerPoint, text), lines kept, table rows as Markdown rows; a page with no text is said to be a scan (--json: the text with the pages read, the scans and where to go on).', async (a, io, sh) => {
    const json = a.includes('--json'), words: string[] = [], opt = new Map<string, string>();
    for (let i = 0; i < a.length; i++) { const m = /^--(pages|from|max)(?:=(.*))?$/.exec(a[i]); if (m) opt.set(m[1], m[2] ?? a[++i] ?? ''); else if (a[i] !== '--json') words.push(a[i]); }
    if (words.length !== 1) throw new ShError('name one file, for example text /mnt/Docs/report.pdf --pages 2-3');
    const f = await bytesAt(sh, words[0]), got = await textFrom(f.path, f.bytes), want = pagesOf(opt.get('pages'), got.total);
    const scans: number[] = [], parts: string[] = [];
    for (const p of want) {
      const t = got.pages[p - 1]?.text ?? '';
      if (!t.trim()) { if (got.pdf) scans.push(p); parts.push(`--- Page ${p} ---\n[no text on this page: it is a scan or a picture; ocr makes it searchable]`); continue; }
      parts.push(`--- Page ${p} ---\n${t.split('\n').map(rowOf).join('\n')}`);
    }
    const all = parts.join('\n\n'), from = Math.max(0, Number(opt.get('from')) || 0), max = Math.min(MAX, Math.max(1000, Number(opt.get('max')) || MAX));
    const shown = all.slice(from, from + max), more = from + max < all.length;
    /* (the first line is the verdict a planner reads: a scan says so there, not only further down) */
    const scanSaid = scans.length ? `; ${scans.length === want.length ? (want.length === 1 ? 'it is a scan with no text' : 'all are scans with no text') : `${scans.length} ${scans.length === 1 ? 'is a scan' : 'are scans'} with no text (page${scans.length === 1 ? '' : 's'} ${scans.join(', ')})`}: ocr makes ${scans.length === 1 ? 'it' : 'them'} readable` : '';
    const text = `${base(f.path)}, ${got.total} page${got.total === 1 ? '' : 's'}${want.length < got.total ? `, pages ${opt.get('pages')}` : ''}${scanSaid}:\n\n${shown}${more ? `\n\n[… more: again with --from ${from + max}]` : ''}`;
    io.out(json ? JSON.stringify({ file: f.path, pages: got.total, read: want, scans, more, ...(more ? { next: from + max } : {}), text }) + '\n' : text + '\n');
    return 0;
  });
}
