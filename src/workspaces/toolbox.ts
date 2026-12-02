// Tools workspace: PDF24-style grouped toolbox built from the tool registry.
import { state, refresh, saveUi } from '../app/state';
import { esc, $ } from '../app/dom';
import { TOOLS, findTools, toolById, visible } from '../tools/registry';
import { GROUPS, type ToolDef } from '../tools/types';
import { toolIcon } from '../ui/tool-icons';
import { runTool } from '../app/actions';
import { ABOUT } from '../tools/about';
import { QUESTIONS } from '../tools/questions';
import { hintBtn } from '../ui/hint';
import { t, tn } from '../i18n/i18n';

let root: HTMLElement;

export function mountToolbox(el: HTMLElement) {
  root = el;
  root.innerHTML = `<main class="toolbox">
    <div class="tb-head">
      <h1>${t('What do you want to do?')}</h1>
      <label class="search tb-find"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input placeholder="${t('Find a tool, e.g. compress')}" aria-label="${t('Find a tool')}" value="${esc(state.toolQuery)}"></label>
      <div class="spacer"></div>
      <button class="primary press tb-flow" title="${t('Chain tools and run them on many files')}" data-studio>${toolIcon('workflow', 'ico sm')}${t('Workflow Studio')}</button>
      <div class="seg" role="radiogroup" aria-label="${t('View')}" style="width:120px">
        <button role="radio" data-view="tiles" aria-label="${t('Large tiles')}" title="${t('Large tiles')}">${toolIcon('grid', 'ico sm')}</button>
        <button role="radio" data-view="list" aria-label="${t('Compact list')}" title="${t('Compact list')}">${toolIcon('list', 'ico sm')}</button>
        <button role="radio" data-view="questions" aria-label="${t('By question')}" title="${t('By question: what are you trying to do?')}">${toolIcon('help', 'ico sm')}</button>
      </div>
    </div>
    <div class="tb-sections"></div>
  </main>`;
  const input = $<HTMLInputElement>('.tb-find input', root)!;
  input.addEventListener('input', () => { state.toolQuery = input.value; renderSections(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const first = findTools(state.toolQuery).find(t => t.load); if (first) void runTool(first.id); }
  });
  root.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-studio]')) { void import('../workflow/studio').then(m => m.openStudio()); return; }
    const v = el.closest<HTMLElement>('[data-view]');
    if (v) { state.toolView = v.dataset.view as 'tiles' | 'list' | 'questions'; saveUi(); renderSections(); return; }
    const fav = el.closest<HTMLElement>('[data-fav]');
    if (fav) {
      const id = fav.dataset.fav!;
      state.favourites = state.favourites.includes(id) ? state.favourites.filter(x => x !== id) : [...state.favourites, id];
      // the list is drawn again; the star that was pressed keeps the focus, and the page keeps its place
      const sc = root.scrollTop, which = fav.closest<HTMLElement>('[data-tool]')?.dataset.tool;
      saveUi(); renderSections();
      root.scrollTop = sc;
      root.querySelector<HTMLElement>(`[data-tool="${CSS.escape(which ?? '')}"] [data-fav], [data-fav="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    const tile = el.closest<HTMLElement>('[data-tool]');
    // the toolbox is drawn again only when the tool took you elsewhere; staying in Tools keeps the scroll and focus
    if (tile) { const was = state.workspace; void runTool(tile.dataset.tool!).then(() => { if (state.workspace !== was) refresh('workspace'); }); }
  });
}

function tile(tool: ToolDef, prefix: string) {
  const fav = state.favourites.includes(tool.id);
  const soon = !tool.load;
  return `<div class="tile-wrap">
    <button class="tile press${soon ? ' soon' : ''}" data-tool="${tool.id}" id="${prefix}-${tool.id}" ${soon ? `aria-describedby="${prefix}-${tool.id}-m"` : ''}>
      <span class="tic">${toolIcon(tool.icon)}</span><span>${esc(tool.label)}${soon ? `<small id="${prefix}-${tool.id}-m">${t('Milestone {n}', { n: String(tool.milestone) })}</small>` : ''}</span></button>
    ${ABOUT[tool.id] ? hintBtn(ABOUT[tool.id], tool.label) : ''}
    <button class="fav" data-fav="${tool.id}" aria-pressed="${fav}" aria-label="${esc(fav ? t('Remove from favourites: {tool}', { tool: tool.label }) : t('Add to favourites: {tool}', { tool: tool.label }))}">${toolIcon('star', 'ico star')}</button>
  </div>`;
}

function section(id: string, label: string, tools: ToolDef[]) {
  if (!tools.length) return '';
  // questions show their answers as tiles
  const look = state.toolView === 'list' ? 'list' : 'tiles';
  return `<section><h2 class="sec">${label}</h2><div class="grid ${look}">${tools.map(t => tile(t, id)).join('')}</div></section>`;
}

export function renderSections() {
  const box = $('.tb-sections', root);
  if (!box) return;
  root.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.view === state.toolView)));
  const q = state.toolQuery.trim();
  if (q) {
    const found = findTools(q);
    // a tool of a pack that is off is not listed, but the search says where it is
    const hidden = found.length ? [] : TOOLS.filter(x => x.pack && !visible(x) && [x.label, ...x.keywords].some(s => s.toLowerCase().includes(q.toLowerCase())));
    box.innerHTML = found.length ? section('found', esc(t('Matching “{words}”', { words: q })), found)
      : hidden.length ? `<p class="hint">${esc(tn(hidden.length, '{tools} is in a pack that is off. Turn it on in Settings ▸ Packs for your work.', '{tools} are in a pack that is off. Turn it on in Settings ▸ Packs for your work.', { tools: hidden.map(x => x.label).join(', ') }))}</p>`
      : `<p class="hint">${esc(t('No tool matches “{words}”. Try another word, like merge or password.', { words: q }))}</p>`;
    return;
  }
  const pick = (ids: string[]) => ids.map(toolById).filter((t): t is ToolDef => !!t && visible(t));
  if (state.toolView === 'questions') {
    box.innerHTML = `<p class="hint tb-qhint">${t('Pick the question that sounds like yours.')}</p>` + QUESTIONS.map((x, i) => section(`q${i}`, esc(x.q), pick(x.tools))).join('');
    return;
  }
  box.innerHTML =
    section('fav', t('Favourites'), pick(state.favourites)) +
    section('recent', t('Last used'), pick(state.recentTools)) +
    GROUPS.map(g => section(g.id, g.label, TOOLS.filter(t => t.group === g.id && visible(t)))).join('');
}

export const updateToolbox = () => renderSections();
