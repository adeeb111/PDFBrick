// Workspaces on the screen: the list of them, a workspace's documents with their history, sending a file in, and bringing
// copies together. The words of git are not used: a person sends a copy, brings copies together, or goes back.
import * as O from './open-file';
import { chooseFiles, esc, toast } from '../app/dom';
import { ask, askForm, askText } from '../app/form';
import { keepFile, showInFolder } from '../app/native';
import { plainPath } from '../core/paths';
import { onLinux } from '../core/system';
import { sizeText } from '../library/files';
import { locale, t, tn } from '../i18n/i18n';
import { store, type Lying, type Space } from './store';
import { extOf, Workspace } from './space';
import { behind, type Doc, type Version } from './model';
import type { Clash, Merge, Picks } from './merge';

const svg = (d: string) => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = { back: svg('<path d="m15 5-7 7 7 7"/>'), join: svg('<circle cx="6" cy="5" r="2.200"/><circle cx="18" cy="5" r="2.200"/><circle cx="12" cy="19" r="2.200"/><path d="M6 7.500c0 5 6 4 6 9M18 7.500c0 5-6 4-6 9"/>'), done: svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>'), folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>') };
/** A file as a small page: what kind it is shows in what is drawn on it, and its ending stands below. */
function leaf(name: string, mark = ''): string {
  const e = extOf(name), on = /^(xlsx?|xlsm|csv|ods|tsv)$/.test(e) ? '<path d="M13 21h24v16H13zM13 26.300h24M13 31.600h24M21 21v16M29 21v16"/>' : /^(pptx?|odp)$/.test(e) ? '<path d="M12 21h26v16H12z"/><path d="M17 32v-4M22 32v-7M27 32v-3"/>'
    : /^(png|jpe?g|gif|webp|bmp|tiff?|heic|svg)$/.test(e) ? '<path d="M12 21h26v16H12zM12 35l8-8 6 6 4-4 8 7"/>' : '<path d="M13 22h24M13 27h24M13 32h24M13 37h14"/>';
  return `<svg class="tgt-leaf" aria-hidden="true" viewBox="0 0 50 60" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linejoin="round"><path class="paper" d="M6 3h26l12 12v42H6z"/><path d="M32 3v12h12"/><g opacity=".45">${on}</g>${mark || (e ? `<text x="25" y="51">${esc(e.toUpperCase().slice(0, 4))}</text>` : '')}</svg>`;
}
const ARROW = '<svg class="tgt-arrow" aria-hidden="true" width="44" height="20" viewBox="0 0 44 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10h38M33 3l7 7-7 7"/></svg>';
type File = { name: string; bytes: Uint8Array };
let el: HTMLElement | null = null, back: HTMLElement | null = null, ws: Workspace | null = null, shown = '', merge: { doc: Doc; m: Merge; picks: Picks; at: number } | null = null, waiting: File | null = null, turn = 0, inside: Lying[] | null = null;

const me = () => { try { return localStorage.getItem('pdfbrick.author')?.trim().slice(0, 60) ?? ''; } catch { return ''; } };
/** The name versions are kept under: asked once. */
async function myName(): Promise<string | null> {
  const n = me(); if (n) return n;
  const a = (await askText(t('Your name, so others see whose copy it is')))?.trim().slice(0, 60); if (!a) return null;
  try { localStorage.setItem('pdfbrick.author', a); } catch { /* asked again next time */ } return a;
}
const when = (n: number) => new Date(n).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const NO_ACCESS = 'This folder does not let you read or add files. Ask the person who shares it.';
const why = (e: unknown) => { const s = String((e as Error)?.message ?? e); return s === NO_ACCESS ? t('This folder does not let you read or add files. Ask the person who shares it.') : t(s); };
/** Says what went wrong and puts the window back as it was before, never left at "Keeping this version…". */
async function failed(e: unknown) {
  toast(why(e), 'bad');
  if (!el) return;
  try { if (ws) draw(); else await list(); } catch { close(); }
}

