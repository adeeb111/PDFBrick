// Terminal: a shell panel in the window, docked at the bottom or on the right, one pane or two side by side.
// The language is sh (pipes, variables, if/for/while, functions, $( ), > files), the text tools are AdeeboShell's
// (grep sed awk sort uniq cut find xargs… see builtins.ts), and the PDF work is typed as commands too (rotate, delete,
// extract, merge…). It never runs Windows programs and never reaches the PC's folders: /files holds the open documents
// as text, read-only, and ~ is the Terminal's own folder, kept on this computer.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import { parsePages } from '../core/page-range';
import { state, controller, renderer, refresh } from '../app/state';
import { rotate, deletePages, reverse, extract } from '../core/ops';
import { drawings } from '../draw/store';
import { isEmpty } from '../draw/model';
import { findTools } from '../tools/registry';
import { parseSed, regexMatches, commonStart } from './parse';
import { replaceInPage } from '../text/replace';
import { Shell, BUILTINS, ShError, shellEscape, shellUnescape, type Io, type AppCmd } from './sh';
import './builtins';
import { Folders, type OpenFiles, type Mounted } from './vfs';
import { mounts, mountNamed, splitMount, listMount, readMount, writeMount } from './mounts';
import { registerToolCommands, flagsFor } from './toolcmds';
import { registerAppCommands } from './appcmds';
import { pageTextRead } from '../text/page-text';
import { plainPath } from '../core/paths';
import { insist } from '../core/controller';
import { may, refused, rightsOf } from '../core/rights';
import { refusedOf } from '../core/pdf-rights';

const HKEY = 'pdfbrick.terminal.history', FKEY = 'pdfbrick.terminal.home', LKEY = 'pdfbrick.terminal.layout';
type Layout = { dock: 'bottom' | 'right'; h: number; w: number; split: boolean };
let layout: Layout = { dock: 'bottom', h: 260, w: 520, split: false };
try { layout = { ...layout, ...JSON.parse(localStorage.getItem(LKEY) || '{}') }; } catch { /* defaults */ }
const saveLayout = () => { try { localStorage.setItem(LKEY, JSON.stringify(layout)); } catch { /* not fatal */ } };

let history: string[] = [];
try { history = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { history = []; }

// ---------------------------------------------------------------- the open files, as /files
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : /(ch|sh|s|x)$/.test(w) ? 'es' : 's'}`;
/** File names as they appear in /files: unique, so two "scan.pdf" become scan.pdf and scan (2).pdf. */
function fileNames(): Map<string, string> {
  const m = new Map<string, string>();
  for (const d of controller.list()) {
    const base = d.name.replace(/\//g, '∕');
    let n = base, k = 2;
    while (m.has(n)) n = base.replace(/(\.[^.]*)?$/, ` (${k++})$1`);
    m.set(n, d.id);
  }
  return m;
}
async function settled(id: string) {
  if (!drawings.isDirty(id)) return;
  const { commitDrawings } = await import('../draw/commit'); await commitDrawings(id, 'editable', true);
}
const textCache = new Map<string, { rev: number; pages: string[] }>();
/** Drops what is kept for files that are no longer open, so closed files' text does not stay in memory. */
export function forgetClosed<T>(cache: Map<string, T>, open: Iterable<string>) {
  const keep = new Set(open);
  for (const id of [...cache.keys()]) if (!keep.has(id)) cache.delete(id);
}
async function pageTexts(id: string) {
  insist(id, 'copy');
  forgetClosed(textCache, controller.list().map(d => d.id));
  await settled(id);
  const rev = controller.current(id), hit = textCache.get(id);
  if (hit && hit.rev === rev.id) return hit.pages;
  await renderer.sync(id, rev.id, rev.bytes);
  const pages: string[] = [];
  for (let i = 0; i < rev.pageCount; i++) pages.push(await pageTextRead(id, i));
  textCache.set(id, { rev: rev.id, pages });
  return pages;
}
const openFiles: OpenFiles = {
  names: () => [...fileNames().keys()],
  // like pdftotext: one page after another, a form feed between pages
  async text(name) { const id = fileNames().get(name); if (!id) return null;
    /* (said by its name, and the other files are still read) */
    if (!may(id, 'copy')) { note(`${name}: ${refused('copy', rightsOf(id))}`); return null; }
    return (await pageTexts(id)).map(t => t.replace(/\s+$/, '') + '\n').join('\f'); },
  size(name) { const id = fileNames().get(name); return id ? controller.current(id).bytes.length : 0; },
  // when the document last changed in PDFBrick (opened, or its last edit)
  time(name) { const id = fileNames().get(name); return id ? controller.current(id).at : 0; },
  bytes(name) { const id = fileNames().get(name); if (id) insist(id, 'copy'); return id ? controller.current(id).bytes : null; },
  dirty(name) { const id = fileNames().get(name); return !!id && (controller.isDirty(id) || drawings.isDirty(id)); },
};
// a save the computer will not keep throws, so the change is undone and the command says so
/** A PDF in a mounted folder, as its pages' text (like /files), so grep and wc work on it. The first 500 pages are
 *  read (a longer file would keep the Terminal busy for minutes); the Terminal says so when more were left out. */
const MOUNT_PAGES = 500;
const pdfText = (b: Uint8Array, shown: string) => renderer.withDoc(b, async (e, doc) => {
  const out: string[] = [];
  for (const p of doc.pages.slice(0, MOUNT_PAGES)) out.push((await e.getPageTextRuns(doc, p).toPromise()).runs.map(r => r.text).join(' ').replace(/\s+$/, '') + '\n');
  if (doc.pages.length > MOUNT_PAGES) note(t('{name}: only its first {n} of {total} pages were read', { name: shown, n: MOUNT_PAGES, total: doc.pages.length }));
  return out.join('\f');
});
const mounted: Mounted = {
  names: () => mounts().map(m => m.name),
  async files(name) { const m = mountNamed(name); if (!m) return null; try { return (await listMount(m)).map(f => f.name); } catch { return null; } },
  async stat(name, file) { const m = mountNamed(name); if (!m) return null; try { const f = (await listMount(m)).find(x => x.name === file); return f ? { size: f.size, time: f.modified } : null; } catch { return null; } },
  async text(name, file) { const m = mountNamed(name); if (!m) return null; try { const b = await readMount(m, file); if (/\.pdf$/i.test(file)) { const no = await refusedOf(b, 'copy'); if (no) { note(`${file}: ${no}`); return null; } } return /\.pdf$/i.test(file) ? await pdfText(b, `/mnt/${name}/${file}`) : new TextDecoder().decode(b); } catch { return null; } },
  async bytes(name, file) { const m = mountNamed(name); if (!m) return null; try { return await readMount(m, file); } catch { return null; } },
  write: (name, file, text) => intoMount(name, file, new TextEncoder().encode(text)),
  writeBytes: (name, file, bytes) => intoMount(name, file, bytes),
  writable: name => !!mountNamed(name)?.write,
};
async function intoMount(name: string, file: string, bytes: Uint8Array): Promise<string | null> {
  const m = mountNamed(name); if (!m) return null;
  // a name already there is never replaced: the file gets " (2)", and that is said, or it would look updated
  const used = await writeMount(m, file, bytes);
  if (used !== file) note(t('{was} was there already, so this was written as {now}', { was: `/mnt/${name}/${file}`, now: `/mnt/${name}/${used}` }));
  return used;
}
const fs = new Folders(openFiles, data => { localStorage.setItem(FKEY, data); }, mounted);
try { fs.load(localStorage.getItem(FKEY)); } catch { /* none */ }
if (!fs.home.size || !fs.home.has('/home/readme.txt')) void fs.write('/home/readme.txt', 'This is ~, the Terminal\'s own folder. Files you make here stay on this computer.\n/files holds the open documents as text (read-only).\nTry:  ls /files   grep -i total /files/*   help\n');

// ---------------------------------------------------------------- PDF commands
const active = () => { if (!state.activeDoc) throw new ShError('no file is open (open one with: open)'); return state.activeDoc; };
/** The open files one word names: a name, a /files/… path, or several with * and ?. None is an error: a command never
 *  goes on with fewer files than it was given. */
function docNamed(w: string, sh: Shell): string[] {
  const names = fileNames(), p = sh.path(w), base = p.startsWith('/files/') ? p.slice(7) : w, one = names.get(base);
  if (one) return [one];
  const re = new RegExp(`^${base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i'), hits = [...names].filter(([n]) => re.test(n)).map(([, id]) => id);
  if (!hits.length) throw new ShError(`no open file matches ${w || "''"} (ls /files lists them), so nothing was done`);
  if (hits.length > 1 && !/[*?]/.test(base)) throw new ShError(`${w} could be more than one open file: write its name with the same capitals`);
  return hits;
}
/** Open files named by the words, each once, or the one in view. */
function docsNamed(words: string[], sh: Shell) {
  if (!words.length) return state.activeDoc ? [state.activeDoc] : [];
  return [...new Set(words.flatMap(w => docNamed(w, sh)))];
}
/** The words of a page command: the pages (1 3-5 7: every one of them counts) and the files. An option it does not have
 *  is refused; a word that is neither is a file's name, and refused when no such file is open. */
