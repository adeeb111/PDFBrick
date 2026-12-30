// Code and configuration files (a router config, a log, YAML, a script) open here, the way every code tool shows them:
// a fixed-width face, line numbers, colours by language, and the text exactly as written. Saving writes the same
// kind of file back, with its own line endings, encoding mark and indentation; nothing is reflowed or styled. A copy
// can still be made into a document or a PDF (Make a document), as a coloured code block.
import { SaveLine } from '../core/save-turn';
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { unsavedElsewhere } from '../app/state';

interface CodeFile { name: string; bytes: Uint8Array; path?: string; stamp?: string }
/* the language highlight.js knows each extension by */
const LANG: Record<string, string> = {
  py: 'python', js: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell',
  bat: 'dos', cmd: 'dos', css: 'css', scss: 'scss', sql: 'sql', go: 'go', rs: 'rust', java: 'java', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', rb: 'ruby',
  php: 'php', pl: 'perl', lua: 'lua', r: 'r', swift: 'swift', kt: 'kotlin', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', properties: 'properties',
  diff: 'diff', patch: 'diff', tex: 'latex', xml: 'xml', json: 'json', md: 'markdown', tf: 'ini', env: 'bash',
};
/* the language's name as people know it */
const SHOWN: Record<string, string> = { ini: 'Config', properties: 'Config', dos: 'Batch', csharp: 'C#', cpp: 'C++', javascript: 'JavaScript', typescript: 'TypeScript', powershell: 'PowerShell', yaml: 'YAML', json: 'JSON', xml: 'XML', sql: 'SQL', css: 'CSS', scss: 'SCSS', latex: 'LaTeX', bash: 'Shell' };
const ext = (n: string) => /\.([^.]+)$/.exec(n.toLowerCase())?.[1] ?? '';
/** Files bigger than this are shown without colours (typing stays quick). */
const PLAIN_OVER = 600_000;

/* Windows text (Windows-1252): each character and its byte */
let cp1252: Map<string, number> | null = null;
/** The text as bytes in the encoding the file was read in, so a file saves as it came: UTF-16 (with its byte-order mark
 *  when it had one), Windows text, or UTF-8. Windows text with a character it has no byte for (typed or pasted here)
 *  is saved as UTF-8 rather than lose that character; `enc` says which was written. */
export function encodeText(text: string, enc: string, mark: boolean): { bytes: Uint8Array; enc: string } {
  if (enc === 'utf-16le' || enc === 'utf-16be') {
    const s = mark ? `\uFEFF${text}` : text, out = new Uint8Array(s.length * 2), hi = enc === 'utf-16le' ? 1 : 0;
    for (let i = 0; i < s.length; i++) { const u = s.charCodeAt(i); out[2 * i + hi] = u >> 8; out[2 * i + 1 - hi] = u & 255; }
    return { bytes: out, enc };
  }
  if (enc === 'windows-1252') {
    if (!cp1252) { const d = new TextDecoder('windows-1252'); cp1252 = new Map(Array.from({ length: 256 }, (_, b) => [d.decode(Uint8Array.of(b)), b] as [string, number])); }
    const out = new Uint8Array(text.length);
    let ok = true;
    for (let i = 0; i < text.length && ok; i++) { const b = cp1252.get(text[i]); if (b === undefined) ok = false; else out[i] = b; }
    if (ok) return { bytes: out, enc };
  }
  return { bytes: new TextEncoder().encode(`${mark ? '\uFEFF' : ''}${text}`), enc: 'utf-8' };
}

/** The line ends of a file that has more than one kind, line by line, so saving gives each line its own back. A line
 *  added here gets the kind most of them have. */
