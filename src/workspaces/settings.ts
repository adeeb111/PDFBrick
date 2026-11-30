import { state, refresh } from '../app/state';
import { applyPrefs, savePrefs, OPTIONS, ACCENTS, PACKS, type Prefs } from '../ui/settings';
import { icons } from '../ui/icons';
import { VIEWS, viewOf, switchView, resetView, changed } from '../ui/views';

let root: HTMLElement;
const SECTIONS = ['Appearance', 'Opening and saving', 'Search', 'Drawing', 'Privacy and security', 'Performance', 'OCR languages', 'Keyboard shortcuts', 'About and licences'];

export function mountSettings(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-back]')) { state.workspace = 'home'; refresh('chrome', 'workspace', 'doc'); return; }
    if (el.closest('[data-report]')) { void import('../onboard/report').then(m => m.reportProblem()); return; }
    if (el.closest('[data-limits]')) { void import('../onboard/limits').then(m => m.openLimits()); return; }
    if (el.closest('[data-news]')) { void import('../onboard/whatsnew').then(m => m.openNews()); return; }
    if (el.closest('[data-reader]')) { void import('../app/native').then(m => m.pdfReader(true)); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/lessons').then(m => m.openLessons()); return; }
    const vw = el.closest<HTMLElement>('[data-setview]')?.dataset.setview;
    if (vw) { state.prefs = switchView(state.prefs, vw); applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings(); refresh('chrome'); return; }
    if (el.closest('[data-viewreset]')) { state.prefs = resetView(state.prefs); applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings(); refresh('chrome'); return; }
    const opt = el.closest<HTMLElement>('[data-key]');
    if (!opt) return;
    const key = opt.dataset.key as keyof Prefs;
    const raw = opt.dataset.v!;
    (state.prefs as unknown as Record<string, unknown>)[key] = key === 'textSize' ? Number(raw) : raw;
    applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings();
    if (key === 'explorerMenu') void import('../app/native').then(n => n.setContextMenu(raw === 'on'));
  });
  renderSettings();
}

export function renderSettings() {
  // a change redraws the page: keyboard focus and scroll stay where they were
  const was = document.activeElement as HTMLElement | null, scroller = root.querySelector<HTMLElement>('.settings main, .settings');
  const top = scroller?.scrollTop ?? 0;
  const keyOf = (e: HTMLElement | null) => e && root.contains(e) ? (e.dataset.key ? `[data-key="${e.dataset.key}"][data-v="${CSS.escape(e.dataset.v ?? '')}"]` : e.dataset.setview ? `[data-setview="${CSS.escape(e.dataset.setview)}"]` : e.hasAttribute('data-viewreset') ? '[data-viewreset]' : '') : '';
  const again = keyOf(was);
  draw();
  if (again) root.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
  const sc = root.querySelector<HTMLElement>('.settings main, .settings'); if (sc) sc.scrollTop = top;
}

function draw() {
  const p = state.prefs as unknown as Record<string, unknown>;
  const seg = (o: (typeof OPTIONS)[number]) => `<div><p class="lbl">${o.label}</p><p class="hint">${o.hint}</p>
    <div class="seg" role="radiogroup" aria-label="${o.label}">${o.opts.map(x =>
      `<button role="radio" data-key="${o.key}" data-v="${x.v}" aria-checked="${p[o.key] === x.v}">${x.label}</button>`).join('')}</div></div>`;
  root.innerHTML = `<div class="settings">
    <nav aria-label="Settings sections">
      <button class="lnk" data-back style="display:flex;align-items:center;gap:6px;color:var(--muted);margin-bottom:10px">${icons.back}Back to documents</button>
      ${SECTIONS.map((s, i) => `<button class="lnk" ${i === 0 ? 'aria-current="true"' : `disabled title="Coming in a later milestone"`}>${s}</button>`).join('')}
    </nav>
    <main><div class="wrap">
      <h1>Appearance</h1>
      ${seg(OPTIONS[0])}
      <div><p class="lbl">Accent colour</p><p class="hint">Used for the active tab, selection and the main button.</p>
        <div role="radiogroup" aria-label="Accent colour" style="display:flex;gap:12px">${ACCENTS.map(a =>
          `<button class="swatch press" role="radio" data-key="accent" data-v="${a.v}" aria-checked="${state.prefs.accent === a.v}" aria-label="${a.label}" style="background:${a.hex};color:${a.hex}"></button>`).join('')}</div></div>
      <h1 class="packs-h">View</h1>
      <p class="hint packs-hint">What PDFBrick puts first for the work you do: its packs, and the order of the start tiles and tabs. Nothing in the core is hidden. Also at the top of the window.</p>
      <div class="viewcards" role="radiogroup" aria-label="View">${VIEWS.map(v => `<button role="radio" class="viewcard" data-setview="${v.id}" aria-checked="${v.id === state.prefs.view}"><b>${v.name}</b><span>${v.hint}</span></button>`).join('')}</div>
      <h1 class="packs-h">Packs for your work</h1>
      <p class="hint packs-hint">Everything else in PDFBrick is the same for everyone. Packs add tools for one kind of work; turn on the ones you use. Changes here are kept with the ${viewOf(state.prefs.view).name} view.${changed(state.prefs) ? ' <button class="lnk" data-viewreset>Put them back as this view starts</button>' : ''}</p>
      <div class="packs">${PACKS.map(k => `<div class="pack"><div><p class="lbl">${k.label}</p><p class="hint">${k.hint}</p></div>
        <div class="seg" role="radiogroup" aria-label="${k.label} pack"><button role="radio" data-key="${k.key}" data-v="on" aria-checked="${p[k.key] === 'on'}">On</button><button role="radio" data-key="${k.key}" data-v="off" aria-checked="${p[k.key] !== 'on'}">Off</button></div></div>`).join('')}</div>
      <h1 class="packs-h">More</h1>
      <div class="grid2">${OPTIONS.slice(1).filter(o => o.key !== 'explorerMenu' || '__TAURI_INTERNALS__' in window).map(seg).join('')}
        ${'__TAURI_INTERNALS__' in window ? `<div><p class="lbl">PDF reader</p><p class="hint">Open PDFs in PDFBrick when you double-click them. Windows asks you to choose it in Default apps.</p><button class="secondary press" data-reader>Make PDFBrick my PDF reader</button></div>` : ''}</div>
      <div class="about-line"><span class="hint" title="The build this is: say it when reporting a problem">PDFBrick ${__APP_VERSION__} (${__APP_BUILD__})</span><button class="lnk" data-news>What's new</button><button class="lnk" data-limits>Known limits</button><button class="lnk" data-report>Report a problem</button><button class="lnk" data-learn>Learn PDFBrick</button></div>
    </div></main></div>`;
}
