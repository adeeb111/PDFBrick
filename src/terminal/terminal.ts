// Terminal: a panel at the bottom of the window where PDF work is typed instead of clicked.
// It runs PDFBrick's own commands only, never Windows commands, so it is safe on any PC.
import { esc } from '../app/dom';
import { parsePages } from '../app/form';
import { state, controller, renderer, refresh } from '../app/state';
import { rotate, deletePages, reverse, extract } from '../core/ops';
import { drawings } from '../draw/store';
import { findTools } from '../tools/registry';
import { tokenize, globMatch, parseSed, pattern, commonStart, b64enc, b64dec, regexMatches } from './parse';
import { replaceInPage } from '../text/replace';

type Out = (html: string, kind?: 'err' | 'dim') => void;
interface Cmd { usage: string; help: string; run(args: string[], out: Out): Promise<void> | void }

const HKEY = 'pdfbrick.terminal.history';
let panel: HTMLElement | null = null, history: string[] = [], hpos = 0;
try { history = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { history = []; }

const active = () => { if (!state.activeDoc) throw new Error('No file is open. Open one with: open'); return state.activeDoc; };
const pagesOf = (spec: string | undefined, id: string) => {
  const n = controller.current(id).pageCount;
  if (!spec) throw new Error('Say which pages, for example 3-5 or 1,4.');
  return parsePages(spec, n);
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : /(ch|sh|s|x)$/.test(w) ? 'es' : 's'}`;
/** Open files whose names match the words (with * and ?). */
function docsMatching(words: string[]) {
  const docs = controller.list();
  if (!words.length) return state.activeDoc ? docs.filter(d => d.id === state.activeDoc) : docs;
  const out = docs.filter(d => words.some(w => globMatch(w, d.name)));
  if (!out.length) throw new Error(`No open file matches ${words.join(' ')}. Type ls to see open files.`);
  return out;
}
/** Text typed in PDFBrick (documents, text boxes) is laid onto the pages first, as Save does. */
async function settled(id: string) {
  if (!drawings.isDirty(id)) return;
  const { commitDrawings } = await import('../draw/commit'); await commitDrawings(id, 'editable', true);
}
async function pageTexts(id: string) {
  await settled(id);
  const rev = controller.current(id); await renderer.sync(id, rev.id, rev.bytes);
  const out: string[] = [];
  for (let i = 0; i < rev.pageCount; i++) out.push(await renderer.pageText(id, i));
  return out;
}


/** Commands of the Developer pack: listed and run only when the pack is on. */
const DEV = ['hash', 'base64', 'regex'];

const CMDS: Record<string, Cmd> = {
  help: { usage: 'help [command]', help: 'Lists commands, or explains one.', run(a, out) {
    if (a[0] && CMDS[a[0]]) { out(`<b>${esc(CMDS[a[0]].usage)}</b>  ${esc(CMDS[a[0]].help)}`); return; }
    out(Object.entries(CMDS).filter(([k]) => !DEV.includes(k) || state.prefs.packDev === 'on').map(([, c]) => `<span class="tu">${esc(c.usage)}</span>${esc(c.help)}`).join('\n'));
    out('Pages are written like 3, 2-5 or 1,4,7. Up and Down bring back earlier commands; Tab completes.', 'dim');
  } },
  ls: { usage: 'ls', help: 'Lists the open files. * marks the one in view.', run(_a, out) {
    const docs = controller.list();
    if (!docs.length) { out('No files are open. Type open to choose some.', 'dim'); return; }
    out(docs.map((d, i) => `${d.id === state.activeDoc ? '*' : ' '} ${String(i + 1).padStart(2)}  ${esc(d.name)}  <span class="dim">${plural(controller.current(d.id).pageCount, 'page')}${controller.isDirty(d.id) || drawings.isDirty(d.id) ? ', not saved' : ''}</span>`).join('\n'));
  } },
  open: { usage: 'open [name]', help: 'Switches to an open file, or chooses files to open.', async run(a, out) {
    if (!a.length) { const { openFiles } = await import('../app/actions'); await openFiles(); return; }
    const [d] = docsMatching(a); const { switchDoc } = await import('../app/actions'); switchDoc(d.id); out(`Showing ${esc(d.name)}.`, 'dim');
  } },
  info: { usage: 'info', help: 'Name, pages, size and whether it is saved.', run(_a, out) {
    const id = active(), d = controller.get(id), r = controller.current(id);
    out(`${esc(d.name)}\n${plural(r.pageCount, 'page')}, ${(r.bytes.length / 1048576).toFixed(2)} MB, ${controller.isDirty(id) || drawings.isDirty(id) ? 'not saved' : 'saved'}`);
  } },
  grep: { usage: 'grep [-i] text [files]', help: 'Finds text in open files and shows each line it is on.', async run(a, out) {
    const ic = a[0] === '-i'; if (ic) a = a.slice(1);
    if (!a.length) throw new Error('Say what to find, for example: grep -i invoice');
    const re = pattern(a[0], ic), docs = docsMatching(a.slice(1).length ? a.slice(1) : controller.list().map(d => d.name));
    let hits = 0;
    for (const d of docs) {
      const texts = await pageTexts(d.id);
      texts.forEach((t, p) => t.split(/\r?\n/).forEach(line => {
        if (!re.test(line) || hits >= 200) return;
        hits++;
        const m = line.match(re)!, at = m.index ?? 0;
        out(`<span class="dim">${esc(d.name)}  p${p + 1}</span>  ${esc(line.slice(0, at))}<mark>${esc(m[0])}</mark>${esc(line.slice(at + m[0].length))}`);
      }));
    }
    out(hits ? `${plural(hits, 'line')}${hits >= 200 ? ' (first 200 shown)' : ''}.` : 'Not found.', 'dim');
  } },
  cat: { usage: 'cat -p N', help: 'Shows the text of one page.', async run(a, out) {
    const id = active(), i = a.indexOf('-p'), spec = i >= 0 ? a[i + 1] : a[0];
    const [p] = pagesOf(spec, id);
    const t = (await pageTexts(id))[p];
    out(t.trim() ? esc(t) : 'This page has no text. Scanned pages need Make searchable (OCR) first.', t.trim() ? undefined : 'dim');
  } },
  wc: { usage: 'wc', help: 'Counts pages, words and characters.', async run(_a, out) {
    const id = active(), texts = await pageTexts(id), all = texts.join('\n');
    out(`${plural(texts.length, 'page')}, ${plural((all.match(/\S+/g) ?? []).length, 'word')}, ${plural(all.replace(/\s/g, '').length, 'character')}`);
  } },
  pages: { usage: 'pages', help: 'How many pages, and their size.', async run(_a, out) {
    const id = active(), r = controller.current(id); const l = await renderer.sync(id, r.id, r.bytes);
    const sizes = new Map<string, number>();
    for (const p of l.doc.pages) { const k = `${Math.round(p.size.width / 72 * 25.4)} × ${Math.round(p.size.height / 72 * 25.4)} mm`; sizes.set(k, (sizes.get(k) ?? 0) + 1); }
    out(`${plural(r.pageCount, 'page')}: ${[...sizes].map(([k, n]) => `${n} × ${k}`).join(', ')}`);
  } },
  rotate: { usage: 'rotate pages 90|180|270', help: 'Turns pages clockwise.', async run(a, out) {
    const id = active(), deg = Number(a[1]);
    if (![90, 180, 270].includes(deg)) throw new Error('Say how far: 90, 180 or 270, for example rotate 3-5 90.');
    const p = pagesOf(a[0], id); await controller.apply(id, rotate(p, deg as 90)); out(`Rotated ${plural(p.length, 'page')}.`);
  } },
  rm: { usage: 'rm pages', help: 'Removes pages. undo brings them back.', async run(a, out) {
    const id = active(), p = pagesOf(a[0], id);
    if (p.length >= controller.current(id).pageCount) throw new Error('That would remove every page.');
    await controller.apply(id, deletePages(p)); out(`Removed ${plural(p.length, 'page')}. Type undo to bring them back.`);
  } },
  extract: { usage: 'extract pages [-o name.pdf]', help: 'Copies pages into a new file (opens as a tab).', async run(a, out) {
    const id = active(), p = pagesOf(a[0], id), o = a.indexOf('-o'), name = o >= 0 && a[o + 1] ? a[o + 1] : `${controller.get(id).name.replace(/\.pdf$/i, '')} pages ${a[0]}.pdf`;
    await settled(id);
    const bytes = await extract(controller.current(id).bytes, p);
    const { openFiles } = await import('../app/actions'); await openFiles([{ name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes }]);
    const d = controller.list().at(-1); if (d) d.savedRevisionId = null;
    out(`Copied ${plural(p.length, 'page')} into ${esc(name)}.`);
  } },
  reverse: { usage: 'reverse', help: 'Puts the pages in the opposite order.', async run(_a, out) {
    const id = active(); await controller.apply(id, reverse(controller.current(id).pageCount)); out('Reversed the page order.');
  } },
  merge: { usage: 'merge files -o name.pdf', help: 'Combines open files (names can use * and ?) into a new file.', async run(a, out) {
    const o = a.indexOf('-o'), name = o >= 0 ? a[o + 1] : '', words = a.filter((_, i) => i !== o && i !== o + 1);
    if (!name) throw new Error('Name the new file with -o, for example merge *.pdf -o all.pdf');
    if (!words.length) throw new Error('Say which open files to combine, for example merge *.pdf -o all.pdf');
    const docs = docsMatching(words);
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    for (const d of docs) { await settled(d.id); const src = await PDFDocument.load(controller.current(d.id).bytes, { updateMetadata: false }); (await doc.copyPages(src, src.getPageIndices())).forEach(p => doc.addPage(p)); }
    const { openFiles } = await import('../app/actions'); await openFiles([{ name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes: await doc.save() }]);
    const n = controller.list().at(-1); if (n) n.savedRevisionId = null;
    out(`Merged ${plural(docs.length, 'file')} into ${esc(name)} (${plural(doc.getPageCount(), 'page')}).`);
  } },
  sed: { usage: 'sed s/old/new/[g]', help: 'Replaces text in documents and text boxes made in PDFBrick.', async run(a, out) {
    const id = active(), { find, replace } = parseSed(a.join(' '));
    const count = { n: 0 };
    for (const [i, p] of drawings.allPages(id)) {
      const next = structuredClone(p), n = replaceInPage(next, find, replace);
      if (n) { count.n += n; drawings.change(id, i, q => Object.assign(q, next)); }
    }
    if (count.n) { refresh('doc'); out(`Replaced ${plural(count.n, 'match')}. Type undo in Edit or Draw (Ctrl+Z) to go back.`); }
    const inPdf = (await pageTexts(id)).reduce((n, t) => n + (t.match(new RegExp(find.source, find.flags.includes('i') ? 'gi' : 'g'))?.length ?? 0), 0);
    if (inPdf && !count.n) out(`Found ${plural(inPdf, 'match')} in the PDF's own text. That text is changed one line at a time in Edit: click a line and type.`, 'dim');
    else if (!count.n) out('Not found.', 'dim');
  } },
  hash: { usage: 'hash [name] | hash -t text', help: 'SHA-256, SHA-1 and MD5 of an open file, or of some text.', async run(a, out) {
    const { fingerprints } = await import('../inspect/hash');
    let label: string, bytes: Uint8Array, note = '';
    if (a[0] === '-t') { if (a.length < 2) throw new Error('Give the text, for example hash -t "hello"'); label = 'the text'; bytes = new TextEncoder().encode(a.slice(1).join(' ')); }
    else { const [d] = a.length ? docsMatching(a) : [controller.get(active())]; label = d.name; bytes = controller.current(d.id).bytes; if (controller.isDirty(d.id) || drawings.isDirty(d.id)) note = ' (not saved yet, so this will change when you save)'; }
    const f = await fingerprints(bytes);
    out(`<span class="dim">${esc(label)}${note}</span>
${Object.entries(f).map(([k, v]) => `${k.padEnd(8)}${v}`).join('\n')}`);
  } },
  base64: { usage: 'base64 enc|dec text', help: 'Turns text into Base64, or Base64 back into text.', run(a, out) {
    const [mode, ...rest] = a, text = rest.join(' ');
    if (!text || !['enc', 'dec', 'encode', 'decode', '-d', '-e'].includes(mode)) throw new Error('Write base64 enc "text" or base64 dec "dGV4dA=="');
    out(esc(/^(dec|decode|-d)$/.test(mode) ? b64dec(text) : b64enc(text)));
  } },
  regex: { usage: 'regex /pattern/flags text', help: 'Tests a regular expression: shows each match and its groups.', run(a, out) {
    if (a.length < 2) throw new Error('Write regex /vlan (\\d+)/g "vlan 100 vlan 200"');
    const text = a.slice(1).join(' '), hits = regexMatches(a[0], text);
    if (!hits.length) { out('No match.', 'dim'); return; }
    let html = '', last = 0;
    for (const h of hits) { html += `${esc(text.slice(last, h.at))}<mark>${esc(h.match)}</mark>`; last = h.at + h.match.length; }
    out(html + esc(text.slice(last)));
    out(hits.map((h, i) => `${String(i + 1).padStart(3)}  at ${h.at}  ${esc(JSON.stringify(h.match))}${h.groups.length ? `  groups: ${h.groups.map((g, k) => `$${k + 1}=${esc(JSON.stringify(g))}`).join(' ')}` : ''}${Object.keys(h.named).length ? `  ${Object.entries(h.named).map(([k, v]) => `${esc(k)}=${esc(JSON.stringify(v))}`).join(' ')}` : ''}`).join('\n'), 'dim');
  } },
  undo: { usage: 'undo', help: 'Undoes the last page change.', run(_a, out) { controller.undo(active()); out('Undone.', 'dim'); } },
  redo: { usage: 'redo', help: 'Does it again.', run(_a, out) { controller.redo(active()); out('Redone.', 'dim'); } },
  save: { usage: 'save', help: 'Saves the file in view (like Ctrl+S).', async run() { const { saveActive } = await import('../app/actions'); await saveActive(); } },
  tool: { usage: 'tool name', help: 'Opens any tool, for example tool compress.', async run(a, out) {
    const [t] = findTools(a.join(' '));
    if (!t) throw new Error('No tool by that name. Type tool and part of its name, for example tool ocr.');
    out(`Opening ${esc(t.label)}…`, 'dim'); const { runTool } = await import('../app/actions'); await runTool(t.id);
  } },
  go: { usage: 'go home|edit|draw|tools|inspect', help: 'Switches to a workspace.', run(a) {
    const ws = a[0] as typeof state.workspace;
    if (!['home', 'edit', 'draw', 'tools', 'inspect'].includes(ws)) throw new Error('Choose home, edit, draw, tools or inspect.');
    state.workspace = ws; refresh('chrome', 'workspace', 'doc');
  } },
  story: { usage: 'story', help: 'Opens Story.', async run() { (await import('../story/editor')).openStory(); } },
  history: { usage: 'history', help: 'Commands typed before.', run(_a, out) { out(history.slice(-30).map((h, i) => `${String(i + 1).padStart(3)}  ${esc(h)}`).join('\n') || 'Nothing yet.', 'dim'); } },
  clear: { usage: 'clear', help: 'Clears this panel.', run() { panel!.querySelector('.term-out')!.innerHTML = ''; } },
};