function pageWords(a: string[], what: string) {
  const no = a.find(x => /^-\D/.test(x)); if (no) throw new ShError(`${no} is not an option ${what} has (help ${what} shows how it is written)`);
  const isPages = (x: string) => /^[\d\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef,;\-\u2010-\u2015]+$/.test(x);
  return { pages: a.filter(isPages), files: a.filter(x => !isPages(x)) };
}
/** The one file a command works on: the one named, or the one in view. */
function oneDoc(a: string[], sh: Shell, what: string): string {
  const { pages, files } = pageWords(a, what); if (pages.length && !files.length) files.push(...pages);
  if (!files.length) return active();
  const ids = docsNamed(files, sh); if (ids.length > 1) throw new ShError(`${what} takes one file at a time`);
  return ids[0];
}
/** Said after a change when files were named, so it is clear which one changed. */
const ofFile = (files: string[], id: string) => (files.length ? ` of ${controller.get(id).name}` : '');
/** The bytes a file named in the words has now: an open one's, or a file's in a mounted folder, as the tools take them. */
async function bytesNamed(w: string, sh: Shell): Promise<{ name: string; bytes: Uint8Array; pages: number }[]> {
  const m = splitMount(sh.path(w));
  if (m?.file) {
    const bytes = await readMount(m.m, m.file), no = await refusedOf(bytes, 'copy', 'assemble'); if (no) throw new ShError(`${m.file}: ${no}`);
    const f = await (await import('../app/cli')).opened({ name: m.file, bytes }, s => note(s));
    return [{ name: f.name, bytes: f.bytes, pages: await renderer.withDoc(f.bytes, async (_e, doc) => doc.pages.length) }];
  }
  const out: { name: string; bytes: Uint8Array; pages: number }[] = [];
  for (const id of docNamed(w, sh)) { insist(id, 'copy', 'assemble'); await settled(id); const c = controller.current(id); out.push({ name: controller.get(id).name, bytes: c.bytes, pages: c.pageCount }); }
  return out;
}
/** -o NAME, taken out of the words: the name of a new tab, so no folder in it. */
function takeName(a: string[]): { name?: string; rest: string[] } {
  const o = a.indexOf('-o'); if (o < 0) return { rest: a };
  const name = a[o + 1]; if (!name) throw new ShError('-o needs a name for the new file');
  if (/[\\/]/.test(name)) throw new ShError(`${name}: the new file opens as a tab: give it a plain name, then save it where you want it`);
  return { name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, rest: a.filter((_, i) => i !== o && i !== o + 1) };
}
const pagesOf = (spec: string | undefined, id: string) => {
  if (!spec) throw new ShError('say which pages, for example 3-5 or 1,4');
  try { return parsePages(spec, controller.current(id).pageCount); } catch (e) { throw new ShError((e as Error).message); }
};
const app: Record<string, { cmd: AppCmd; help: string; usage: string }> = {};
const def = (name: string, usage: string, help: string, cmd: AppCmd) => { app[name] = { cmd, usage, help }; };

