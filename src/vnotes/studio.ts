/* Visual Notes (start screen, and Publish): cheat sheets and explainers that look hand-written on notebook paper. Fill in
   the boxes on the left (editor.ts), and the pages are drawn on the right as they will be; clicking a part of a page puts
   the cursor in its box. A look, a paper, a hand and a size; then PNG
   pages (for posts), a PDF booklet, slides, or a drawing to change by hand. Kept on this computer. */
import { typing as waiting } from '../app/typing';
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { parseNotes } from './parse';
import { arrange, pageOf, SYSTEM } from './plain';
import { marksFrom, pagesFrom, sheetsOf } from './blocks';
import { notesEditor, type NotesEditor } from './editor';
import { drawNotes, THEMES, FONTS, SIZES, DEFAULT_STYLE, type Style, type FontId, type Words, type Measure, type Drawn } from './render';

interface Note { id: string; name: string; text: string; style: Style; updated: number }
const KEY = 'pdfbrick.vnotes';
const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const uid = () => `N${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function savedNotes(): Note[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter((n: Note) => n && typeof n.text === 'string') : []; } catch { return []; } }
let full = false;
/** Keeps a note on this computer. When there is no room left it says so (once, until a note is kept again). */
function keep(n: Note) {
  n.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify([n, ...savedNotes().filter(x => x.id !== n.id)])); full = false; }
  catch { if (!full) toast(t('There is no room left to keep these notes on this computer. Save them as a PDF or pictures, or delete old ones.'), 'bad'); full = true; }
}
function forget(id: string) { try { localStorage.setItem(KEY, JSON.stringify(savedNotes().filter(x => x.id !== id))); } catch { /* not kept */ } }

const words = (): Words => ({ remember: t('Remember'), tip: t('Tip'), takeaway: t('Key takeaway'), warning: t('Watch out'), definition: t('Definition'), page: t('Page {n} / {all}') });
const themeName = (id: string) => ({ notebook: t('Notebook'), pencil: t('Pencil'), marker: t('Marker'), whiteboard: t('Whiteboard'), chalkboard: t('Chalkboard'), blueprint: t('Blueprint') } as Record<string, string>)[id] ?? id;

/* ---------------------------------------------------------------- the hands, loaded once */
let loading: Promise<void> | null = null;
const fontUrl = (file: string) => new URL(`./fonts/${file}`, location.href).href;
function loadFonts(): Promise<void> {
  return loading ??= (async () => {
    if (typeof FontFace === 'undefined') return;
    const all: [string, string, string][] = [];
    for (const f of Object.values(FONTS)) { all.push([f.family, f.file, '400']); if (f.bold) all.push([f.family, f.bold, '700']); }
    await Promise.all(all.map(async ([fam, file, weight]) => { try { document.fonts.add(await new FontFace(fam, `url(${fontUrl(file)})`, { weight }).load()); } catch { /* the fallback hand is used */ } }));
  })();
}
let canvas: CanvasRenderingContext2D | null = null;
const measurer = (family: string): Measure => {
  canvas ??= document.createElement('canvas').getContext('2d');
  const cache = new Map<string, number>();
  return (s, size, o) => {
    const k = `${o?.code ? 'c' : o?.bold ? 'b' : 'n'}${size}|${s}`;
    let w = cache.get(k);
    if (w === undefined) { canvas!.font = o?.code ? `${size * 0.86}px ui-monospace, Consolas, monospace` : `${o?.bold ? '700 ' : ''}${size}px '${family}', 'Segoe Print', cursive`; w = canvas!.measureText(s).width; if (cache.size > 20000) cache.clear(); cache.set(k, w); }
    return w;
  };
};
/** A page with its hand inside (as data), so it draws the same as a picture or in a PDF. */
async function standalone(d: Drawn, font: FontId): Promise<string> {
  const f = FONTS[font], data = async (file: string) => { const b = new Uint8Array(await (await fetch(fontUrl(file))).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return `data:font/woff2;base64,${btoa(s)}`; };
  let css = `@font-face{font-family:'${f.family}';src:url(${await data(f.file)}) format('woff2')}`;
  if (f.bold) css += `@font-face{font-family:'${f.family}';font-weight:700;src:url(${await data(f.bold)}) format('woff2')}`;
  return d.svg.replace(/^<svg([^>]*)>/, (_w, a) => `<svg${a}><defs><style>${css}</style></defs>`);
}
async function png(d: Drawn, font: FontId, scale: number): Promise<Uint8Array> {
  const svg = await standalone(d, font), img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  /* (a picture of an SVG draws its font only once the font is ready: one short wait) */
  await new Promise(r => setTimeout(r, 60));
  const cv = document.createElement('canvas'); cv.width = Math.round(d.w * scale); cv.height = Math.round(d.h * scale);
  const c = cv.getContext('2d')!; c.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('png'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
const dataUrl = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return `data:image/png;base64,${btoa(s)}`; };

/* ---------------------------------------------------------------- templates */
const TEMPLATES: { id: string; name: () => string; hint: () => string; text: () => string }[] = [
  { id: 'cheat', name: () => t('Cheat sheet'), hint: () => t('Sections, a table and a reminder, in two columns'), text: () => `# ${t('Topic')}\n> ${t('One line on what this is and why it matters.')}\n\n## ${t('What it is')}\n- ${t('A short point')}\n- ${t('Another point with **one key word**')}\n\n## ${t('How to use it')}\n1. ${t('First step')}\n2. ${t('Second step')}\n\n## ${t('At a glance')}\n| ${t('Name')} | ${t('Example')} | ${t('Meaning')} |\n|---|---|---|\n| A | \`a\` | ${t('What A does')} |\n| B | \`b\` | ${t('What B does')} |\n\n!remember ${t('The one thing to keep in mind.')}` },
  { id: 'explain', name: () => t('Concept explainer'), hint: () => t('A definition, a diagram and an example'), text: () => `# ${t('Concept')}\n\n!definition ${t('A one-sentence definition, in plain words.')}\n\n## ${t('How it works')}\n\`\`\`flow\n${t('Start')} --> ${t('Step')}\n${t('Step')} -- ${t('yes')} --> ${t('Result')}\n\`\`\`\n\n## ${t('Example')}\n${t('A short, real example.')}\n\n!tip ${t('A tip that saves time.')}` },
  { id: 'compare', name: () => t('Comparison'), hint: () => t('Two things side by side, and when to pick each'), text: () => `# A ${t('or')} B\n\n![wide]\n## ${t('Side by side')}\n| | A | B |\n|---|---|---|\n| ${t('Speed')} | ${t('Fast')} | ${t('Slower')} |\n| ${t('Cost')} | ${t('More')} | ${t('Less')} |\n| ${t('Best for')} | … | … |\n\n## ${t('Pick A when')}\n- …\n\n## ${t('Pick B when')}\n- …\n\n!takeaway ${t('The short answer, in one line.')}` },
  { id: 'steps', name: () => t('Step by step'), hint: () => t('Numbered steps with a warning and a takeaway'), text: () => `# ${t('How to …')}\n\n## ${t('Steps')}\n1. ${t('First')}\n2. ${t('Then')}\n3. ${t('Finally')}\n\n!warning ${t('The mistake people make most.')}\n\n!takeaway ${t('What you can do now.')}` },
  { id: 'glossary', name: () => t('Glossary'), hint: () => t('Words and what they mean, as a table'), text: () => `# ${t('Glossary')}\n\n![wide]\n## ${t('Words')}\n| ${t('Word')} | ${t('Meaning')} |\n|---|---|\n| ${t('Term')} | ${t('What it means')} |\n| ${t('Term')} | ${t('What it means')} |` },
];
/** Opens Visual Notes: on writing given (from a Write document), on a note made before, or on its start. */
export function openVisualNotes(o: { text?: string; name?: string } = {}): Promise<void> {
  return new Promise(resolve => {
    let note: Note | null = o.text !== undefined ? { id: uid(), name: o.name || t('Visual notes'), text: o.text, style: { ...DEFAULT_STYLE }, updated: Date.now() } : null;
    let drawn: Drawn[] = [], editor: NotesEditor | null = null, places: string[] = [];
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog appw vnw" role="dialog" aria-modal="true" aria-label="${esc(t('Visual notes'))}"></div>`;
    document.body.append(wrap);
    const box = wrap.querySelector<HTMLElement>('.vnw')!, back = document.activeElement as HTMLElement | null;
    /* (the last words too, when the window closes right after them) */
    const late = () => { if (typing && note) { clearTimeout(typing); typing = 0; keep(note); void paint(); } };
    waiting.add(late);
    const close = () => { writing?.abort(); waiting.delete(late); clearTimeout(typing); if (note) keep(note); document.removeEventListener('keydown', onKey, true); wrap.remove(); back?.focus?.(); resolve(); };
    const onKey = (e: KeyboardEvent) => { if (wrap.nextElementSibling?.matches('.dialog-wrap')) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      /* back and forth over the whole page; a field that is not part of it keeps its own */
      const key = e.key.toLowerCase(), el = e.target as HTMLElement;
      if (!editor || !(e.ctrlKey || e.metaKey) || e.altKey || (key !== 'z' && key !== 'y') || (el.matches('input, textarea, select') && !el.closest('.vnlist'))) return;
      e.preventDefault(); e.stopPropagation(); if (key === 'y' || e.shiftKey) editor.redo(); else editor.undo(); };
    document.addEventListener('keydown', onKey, true);

    const drawStart = () => {
      const mine = savedNotes();
      box.innerHTML = `<header class="vizhead"><h2>${esc(t('Visual notes'))}</h2><span class="hint">${esc(t('Cheat sheets and explainers that look hand-written'))}</span><span class="grow"></span><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
        <div class="appstart"><p class="vizsec">${esc(t('Start from'))}</p><div class="appcards"><button class="appcard press" data-new="">${I('<path d="M12 5v14M5 12h14"/>')}<b>${esc(t('Blank page'))}</b><span>${esc(t('A title and one section'))}</span></button>
          ${TEMPLATES.map(x => `<button class="appcard press" data-new="${x.id}">${I('<path d="M6 3h9l4 4v14H6z"/><path d="M9 10h7M9 14h7M9 18h4"/>')}<b>${esc(x.name())}</b><span>${esc(x.hint())}</span></button>`).join('')}
          <div class="appcard note">${I('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>')}<b>${esc(t('A Write document'))}</b><span>${esc(t('In Write, Make ▸ Visual notes: its headings become sections'))}</span></div></div>
          ${mine.length ? `<p class="vizsec">${esc(t('Your notes'))}</p><ul class="applist">${mine.map(x => `<li><button class="appmine press" data-mine="${esc(x.id)}"><b>${esc(x.name)}</b><span>${esc(new Date(x.updated).toLocaleDateString())}</span></button><button class="iconbtn press" data-forget="${esc(x.id)}" aria-label="${esc(t('Delete {name}', { name: x.name }))}" title="${esc(t('Delete'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></li>`).join('')}</ul>` : ''}</div>`;
      box.querySelector<HTMLElement>('[data-new]')?.focus();
    };
    const sel = (id: keyof Style, opts: [string, string][], v: string) => `<label class="vizfld">${esc({ theme: t('Look'), paper: t('Paper'), font: t('Hand'), size: t('Size'), cols: t('Columns') }[id as string] ?? id)}<select data-st="${id}">${opts.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    const drawEditor = () => {
      const n = note!, s = n.style;
      box.innerHTML = `<header class="vizhead"><button class="iconbtn press" data-act="home" aria-label="${esc(t('All notes'))}" title="${esc(t('All notes'))}">${I('<path d="M15 6l-6 6 6 6"/>')}</button><input class="appname" data-name value="${esc(n.name)}" aria-label="${esc(t('Name'))}"><span class="hint vncount"></span><span class="grow"></span>
          <button class="secondary press" data-act="draw">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${esc(t('Open in Draw'))}</button><button class="secondary press" data-act="slides">${I('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>')}${esc(t('Slides'))}</button><button class="secondary press" data-act="pdf">PDF</button><button class="primary press" data-act="png">${esc(t('Save pictures'))}</button><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
        <div class="vnbody"><section class="vnwrite"><form class="vnask"><label for="vnwish">${esc(t('Say what the page is about, or paste your text'))}</label><textarea id="vnwish" rows="2" dir="auto" maxlength="20000" placeholder="${esc(t('How photosynthesis works, for a 12-year-old'))}"></textarea><div class="vnaskrow"><button class="primary press" data-make>${esc(t('Make the page'))}</button><button type="button" class="secondary press" data-model hidden>${esc(t('Choose a model'))}</button><span class="hint" data-say role="status"></span></div></form>
          <div class="vnlist" role="group" aria-label="${esc(t('Your notes'))}"></div>
          <details class="vnhelp vnlook"><summary>${esc(t('Look and size'))}</summary><div class="vnstyle">${sel('theme', THEMES.map(x => [x.id, themeName(x.id)]), s.theme)}${sel('paper', [['ruled', t('Ruled')], ['dotted', t('Dotted')], ['grid', t('Grid')], ['plain', t('Plain')]], s.paper)}${sel('font', [['kalam', 'Kalam'], ['caveat', 'Caveat'], ['patrick', 'Patrick Hand']], s.font)}${sel('size', [['post', t('Post (1080 × 1350)')], ['square', t('Square (1080 × 1080)')], ['a4', 'A4'], ['letter', 'Letter'], ['slide', t('Slide (16:9)')]], s.size)}${sel('cols', [['0', t('Automatic')], ['1', '1'], ['2', '2'], ['3', '3']], String(s.cols))}
            <label class="vizchk"><input type="checkbox" data-st="spiral"${s.spiral ? ' checked' : ''}>${esc(t('Spiral'))}</label><label class="vizchk"><input type="checkbox" data-st="margin"${s.margin ? ' checked' : ''}>${esc(t('Margin line'))}</label>
            <label class="vizfld">${esc(t('Corner label'))}<input data-st="tag" value="${esc(s.tag)}" placeholder="${esc(t('Cheat sheet'))}"></label><label class="vizfld">${esc(t('Footer'))}<input data-st="footer" value="${esc(s.footer)}" placeholder="@${esc(t('your-name'))}"></label></div></details><div class="vnbar"></div></section>
        <section class="vnpages" aria-label="${esc(t('Pages'))}" aria-live="polite"></section></div>`;
      const n0 = n; editor = notesEditor(box.querySelector('.vnlist')!, box.querySelector('.vnbar')!, sheetsOf(parseNotes(n.text)), () => { n0.text = marksFrom(editor!.sheets()); changed(); });
      void paint();
    };
    let seq = 0;
    const paint = async () => {
      if (!note) return;
      const me = ++seq; await loadFonts(); if (me !== seq || !note) return;
      const f = FONTS[note.style.font] ?? FONTS.kalam;
      const made = pagesFrom(editor!.sheets()); places = made.places;
      drawn = drawNotes(made.pages, note.style, words(), measurer(f.family));
      const host = box.querySelector<HTMLElement>('.vnpages'); if (!host) return;
      host.innerHTML = drawn.map((d, i) => `<figure class="vnpage" data-page="${i}">${d.svg}<figcaption>${esc(t('Page {n} / {all}', { n: i + 1, all: drawn.length }))}${(d.told ?? []).map(x => `<br>${esc(x)}`).join('')}</figcaption></figure>`).join('');
      const c = box.querySelector('.vncount'); if (c) c.textContent = drawn.length > 1 ? t('{n} pages', { n: drawn.length }) : '';
    };
    let typing = 0;
    const changed = () => { if (!note) return; clearTimeout(typing); const n = note; typing = window.setTimeout(() => { typing = 0; if (note === n) void paint(); keep(n); }, 250); };
    const name = () => (note?.name || 'notes').replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'notes';
    const pictures = async (scale: number) => { const f = note!.style.font; const out: Uint8Array[] = []; for (const d of drawn) out.push(await png(d, f, scale)); return out; };
    const toPages = async () => { const pics = await pictures(2), { emptyPage } = await import('../draw/model'); return drawn.map((d, i) => { const p = emptyPage(); p.pics.push({ id: `DP:${Date.now().toString(36)}${i}`, x: 0, y: 0, w: d.w * 0.75, h: d.h * 0.75, src: dataUrl(pics[i]) }); return { w: d.w * 0.75, h: d.h * 0.75, page: p }; }); };

    /* the page from a few words (the person's own model writes it) or from pasted text (laid out here when there is no model) */
    let writing: AbortController | null = null;
    const makePage = async () => {
      const f = box.querySelector<HTMLFormElement>('.vnask')!, q = f.querySelector('textarea')!, go = f.querySelector<HTMLButtonElement>('[data-make]')!, say = f.querySelector<HTMLElement>('[data-say]')!, model = f.querySelector<HTMLElement>('[data-model]')!, n = note;
      if (writing) { writing.abort(); return; }
      const wish = q.value.trim(); if (!wish || !n) { q.focus(); return; }
      const use = (text: string) => {
        const made = sheetsOf(parseNotes(text)), nm = made[0]?.title;
        if (nm && [t('Visual notes'), ...TEMPLATES.map(x => x.name())].includes(n.name)) { n.name = nm.slice(0, 120); box.querySelector<HTMLInputElement>('[data-name]')!.value = n.name; }
        editor!.load(made);
        changed();
      };
      const pasted = wish.length > 200 || /\n/.test(wish), [{ complete, notReady }, { aiSwitch }] = await Promise.all([import('../ai/client'), import('../ai/switch')]);
      model.hidden = true;
      if (note !== n || !f.isConnected) return;
      if (aiSwitch() !== 'ask' || notReady()) {
        if (pasted) { use(arrange(wish)); say.textContent = t('Laid out from your text. Change anything below.'); return; }
        say.textContent = t('Writing about a subject needs an AI model. Pasted text works without one.'); model.hidden = false; return;
      }
      const mine = writing = new AbortController(); go.textContent = t('Stop'); say.textContent = t('Writing…');
      let cut = false, end = '';
      try {
        const a = await complete(SYSTEM, wish, undefined, () => { cut = true; }, undefined, { stop: mine.signal, lane: 'vnotes' }), page = a === null ? null : pageOf(a);
        if (note === n && f.isConnected && page && !cut) { use(page); end = t('Done. Check the facts before you use it.'); }
        else end = cut ? t('The model stopped before it was done. Ask for less, or choose a larger model.') : a === null ? t('Nothing was made.') : t('The model’s answer was not a page. Try again.');
      } catch (x) { end = String((x as Error)?.message ?? x); }
      writing = null; go.textContent = t('Make the page'); say.textContent = end;
    };
    wrap.addEventListener('submit', e => { e.preventDefault(); void makePage(); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.target as HTMLElement).id === 'vnwish') { e.preventDefault(); void makePage(); } });
    wrap.addEventListener('click', async e => {
      const el = e.target as HTMLElement;
      if (el.closest('[data-model]')) { close(); void (await import('../office/make-ui')).toModels(); return; }
      if (el === wrap || el.closest('[data-x]')) { close(); return; }
      const nw = el.closest<HTMLElement>('[data-new]');
      if (nw) { const tp = TEMPLATES.find(x => x.id === nw.dataset.new); note = { id: uid(), name: tp ? tp.name() : t('Visual notes'), text: tp ? tp.text() : '', style: { ...DEFAULT_STYLE }, updated: Date.now() }; keep(note); drawEditor(); return; }
      const mine = el.closest<HTMLElement>('[data-mine]')?.dataset.mine; if (mine) { note = savedNotes().find(x => x.id === mine) ?? null; if (note) { note.style = { ...DEFAULT_STYLE, ...note.style }; } drawEditor(); return; }
      const fg = el.closest<HTMLElement>('[data-forget]')?.dataset.forget;
      if (fg) { const { ask } = await import('../app/form'); const x = savedNotes().find(q => q.id === fg); if (x && await ask(t('Delete {name}? Pictures and files you saved are not touched.', { name: x.name }), t('Delete'), { cancelFirst: true })) { forget(fg); drawStart(); } return; }
      /* a part of a page: the cursor goes to its box */
      const part = el.closest<SVGGElement>('[data-line]');
      if (part && editor) { const at = places[Number(part.getAttribute('data-line'))]; if (at) editor.goTo(at); return; }
      const act = el.closest<HTMLElement>('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'home') { writing?.abort(); clearTimeout(typing); typing = 0; if (note) keep(note); note = null; editor = null; drawStart(); return; }
      /* (what was typed a moment ago is in what is saved) */
      if (typing) { clearTimeout(typing); typing = 0; if (note) keep(note); await paint(); }
      if (!note || !drawn.length) return;
      const { keepFile } = await import('../app/native');
      try {
        if (act === 'png') {
          const pics = await pictures(drawn[0].w >= 1000 ? 1 : 2);
          if (pics.length === 1) { await keepFile(`${name()}.png`, pics[0], 'image/png'); return; }
          const { zipSync } = await import('fflate');
          await keepFile(`${name()}.zip`, zipSync(Object.fromEntries(pics.map((b, i) => [`${name()}-${String(i + 1).padStart(2, '0')}.png`, b]))), 'application/zip');
          return;
        }
        if (act === 'pdf') {
          const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.create(), pics = await pictures(2);
          doc.setTitle(note.name); doc.setCreator('PDFBrick Visual notes');
          for (const [i, b] of pics.entries()) { const im = await doc.embedPng(b), pg = doc.addPage([drawn[i].w * 0.75, drawn[i].h * 0.75]); pg.drawImage(im, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() }); }
          await keepFile(`${name()}.pdf`, await doc.save(), 'application/pdf');
          return;
        }
        if (act === 'draw') { const pages = await toPages(); close(); await (await import('../office/newfile')).openDrawingPages(`${name()}.pdf`, pages); return; }
        if (act === 'slides') { const pages = await toPages(); close(); await (await import('../office/newfile')).newPresentation(pages.map(p => p.page), { w: pages[0].w, h: pages[0].h }, `${name()}.pdf`); return; }
      } catch (err) { toast(t('That could not be made: {reason}', { reason: (err as Error).message }), 'bad'); }
    });
    wrap.addEventListener('input', e => {
      const el = e.target as HTMLInputElement; if (!note) return;
      if (el.dataset.name !== undefined) { note.name = el.value.slice(0, 120); changed(); return; }
      const k = el.dataset.st as keyof Style | undefined; if (!k) return;
      const st = note.style as unknown as Record<string, unknown>;
      st[k] = (el as HTMLInputElement).type === 'checkbox' ? (el as HTMLInputElement).checked : k === 'cols' ? Number(el.value) : el.value.slice(0, 80);
      changed();
    });
    if (note) { note.text = marksFrom(sheetsOf(parseNotes(note.text))); keep(note); drawEditor(); } else drawStart();
  });
}
export { SIZES };