function names(): string[] { return controller.list().map(d => (/\s/.test(d.name) ? `"${d.name}"` : d.name)); }

export function toggleTerminal(force?: boolean) {
  const app = document.querySelector('.app')!;
  const open = force ?? !panel;
  if (!open) { panel?.remove(); panel = null; document.querySelector('[data-act="terminal"]')?.setAttribute('aria-pressed', 'false'); return; }
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'terminal'; panel.setAttribute('aria-label', 'Terminal');
    panel.innerHTML = `<div class="term-head"><span>Terminal</span><span class="dim">PDFBrick commands only. Type help.</span><div class="spacer"></div><button class="iconbtn press" data-term-close aria-label="Close Terminal" title="Close (Ctrl+\`)"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="term-out" role="log" aria-live="polite"></div>
      <label class="term-in"><span aria-hidden="true">pdfbrick&gt;</span><input aria-label="Command" autocomplete="off" spellcheck="false"></label>`;
    app.insertBefore(panel, app.querySelector('.status'));
    wire(panel);
    if (!history.length) print('Type help to see what you can do. Example: grep -i invoice', 'dim');
  }
  document.querySelector('[data-act="terminal"]')?.setAttribute('aria-pressed', 'true');
  panel.querySelector('input')!.focus();
}

function print(html: string, kind?: 'err' | 'dim') {
  const o = panel?.querySelector('.term-out'); if (!o) return;
  const line = document.createElement('div');
  line.className = `tl${kind ? ` ${kind}` : ''}`; line.innerHTML = html;
  o.append(line);
  while (o.childElementCount > 600) o.firstElementChild!.remove();
  o.scrollTop = o.scrollHeight;
}