/** Opens the window; with a file, to send it to a workspace. */
export async function openWorkspaces(file?: File | null) {
  waiting = file ?? null;
  if (!el) {
    back = document.activeElement as HTMLElement | null; el = document.createElement('div'); el.className = 'counter tgt'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('Workspaces')); el.tabIndex = -1;
    document.body.append(el); el.addEventListener('click', e => void click(e).catch(failed));
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); up(); } if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); });
    el.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); }); el.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const l = [...e.dataTransfer?.files ?? []]; if (ws && !merge) void take(l).catch(failed); });
  }
  await list().catch(failed);
}
function close() { el?.remove(); el = null; ws = null; merge = null; waiting = null; shown = ''; back?.focus(); }
const up = () => { if (merge) { merge = null; draw(); } else if (ws) void list().catch(failed); else close(); };

const top = (h: string, buttons: string, small = '') => `<header class="ctr-top"><button class="secondary press tgt-back" data-t="up" aria-label="${esc(t('Back'))}">${I.back}</button><h1 tabindex="-1" dir="auto">${esc(h)}</h1>${small ? `<span class="ctr-state">${esc(small)}</span>` : ''}<div>${buttons}</div></header>`;
const press = (k: string, l: string, first = false, more = '') => `<button class="${first ? 'primary' : 'secondary'} press" data-t="${k}"${more}>${l}</button>`;
function put(h: string) { if (!el) return; el.innerHTML = h; el.scrollTop = 0; /* (with no title, while it waits, the window itself: Escape is heard only inside it) */ (el.querySelector<HTMLElement>('h1') ?? el).focus(); }

const NEW = (folders: boolean) => press('new', esc(folders ? t('Choose a folder') : t('New workspace')), true);
/** What a workspace is, for someone who opens it the first time: a picture, three steps, and the button to begin. */
function first(folders: boolean): string {
  const way = (d: string) => `<svg class="tgt-way" aria-hidden="true" width="56" height="96" viewBox="0 0 56 96" fill="none" stroke="currentColor" stroke-width="2">${d}</svg>`;
  const page = (l: string, c = '') => `<span${c}>${leaf('')}<b>${esc(l)}</b></span>`;
  return `<div class="tgt-page tgt-first"><h2>${esc(t('Work on a document together and keep every version'))}</h2>
    <div class="tgt-pic">${page(t('Your document'))}${way('<path d="M0 48c28 0 28-26 56-26M0 48c28 0 28 26 56 26"/>')}<div>${page(t('Your changes'))}${page(t('Their changes'))}</div>${way('<path d="M0 22c28 0 28 26 56 26M0 74c28 0 28-26 56-26"/>')}${page(t('One new version'), ' class="end"')}</div>
    <p class="tgt-line">${esc(folders ? t('Choose any folder on this computer. Pick a shared one to work with others.') : t('Here it is kept in this browser, on this device only.'))}</p>
    <div>${NEW(folders)}</div></div>`;
}

async function list() {
  ws = null; merge = null; shown = ''; const my = ++turn, S = store(), all = await S.list(); if (!el || my !== turn) return;
  put(`${top(waiting ? t('Send {name} to a workspace', { name: waiting.name }) : t('Workspaces'), all.length ? NEW(S.folders) : '')}
    ${all.length ? `<div class="tgt-page"><p class="ctr-lead">${esc(t('Every version is kept. Send copies back from anywhere, and bring them together here.'))} ${esc(S.folders ? (onLinux() ? t('Put it on a shared drive to work with others.') : t('A workspace is a folder: put it in OneDrive or on a shared drive to work with others.')) : t('Here it is kept in this browser, on this device only.'))}</p>
    <ul class="tgt-list">${all.map((s, i) => `<li><button class="tgt-space press" data-t="open" data-n="${i}">${I.folder}<span><b dir="auto">${esc(s.name)}</b><small data-about="${i}"></small></span></button><button class="secondary press tgt-x" data-t="forget" data-n="${i}" aria-label="${esc(t('Remove {name} from the list', { name: s.name }))}">${svg('<path d="m6 6 12 12M18 6 6 18"/>')}</button></li>`).join('')}</ul></div>` : first(S.folders)}`);
  /* (a folder on a drive that is away is said on its own line, the others are read all the same) */
  await Promise.all(all.map(async (s, i) => {
    let w = ''; try { const d = (await new Workspace(s, S).load()).docs, n = d.filter(x => x.ends.length > 1).length; const lie = d.length ? 0 : (await S.files?.(s).catch(() => []))?.length ?? 0; w = lie ? tn(lie, '{n} file in the folder, no versions kept yet', '{n} files in the folder, no versions kept yet') : d.length ? tn(d.length, '{n} document', '{n} documents') + (n ? `, ${tn(n, '{n} to bring together', '{n} to bring together')}` : '') : t('Empty'); } catch (e) { w = why(e); }
    const b = el?.querySelector(`[data-about="${i}"]`); if (b && my === turn) b.textContent = w;
  }));
}
async function enter(s: Space) {
  ws = await new Workspace(s, store()).load(); merge = null; shown = ''; inside = null;
  if (waiting) { const f = waiting; waiting = null; await send(f); } else draw();
}

