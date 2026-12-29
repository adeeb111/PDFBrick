// Tools workspace: PDF24-style grouped toolbox built from the tool registry.
import { state, refresh, saveUi } from '../app/state';
import { esc, $ } from '../app/dom';
import { TOOLS, findTools, toolById, visible } from '../tools/registry';
import { offered } from '../tools/allowed';
import { refused, rightsOf } from '../core/rights';
import { GROUPS, type ToolDef } from '../tools/types';
import { toolIcon } from '../ui/tool-icons';
import { runTool } from '../app/actions';
import { ABOUT } from '../tools/about';
import { QUESTIONS } from '../tools/questions';
import { hintBtn } from '../ui/hint';
import { t, tn } from '../i18n/i18n';

let root: HTMLElement;
/** The question picked in Sort ▸ By question. */
let question = 0;

export function mountToolbox(el: HTMLElement) {
  root = el;
  root.innerHTML = `<main class="toolbox">
    <div class="tb-head">
      <h1>${t('What do you want to do?')}</h1>
      <label class="search tb-find"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input placeholder="${t('Find a tool, e.g. compress')}" aria-label="${t('Find a tool')}" value="${esc(state.toolQuery)}"></label>
      <div class="spacer"></div>
      <button class="primary press tb-flow" title="${t('Chain tools and run them on many files')}" data-studio>${toolIcon('workflow', 'ico sm')}${t('Workflow Studio')}</button>
      <div class="tb-sort"><span id="tb-sort-l">${t('Sort')}</span><div class="seg" role="radiogroup" aria-labelledby="tb-sort-l">
        <button role="radio" data-sort="kind">${t('By kind')}</button>
        <button role="radio" data-sort="question">${t('By question')}</button>
        <button role="radio" data-sort="az">${t('A to Z')}</button>
      </div></div>
      <div class="seg" role="radiogroup" aria-label="${t('View')}" style="width:80px">
        <button role="radio" data-view="tiles" aria-label="${t('Large tiles')}" title="${t('Large tiles')}">${toolIcon('grid', 'ico sm')}</button>
        <button role="radio" data-view="list" aria-label="${t('Compact list')}" title="${t('Compact list')}">${toolIcon('list', 'ico sm')}</button>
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
    if (v) { state.toolView = v.dataset.view as 'tiles' | 'list'; saveUi(); renderSections(); return; }
    const so = el.closest<HTMLElement>('[data-sort]');
    if (so) { state.toolSort = so.dataset.sort as 'kind' | 'question' | 'az'; saveUi(); renderSections(); return; }
    const qb = el.closest<HTMLElement>('[data-q]');
    if (qb) { question = Number(qb.dataset.q); renderSections(); root.querySelector<HTMLElement>(`[data-q="${question}"]`)?.focus(); return; }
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
  /* (what the file in front does not allow is not shown) */
  tools = tools.filter(x => offered(x, state.activeDoc));
  if (!tools.length) return '';
  // questions show their answers as tiles
  const look = state.toolView === 'list' ? 'list' : 'tiles';
  return `<section><h2 class="sec">${label}</h2><div class="grid ${look}">${tools.map(t => tile(t, id)).join('')}</div></section>`;
}

export function renderSections() {
  const box = $('.tb-sections', root);
  if (!box) return;
  root.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.view === state.toolView)));
  root.querySelectorAll('[data-sort]').forEach(b => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.sort === state.toolSort)));
  const q = state.toolQuery.trim();
  if (q) {
    const all = findTools(q), found = all.filter(x => offered(x, state.activeDoc));
    if (all.length && !found.length) { box.innerHTML = `<p class="hint">${esc(refused('edit', rightsOf(state.activeDoc!)))}</p>`; return; }
    // a tool of a pack that is off is not listed, but the search says where it is
    const hidden = found.length ? [] : TOOLS.filter(x => x.pack && !visible(x) && [x.label, ...x.keywords].some(s => s.toLowerCase().includes(q.toLowerCase())));
    box.innerHTML = found.length ? section('found', esc(t('Matching “{words}”', { words: q })), found)
      : hidden.length ? `<p class="hint">${esc(tn(hidden.length, '{tools} is in a pack that is off. Turn it on in Settings ▸ Packs for your work.', '{tools} are in a pack that is off. Turn it on in Settings ▸ Packs for your work.', { tools: hidden.map(x => x.label).join(', ') }))}</p>`
      : `<p class="hint">${esc(t('No tool matches “{words}”. Try another word, like merge or password.', { words: q }))}</p>`;
    return;
  }
  const pick = (ids: string[]) => ids.map(toolById).filter((t): t is ToolDef => !!t && visible(t));
  /* by question: the questions in a short list, and the tools that answer the one picked beside them */
  if (state.toolSort === 'question') {
    const asked = QUESTIONS.map((x, i) => ({ ...x, i, tools: pick(x.tools) })).filter(x => x.tools.length);
    const cur = asked.find(x => x.i === question) ?? asked[0];
    if (!cur) { box.innerHTML = ''; return; }
    question = cur.i;
    box.innerHTML = `<div class="tb-ask"><nav class="tb-qs" aria-label="${esc(t('What are you trying to do?'))}">${asked.map(x => `<button data-q="${x.i}" aria-current="${x.i === cur.i}">${esc(x.q)}</button>`).join('')}</nav>
      <div class="tb-ans">${section(`q${cur.i}`, esc(cur.q), cur.tools)}</div></div>`;
    return;
  }
  if (state.toolSort === 'az') {
    const all = TOOLS.filter(x => visible(x)).sort((a, b) => a.label.localeCompare(b.label, document.documentElement.lang || undefined));
    box.innerHTML = section('fav', t('Favourites'), pick(state.favourites)) + section('az', t('All tools, A to Z'), all);
    return;
  }
  box.innerHTML =
    section('fav', t('Favourites'), pick(state.favourites)) +
    section('recent', t('Last used'), pick(state.recentTools)) +
    GROUPS.map(g => section(g.id, g.label, TOOLS.filter(t => t.group === g.id && visible(t)))).join('');
}

export const updateToolbox = () => renderSections();
