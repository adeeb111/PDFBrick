/* The side of a website in one file: what is wrong with it, what can be made better, its collections, files and versions.
   Each panel draws itself and works through the viewer (Desk): every change goes into the draft, never into the file. */
import { esc, toast, openPicker } from '../../app/dom';
import { t, tn, currentLang } from '../../i18n/i18n';
import { diff, isPage, type Archive, type Index } from './archive';
import { decode, elements, Finder } from './page';
import { AREAS, type Area, type Finding, type Kind, type Report } from './check';
import { move } from './refs';
import { meant, partOf, relink, spread, type Part } from './shared';
import { FIXES, improve, type Fix } from './improve';
import { looksOf, recolour, refont, type Looks } from './look';
import { leaveOut, media, pictures, unused, type Quality } from './smaller';
import { PER_PAGE, rulesFrom, type Ask, type Result, type Rule, type Seal } from './rules';
import { collect, placeOf, onlyPage, publish, valuesOf, type Collection, type Entry, type FieldKind } from './content';
import { typeOf } from './types';
import { PHOTO_ACCEPT } from '../../formats/registry';
import { fileName, type Site } from '../site';
import { pathOk } from './archive';
import type { Draft } from './draft';

export type Tab = 'about' | 'check' | 'improve' | 'content' | 'files' | 'versions';
export interface Other { id: string; label: string; finder: Finder; index: Index }
/** What the panels may ask of the viewer. */
export interface Desk {
  readonly a: Archive; readonly d: Draft; readonly finder: Finder; readonly page: string; tab: Tab;
  report: Report | null; drawn: { looked: number; of: number } | null; results: Result[] | null; seal: Seal | null; rules: Rule[]; collections: Collection[]; other: Other | null;
  /** runs something that takes a while, with how far it is; null when stopped */
  job<T>(words: string, work: (step: (part: number) => boolean) => Promise<T>): Promise<T | null>;
  /** one change to the website: a step that can be taken back; null when stopped, failed or nothing changed */
  change<T>(name: string, words: string, work: (d: Draft, step: (part: number) => boolean) => Promise<T>, some?: (r: T) => boolean): Promise<T | null>;
  go(page: string): void; paint(): Promise<void>; compare(o: Other | null): Promise<void>; touched(what: 'rules' | 'content'): void;
  check(): Promise<Report | null>; drawnCheck(): Promise<void>; test(): Promise<void>; restore(id: string): Promise<void>; forget(): Promise<void>; save(file: string): Promise<void>; makeReady(): Promise<void>; verify(): Promise<void>;
  /** the next element clicked in the page, by its number in the page's source; null when given up */
  pick(words: string): Promise<number | null>;
  /** every page that differs from what it is compared with, by how much */
  /** `of`: how many pages there were to compare */ differences(): Promise<([page: string, share: number][] & { of?: number }) | null>;
}
export const ic = (d: string, dir = false) => `<svg class="ico${dir ? ' dirarrow' : ''}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const size = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(2)} GB`);
export const day = (s?: string) => { const d = new Date(s ?? ''); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(currentLang(), { dateStyle: 'medium', timeStyle: 'short' }); };
export const bar = (part: number) => `<span class="wvbar" aria-hidden="true"><i style="width:${Math.round(Math.max(0, Math.min(1, part)) * 100)}%"></i></span>`;
const num = (n: number) => n.toLocaleString(currentLang());
const area = (name: string, count: string, body: string, open = false, id = '') => `<details class="wvarea"${open ? ' open' : ''}${id ? ` data-area="${id}"` : ''}><summary><b>${esc(name)}</b>${count}</summary>${body}</details>`;
const pageLink = (d: Draft, p: string) => (d.has(p) && isPage(p, d.info(p)) ? `<button class="link press" data-page="${esc(p)}" dir="ltr">${esc(p)}</button>` : `<span dir="ltr">${esc(p)}</span>`);
const more = (n: number) => (n > 0 ? `<p class="hint">${esc(tn(n, 'and {n} more', 'and {n} more'))}</p>` : '');
type Form = typeof import('../../app/form');
const form = (): Promise<Form> => import('../../app/form');
export async function pickFile(accept: string): Promise<File | null> { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files?.[0] ?? null); i.addEventListener('cancel', () => res(null)); openPicker(i); }); }

