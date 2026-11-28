import { state, refresh } from '../app/state';
import { applyPrefs, savePrefs, OPTIONS, ACCENTS, type Prefs } from '../ui/settings';
import { icons } from '../ui/icons';

let root: HTMLElement;
const SECTIONS = ['Appearance', 'Opening and saving', 'Search', 'Drawing', 'Phone sharing', 'Privacy and security', 'Performance', 'OCR languages', 'Keyboard shortcuts', 'About and licences'];

export function mountSettings(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-back]')) { state.workspace = 'home'; refresh('chrome', 'workspace', 'doc'); return; }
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
      <div class="grid2">${OPTIONS.slice(1).map(seg).join('')}</div>
    </div></main></div>`;
}
