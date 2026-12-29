// Any file as Markdown, for AI tools, notes and wikis. Each kind is read by the reader PDFBrick opens it with, and all of
// them are written by the same two writers (rebuild/markdown.ts for PDFs, notes/interop.ts for the rest). Nothing leaves
// the device: scans and pictures are read here.
import { renderer } from '../app/state';
import { t, tn } from '../i18n/i18n';
import { runReader } from './run-reader';
import { refusedOf } from '../core/pdf-rights';
import { VIDEOS, VIDEO_MOST, videoStills, clock } from './video';
import { DATA, PICTURES, odpMarkdown, dataMarkdown, plainPicture, neverText, isText, leftSaid } from './to-markdown-more';
import { Pics, without, linked, inStyle, mark, type MdPic, type PicStyle } from './md-pictures';

export interface In { name: string; bytes: Uint8Array }
export interface Md { name: string; from: string; md: string; /** the text with its pictures' places marked, and the pictures (md-pictures.ts) */ full?: string; pics?: MdPic[]; /** what to know about it: what was left out, what to look at */ notes: string[]; /** it has no text that can be read */ not?: boolean }
class NotText extends Error {}
/** The kinds it reads (files.rs MARKDOWNS offers the same ones in Explorer; tests/to-markdown.test.ts compares them). */
export const KINDS = ['pdf', 'docx', 'doc', 'rtf', 'odt', 'pptx', 'ppt', 'xlsx', 'xlsm', 'xls', 'ods', 'odp', 'csv', 'tsv', 'html', 'htm', 'xhtml', 'mhtml', 'mht', 'epub', 'mobi', 'azw', 'azw3', 'prc', 'eml', 'mbox', 'ipynb', 'ics', 'vcf', 'srt', 'vtt', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'json', 'xml', 'txt', 'log', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'zip', 'mp4', 'm4v', 'mov', 'webm', 'svg', 'avif', 'psd', 'cbz', 'vsdx', 'dxf', 'opml', 'ged', 'gpx', 'kml', 'geojson', 'har', 'pcap', 'pcapng', 'cap', 'parquet', 'sqlite', 'sqlite3', 'db3', 'sav', 'dta', 'bib', 'ris', 'ofx', 'qfx', 'qif', 'camt', 'graphml', 'gexf', 'mmd', 'sql', 'py', 'js', 'ts', 'css', 'sh', 'ps1', 'bat'];
export const extOf = (n: string) => (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? '').toLowerCase();
/** Any file can be chosen: one that is text is read as text whatever its name, and one that is not says so. */
export const ACCEPT = '';

/** The places of the first pictures of a list, one under the other. */
const linkless = (n: number) => Array.from({ length: n }, (_, i) => `${mark(i)}\n\n`).join('');
const base2 = (n: string) => n.split(/[\\/]/).pop()!;
const base = (n: string) => n.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '');
const ZIP_FILES = 2000, ZIP_DEEP = 3, ROWS = 1_000_000;

/** A table's rows as Markdown; empty rows and columns at its end are left out. */
export function table(rows: string[][]): string {
  const cell = (s = '') => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s*\r?\n\s*/g, ' ').trim();
  let h = rows.length; while (h && !rows[h - 1].some(c => c?.trim())) h--;
  const w = rows.slice(0, h).reduce((m, r) => { let n = r.length; while (n > m && !r[n - 1]?.trim()) n--; return Math.max(m, n); }, 0); if (!h || !w) return '';
  const line = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => cell(r[i])).join(' | ')} |`;
  return `${line(rows[0])}\n|${' --- |'.repeat(w)}\n${rows.slice(1, h).map(r => `${line(r)}\n`).join('')}`;
}
const fence = (s: string, lang: string) => { const f = '`'.repeat(Math.max(3, ...(s.match(/`+/g) ?? []).map(m => m.length + 1))); return `${f}${lang}\n${s.replace(/\s+$/, '')}\n${f}\n`; };