export class LineEnds {
  private ends: string[]; private readonly first: { text: string; ends: string[] };
  constructor(raw: string, private most: string, private text = raw.replace(/\r\n?/g, '\n')) { this.ends = raw.match(/\r\n?|\n/g) ?? []; this.first = { text, ends: this.ends }; }
  /** The text after a change: what is the same at both ends keeps its line ends, the piece between is new. */
  now(next: string) {
    const was = this.text; if (next === was) return;
    this.text = next;
    if (next === this.first.text) { this.ends = this.first.ends; return; }
    const count = (s: string, a: number, b: number) => { let n = 0; for (let i = s.indexOf('\n', a); i >= 0 && i < b; i = s.indexOf('\n', i + 1)) n++; return n; };
    let a = 0, z = 0; const most = Math.min(was.length, next.length);
    while (a < most && was.charCodeAt(a) === next.charCodeAt(a)) a++;
    while (z < most - a && was.charCodeAt(was.length - 1 - z) === next.charCodeAt(next.length - 1 - z)) z++;
    const before = count(was, 0, a), gone = count(was, a, was.length - z), fresh = count(next, a, next.length - z);
    if (gone || fresh) this.ends = [...this.ends.slice(0, before), ...Array<string>(fresh).fill(this.most), ...this.ends.slice(before + gone)];
  }
  /** The text with each line's own end. */
  written(text: string) { this.now(text); let k = 0; return text.replace(/\n/g, () => this.ends[k++] ?? this.most); }
}

