// Terminal: a shell panel in the window, docked at the bottom or on the right, one pane or two side by side.
// The language is sh (pipes, variables, if/for/while, functions, $( ), > files), the text tools are AdeeboShell's
// (grep sed awk sort uniq cut find xargs… see builtins.ts), and the PDF work is typed as commands too (rotate, delete,
// extract, merge…). It never runs Windows programs and never reaches the PC's folders: /files holds the open documents
// as text, read-only, and ~ is the Terminal's own folder, kept on this computer.
import { esc } from '../app/dom';
import { t } from '../i18n/i18n';
import { parsePages } from '../app/form';
import { state, controller, renderer, refresh } from '../app/state';
import { rotate, deletePages, reverse, extract } from '../core/ops';
import { drawings } from '../draw/store';
import { isEmpty } from '../draw/model';
import { findTools, toolById } from '../tools/registry';
import { parseSed, regexMatches, commonStart } from './parse';
import { replaceInPage } from '../text/replace';
import { Shell, BUILTINS, ShError, shellEscape, shellUnescape, type Io, type AppCmd, type Places, type CmdSpec, type CmdInput, type Def } from './sh';
import './builtins';
import './basics';
import { Folders, type OpenFiles, type Mounted } from './vfs';
import { mounts, lentMounts, mountNamed, listMount, readMount, writeMount, splitMount } from './mounts';
import { registerToolCommands, flagsFor } from './toolcmds';
import { registerAppCommands } from './appcmds';
import { registerFileCommands, READ_AS_TEXT, officeText } from './filecmds';
import { registerDevCommands } from './devcmds';
import { pageTextRead } from '../text/page-text';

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
  async text(name) { const id = fileNames().get(name); if (!id) return null; return (await pageTexts(id)).map(t => t.replace(/\s+$/, '') + '\n').join('\f'); },
  size(name) { const id = fileNames().get(name); return id ? controller.current(id).bytes.length : 0; },
  // when the document last changed in PDFBrick (opened, or its last edit)
  time(name) { const id = fileNames().get(name); return id ? controller.current(id).at : 0; },
  bytes(name) { const id = fileNames().get(name); return id ? controller.current(id).bytes : null; },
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
  names: () => [...mounts(), ...lentMounts()].map(m => m.name),
  async files(name) { const m = mountNamed(name); if (!m) return null; try { return (await listMount(m)).map(f => f.name); } catch { return null; } },
  async stat(name, file) { const m = mountNamed(name); if (!m) return null; try { const f = (await listMount(m)).find(x => x.name === file); return f ? { size: f.size, time: f.modified } : null; } catch { return null; } },
  async text(name, file) { const m = mountNamed(name); if (!m) return null; try { const b = await readMount(m, file); return /\.pdf$/i.test(file) ? await pdfText(b, `/mnt/${name}/${file}`) : READ_AS_TEXT.test(file) ? await officeText(file, b) : new TextDecoder().decode(b); } catch { return null; } },
  async bytes(name, file) { const m = mountNamed(name); if (!m) return null; try { return await readMount(m, file); } catch { return null; } },
  async write(name, file, text) {
    const m = mountNamed(name); if (!m) return null;
    // a name already there is never replaced: the file gets " (2)", and that is said, or it would look updated
    const used = await writeMount(m, file, new TextEncoder().encode(text));
    if (used !== file) note(t('{was} was there already, so this was written as {now}', { was: `/mnt/${name}/${file}`, now: `/mnt/${name}/${used}` }));
    return used;
  },
  writable: name => !!mountNamed(name)?.write,
};
const fs = new Folders(openFiles, data => { localStorage.setItem(FKEY, data); }, mounted);
try { fs.load(localStorage.getItem(FKEY)); } catch { /* none */ }
if (!fs.home.size || !fs.home.has('/home/readme.txt')) void fs.write('/home/readme.txt', 'This is ~, the Terminal\'s own folder. Files you make here stay on this computer.\n/files holds the open documents as text (read-only).\nTry:  ls /files   grep -i total /files/*   help\n');