/** What lies in the folder and is not kept here yet, or was changed there since its last version. */
const loose = () => { const w = ws!, mine = new Set(w.docs.flatMap(d => d.versions.map(v => v.file)));
  return (inside ?? []).filter(f => !mine.has(f.name)).map(f => ({ f, of: w.docs.find(d => d.title === f.name) })).filter(x => !x.of || x.f.modified > Math.max(...x.of.versions.map(v => v.at))).sort((a, b) => b.f.modified - a.f.modified); };
const MOST = 60;
function around(): string {
  if (!ws) return ''; const l = inside ? loose() : [], some = ws.docs.length > 0; if (!l.length && some) return '';
  const tile = ({ f, of }: (typeof l)[number]) => `<li><button class="press" data-t="lying" data-name="${esc(f.name)}">${leaf(f.name)}<b dir="auto">${esc(f.name)}</b><small>${esc(of ? t('changed since its last version') : when(f.modified))}</small><em>${esc(of ? t('Keep this version') : t('Keep versions'))}</em></button></li>`;
  const plus = some ? '' : `<li><button class="press tgt-plus" data-t="add">${svg('<path d="M12 5v14M5 12h14"/>')}<b>${esc(t('Add or drop a file'))}</b></button></li>`;
  return `<section class="tgt-around">${ws.space.path ? `<h2>${esc(some ? t('Also in this folder') : t('In this folder'))}</h2>` : ''}${l.length ? `<p>${esc(t('Versions are kept only of the files you choose. The file itself stays as it is.'))}</p>` : inside ? `<p>${esc(t('No files here yet. Files inside its folders are not listed.'))}</p>` : ''}<ul class="tgt-in">${l.slice(0, MOST).map(tile).join('')}${plus}</ul>${l.length > MOST ? `<p>${esc(tn(l.length - MOST, 'And {n} more file: use Add a file.', 'And {n} more files: use Add a file.'))}</p>` : ''}</section>`;
}
/** Reads the folder's list beside what is on screen already: a slow drive holds nothing up. */
async function lookAround() {
  const w = ws, S = store(); if (!w || !S.files) return;
  const l = await S.files(w.space).catch(() => null); if (ws !== w || !l) return; inside = l;
  const x = el?.querySelector('[data-around]'); if (x) x.innerHTML = around();
}