/* an open editor's own way out, which asks before unsaved changes are lost */
const leaving = new WeakMap<Element, () => Promise<boolean>>();
export async function openCode(f: CodeFile) {
  const open = document.querySelector('.codeview');
  if (open) { if (!await (leaving.get(open)?.() ?? Promise.resolve(true))) return; open.remove(); }
  const { readText } = await import('../formats/registry');
  const read = readText(f.bytes);
  const bom = f.bytes[0] === 0xef && f.bytes[1] === 0xbb && f.bytes[2] === 0xbf;
  /* a byte-order mark in any of the encodings it is read in, written back the same way */
  const mark = bom || (read.enc === 'utf-16le' && f.bytes[0] === 0xff && f.bytes[1] === 0xfe) || (read.enc === 'utf-16be' && f.bytes[0] === 0xfe && f.bytes[1] === 0xff);
  /* the line ends the file uses (the most of them, where it has both; a lone return in very old files) */
  const crlfs = read.text.split('\r\n').length - 1, lfs = read.text.split('\n').length - 1, eol = crlfs && crlfs * 2 >= lfs ? '\r\n' : !lfs && read.text.includes('\r') ? '\r' : '\n';
  let text = read.text.replace(/\r\n?/g, '\n');
  /* (a file with both kinds keeps each line's own) */
  const kinds = [crlfs ? 'CRLF' : '', lfs > crlfs ? 'LF' : '', /\r(?!\n)/.test(read.text) ? 'CR' : ''].filter(Boolean), mixed = kinds.length > 1 ? new LineEnds(read.text, eol) : null;
  const ends = kinds.length ? kinds.join(' + ') : 'LF';
  const tabs = /^\t/m.test(text);
  const lang = LANG[ext(f.name)] ?? (/\.(txt|text|log)$/i.test(f.name) ? 'plaintext' : 'auto');
  let name = f.name, path = f.path, stamp = f.stamp, saved = text, wrap = false;

  const el = document.createElement('div');
  el.className = 'codeview'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', name);
  el.innerHTML = `<header class="cvbar">
      <button class="rb press" data-cv="close" aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <b class="cvname"></b><span class="pill cvlang"></span>
      <span class="spacer"></span>
      <form class="cvfind" role="search"><input type="search" aria-label="${esc(t('Find'))}" placeholder="${esc(t('Find'))}"><span class="hint" role="status"></span></form>
      <button class="rb press" data-cv="wrap" aria-pressed="false" title="${esc(t('Wrap long lines'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5"/><path d="m14 16-2 2 2 2"/></svg></button>
      <button class="secondary press" data-cv="doc" title="${esc(t('A document with this code as a coloured block, to print or make a PDF'))}">${esc(t('Make a document'))}</button>
      <button class="secondary press" data-cv="saveas">${esc(t('Save as…'))}</button>
      <button class="primary press" data-cv="save">${esc(t('Save'))}</button>
    </header>
    <div class="cvbody"><pre class="cvnums" aria-hidden="true"></pre><div class="cvwrap"><pre class="cvhl" aria-hidden="true"><code></code></pre><textarea class="cvtext" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" dir="ltr" aria-label="${esc(name)}"></textarea></div></div>
    <footer class="cvstatus"><span class="cvpos"></span><span>${esc(ends)} · ${esc(bom ? 'UTF-8 BOM' : read.enc.toUpperCase())} · ${esc(tabs ? t('Tabs') : t('Spaces'))}</span></footer>`;
  document.body.append(el);
  const ta = el.querySelector<HTMLTextAreaElement>('.cvtext')!, hl = el.querySelector<HTMLElement>('.cvhl code')!, nums = el.querySelector<HTMLElement>('.cvnums')!, pos = el.querySelector<HTMLElement>('.cvpos')!;
  el.querySelector('.cvname')!.textContent = name;
  ta.value = text;

  /* colours: highlight.js, by the file's language, once typing pauses */
  /* A big file: only the lines in view are drawn behind the box, and only their numbers. Drawing all of them again on
     every key took seconds in a file of a few MB. (Wrapped, a line's place is not known, so all of it is drawn.) */
  let starts: number[] = [];
  /* (the box puts its whole text together each time it is asked for: asked once after each change) */
  let held: string | null = null;
  const val = () => (held ??= ta.value);
  const big = () => val().length > PLAIN_OVER;
  const high = () => parseFloat(getComputedStyle(ta).lineHeight) || 20;
  const inView = () => {
    const v = val(), h = high(), top = ta.scrollTop, left = ta.scrollLeft, from = Math.max(0, Math.min(starts.length - 1, Math.floor(top / h) - 5)), to = Math.min(starts.length, from + Math.ceil(ta.clientHeight / h) + 12);
    if (!numsIn.isConnected) { nums.textContent = ''; nums.append(numsIn); }
    numsIn.textContent = Array.from({ length: to - from }, (_, i) => from + i + 1).join('\n');
    numsIn.style.transform = `translateY(${from * h - top}px)`; numsIn.style.minWidth = `${String(starts.length).length}ch`;
    if (wrap) return;
    hl.textContent = v.slice(starts[from], to < starts.length ? starts[to] : v.length);
    hl.style.display = 'block'; hl.style.transform = `translate(${-left}px, ${from * h - top}px)`;
  };
  const numsIn = document.createElement('span'); numsIn.style.display = 'block';
  const plainHl = () => { hl.style.display = ''; hl.style.transform = ''; };
  let hljs: typeof import('highlight.js').default | null = null, timer = 0;
  const colour = () => {
    const v = val();
    if (big() && !wrap) return;
    plainHl();
    if (!hljs || v.length > PLAIN_OVER) { hl.textContent = v + '\n'; return; }
    try { hl.innerHTML = (lang !== 'auto' && hljs.getLanguage(lang) ? hljs.highlight(v, { language: lang, ignoreIllegals: true }) : hljs.highlightAuto(v)).value + '\n'; }
    catch { hl.textContent = v + '\n'; }
  };
  const lines = () => {
    if (big()) { const v = val(); starts = [0]; for (let i = v.indexOf('\n'); i >= 0; i = v.indexOf('\n', i + 1)) starts.push(i + 1); inView(); return; }
    const n = ta.value.split('\n').length; nums.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
  };
  const where = () => { const at = ta.selectionStart, v = val(); let l = 1, from = 0; for (let i = v.indexOf('\n'); i >= 0 && i < at; i = v.indexOf('\n', i + 1)) { l++; from = i + 1; } pos.textContent = t('Line {l}, column {c}', { l, c: at - from + 1 }); };
  const title = () => { el.querySelector('.cvname')!.textContent = `${val() !== saved ? '● ' : ''}${name}`; };
  void import('highlight.js/lib/common').then(m => { hljs = m.default; colour(); const l = el.querySelector('.cvlang')!; l.textContent = SHOWN[lang] ?? (lang === 'auto' || lang === 'plaintext' ? t('Text') : lang[0].toUpperCase() + lang.slice(1)); });
  if (!big()) hl.textContent = text + '\n'; lines(); where();
  ta.addEventListener('input', () => { held = null; mixed?.now(val()); lines(); title(); clearTimeout(timer); if (big() && !wrap) return; plainHl(); hl.textContent = val() + '\n'; timer = window.setTimeout(colour, 250); });
  ta.addEventListener('scroll', () => { if (big()) { inView(); if (!wrap) return; } hl.parentElement!.scrollTop = ta.scrollTop; hl.parentElement!.scrollLeft = ta.scrollLeft; if (!big()) nums.scrollTop = ta.scrollTop; });
  const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (big()) inView(); }); sized?.observe(ta);
  ta.addEventListener('keyup', where); ta.addEventListener('click', where);
  /* Puts text in the place of some, as typing does, so Ctrl+Z takes it back (setRangeText ends the box's own undo). */
  const type = (text: string, from: number, to: number) => {
    if (ta.value.slice(from, to) === text) return;
    ta.setSelectionRange(from, to);
    let done = false; try { done = text ? document.execCommand('insertText', false, text) : document.execCommand('delete'); } catch { /* put in the other way */ }
    if (!done) { ta.setRangeText(text, from, to, 'end'); ta.dispatchEvent(new Event('input')); }
  };
  ta.addEventListener('keydown', e => {
    /* Tab indents the way the file does (a tab, or two spaces), every line of a selection over several; Shift+Tab
       takes one step back */
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const step = tabs ? '\t' : '  ', s = ta.selectionStart, eIdx = ta.selectionEnd, v = ta.value;
      if (v.slice(s, eIdx).includes('\n')) {
        const from = v.lastIndexOf('\n', s - 1) + 1, to = v[eIdx - 1] === '\n' ? eIdx - 1 : eIdx, was = v.slice(from, to).split('\n');
        const now = was.map(l => (!e.shiftKey ? l && step + l : l.startsWith(step) ? l.slice(step.length) : l.replace(/^ /, ''))).join('\n');
        type(now, from, to); ta.setSelectionRange(from, from + now.length);
      } else if (e.shiftKey) {
        const ls = v.lastIndexOf('\n', s - 1) + 1, cut = v.startsWith(step, ls) ? step.length : v.startsWith(' ', ls) ? 1 : 0;
        if (cut) { type('', ls, ls + cut); ta.selectionStart = ta.selectionEnd = Math.max(ls, s - cut); }
      } else type(step, s, eIdx);
    }
    /* Enter keeps the line's indent */
    if (e.key === 'Enter' && !e.ctrlKey) {
      e.preventDefault();
      const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1, indent = /^[\t ]*/.exec(ta.value.slice(ls, s))![0];
      type(`\n${indent}`, s, ta.selectionEnd);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(e.shiftKey); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); el.querySelector<HTMLInputElement>('.cvfind input')!.focus(); }
  });

  /* Find: Enter goes to the next match (Shift+Enter the one before) */
  const find = el.querySelector<HTMLFormElement>('.cvfind')!, fin = find.querySelector('input')!, said = find.querySelector<HTMLElement>('[role="status"]')!;
  const go = (back: boolean) => {
    const q = fin.value; if (!q) { said.textContent = ''; return; }
    const v = ta.value.toLowerCase(), k = q.toLowerCase(), n = v.split(k).length - 1;
    if (!n) { said.textContent = t('Not found'); return; }
    let at = back ? v.lastIndexOf(k, Math.max(0, ta.selectionStart - 1)) : v.indexOf(k, ta.selectionEnd);
    if (at < 0) at = back ? v.lastIndexOf(k) : v.indexOf(k);
    ta.focus(); ta.setSelectionRange(at, at + k.length);
    const line = v.slice(0, at).split('\n').length; ta.scrollTop = Math.max(0, (line - 5) * parseFloat(getComputedStyle(ta).lineHeight));
    said.textContent = t('{n} found', { n }); where();
  };
  find.onsubmit = e => { e.preventDefault(); go(false); };
  fin.addEventListener('keydown', e => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); go(true); } if (e.key === 'Escape') { e.preventDefault(); ta.focus(); } });

  /* in the file's own encoding (the bar under the text says which one was written) */
  const bytesOf = (now: string) => {
    const r = encodeText(mixed ? mixed.written(now) : eol === '\n' ? now : now.replace(/\n/g, eol), read.enc, mark);
    if (r.enc !== read.enc) { read.enc = r.enc; el.querySelector('.cvstatus span:last-child')!.textContent = `${ends} · ${mark ? 'UTF-8 BOM' : 'UTF-8'} · ${tabs ? t('Tabs') : t('Spaces')}`; }
    return r.bytes;
  };
  const line = new SaveLine();
  /* (Save as takes its turn like every save, so what the tab knows of its file is what was written last; pressed twice it is one) */
  let asked: Promise<void> | null = null;
  const save = (as: boolean) => (as ? asked ??= line.alone(() => write(true)).finally(() => { asked = null; }) : line.run(() => write(false)));
  const write = async (as: boolean) => {
    const native = await import('../app/native');
    /* what is typed while the file is written is not in it, so it is still to be saved */
    let now = ta.value;
    try {
      /* (a file a PC runs when it is opened is never written over by itself: files.rs TEXT_IN_PLACE; Save asks where) */
      if (!as && path && native.isTauri() && !/\.(bat|cmd|ps1|m?js|sh|bash|zsh|py|rb|php|pl|lua)$/i.test(path)) {
        try { stamp = await native.saveToPath(path, bytesOf(now), false, stamp); }
        catch (e) {
          if (!native.changedElsewhere(e)) throw e;
          const { ask } = await import('../app/form');
          if (!await ask(t('{name} was changed by another program after it was opened here. Save over it?', { name }))) return;
          now = ta.value; stamp = await native.saveToPath(path, bytesOf(now), true);
        }
        toast(t('Saved {name}.', { name }));
      } else {
        const w = await native.keepFile(name, bytesOf(now), 'text/plain'); if (!w) return;
        if (w !== 'download') { path = w; stamp = await native.fileStamp(w); name = w.split(/[\\/]/).pop() ?? name; }
        toast(w === 'download' ? t('{name} was downloaded.', { name }) : t('Saved {name}.', { name }));
      }
      saved = now; title();
    } catch (e) { toast(t('Not saved: {reason}', { reason: native.fromDesktop(e) }), 'bad'); }
  };
  /* closing PDFBrick, or a reload, asks about this file too */
  const unsaved = () => (el.isConnected && ta.value !== saved ? [name] : []);
  unsavedElsewhere.add(unsaved);
  const close = async () => {
    if (ta.value !== saved) { const { ask } = await import('../app/form'); if (!await ask(t('Close {name} without saving your changes?', { name }))) return false; }
    unsavedElsewhere.delete(unsaved); sized?.disconnect(); el.remove(); return true;
  };
  leaving.set(el, close);
  el.addEventListener('click', async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-cv]')?.dataset.cv;
    if (a === 'close') await close();
    if (a === 'save' || a === 'saveas') await save(a === 'saveas');
    if (a === 'wrap') { wrap = !wrap; ta.wrap = wrap ? 'soft' : 'off'; el.classList.toggle('wrapped', wrap); (e.target as HTMLElement).closest('[data-cv]')!.setAttribute('aria-pressed', String(wrap)); if (big()) { lines(); colour(); } }
    if (a === 'doc') {
      const C = await import('../text/code');
      const { html } = await C.codeHtml(ta.value, lang === 'plaintext' ? 'auto' : lang);
      await (await import('../office/newfile')).newDocument(undefined, `<p style="color:#5B6270;font-size:9pt">${esc(name)}</p><pre data-code="1" style="${C.CODE_CSS}">${html}</pre>`, `${name}.pdf`);
      toast(t('A document with the code is open. {name} is as it was.', { name }));
    }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target === ta) { e.preventDefault(); void close(); } });
  ta.focus(); ta.setSelectionRange(0, 0);
  void text;
}
