// Form Studio: make and change a PDF's form on its own pages. Drag to place a field (text, several lines, number,
// date, tick box, dropdown), drag to move or resize, and set what each accepts, whether it is needed, how it is
// worked out from other fields (Qty * Price) and when it shows. Suggest fields finds the blank lines and boxes a
// printed form already has. Answers can be brought in from, or saved to, JSON, CSV or XFDF. Saving is one change,
// so Undo takes it all back.
import { visibleBox } from '../core/page-size';
import { may, refused, rightsOf } from '../core/rights';
import { controller, renderer, state } from '../app/state';
import { toast, esc, download } from '../app/dom';
import { askUnsaved } from '../app/form';
import { renameRef } from './expr';
import { fieldsOf, readRules, load, applyEdits, formulaProblem, simpleTotal, type FieldGeo, type WidgetBox, type Kind, type Rules, type Rule } from './model';
import type { Answers } from './data';
import { row } from '../ui/rows';
import { toggleMenu, menuOpen } from '../app/menu';
import { t, tn } from '../i18n/i18n';

interface Working extends FieldGeo { orig?: string; isNew?: boolean; dirty?: boolean }
/** A field's boxes, its first one first (a field can be shown on several pages, or several times on one). */
const boxesOf = (f: Working): WidgetBox[] => [f, ...(f.more ?? [])];
const onPage = (f: Working, page: number) => boxesOf(f).some(b => b.page === page);
type Tool = 'select' | Exclude<Kind, 'radio' | 'sign'>;
const TOOLS: [Tool, string][] = [['select', 'Select'], ['text', 'Text'], ['multiline', 'Several lines'], ['number', 'Number'], ['date', 'Date'], ['check', 'Tick box'], ['choice', 'Dropdown']];
const KIND_WORD: Record<Kind, string> = { text: 'Text', multiline: 'Several lines', number: 'Number', date: 'Date', check: 'Tick box', choice: 'Dropdown', radio: 'Choice buttons', sign: 'Signature' };
// KIND_WORD stays English where new fields are named from it (the name is stored in the PDF); kindWord is what is shown
const kindWord = (k: Kind) => t(KIND_WORD[k]);
/** The heading over a field's properties, one whole phrase per kind so each language can word it its own way. */
const kindField = (k: Kind) => ({ text: t('Text field'), multiline: t('Several lines field'), number: t('Number field'), date: t('Date field'), check: t('Tick box field'), choice: t('Dropdown field'), radio: t('Choice buttons field'), sign: t('Signature field') })[k];
const placeHint = (k: Kind) => ({ text: t('Drag on the page to place a text field.'), multiline: t('Drag on the page to place a several lines field.'), number: t('Drag on the page to place a number field.'), date: t('Drag on the page to place a date field.'), check: t('Drag on the page to place a tick box field.'), choice: t('Drag on the page to place a dropdown field.'), radio: t('Drag on the page to place a choice buttons field.'), sign: t('Drag on the page to place a signature field.') })[k];