export async function runLine(line: string) {
  print(`<span class="prompt">pdfbrick&gt;</span> ${esc(line)}`);
  if (!line.trim()) return;
  history = [...history.filter(h => h !== line), line].slice(-100); hpos = history.length;
  try { localStorage.setItem(HKEY, JSON.stringify(history)); } catch { /* not fatal */ }
  try {
    const [name, ...args] = tokenize(line);
    const cmd = CMDS[name.toLowerCase()];
    if (!cmd) throw new Error(`${name} is not a PDFBrick command. Type help to see them all.`);
    if (DEV.includes(name.toLowerCase()) && state.prefs.packDev !== 'on') throw new Error(`${name} is part of the Developer pack. Turn it on in Settings ▸ Packs for your work.`);
    await cmd.run(args, print);
  } catch (e) { print(esc((e as Error).message), 'err'); }
}

function wire(p: HTMLElement) {
  const input = p.querySelector('input')!;
  p.querySelector('[data-term-close]')!.addEventListener('click', () => toggleTerminal(false));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const v = input.value; input.value = ''; void runLine(v); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hpos = Math.max(0, hpos - 1); input.value = history[hpos] ?? ''; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); hpos = Math.min(history.length, hpos + 1); input.value = history[hpos] ?? ''; }
    else if (e.key === 'Escape') { e.preventDefault(); toggleTerminal(false); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const words = input.value.split(' '), last = words.pop() ?? '';
      const pool = words.length ? names() : Object.keys(CMDS);
      const hits = pool.filter(w => w.toLowerCase().startsWith(last.toLowerCase().replace(/^"/, last.startsWith('"') ? '"' : '')));
      if (hits.length === 1) input.value = [...words, hits[0]].join(' ') + ' ';
      else if (hits.length > 1) { const c = commonStart(hits); if (c.length > last.length) input.value = [...words, c].join(' '); else print(hits.map(esc).join('   '), 'dim'); }
    }
  });
}