// ---------------------------------------------------------------- about
export function about(v: Desk, box: HTMLElement) {
  const { a, d } = v, m = a.manifest, s = a.sizes, n = [...d.paths()].filter(p => isPage(p, d.info(p))).length, saved = s.all ? 1 - s.once / s.all : 0, ok = v.seal && !d.count;
  box.innerHTML = `<h2 class="wvname" dir="auto">${esc(m.name)}</h2>
    <div class="wvready${ok ? ' ok' : ''}">${ok ? ic('<path d="m5 12 5 5 9-10"/>') : ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v5M12 16h.01"/>')}<span><b>${esc(ok ? t('Ready to go online') : t('Not checked since it changed'))}</b>${ok ? `<small>${esc(day(v.seal!.at))}</small>` : ''}</span>${ok ? '' : `<button class="secondary press" data-v="ready">${esc(t('Check it all'))}</button>`}</div>
    <dl class="wvfacts">${m.source ? `<dt>${esc(t('Captured from'))}</dt><dd dir="ltr">${esc(m.source.url)}</dd>${day(m.source.captured) ? `<dt>${esc(t('Captured'))}</dt><dd>${esc(day(m.source.captured))}</dd>` : ''}` : ''}
    <dt>${esc(t('Pages'))}</dt><dd>${num(n)}</dd><dt>${esc(t('Files'))}</dt><dd>${num([...d.paths()].length)}</dd>
    <dt>${esc(t('This file'))}</dt><dd>${size(s.file)}${s.file < s.all ? ` ${bar(s.file / s.all)}<small>${esc(t('{size} unpacked', { size: size(s.all) }))}</small>` : ''}</dd>
    ${saved > 0.01 ? `<dt>${esc(t('Shared files kept once'))}</dt><dd>${bar(saved)}<small>${esc(t('{size} saved', { size: size(s.all - s.once) }))}</small></dd>` : ''}</dl>
    ${d.missing.length ? `<p class="wvwarn">${esc(tn(d.missing.length, '{n} file could not be captured.', '{n} files could not be captured.'))} <button class="link press" data-v="missing">${esc(t('Show'))}</button></p>` : ''}
    <button class="secondary press" data-v="verify">${esc(t('Check every file is undamaged'))}</button>`;
  box.onclick = e => { const x = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')?.dataset.v; if (x === 'ready') void v.makeReady(); if (x === 'verify') void v.verify(); if (x === 'missing') { v.tab = 'check'; void v.paint(); } };
}

// ---------------------------------------------------------------- check
const KINDS: Record<Kind, () => string> = {
  link: () => t('Links that lead nowhere'), anchor: () => t('Links to a place that is not on the page'), file: () => t('Files the pages use that are not here'), uncaptured: () => t('Not captured'), damaged: () => t('Pages that could not be read'),
  tracker: () => t('Trackers'), outside: () => t('Loaded from another website'), form: () => t('Forms that send to another website'), picture: () => t('Large pictures'), page: () => t('Heavy pages'),
  title: () => t('No title'), 'same-title': () => t('The same title as another page'), description: () => t('No description'), h1: () => t('Not exactly one main heading'), noindex: () => t('Hidden from search engines'),
  lang: () => t('Language not stated'), alt: () => t('Pictures without a description'), label: () => t('Boxes without a label'), name: () => t('Links without words'), viewport: () => t('Not made for phones'), levels: () => t('Heading levels skipped'),
  sideways: () => t('Wider than a phone'), contrast: () => t('Text too faint to read'), target: () => t('Too small for a finger'), small: () => t('Text too small'),
};
const AREA: Record<Area, () => string> = { links: () => t('Links'), files: () => t('Files'), privacy: () => t('Privacy'), weight: () => t('Size'), search: () => t('Search engines'), access: () => t('Easy to use'), screen: () => t('On screen') };
const ASKS: Record<Ask, () => string> = { title: () => t('The title is'), heading: () => t('The main heading is'), text: () => t('The page says'), 'no-text': () => t('The page does not say'), leads: () => t('A link leads to'), element: () => t('The page has the element'), fits: () => t('Fits a phone'), 'no-broken': () => t('No broken links or files'), 'no-trackers': () => t('No trackers'), described: () => t('Every picture has a description'), under: () => t('Takes less than (MB)') };
const ruleWords = (r: Rule) => `${ASKS[r.ask]()}${r.what ? ` “${r.what}”` : ''}${r.to ? ` → ${r.to}` : ''}`;
export async function check(v: Desk, box: HTMLElement) {
  box.onclick = null; if (!v.report) box.innerHTML = `<p class="hint">${esc(t('Reading every page…'))}</p>`;
  const r = await v.check(); if (v.tab !== 'check') return;
  if (!r) { box.innerHTML = `<button class="secondary press" data-again>${esc(t('Check the website'))}</button>`; box.onclick = () => void v.paint(); return; }
  if (!v.results && v.rules.length) await v.test(); if (v.tab !== 'check') return;
  const d = v.d, by = (x: Area) => r.findings.filter(f => f.area === x), most = Math.max(1, ...AREAS.map(x => by(x).length));
  const what = (f: Finding) => (f.kind === 'picture' || f.kind === 'page' ? size(Number(f.what)) : f.kind === 'h1' ? tn(Number(f.what), '{n} heading', '{n} headings') : f.kind === 'sideways' ? `+${f.what} px` : f.what) + (f.n > 1 ? ` ×${f.n}` : '') + (f.kind === 'uncaptured' ? ` · ${d.missing.find(m => m.url.startsWith(f.what))?.reason ?? ''}` : '');
  const mend = (f: Finding) => (f.kind !== 'link' ? '' : `<span class="wvmend">${meant(d, f.what).slice(0, 1).map(p => `<button class="secondary press" data-mend="${esc(f.page)}" data-href="${esc(f.what)}" data-to="${esc(p)}">${esc(t('Link to {name}', { name: p }))}</button>`).join('')}<button class="secondary press" data-mend="${esc(f.page)}" data-href="${esc(f.what)}">${esc(t('Remove link'))}</button></span>`);
  const bad = (v.results ?? []).filter(x => !x.ok).length, res = v.results ?? [];
  box.innerHTML = AREAS.map(x => {
    const l = by(x), kinds = [...new Set(l.map(f => f.kind))], wait = x === 'screen' && !v.drawn;
    const body = wait ? `<p class="hint">${esc(t('Draws each page as a phone and a computer show it.'))}</p><button class="secondary press" data-drawn>${esc(t('Look at every page'))}</button>` : `${x === 'screen' && v.drawn!.looked < v.drawn!.of ? `<p class="hint">${esc(t('The first {n} of {all} pages were looked at.', { n: num(v.drawn!.looked), all: num(v.drawn!.of) }))}</p>` : ''}${kinds.map(k => { const g = l.filter(f => f.kind === k); return `<h3 class="wvh">${esc(KINDS[k]())}</h3><ul class="wvfound">${g.slice(0, 50).map(f => `<li>${pageLink(d, f.page || d.start)}${what(f) ? `<small dir="auto">${esc(what(f))}</small>` : ''}${mend(f)}</li>`).join('')}</ul>${more(g.length - 50)}`; }).join('')}`;
    return area(AREA[x](), wait ? `<span>${esc(t('Not looked at'))}</span>` : l.length ? `${bar(l.length / most)}<span>${num(l.length)}</span>` : `<span>${ic('<path d="m5 12 5 5 9-10"/>')}</span>`, body, l.length > 0 && (x === 'links' || x === 'files') || wait, x);
  }).join('') + area(t('Tests'), res.length ? `${bar((res.length - bad) / res.length)}<span>${num(res.length - bad)}/${num(res.length)}</span>` : `<span>${esc(t('None yet'))}</span>`,
    `<p class="hint">${esc(t('What must stay true. Kept in the file and asked again after each change.'))}</p><ul class="wvfound">${[...res].map((x, i) => [x, i] as const).sort((p, q) => Number(p[0].ok) - Number(q[0].ok)).slice(0, 100).map(([x, i]) => `<li class="wvtest${x.ok ? '' : ' bad'}">${ic(x.ok ? '<path d="m5 12 5 5 9-10"/>' : '<path d="M6 6l12 12M18 6 6 18"/>')}<span><span dir="auto">${esc(ruleWords(x.rule))}</span><small dir="auto">${esc(x.rule.page === '*' ? t('Every page') : x.rule.page)}${x.ok || !x.found ? '' : ` · ${esc(t('found: {what}', { what: x.found.slice(0, 120) }))}`}</small></span><button class="rb press" data-untest="${i}" aria-label="${esc(t('Remove'))}" title="${esc(t('Remove'))}">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></li>`).join('')}</ul>${more(res.length - 100)}
    <div class="wvrow"><button class="secondary press" data-addtest>${esc(t('Add a test…'))}</button>${v.rules.length ? '' : `<button class="secondary press" data-maketests>${esc(t('Make them from the website as it is'))}</button>`}</div>`, true, 'tests');
  box.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.mend) { const to = b.dataset.to ?? null; await v.change(t('Mended links'), t('Mending links…'), dd => relink(dd, b.dataset.mend!, b.dataset.href!, to), n => n > 0); return; }
    if ('drawn' in b.dataset) { await v.drawnCheck(); return; }
    if (b.dataset.untest) { v.rules = v.rules.filter((_, i) => i !== Number(b.dataset.untest)); v.results = null; v.touched('rules'); await v.paint(); return; }
    if ('maketests' in b.dataset) { v.rules = await rulesFrom(d); v.results = null; v.touched('rules'); await v.paint(); return; }
    if ('addtest' in b.dataset) {
      const { askForm } = await form(), asks = Object.keys(ASKS) as Ask[];
      const g = await askForm(t('Add a test'), [{ k: 'select', id: 'ask', label: t('What must be true'), value: 'text', options: asks.map(x => [x, ASKS[x]()]), raw: true }, { k: 'select', id: 'page', label: t('Where'), value: v.page, options: [[v.page, v.page], ['*', t('Every page')]], raw: true }, { k: 'text', id: 'what', label: t('Words, title, link or element'), value: '', raw: true }, { k: 'text', id: 'to', label: t('Leads to (for a link)'), value: '', raw: true }], t('Add'));
      if (!g) return; const ask = String(g.ask) as Ask, w = String(g.what).trim(); if (['title', 'heading', 'text', 'no-text', 'leads', 'element', 'under'].includes(ask) && !w) { toast(t('Type what to look for.'), 'bad'); return; }
      v.rules = [...v.rules, { ask, page: PER_PAGE.includes(ask) ? String(g.page) : '*', what: ['fits', 'no-broken', 'no-trackers', 'described'].includes(ask) ? '' : w, ...(ask === 'leads' ? { to: String(g.to).trim() } : {}) }]; v.results = null; v.touched('rules'); await v.paint();
    }
  };
}