const title = (s: string) => s.replace(/\.[a-z0-9]{1,8}$/i, '');
/** A workspace with nothing kept yet: how it goes, as a picture, and the files that lie there. */
function empty(): string {
  const p = ws!.space.path, no = (n: number) => `<text x="25" y="51">${n}</text>`;
  const part = (pic: string, l: string) => `<li><span>${pic}</span><b>${esc(l)}</b></li>`;
  return `<div class="tgt-page tgt-first"><ol class="tgt-way3">${part(leaf('', no(1)), t('Pick a file'))}${ARROW}${part(`${leaf('')}<svg class="tgt-pen" aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.500" stroke-linejoin="round"><path d="m4 20 1-5L16 4l4 4L9 19z"/></svg>`, t('Change it in any program'))}${ARROW}${part(leaf('', no(1)) + leaf('', no(2)), t('Send it back: both are kept'))}</ol>
    <div data-around>${around()}</div>${p ? `<p class="tgt-where">${esc(t('Folder:'))} <bdi>${esc(plainPath(p))}</bdi></p>` : ''}</div>`;
}
function draw() {
  if (!ws || !el) return; if (merge) return drawMerge();
  const S = store(), d = ws.doc(shown) ?? ws.docs[0]; shown = d?.id ?? '';
  put(`${top(ws.space.name, (ws.space.path ? press('folder', esc(t('Show the folder'))) : '') + press('look', esc(t('Look again'))) + (ws.docs.length ? press('add', esc(t('Add a file')), true) : ''))}
    ${ws.docs.length ? `<div class="tgt-two"><nav aria-label="${esc(t('Documents'))}"><ul class="tgt-docs">${ws.docs.map(x => `<li><button class="press" data-t="doc" data-id="${x.id}"${x.id === shown ? ' aria-current="true"' : ''}>${leaf(x.title)}<span><b dir="auto">${esc(title(x.title))}</b><small>${esc(x.ends.length > 1 ? tn(x.ends.length, '{n} copy to bring together', '{n} copies to bring together') : when(x.versions[x.versions.length - 1].at))}</small></span></button></li>`).join('')}</ul><div data-around>${around()}</div></nav><main>${history(d!)}</main></div>`
    : empty()}`);
  void lookAround();
  if (!S.folders) el.querySelector('[data-t="look"]')?.remove();
}
const HOW: Record<Version['how'], () => string> = { new: () => t('Put in'), sent: () => t('Copy sent'), merged: () => t('Brought together'), back: () => t('Went back') };
/** A document's versions, newest first, each on the line it belongs to: one line while there is one, side by side while
 *  copies are apart. */
function history(d: Doc): string {
  const apart = d.ends.length > 1, l = [...d.versions].reverse(), lane = lanes(d), wide = Math.max(...lane.values()) + 1, num = new Map(d.versions.map((v, i) => [v.id, i + 1]));
  const x = (n: number) => 15 + n * 34, ROW = 84, of = (v: Version) => lane.get(v.id)!, names = [...new Set(d.ends.map(v => v.who || t('someone')))].join(', ');
  /* (the first row is the version that comes next, not there yet: what to do stands where it will be) */
  const line = (from: number, i: number, to: number, j: number, c = '') => { const a = x(from), b = x(to), y = i * ROW + 24, z = j * ROW + 24; return `<path${c} d="M${a} ${y}${a === b ? '' : a > b ? ` V${z - 30} C${a} ${z - 10} ${b} ${z - 24} ${b} ${z}` : ` C${a} ${y + 24} ${b} ${y + 10} ${b} ${y + 34}`} V${z}"/>`; };
  const lines = d.ends.map(v => line(0, 0, of(v), l.indexOf(v) + 1, ' class="next"')).join('') + l.flatMap((v, i) => v.from.flatMap(f => { const j = l.findIndex(o => o.id === f); return j < 0 ? [] : [line(of(v), i + 1, lane.get(f)!, j + 1)]; })).join('');
  const dot = (v: Version, i: number) => { const a = x(of(v)), y = (i + 1) * ROW + 24; return `<g${d.ends.includes(v) ? ' class="end"' : ''}><circle cx="${a}" cy="${y}" r="13"/><text x="${a}" y="${y + 4.500}">${esc([...(v.who || '?')][0].toUpperCase())}</text></g>`; };
  const wideAll = x(wide - 1) + 24, next = t('Version {n}', { n: d.versions.length + 1 });
  return `<div class="tgt-head"><h2 dir="auto">${esc(title(d.title))}</h2></div>
    ${d.twice.map(id => `<p class="tgt-say" role="status">${esc(t('The folder has two different records of version {n}. The one under its own name is used.', { n: num.get(id)! }))}</p>`).join('')}
    <div class="tgt-tree" style="--w:${wideAll}px"><svg aria-hidden="true" width="${wideAll}" height="${(l.length + 1) * ROW}">${lines}<circle class="next" cx="${x(0)}" cy="24" r="13"/>${l.map(dot).join('')}</svg>
    <ol><li class="next"><div><b>${esc(next)}</b><span>${esc(apart ? t('Copies from {names} started from the same version.', { names }) : t('Open it, change it, then send it back.'))}</span></div><div class="tgt-do">${apart ? press('join', `${I.join}<span>${esc(t('Bring together'))}</span>`, true) : press('see', esc(t('Open and change')), true, ` data-id="${d.ends[0].id}"`) + press('sendback', esc(t('Send back')))}</div></li>
    ${l.map(v => `<li><div><b>${esc(t('Version {n}', { n: num.get(v.id)! }))}</b><span>${esc([HOW[v.how](), v.who, when(v.at), sizeText(v.size)].filter(Boolean).join(' · '))}</span></div><div class="tgt-do">${press('see', esc(t('Open')), false, ` data-id="${v.id}"`)}${press('save', esc(t('Save a copy')), false, ` data-id="${v.id}"`)}${!apart && !d.ends.includes(v) ? press('back', esc(t('Go back to this')), false, ` data-id="${v.id}"`) : ''}</div></li>`).join('')}</ol></div>`;
}
/** The line each version is drawn on: a version goes on in the line of the one it came from, a second copy of it beside. */
function lanes(d: Doc): Map<string, number> {
  const lane = new Map<string, number>(), taken = new Map<string, number>(); let most = 0;
  for (const v of d.versions) {
    const from = v.from.filter(f => lane.has(f)), first = from.length > 1 ? Math.min(...from.map(f => lane.get(f)!)) : from.length ? lane.get(from[0])! : 0, k = from[0];
    const n = from.length === 1 && taken.has(k) ? ((most = Math.max(most, 0)), nextFree(d, v, lane, first)) : first; if (k) taken.set(k, 1); lane.set(v.id, n); most = Math.max(most, n);
  }
  return lane;
}
function nextFree(d: Doc, v: Version, lane: Map<string, number>, from: number): number {
  const before = behind(d, v), used = new Set(d.versions.filter(o => o.at <= v.at && o.id !== v.id && !before.has(o.id) && lane.has(o.id)).map(o => lane.get(o.id)!)); let n = from + 1; while (used.has(n)) n++; return n;
}

/** (one that cannot be kept is said, by its name, and does not stop the others) */
async function take(files: globalThis.File[]) { for (const f of files) try { await send({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); } catch (e) { if (files.length < 2) throw e; await failed(`${f.name}: ${why(e)}`); if (!ws) return; } }
/** `to`: the document it is sent back to, when that was chosen already. */
async function send(f: File, to?: string) {
  if (!ws) return; const w = ws, who = await myName(); if (!who) { draw(); return; }
  await w.load(); let doc = w.docs.find(d => d.id === to && extOf(d.title) === extOf(f.name)); const like = w.docs.filter(d => extOf(d.title) === extOf(f.name)), g = await w.guess(f.name, f.bytes);
  const meant = !doc && to ? w.doc(to) : undefined;
  if (meant && !like.length && !(await ask(t('{name} is not the same kind of file as {doc}. Add it as a new document?', { name: f.name, doc: title(meant.title) }), t('Add')))) { draw(); return; }
  if (!doc && like.length) {
    const a = await askForm(t('Send {name}', { name: f.name }), [{ k: 'select', id: 'to', label: t('It is'), value: g?.id ?? '', options: [['', t('A new document')], ...like.map((d): [string, string] => [d.id, t('A copy of {name}', { name: title(d.title) })])] }], t('Send'));
    if (!a) { draw(); return; } doc = w.doc(String(a.to));
  }
  busy(t('Keeping this version…')); const r = await w.send(f.name, f.bytes, who, doc); if (ws !== w) return; shown = r.version.doc; draw(); const now = w.doc(shown)!;
  toast(r.same ? t('This version is already there.') : now.ends.length > 1 ? t('Kept. Another copy changed too: bring them together when you like.') : t('Kept in {name}.', { name: w.space.name }));
}
const busy = (s: string) => put(`<p class="ctr-load" role="status">${esc(s)}</p>`);

/* ---------------------------------------------------------------- bringing copies together */
const JOINED: [keyof Merge['joined'], () => string][] = [['text', () => t('Changes to the text')], ['cells', () => t('Cells')], ['answers', () => t('Answers')], ['comments', () => t('Comments')], ['pages', () => t('Pages')]];
const whoOf = (by: number[]) => by.map(i => merge!.doc.ends[i].who || t('someone')).join(', ');
/** What differs between two texts, marked in the second. */
function marked(was: string, now: string): string {
  const A = was.split(/(\s+)/), B = now.split(/(\s+)/); let s = 0, e = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const mid = B.slice(s, B.length - e).join(''); return !was || !mid.trim() ? esc(now) : `${esc(B.slice(0, s).join(''))}<mark>${esc(mid)}</mark>${esc(B.slice(B.length - e).join(''))}`;
}
const chosen = (c: Clash, p: Picks[string] | undefined) => (p === undefined ? '' : p === 'both' ? t('Both kept') : t('From {name}', { name: whoOf(c.options[p].by) }));
function drawMerge() {
  const { doc, m, picks, at } = merge!, left = m.clashes.filter(c => picks[c.id] === undefined).length, c = m.clashes[at], p = c && picks[c.id], got = JOINED.filter(([k]) => m.joined[k]), most = Math.max(1, ...got.map(([k]) => m.joined[k]!));
  put(`${top(t('Bring together {name}', { name: title(doc.title) }), press('finish', esc(left ? tn(left, '{n} to decide first', '{n} to decide first') : t('Save as a new version')), true, left ? ' disabled' : ''), tn(doc.ends.length, '{n} copy', '{n} copies'))}
    <div class="tgt-two tgt-merge"><nav aria-label="${esc(t('What came together'))}">
      ${m.kind !== 'whole' ? `<section class="tgt-card"><h2>${esc(t('Joined by itself'))}</h2>${got.length ? got.map(([k, l]) => `<div class="tgt-n"><span>${esc(l())}</span><b>${m.joined[k]!.toLocaleString(locale())}</b><i style="width:${Math.round(m.joined[k]! / most * 100)}%"></i></div>`).join('') : `<p>${esc(t('Nothing'))}</p>`}</section>` : ''}
      ${m.left.length ? `<section class="tgt-card tgt-left"><h2>${esc(t('Good to know'))}</h2>${m.left.map(s => `<p>${esc(s)}</p>`).join('')}</section>` : ''}
      ${m.clashes.length ? `<h2>${esc(left ? tn(left, 'You decide: {n} left', 'You decide: {n} left') : t('All decided'))}</h2><ul class="tgt-docs">${m.clashes.map((x, i) => `<li><button class="press" data-t="clash" data-n="${i}"${i === at ? ' aria-current="true"' : ''}><span><b dir="auto">${esc(x.where)}</b><small>${esc(chosen(x, picks[x.id]) || t('{names} differ', { names: x.options.map(o => whoOf(o.by)).join(', ') }))}</small></span>${picks[x.id] === undefined ? '' : I.done}</button></li>`).join('')}</ul>` : ''}</nav>
    <main>${c ? `<div class="tgt-card tgt-ask"><small>${esc(t('{n} of {all}', { n: at + 1, all: m.clashes.length }))}</small><h2 dir="auto">${esc(c.where)}</h2>${c.was ? `<p class="tgt-was"><span>${esc(t('Before'))}</span><span dir="auto">${esc(c.was)}</span></p>` : ''}
      <div class="tgt-opts">${c.options.map((o, i) => `<button class="press" data-t="pick" data-n="${i}" aria-pressed="${p === i}"><span class="tgt-who"><b dir="auto">${esc(whoOf(o.by))}</b><small>${esc(when(doc.ends[o.by[0]].at))}</small></span><span class="tgt-text" dir="auto">${o.gone ? `<em>${esc(t('Taken out'))}</em>` : marked(c.was, o.text)}</span><span class="tgt-use">${p === i ? I.done : ''}${esc(p === i ? t('Chosen') : t('Use this'))}</span></button>`).join('')}</div>
      <div class="tgt-do">${c.both ? press('pick', esc(t('Keep both')), false, ` data-n="both" aria-pressed="${p === 'both'}"`) : ''}${at > 0 ? press('clash', esc(t('Previous')), false, ` data-n="${at - 1}"`) : ''}${at < m.clashes.length - 1 ? press('clash', esc(t('Next')), false, ` data-n="${at + 1}"`) : ''}</div></div>`
    : `<p class="ctr-none">${esc(t('Nothing to decide: the copies changed different things.'))}</p>`}</main></div>`);
}

async function click(e: Event) {
  const b = (e.target as Element).closest<HTMLElement>('[data-t]'); if (!b || b.hasAttribute('disabled')) return; const k = b.dataset.t!, n = Number(b.dataset.n), S = store();
  if (k === 'up') return up();
  if (k === 'new') { const name = S.folders ? '' : (await askText(t('Name of the workspace')))?.trim().slice(0, 80); if (name === undefined || (!S.folders && !name)) return; const s = await S.make(name ?? ''); if (s) await enter(s); return; }
  if (!ws) {
    const s = (await S.list())[n]; if (!s) return;
    if (k === 'open') return enter(s);
    if (k === 'forget' && await ask(S.folders ? t('Remove {name} from the list? The folder and its files stay.', { name: s.name }) : t('Delete {name} and every version in it from this device?', { name: s.name }), S.folders ? t('Remove') : t('Delete'))) { await S.forget(s); await list(); }
    return;
  }
  const d = ws.doc(shown), v = d?.versions.find(x => x.id === b.dataset.id);
  if (k === 'folder') return showInFolder(ws.space.path!);
  if (k === 'look') { await ws.load(); return draw(); }
  if (k === 'lying') { const w = ws, name = b.dataset.name!; busy(t('Keeping this version…')); const bytes = await S.read(w.space, name); if (ws === w) await send({ name, bytes }); return; }
  if (k === 'add' || k === 'sendback') {
    const back = k === 'sendback' ? d?.id : undefined; let f: File | null = null;
    const open = await O.openList();
    if (open.length) {
      /* (sent back: the open file of the same kind, by its name first; never one of another kind unless it is picked) */
      const like = back ? open.filter(o => extOf(o.name) === extOf(d!.title)) : open, best = like.find(o => back && o.name === d!.title) ?? like[0];
      const a = await askForm(back ? t('Send back') : t('Add a file'), [{ k: 'select', id: 'which', label: t('Which file'), value: best?.id ?? 'pick', options: [...open.map((o): [string, string] => [o.id, o.name]), ['pick', t('Choose files')]] }], t('Next')); if (!a) return;
      if (a.which !== 'pick') { f = await O.openFile(String(a.which)); if (!f) return; }
    }
    if (f) return send(f, back); const l = await chooseFiles('', !back); if (!back) return take(l); if (l[0]) await send({ name: l[0].name, bytes: new Uint8Array(await l[0].arrayBuffer()) }, back); return;
  }
  if (k === 'doc') { shown = b.dataset.id!; draw(); el?.querySelector<HTMLElement>('main h2')?.scrollIntoView({ block: 'nearest' }); return; }
  if (k === 'join' && d) { busy(t('Comparing the copies…')); const w = ws, m = await w.merging(d); if (ws !== w) return; merge = { doc: d, m, picks: {}, at: 0 }; draw(); return; }
  if (k === 'see' && v) { const bytes = await ws.read(v), name = v.title; close(); const A = await import('../app/actions'); await A.openFiles([{ name, bytes }]); return; }
  if (k === 'save' && v) { const w = await keepFile(v.title, await ws.read(v), 'application/octet-stream'); if (w) toast(w === 'download' ? t('Saved to your downloads.') : t('Saved to {path}.', { path: plainPath(w) })); return; }
  if (k === 'back' && d && v) { const who = await myName(); if (!who || !(await ask(t('Make this version the current one again? The later ones stay in the history.'), t('Go back to this')))) return; await ws.back(d, v, who); return draw(); }
  if (!merge) return;
  if (k === 'clash') { merge.at = n; return drawMerge(); }
  if (k === 'pick') { const c = merge.m.clashes[merge.at]; merge.picks[c.id] = b.dataset.n === 'both' ? 'both' : n; drawMerge(); el?.querySelector<HTMLElement>('[data-t="pick"][aria-pressed="true"]')?.focus(); return; }
  if (k === 'finish') {
    const who = await myName(); if (!who || !merge) return; const g = merge; busy(t('Putting the copies together…'));
    const w = ws; await w.together(g.doc, g.m, g.picks, who); toast(t('Brought together. The copies stay in the history.')); if (ws !== w) return; merge = null; draw();
  }
}
