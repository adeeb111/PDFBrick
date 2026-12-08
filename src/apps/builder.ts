/* App Builder (Website ▸ Web app): small web apps made from blocks, like a quotation calculator. Start from nothing, a
   template, an app made before, an app's HTML file, or cells of a sheet. Blocks at the side; the app itself in the
   middle, working as it will (click a block to change it); the chosen block's settings, or the app's, on the other
   side. Export app: one HTML file that works in any browser with no connection; Web Studio can put an app in a page.
   Apps are kept on this computer. */
import { esc, toast } from '../app/dom';
import { t, locale } from '../i18n/i18n';
import { CSS, FUNCTIONS, mount, parse, namesIn, type App, type Block, type Fmt } from './runtime.js';
import { TEMPLATES, blank, newBlockId } from './templates';

const KEY = 'pdfbrick.apps';
const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = { x: '<path d="M6 6l12 12M18 6 6 18"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', back: '<path d="M15 6l-6 6 6 6"/>', file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>', plus: '<path d="M12 5v14M5 12h14"/>', sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>' };
type Kind = Block['kind'];
const KINDS: [Kind, () => string, string][] = [
  ['heading', () => t('Heading'), '<path d="M6 5v14M18 5v14M6 12h12"/>'], ['text', () => t('Text'), '<path d="M4 7h16M4 12h16M4 17h10"/>'],
  ['number', () => t('Number'), '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>'], ['slider', () => t('Slider'), '<path d="M4 12h16"/><circle cx="10" cy="12" r="3"/>'],
  ['choice', () => t('Choice'), '<circle cx="12" cy="12" r="9"/><path d="m8 11 4 4 4-4"/>'], ['textin', () => t('Text box'), '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 10v4"/>'],
  ['date', () => t('Date'), '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'], ['tick', () => t('Tick box'), '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>'],
  ['items', () => t('Line items'), '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M10 4v16"/>'], ['formula', () => t('Formula'), '<path d="M9 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h2M15 4h2a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-2"/>'],
  ['result', () => t('Result'), '<path d="M5 9h14M5 15h14"/>'], ['chart', () => t('Chart'), '<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>'], ['buttons', () => t('Buttons'), '<rect x="3" y="8" width="8" height="8" rx="2"/><rect x="13" y="8" width="8" height="8" rx="2"/>'],
];
const kindName = (k: Kind) => KINDS.find(x => x[0] === k)![1]();
const FMTS: [Fmt, () => string][] = [['', () => t('As typed')], ['number', () => t('Number')], ['money', () => t('Money')], ['percent', () => t('Percent (0.13 shows 13%)')], ['int', () => t('Whole number')], ['text', () => t('Text')]];

/* ---------------------------------------------------------------- kept apps */
export function savedApps(): App[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? (l as App[]).filter(a => a && Array.isArray(a.blocks)) : []; } catch { return []; } }
function keep(a: App) {
  a.updated = Date.now();
  const all = [a, ...savedApps().filter(x => x.id !== a.id)];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { toast(t('There is no room left to keep this app on this computer. Export it, use a smaller logo, or delete old apps.'), 'bad'); }
}
function forget(id: string) { try { localStorage.setItem(KEY, JSON.stringify(savedApps().filter(x => x.id !== id))); } catch { /* not kept */ } }

/** The words an app's buttons say, in the language chosen when it is made. */
const words = () => ({ add: t('Add a row'), remove: t('Remove'), copy: t('Copy summary'), print: t('Print or save as PDF'), reset: t('Start again'), copied: t('Copied.'), error: t('Check this formula') });

