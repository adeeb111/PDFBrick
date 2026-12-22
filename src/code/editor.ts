// Code and configuration files (a router config, a log, YAML, a script) open here, the way every code tool shows them:
// a fixed-width face, line numbers, colours by language, and the text exactly as written. Saving writes the same
// kind of file back, with its own line endings, encoding mark and indentation; nothing is reflowed or styled. A copy
// can still be made into a document or a PDF (Make a document), as a coloured code block.
import { SaveLine } from '../core/save-turn';
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';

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
    <footer class="cvstatus"><span class="cvpos"></span><span>${esc(eol === '\n' ? 'LF' : eol === '\r' ? 'CR' : 'CRLF')} · ${esc(bom ? 'UTF-8 BOM' : read.enc.toUpperCase())} · ${esc(tabs ? t('Tabs') : t('Spaces'))}</span></footer>`;
  document.body.append(el);
  const ta = el.querySelector<HTMLTextAreaElement>('.cvtext')!, hl = el.querySelector<HTMLElement>('.cvhl code')!, nums = el.querySelector<HTMLElement>('.cvnums')!, pos = el.querySelector<HTMLElement>('.cvpos')!;
  el.querySelector('.cvname')!.textContent = name;
  ta.value = text;

  /* colours: highlight.js, by the file's language, once typing pauses */
  let hljs: typeof import('highlight.js').default | null = null, timer = 0;
  const colour = () => {
    const v = ta.value;
    if (!hljs || v.length > PLAIN_OVER) { hl.textContent = v + '\n'; return; }
    try { hl.innerHTML = (lang !== 'auto' && hljs.getLanguage(lang) ? hljs.highlight(v, { language: lang, ignoreIllegals: true }) : hljs.highlightAuto(v)).value + '\n'; }
    catch { hl.textContent = v + '\n'; }
  };
  const lines = () => { const n = ta.value.split('\n').length; nums.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); };
  const where = () => { const before = ta.value.slice(0, ta.selectionStart).split('\n'); pos.textContent = t('Line {l}, column {c}', { l: before.length, c: before[before.length - 1].length + 1 }); };
  const title = () => { el.querySelector('.cvname')!.textContent = `${ta.value !== saved ? '● ' : ''}${name}`; };
  void import('highlight.js/lib/common').then(m => { hljs = m.default; colour(); const l = el.querySelector('.cvlang')!; l.textContent = SHOWN[lang] ?? (lang === 'auto' || lang === 'plaintext' ? t('Text') : lang[0].toUpperCase() + lang.slice(1)); });
  hl.textContent = text + '\n'; lines(); where();
  ta.addEventListener('input', () => { lines(); title(); clearTimeout(timer); hl.textContent = ta.value + '\n'; timer = window.setTimeout(colour, 250); });
  ta.addEventListener('scroll', () => { hl.parentElement!.scrollTop = ta.scrollTop; hl.parentElement!.scrollLeft = ta.scrollLeft; nums.scrollTop = ta.scrollTop; });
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
  const bytesOf = () => {
    const r = encodeText(eol === '\n' ? ta.value : ta.value.replace(/\n/g, eol), read.enc, mark);
    if (r.enc !== read.enc) { read.enc = r.enc; el.querySelector('.cvstatus span:last-child')!.textContent = `${eol === '\n' ? 'LF' : eol === '\r' ? 'CR' : 'CRLF'} · ${mark ? 'UTF-8 BOM' : 'UTF-8'} · ${tabs ? t('Tabs') : t('Spaces')}`; }
    return r.bytes;
  };
  const line = new SaveLine();
  const save = (as: boolean) => (as ? write(true) : line.run(() => write(false)));
  const write = async (as: boolean) => {
    const native = await import('../app/native');
    try {
      if (!as && path && native.isTauri()) {
        try { stamp = await native.saveToPath(path, bytesOf(), false, stamp); }
        catch (e) {
          if (!native.changedElsewhere(e)) throw e;
          const { ask } = await import('../app/form');
          if (!await ask(t('{name} was changed by another program after it was opened here. Save over it?', { name }))) return;
          stamp = await native.saveToPath(path, bytesOf(), true);
        }
        toast(t('Saved {name}.', { name }));
      } else {
        const w = await native.keepFile(name, bytesOf(), 'text/plain'); if (!w) return;
        if (w !== 'download') { path = w; stamp = await native.fileStamp(w); name = w.split(/[\\/]/).pop() ?? name; }
        toast(w === 'download' ? t('{name} was downloaded.', { name }) : t('Saved {name}.', { name }));
      }
      saved = ta.value; title();
    } catch (e) { toast(t('Not saved: {reason}', { reason: native.fromDesktop(e) }), 'bad'); }
  };
  const close = async () => {
    if (ta.value !== saved) { const { ask } = await import('../app/form'); if (!await ask(t('Close {name} without saving your changes?', { name }))) return false; }
    el.remove(); return true;
  };
  leaving.set(el, close);
  el.addEventListener('click', async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-cv]')?.dataset.cv;
    if (a === 'close') await close();
    if (a === 'save' || a === 'saveas') await save(a === 'saveas');
    if (a === 'wrap') { wrap = !wrap; ta.wrap = wrap ? 'soft' : 'off'; el.classList.toggle('wrapped', wrap); (e.target as HTMLElement).closest('[data-cv]')!.setAttribute('aria-pressed', String(wrap)); }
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