// ---------------------------------------------------------------- improve
const FIX: Record<Fix, () => [string, string]> = {
  phones: () => [t('Fit phones'), t('Computers see no change')], tables: () => [t('Tables that work on phones'), t('Wide ones scroll, layout ones stack')], markup: () => [t('Replace old HTML'), t('font, center, bgcolor and the like')],
  access: () => [t('Easier for everyone to use'), t('Language, labels, zoom')], search: () => [t('Titles and descriptions'), t('From each page’s own words')], trackers: () => [t('Remove trackers'), t('Scripts that count or follow visitors')], lazy: () => [t('Load pictures when needed'), t('Pages open faster')],
  css: () => [t('Tidy style sheets'), t('Repeated rules and blocks kept once')], colours: () => [t('Fewer colours'), t('Ones that look alike become one')], text: () => [t('Comfortable reading'), t('Line length and spacing')], fresh: () => [t('Fresher look'), t('Modern type, buttons and boxes')],
};
let ticked: Set<Fix> | null = null, looks: { of: Draft; at: number; l: Looks } | null = null, spare: { of: Draft; at: number; l: string[] } | null = null;
export function improvePanel(v: Desk, box: HTMLElement) {
  ticked ??= new Set(FIXES.filter(f => f[1]).map(f => f[0])); const d = v.d, l = looks?.of === d && looks.at === d.steps.length ? looks.l : null, idle = spare?.of === d && spare.at === d.steps.length ? spare.l : null;
  const films = media(d), weigh = (p: string[]) => size(p.reduce((n, x) => n + (d.info(x)?.size ?? 0), 0));
  const row = ([f]: [Fix, boolean]) => { const [a, b] = FIX[f](); return `<label class="wvfix"><input type="checkbox" data-fix="${f}"${ticked!.has(f) ? ' checked' : ''}><span><b>${esc(a)}</b><small>${esc(b)}</small></span></label>`; };
  const n = FIXES.filter(f => f[1]).length;
  box.innerHTML = area(t('Bring up to date'), '', `${FIXES.slice(0, n).map(row).join('')}<h3 class="wvh">${esc(t('These change how it looks'))}</h3>${FIXES.slice(n).map(row).join('')}<button class="primary press wvwide" data-improve>${esc(t('Try it'))}</button><p class="hint">${esc(t('You see before and after. Nothing is saved until you keep it.'))}</p>`, true)
    + area(t('Colours and fonts'), '', l ? `<ul class="wvcolours">${l.colours.slice(0, 24).map(([h, c]) => `<li><input type="color" value="${h}" data-colour="${h}" aria-label="${esc(t('Colour {name}', { name: h }))}"><span dir="ltr">${h}</span>${bar(c / l.colours[0][1])}</li>`).join('')}</ul>${more(l.colours.length - 24)}${l.fonts.slice(0, 10).map(([f, c]) => `<label class="wvfont"><span dir="ltr">${esc(f)} <small>×${num(c)}</small></span><select data-font="${esc(f)}"><option value="">${esc(t('Change to…'))}</option>${['system-ui', 'Georgia', 'Arial', 'Verdana', 'ui-monospace'].map(x => `<option>${x}</option>`).join('')}</select></label>`).join('')}` : `<p class="hint">${esc(t('Change one and it changes on every page.'))}</p><button class="secondary press" data-looks>${esc(t('Show them'))}</button>`, !!l)
    + area(t('Same on every page'), '', `<p class="hint">${esc(t('Copies a part of the page shown to all the others.'))}</p><div class="wvrow">${([['top', t('Top')], ['menu', t('Menu')], ['foot', t('Bottom')]] as const).map(([p, x]) => `<button class="secondary press" data-spread="${p}">${esc(x)}</button>`).join('')}</div>`)
    + area(t('Make it smaller'), '', `<div class="wvrow"><button class="secondary press" data-pics="balanced">${esc(t('Shrink pictures'))}</button><button class="secondary press" data-pics="compact">${esc(t('Shrink them a lot'))}</button></div>
      ${idle ? idle.length ? `<p class="hint">${esc(tn(idle.length, '{n} file that nothing uses, {size}', '{n} files that nothing uses, {size}', { size: weigh(idle) }))}</p><ul class="wvfound">${idle.slice(0, 20).map(p => `<li dir="ltr">${esc(p)}</li>`).join('')}</ul>${more(idle.length - 20)}<button class="secondary press" data-unused>${esc(t('Take them out'))}</button>` : `<p class="hint">${esc(t('Every file is used.'))}</p>` : `<button class="secondary press" data-findunused>${esc(t('Find files nothing uses'))}</button>`}
      ${films.length ? `<button class="secondary press" data-films>${esc(t('Leave out films and sound ({size})', { size: weigh(films) }))}</button>` : ''}`);
  box.onchange = async e => {
    const f = e.target as HTMLInputElement; if (f.dataset.fix) { if (f.checked) ticked!.add(f.dataset.fix as Fix); else ticked!.delete(f.dataset.fix as Fix); return; }
    const redo = async () => { looks = { of: d, at: d.steps.length, l: await looksOf(d) }; await v.paint(); };
    if (f.dataset.colour && f.value !== f.dataset.colour) { if (await v.change(t('Colour'), t('Changing the colour…'), (x, s) => recolour(x, new Map([[f.dataset.colour!, f.value]]), s), n_ => n_ > 0) !== null) await redo(); }
    if (f.dataset.font && f.value) { if (await v.change(t('Font'), t('Changing the font…'), (x, s) => refont(x, f.dataset.font!, f.value, s), n_ => n_ > 0) !== null) await redo(); }
  };
  box.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if ('improve' in b.dataset) { const on = FIXES.map(f => f[0]).filter(f => ticked!.has(f)); if (!on.length) { toast(t('Tick what to improve.')); return; } const r = await v.change(t('Brought up to date'), t('Improving the website…'), (x, s) => improve(x, on, s, { lang: undefined }), m => [...m.values()].some(n_ => n_ > 0)); if (r) { await v.compare({ id: 'file', label: t('Before'), finder: new Finder(fileOf(v.a)), index: v.a.index }); } return; }
    if ('looks' in b.dataset) { const r = await v.job(t('Reading every style…'), s => looksOf(d, s)); if (r) looks = { of: d, at: d.steps.length, l: r }; await v.paint(); return; }
    if (b.dataset.spread) { const part = b.dataset.spread as Part; if (!partOf(await d.text(v.page), part)) { toast(t('This page has no such part.'), 'bad'); return; } const { ask } = await form(); if (!await ask(t('Replace this part on every other page with the one from {name}?', { name: v.page }), t('Replace'))) return; const r = await v.change(t('Same on every page'), t('Changing every page…'), (x, s) => spread(x, v.page, part, s), x => x.changed > 0); if (r) toast(tn(r.changed, '{n} page changed.', '{n} pages changed.') + (r.without.length ? ` ${tn(r.without.length, '{n} page has no such part.', '{n} pages have no such part.')}` : '')); return; }
    if (b.dataset.pics) { const r = await v.change(t('Smaller pictures'), t('Shrinking pictures…'), (x, s) => pictures(x, b.dataset.pics as Quality, s), x => x.saved > 0); if (r) toast(t('{size} saved', { size: size(r.saved) })); return; }
    if ('findunused' in b.dataset) { const r = await v.job(t('Reading every page…'), () => unused(d)); if (r) spare = { of: d, at: d.steps.length, l: r }; await v.paint(); return; }
    if ('unused' in b.dataset && idle) { await v.change(t('Unused files'), t('Taking files out…'), async x => { for (const p of idle) x.remove(p); return idle.length; }); return; }
    if ('films' in b.dataset) { await v.change(t('Without films and sound'), t('Taking files out…'), async x => { leaveOut(x, films, 'left out to save space'); return films.length; }); }
  };
}
export const fileOf = (a: Archive, i: Index = a.index) => ({ paths: () => i.files.keys(), info: (p: string) => i.files.get(p), read: (p: string) => a.read(i.files.get(p)!) });