/** One HTML file holding an app: its blocks as data, and the code that runs it. Opens offline in any browser. */
export async function appHtml(a: App): Promise<string> {
  const src = (await import('./runtime.js?raw')).default;
  const data = JSON.stringify({ ...a, words: words(), lang: locale() }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="${esc(locale())}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="PDFBrick App Builder"><title>${esc(a.title || a.name)}</title><style>body{margin:0;background:#fff}${CSS}</style></head><body><div id="app"></div><script type="application/json" id="pbapp">${data}</script><script type="module">${src}\nmount(document.getElementById('app'), JSON.parse(document.getElementById('pbapp').textContent));</script></body></html>`;
}
/** A name is written in small letters: shown so as it is typed, the caret where it was. */
const small = (el: { value: string; selectionStart?: number | null; setSelectionRange?: (a: number, b: number) => void }) => { const v = el.value.toLowerCase(); if (v === el.value) return; const at = el.selectionStart ?? v.length; el.value = v; el.setSelectionRange?.(at, at); };
/** The app inside an HTML file exported here (null: not one). */
export function appFromHtml(html: string): App | null {
  const m = /<script type="application\/json" id="pbapp">([\s\S]*?)<\/script>/.exec(html); if (!m) return null;
  try { const a = JSON.parse(m[1]) as App; if (!Array.isArray(a.blocks)) return null; const words = (v: unknown, d = '') => (typeof v === 'string' ? v : d).slice(0, 120);
    return { ...a, name: words(a.name, 'App'), title: words(a.title), currency: words(a.currency, '$'), accent: typeof a.accent === 'string' && /^#[0-9a-f]{6}$/i.test(a.accent) ? a.accent : undefined, logo: typeof a.logo === 'string' && /^data:image\/[a-z+]{3,8};base64,[A-Za-z0-9+/=]+$/.test(a.logo) ? a.logo : undefined, id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, blocks: a.blocks.filter(b => b && typeof b.kind === 'string' && KINDS.some(k => k[0] === b.kind)) }; } catch { return null; }
}

/** Website: a page (Web Studio) or a web app (App Builder)? null when closed. */
export function pickWebKind(): Promise<'page' | 'app' | null> {
  return new Promise(res => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog webkind" role="dialog" aria-modal="true" aria-label="${esc(t('Website'))}"><h2>${esc(t('What are you making?'))}</h2><div class="appcards two">
      <button class="appcard press" data-k="page">${I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 13h6M7 16h10"/>')}<b>${esc(t('Web page'))}</b><span>${esc(t('A page or site: words, pictures, sections. Edit it by eye.'))}</span></button>
      <button class="appcard press" data-k="app">${I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8"/>')}<b>${esc(t('Web app'))}</b><span>${esc(t('A calculator or form: inputs, formulas and results, like a quotation.'))}</span></button></div></div>`;
    document.body.append(wrap);
    const done = (v: 'page' | 'app' | null) => { document.removeEventListener('keydown', key, true); wrap.remove(); res(v); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    document.addEventListener('keydown', key, true);
    wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap) done(null); const k = el.closest<HTMLElement>('[data-k]')?.dataset.k; if (k) done(k as 'page' | 'app'); });
    wrap.querySelector<HTMLElement>('[data-k="page"]')?.focus();
  });
}

export interface OpenOpts { app?: App; /** what to do with the app instead of only keeping it (Web Studio: put it in the page) */ use?: { label: string; run: (a: App) => void | Promise<void> } }
/** Opens App Builder: on an app, or on its start (templates, apps made before). */
export function openAppBuilder(o: OpenOpts = {}): Promise<void> {
  return new Promise(resolve => {
    let a: App | null = o.app ?? null, picked = '', api: ReturnType<typeof mount> | null = null;
    if (!document.getElementById('pbapp-css')) { const st = document.createElement('style'); st.id = 'pbapp-css'; st.textContent = CSS; document.head.append(st); }
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog appw" role="dialog" aria-modal="true" aria-label="${esc(t('Web app builder'))}"></div>`;
    document.body.append(wrap);
    const box = wrap.querySelector<HTMLElement>('.appw')!, back = document.activeElement as HTMLElement | null;
    const close = () => { if (a) keep(a); document.removeEventListener('keydown', onKey, true); wrap.remove(); back?.focus?.(); resolve(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !wrap.nextElementSibling?.matches('.dialog-wrap')) { e.stopPropagation(); if (picked) { picked = ''; drawApp(); } else close(); } };
    document.addEventListener('keydown', onKey, true);

    /* ------------------------------------------------ the start: what to begin from */
    const drawStart = () => {
      const mine = savedApps();
      box.innerHTML = `<header class="vizhead"><h2>${esc(t('Web app builder'))}</h2><span class="hint">${esc(t('Calculators and forms that work offline, in one HTML file'))}</span><span class="grow"></span><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I(IC.x)}</button></header>
        <div class="appstart">
          <p class="vizsec">${esc(t('Start from'))}</p>
          <div class="appcards"><button class="appcard press" data-new="blank">${I(IC.plus)}<b>${esc(t('Blank app'))}</b><span>${esc(t('Two numbers and a total, to build on'))}</span></button>
          ${TEMPLATES.map(x => `<button class="appcard press" data-new="${x.id}">${I(x.icon)}<b>${esc(x.name())}</b><span>${esc(x.hint())}</span></button>`).join('')}</div>
          <p class="vizsec">${esc(t('Or pick up from'))}</p>
          <div class="appcards"><button class="appcard press" data-open="file">${I(IC.file)}<b>${esc(t('An app file'))}</b><span>${esc(t('An app exported from here (.html)'))}</span></button>
          <div class="appcard note">${I(IC.sheet)}<b>${esc(t('Cells of a sheet'))}</b><span>${esc(t('In Sheets, select the cells and choose Make a web app'))}</span></div></div>
          ${mine.length ? `<p class="vizsec">${esc(t('Your apps'))}</p><ul class="applist">${mine.map(x => `<li><button class="appmine press" data-mine="${esc(x.id)}"><b>${esc(x.name)}</b><span>${esc(x.updated ? new Date(x.updated).toLocaleDateString(locale()) : '')}</span></button><button class="iconbtn press" data-forget="${esc(x.id)}" aria-label="${esc(t('Delete {name}', { name: x.name }))}" title="${esc(t('Delete'))}">${I(IC.trash)}</button></li>`).join('')}</ul>` : ''}
        </div>`;
      box.querySelector<HTMLElement>('[data-new="blank"]')?.focus();
    };
    /* ------------------------------------------------ an app being made */
    const drawApp = () => {
      if (!a) { drawStart(); return; }
      box.innerHTML = `<header class="vizhead"><button class="iconbtn press" data-act="home" aria-label="${esc(t('All apps'))}" title="${esc(t('All apps'))}">${I(IC.back)}</button><input class="appname" data-app="name" value="${esc(a.name)}" aria-label="${esc(t('Name'))}"><span class="hint appnote"></span><span class="grow"></span>
          ${o.use ? `<button class="secondary press" data-act="use">${esc(o.use.label)}</button>` : ''}<button class="primary press" data-act="export">${esc(t('Export app'))}</button><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I(IC.x)}</button></header>
        <div class="appbody"><nav class="vizkinds" aria-label="${esc(t('Blocks'))}"><p class="vizsec">${esc(t('Add a block'))}</p>${KINDS.map(([k, n, ic]) => `<button class="vizkind press" data-addblk="${k}">${I(ic)}<span>${esc(n())}</span></button>`).join('')}</nav>
        <main class="appprev"><div class="appstage"></div></main><aside class="vizside appside"></aside></div>`;
      api = mount(box.querySelector<HTMLElement>('.appstage')!, a, { edit: true, picked, onPick: id => { picked = id; api?.redraw(picked); drawSide(); }, onChange: () => undefined });
      drawSide();
    };
    const blockOf = () => a?.blocks.find(b => b.id === picked);
    const names = (except?: Block) => (a?.blocks ?? []).filter(b => b.name && b !== except).flatMap(b => (b.kind === 'items' ? (b.cols ?? []).map(c => `${b.name}.${c.name}`) : [b.name!]));
    const formulaNote = (f: string, b?: Block) => { try { const known = new Set([...names(b), ...(b?.kind === 'items' ? (b.cols ?? []).map(c => c.name) : [])]); const miss = [...namesIn(parse(f))].filter(n => !known.has(n)); return miss.length ? t('Not a name in this app: {names}', { names: miss.join(', ') }) : ''; } catch (e) { return t('Something is not right near “{at}”', { at: (e as Error).message }); } };
    const field = (label: string, html: string) => `<label class="vizfld">${esc(label)}${html}</label>`;
    const fmtSel = (v: Fmt | undefined, attr = 'data-b="fmt"') => `<select ${attr}>${FMTS.map(([k, n]) => `<option value="${k}"${(v ?? '') === k ? ' selected' : ''}>${esc(n())}</option>`).join('')}</select>`;
    const drawSide = () => {
      const side = box.querySelector<HTMLElement>('.appside'); if (!side || !a) return;
      const b = blockOf();
      if (!b) {
        side.innerHTML = `<p class="vizsec">${esc(t('The app'))}</p>${field(t('Title'), `<input data-app="title" value="${esc(a.title)}">`)}
          ${field(t('Accent colour'), `<input type="color" data-app="accent" value="${esc(/^#[0-9a-f]{6}$/i.test(a.accent ?? '') ? a.accent! : '#a6321f')}">`)}
          ${field(t('Money sign'), `<input data-app="currency" value="${esc(a.currency ?? '$')}" maxlength="4">`)}
          <div class="vizfld">${esc(t('Logo'))}<div class="row">${a.logo ? `<img class="applogo" src="${a.logo}" alt="">` : ''}<button class="secondary press" data-act="logo">${esc(a.logo ? t('Change') : t('Choose a picture…'))}</button>${a.logo ? `<button class="iconbtn press" data-act="nologo" aria-label="${esc(t('Remove the logo'))}">${I(IC.trash)}</button>` : ''}</div></div>
          <p class="hint">${esc(t('Click a block in the app to change it.'))}</p>`;
        return;
      }
      const i = a.blocks.indexOf(b);
      const top = `<div class="row apptools"><b>${esc(kindName(b.kind))}</b><span class="grow"></span><button class="iconbtn press" data-move="-1" aria-label="${esc(t('Move up'))}" title="${esc(t('Move up'))}"${i ? '' : ' disabled'}>${I(IC.up)}</button><button class="iconbtn press" data-move="1" aria-label="${esc(t('Move down'))}" title="${esc(t('Move down'))}"${i < a.blocks.length - 1 ? '' : ' disabled'}>${I(IC.down)}</button><button class="iconbtn press" data-act="dup" aria-label="${esc(t('Copy'))}" title="${esc(t('Copy'))}">${I(IC.copy)}</button><button class="iconbtn press" data-act="del" aria-label="${esc(t('Delete'))}" title="${esc(t('Delete'))}">${I(IC.trash)}</button></div>`;
      const named = ['number', 'slider', 'choice', 'textin', 'date', 'tick', 'items', 'formula', 'result'].includes(b.kind);
      let body = '';
      if (b.kind === 'heading' || b.kind === 'text') body = field(t('Words'), `<textarea data-b="text" rows="3">${esc(b.text ?? '')}</textarea>`);
      if (named) body += field(t('Label'), `<input data-b="label" value="${esc(b.label ?? '')}">`) + field(t('Name (for formulas)'), `<input data-b="name" value="${esc(b.name ?? '')}" spellcheck="false" class="mono">`);
      if (['number', 'textin', 'date'].includes(b.kind)) body += field(t('Starts as'), `<input data-b="value" value="${esc(b.value ?? '')}"${b.kind === 'date' ? ' type="date"' : ''}>`);
      if (b.kind === 'number') body += field(t('Shown as'), fmtSel(b.fmt));
      if (b.kind === 'slider') body += `<div class="row appgrid">${field(t('From'), `<input data-b="min" inputmode="decimal" value="${esc(b.min ?? 0)}">`)}${field(t('To'), `<input data-b="max" inputmode="decimal" value="${esc(b.max ?? 100)}">`)}${field(t('Step'), `<input data-b="step" inputmode="decimal" value="${esc(b.step ?? 1)}">`)}</div>${field(t('Starts at'), `<input data-b="value" inputmode="decimal" value="${esc(b.value ?? 0)}">`)}${field(t('Shown as'), fmtSel(b.fmt))}`;
      if (b.kind === 'tick') body += `<label class="vizchk"><input type="checkbox" data-b="value"${Number(b.value) ? ' checked' : ''}>${esc(t('Ticked to start with'))}</label><p class="hint">${esc(t('In formulas it is 1 when ticked, 0 when not.'))}</p>`;
      if (b.kind === 'choice') body += field(t('Choices: one a line, as words = value'), `<textarea data-b="options" rows="5" class="mono">${esc((b.options ?? []).map(x => (x.label === x.value ? x.label : `${x.label} = ${x.value}`)).join('\n'))}</textarea>`);
      if (b.kind === 'formula' || b.kind === 'result') body += field(t('Formula'), `<textarea data-b="formula" rows="3" class="mono" spellcheck="false">${esc(b.formula ?? '')}</textarea>`) + `<p class="hint appferr" role="status">${esc(formulaNote(b.formula ?? '', b))}</p>${field(t('Shown as'), fmtSel(b.fmt))}`
        + (b.kind === 'formula' ? `<label class="vizchk"><input type="checkbox" data-b="show"${b.show ? ' checked' : ''}>${esc(t('Show it in the app'))}</label>` : `<label class="vizchk"><input type="checkbox" data-b="big"${b.big ? ' checked' : ''}>${esc(t('Large'))}</label>${field(t('Bar: its share of (a formula, optional)'), `<input data-b="of" class="mono" value="${esc(b.of ?? '')}">`)}`)
        + `<details class="appnames"><summary>${esc(t('Names and functions'))}</summary><div>${names(b).map(n => `<button class="dbpill press" data-ins="${esc(n)}">${esc(n)}</button>`).join('')}</div><div>${FUNCTIONS.map(f => `<button class="dbpill press" data-ins="${f}(">${f}</button>`).join('')}</div></details>`;
      if (b.kind === 'items') body += `<p class="vizsec">${esc(t('Columns'))}</p>${(b.cols ?? []).map((c, k) => `<div class="appcol"><input data-col="${k}" data-k="label" value="${esc(c.label ?? c.name)}" aria-label="${esc(t('Label'))}"><input data-col="${k}" data-k="name" value="${esc(c.name)}" class="mono" aria-label="${esc(t('Name (for formulas)'))}"><select data-col="${k}" data-k="kind" aria-label="${esc(t('Kind'))}">${(['text', 'number', 'formula'] as const).map(x => `<option value="${x}"${c.kind === x ? ' selected' : ''}>${esc({ text: t('Text'), number: t('Number'), formula: t('Formula') }[x])}</option>`).join('')}</select>${c.kind === 'formula' ? `<input data-col="${k}" data-k="formula" class="mono" value="${esc(c.formula ?? '')}" aria-label="${esc(t('Formula'))}">${fmtSel(c.fmt, `data-col="${k}" data-k="fmt" aria-label="${esc(t('Shown as'))}"`)}` : ''}<button class="iconbtn press" data-delcol="${k}" aria-label="${esc(t('Remove'))}">${I(IC.trash)}</button></div>`).join('')}<button class="dbadd press" data-act="addcol">${I(IC.plus)}${esc(t('Add a column'))}</button><p class="hint">${esc(t('In a formula column, the other columns are known by their names (=qty*price). Elsewhere a column is a list: SUM({name}.total).', { name: b.name ?? 'items' }))}</p>`;
      if (b.kind === 'chart') {
        const items = a.blocks.filter(x => x.kind === 'items');
        body += field(t('Kind'), `<select data-b="type"><option value="bar"${b.type !== 'pie' ? ' selected' : ''}>${esc(t('Bar'))}</option><option value="pie"${b.type === 'pie' ? ' selected' : ''}>${esc(t('Pie'))}</option></select>`) + field(t('Label'), `<input data-b="label" value="${esc(b.label ?? '')}">`)
          + field(t('From'), `<select data-b="items"><option value="">${esc(t('Formulas, below'))}</option>${items.map(x => `<option value="${esc(x.name)}"${b.items === x.name ? ' selected' : ''}>${esc(x.label || x.name)}</option>`).join('')}</select>`);
        const it = items.find(x => x.name === b.items);
        if (it) body += field(t('Labels'), `<select data-b="labelCol">${(it.cols ?? []).map(c => `<option value="${esc(c.name)}"${b.labelCol === c.name ? ' selected' : ''}>${esc(c.label ?? c.name)}</option>`).join('')}</select>`) + field(t('Numbers'), `<select data-b="valueCol">${(it.cols ?? []).filter(c => c.kind !== 'text').map(c => `<option value="${esc(c.name)}"${b.valueCol === c.name ? ' selected' : ''}>${esc(c.label ?? c.name)}</option>`).join('')}</select>`);
        else body += field(t('Parts: one a line, as words = formula'), `<textarea data-b="parts" rows="4" class="mono">${esc((b.parts ?? []).map(p => `${p.label} = ${p.formula}`).join('\n'))}</textarea>`);
        body += field(t('Shown as'), fmtSel(b.fmt));
      }
      if (b.kind === 'buttons') body += (['copy', 'print', 'reset'] as const).map(x => `<label class="vizchk"><input type="checkbox" data-btn="${x}"${(b.actions ?? []).includes(x) ? ' checked' : ''}>${esc(words()[x])}</label>`).join('');
      side.innerHTML = top + body;
    };
    const uniqueName = (base: string, except?: Block) => { let n = base.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z_]+/, '') || 'x', k = 2; const root = n; while ((a?.blocks ?? []).some(b => b !== except && b.name === n) || FUNCTIONS.includes(n.toUpperCase())) n = `${root}${k++}`; return n; };
    const add = (k: Kind) => {
      if (!a) return;
      const label = kindName(k), b: Block = { id: newBlockId(), kind: k };
      if (['number', 'slider', 'choice', 'textin', 'date', 'tick', 'formula', 'result', 'items'].includes(k)) { b.label = label; b.name = uniqueName(k === 'items' ? 'items' : k === 'result' ? 'total' : k); }
      if (k === 'heading' || k === 'text') b.text = label;
      if (k === 'slider') Object.assign(b, { min: 0, max: 100, step: 1, value: 50 });
      if (k === 'number') b.value = 0;
      if (k === 'choice') b.options = [{ label: t('First'), value: '1' }, { label: t('Second'), value: '2' }];
      if (k === 'formula' || k === 'result') b.formula = `=${names().find(n => !n.includes('.')) ?? '0'}`;
      if (k === 'result') b.big = true;
      if (k === 'items') { b.cols = [{ name: 'item', label: t('Item'), kind: 'text' }, { name: 'qty', label: t('Qty'), kind: 'number' }, { name: 'price', label: t('Price'), kind: 'number' }, { name: 'total', label: t('Total'), kind: 'formula', formula: '=qty*price' }]; b.rows = [{ item: '', qty: '1', price: '' }]; }
      if (k === 'chart') { const it = a.blocks.find(x => x.kind === 'items'); Object.assign(b, it ? { type: 'bar', items: it.name, labelCol: it.cols?.[0]?.name, valueCol: it.cols?.find(c => c.kind !== 'text')?.name } : { type: 'bar', parts: names().filter(n => !n.includes('.')).slice(0, 3).map(n => ({ label: n, formula: `=${n}` })) }); }
      if (k === 'buttons') b.actions = ['copy', 'print', 'reset'];
      const at = picked ? a.blocks.findIndex(x => x.id === picked) + 1 : a.blocks.length;
      a.blocks.splice(at, 0, b); picked = b.id; keep(a); drawApp();
      box.querySelector<HTMLElement>(`.appstage [data-blk="${b.id}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    let saveT = 0;
    const changed = (redrawSide = false) => { if (!a) return; api?.redraw(picked); if (redrawSide) drawSide(); clearTimeout(saveT); saveT = window.setTimeout(() => a && keep(a), 500); };

    wrap.addEventListener('click', async e => {
      const el = e.target as HTMLElement;
      if (el === wrap || el.closest('[data-x]')) { close(); return; }
      const nw = el.closest<HTMLElement>('[data-new]')?.dataset.new;
      if (nw) { a = nw === 'blank' ? blank() : TEMPLATES.find(x => x.id === nw)!.make(); picked = ''; keep(a); drawApp(); return; }
      const mine = el.closest<HTMLElement>('[data-mine]')?.dataset.mine;
      if (mine) { a = savedApps().find(x => x.id === mine) ?? null; picked = ''; drawApp(); return; }
      const fg = el.closest<HTMLElement>('[data-forget]')?.dataset.forget;
      if (fg) { const { ask } = await import('../app/form'); const x = savedApps().find(q => q.id === fg); if (x && await ask(t('Delete {name}? Files you exported are not touched.', { name: x.name }), t('Delete'), { cancelFirst: true })) { forget(fg); drawStart(); } return; }
      if (el.closest('[data-open="file"]')) {
        const { pickFiles } = await import('../app/actions'); const [f] = await pickFiles('.html,.htm', false); if (!f) return;
        const got = appFromHtml(new TextDecoder().decode(f.bytes));
        if (!got) { toast(t('{name} is not an app made here.', { name: f.name }), 'bad'); return; }
        a = got; picked = ''; keep(a); drawApp(); return;
      }
      const addK = el.closest<HTMLElement>('[data-addblk]')?.dataset.addblk as Kind | undefined; if (addK) { add(addK); return; }
      const ins = el.closest<HTMLElement>('[data-ins]')?.dataset.ins;
      if (ins) { const ta = box.querySelector<HTMLTextAreaElement>('[data-b="formula"]'); if (ta) { const s = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, s) + ins + ta.value.slice(ta.selectionEnd ?? s); ta.focus(); ta.setSelectionRange(s + ins.length, s + ins.length); ta.dispatchEvent(new Event('input', { bubbles: true })); } return; }
      const mv = el.closest<HTMLElement>('[data-move]')?.dataset.move;
      if (mv && a) { const i = a.blocks.findIndex(x => x.id === picked), j = i + Number(mv); if (j >= 0 && j < a.blocks.length) { [a.blocks[i], a.blocks[j]] = [a.blocks[j], a.blocks[i]]; changed(true); } return; }
      const dc = el.closest<HTMLElement>('[data-delcol]')?.dataset.delcol; const b = blockOf();
      if (dc !== undefined && b?.cols) { b.cols.splice(Number(dc), 1); changed(true); return; }
      const act = el.closest<HTMLElement>('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'home') { if (a) keep(a); a = null; picked = ''; drawStart(); return; }
      if (!a) return;
      if (act === 'del' && b) { a.blocks = a.blocks.filter(x => x !== b); picked = ''; changed(); drawSide(); toast(t('Block deleted.')); return; }
      if (act === 'dup' && b) { const c: Block = { ...structuredClone(b), id: newBlockId(), ...(b.name ? { name: uniqueName(b.name) } : {}) }; a.blocks.splice(a.blocks.indexOf(b) + 1, 0, c); picked = c.id; changed(true); return; }
      if (act === 'addcol' && b?.cols) { b.cols.push({ name: uniqueName(`col${b.cols.length + 1}`), label: t('Column'), kind: 'number' }); changed(true); return; }
      if (act === 'logo') {
        const { pickFiles } = await import('../app/actions'); const [f] = await pickFiles('.png,.jpg,.jpeg,.webp,.svg', false); if (!f) return;
        if (f.bytes.length > 300_000) { toast(t('Pick a logo under 300 KB.'), 'bad'); return; }
        const mime = /\.svg$/i.test(f.name) ? 'image/svg+xml' : /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg';
        let bin = ''; f.bytes.forEach(x => { bin += String.fromCharCode(x); }); a.logo = `data:${mime};base64,${btoa(bin)}`; changed(true); return;
      }
      if (act === 'nologo') { delete a.logo; changed(true); return; }
      if (act === 'export') { keep(a); const { keepFile } = await import('../app/native'); await keepFile(`${(a.name || 'App').replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'App'}.html`, new TextEncoder().encode(await appHtml(a)), 'text/html'); return; }
      if (act === 'use' && o.use) { keep(a); const x = a; close(); await o.use.run(x); }
    });
    wrap.addEventListener('input', e => {
      const el = e.target as HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement; if (!a) return;
      if (el.dataset.app) {
        const k = el.dataset.app as 'name' | 'title' | 'accent' | 'currency';
        a[k] = el.value.slice(0, 120); if (k !== 'name') changed(); else { clearTimeout(saveT); saveT = window.setTimeout(() => a && keep(a), 500); }
        return;
      }
      const b = blockOf(); if (!b) return;
      const k = el.dataset.b;
      if (k) {
        if (k === 'name') { small(el); const n = el.value.trim(); if (/^[a-z_][a-z0-9_]*$/.test(n) && !a.blocks.some(x => x !== b && x.name === n) && !FUNCTIONS.includes(n.toUpperCase())) { b.name = n; el.removeAttribute('aria-invalid'); } else el.setAttribute('aria-invalid', 'true'); }
        else if (k === 'show' || k === 'big') (b as unknown as Record<string, boolean>)[k] = el.checked;
        else if (k === 'value' && b.kind === 'tick') b.value = el.checked ? 1 : 0;
        else if (k === 'options') b.options = el.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 60).map(l => { const at = l.indexOf('='); return at < 0 ? { label: l, value: l } : { label: l.slice(0, at).trim(), value: l.slice(at + 1).trim() }; });
        else if (k === 'parts') b.parts = el.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 20).map(l => { const at = l.indexOf('='); return at < 0 ? { label: l, formula: `=${l}` } : { label: l.slice(0, at).trim(), formula: l.slice(at).trim() }; });
        else if (k === 'min' || k === 'max' || k === 'step') { const n = Number(el.value); if (Number.isFinite(n)) b[k] = n; }
        else (b as unknown as Record<string, string>)[k] = el.value;
        if (k === 'formula') { const note = box.querySelector('.appferr'); if (note) note.textContent = formulaNote(el.value, b); }
        changed(k === 'items' || k === 'type'); return;
      }
      if (el.dataset.col !== undefined && b.cols) {
        const c = b.cols[Number(el.dataset.col)], kk = el.dataset.k as 'label' | 'name' | 'kind' | 'formula' | 'fmt';
        if (kk === 'name') { small(el); const n = el.value.trim(); if (/^[a-z_][a-z0-9_]*$/.test(n)) c.name = n; }
        else if (kk === 'kind') { c.kind = el.value as 'text' | 'number' | 'formula'; if (c.kind === 'formula' && !c.formula) c.formula = '=0'; }
        else (c as unknown as Record<string, string>)[kk] = el.value;
        changed(kk === 'kind'); return;
      }
      if (el.dataset.btn) { b.actions = (['copy', 'print', 'reset'] as const).filter(x => box.querySelector<HTMLInputElement>(`[data-btn="${x}"]`)?.checked); changed(); }
    });
    if (a) drawApp(); else drawStart();
  });
}
