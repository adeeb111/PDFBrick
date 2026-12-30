// Send to…: one menu, the same everywhere, for whatever is in hand: a table, a value, a picture or a whole file. It
// lists only the places that thing can go in PDFBrick, and goes there in one step (live where it can be), so the
// parts of the app work as one rather than side by side. Keyboard: arrows move, Enter chooses, Esc closes.
import { esc, toast } from './dom';
import { state, controller, decks as DECKS } from './state';
import * as DRAW from '../draw/store';
import { may } from '../core/rights';
import { t, tn } from '../i18n/i18n';

export type Thing =
  | { kind: 'table'; rows: string[][]; name: string; /** where it is: the Simulator opens it there */ docId?: string; page?: number }
  | { kind: 'picture'; src: string; name: string }
  | { kind: 'file'; docId: string }
  /** a page of words: a note, a web page */
  | { kind: 'html'; html: string; name: string };
interface Dest { id: string; label: string; hint: string; icon: string; run: () => Promise<void> | void }

const I = {
  sheet: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  sim: '<path d="M4 19h16M7 16V9M12 16V5M17 16v-4"/>',
  doc: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>',
  web: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  slides: '<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M12 17v3M8 20h8"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  draw: '<path d="M3 21l3-1 12-12-2-2L4 18z"/>',
  collect: '<path d="M4 5h16M4 12h16M4 19h10"/>',
  present: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>',
};
const escH = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const tableHtml = (rows: string[][]) => `<table border="1" style="border-collapse:collapse;width:100%">${rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${escH(c)}</td>` : `<th>${escH(c)}</th>`)).join('')}</tr>`).join('')}</table>`;
/** A cell a spreadsheet would run (=, +, -, @, the | and % command starts, a tab or return first, or any of them after
 *  spaces) is kept as text: a ' goes before it. */