// ---------------------------------------------------------------- PDF commands
const active = () => { if (!state.activeDoc) throw new ShError('no file is open (open one with: open)'); return state.activeDoc; };
/** Open files named by the words (with * and ?, or /files/… paths), or the one in view. */
function docsNamed(words: string[], sh: Shell) {
  const names = fileNames();
  if (!words.length) return state.activeDoc ? [state.activeDoc] : [];
  const out: string[] = [];
  for (const w of words) {
    const base = sh.path(w).startsWith('/files/') ? sh.path(w).slice(7) : w;
    const re = new RegExp(`^${base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
    for (const [n, id] of names) if (re.test(n) && !out.includes(id)) out.push(id);
  }
  if (!out.length) throw new ShError(`no open file matches ${words.join(' ')} (ls /files lists them)`);
  return out;
}
const pagesOf = (spec: string | undefined, id: string) => {
  if (!spec) throw new ShError('say which pages, for example 3-5 or 1,4');
  try { return parsePages(spec, controller.current(id).pageCount); } catch (e) { throw new ShError((e as Error).message); }
};
/** The Terminal's own commands. `window`: it works on the person's window (the file in view, the open files, a
 *  workspace, an editor), so a shell with no window (an AI agent's) does not have it. */
type Cmd = { cmd: AppCmd; help: string; usage: string } & CmdSpec;
const app: Record<string, Cmd> = {};
const def: Def = (name, usage, help, cmd, o) => { app[name] = { cmd, usage, help, ...(typeof o === 'boolean' ? (o ? { window: true } : {}) : o ?? {}) }; };
const inWindow = (name: string, usage: string, help: string, cmd: AppCmd, o?: CmdSpec) => def(name, usage, help, cmd, { ...o, window: true });

inWindow('open', 'open [name | /mnt/FOLDER/file] [--page N]', 'Shows an open file, opens a file from a mounted folder (at a page), or chooses files to open.', async (a, io, sh) => {
  const pg = a.findIndex(x => x === '--page' || x.startsWith('--page=')), page = pg < 0 ? undefined : Number(a[pg].includes('=') ? a[pg].slice(7) : a[pg + 1]);
  if (pg >= 0) { if (!Number.isInteger(page) || page! < 1) throw new ShError('--page takes a page number'); a = a.filter((_, i) => i !== pg && (a[pg].includes('=') || i !== pg + 1)); }
  const m = a[0] ? splitMount(sh.path(a[0])) : null;
  /* (a file in a mounted folder opens as a file from the PC does, at its page) */
  if (m?.file) { await (await import('../search/folders')).openIndexed(`${m.m.path.replace(/[\\/]+$/, '')}\\${m.file}`, page); io.out(`opened ${m.file}${page ? ` at page ${page}` : ''}\n`); return 0; }
  if (!a.length) { const { openFiles: pick } = await import('../app/actions'); await pick(); return 0; }
  const [id] = docsNamed(a, sh); const { switchDoc } = await import('../app/actions'); switchDoc(id); io.out(`showing ${controller.get(id).name}\n`); return 0;
});
def('info', 'info [file] [--json]', 'A file\'s facts: pages, size, page sizes, title and author, locked, signed, form fields, links, attachments, words, scanned pages, and whether an open file is saved (--json: one line of JSON each, for scripts).', async (a, io, sh) => {
  const json = a.includes('--json'); a = a.filter(x => x !== '--json');
  const { pdfFacts } = await import('./filecmds');
  /* (open files by name, or files by path: /files/…, /mnt/NAME/…) */
  const onDisk = await filesOnDisk(a, sh);
  if (onDisk && !onDisk.length) throw new ShError('name a file, for example info /mnt/Docs/report.pdf');
  const list = onDisk ?? (a.length ? docsNamed(a, sh) : [active()]).map(id => ({ name: controller.get(id).name, path: `/files/${controller.get(id).name}`, bytes: controller.current(id).bytes, saved: !(controller.isDirty(id) || drawings.isDirty(id)) }));
  for (const f of list) {
    const saved = 'saved' in f ? f.saved : undefined;
    if (!/\.pdf$/i.test(f.name)) { io.out(json ? JSON.stringify({ file: f.path, name: f.name, bytes: f.bytes.length }) + '\n' : `${f.name}: ${(f.bytes.length / 1024).toFixed(0)} KB, not a PDF (text reads it)\n`); continue; }
    const r = await pdfFacts(f.path, f.bytes);
    io.out(json ? JSON.stringify({ ...r.data, name: f.name, ...(saved !== undefined ? { saved } : {}) }) + '\n' : `${r.text}${saved === false ? ' Not saved yet.' : ''}\n`);
  }
  return 0;
});
def('pages', 'pages [file] [--json]', 'How many pages the file in view (or a file in a folder) has, and their size (--json: each page\'s size in mm and turn).', async (a, io, sh) => {
  const json = a.includes('--json'), named = a.filter(x => x !== '--json');
  const say = (list: { size: { width: number; height: number }; rotation: number }[]) => {
    if (json) { list.forEach((p, i) => io.out(JSON.stringify({ page: i + 1, width_mm: Math.round(p.size.width / 72 * 254) / 10, height_mm: Math.round(p.size.height / 72 * 254) / 10, rotation: p.rotation * 90 }) + '\n')); return; }
    const sizes = new Map<string, number>();
    for (const p of list) { const k = `${Math.round(p.size.width / 72 * 25.4)} × ${Math.round(p.size.height / 72 * 25.4)} mm`; sizes.set(k, (sizes.get(k) ?? 0) + 1); }
    io.out(`${plural(list.length, 'page')}: ${[...sizes].map(([k, n]) => `${n} × ${k}`).join(', ')}\n`);
  };
  const onDisk = await filesOnDisk(named, sh);
  if (onDisk) {
    if (!onDisk.length) throw new ShError('name a PDF, for example pages /mnt/Docs/report.pdf');
    for (const f of onDisk) { if (onDisk.length > 1 && !json) io.out(`${f.name}: `); await renderer.withDoc(f.bytes, async (_e, doc) => say(doc.pages)); }
    return 0;
  }
  const id = active(), r = controller.current(id), l = await renderer.sync(id, r.id, r.bytes);
  say(l.doc.pages); return 0;
});
/** Files named by path in a folder (/mnt/NAME/file), read from disk: for a shell with no window always (null never),
 *  else only when every word is such a path (null: they are open files). */
async function filesOnDisk(words: string[], sh: Shell): Promise<{ name: string; path: string; bytes: Uint8Array }[] | null> {
  const paths = words.map(w => sh.path(w));
  if (!sh.places && (!paths.length || !paths.every(p => p.startsWith('/mnt/')))) return null;
  const out: { name: string; path: string; bytes: Uint8Array }[] = [];
  for (const p of paths) {
    const b = await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p);
    if (!b) throw new ShError(`${p}: no such file${sh.places ? ' in the agents\' folders (ls /mnt lists them)' : ''}`);
    out.push({ name: p.split('/').pop()!, path: p, bytes: b });
  }
  return out;
}
/** Delete, reverse and rotate change pages: editable drawings are kept per page, so they would land on the wrong ones. */
function noDrawings(id: string, what: string) {
  if ([...drawings.allPages(id).values()].some(p => !isEmpty(p)))
    throw new ShError(`this file has drawings you can still edit; ${what} would put them on the wrong pages. Flatten them in Draw first, or use the Pages tool, which offers to.`);
}
inWindow('rotate', 'rotate pages 90|180|270', 'Turns pages of the file in view clockwise.', async (a, io) => {
  const id = active(), deg = Number(a[1]);
  if (![90, 180, 270].includes(deg)) throw new ShError('say how far: 90, 180 or 270, for example rotate 3-5 90');
  // the Rotate tool in the app flattens drawings first too: they would stay upright on a turned page
  noDrawings(id, 'turning pages');
  const p = pagesOf(a[0], id); await controller.apply(id, rotate(p, deg as 90)); io.out(`rotated ${plural(p.length, 'page')}\n`); return 0;
});
inWindow('delete', 'delete pages', 'Removes pages from the file in view (undo brings them back).', async (a, io) => {
  const id = active(), p = pagesOf(a[0], id);
  if (p.length >= controller.current(id).pageCount) throw new ShError('that would remove every page');
  noDrawings(id, 'removing pages');
  await controller.apply(id, deletePages(p)); io.out(`removed ${plural(p.length, 'page')}; undo brings them back\n`); return 0;
});
inWindow('extract', 'extract pages [-o name.pdf]', 'Copies pages into a new file (it opens as a tab).', async (a, io) => {
  const id = active(), p = pagesOf(a[0], id), o = a.findIndex(x => x === '-o' || x === '--out');
  if (o >= 0 && !a[o + 1]) throw new ShError('-o needs a name for the new file');
  const name = o >= 0 ? a[o + 1] : `${controller.get(id).name.replace(/\.pdf$/i, '')} pages ${a[0]}.pdf`;
  await settled(id);
  const bytes = await extract(controller.current(id).bytes, p);
  const { openFiles: add } = await import('../app/actions'); for (const opened of await add([{ name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes }])) controller.get(opened).savedRevisionId = null;
  io.out(`copied ${plural(p.length, 'page')} into ${name}\n`); return 0;
});
inWindow('reverse', 'reverse', 'Puts the pages of the file in view in the opposite order.', async (_a, io) => { const id = active(); noDrawings(id, 'reversing'); await controller.apply(id, reverse(controller.current(id).pageCount)); io.out('reversed the page order\n'); return 0; });
inWindow('merge', 'merge files -o name.pdf', 'Combines open files (names can use * and ?) into a new file.', async (a, io, sh) => {
  const o = a.findIndex(x => x === '-o' || x === '--out'), name = o >= 0 ? a[o + 1] : '', words = a.filter((_, i) => i !== o && i !== o + 1);
  if (!name) throw new ShError('name the new file with -o, for example merge *.pdf -o all.pdf');
  if (!words.length) throw new ShError('say which open files to combine, for example merge *.pdf -o all.pdf');
  const ids = docsNamed(words, sh);
  /* as the Merge tool does: bookmarks, form fields and page labels come too */
  const { merge } = await import('../core/ops'), list: { name: string; bytes: Uint8Array }[] = [];
  let pages = 0;
  for (const id of ids) { sh.tick(); await settled(id); const c = controller.current(id); pages += c.pageCount; list.push({ name: controller.get(id).name, bytes: c.bytes }); }
  const bytes = list.length > 1 ? await merge(list.slice(1)).run(list[0].bytes) : list[0].bytes.slice();
  const { openFiles: add } = await import('../app/actions'); for (const opened of await add([{ name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes }])) controller.get(opened).savedRevisionId = null;
  io.out(`merged ${plural(ids.length, 'file')} into ${name} (${plural(pages, 'page')})\n`); return 0;
});
inWindow('undo', 'undo', 'Undoes the last page change.', async (_a, io) => { controller.undo(active()); io.out('undone\n'); return 0; });
inWindow('redo', 'redo', 'Does it again.', async (_a, io) => { controller.redo(active()); io.out('redone\n'); return 0; });
inWindow('save', 'save', 'Saves the file in view (like Ctrl+S).', async () => { const { saveActive } = await import('../app/actions'); await saveActive(); return 0; });
inWindow('tool', 'tool name', 'Opens any tool, for example tool compress.', async (a, io) => {
  const [t] = findTools(a.join(' ')); if (!t) throw new ShError('no tool by that name; try part of it, for example tool ocr');
  io.out(`opening ${t.label}…\n`); const { runTool } = await import('../app/actions'); await runTool(t.id); return 0;
});
inWindow('index', 'index [add documents|downloads|desktop|pick | remove FOLDER | recheck | forget] [--json]', 'The folders Ask, Your files and search read, how many files each holds and when they were last read; add, remove, recheck or forget (the index only: no file is touched).', async (a, io) => {
  const F = await import('../search/folders'), json = a.includes('--json'), w = a.filter(x => x !== '--json');
  if (w[0] === 'add') { const got = await F.addFolders(w.slice(1).length ? w.slice(1) : ['pick']); io.out(got.length ? `added ${got.join(', ')} (it is read now)\n` : 'nothing added\n'); if (got.length) void F.refreshIndex(); return got.length ? 0 : 1; }
  if (w[0] === 'remove') { if (!w[1]) throw new ShError('say which folder: index lists them'); const { folders } = await F.indexFolders(), hit = folders.find(f => f.toLowerCase() === w.slice(1).join(' ').toLowerCase()); if (!hit) throw new ShError(`${w.slice(1).join(' ')} is not one of the folders (index lists them)`); await F.removeFolder(hit); io.out(`removed ${hit} from the index (its files are not touched)\n`); return 0; }
  if (w[0] === 'recheck') { void F.refreshIndex(); io.out('reading the folders again (status says how far)\n'); return 0; }
  if (w[0] === 'forget') { await F.forgetIndex(); io.out('the index is forgotten; the folders are read again from the start\n'); void F.refreshIndex(); return 0; }
  if (w.length) throw new ShError('index, index add documents|downloads|desktop|pick, index remove FOLDER, index recheck or index forget');
  const [{ folders, when }, files] = await Promise.all([F.indexFolders(), F.indexed()]);
  const rows = folders.map(f => ({ folder: f, files: files.filter(x => x.folder === f).length }));
  io.out(json ? JSON.stringify({ folders: rows, read: when || null, reading: F.indexProgress() }) + '\n' : `${rows.map(r => `  ${r.folder}  (${r.files} file${r.files === 1 ? '' : 's'})`).join('\n') || '  no folders yet: index add documents'}\n${when ? `last read ${new Date(when).toLocaleString()}` : 'not read yet'}\n`);
  return 0;
});
/* the settings the shell may change: how the app looks and works. Agentic AI (its access and folders) is not among them
   (an agent must never open its own door), nor Intelligence (a provider would send text off this PC): Settings only. */
const CONFIG = ['theme', 'accent', 'density', 'textSize', 'motion', 'pageBackground', 'touch', 'explorerMenu', 'lang', 'openPdf', 'suggestions', 'undoMemory', 'packNetwork', 'packDev', 'packOffice', 'packFinance', 'packMaps', 'packResearch', 'packMedia'] as const;
export async function configChoices(): Promise<Record<string, string[]>> {
  const S = await import('../ui/settings');
  return Object.fromEntries(CONFIG.map(k => [k, (S.ALLOWED[k] ?? (k === 'lang' ? ['auto', 'en', 'fr', 'es', 'ar', 'bn', 'zh'] : ['on', 'off'])).map(String)]));
}
inWindow('config', 'config [get [NAME] | set NAME VALUE] [--json]', 'PDFBrick\'s settings (how it looks and works): config lists them with their values and choices, config set theme dark changes one. Agentic AI and Intelligence are changed only in Settings.', async (a, io) => {
  const S = await import('../ui/settings'), json = a.includes('--json'), w = a.filter(x => x !== '--json'), choices = await configChoices();
  const now = state.prefs as unknown as Record<string, unknown>;
  const find = (n: string) => CONFIG.find(k => k.toLowerCase() === n.toLowerCase().replace(/[-_ ]/g, ''));
  if (w[0] === 'set') {
    const n = w[1] ?? '', k = find(n);
    if (!k) { if (/agent|door|mcp|ai|intelligence|provider|model|key/i.test(n)) throw new ShError(`${n} is changed only by the person, in Settings (an agent's door or a provider is never opened from a command)`); throw new ShError(`no setting ${n}: config lists them`); }
    const raw = w.slice(2).join(' '), v = k === 'textSize' ? Number(raw) : raw;
    if (!choices[k].includes(String(v))) throw new ShError(`${k} is one of ${choices[k].join(', ')}`);
    const next = S.cleanPrefs({ ...now, [k]: v });
    state.prefs = next; S.applyPrefs(next); S.savePrefs(next); refresh('workspace');
    io.out(json ? JSON.stringify({ name: k, value: v }) + '\n' : `${k} is ${v} now\n`);
    return 0;
  }
  const list = (w[0] === 'get' && w[1] ? [find(w[1])].filter(Boolean) as string[] : [...CONFIG]);
  if (!list.length) throw new ShError(`no setting ${w[1]}: config lists them`);
  if (w.length && w[0] !== 'get') throw new ShError('config, config get NAME or config set NAME VALUE');
  io.out(json ? list.map(k => JSON.stringify({ name: k, value: now[k], choices: choices[k] })).join('\n') + '\n' : list.map(k => `  ${k.padEnd(16)}${String(now[k]).padEnd(14)}${choices[k].join(' | ')}`).join('\n') + '\n');
  return 0;
});
const WORKSPACES: (typeof state.workspace)[] = ['home', 'edit', 'draw', 'tools', 'inspect', 'research', 'publish', 'database', 'settings'];
inWindow('go', `go ${WORKSPACES.join('|')}`, 'Switches to a workspace.', async a => {
  const ws = a[0] as typeof state.workspace;
  if (!WORKSPACES.includes(ws)) throw new ShError(`choose ${WORKSPACES.join(', ')}`);
  state.workspace = ws; refresh('chrome', 'workspace', 'doc'); return 0;
});
inWindow('story', 'story', 'Opens Story.', async () => { (await import('../story/editor')).openStory(); return 0; });
inWindow('hash', 'hash [file]', 'SHA-256, SHA-1 and MD5 of an open file as saved bytes.', async (a, io, sh) => {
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
inWindow('nano', 'nano file', 'Edits a text file: Ctrl+S saves, Ctrl+X closes. Open files open read-only.', async (a, _io, sh) => {
  if (!a[0]) throw new ShError('say which file, for example nano notes.txt');
  const p = sh.path(a[0]), text = (await sh.fs.read(p)) ?? '';
  if (await sh.fs.isDir(p)) throw new ShError(`${a[0]} is a folder`);
  await editor(sh, p, text, false); return 0;
});
inWindow('less', 'less file  (or … | less)', 'Shows text a screen at a time: arrows and Page keys scroll, / finds, q closes.', async (a, io, sh) => {
  const p = a[0] ? sh.path(a[0]) : '';
  const text = a[0] ? await sh.fs.read(p) : io.stdin;
  if (text === null) throw new ShError(a[0] ? `${a[0]}: no such file` : 'give a file, or pipe something in: grep -r x | less');
  await editor(sh, p || '(piped text)', text, true); return 0;
});
BUILTINS.more = (args, io, sh) => app.less.cmd(args, io, sh);
// the old way of working, when grep, wc, sed and cat are given no file and nothing is piped in
// grepdocs PATTERN FLAGS OPTIONS: grep has already made the pattern a regular expression (basic, -E or -F, with -w -x
// -i), so a pattern finds the same lines here as in a file; OPTIONS are grep's -v -n -c -l -o -q
inWindow('grepdocs', '', '', async (a, io) => {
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
inWindow('wcdoc', '', '', async (_a, io) => {
  const t = await pageTexts(active()), all = t.map(x => x.replace(/\s+$/, '') + '\n').join('\f');
  io.out(`${plural(t.length, 'page')}, ${plural((all.match(/\S+/g) ?? []).length, 'word')}, ${plural([...all].length, 'character')}\n`); return 0;
});
inWindow('page', '', '', async (a, io) => {
  const id = active(), ps = pagesOf(a[0], id), texts = await pageTexts(id), shown = ps.map(p => texts[p]);
  if (shown.every(t => !t.trim())) { io.err(`${ps.length > 1 ? 'these pages have' : 'this page has'} no text: scanned pages need Make searchable (OCR) first\n`); return 1; }
  io.out(shown.map(t => t.replace(/\s*$/, '\n')).join('\f')); return 0;
});
inWindow('seddoc', '', '', async (a, io) => {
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
registerAppCommands(inWindow, active);
registerFileCommands(def);
registerDevCommands(def);
/* (two tools by the names people use for them: Annotate's highlight of words, and Fill forms from a spreadsheet) */
def('highlight', 'highlight FILE --text WORDS | --pattern email|phone|… [--color yellow|green|pink|blue] [--note TEXT] [--pages 1-3] [-o WHERE]', 'Highlights every place the words (or a pattern) are on the pages: real highlight annotations every PDF reader shows (Annotate, without its window).', (a, io, sh) => app.run.cmd(['annotate', ...a], io, sh));
def('fill', 'fill FORM.pdf --data SHEET.xlsx|csv [--map field=column …] [--one-per-row] [--lock] [-o WHERE]', 'Fills a form for every row of a sheet (Fill forms from a spreadsheet): columns named as the fields fill them, --map field=column for the others; one PDF with every row, or one a row; says which fields and columns did not match.', (a, io, sh) => {
  const out: string[] = [], maps: string[] = [];
  let each = false;
  for (let i = 0; i < a.length; i++) {
    const m = /^--(data|map)(?:=(.*))?$/.exec(a[i]);
    if (m) { const v = m[2] ?? a[++i] ?? ''; if (m[1] === 'data') out.push('--with', v); else maps.push(v); continue; }
    if (a[i] === '--one-per-row') { each = true; continue; }
    out.push(a[i]);
  }
  if (!out.includes('--with')) throw new ShError('name the sheet: fill FORM.pdf --data rows.csv');
  return app.run.cmd(['fill-many', ...out, `--out=${each ? 'each' : 'one'}`, ...(maps.length ? [`--map=${maps.join(',')}`] : [])], io, sh);
});
inWindow('record', 'record start NAME | record stop', 'Keeps the commands that match what you do in tool windows; record stop saves them as ~/NAME.sh (run it again with: sh ~/NAME.sh).', async (a, io, sh) => {
  if (a[0] === 'start') {
    const name = (a[1] ?? 'recording').replace(/\.sh$/, '');
    if (!/^[\w.-]+$/.test(name)) throw new ShError('a plain name, like monthly-report');
    recording = { name, lines: [] }; io.out(`recording: use tools from their windows, then type record stop (saved as ~/${name}.sh)\n`); return 0;
  }
  if (a[0] === 'stop') {
    if (!recording) throw new ShError('nothing is being recorded (record start NAME begins)');
    const r = recording; recording = null;
    if (!r.lines.length) { io.out('nothing was recorded: no tool was used from its window\n'); return 1; }
    const p = `/home/${r.name}.sh`, text = `# recorded ${new Date().toLocaleString()}: run with sh ~/${r.name}.sh\n${r.lines.join('\n')}\n`;
    if (!(await sh.fs.write(p, text))) throw new ShError(`~/${r.name}.sh: ${sh.fs.whyNot?.(p) ?? 'not written'}`);
    io.out(`saved ${r.lines.length} command${r.lines.length === 1 ? '' : 's'} as ~/${r.name}.sh\n`); return 0;
  }
  io.out(recording ? `recording ${recording.lines.length} command${recording.lines.length === 1 ? '' : 's'} so far (record stop saves them)\n` : 'not recording (record start NAME begins)\n');
  return 0;
});

// ---------------------------------------------------------------- panel
interface Pane { el: HTMLElement; sh: Shell; out: HTMLElement; input: HTMLInputElement; busy: boolean; hpos: number }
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

export function toggleTerminal(force?: boolean) {
  const open = force ?? !panel;
  /* (a pane closed stops its jobs) */
  if (!open) { for (const p of panes) p.sh.stopJobs(); panel?.remove(); panel = null; panes.length = 0; document.querySelector('.app')?.classList.remove('term-right'); document.querySelector('[data-act="terminal"]')?.setAttribute('aria-pressed', 'false'); return; }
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
    if (b === 'split') { if (panes.length > 1) { const x = panes.pop()!; x.sh.stopJobs(); x.el.remove(); } else addPane(); layout.split = panes.length > 1; saveLayout(); paintHead(); panes.at(-1)?.input.focus(); }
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
  const pane: Pane = { el, sh, out: el.querySelector('.term-out')!, input: el.querySelector('input')!, busy: false, hpos: history.length };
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

/** The settings that are passwords, by the catalog (a tool's form field that hides what is typed), once it is made:
 *  protect's --user and --owner among them. */
const secretFlags = new Set<string>();
/** A line with the values of its password settings shown as •••: those the catalog marks, and any flag named like one
 *  (--password, --owner-pw, --pin…). */
export const masked = (line: string) => {
  const named = line.replace(/(--[\w-]*(?:pass|pw|secret|pin|key)[\w-]*)(=|\s+)(?:'[^']*'|"[^"]*"|\S+)/gi, '$1$2•••');
  if (!secretFlags.size) return named;
  return named.replace(/(--([\w-]+))(=|\s+)('[^']*'|"[^"]*"|\S+)/g, (all, flag: string, name: string, sep: string) => secretFlags.has(name.toLowerCase()) ? `${flag}${sep}•••` : all);
};
/** The catalog made (it is warmed when the app starts; 2 s at most here), for masked. */
export const maskedNow = async (line: string) => { await Promise.race([shellCatalog({ window: false }).catch(() => undefined), new Promise(r => setTimeout(r, 2000))]); return masked(line); };
async function run(p: Pane, line: string) {
  write(p, `${promptLine(p.sh)} `, 'dim'); write(p, line + '\n', 'cmd');
  if (!line.trim()) return;
  /* (a password typed as a setting is kept in the history as •••, never as typed) */
  const kept = masked(line);
  history.splice(0, history.length, ...[...history.filter(h => h !== kept), kept].slice(-300)); panes.forEach(q => { q.hpos = history.length; });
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
  const m = /(^|[\s|;&(<>])((?:\\.|[^\s|;&()<>"'\\])*)$/.exec(v)!; const word = m[2], before = v.slice(0, v.length - word.length);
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
  const put = (s: string, done: boolean) => { const q = shellEscape(s), end = done && !s.endsWith('/') ? ' ' : ''; p.input.value = before + q + end + rest; const at = (before + q + end).length; p.input.setSelectionRange(at, at); };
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
    if (e.key === 'Enter') { const v = input.value; input.value = ''; void run(p, v); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); p.hpos = Math.max(0, p.hpos - 1); input.value = history[p.hpos] ?? ''; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); p.hpos = Math.min(history.length, p.hpos + 1); input.value = history[p.hpos] ?? ''; }
    else if (e.key === 'Escape') { e.preventDefault(); if (input.value) input.value = ''; else toggleTerminal(false); }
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
  let dirty = false, target = path, lastFind = '';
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
  return new Promise(done => {
    const close = () => { ed.remove(); p.el.classList.remove('editing'); p.input.focus(); done(); };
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
        if (!writable) { const n = await ask(t('Save a copy in ~ as'), (path.split('/').pop() ?? 'copy').replace(/\.pdf$/i, '.txt')); if (!n) return; target = sh.path(n.startsWith('/') || n.startsWith('~') ? n : `~/${n}`); }
        if (await sh.fs.write(target, ta.value)) { dirty = false; state_.textContent = t('saved {path}', { path: target.replace(/^\/home/, '~') }); }
        else state_.textContent = t('not saved: {why}', { why: fs.whyNot(target) });
      } else if (e.ctrlKey && k === 'x') { e.preventDefault(); if (dirty && !(await ask(t('Close without saving the changes?'), '', true))) return; close(); }
      else if (e.ctrlKey && k === 'f') { e.preventDefault(); void find(false); }
      else if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); dirty = true; }
      else if (e.key === 'Escape') { e.preventDefault(); if (!dirty || (await ask(t('Close without saving the changes?'), '', true))) close(); }
    });
    // after the Enter that ran nano has finished, so it does not land in the text
    setTimeout(() => { ta.readOnly = viewOnly; ta.value = text; dirty = false; state_.textContent = viewOnly || writable ? '' : state_.textContent; ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; }, 60);
  });
}

/** A shell with no window, for an AI agent: the same language, text tools and PDF tools as a pane, but its own folder
 *  ~ (kept only while the agent is connected), its own variables and folder, and /mnt holding the folders chosen for
 *  agents (`mnt`, through `places`). It never sees the person's open files or the file in view; commands that work on
 *  the window are not in it, and a tool's result goes into a folder, never into a tab. */
export function headlessShell(mnt: Mounted, places: Places, about: string): Shell {
  const own: OpenFiles = { names: () => [], text: async () => null, size: () => 0, time: () => 0 };
  const cmds: Record<string, Cmd> = {};
  for (const [k, v] of Object.entries(app)) {
    if (!v.window) { cmds[k] = v; continue; }
    /* (a window command that is also a tool, such as merge or rotate, runs as the tool on files) */
    if (toolById(k)?.load) cmds[k] = { usage: `${k} [FILES…] [settings] [-o WHERE]`, help: '', cmd: (a, io, sh) => app.run.cmd([k, ...a], io, sh) };
  }
  const sh = new Shell(new Folders(own, undefined, mnt), cmds);
  sh.places = places; sh.about = about;
  sh.cwd = '/mnt'; sh.oldpwd = '/mnt'; sh.vars.set('PWD', '/mnt'); sh.vars.set('USER', 'agent');
  return sh;
}
/** A PDF's pages' text, as /files and /mnt show it (cat, grep, wc). */
export const pdfPagesText = pdfText;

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
  history.push(masked(line)); try { localStorage.setItem(HKEY, JSON.stringify(history.slice(-500))); } catch { /* not kept */ }
  return { code, out: out.replace(/\x1bc/g, '').replace(/\f/g, '\n'), err };
}

/** One command of the shell as data, MindBot's ShellTool (Host.catalog, the door's shell): what Ask's Do and Auto, and
 *  an agent's investigate, plan with. */
export interface CatalogEntry { name: string; group?: string; what: string; inputs?: CmdInput[]; needs: 'look' | 'traffic' | 'act'; time_s?: number; outputs?: string[]; related?: string[] }
/* what the Terminal's older feature commands need (a command made since says it in its own def, CmdSpec.needs); the
   test terminal-catalog checks that every command with help is in the catalog or named in NOT_FEATURES */
const FEATURES: Record<string, 'look' | 'act'> = { highlight: 'act', fill: 'act', info: 'look', pages: 'look', text: 'look', compare: 'look', versions: 'look', check: 'look', search: 'look', status: 'look', ask: 'look', preflight: 'look', fonts: 'look', size: 'look', detective: 'look', order: 'act', open: 'look', go: 'look', inspect: 'look', draw: 'look', studio: 'look', new: 'act', present: 'look', index: 'act', config: 'act', save: 'act', undo: 'act', redo: 'act', rotate: 'act', delete: 'act', extract: 'act', reverse: 'act', merge: 'act', hash: 'look', flow: 'act', found: 'look', fuse: 'act', doctests: 'look' };
/** The Terminal's commands with help that are not features for Ask or agents: the shell's own (help, clear, the editor,
 *  regex), the folders the person mounts, and the runners whose tools are in the catalog one by one (run, tools). */
export const NOT_FEATURES = new Set(['story', 'record', 'sketch', 'trace', 'regex', 'clear', 'less', 'edit', 'nano', 'vi', 'mount', 'umount', 'run', 'tools', 'jobs', 'tool', 'history', 'man', 'help']);
/** Each command with help: its name, whether it is a feature in the catalog (by what it needs) and whether it needs the window. */
export const commandList = () => Object.entries(app).filter(([, c]) => c.help).map(([name, c]) => ({ name, needs: c.needs ?? FEATURES[name], window: !!c.window }));
/** Typed inputs of older commands whose usage line does not say them well (pages are pages, not a number; one of two
 *  ways; a positional order). A command made since gives its own (CmdSpec.inputs). */
const TYPED: Record<string, CmdInput[]> = {
  rotate: [{ name: 'pages', type: 'pages', positional: true, required: true, what: 'the pages to turn, like 2-5' }, { name: 'angle', type: 'choice', positional: true, required: true, choices: ['90', '180', '270'], what: 'degrees clockwise' }],
  delete: [{ name: 'pages', type: 'pages', positional: true, required: true, what: 'the pages to take out of the file in view' }],
  extract: [{ name: 'pages', type: 'pages', positional: true, required: true, what: 'the pages to copy into a new file, like 2-5' }, { name: 'out', type: 'text', what: 'the new file\'s name' }],
  merge: [{ name: 'files', type: 'files', positional: true, required: true, what: 'the open files to combine, in order' }, { name: 'out', type: 'text', required: true, what: 'the new file\'s name' }],
  hash: [{ name: 'files', type: 'files', positional: true, what: 'open files (none: the one in view)' }],
  flow: [{ name: 'workflow', type: 'text', positional: true, required: true, what: 'a Workflow Studio workflow by its name, or a .flow.json file' }, { name: 'files', type: 'files', positional: true }, { name: 'out', type: 'text', what: 'where the results go: /mnt/FOLDER/' }, { name: 'dry-run', type: 'bool' }, { name: 'json', type: 'bool' }],
  text: [{ name: 'file', type: 'file', positional: true, required: true }, { name: 'pages', type: 'pages', what: 'pages to read, like 2-5 or 1,3' }, { name: 'from', type: 'number', what: 'the character to go on from' }, { name: 'max', type: 'number', what: 'characters at most' }],
  highlight: [{ name: 'files', type: 'files', positional: true, required: true }, { name: 'text', type: 'text', what: 'the words to highlight (or pattern)' }, { name: 'pattern', type: 'choice', choices: ['email', 'phone', 'ipv4', 'ipv6', 'mac', 'card', 'imsi'], what: 'a kind of text to highlight (or text)' }, { name: 'color', type: 'choice', choices: ['yellow', 'green', 'pink', 'blue'] }, { name: 'note', type: 'text' }, { name: 'pages', type: 'pages' }, { name: 'out', type: 'text', what: 'where the result goes: /mnt/FOLDER/ or a name' }],
  order: [{ name: 'file', type: 'file', positional: true, required: true }, { name: 'order', type: 'pages', positional: true, required: true, what: 'every page once in the new order, like 3,1,2,4-6' }, { name: 'out', type: 'text', what: 'where the result goes' }],
  open: [{ name: 'file', type: 'file', positional: true, what: 'an open file by name, or /mnt/FOLDER/file' }, { name: 'page', type: 'number', what: 'the page to show' }],
  search: [{ name: 'words', type: 'text', positional: true, what: 'words in the file names' }, { name: 'from', type: 'text', what: 'who the files are from (the sender)' }, { name: 'kind', type: 'choice', choices: ['invoice', 'receipt', 'statement', 'contract', 'paper', 'report', 'manual', 'book', 'letter', 'form', 'resume', 'slides', 'sheet', 'picture'], what: 'the kind of document' }, { name: 'type', type: 'text', what: 'a file type, like pdf' }, { name: 'limit', type: 'number' }],
  compare: [{ name: 'old', type: 'file', positional: true, required: true }, { name: 'new', type: 'file', positional: true, required: true }, { name: 'most', type: 'number', what: 'changes at most' }],
  fill: [{ name: 'form', type: 'file', positional: true, required: true, what: 'the PDF form' }, { name: 'data', type: 'file', required: true, what: 'the sheet (xlsx or csv), a row a form' }, { name: 'map', type: 'text', what: 'field=column, for a field named otherwise' }, { name: 'one-per-row', type: 'bool' }, { name: 'lock', type: 'bool' }, { name: 'out', type: 'text' }],
};
/** A usage line read as inputs: --name value (a choice when it lists a|b), --flag (bool), FILE / FILES… / words. */
function inputsOf(usage: string): NonNullable<CatalogEntry['inputs']> {
  const out: NonNullable<CatalogEntry['inputs']> = [], words = usage.split(/\s+/).slice(1);
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/^\[|\]$/g, ''), opt = /^--([a-z][\w-]*)(?:=(.+))?$/.exec(w);
    if (opt) {
      if (opt[1] === 'json') continue;
      const v = opt[2] ?? (words[i + 1] && !words[i + 1].startsWith('[') && !words[i + 1].startsWith('-') ? words[++i].replace(/\]$/, '') : '');
      out.push(v.includes('|') ? { name: opt[1], type: 'choice', choices: v.split('|') } : { name: opt[1], type: !v ? 'bool' : /^N$|^\d/.test(v) ? 'number' : 'text' });
      continue;
    }
    if (w.includes('|') && !w.startsWith('-')) { out.push({ name: 'what', type: 'choice', positional: true, required: !words[i].startsWith('['), choices: w.split('|').filter(x => /^[a-z][\w-]*$/.test(x)) }); continue; }
    const req = !words[i].startsWith('[');
    if (/^(FILES|files)…$/.test(w)) out.push({ name: 'files', type: 'files', positional: true, required: req });
    else if (/^(FILE|file|OLD|NEW|PATH)$/i.test(w)) out.push({ name: w.toLowerCase(), type: 'file', positional: true, required: req });
    else if (/^"?(QUESTION|WORDS…|words…)"?$/.test(w)) out.push({ name: w.replace(/[^A-Za-z]/g, '').toLowerCase(), type: 'text', positional: true, required: req });
  }
  return out;
}
/** The shell's features as data, one list for Ask and the agents: every tool (toolCatalog, with its settings) and the
 *  Terminal's own feature commands. `window`: the person's Terminal (with its window commands); else an agent's. */
export function shellCatalog(o: { window: boolean }): Promise<CatalogEntry[]> {
  const k = o.window ? 1 : 0, was = catalogs[k];
  if (was && Date.now() - was.at < 10 * 60_000) return was.list;
  const list = makeCatalog(o);
  catalogs[k] = { at: Date.now(), list };
  /* (a failure is not kept: the next ask tries again, and this one hears the error) */
  list.catch(() => { if (catalogs[k]?.list === list) catalogs[k] = null; });
  return list;
}
/** PDFBrick's tools with their settings (toolCatalog: each tool started to read its settings, some 16 s), made once
 *  for Ask and the agents alike; a failure is not kept. */
let tools: Promise<Record<string, unknown>[]> | null = null;
const toolsNow = () => {
  const t = tools ??= import('./toolcmds').then(m => m.toolCatalog());
  t.catch(() => { if (tools === t) tools = null; });
  return t;
};
/** Made once and kept for 10 minutes for each kind (each tool's settings are read by starting it: too slow for every
 *  question or call). */
const catalogs: ({ at: number; list: Promise<CatalogEntry[]> } | null)[] = [null, null];
async function makeCatalog(o: { window: boolean }): Promise<CatalogEntry[]> {
  const choices = o.window ? await configChoices() : {};
  const tools = (await toolsNow()) as { id: string; label: string; group?: string; what?: string; needs: string; needsPdf?: boolean; output?: string[]; settings: { flag: string; label: string; kind: string; choices?: { value: string }[]; secret?: boolean }[] | null }[];
  const out: CatalogEntry[] = [];
  /* (a tool whose settings could not be read, settings null, is still in the catalog, with only its files) */
  /* (a setting's kind as an input's type: pages are pages, a file is a file) */
  const typeOf = (k: string): CmdInput['type'] => k === 'check' ? 'bool' : k === 'number' || k === 'range' ? 'number' : k === 'pages' ? 'pages' : k === 'file' ? 'file' : k === 'folder' ? 'folder' : 'text';
  for (const x of tools) {
    if (x.needs === 'window' && !o.window) continue;
    const acts = x.needs === 'act';
    out.push({ name: x.id, group: x.group, what: `${x.label}: ${x.what ?? ''}`.trim(), needs: acts ? 'act' : 'look', outputs: x.output,
      inputs: [{ name: 'files', type: 'files', positional: true, required: x.needsPdf !== false }, ...(x.settings ?? []).map(s => ({ name: s.flag.replace(/^--/, ''), what: s.label, ...(s.secret ? { secret: true } : {}), ...(s.choices?.length ? { type: 'choice' as const, choices: s.choices.map(c => c.value).filter(Boolean) } : { type: typeOf(s.kind) }) })),
        /* (the runner's own: where the result goes, a second file, a run that writes nothing, and its data as JSON) */
        ...(acts ? [{ name: 'out', type: 'text' as const, what: 'where the result goes: /mnt/FOLDER/, or a name beside the first file' }, { name: 'dry-run', type: 'bool' as const, what: 'say what it would make, write nothing' }] : []),
        { name: 'with', type: 'files', what: 'a second file the tool takes (a logo, a sheet, a PDF to add)' }, { name: 'json', type: 'bool', what: 'one line of JSON a file: ok, changed, wrote, messages, warnings' }] });
  }
  const own = Object.entries(app).filter(([n, c]) => c.needs || FEATURES[n]).map(([n, c]) => [n, c.needs ?? FEATURES[n]] as const);
  for (const [name, needs] of own) {
    const c = app[name];
    if (!c || (c.window && !o.window) || out.some(x => x.name === name)) continue;
    const inputs = [...(c.inputs ?? TYPED[name] ?? inputsOf(c.usage))];
    /* (check's conditions, from check.ts's own list: --pages N a number, one with another value text, the others yes or no) */
    if (name === 'check') inputs.splice(0, inputs.length, { name: 'files', type: 'files', positional: true, required: true }, ...(await import('./check')).CHECKS.flatMap(c => { const m = /^--([a-z-]+)(?: (\S+))?/.exec(c); return m ? [{ name: m[1], type: m[2] === 'N' ? 'number' as const : m[2] ? 'text' as const : 'bool' as const, what: c }] : []; }), { name: 'json', type: 'bool', what: 'each file as one line of JSON: passed, results, verdict, level' });
    /* (config's choices, one a setting: "turn on dark mode" plans config set theme dark) */
    if (name === 'config') inputs.splice(0, inputs.length, { name: 'what', type: 'choice', positional: true, required: true, choices: ['set'] }, { name: 'name', type: 'choice', positional: true, required: true, choices: Object.keys(choices) }, { name: 'value', type: 'text', positional: true, required: true, choices: Object.entries(choices).map(([k, v]) => `${k}=${v.join('|')}`) });
    if (c.usage.includes('--json') && !inputs.some(i => i.name === 'json')) inputs.push({ name: 'json', type: 'bool', what: 'the answer as JSON data' });
    out.push({ name, group: 'shell', what: c.help, needs, inputs, ...(c.outputs ? { outputs: c.outputs } : c.usage.includes('--json') ? { outputs: ['data'] } : {}), ...(c.related ? { related: c.related } : {}), ...(c.time_s ? { time_s: c.time_s } : {}) });
  }
  for (const e of out) for (const i of e.inputs ?? []) if (i.secret) secretFlags.add(i.name.toLowerCase());
  return out;
}