def('open', 'open [name]', 'Shows an open file, or chooses files to open.', async (a, io, sh) => {
  if (!a.length) { const { openFiles: pick } = await import('../app/actions'); await pick(); return 0; }
  const id = oneDoc(a, sh, 'open'); const { switchDoc } = await import('../app/actions'); switchDoc(id); io.out(`showing ${controller.get(id).name}\n`); return 0;
});
def('info', 'info [file] [--json]', 'Name, pages, size and whether it is saved (--json: one line of JSON each, for scripts).', async (a, io, sh) => {
  const json = a.includes('--json'); a = a.filter(x => x !== '--json');
  if (json) { for (const id of a.length ? docsNamed(a, sh) : [active()]) { const d = controller.get(id), r = controller.current(id); io.out(JSON.stringify({ name: d.name, pages: r.pageCount, bytes: r.bytes.length, saved: !(controller.isDirty(id) || drawings.isDirty(id)) }) + '\n'); } return 0; }
  for (const id of a.length ? docsNamed(a, sh) : [active()]) { const d = controller.get(id), r = controller.current(id); io.out(`${d.name}\n  ${plural(r.pageCount, 'page')}, ${(r.bytes.length / 1048576).toFixed(2)} MB, ${controller.isDirty(id) || drawings.isDirty(id) ? 'not saved' : 'saved'}\n`); }
  return 0;
});
def('pages', 'pages [file] [--json]', 'How many pages the file in view has, and their size (--json: each page\'s size in mm and turn).', async (a, io, sh) => {
  const id = oneDoc(a.filter(x => x !== '--json'), sh, 'pages'), r = controller.current(id), l = await renderer.sync(id, r.id, r.bytes), sizes = new Map<string, number>();
  if (a.includes('--json')) { l.doc.pages.forEach((p, i) => io.out(JSON.stringify({ page: i + 1, width_mm: Math.round(p.size.width / 72 * 254) / 10, height_mm: Math.round(p.size.height / 72 * 254) / 10, rotation: p.rotation * 90 }) + '\n')); return 0; }
  for (const p of l.doc.pages) { const k = `${Math.round(p.size.width / 72 * 25.4)} × ${Math.round(p.size.height / 72 * 25.4)} mm`; sizes.set(k, (sizes.get(k) ?? 0) + 1); }
  io.out(`${plural(r.pageCount, 'page')}: ${[...sizes].map(([k, n]) => `${n} × ${k}`).join(', ')}\n`); return 0;
});
/** Delete, reverse and rotate change pages: editable drawings are kept per page, so they would land on the wrong ones. */
function noDrawings(id: string, what: string) {
  if ([...drawings.allPages(id).values()].some(p => !isEmpty(p)))
    throw new ShError(`this file has drawings you can still edit; ${what} would put them on the wrong pages. Flatten them in Draw first, or use the Pages tool, which offers to.`);
}
def('rotate', 'rotate 3-5 90|180|270 [file…]', 'Turns pages of the file in view (or of those named) clockwise.', async (a, io, sh) => {
  const { pages, files } = pageWords(a, 'rotate'), deg = Number(pages.pop());
  if (![90, 180, 270].includes(deg)) throw new ShError('say how far: 90, 180 or 270, for example rotate 3-5 90');
  // the Rotate tool in the app flattens drawings first too: they would stay upright on a turned page
  /* (all of them are looked at before the first is changed) */
  const ids = files.length ? docsNamed(files, sh) : [active()], todo = ids.map(id => { noDrawings(id, 'turning pages'); return { id, p: pagesOf(pages.join(' '), id) }; });
  for (const { id, p } of todo) { await controller.apply(id, rotate(p, deg as 90)); io.out(`rotated ${plural(p.length, 'page')}${ofFile(files, id)}\n`); }
  return 0;
});
def('delete', 'delete 3-5 [file…]', 'Removes pages from the file in view, or from those named (undo brings them back).', async (a, io, sh) => {
  const { pages, files } = pageWords(a, 'delete'), ids = files.length ? docsNamed(files, sh) : [active()];
  const todo = ids.map(id => {
    const p = pagesOf(pages.join(' '), id);
    if (p.length >= controller.current(id).pageCount) throw new ShError('that would remove every page');
    noDrawings(id, 'removing pages'); return { id, p };
  });
  for (const { id, p } of todo) { await controller.apply(id, deletePages(p)); io.out(`removed ${plural(p.length, 'page')}${ofFile(files, id)}; undo${files.length ? ` ${controller.get(id).name}` : ''} brings them back\n`); }
  return 0;
});
def('extract', 'extract 3-5 [file] [-o name.pdf]', 'Copies pages of the file in view (or the one named) into a new file, which opens as a tab.', async (a, io, sh) => {
  const { name: given, rest } = takeName(a), { pages, files } = pageWords(rest, 'extract'), spec = pages.join(' ');
  if (files.length > 1) throw new ShError('extract takes one file at a time');
  if (!spec) throw new ShError('say which pages, for example 3-5 or 1,4');
  if (!files.length) { insist(active(), 'copy', 'assemble'); await settled(active()); }
  const from = files.length ? await bytesNamed(files[0], sh) : [{ name: controller.get(active()).name, bytes: controller.current(active()).bytes, pages: controller.current(active()).pageCount }];
  if (from.length > 1) throw new ShError('extract takes one file at a time');
  let p: number[]; try { p = parsePages(spec, from[0].pages); } catch (e) { throw new ShError((e as Error).message); }
  const name = given ?? `${from[0].name.replace(/\.pdf$/i, '')} pages ${pages.join(',')}.pdf`;
  const bytes = await extract(from[0].bytes, p);
  const { openFiles: add } = await import('../app/actions'); for (const opened of await add([{ name, bytes }])) controller.get(opened).savedRevisionId = null;
  const left = (await (await import('../core/carry-left')).leftOfPages(from[0].bytes, from[0].name)).trim();
  io.out(`copied ${plural(p.length, 'page')} into ${name}\n${left && `${left}\n`}`); return 0;
});
def('reverse', 'reverse [file]', 'Puts the pages of the file in view (or the one named) in the opposite order.', async (a, io, sh) => { const id = oneDoc(a, sh, 'reverse'); noDrawings(id, 'reversing'); await controller.apply(id, reverse(controller.current(id).pageCount)); io.out('reversed the page order\n'); return 0; });
def('merge', 'merge files -o name.pdf', 'Combines open files (names can use * and ?) into a new file, in the order given; one named twice goes in twice.', async (a, io, sh) => {
  const { name, rest: words } = takeName(a), no = words.find(x => /^-./.test(x) && !fileNames().has(x));
  if (no) throw new ShError(`${no} is not an option merge has (help merge shows how it is written)`);
  if (!name) throw new ShError('name the new file with -o, for example merge *.pdf -o all.pdf');
  if (!words.length) throw new ShError('say which open files to combine, for example merge *.pdf -o all.pdf');
  /* (a file that is not there stops it: a merge short of one file looks like a whole one) */
  const list: { name: string; bytes: Uint8Array; pages: number }[] = [];
  for (const w of words) { sh.tick(); list.push(...await bytesNamed(w, sh)); }
  /* as the Merge tool does: bookmarks, form fields and page labels come too */
  const { merge } = await import('../core/ops'), pages = list.reduce((n, x) => n + x.pages, 0);
  const op = merge(list.slice(1)), bytes = list.length > 1 ? await op.run(list[0].bytes) : list[0].bytes.slice();
  const { openFiles: add } = await import('../app/actions'); for (const opened of await add([{ name, bytes }])) controller.get(opened).savedRevisionId = null;
  io.out(`merged ${plural(list.length, 'file')} into ${name} (${plural(pages, 'page')})\n${op.left.map(s => `${s}\n`).join('')}`); return 0;
});
def('undo', 'undo [file]', 'Undoes the last page change.', async (a, io, sh) => { if (!controller.undo(oneDoc(a, sh, 'undo'))) { io.err('nothing to undo\n'); return 1; } io.out('undone\n'); return 0; });
def('redo', 'redo [file]', 'Does it again.', async (a, io, sh) => { if (!controller.redo(oneDoc(a, sh, 'redo'))) { io.err('nothing to do again\n'); return 1; } io.out('redone\n'); return 0; });
def('save', 'save [name.pdf]', 'Saves the file in view (like Ctrl+S); with a name, a copy of it under that name.', async (a, io) => {
  const { saveActive } = await import('../app/actions'), id = active();
  if (a.length > 1) throw new ShError('save takes one name: put a name with blanks in quotes');
  if (/^-./.test(a[0] ?? '')) throw new ShError(`${a[0]} is not an option save has`);
  if (a[0] === '') throw new ShError('the name is empty, so nothing was saved');
  if (a[0] === undefined || a[0] === controller.get(id).name) return (await saveActive()) ? 0 : 1;
  /* save NAME: it was saved over the file it came from, under the old name */
  const name = /\.\w{1,5}$/.test(a[0]) ? a[0] : `${a[0]}.pdf`;
  if (/[\\/]/.test(name)) throw new ShError(`${a[0]}: give a plain name; the place is chosen when it is saved`);
  if (!/\.pdf$/i.test(name)) throw new ShError(`${a[0]}: save writes a PDF: use Save as (Ctrl+Shift+S) for another type`);
  const same = [...fileNames()].find(([n]) => n.toLowerCase() === name.toLowerCase());
  if (same) throw new ShError(same[1] === id ? `${same[0]} is this file's own name: save alone saves it` : `${same[0]} is another open file: give another name (open ${same[0]}, then save, saves that one)`);
  /* the same questions as Save as: the file's own tests, the slides that are hidden, a signature that will not match */
  if (!(await (await import('../app/doc-tests')).mayPublish(id, 'saveas'))) return 1;
  await settled(id);
  if ((await import('../office/hidden-slides')).hiddenSlides(id).length) throw new ShError('this deck has hidden slides: use Save as (Ctrl+Shift+S), which leaves them out');
  const d = controller.get(id), bytes = controller.current(id).bytes;
  if (await (await import('../inspect/doc-tests')).signatureLost(d.revisions.slice(0, d.cursor).map(r => r.bytes), bytes)) io.err('this file is signed; with your changes, its signatures no longer match it\n');
  const to = await (await import('../app/native')).keepFile(name, await (await import('../app/going-out')).goingOut(id, bytes), 'application/pdf');
  if (!to) { io.err('not saved\n'); return 1; }
  io.out(`saved a copy as ${to === 'download' ? `${name} (in your downloads)` : to}; ${d.name} is still the file in view\n`); return 0;
});
def('tool', 'tool name', 'Opens any tool, for example tool compress.', async (a, io) => {
  const [t] = findTools(a.join(' ')); if (!t) throw new ShError('no tool by that name; try part of it, for example tool ocr');
  io.out(`opening ${t.label}…\n`); const { runTool } = await import('../app/actions'); await runTool(t.id); return 0;
});
def('go', 'go home|edit|draw|tools|inspect', 'Switches to a workspace.', async a => {
  const ws = a[0] as typeof state.workspace;
  if (!['home', 'edit', 'draw', 'tools', 'inspect'].includes(ws)) throw new ShError('choose home, edit, draw, tools or inspect');
  state.workspace = ws; refresh('chrome', 'workspace', 'doc'); return 0;
});
def('story', 'story', 'Opens Story.', async () => { (await import('../story/editor')).openStory(); return 0; });
def('hash', 'hash [file]', 'SHA-256, SHA-1 and MD5 of an open file as saved bytes.', async (a, io, sh) => {
  const { fingerprints } = await import('../inspect/hash');
  for (const id of a.length ? docsNamed(a, sh) : [active()]) {
    const f = await fingerprints(controller.current(id).bytes);
    io.out(`${controller.get(id).name}${controller.isDirty(id) || drawings.isDirty(id) ? ' (not saved yet: this changes when you save)' : ''}\n${Object.entries(f).map(([k, v]) => `  ${k.padEnd(8)}${v}`).join('\n')}\n`);
  }
  return 0;
});
def('regex', 'regex /pattern/flags text', 'Tests a regular expression: each match and its groups.', async (a, io) => {
  if (a.length < 2) throw new ShError('write regex \'/vlan (\\d+)/g\' "vlan 100 vlan 200"');
  const text = a.slice(1).join(' '), hits = regexMatches(a[0], text);
  if (!hits.length) { io.out('no match\n'); return 1; }
  io.out(hits.map((h, i) => `${String(i + 1).padStart(3)}  at ${h.at}  ${JSON.stringify(h.match)}${h.groups.length ? `  ${h.groups.map((g, k) => `$${k + 1}=${JSON.stringify(g)}`).join(' ')}` : ''}${Object.keys(h.named).length ? `  ${Object.entries(h.named).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ')}` : ''}`).join('\n') + '\n');
  return 0;
});
def('clear', 'clear', 'Clears this pane (Ctrl+L).', async (_a, io) => { io.out('\x1bc'); return 0; });
def('nano', 'nano file', 'Edits a text file: Ctrl+S saves, Ctrl+X closes. Open files open read-only.', async (a, _io, sh) => {
  if (!a[0]) throw new ShError('say which file, for example nano notes.txt');
  const p = await sh.at(a[0]); if (!p) throw new ShError(`${a[0]}: ${sh.wrong}`);
  const text = (await sh.fs.read(p)) ?? '';
  if (await sh.fs.isDir(p)) throw new ShError(`${a[0]} is a folder`);
  await editor(sh, p, text, false); return 0;
});
def('less', 'less file  (or … | less)', 'Shows text a screen at a time: arrows and Page keys scroll, / finds, q closes.', async (a, io, sh) => {
  const p = a[0] ? await sh.at(a[0]) : '';
  const text = a[0] ? await sh.fs.read(p) : io.stdin;
  if (text === null) throw new ShError(a[0] ? `${a[0]}: no such file` : 'give a file, or pipe something in: grep -r x | less');
  await editor(sh, p || '(piped text)', text, true); return 0;
});
BUILTINS.more = (args, io, sh) => app.less.cmd(args, io, sh);
// the old way of working, when grep, wc, sed and cat are given no file and nothing is piped in
// grepdocs PATTERN FLAGS OPTIONS: grep has already made the pattern a regular expression (basic, -E or -F, with -w -x
// -i), so a pattern finds the same lines here as in a file; OPTIONS are grep's -v -n -c -l -o -q
def('grepdocs', '', '', async (a, io) => {
  const [src = '', flags = '', o = ''] = a, re = new RegExp(src, flags), has = (c: string) => o.includes(c);
  let hits = 0;
  for (const [name, id] of fileNames()) {
    let count = 0;
    (await pageTexts(id)).forEach((t, p) => t.split(/\r?\n/).forEach((line, k) => {
      if (re.test(line) === has('v')) return;
      count++; hits++;
      if (has('l') || has('c') || has('q')) return;
      const at = `${name}:p${p + 1}:${has('n') ? `${k + 1}:` : ''} `;
      if (has('o')) { for (const m of line.matchAll(new RegExp(re.source, re.flags + 'g'))) if (m[0]) io.out(at + m[0] + '\n'); }
      else io.out(at + line + '\n');
    }));
    if (has('l') && count) io.out(name + '\n');
    if (has('c')) io.out(`${name}:${count}\n`);
  }
  if (!hits && !has('q') && !has('c')) io.err('not found in the open files\n');
  return hits ? 0 : 1;
});
// the same text cat /files/NAME gives, so wc counts the same characters either way
def('wcdoc', '', '', async (_a, io) => {
  const t = await pageTexts(active()), all = t.map(x => x.replace(/\s+$/, '') + '\n').join('\f');
  io.out(`${plural(t.length, 'page')}, ${plural((all.match(/\S+/g) ?? []).length, 'word')}, ${plural([...all].length, 'character')}\n`); return 0;
});
def('page', '', '', async (a, io) => {
  const id = active(), ps = pagesOf(a[0], id), texts = await pageTexts(id), shown = ps.map(p => texts[p]);
  if (shown.every(t => !t.trim())) { io.err(`${ps.length > 1 ? 'these pages have' : 'this page has'} no text: scanned pages need Make searchable (OCR) first\n`); return 1; }
  io.out(shown.map(t => t.replace(/\s*$/, '\n')).join('\f')); return 0;
});
def('seddoc', '', '', async (a, io) => {
  const id = active(); let find: RegExp, replace: string;
  try { ({ find, replace } = parseSed(a[0])); } catch (e) { throw new ShError((e as Error).message); }
  let n = 0;
  for (const [i, pg] of drawings.allPages(id)) { const next = structuredClone(pg), k = replaceInPage(next, find, replace); if (k) { n += k; drawings.change(id, i, q => Object.assign(q, next)); } }
  if (n) { refresh('doc'); io.out(`replaced ${plural(n, 'match')} in the text you typed in PDFBrick; Ctrl+Z in Edit or Draw goes back\n`); return 0; }
  const inPdf = (await pageTexts(id)).reduce((c, t) => c + (t.match(new RegExp(find.source, find.flags.includes('i') ? 'gi' : 'g'))?.length ?? 0), 0);
  io.err(inPdf ? `found ${plural(inPdf, 'match')} in the PDF's own text; that text is changed a line at a time in Edit (click a line and type)\n` : 'not found\n');
  return 1;
});
// every tool by name, run, tools, mount and umount (toolcmds.ts); after the commands above, so they keep their names
registerToolCommands(def, name => name in app, fileNames, () => state.activeDoc);
registerAppCommands(def, active);
def('record', 'record start NAME | record stop', 'Keeps the commands that match what you do in tool windows; record stop saves them as ~/NAME.sh (run it again with: sh ~/NAME.sh).', async (a, io, sh) => {
  if (a[0] === 'start') {
    const name = (a[1] ?? 'recording').replace(/\.sh$/, '');
    if (!/^[\w.-]+$/.test(name)) throw new ShError('a plain name, like monthly-report');
    recording = { name, lines: [] }; io.out(`recording: use tools from their windows, then type record stop (saved as ~/${name}.sh)\n`); return 0;
  }
  if (a[0] === 'stop') {
    if (!recording) throw new ShError('nothing is being recorded (record start NAME begins)');
    const r = recording; recording = null;
    if (!r.lines.length) { io.out('nothing was recorded: no tool was used from its window\n'); return 1; }
    /* (a recording never takes the place of one that is there) */
    let as = r.name; for (let n = 2; await sh.fs.info(`/home/${as}.sh`); n++) as = `${r.name}-${n}`;
    const p = `/home/${as}.sh`, text = `# recorded ${new Date().toLocaleString()}: run with sh ~/${as}.sh\n${r.lines.join('\n')}\n`;
    if (!(await sh.fs.write(p, text))) throw new ShError(`~/${as}.sh: ${sh.fs.whyNot?.(p) ?? 'not written'}`);
    io.out(`saved ${r.lines.length} command${r.lines.length === 1 ? '' : 's'} as ~/${as}.sh${as !== r.name ? ` (${r.name}.sh was there already)` : ''}\n`); return 0;
  }
  io.out(recording ? `recording ${recording.lines.length} command${recording.lines.length === 1 ? '' : 's'} so far (record stop saves them)\n` : 'not recording (record start NAME begins)\n');
  return 0;
});

// ---------------------------------------------------------------- panel
interface Pane { el: HTMLElement; sh: Shell; out: HTMLElement; input: HTMLInputElement; busy: boolean; hpos: number; /** the line being typed, kept while older ones are looked at */ draft: string; /** nano is open here with changes not saved: asks, and says whether it may be closed */ leave?: () => Promise<boolean> }
let panel: HTMLElement | null = null;
const panes: Pane[] = [];
/** A dim line in the Terminal, if it is open (the command a window just did). */
export function note(text: string) { const p = panes[0]; if (p) write(p, `# ${text}\n`, 'dim'); }
/** record start NAME: the commands window actions match are kept, and record stop saves them as ~/NAME.sh. */
let recording: { name: string; lines: string[] } | null = null;
/** A window action's command: shown, and kept while recording. */
export function did(command: string) {
  note(t('same as: {command}', { command }));
  if (recording) recording.lines.push(command);
}

const promptLine = (sh: Shell) => `${sh.cwd === '/home' ? '~' : sh.cwd.replace(/^\/home\//, '~/')}$`;
const ICON = {
  split: '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>',
  bottom: '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/></svg>',
  right: '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/></svg>',
  close: '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

/** Whether these panes may go: text typed in nano and not saved is asked about first, as for a document. */
let asking = false;
async function mayClose(list: Pane[]): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try { for (const p of list) if (p.leave && !(await p.leave())) return false; return true; } finally { asking = false; }
}
export function toggleTerminal(force?: boolean) {
  const open = force ?? !panel;
  if (!open && panes.some(p => p.leave)) { void mayClose([...panes]).then(ok => { if (ok) { panes.forEach(p => { p.leave = undefined; }); toggleTerminal(false); } }); return; }
  if (!open) { panel?.remove(); panel = null; panes.length = 0; document.querySelector('.app')?.classList.remove('term-right'); document.querySelector('[data-act="terminal"]')?.setAttribute('aria-pressed', 'false'); return; }
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'terminal'; panel.setAttribute('aria-label', t('Terminal'));
    panel.innerHTML = `<div class="term-grip" role="separator" aria-label="${esc(t('Resize the Terminal'))}" tabindex="0"></div>
      <div class="term-head"><span>${esc(t('Terminal'))}</span><span class="dim">${esc(t('sh with text tools and PDF commands · help lists them'))}</span><div class="spacer"></div>
        <button class="iconbtn press" data-term="split" aria-pressed="false" title="${esc(t('Two panes side by side'))}">${ICON.split}</button>
        <button class="iconbtn press" data-term="dock" title="">${ICON.right}</button>
        <button class="iconbtn press" data-term="close" aria-label="${esc(t('Close Terminal'))}" title="${esc(t('Close (Ctrl+`)'))}">${ICON.close}</button></div>
      <div class="term-panes"></div>`;
    wirePanel(panel);
    place();
    addPane();
    if (layout.split) addPane();
    paintHead();
  }
  document.querySelector('[data-act="terminal"]')?.setAttribute('aria-pressed', 'true');
  panes[0]?.input.focus();
}

function place() {
  if (!panel) return;
  const appEl = document.querySelector<HTMLElement>('.app')!, row = appEl.querySelector<HTMLElement>('.wsrow');
  appEl.classList.toggle('term-right', layout.dock === 'right');
  panel.dataset.dock = layout.dock;
  if (layout.dock === 'right' && row) row.append(panel);
  else appEl.insertBefore(panel, appEl.querySelector('.status'));
  size();
}
function size() {
  if (!panel) return;
  const max = layout.dock === 'right' ? innerWidth - 320 : innerHeight - 220;
  if (layout.dock === 'right') { layout.w = Math.max(300, Math.min(layout.w, max)); panel.style.width = `${layout.w}px`; panel.style.height = ''; }
  else { layout.h = Math.max(120, Math.min(layout.h, max)); panel.style.height = `${layout.h}px`; panel.style.width = ''; }
}
function paintHead() {
  if (!panel) return;
  const s = panel.querySelector<HTMLElement>('[data-term="split"]')!, d = panel.querySelector<HTMLElement>('[data-term="dock"]')!;
  s.setAttribute('aria-pressed', String(panes.length > 1)); s.title = panes.length > 1 ? t('Back to one pane') : t('Two panes side by side'); s.setAttribute('aria-label', s.title);
  d.innerHTML = layout.dock === 'right' ? ICON.bottom : ICON.right; d.title = layout.dock === 'right' ? t('Dock at the bottom') : t('Dock on the right'); d.setAttribute('aria-label', d.title);
}

function wirePanel(p: HTMLElement) {
  p.querySelector('.term-head')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-term]')?.dataset.term;
    if (b === 'close') toggleTerminal(false);
    if (b === 'dock') { layout.dock = layout.dock === 'right' ? 'bottom' : 'right'; saveLayout(); place(); paintHead(); panes[0]?.input.focus(); }
    if (b === 'split') void (async () => {
      const x = panes.length > 1 ? panes.at(-1)! : null;
      if (x) { if (!(await mayClose([x])) || !panes.includes(x)) return; panes.splice(panes.indexOf(x), 1); x.el.remove(); } else addPane();
      layout.split = panes.length > 1; saveLayout(); paintHead(); panes.at(-1)?.input.focus();
    })();
  });
  // drag the edge to resize; arrows on the focused edge do it from the keyboard
  const grip = p.querySelector<HTMLElement>('.term-grip')!;
  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); p.classList.add('dragging');
    const x0 = e.clientX, y0 = e.clientY, w0 = layout.w, h0 = layout.h;
    const move = (m: PointerEvent) => { if (layout.dock === 'right') layout.w = w0 + (x0 - m.clientX); else layout.h = h0 + (y0 - m.clientY); size(); };
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); p.classList.remove('dragging'); saveLayout(); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
  });
  grip.addEventListener('keydown', e => {
    const k: Record<string, number> = layout.dock === 'right' ? { ArrowLeft: 24, ArrowRight: -24 } : { ArrowUp: 24, ArrowDown: -24 };
    const d = k[e.key]; if (!d) return;
    e.preventDefault(); if (layout.dock === 'right') layout.w += d; else layout.h += d; size(); saveLayout();
  });
  /* (once: the panel is built again on every open, and a listener a build added would keep that closed panel alive) */
  if (!resizing) { resizing = true; addEventListener('resize', () => { if (panel) size(); }); }
}
let resizing = false;

function addPane() {
  const el = document.createElement('div'); el.className = 'term-pane';
  el.innerHTML = `<div class="term-out" role="log" aria-live="polite" tabindex="-1"></div>
    <label class="term-in"><span class="term-ps"></span><input aria-label="${esc(t('Command'))}" autocomplete="off" spellcheck="false"></label>`;
  panel!.querySelector('.term-panes')!.append(el);
  const sh = new Shell(fs, app);
  sh.cwd = '/files'; sh.vars.set('PWD', '/files'); sh.history = history;
  const pane: Pane = { el, sh, out: el.querySelector('.term-out')!, input: el.querySelector('input')!, busy: false, hpos: history.length, draft: '' };
  panes.push(pane);
  el.querySelector('.term-ps')!.textContent = promptLine(sh);
  wirePane(pane);
  if (panes.length === 1) write(pane, controller.list().length ? 'ls lists the open files, help lists the commands. Try: grep -i total * | sort | uniq -c\n' : 'help lists the commands. Open a PDF and it appears in /files.\n', 'dim');
  return pane;
}

/** Output, as text: \f between pages shows as a rule, ESC c clears the pane. */
function write(p: Pane, s: string, kind?: 'err' | 'dim' | 'cmd') {
  if (s.includes('\x1bc')) { p.out.textContent = ''; s = s.split('\x1bc').pop()!; if (!s) return; }
  const parts = s.split('\f');
  parts.forEach((t, i) => {
    if (i) { const hr = document.createElement('div'); hr.className = 'term-page'; p.out.append(hr); }
    if (!t) return;
    const last = p.out.lastElementChild as HTMLElement | null;
    if (last && last.tagName === 'SPAN' && (last.dataset.k ?? '') === (kind ?? '') && last.textContent!.length < 20000) last.textContent += t;
    else { const sp = document.createElement('span'); if (kind) { sp.className = kind; sp.dataset.k = kind; } sp.textContent = t; p.out.append(sp); }
  });
  while (p.out.childElementCount > 3000) p.out.firstElementChild!.remove();
  p.out.scrollTop = p.out.scrollHeight;
}

/* Lines pasted together stay several lines, shown with a sign between them, and run in turn when Enter is pressed. The
   box dropped the line ends, and two commands became one (rm a.txt and b.txt on the next line: rm a.txt b.txt) */
const NL = '\u23ce', shownLine = (s: string) => s.replace(/\n/g, NL), typedLine = (s: string) => s.replace(/\u23ce/g, '\n');
async function run(p: Pane, line: string) {
  write(p, `${promptLine(p.sh)} `, 'dim'); write(p, line + '\n', 'cmd');
  if (!line.trim()) return;
  history.splice(0, history.length, ...[...history.filter(h => h !== line), line].slice(-300)); panes.forEach(q => { q.hpos = history.length; });
  try { localStorage.setItem(HKEY, JSON.stringify(history)); } catch { /* not fatal */ }
  p.busy = true; p.el.classList.add('busy'); p.input.placeholder = t('running… Ctrl+C stops it');
  // output arrives in bits: let the page breathe between them
  let pending = '', perr = '', timer = 0;
  const flush = () => { timer = 0; if (pending) write(p, pending); if (perr) write(p, perr, 'err'); pending = perr = ''; };
  const io: Io = { stdin: null, out: s => { pending += s; if (!timer) timer = requestAnimationFrame(flush); }, err: s => { flush(); perr += s; flush(); } };
  try { await p.sh.run(line, io); }
  finally {
    if (timer) cancelAnimationFrame(timer); flush();
    p.busy = false; p.el.classList.remove('busy'); p.input.placeholder = '';
    p.el.querySelector('.term-ps')!.textContent = promptLine(p.sh);
    p.input.focus();
  }
  if (p.sh.exited) { p.sh.exited = false; toggleTerminal(false); (document.querySelector('[data-act="terminal"]') as HTMLElement | null)?.focus(); }
}

async function complete(p: Pane) {
  const v = p.input.value.slice(0, p.input.selectionStart ?? p.input.value.length), rest = p.input.value.slice(v.length);
  // the word being typed: anything up to the last unescaped space or separator (a\;b is one word)
  const m = /(^|[\s|;&(<>])((?:\\.|[^\s|;&()<>"'\\])*)$/.exec(v);
  /* (inside a quote that is still open there is nothing to complete) */
  if (!m) return;
  const word = m[2], before = v.slice(0, v.length - word.length);
  const typed = shellUnescape(word), first = !/\S/.test(before.replace(/.*[|;&(]/, ''));
  let pool: string[];
  const cmdWord = before.replace(/.*[|;&(]/, '').trim().split(/\s+/)[0] ?? '';
  if (first && !word.includes('/')) pool = [...new Set([...Object.keys(BUILTINS), ...Object.keys(app).filter(k => app[k].help), ...p.sh.funcs.keys(), ...p.sh.aliases.keys()])];
  else if (word.startsWith('--')) pool = await flagsFor(cmdWord === 'run' ? before.trim().split(/\s+/)[1] ?? '' : cmdWord, state.activeDoc);
  else {
    const cut = typed.lastIndexOf('/'), dir = cut >= 0 ? typed.slice(0, cut + 1) : '';
    const names = (await p.sh.fs.list(p.sh.path(dir || '.'))) ?? [];
    pool = names.map(n => dir + n);
  }
  const hits = pool.filter(h => h.toLowerCase().startsWith(typed.toLowerCase())).sort();
  // names go in escaped (Quarter;1.txt becomes Quarter\;1.txt), so the shell reads them as one file name
  const put = (s: string, done: boolean) => { const q = /^~(\/|$)/.test(word) ? s.slice(0, 1) + shellEscape(s.slice(1)) : shellEscape(s), end = done && !s.endsWith('/') ? ' ' : ''; p.input.value = before + q + end + rest; const at = (before + q + end).length; p.input.setSelectionRange(at, at); };
  if (hits.length === 1) put(hits[0], true);
  else if (hits.length > 1) { const c = commonStart(hits); if (c.length > typed.length) put(c, false); else write(p, hits.map(h => h.split('/').filter(Boolean).pop() + (h.endsWith('/') ? '/' : '')).join('  ') + '\n', 'dim'); }
}

function wirePane(p: Pane) {
  const input = p.input;
  p.el.addEventListener('mousedown', e => { if (!(e.target as HTMLElement).closest('.term-out') || !getSelection()?.toString()) setTimeout(() => { if (!getSelection()?.toString() && !p.el.querySelector('.term-editor')) input.focus(); }); });
  input.addEventListener('keydown', e => {
    if (e.key === 'c' && e.ctrlKey && !e.shiftKey) {
      if (input.selectionStart !== input.selectionEnd) return; /* copy what is selected */
      e.preventDefault();
      if (p.busy) { p.sh.stop = true; return; }
      write(p, `${promptLine(p.sh)} ${input.value}^C\n`, 'dim'); input.value = ''; return;
    }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); p.out.textContent = ''; return; }
    if (e.key === 'Tab') { e.preventDefault(); void complete(p); return; }
    if (p.busy) { if (e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'Enter') { const v = typedLine(input.value); input.value = ''; void run(p, v); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (p.hpos >= history.length) p.draft = input.value; p.hpos = Math.max(0, p.hpos - 1); input.value = shownLine(history[p.hpos] ?? p.draft); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (p.hpos >= history.length) return; p.hpos++; input.value = p.hpos >= history.length ? p.draft : shownLine(history[p.hpos]); }
    else if (e.key === 'Escape') { e.preventDefault(); if (input.value) input.value = ''; else toggleTerminal(false); }
  });
  input.addEventListener('paste', e => {
    const s = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    if (!s.includes('\n')) return;
    e.preventDefault(); input.setRangeText(shownLine(s), input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
  });
}

// ---------------------------------------------------------------- nano and less
/** Opens the editor (or, read-only, the viewer) over a pane; resolves when it closes. */
function editor(sh: Shell, path: string, text: string, viewOnly: boolean): Promise<void> {
  const p = panes.find(q => q.sh === sh) ?? panes[0];
  if (!p) return Promise.resolve();
  const writable = !viewOnly && (path.startsWith('/home/'));
  const ed = document.createElement('div'); ed.className = 'term-editor';
  const shown = path.startsWith('/home/') ? '~' + path.slice(5) : path;
  ed.innerHTML = `<div class="ed-head"><b>${viewOnly ? 'less' : 'nano'}</b> <span>${esc(shown)}</span><span class="dim ed-state">${viewOnly ? '' : writable ? '' : esc(t('read-only (save a copy to ~ with Ctrl+S)'))}</span></div>
    <textarea spellcheck="false" ${viewOnly ? 'readonly' : ''} aria-label="${esc(viewOnly ? t('Text') : t('Editing {name}', { name: shown }))}"></textarea>
    <div class="ed-keys dim">${viewOnly ? `<b>q</b> ${esc(t('close'))} · <b>/</b> ${esc(t('find'))} · <b>n</b> ${esc(t('next'))} · ${esc(t('arrows, Page Up/Down, Home, End scroll'))}` : `<b>Ctrl+S</b> ${esc(t('save'))} · <b>Ctrl+X</b> ${esc(t('close'))} · <b>Ctrl+F</b> ${esc(t('find'))} · ${esc(t('Tab indents'))}`}</div>`;
  const ta = ed.querySelector('textarea')!; ta.value = text; ta.readOnly = true;
  p.el.append(ed); p.el.classList.add('editing');
  const state_ = ed.querySelector<HTMLElement>('.ed-state')!;
  let dirty = false, target = path, lastFind = '', was = text;
  ta.addEventListener('input', () => { dirty = true; state_.textContent = t('changed'); });
  const find = async (again: boolean) => {
    const q = again && lastFind ? lastFind : await ask(t('Find'), lastFind); if (!q) return; lastFind = q;
    const from = ta.selectionEnd, i = ta.value.toLowerCase().indexOf(q.toLowerCase(), from), at = i >= 0 ? i : ta.value.toLowerCase().indexOf(q.toLowerCase());
    if (at < 0) { state_.textContent = t('{text}: not found', { text: q }); return; }
    ta.focus(); ta.setSelectionRange(at, at + q.length);
    const line = ta.value.slice(0, at).split('\n').length; ta.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(ta).lineHeight || '18'));
  };
  /** A question in the editor's own bar (no browser dialogs). Resolves to the answer, or null on Esc. */
  const ask = (label: string, v: string, yesNo = false) => new Promise<string | null>(res => {
    const bar = document.createElement('label'); bar.className = 'ed-ask';
    bar.innerHTML = `<span>${esc(label)}</span>${yesNo ? '<span class="dim">y / n</span>' : '<input spellcheck="false">'}`;
    ed.insertBefore(bar, ed.querySelector('.ed-keys'));
    const inp = bar.querySelector('input');
    const end = (x: string | null) => { bar.remove(); ta.focus(); res(x); };
    if (inp) { inp.value = v; inp.focus(); inp.select(); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); end(inp.value); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(null); } }); }
    else { bar.tabIndex = 0; bar.focus(); bar.addEventListener('keydown', e => { e.preventDefault(); e.stopPropagation(); const k = e.key.toLowerCase(); if (k === 'y') end('y'); else if (k === 'n' || k === 'escape') end(null); }); }
  });
  /** Writes the text; false when it was not. What another pane or command wrote there since is not replaced unasked. */
  const save = async (): Promise<boolean> => {
    let to = target;
    if (!writable) { const n = await ask(t('Save a copy in ~ as'), (path.split('/').pop() ?? 'copy').replace(/\.pdf$/i, '.txt')); if (!n) return false; to = await sh.at(n.startsWith('/') ? n : `/home/${n.replace(/^~\//, '')}`); }
    const now = to ? await sh.fs.read(to) : null, mine = to === target ? was : null;
    if (now !== null && now !== mine && now !== ta.value && !(await ask(mine === null ? t('A file with this name is there already. Replace it?') : t('This file was changed since you opened it. Replace it with your text?'), '', true))) return false;
    const mineNow = ta.value;
    if (!(await sh.fs.write(to, mineNow))) { state_.textContent = t('not saved: {why}', { why: to ? fs.whyNot(to) : sh.wrong }); return false; }
    target = to; was = mineNow;
    dirty = ta.value !== mineNow; state_.textContent = t('saved {path}', { path: plainPath(to.replace(/^\/home/, '~')) }); return true;
  };
  p.leave = viewOnly ? undefined : async () => {
    if (!dirty) return true;
    const a = await (await import('../app/form')).askUnsaved(t('Save changes to {name}?', { name: shown }));
    return a === 'discard' || (a === 'save' && await save());
  };
  return new Promise(done => {
    const close = () => { p.leave = undefined; ed.remove(); p.el.classList.remove('editing'); p.input.focus(); done(); };
    ta.addEventListener('keydown', async e => {
      const k = e.key.toLowerCase();
      if (viewOnly && !e.ctrlKey) {
        if (k === 'q' || e.key === 'Escape') { e.preventDefault(); close(); }
        else if (k === '/') { e.preventDefault(); void find(false); }
        else if (k === 'n') { e.preventDefault(); void find(true); }
        else if (k === ' ') { e.preventDefault(); ta.scrollTop += ta.clientHeight - 20; }
        return;
      }
      if (e.ctrlKey && k === 's') {
        e.preventDefault();
        await save();
      } else if (e.ctrlKey && k === 'x') { e.preventDefault(); if (dirty && !(await ask(t('Close without saving the changes?'), '', true))) return; close(); }
      else if (e.ctrlKey && k === 'f') { e.preventDefault(); void find(false); }
      else if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); dirty = true; }
      else if (e.key === 'Escape') { e.preventDefault(); if (!dirty || (await ask(t('Close without saving the changes?'), '', true))) close(); }
    });
    // after the Enter that ran nano has finished, so it does not land in the text
    setTimeout(() => { ta.readOnly = viewOnly; ta.value = text; dirty = false; state_.textContent = viewOnly || writable ? '' : state_.textContent; ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; }, 60);
  });
}

/** Runs one line as the Terminal would, without its panel (Ask runs commands this way): what it printed, its errors and
 *  its exit code. The same commands, files and limits as a pane; output past 20,000 characters is cut. */
export async function runLine(line: string): Promise<{ code: number; out: string; err: string }> {
  const sh = new Shell(fs, app);
  sh.cwd = '/files'; sh.vars.set('PWD', '/files');
  let out = '', err = '';
  const cap = (s: string, add: string) => (s.length > 20_000 ? s : s + add);
  let code: number;
  try { code = await sh.run(line, { stdin: null, out: s => { out = cap(out, s); }, err: s => { err = cap(err, s); } }); }
  catch (e) { code = 1; err += (e as Error).message; }
  /* (a line run from Ask is kept in the Terminal's history too, so it can be run again there) */
  const end = history.length; history.push(line); panes.forEach(q => { if (q.hpos === end) q.hpos = history.length; }); try { localStorage.setItem(HKEY, JSON.stringify(history.slice(-500))); } catch { /* not kept */ }
  return { code, out: out.replace(/\x1bc/g, '').replace(/\f/g, '\n'), err };
}