const formulaLike = (c: string) => /^[\t\r]|^\s*[=+\-@|%]/.test(c);
export const csv = (rows: string[][]) => rows.map(r => r.map(c => (/[",\n\r]/.test(c) || formulaLike(c) ? `"${(formulaLike(c) ? `'${c}` : c).replace(/"/g, '""')}"` : c)).join(',')).join('\r\n') + '\r\n';

/** Where a thing can go. */
export function destinations(x: Thing): Dest[] {
  const inspect = async (tab: string) => (await import('../workspaces/inspect')).showTab(tab);
  if (x.kind === 'table') return [
    { id: 'sheet', label: t('Sheets'), hint: t('A spreadsheet of this table'), icon: I.sheet, run: async () => { await (await import('../office/newfile')).newSpreadsheet({ name: `${x.name}.csv`, bytes: new TextEncoder().encode(csv(x.rows)) }); } },
    { id: 'sim', label: t('Simulator'), hint: t('Try other numbers; totals follow'), icon: I.sim, run: async () => { (await import('../workspaces/simulate')).simulateTable(x.rows, x.name, x.docId, x.page); await inspect('simulator'); } },
    { id: 'doc', label: t('Write document'), hint: t('A new document with this table'), icon: I.doc, run: async () => { await (await import('../office/newfile')).newDocument(undefined, `<h1>${escH(x.name)}</h1>${tableHtml(x.rows)}`, `${x.name}.pdf`); } },
    { id: 'slide', label: t('Slide'), hint: t('A slide with this table'), icon: I.slides, run: async () => {
      const { uid } = await import('../draw/model'), { tableSlides } = await import('../office/convert-docs');
      await (await import('../office/newfile')).newPresentation(tableSlides(x.name, x.rows, uid), undefined, `${x.name}.pdf`);
    } },
    { id: 'web', label: t('Web page'), hint: t('A page in Web Studio with this table'), icon: I.web, run: async () => {
      const page = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${escH(x.name)}</title>\n  <style>\n    body { margin: 0 auto; max-width: 960px; padding: 48px 24px; font-family: system-ui, sans-serif; line-height: 1.6; color: #1d1d1f; }\n    table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }\n    th, td { border-bottom: 1px solid #e5e5ea; padding: 10px 12px; text-align: left; }\n    th { font-weight: 600; }\n    .scroll { overflow-x: auto; }\n  </style>\n</head>\n<body>\n  <h1>${escH(x.name)}</h1>\n  <div class="scroll">${tableHtml(x.rows).replace(' border="1" style="border-collapse:collapse;width:100%"', '')}</div>\n</body>\n</html>\n`;
      await (await import('../web/studio')).openStudio({ name: `${x.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'table'}.html`, src: page });
    } },
    { id: 'copy', label: t('Copy'), hint: t('Paste into Excel, an email or a chat'), icon: I.copy, run: async () => {
      try { await navigator.clipboard.writeText(x.rows.map(r => r.join('\t')).join('\n')); toast(t('Copied.'), 'ok'); } catch { toast(t('The clipboard is not available here.'), 'bad'); }
    } },
  ];
  if (x.kind === 'picture') return [
    { id: 'doc', label: t('Write document'), hint: t('A new document with this picture'), icon: I.doc, run: async () => { await (await import('../office/newfile')).newDocument(undefined, `<p><img src="${escH(x.src)}" alt="${escH(x.name)}" style="max-width:100%"></p>`, `${x.name}.pdf`); } },
    { id: 'draw', label: t('New drawing'), hint: t('Draw on it, trace it into shapes'), icon: I.draw, run: async () => {
      const D = await import('../workspaces/draw'); await D.newBlankDrawing(x.name);
      const id = state.activeDoc; if (!id) return;
      const { drawings } = await import('../draw/store'), { uid } = await import('../draw/model');
      /* (in its own proportions, at most 400 by 300) */
      const im = new Image(); im.src = x.src; await im.decode().catch(() => undefined);
      const k = im.naturalWidth && im.naturalHeight ? Math.min(400 / im.naturalWidth, 300 / im.naturalHeight) : 0;
      drawings.change(id, 0, p => { p.pics.push({ id: uid('DP:'), x: 60, y: 60, w: k ? im.naturalWidth * k : 400, h: k ? im.naturalHeight * k : 300, src: x.src }); });
    } },
  ];
  const slides = async (html: string, name: string) => {
    const C = await import('../office/convert-docs'), { uid } = await import('../draw/model');
    const parts = C.outline(html, name);
    if (!parts.length) { toast(t('There are no words to make slides from.'), 'bad'); return; }
    await (await import('../office/newfile')).newPresentation(C.slidesFrom(parts, name, () => uid('TF:')), undefined, `${name}.pdf`);
    const pics = (html.match(/<img\b/gi) ?? []).length;
    if (pics) toast(tn(pics, '{n} picture was not put on the slides.', '{n} pictures were not put on the slides.'));
  };
  if (x.kind === 'html') return [
    { id: 'doc', label: t('Write document'), hint: t('To finish, print or save as Word'), icon: I.doc, run: async () => { await (await import('../office/newfile')).newDocument(undefined, `<h1>${escH(x.name)}</h1>${x.html}`, `${x.name}.pdf`); } },
    { id: 'slides', label: t('Slides'), hint: t('A slide a heading, its lines as points'), icon: I.slides, run: () => slides(x.html, x.name) },
    { id: 'web', label: t('Web page'), hint: t('The same words as a page in Web Studio'), icon: I.web, run: async () => {
      const { BASE_CSS, LOOK, lookCss } = await import('../web/sections');
      const src = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${escH(x.name)}</title>\n  <style>\n${lookCss(LOOK)}\n${BASE_CSS}\n  </style>\n</head>\n<body>\n<main class="site-section"><div class="site-wrap">\n<h1>${escH(x.name)}</h1>\n${x.html}\n</div></main>\n</body>\n</html>\n`;
      await (await import('../web/studio')).openStudio({ name: `${x.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'page'}.html`, src });
    } },
  ];
  /* a whole file */
  const go = async (tab: string) => { if (state.activeDoc !== x.docId) (await import('./actions')).switchDoc(x.docId); await inspect(tab); };
    const { drawings } = DRAW;
  const pages = [...drawings.allPages(x.docId).values()];
  /* (its words in a new document are a copy) */
  const copy = may(x.docId, 'copy'), flow = copy ? pages[0]?.frames.find(f => f.flow) : undefined;
  const deck = copy && DECKS.has(x.docId);
  const name = controller.list().find(d => d.id === x.docId)?.name.replace(/\.[^.]+$/, '') ?? t('Document');
  return [
    ...(flow ? [{ id: 'slides', label: t('Slides from its headings'), hint: t('A slide a heading, its lines as points'), icon: I.slides, run: () => slides(flow.html, name) }] : []),
    ...(deck ? [{ id: 'handout', label: t('Handout document'), hint: t('Each slide\'s words and speaker notes, to print or send'), icon: I.doc, run: async () => {
      const C = await import('../office/convert-docs');
      await (await import('../office/newfile')).newDocument(undefined, C.handout(pages, name, { slide: n => t('Slide {n}', { n }), notes: t('Notes:') }), `${name} (${t('handout')}).pdf`);
    } }] : []),
    { id: 'check', label: t('Before sending'), hint: t('Totals, dates, references and its tests'), icon: I.check, run: () => go('check') },
    { id: 'sim', label: t('Simulator'), hint: t('Try other numbers in its tables'), icon: I.sim, run: () => go('simulator') },
    { id: 'collect', label: t('Collect and Fusion'), hint: t('Its values, with your other files'), icon: I.collect, run: () => go('collect') },
    { id: 'present', label: t('Present'), hint: t('Full screen, page by page'), icon: I.present, run: async () => (await import('../workspaces/present')).present({ docId: x.docId, page: 0, notes: true }) },
  ];
}

/** Opens the menu under `anchor`. */
/* closes the open menu with its listener (a menu only removed would leave its pointerdown behind) */
let closeSendTo: ((back: boolean) => void) | null = null;
export function sendTo(anchor: HTMLElement, x: Thing) {
  closeSendTo?.(false);
  const list = destinations(x);
  const m = document.createElement('div');
  m.className = 'menu sendto'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', t('Send to'));
  m.innerHTML = list.map(d => `<button role="menuitem" data-to="${d.id}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d.icon}</svg><span><b>${esc(d.label)}</b><span>${esc(d.hint)}</span></span></button>`).join('');
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.position = 'fixed';
  m.style.maxHeight = `${innerHeight - 16}px`; m.style.overflowY = 'auto';
  m.style.top = `${Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8))}px`;
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  anchor.setAttribute('aria-expanded', 'true');
  const done = (back = true) => { m.remove(); if (closeSendTo === done) closeSendTo = null; anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); if (back) anchor.focus(); };
  closeSendTo = done;
  const away = (e: Event) => { if (!m.contains(e.target as Node) && e.target !== anchor) done(false); };
  document.addEventListener('pointerdown', away, true);
  m.addEventListener('keydown', e => {
    const b = [...m.querySelectorAll<HTMLButtonElement>('button')], i = b.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); b[e.key === 'Home' ? 0 : b.length - 1].focus(); }
  });
  m.addEventListener('click', async e => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-to]')?.dataset.to; if (!id) return;
    done(false);
    try { await list.find(d => d.id === id)!.run(); } catch (err) { toast(t('That did not work: {reason}', { reason: (err as Error).message }), 'bad'); }
  });
  m.querySelector<HTMLButtonElement>('button')?.focus();
}

/** The button that opens it, for any view. */
export const sendButton = (attr = 'data-sendto') => `<button class="secondary press sendbtn" ${attr} aria-haspopup="menu" aria-expanded="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h12M12 6l6 6-6 6"/><path d="M20 5v14"/></svg>${esc(t('Send to…'))}</button>`;
export const docName = (id: string) => controller.list().find(d => d.id === id)?.name.replace(/\.[^.]+$/, '') ?? t('Table');