export async function openFormStudio() {
  const id = state.activeDoc;
  if (!id) { toast(t('Open a PDF to make or change its form.')); return; }
  if (document.querySelector('.formdlg')) return;
  const bytes = controller.current(id).bytes, doc = await load(bytes);
  let rules: Rules = readRules(doc);
  let fields: Working[] = fieldsOf(doc, rules).map(f => ({ ...f, orig: f.name }));
  const removed = new Set<string>();
  /* (the page as it shows, its crop box: the picture of it below is that, and fields are placed on it) */
  const sizes = doc.getPages().map(p => { const c = visibleBox(p); return { w: c.width, h: c.height }; });
  const turned = doc.getPages().some(p => p.getRotation().angle % 360 !== 0);
  let page = Math.min(state.currentPage, sizes.length - 1), tool: Tool = 'select', sel: Working | null = null, imported: Answers | null = null;
  const readerTotalsWas = Object.values(rules).some(r => r.calc && simpleTotal(r.calc));

  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog formdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Form Studio'))}">
    <div class="fhead"><h2>${esc(t('Form Studio'))} <span class="pname">${esc(controller.get(id).name)}</span></h2><span class="grow"></span>
      <button class="secondary press" data-suggest title="${esc(t('Turn blank lines (____) and boxes (☐) into fields'))}">${esc(t('Suggest fields'))}</button>
      <div class="menuwrap"><button class="secondary press" data-data aria-haspopup="menu" aria-expanded="false">${esc(t('Answers'))}</button><div class="menu fdmenu" role="menu" hidden>
        <button role="menuitem" data-imp>${row('import', t('Bring in answers'), t('From JSON, CSV, XFDF or FDF'))}</button>
        <button role="menuitem" data-exp="json">${row('code', t('Save answers as JSON'), t('Field names and answers'))}</button>
        <button role="menuitem" data-exp="csv">${row('sheet', t('Save answers as CSV'), t('Opens in Excel'))}</button>
        <button role="menuitem" data-exp="xfdf">${row('export', t('Save answers as XFDF'), t('For other PDF programs'))}</button>
        <button role="menuitem" data-exp="fdf">${row('export', t('Save answers as FDF'), t('For older PDF programs'))}</button></div></div>
    </div>
    <div class="ftools" role="radiogroup" aria-label="${esc(t('Place a field'))}">${TOOLS.map(([v, l]) => `<label><input type="radio" name="ftool" value="${v}"${v === tool ? ' checked' : ''}><span>${esc(t(l))}</span></label>`).join('')}</div>
    <div class="fbody">
      <div class="fleft"><div class="fstage"><div class="fpage"><img alt=""><div class="fover"></div></div></div>
        <div class="pnav"><button type="button" class="iconbtn press" data-p="prev" aria-label="${esc(t('Previous page'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><span class="pcount"></span><button type="button" class="iconbtn press" data-p="next" aria-label="${esc(t('Next page'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div></div>
      <div class="fside"><section class="fprops"></section><section class="flist"></section></div>
    </div>
    <div class="row ffoot"><label class="chk" title="${esc(t('Adds the standard calculation other readers (like Acrobat) understand, for totals made with SUM, AVG, MIN, MAX or PRODUCT. Other formulas are worked out when the form is filled in PDFBrick.'))}"><input type="checkbox" data-totals${readerTotalsWas ? ' checked' : ''}> ${esc(t('Totals also work in other PDF readers'))}</label><span class="grow"></span><span class="fcount hint"></span><button class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press" data-save>${esc(t('Save form'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const $ = <T extends Element = HTMLElement>(s: string) => wrap.querySelector<T>(s)!;
  const stage = $('.fstage'), pageEl = $('.fpage'), img = $<HTMLImageElement>('.fpage img'), over = $('.fover');
  let k = 1;
  if (turned) toast(t('Some pages are turned: fields on them are placed as the page is stored, which may look turned here.'), 'bad');

  const names = () => fields.map(f => f.name);
  const ruleOf = (n: string): Rule => (rules[n] ??= {});
  const unique = (base: string) => { let i = 1, n = base; while (names().includes(n)) n = `${base} ${++i}`; return n; };

  // ---------------------------------------------------------------- page and fields
  const drawPage = async () => {
    const s = sizes[page];
    k = Math.min((stage.clientWidth - 24) / s.w, (stage.clientHeight - 24) / s.h);
    pageEl.style.width = `${s.w * k}px`; pageEl.style.height = `${s.h * k}px`;
    $('.pcount').textContent = t('Page {n} of {total}', { n: page + 1, total: sizes.length });
    ($('[data-p="prev"]') as HTMLButtonElement).disabled = page <= 0;
    ($('[data-p="next"]') as HTMLButtonElement).disabled = page >= sizes.length - 1;
    drawFields();
    const want = page;
    const l = await renderer.sync(id, controller.current(id).id, controller.current(id).bytes);
    const url = await renderer.page(id, want, Math.min(2.5, (k * devicePixelRatio) / ((l.doc.pages[want].size.width / s.w) || 1)));
    if (page === want) img.src = url;
  };
  const drawFields = () => {
    over.innerHTML = fields.filter(f => onPage(f, page)).map(f => {
      const r = rules[f.name];
      const tag = r?.calc ? '=' : r?.showIf ? '?' : r?.required ? '*' : '';
      /* every box of the field on this page, each moved and sized on its own */
      return boxesOf(f).map((b, i) => b.page !== page ? '' : `<div class="ffield${f === sel ? ' on' : ''}${f.isNew ? ' new' : ''}" data-n="${esc(f.name)}" data-w="${i}" style="left:${b.x * k}px;top:${b.y * k}px;width:${b.w * k}px;height:${b.h * k}px" title="${esc(f.name)} · ${esc(kindWord(f.kind))}"><span>${esc(f.name)}${tag ? ` <b>${tag}</b>` : ''}</span>${f === sel ? '<i class="fgrip" data-grip></i>' : ''}</div>`).join('');
    }).join('');
    over.classList.toggle('placing', tool !== 'select');
    drawList(); drawProps();
    const n = fields.length, made = fields.filter(f => f.isNew).length;
    $('.fcount').textContent = [tn(n, '{n} field', '{n} fields'), made ? t('{n} new', { n: made }) : '', removed.size ? t('{n} removed', { n: removed.size }) : ''].filter(Boolean).join(', ');
  };
  const drawList = () => {
    // fields by page, with a small bar of how many each page holds (the busiest page sets the scale)
    const per = sizes.map((_, i) => fields.filter(f => onPage(f, i)).length), most = Math.max(1, ...per);
    $('.flist').innerHTML = `<h3>${esc(t('Fields on this page'))}</h3>${fields.length ? `<div class="fpages">${per.map((c, i) => c ? `<button class="fpg${i === page ? ' on' : ''}" data-pg="${i}" title="${esc(tn(c, 'Page {page}: {n} field', 'Page {page}: {n} fields', { page: i + 1 }))}"><span>p${i + 1}</span><i style="width:${(c / most) * 100}%"></i><em>${c}</em></button>` : '').join('')}</div>
      <ul>${fields.filter(f => onPage(f, page)).map(f => `<li><button class="${f === sel ? 'on' : ''}" data-pick="${esc(f.name)}"><span>${esc(f.name)}</span><small>${esc([kindWord(f.kind), rules[f.name]?.calc ? t('worked out') : '', rules[f.name]?.required ? t('needed') : ''].filter(Boolean).join(' · '))}</small></button></li>`).join('')}</ul>` : `<p class="hint">${esc(t('No fields yet. Choose a kind above and drag on the page, or press Suggest fields.'))}</p>`}`;
  };
  const drawProps = () => {
    const box = $('.fprops');
    if (!sel) { box.innerHTML = `<h3>${esc(t('Field'))}</h3><p class="hint">${esc(tool === 'select' ? t('Click a field to change it. Drag it to move; drag its corner to resize; Delete removes it.') : placeHint(tool as Kind))}</p>`; return; }
    const f = sel, r = ruleOf(f.name), textish = ['text', 'multiline', 'number', 'date'].includes(f.kind);
    const problem = formulaProblem(r, names());
    box.innerHTML = `<h3>${esc(kindField(f.kind))}</h3>
      <label class="fl">${esc(t('Name'))}<input data-k="name" value="${esc(f.name)}" spellcheck="false"></label>
      ${textish ? `<label class="fl">${esc(t('Kind'))}<select data-k="kind">${(['text', 'multiline', 'number', 'date'] as Kind[]).map(x => `<option value="${x}"${x === f.kind ? ' selected' : ''}>${esc(kindWord(x))}</option>`).join('')}</select></label>` : ''}
      ${f.kind === 'choice' ? `<label class="fl">${esc(t('Choices, one a line'))}<textarea data-k="options" rows="4">${esc(f.options.join('\n'))}</textarea></label>` : ''}
      <div class="fflags"><label class="chk"><input type="checkbox" data-k="required"${r.required ? ' checked' : ''}> ${esc(t('Needs an answer'))}</label>${!r.calc ? `<label class="chk"><input type="checkbox" data-k="readOnly"${f.readOnly ? ' checked' : ''}> ${esc(t('Locked'))}</label>` : ''}</div>
      ${f.kind === 'text' ? `<label class="fl">${esc(t('Accepts'))}<select data-k="accept">${[['any', t('Anything')], ['email', t('Email address')], ['phone', t('Phone number')], ['pattern', t('A pattern (advanced)')]].map(([v, l]) => `<option value="${v}"${(r.accept ?? 'any') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${r.accept === 'pattern' ? `<label class="fl">${esc(t('Pattern'))}<input data-k="pattern" value="${esc(r.pattern ?? '')}" placeholder="${esc(t('Example: {pattern}', { pattern: '[A-Z]\\d[A-Z] \\d[A-Z]\\d' }))}" spellcheck="false"></label>` : ''}` : ''}
      ${f.kind === 'number' ? `<div class="ftwo"><label class="fl">${esc(t('Lowest'))}<input type="number" data-k="min" value="${r.min ?? ''}"></label><label class="fl">${esc(t('Highest'))}<input type="number" data-k="max" value="${r.max ?? ''}"></label></div><label class="fl">${esc(t('Decimal places'))}<input type="number" min="0" max="6" data-k="decimals" value="${r.decimals ?? ''}" placeholder="${esc(t('As typed'))}"></label>` : ''}
      ${textish ? `<label class="fl">${esc(t('Worked out as'))}<input data-k="calc" value="${esc(r.calc ?? '')}" placeholder="${esc(t('Example: Qty * Price, or SUM(Line1, Line2)'))}" spellcheck="false"></label>` : ''}
      <label class="fl">${esc(t('Shows only when'))}<input data-k="showIf" value="${esc(r.showIf ?? '')}" placeholder="${esc(t('Example: Country = "Canada"'))}" spellcheck="false"></label>
      <p class="fproblem" ${problem ? '' : 'hidden'}>${esc(problem ?? '')}</p>
      ${r.calc && !simpleTotal(r.calc) ? `<p class="hint">${esc(t('Other readers show this field empty; PDFBrick works it out when the form is filled in.'))}</p>` : ''}
      <div class="row"><button class="secondary press" data-del>${esc(t('Remove field'))}</button></div>`;
  };

  // ---------------------------------------------------------------- editing a field's properties
  $('.fprops').addEventListener('change', e => {
    if (!sel) return;
    const el = e.target as HTMLInputElement, key = el.dataset.k, f = sel, r = ruleOf(f.name);
    if (!key) return;
    if (key === 'name') {
      const v = el.value.trim();
      if (!v || (v !== f.name && names().includes(v))) { toast(v ? t('There is already a field called {name}.', { name: v }) : t('A field needs a name.'), 'bad'); el.value = f.name; return; }
      if (rules[f.name]) { rules[v] = rules[f.name]; delete rules[f.name]; }
      /* the formulas that read it go on reading it */
      for (const q of Object.values(rules)) { if (q.calc) q.calc = renameRef(q.calc, f.name, v); if (q.showIf) q.showIf = renameRef(q.showIf, f.name, v); }
      f.name = v; f.dirty = true;
    }
    if (key === 'kind') { f.kind = el.value as Kind; r.accept = f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : r.accept === 'number' || r.accept === 'date' ? 'any' : r.accept; f.dirty = true; }
    if (key === 'options') { f.options = el.value.split('\n').map(s => s.trim()).filter(Boolean); f.dirty = true; }
    if (key === 'required') r.required = el.checked;
    if (key === 'readOnly') { f.readOnly = el.checked; f.dirty = true; }
    if (key === 'accept') r.accept = el.value as Rule['accept'];
    if (key === 'pattern') r.pattern = el.value;
    if (key === 'min' || key === 'max' || key === 'decimals') { const v = el.value.trim(); r[key] = v === '' ? undefined : Number(v); }
    if (key === 'calc' || key === 'showIf') r[key] = el.value.trim() || undefined;
    drawFields();
    wrap.querySelector<HTMLElement>(`.fprops [data-k="${key}"]`)?.focus();
  });
  /* the last field removed, with its rule, so one Undo (or Ctrl+Z) puts it back */
  let lastRemoved: { f: Working; rule?: Rule } | null = null;
  const removeSel = () => {
    if (!sel) return;
    const f = sel;
    if (!f.isNew && f.orig) removed.add(f.orig);
    lastRemoved = { f, rule: rules[f.name] };
    delete rules[f.name];
    fields = fields.filter(x => x !== f); sel = null; drawFields();
    toast(t('{name} deleted.', { name: f.name }), 'ok', { label: t('Undo'), run: putBack });
  };
  const putBack = () => {
    const was = lastRemoved; if (!was || !wrap.isConnected) return;
    lastRemoved = null;
    const f = was.f;
    /* (a field made since with its name: the one put back takes the next free name) */
    if (names().includes(f.name)) { f.name = unique(f.name); f.dirty = true; }
    if (f.orig && !f.isNew) removed.delete(f.orig);
    if (was.rule) rules[f.name] = was.rule;
    fields.push(f); sel = f;
    if (f.page !== page) { page = f.page; void drawPage(); } else drawFields();
  };
  $('.fprops').addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-del]')) removeSel(); });
  $('.flist').addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const pg = t.closest<HTMLElement>('[data-pg]'); if (pg) { page = Number(pg.dataset.pg); sel = null; void drawPage(); return; }
    const n = t.closest<HTMLElement>('[data-pick]')?.dataset.pick; if (n) { sel = fields.find(f => f.name === n) ?? null; drawFields(); }
  });

  // ---------------------------------------------------------------- place, move, resize on the page
  let drag: { mode: 'new' | 'move' | 'size'; x: number; y: number; f?: Working; b?: WidgetBox; wi?: number; start?: { x: number; y: number; w: number; h: number } } | null = null;
  const at = (e: PointerEvent) => { const b = pageEl.getBoundingClientRect(); return { x: (e.clientX - b.left) / k, y: (e.clientY - b.top) / k }; };
  const ghost = document.createElement('div'); ghost.className = 'ffield ghost'; ghost.hidden = true;
  pageEl.append(ghost);
  pageEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const p = at(e), t = e.target as HTMLElement;
    if (tool !== 'select') { drag = { mode: 'new', ...p }; ghost.hidden = false; Object.assign(ghost.style, { left: `${p.x * k}px`, top: `${p.y * k}px`, width: '0', height: '0' }); pageEl.setPointerCapture(e.pointerId); return; }
    const el = t.closest<HTMLElement>('.ffield:not(.ghost)'), wi = Number(el?.dataset.w ?? 0);
    const f = el && fields.find(x => x.name === el.dataset.n && boxesOf(x)[wi]?.page === page), b = f && boxesOf(f)[wi];
    if (!f || !b) { sel = null; drawFields(); return; }
    sel = f;
    drag = { mode: t.closest('[data-grip]') ? 'size' : 'move', ...p, f, b, wi, start: { x: b.x, y: b.y, w: b.w, h: b.h } };
    pageEl.setPointerCapture(e.pointerId);
    drawFields();
  });
  pageEl.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = at(e), S = sizes[page];
    if (drag.mode === 'new') { Object.assign(ghost.style, { left: `${Math.min(p.x, drag.x) * k}px`, top: `${Math.min(p.y, drag.y) * k}px`, width: `${Math.abs(p.x - drag.x) * k}px`, height: `${Math.abs(p.y - drag.y) * k}px` }); return; }
    const f = drag.f!, b = drag.b!, s0 = drag.start!, dx = p.x - drag.x, dy = p.y - drag.y;
    if (drag.mode === 'move') { b.x = Math.max(0, Math.min(S.w - b.w, s0.x + dx)); b.y = Math.max(0, Math.min(S.h - b.h, s0.y + dy)); }
    else { b.w = Math.max(8, Math.min(S.w - b.x, s0.w + dx)); b.h = Math.max(8, Math.min(S.h - b.y, s0.h + dy)); }
    f.dirty = true;
    const el = over.querySelector<HTMLElement>(`.ffield[data-n="${CSS.escape(f.name)}"][data-w="${drag.wi}"]`);
    if (el) Object.assign(el.style, { left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px` });
  });
  pageEl.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode !== 'new') { drawFields(); return; }
    ghost.hidden = true;
    const p = at(e), kind = tool as Kind;
    let x = Math.min(p.x, d.x), y = Math.min(p.y, d.y), w = Math.abs(p.x - d.x), h = Math.abs(p.y - d.y);
    // a click without a drag places a field of a usual size there
    if (w < 6 || h < 6) { w = kind === 'check' ? 12 : kind === 'multiline' ? 220 : 160; h = kind === 'check' ? 12 : kind === 'multiline' ? 60 : 20; }
    if (kind === 'check') { const s = Math.min(Math.max(w, h), 20); w = h = s; }
    const S = sizes[page]; x = Math.max(0, Math.min(S.w - w, x)); y = Math.max(0, Math.min(S.h - h, y));
    const name = unique(KIND_WORD[kind]);
    const f: Working = { name, kind, page, x, y, w, h, options: kind === 'choice' ? ['Yes', 'No'] : [], value: '', readOnly: false, required: false, isNew: true };
    fields.push(f); sel = f;
    if (kind === 'number') ruleOf(name).accept = 'number';
    if (kind === 'date') ruleOf(name).accept = 'date';
    drawFields();
    wrap.querySelector<HTMLInputElement>('.fprops [data-k="name"]')?.select();
  });

  // ---------------------------------------------------------------- toolbar, suggestions, answers
  wrap.querySelector('.ftools')!.addEventListener('change', e => { tool = (e.target as HTMLInputElement).value as Tool; if (tool !== 'select') sel = null; drawFields(); });
  $('[data-p="prev"]').addEventListener('click', () => { if (page > 0) { page--; sel = null; void drawPage(); } });
  $('[data-p="next"]').addEventListener('click', () => { if (page < sizes.length - 1) { page++; sel = null; void drawPage(); } });
  $('[data-suggest]').addEventListener('click', async () => {
    const { findBlanks } = await import('../core/pages-tools');
    const found = await renderer.withDoc(bytes, async (e, d) => {
      const out: ReturnType<typeof findBlanks> = [];
      for (let i = 0; i < d.pages.length; i++) {
        const runs = (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs;
        out.push(...findBlanks(runs.map(r => ({ text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height })), i));
      }
      return out;
    });
    // a blank already covered by a field is not suggested again
    const fresh = found.filter(b => !fields.some(f => boxesOf(f).some(o => o.page === b.page && Math.abs(o.x - b.x) < 6 && Math.abs(o.y - b.y) < 6)));
    if (!fresh.length) { toast(found.length ? t('Every blank line and box already has a field.') : t('No blank lines (____) or boxes (☐) found. A scanned form needs Make searchable (OCR) first.')); return; }
    for (const b of fresh) fields.push({ name: unique(b.kind === 'check' ? 'Tick box' : 'Field'), kind: b.kind === 'check' ? 'check' : 'text', page: b.page, x: b.x, y: b.y, w: b.w, h: b.h, options: [], value: '', readOnly: false, required: false, isNew: true });
    toast(tn(fresh.length, '{n} field suggested (shown dashed). Rename them so answers are easy to find.', '{n} fields suggested (shown dashed). Rename them so answers are easy to find.'));
    drawFields();
  });
  const menu = $('.fdmenu');
  /* the arrows go through the Answers menu; Esc, Tab, a click elsewhere or a choice close it */
  $('[data-data]').addEventListener('click', e => toggleMenu(e.currentTarget as HTMLElement, menu));
  menu.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-imp]')) {
      const { pickFiles } = await import('../app/actions');
      const [file] = await pickFiles('.json,.csv,.xfdf,.xml,.fdf', false);
      if (!file) return;
      try {
        const { readAnswers } = await import('./data');
        imported = readAnswers(file.name, file.bytes);
        const known = Object.keys(imported).filter(n => names().includes(n)).length;
        toast(tn(Object.keys(imported).length, '{known} of {n} answer match fields here. They go in when you save.', '{known} of {n} answers match fields here. They go in when you save.', { known }), known ? 'ok' : 'bad');
      } catch (err) { toast((err as Error).message, 'bad'); }
      return;
    }
    const kind = t.closest<HTMLElement>('[data-exp]')?.dataset.exp; if (!kind) return;
    if (!may(id, 'copy')) { toast(refused('copy', rightsOf(id)), 'bad'); return; }
    const D = await import('./data');
    const answers = Object.fromEntries(fields.map(f => [f.name, imported?.[f.name] ?? f.value]));
    const stem = controller.get(id).name.replace(/\.pdf$/i, '');
    const text = kind === 'json' ? D.toJson(answers) : kind === 'csv' ? D.toCsv([answers]) : kind === 'fdf' ? (await import('./xfa')).toFdf(answers, controller.get(id).name, Object.fromEntries(fields.map(f => [f.name, { kind: f.kind === 'check' ? 'check' as const : f.kind === 'radio' ? 'radio' as const : f.kind === 'choice' ? 'choice' as const : 'text' as const }]))) : D.toXfdf(answers, controller.get(id).name, fields.filter(f => f.kind === 'choice' && answers[f.name].includes('\n')).map(f => f.name));
    download(`${stem} answers.${kind}`, kind === 'fdf' ? Uint8Array.from(text, c => c.charCodeAt(0) & 255) : new TextEncoder().encode(text), kind === 'json' ? 'application/json' : kind === 'csv' ? 'text/csv' : kind === 'fdf' ? 'application/vnd.fdf' : 'application/xml');
  });

  // ---------------------------------------------------------------- close and save
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); removeEventListener('resize', resize); };
  /* what would be lost on closing: fields added, removed, moved or renamed, rules changed, answers brought in */
  const ruleText = () => JSON.stringify(Object.entries(rules).map(([n, r]) => [n, Object.entries(r ?? {}).filter(([, v]) => v !== undefined && v !== '' && v !== false && v !== 'any').sort(([a], [b]) => (a < b ? -1 : 1))] as const)
    .filter(([, r]) => r.length).sort(([a], [b]) => (a < b ? -1 : 1)));
  const rulesWas = ruleText();
  const changed = () => removed.size > 0 || imported !== null || fields.some(f => f.isNew || f.dirty) || ruleText() !== rulesWas || $<HTMLInputElement>('[data-totals]').checked !== readerTotalsWas;
  /* Cancel or Escape: with changes, Save, Don't save or Cancel (which keeps the studio open) */
  let asking = false;
  const leave = async () => {
    if (!changed()) { close(); return; }
    asking = true;
    const how = await askUnsaved(t('Save the changes to this form?')).finally(() => { asking = false; });
    if (how === 'save') await save(); else if (how === 'discard') close();
  };
  const keys = (e: KeyboardEvent) => {
    /* Esc with a menu open closes the menu, not the studio */
    if (asking || menuOpen()) return;
    if ((e.target as HTMLElement).closest('input, textarea, select')) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return; }
    if (e.key === 'Escape') { e.preventDefault(); if (sel) { sel = null; drawFields(); } else void leave(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeSel(); }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && lastRemoved) { e.preventDefault(); putBack(); }
  };
  const resize = () => void drawPage();
  addEventListener('keydown', keys, true); addEventListener('resize', resize);
  $('[data-x]').addEventListener('click', () => void leave());
  const save = async () => {
    const bad = fields.map(f => [f.name, formulaProblem(rules[f.name] ?? {}, names())] as const).find(([, p]) => p);
    if (bad) { sel = fields.find(f => f.name === bad[0]) ?? null; if (sel) page = sel.page; await drawPage(); toast(`${bad[0]}: ${bad[1]}`, 'bad'); return; }
    const totals = $<HTMLInputElement>('[data-totals]').checked;
    const edits = {
      add: fields.filter(f => f.isNew).map(f => ({ name: f.name, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, options: f.options })),
      remove: [...removed],
      change: fields.filter(f => !f.isNew && f.dirty).map(f => ({ name: f.orig!, rename: f.name !== f.orig ? f.name : undefined, rect: { x: f.x, y: f.y, w: f.w, h: f.h }, more: f.more, options: f.kind === 'choice' ? f.options : undefined, readOnly: f.readOnly })),
      rules, readerTotals: totals,
    };
    try {
      const answers = imported;
      await controller.apply(id, { kind: 'form-studio', label: t('Changed the form'), run: async b => {
        let out = await applyEdits(b, edits);
        if (answers) { const { fillForm } = await import('../core/pages-tools'); out = (await fillForm(out, answers)).bytes; }
        return out;
      } });
      close();
      toast(t('Form saved into the PDF. Fill in the form uses its rules; Undo takes the changes back.'));
    } catch (e) { toast(t('The form could not be saved: {why}', { why: (e as Error).message }), 'bad'); }
  };
  $('[data-save]').addEventListener('click', () => void save());
  await drawPage();
}