/* the marks of a footnote, and of a picture's words, through the writer (which writes [ as \[) */
const FN = '\ue010', FE = '\ue011', PIC = '\ue012';
/** Rich text as the readers give it (looks in styles, tracked changes) as the plain tags the writer knows. */
export async function fromHtml(html: string, notes: { id: string; html: string }[] = [], pics?: Pics): Promise<string> {
  const { toMarkdown } = await import('../notes/interop');
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), b = d.body;
  b.querySelectorAll('script,style,template,noscript,del[data-rev],[data-toc]').forEach(e => e.remove());
  for (const e of b.querySelectorAll<HTMLElement>('sup[data-fn]')) e.replaceWith(`${FN}${e.dataset.fn}${FE}`);
  for (const e of b.querySelectorAll('img')) { const alt = (e.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim(), m = pics?.uri(e.getAttribute('src') ?? '', alt); e.replaceWith(m || (alt ? `${PIC}${alt}${FE}` : '')); }
  /* (a title is the document's first heading; a heading is bold by itself) */
  for (const e of b.querySelectorAll<HTMLElement>('p[data-style="title"]')) { const h = d.createElement('h1'); h.append(...e.childNodes); e.replaceWith(h); }
  for (const e of [...b.querySelectorAll<HTMLElement>('span[style]')].reverse()) {
    const s = e.style, tags = [/^(bold|[6-9]00)/.test(s.fontWeight) && !e.closest('h1,h2,h3,h4,h5,h6,th') ? 'b' : '', s.fontStyle === 'italic' ? 'i' : '', /line-through/.test(`${s.textDecorationLine} ${s.textDecoration}`) ? 's' : ''].filter(Boolean);
    let out: Node[] = [...e.childNodes];
    /* (spaces at the ends stay outside the marks: "** word**" is not bold) */
    if (tags.length && e.textContent!.trim()) {
      const lead = /^\s*/.exec(e.textContent!)![0], tail = /\s*$/.exec(e.textContent!)![0];
      let box: HTMLElement = d.createElement(tags[0]);
      const top = box; for (const k of tags.slice(1)) { const n = d.createElement(k); box.append(n); box = n; }
      box.append(...out); trimEnds(top); out = [d.createTextNode(lead ? ' ' : ''), top, d.createTextNode(tail ? ' ' : '')];
    }
    e.replaceWith(...out);
  }
  b.normalize();
  /* two bold runs side by side are one */
  for (const e of [...b.querySelectorAll('b,strong,i,em,s')]) { let n = e.nextSibling; while (n && n.nodeName === e.nodeName) { e.append(...n.childNodes); n.remove(); n = e.nextSibling; } }
  /* a merged cell takes its place in every row and column it covers, so the columns under it stay in line */
  for (const tb of b.querySelectorAll('table')) {
    const rows = [...tb.querySelectorAll('tr')], due = new Map<string, true>();
    rows.forEach((tr, r) => { let c = 0; for (const td of [...tr.children] as HTMLTableCellElement[]) {
      while (due.has(`${r},${c}`)) { tr.insertBefore(d.createElement('td'), td); c++; }
      const w = Math.min(100, td.colSpan || 1), h = Math.min(rows.length - r, td.rowSpan || 1);
      for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) due.set(`${r + y},${c + x}`, true);
      for (let x = 1; x < w; x++) td.after(d.createElement('td'));
      c += w;
    } });
  }
  let md = toMarkdown(b.innerHTML, () => '').replace(new RegExp(`${PIC}(.*?)${FE}`, 'g'), (_, a: string) => `[${t('Picture')}: ${a}]`);
  const at = new Map<string, number>();
  md = md.replace(new RegExp(`${FN}(.*?)${FE}`, 'g'), (_, id: string) => { const k = id.replace(/\\/g, ''); if (!at.has(k)) at.set(k, at.size + 1); return `[^${at.get(k)}]`; });
  md = lighter(md);
  for (const [id, n] of at) { const x = notes.find(q => q.id === id); if (x) md += `\n[^${n}]: ${(await fromHtml(x.html)).trim().replace(/\n+/g, ' ')}\n`; }
  return md;
}
/** Signs that mean nothing where they stand are written as they are ("5 < 6", "R&D"), outside code. */
const lighter = (md: string) => md.split(/(^(`{3,})[^\n]*\n[\s\S]*?^\2$|`[^`\n]+`)/m).map((x, i) => (i % 3 === 2 ? '' : i % 3 ? x : x.replace(/&lt;(?![a-z/!?])/gi, '<').replace(/(?<=\S.*)&gt;/g, '>').replace(/&amp;(?![a-z#]\w*;)/gi, '&'))).join('');
function trimEnds(e: Element) {
  const walk = (n: Node, last: boolean): Text | null => { if (n.nodeType === 3) return n as Text; const k = [...n.childNodes]; if (last) k.reverse(); for (const c of k) { const x = walk(c, last); if (x) return x; } return null; };
  const a = walk(e, false), z = walk(e, true); if (a) a.data = a.data.replace(/^\s+/, ''); if (z) z.data = z.data.replace(/\s+$/, '');
}

/** A 0 that stands alone is often read as the letter O ("up, O errors"): inside a line, before a small letter or nothing, it is a 0. */
export function zeros(words: { s: string; y: number; h: number }[]) {
  const level = (a?: { y: number; h: number }, b?: { y: number; h: number }) => !!a && !!b && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.max(a.h, b.h) * 0.6;
  words.forEach((w, i) => { if (!/^O[,.;:)%]?$/.test(w.s) || !level(words[i - 1], w)) return; const next = words[i + 1]; if (!level(w, next) || /^[\p{Ll}\d]/u.test(next.s)) w.s = w.s.replace('O', '0'); });
}

/** `pages`: each page's text by itself too, for stills of a video, where a few scraps are never words. */
async function pdf(f: In, step: (s: string) => void, pages?: string[], stop?: AbortSignal): Promise<Md> {
  const [{ extract, unseenSaid }, { toMarkdown }, { withoutLocks }] = await Promise.all([import('../rebuild/extract'), import('../rebuild/markdown'), import('../app/unlock')]);
  const no = await refusedOf(f.bytes, 'copy'); if (no) throw new Error(no);
  const open = await withoutLocks(f.bytes); if (open === null) throw new Error(t('it needs a password: open it in PDFBrick and save it without one'));
  const page = (i: number, n: number) => { if (stop?.aborted) throw new Error(t('Stopped.')); step(n > 1 ? `${t('Reading {name}…', { name: f.name })} ${i + 1}/${n}` : t('Reading {name}…', { name: f.name })); };
  const pics = new Pics(); let bytes = open ?? f.bytes; const o = { pictures: true, pageImages: false, seen: true, page }, notes: string[] = [];
  let d = await extract(renderer, bytes, o); const left = unseenSaid(d); if (left) notes.push(left);
  /* pages that are only a picture are read (not the ones whose words were left out because nobody sees them) */
  const read = new Set<number>(), bare = d.pages.map((p, i) => (p.blocks.some(x => x.kind === 'para' || x.kind === 'table') || d.unseen?.includes(i + 1) ? -1 : i)).filter(i => i >= 0);
  if (bare.length) {
    step(t('Reading the text in {name}…', { name: f.name }));
    const [{ recognise, addTextLayer }, { ownLangs }] = await Promise.all([import('../tools/optimize/ocr'), import('../tools/optimize/ocr-langs')]);
    const found = await recognise(renderer, bytes, ownLangs(), bare, true, (_, k, n) => step(`${t('Reading the text in {name}…', { name: f.name })}${n > 1 ? ` ${k + 1}/${n}` : ''}`), 40, stop);
    for (const w of found.values()) zeros(w);
    /* (many scraps and hardly a word: leaves or gravel in a photo, taken for letters) */
    for (const [i, w] of found) if (w.length < 4 && w.every(x => /^[\p{Script=Latin}\P{L}]{1,3}$/u.test(x.s))) found.set(i, []);
    for (const [i, w] of found) { if (w.length < (pages ? 1 : 12)) continue; if (w.filter(x => /[\p{L}\p{N}\p{M}]{3}/u.test(x.s)).length >= w.length * 0.3) read.add(i); else if (w.every(x => !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(x.s))) found.set(i, []); else read.add(i); }
    if ([...found.values()].some(w => w.length)) { bytes = await addTextLayer(bytes, found); d = await extract(renderer, bytes, o); notes.push(tn([...found.values()].filter(w => w.length).length, '{n} page is a scan: its text was read from the picture, so check numbers and names.', '{n} pages are scans: their text was read from the picture, so check numbers and names.')); }
  }
  /* (a picture as large as its page is a scan of it when many words were read from it, else a photo; specks and rules are not pictures) */
  const full = toMarkdown(d, '', (p, page, i) => (Math.min(p.w, p.h) < 24 || read.has(i) && p.w * p.h > page.w * page.h * 0.6 ? '' : p.jpg ? pics.add(p.jpg, 'image/jpeg') : p.png ? pics.add(p.png, 'image/png') : ''));
  if (pages) for (const p of d.pages) pages.push(toMarkdown({ ...d, pages: [p] }).trim());
  return { name: base(f.name), from: f.name, md: without(full), notes, full, pics: pics.list };
}

/** A video: a still for each scene under its time, and the words read in it. */
async function video(f: In, ext: string, step: (s: string) => void, stop?: AbortSignal, subs?: In): Promise<Md> {
  const { stills, length, all } = await videoStills(f.bytes, ext, p => step(t('Looking for scenes in {name}: {p}%', { name: f.name, p: Math.round(p * 100) })), stop);
  const { picturesToPdf } = await import('../app/actions'), pages: string[] = [], pics = new Pics(), out: string[] = []; let was = '';
  await pdf({ name: f.name, bytes: await picturesToPdf(stills.map((s, i) => ({ name: `${i + 1}.jpg`, bytes: s.bytes }))) }, step, pages, stop);
  /* (what was said, from the subtitles chosen with it, goes under the scene it was said in; each line once) */
  const secs = (c: string) => c.split(':').reduce((n, x) => n * 60 + (parseFloat(x) || 0), 0), cues = subs ? (await runReader('subtitles', subs.bytes, subs.name)).map(c => ({ at: secs(c.start), text: c.text.replace(/\s+/g, ' ').replace(/</g, '&lt;') })).filter((c, i, l) => c.text && c.text !== l[i - 1]?.text) : [];
  for (const [i, s] of stills.entries()) {
    /* (what is a heading in a still is not one in the video; the same words as in the still before are not said again) */
    const said = (pages[i] ?? '').replace(/^#+ /gm, '').trim();
    out.push(`## ${clock(s.at)}`, pics.add(s.bytes, s.type, t('Still at {time}', { time: clock(s.at) })), ...(said && said !== was ? [said] : [])); was = said;
    const heard = cues.filter(c => (i === 0 || c.at >= s.at) && (i === stills.length - 1 || c.at < stills[i + 1].at)); if (heard.length) out.push(`> **${t('Said')}:** ${heard.map(c => c.text).join(' ')}`);
  }
  const full = `${out.join('\n\n')}\n`, notes = [cues.length ? tn(stills.length, '{n} still from a video of {length}, with what is said from {name}. Check the numbers and names that were read.', '{n} stills from a video of {length}, with what is said from {name}. Check the numbers and names that were read.', { length: clock(length), name: subs!.name.split('/').pop()! }) : tn(stills.length, '{n} still from a video of {length}. What is said is not here: choose its subtitles (.srt or .vtt, same name) with it to add that. Check the numbers and names that were read.', '{n} stills from a video of {length}. What is said is not here: choose its subtitles (.srt or .vtt, same name) with it to add that. Check the numbers and names that were read.', { length: clock(length) })];
  if (all > stills.length) notes.push(t('It has {all} scenes: {n} of them are here, spread over the whole video.', { all, n: stills.length }));
  if (length > VIDEO_MOST.seconds + 1) notes.push(t('It is long: only its first {n} minutes were looked at.', { n: VIDEO_MOST.seconds / 60 }));
  return { name: base(f.name), from: f.name, md: without(full), notes, full, pics: pics.list };
}

async function word(f: In, notes: string[], pics: Pics): Promise<string> {
  const { html, page } = (await import('../office/docx-io')).docxToHtml(f.bytes);
  if (page.comments?.length) notes.push(tn(page.comments.length, '{n} comment was left out.', '{n} comments were left out.'));
  if (/<(ins|del) data-rev/.test(html)) notes.push(t('It has tracked changes: the text is as if they were accepted.'));
  return fromHtml(html, page.notes, pics);
}

async function deck(f: In, notes: string[], pics: Pics): Promise<string> {
  const [{ pptxToSlides }, { notesText }] = await Promise.all([import('../office/pptx-io'), import('../office/speaker-notes')]);
  const out: string[] = []; let hidden = 0;
  for (const [i, p] of pptxToSlides(f.bytes).slides.entries()) {
    if (p.hidden) hidden++;
    const isTitle = (ph = '') => /^(ctrT|t)itle/.test(ph), title = p.frames.find(x => isTitle(x.ph)), plain = (h: string) => (new DOMParser().parseFromString(h.replace(/<(\/p|br|\/li)\b/gi, ' $&'), 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();
    const name = title ? plain(title.html) : '';
    /* from the top down, and from the left in a row (the page number, date and footer of each slide are left out) */
    const things = [...p.frames.filter(x => x !== title && !/^(sldNum|dt|ftr)/.test(x.ph ?? '')).map(x => ({ x: x.x, y: x.y, h: x.html })),
      ...p.tables.map(x => ({ x: x.x, y: x.y, rows: x.rows })), ...p.pics.map(x => ({ x: x.x, y: x.y, pic: pics.uri(x.src) })), ...p.boxes.filter(x => x.text?.trim()).map(x => ({ x: x.x - x.w / 2, y: x.y - x.h / 2, h: `<p>${x.text!.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`).replace(/\n/g, '<br>')}</p>` }))]
      .sort((a, b) => Math.round(a.y / 24) - Math.round(b.y / 24) || a.x - b.x);
    out.push(`## ${t('Slide {n}', { n: i + 1 })}${name ? `: ${name}` : ''}${p.hidden ? ` (${t('hidden')})` : ''}`);
    for (const x of things) { const md = 'pic' in x ? x.pic ?? '' : 'rows' in x && x.rows ? table(x.rows) : await fromHtml((x as { h: string }).h, [], pics); if (md.trim()) out.push(md.trim()); }
    const said = notesText(p).trim(); if (said) out.push(`> **${t('Speaker notes')}:** ${said.replace(/</g, '&lt;').replace(/\n+/g, '\n> ')}`);
  }
  if (hidden) notes.push(tn(hidden, '{n} hidden slide is in it.', '{n} hidden slides are in it.'));
  return `${out.join('\n\n')}\n`;
}

async function book(f: In, notes: string[], pics: Pics): Promise<string> {
  const [{ readXlsx }, { gridsOf }] = await Promise.all([import('../office/sheet-io'), import('../office/book-calc')]);
  const sheets = readXlsx(f.bytes), grids = gridsOf(sheets, { rows: 200_000, cols: 200 }), hidden = sheets.filter(s => s.hidden);
  for (const g of grids) if (g.all) notes.push(t('{sheet} has {rows} rows: the first {n} are here.', { sheet: g.name, rows: g.all.rows, n: g.rows.length }));
  if (hidden.length) notes.push(t('Hidden sheets are in it: {names}', { names: hidden.map(s => s.name).join(', ') }));
  return grids.map(g => `## ${g.name.replace(/([\\*_`[\]])/g, '\\$1')}\n\n${table(g.rows) || `*${t('Empty')}*\n`}${(sheets.find(s => s.name === g.name)?.art ?? []).map(a => (a.img ? pics.uri(a.img) : '')).filter(Boolean).map(m => `\n${m}\n`).join('')}`).join('\n');
}

/** How long a file may go without a step forward (a page, a scene) before it is given up. The readers that run beside the
 *  window end by themselves after 60 seconds, with their own words. */
export const NO_STEP_MS = 90_000;
/** Work on one file, ended when it stands still: a long file that goes on is left to finish, one that hangs does not
 *  hold up the files after it. */
export async function inTime<T>(work: (step: (s: string) => void, stop: AbortSignal) => Promise<T>, step: (s: string) => void, stop?: AbortSignal, ms = NO_STEP_MS): Promise<T> {
  const off = new AbortController(), end = () => off.abort(); if (stop?.aborted) end(); stop?.addEventListener('abort', end);
  let last = performance.now(), timer: ReturnType<typeof setInterval> | undefined, done = false;
  const job = work(s => { last = performance.now(); if (!off.signal.aborted) step(s); }, off.signal).finally(() => { done = true; });
  job.catch(() => { /* one given up may still fail later: nobody waits for it */ });
  try {
    return await Promise.race([job, new Promise<never>((_, no) => {
      /* (looked at often, in small turns: a PC that slept, or a window that was busy, is given one more turn to go on) */
      let late = false; timer = setInterval(() => {
        if (performance.now() - last < ms) { late = false; return; } if (!late) { late = true; return; }
        clearInterval(timer); end(); no(new Error(t('it stood still for {n} seconds, so it was skipped', { n: Math.round(ms / 1000) })));
        /* (a PDF engine that is itself stuck would hold up the next file too) */
        setTimeout(() => { if (!done && !stop?.aborted) void renderer.restart().catch(() => {}); }, 2000);
      }, Math.min(1000, ms / 4));
    })]);
  } finally { clearInterval(timer); stop?.removeEventListener('abort', end); }
}

/** Files as Markdown, one for one; a ZIP gives one for each file in it. A file that cannot be read says why in its notes. */
export async function toMarkdowns(files: In[], step: (s: string) => void = () => {}, stop?: AbortSignal, /** how many ZIPs it is inside of */ deep = 0): Promise<Md[]> {
  /* (a video's own subtitles go into it: talk.mp4 with talk.vtt or talk.en.srt) */
  const stem = (n: string) => n.replace(/\.[^./\\]+$/, '').toLowerCase(), subs = new Map<In, In>();
  for (const v of files) if (VIDEOS.includes(extOf(v.name))) { const s = files.find(x => /^(srt|vtt)$/.test(extOf(x.name)) && ![...subs.values()].includes(x) && (stem(x.name) === stem(v.name) || stem(x.name).replace(/\.[a-z]{2,3}(-[a-z]+)?$/, '') === stem(v.name))); if (s) subs.set(v, s); }
  const out: Md[] = []; let rest = performance.now();
  for (const f of files) {
    if (stop?.aborted) break; if ([...subs.values()].includes(f)) continue;
    step(t('Reading {name}…', { name: f.name })); if (performance.now() - rest > 50) { await new Promise(r => setTimeout(r)); rest = performance.now(); }
    if (extOf(f.name) === 'zip') {
      const bad = (note: string) => out.push({ name: base(f.name), from: f.name, md: '', notes: [note] });
      try {
        if (deep >= ZIP_DEEP) throw new Error(t('it is a ZIP in a ZIP in a ZIP: unpack it first'));
        const { safeUnzip } = await import('./zip'), z = safeUnzip(f.bytes), names = Object.keys(z).filter(n => !/(^|\/)(__MACOSX|\.)|\/$/.test(n));
        const inside = await toMarkdowns(names.slice(0, ZIP_FILES).map(n => ({ name: n, bytes: z[n] })), step, stop, deep + 1), no = inside.filter(m => m.not); out.push(...inside.filter(m => !m.not));
        if (no.length) bad(leftSaid(no.map(m => m.from))); if (names.length > ZIP_FILES) bad(t('It holds {all} files: only the first {n} were read.', { all: names.length, n: ZIP_FILES })); if (!names.length) bad(t('there is nothing in it'));
      } catch (e) { bad((e as Error).message); }
      continue;
    }
    try { out.push(await inTime((s, off) => toMarkdownOne(f, s, off, subs.get(f)), step, stop)); }
    catch (e) { out.push({ name: base(f.name), from: f.name, md: '', notes: [/^Failed to (parse|open|load)\b/.test((e as Error).message) ? t('the file looks damaged or cut short') : (await import('./open')).friendly(e)], ...(e instanceof NotText ? { not: true } : {}) }); }
  }
  if (deep) return out;
  for (const m of out) if (m.md) m.notes.push(...await lookOut(m.md));
  return out;
}

export async function toMarkdownOne(f: In, step: (s: string) => void = () => {}, stop?: AbortSignal, subs?: In): Promise<Md> {
  const notes: string[] = [], name = base(f.name); let ext = extOf(f.name);
  if (VIDEOS.includes(ext)) return video(f, ext, step, stop, subs);
  const { decodeText, sniff } = await import('./registry'), real = sniff(f.bytes), given = f.name;
  /* (named as something it is not, a PDF called notes.txt: read as what it is) */
  if (real && !real.exts.includes(ext) && ext !== 'odp') { ext = real.exts[0]; f = { ...f, name: `${f.name}.${ext}` }; }
  const pics = new Pics(), made = (full: string): Md => { const md = without(full); if (!md.trim() && !pics.list.length) throw new Error(t('No words were found in this file.')); return { name, from: given, md, notes, ...(pics.list.length ? { full, pics: pics.list } : {}) }; };
  if (!f.bytes.length) throw new Error(t('the file is empty'));
  if (ext === 'pdf') { const r = await pdf(f, step, undefined, stop); if (!r.md.replace(/[\s-]/g, '') && !r.pics?.length) throw new Error(t('No words were found in this file.')); return { ...r, from: given }; }
  if (/^(doc|xls|ppt)$/.test(ext)) { const { isOld, fromOld } = await import('../office/old-office'); if (isOld(f.name, f.bytes)) { const n = await fromOld(f.name, f.bytes); if (n.left.length) notes.push(t('Left out: {what}', { what: n.left.join(', ') })); f = n; ext = extOf(n.name); } }
  if (ext === 'docx') return made(await word(f, notes, pics));
  if (ext === 'pptx') return made(await deck(f, notes, pics));
  if (ext === 'xlsx' || ext === 'xlsm') return made(await book(f, notes, pics));
  if (ext === 'rtf') return made(await fromHtml((await import('./documents')).rtfToHtml(new TextDecoder('windows-1252').decode(f.bytes))));
  if (ext === 'odt') return made(await fromHtml(await (await import('./documents')).odtToHtml(f.bytes), [], pics));
  if (ext === 'ods') return made((await (await import('./documents')).odsToRows(f.bytes)).map(s => `## ${s.name}\n\n${table(s.rows)}`).join('\n'));
  if (ext === 'csv' || ext === 'tsv') { const { rows } = await runReader('table', f.bytes, f.name); if (rows.length > ROWS) notes.push(t('{sheet} has {rows} rows: the first {n} are here.', { sheet: f.name, rows: rows.length, n: ROWS })); return made(table(rows.slice(0, ROWS))); }
  if (/^(x?html?|mht(ml)?)$/.test(ext)) { const { pageDoc } = await import('./webpage-doc'), p = await pageDoc((await runReader('webpage', f.bytes, f.name)).html), md = await fromHtml(p.html, [], pics); return made(p.title && !/^# /m.test(md) ? `# ${p.title}\n\n${md}` : md); }
  if (ext === 'epub') { const b = (await import('./epub')).epubToHtml(f.bytes); if (b.cut) notes.push(t('The book is very long: only its first part is here.')); return made(`# ${b.title}\n\n${await fromHtml(b.html)}`); }
  if (/^(mobi|azw3?|prc)$/.test(ext)) { const b = await runReader('mobi', f.bytes, f.name); if (b.cut) notes.push(t('The book is very long: only its first part is here.')); return made(`# ${b.title}\n\n${await fromHtml(b.html)}`); }
  if (ext === 'eml' || ext === 'mbox') { const list = ext === 'eml' ? [await runReader('eml', f.bytes, f.name)] : (await runReader('mbox', f.bytes, f.name)).list, { mailHtml } = await import('./mail'); if (list.some(m => m.attachments.length)) notes.push(t('Attachments are listed by name, not read.')); return made(await fromHtml(await mailHtml(list), [], pics)); }
  if (ext === 'ipynb') return made(await fromHtml((await (await import('./notebook')).notebookToHtml(decodeText(f.bytes), name)).html, [], pics));
  if (ext === 'ics') return made(table((await runReader('ics', f.bytes, f.name)).rows));
  if (ext === 'vcf') return made(table((await runReader('vcf', f.bytes, f.name)).rows));
  if (ext === 'srt' || ext === 'vtt') return made((await runReader('subtitles', f.bytes, f.name)).map(c => `**${c.start}** ${c.text.replace(/\s*\n\s*/g, ' ')}`).join('\n\n') + '\n');
  if (PICTURES.includes(ext) || ext === 'cbz') {
    const { picturesToPdf } = await import('../app/actions'), one = ext === 'cbz' ? null : await plainPicture(f, ext), files = one ? [one.file] : (await runReader('cbz', f.bytes, f.name)).pages; if (!files.length) throw new Error(t('there is nothing in it'));
    const r = await pdf({ name: f.name, bytes: await picturesToPdf(files) }, step, undefined, stop), said = one?.said;
    /* (a drawing's own words are surer than words read from the look of it) */
    if (said) { r.full = `${linkless(r.pics?.length ?? 0)}${said}`; r.md = without(r.full); r.notes.length = 0; }
    /* (a very small picture is a speck on a page, but here it is the file itself) */
    if (one && !r.pics?.length && !r.md.replace(/[\s-]/g, '')) { const p = new Pics(), m = p.add((await import('./photo-meta')).cleanPicture(one.file.bytes), /\.png$/i.test(one.file.name) ? 'image/png' : /\.(jpe?g|jfif)$/i.test(one.file.name) ? 'image/jpeg' : `image/${extOf(one.file.name)}`); if (m) { r.pics = p.list; r.full = `${m}\n`; } }
    if (!r.md.replace(/[\s-]/g, '')) r.notes.push(t('No words were found in this picture: only the picture is here.')); if (one?.note) r.notes.push(one.note); return { ...r, from: given };
  }
  if (ext === 'odp') return made(await odpMarkdown(f.bytes));
  const never = neverText(ext); if (never) throw new NotText(t('It is {what}: there is no text in it.', { what: never }));
  if (DATA.includes(ext)) return made(await dataMarkdown(f, ext, table, notes));
  const text = decodeText(f.bytes).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  if (ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'text') return made(text.endsWith('\n') ? text : `${text}\n`);
  if (!isText(text)) throw new NotText(t('PDFBrick cannot read this kind of file as text.'));
  if (!/\.[a-z0-9]+$/i.test(base2(f.name))) return made(fence(text, ''));
  return made(fence(text, ({ log: '', mmd: 'mermaid', conf: '', cfg: '', yml: 'yaml', ps1: 'powershell', py: 'python', js: 'javascript', ts: 'typescript', sh: 'bash' } as Record<string, string>)[ext] ?? ext));
}

/** What to look at before the text goes to an AI tool: card numbers, and words that give an AI tool orders. */
async function lookOut(md: string): Promise<string[]> {
  const out: string[] = [], { aimedAtAI } = await import('../agent/hidden');
  const luhn = (d: string) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };
  const cards = new Set((md.match(/(?<![\d.])(?:\d[ -]?){12,18}\d(?![\d.])/g) ?? []).map(x => x.replace(/\D/g, '')).filter(x => /^[3-6]/.test(x) && x.length <= 16 && !/^(\d)\1+$/.test(x) && luhn(x)));
  if (cards.size) out.push(tn(cards.size, 'Look before you share it: {n} number looks like a bank card.', 'Look before you share it: {n} numbers look like bank cards.'));
  /* (a million lines take seconds: the window gets a turn in between) */
  let orders = false, rest = performance.now(), at = 0;
  for (let k = 0; at < md.length && !orders; k++) { let e = md.indexOf('\n', at); if (e < 0) e = md.length; if (e - at > 5 && e - at < 2000) orders = aimedAtAI(md.slice(at, e)); at = e + 1; if (k % 2000 === 1999 && performance.now() - rest > 40) { await new Promise(r => setTimeout(r)); rest = performance.now(); } }
  if (orders) out.push(t('Some words in it give orders to an AI tool. Read them before you paste it.'));
  return out;
}

/** The files to save, the pictures in the way asked for: a .md for each, with a folder of its pictures beside it. */
export async function withPictures(list: Md[], style: PicStyle, stop?: AbortSignal): Promise<{ name: string; from: string; bytes: Uint8Array; type: string; md: string; pictures: { name: string; bytes: Uint8Array }[] }[]> {
  const out = [];
  for (const [i, f] of named(list).entries()) {
    const m = list[i]; if (style === 'none' || !m.pics?.length) { out.push({ ...f, from: m.from, md: m.md, pictures: [] }); continue; }
    const made: MdPic[] = []; for (const p of m.pics) { if (stop?.aborted) return out; made.push(await Promise.race([inStyle(p, style), new Promise<MdPic>(r => setTimeout(() => r(p), 30_000))])); }
    const r = linked(m.full!, m.pics, made, `${f.name.replace(/\.md$/, '')}_pictures`, t('Picture'));
    out.push({ ...f, from: m.from, md: r.md, bytes: new TextEncoder().encode(r.md), pictures: r.files });
  }
  return out;
}
/** Several as one text, each under its own file's name. */
export const joined = (list: Pick<Md, 'from' | 'md'>[]) => (list.length === 1 ? list[0].md : list.map(m => `# ${m.from.replace(/([\\*_`[\]])/g, '\\$1')}\n\n${m.md.trim()}\n`).join('\n---\n\n'));
/** File names that do not repeat (report.docx and report.pdf in one go). */
export function named(list: Md[]): { name: string; bytes: Uint8Array; type: string }[] {
  const seen = new Set<string>();
  return list.map(m => { let n = m.name || 'text'; for (let k = 2; seen.has(n.toLowerCase()); k++) n = `${m.name} (${k})`; seen.add(n.toLowerCase()); return { name: `${n}.md`, bytes: new TextEncoder().encode(m.md), type: 'text/markdown' }; });
}