// ---------------------------------------------------------------- content
let openC = 0, openE: number | 'new' | null = null;
export function content(v: Desk, box: HTMLElement) {
  const { d } = v, cs = v.collections; openC = Math.min(openC, Math.max(0, cs.length - 1)); const c = cs[openC] as Collection | undefined;
  const entry = (e: Entry | null) => `<form class="wventry">${c!.fields.map(f => `<label>${esc(f.name)}${f.kind === 'text' ? `<textarea name="${esc(f.key)}" rows="7" dir="auto">${esc(e?.values[f.key] ?? '')}</textarea>` : f.kind === 'picture' ? `<span class="wvrow"><input name="${esc(f.key)}" value="${esc(e?.values[f.key] ?? '')}" list="wvpics" dir="ltr"><button type="button" class="secondary press" data-newpic="${esc(f.key)}">${esc(t('Add…'))}</button></span>` : `<input name="${esc(f.key)}" value="${esc(e?.values[f.key] ?? '')}" dir="auto"${f.key === 'title' ? ' required' : ''}>`}</label>`).join('')}<datalist id="wvpics">${[...d.paths()].filter(p => /^image\//.test(d.info(p)!.type)).slice(0, 500).map(p => `<option>${esc(p)}</option>`).join('')}</datalist>
    <label class="wvfix"><input type="checkbox" name=":draft"${e?.draft ? ' checked' : ''}><span><b>${esc(t('Not online yet'))}</b><small>${esc(t('Kept here, without a page'))}</small></span></label>
    <div class="wvrow"><button class="primary press">${esc(t('Save entry'))}</button><button type="button" class="secondary press" data-back>${esc(t('Cancel'))}</button>${e ? `<button type="button" class="secondary press" data-drop>${esc(t('Delete'))}</button>` : ''}</div></form>`;
  box.innerHTML = !c ? `<p class="hint">${esc(t('News, products, people: pages built the same way. Open one of them, then make a collection from it.'))}</p><button class="primary press wvwide" data-new>${esc(t('Make a collection from this page'))}</button>`
    : openE !== null ? entry(openE === 'new' ? null : c.entries[openE]) : `${cs.length > 1 ? `<select data-which aria-label="${esc(t('Collection'))}">${cs.map((x, i) => `<option value="${i}"${i === openC ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<h2 class="wvname" dir="auto">${esc(c.name)}</h2>`}
      <button class="primary press wvwide" data-add>${esc(t('New entry'))}</button>
      <ul class="wsplist">${c.entries.slice(0, 300).map((e, i) => `<li><button class="wspage press" data-entry="${i}">${ic('<path d="M7 3h7l4 4v14H7zM14 3v4h4"/>')}<span><b>${esc(e.values.title || e.page)}</b><small>${esc(e.draft ? t('Not online yet') : e.values.date || e.page)}</small></span></button></li>`).join('')}</ul>${more(c.entries.length - 300)}
      ${area(t('What each entry has'), `<span>${num(c.fields.length)}</span>`, `<ul class="wvfound">${c.fields.map(f => `<li class="wvtest"><span><b>${esc(f.name)}</b></span><button class="secondary press" data-place="${esc(f.key)}">${esc(t('Show where'))}</button><button class="rb press" data-unfield="${esc(f.key)}" aria-label="${esc(t('Remove'))}" title="${esc(t('Remove'))}"${f.key === 'title' ? ' disabled' : ''}>${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></li>`).join('')}</ul><button class="secondary press" data-field>${esc(t('Add a place…'))}</button>`)}
      <p class="hint">${esc(c.list ? t('Listed on {name}', { name: c.list.page }) : t('No page lists them.'))}</p><div class="wvrow"><button class="secondary press" data-new>${esc(t('Another collection'))}</button><button class="secondary press" data-forget>${esc(t('Remove collection'))}</button></div>`;
  const made = async (gone: string[] = []) => { v.touched('content'); await v.change(c!.name, t('Making the pages…'), x => publish(x, c!, gone)); await v.paint(); };
  box.onchange = e => { const s = e.target as HTMLSelectElement; if ('which' in s.dataset) { openC = Number(s.value); openE = null; void v.paint(); } };
  box.onsubmit = async ev => {
    ev.preventDefault(); const f = ev.target as HTMLFormElement, g = new FormData(f), values: Record<string, string> = {}; for (const x of c!.fields) values[x.key] = String(g.get(x.key) ?? '').replace(/\r\n/g, '\n').trim(); const draft = g.get(':draft') !== null;
    const was = openE === 'new' ? null : c!.entries[openE as number];
    if (draft && was && !was.draft && onlyPage(d, c!, was.page)) { toast(t('This is the only page of the website, so it stays online. Add another page first.'), 'bad'); return; }
    if (openE === 'new') { const dir = c!.from.includes('/') ? c!.from.slice(0, c!.from.lastIndexOf('/') + 1) : '', had = new Map([...d.paths(), ...c!.entries.map(x => x.page)].map(p => [p, new Uint8Array()])); c!.entries.unshift({ page: dir + fileName({ name: '', files: had, changed: new Set(), web: { a: v.a } } as unknown as Site, values.title), values, ...(draft ? { draft } : {}) }); }
    else { const x = c!.entries[openE as number]; for (const f_ of c!.fields) if (f_.kind === 'picture' && values[f_.key] !== x.values[f_.key]) delete x.values[`${f_.key}:alt`]; x.values = { ...x.values, ...values }; if (draft) x.draft = true; else delete x.draft; }
    const at = openE === 'new' ? 0 : openE as number; openE = null; await made(); if (!draft) v.go(c!.entries[at].page);
  };
  box.onclick = async ev => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; const { ask, askText, askForm } = await form();
    if ('new' in b.dataset) { const name = await askText(t('Name of the collection'), t('News')); if (!name) return; const x = await v.job(t('Reading every page…'), () => collect(d, name, v.page, t)); if (!x) return; if (!x.fields.some(f => f.key === 'title')) { toast(t('This page has no heading to start from.'), 'bad'); return; } v.collections = [...cs, x]; openC = cs.length; openE = null; v.touched('content'); toast(tn(x.entries.length, '{n} page is in it.', '{n} pages are in it.')); await v.paint(); return; }
    if ('add' in b.dataset) { openE = 'new'; content(v, box); return; }
    if (b.dataset.entry) { openE = Number(b.dataset.entry); const e = c!.entries[openE]; if (d.has(e.page)) v.go(e.page); content(v, box); return; }
    if ('back' in b.dataset) { openE = null; content(v, box); return; }
    if ('drop' in b.dataset) { const e = c!.entries[openE as number]; if (!await ask(t('Delete {name} and its page?', { name: e.values.title || e.page }), t('Delete'))) return; c!.entries.splice(openE as number, 1); openE = null; await made([e.page]); return; }
    if ('forget' in b.dataset) { if (!await ask(t('Remove this collection? Its pages stay.'), t('Remove'))) return; v.collections = cs.filter(x => x !== c); v.touched('content'); await v.paint(); return; }
    if (b.dataset.unfield) { c!.fields = c!.fields.filter(f => f.key !== b.dataset.unfield); v.touched('content'); content(v, box); return; }
    if (b.dataset.newpic) { const got = await pickFile(PICKS); if (!got) return; const f = await forWeb(got); if (!f) return; const p = `images/${fileNameOf(f.name)}`, bytes = f.bytes, input = box.querySelector<HTMLInputElement>(`[name="${CSS.escape(b.dataset.newpic)}"]`)!; const name = free(d, p); await d.step(t('Picture'), async () => { d.put(name, bytes, f.type); }); input.value = name; return; }
    if (b.dataset.place || 'field' in b.dataset) {
      let key = b.dataset.place, name = '', kind: FieldKind = 'line';
      if (!key) { const g = await askForm(t('Add a place'), [{ k: 'text', id: 'name', label: t('Name'), value: '', raw: true }, { k: 'select', id: 'kind', label: t('What it holds'), value: 'line', options: [['line', t('A few words')], ['text', t('Text')], ['date', t('Date')], ['picture', t('Picture')]], raw: true }], t('Add')); if (!g || !String(g.name).trim()) return; name = String(g.name).trim(); kind = String(g.kind) as FieldKind; let n = 1; while (c!.fields.some(f => f.key === `f${n}`)) n++; key = `f${n}`; }
      if (v.page !== c!.from && d.has(c!.from)) { v.go(c!.from); await new Promise(r => setTimeout(r, 600)); }
      const i = await v.pick(t('Click that part of the page.')); if (i === null) return; const all = elements(decode(await d.read(c!.from))), e = all[i]; if (!e) return;
      if ((c!.fields.find(f => f.key === key)?.kind ?? kind) === 'picture' && e.tagName !== 'img') { toast(t('That is not a picture.'), 'bad'); return; }
      const had = c!.fields.find(f => f.key === key); if (had) had.at = placeOf(e); else c!.fields.push({ key, name, kind, at: placeOf(e) });
      for (const x of c!.entries) if (d.has(x.page)) { const got = valuesOf(await d.text(x.page), c!.fields, x.page); if (got) x.values = had ? { ...x.values, [key]: got[key] } : { ...got, ...x.values }; } v.touched('content'); content(v, box);
    }
  };
}
/** The pictures a page can be given: any photo the kit opens, and drawings. */
const PICKS = `${PHOTO_ACCEPT},image/svg+xml,.svg,image/*`;
/** A file picked for a site, as it may be published: a kind browsers do not show made a JPEG, a photo the right way up and
 *  without its place and camera. */
async function forWeb(f: File): Promise<{ name: string; type: string; bytes: Uint8Array } | null> {
  try {
    let said = ''; const kept = await (await import('../../core/photo')).toKeep(f, 4000, s => { said = s; }), bytes = new Uint8Array(await kept.arrayBuffer()), type = kept.type || f.type || typeOf(f.name); if (said) toast(said, 'bad');
    return { name: typeOf(f.name) === type || !/^image\/(jpeg|png|webp|gif)$/.test(type) ? f.name : f.name.replace(/(\.[^.]*)?$/, `.${type === 'image/jpeg' ? 'jpg' : type.slice(6)}`), type, bytes };
  } catch (e) { toast((e as Error).message, 'bad'); return null; }
}
const fileNameOf = (n: string) => n.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'file';
const free = (d: Draft, p: string) => { let q = p; for (let n = 2; d.has(q); n++) q = p.replace(/(\.\w+)?$/, x => `-${n}${x}`); return q; };

// ---------------------------------------------------------------- files
export async function rename(v: Desk, p: string) {
  const { askText } = await form(), to = (await askText(t('New name or place for {name}', { name: p }), p))?.trim().replace(/^\/+/, ''); if (!to || to === p) return;
  if (!pathOk(to) || (p.split('.').pop() ?? '').toLowerCase() !== (to.split('.').pop() ?? '').toLowerCase()) { toast(t('That name cannot be used. Keep its ending, and use / for folders.'), 'bad'); return; }
  if (to.toLowerCase() !== p.toLowerCase() && [...v.d.paths()].some(x => x.toLowerCase() === to.toLowerCase())) { toast(t('There is a file with that name already.'), 'bad'); return; }
  const r = await v.change(t('Renamed {name}', { name: p.split('/').pop()! }), t('Changing the links…'), (d, s) => move(d, new Map([[p, to]]), s)); if (r === null) return;
  for (const c of v.collections) { for (const e of c.entries) if (e.page === p) e.page = to; if (c.list?.page === p) c.list.page = to; } for (const x of v.rules) { if (x.page === p) x.page = to; if (x.to === p) x.to = to; } v.results = null;
  toast(tn(r, 'Renamed. Links in {n} file follow it.', 'Renamed. Links in {n} files follow it.')); if (v.page === p) v.go(to);
}
export function files(v: Desk, box: HTMLElement) {
  const { d } = v, all = [...d.paths()].filter(p => !isPage(p, d.info(p))).map(p => [p, d.info(p)!] as const).sort((x, y) => y[1].size - x[1].size), most = all[0]?.[1].size || 1, b = (k: string, p: string, label: string, icon: string) => `<button class="rb press" data-${k}="${esc(p)}" aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}</button>`;
  box.innerHTML = `<ul class="wvfound">${all.slice(0, 200).map(([p, f]) => `<li><span class="wvfile" dir="ltr">${esc(p)}</span><small>${size(f.size)} ${bar(f.size / most)}${v.report ? ` ${esc(v.report.used.get(p) ? tn(v.report.used.get(p)!, 'on {n} page', 'on {n} pages') : t('no page uses it'))}` : ''}</small><span class="wvdo">${b('save', p, t('Save this file'), '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>')}${b('swap', p, t('Replace…'), '<path d="M4 8h13l-3-3M20 16H7l3 3"/>')}${b('rename', p, t('Rename'), '<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${b('out', p, t('Take out'), '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>')}</span></li>`).join('') || `<li class="hint">${esc(t('Only pages.'))}</li>`}</ul>${all.length > 200 ? `<p class="hint">${esc(tn(all.length - 200, 'and {n} smaller', 'and {n} smaller'))}</p>` : ''}`;
  box.onclick = async e => {
    const x = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset; if (!x) return;
    if (x.save) await v.save(x.save); if (x.rename) await rename(v, x.rename);
    if (x.out) await v.change(t('Took out {name}', { name: x.out.split('/').pop()! }), t('Taking files out…'), async dd => { dd.remove(x.out!); return 1; });
    if (x.swap) {
      const p = x.swap, ext = (n: string) => (n.split('.').pop() ?? '').toLowerCase(), was = typeOf(p), got = await pickFile(/^image\//.test(was) ? PICKS : `.${ext(p)}`); if (!got) return;
      if (got.size > 64_000_000) { toast(t('That file is too large.'), 'bad'); return; } const f = /^image\//.test(was) ? await forWeb(got) : { name: got.name, type: typeOf(got.name), bytes: new Uint8Array(await got.arrayBuffer()) }; if (!f) return; const bytes = f.bytes, same = ext(f.name) === ext(p) || typeOf(f.name) === was;
      await v.change(t('Replaced {name}', { name: p.split('/').pop()! }), t('Replacing the file…'), async (dd, s) => { dd.put(p, bytes, typeOf(f.name)); if (!same) await move(dd, new Map([[p, free(dd, p.replace(/\.\w+$/, '') + `.${ext(f.name)}`)]]), s); return 1; });
    }
  };
}

// ---------------------------------------------------------------- versions
let shares: { of: Other; at: number; l: [string, number][] & { of?: number } } | null = null;
export function versions(v: Desk, box: HTMLElement, openOther: () => Promise<void>) {
  const m = v.a.manifest, rows = [...m.versions].reverse(), first = m.versions[0]?.id, o = v.other, now: Index = { missing: [], files: new Map([...v.d.paths()].map(p => { const e = v.d.entry(p)!; return [p, 'sha256' in e ? e : { sha256: `new ${p}`, size: e.bytes.length, type: e.type }]; })) };
  const df = o ? diff(o.index, now) : null, list = (n: string, l: string[]) => (l.length ? `<h3 class="wvh">${esc(n)} (${num(l.length)})</h3><ul class="wvfound">${l.slice(0, 100).map(p => `<li>${pageLink(v.d, p)}</li>`).join('')}</ul>${more(l.length - 100)}` : ''), sh = shares && shares.of === o && shares.at === v.d.steps.length ? shares.l : null;
  box.innerHTML = `<ul class="wvversions"><li><b>${esc(t('Now'))}</b><small>${esc([m.note, day(m.modified)].filter(Boolean).join(' · '))}</small></li>${rows.map(x => `<li class="${o?.id === x.id ? 'on' : ''}"><b>${esc(x.id === first ? t('Original') : x.note || t('Version {n}', { n: x.id }))}</b><small>${esc(day(x.at))}</small><span><button class="secondary press" data-compare="${esc(x.id)}">${esc(o?.id === x.id ? t('Stop comparing') : t('Compare'))}</button><button class="secondary press" data-restore="${esc(x.id)}">${esc(t('Go back to it'))}</button></span></li>`).join('')}${o && !rows.some(x => x.id === o.id) ? `<li class="on"><b dir="auto">${esc(o.label)}</b><span><button class="secondary press" data-compare="">${esc(t('Stop comparing'))}</button></span></li>` : ''}</ul>
    <button class="secondary press wvwide" data-other>${esc(t('Compare with another file…'))}</button>${rows.length ? `<button class="secondary press wvwide" data-forget>${esc(t('Remove earlier versions'))}</button>` : `<p class="hint">${esc(t('Each save keeps the version before it. There is none yet.'))}</p>`}
    ${df ? `${sh ? `<h3 class="wvh">${esc(t('Pages that look different'))}</h3>${(sh.of ?? sh.length) > sh.length ? `<p class="hint">${esc(t('{n} of {m} pages compared.', { n: num(sh.length), m: num(sh.of!) }))}</p>` : ''}<ul class="wvfound">${sh.filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 100).map(([p, s]) => `<li>${pageLink(v.d, p)}<small>${bar(s)} ${s < 0.01 ? '<1' : Math.round(s * 100)}%</small></li>`).join('') || ((sh.of ?? sh.length) > sh.length ? '' : `<li class="hint">${esc(t('None: every page looks the same.'))}</li>`)}</ul>` : `<button class="secondary press wvwide" data-shares>${esc(t('Find pages that look different'))}</button>`}${df.changed.length + df.added.length + df.gone.length ? list(t('Changed'), df.changed) + list(t('Added'), df.added) + list(t('Removed'), df.gone) : `<p class="hint">${esc(t('No differences.'))}</p>`}` : ''}`;
  box.onclick = async e => {
    const x = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset; if (!x) return;
    if (x.compare !== undefined) { const id = x.compare; if (!id || o?.id === id) await v.compare(null); else { const i = await v.a.version(id), w = m.versions.find(y => y.id === id)!; await v.compare({ id, label: id === first ? t('Original') : w.note || t('Version {n}', { n: id }), index: i, finder: new Finder(fileOf(v.a, i)) }); } return; }
    if (x.restore) await v.restore(x.restore); if ('forget' in x) await v.forget(); if ('other' in x) await openOther();
    if ('shares' in x && o) { const l = await v.differences(); if (l) shares = { of: o, at: v.d.steps.length, l }; await v.paint(); }
  };
}
