// Inspect: PDF Detective (what is inside a file), Smart compare (what changed between two
// files or two versions), Compare files (line by line, up to six), Packets (capture headers), Time Machine (every version
// of the open file, restorable) and Imports (each imported file's passport: what came in and what was left out).
import { state, controller, renderer, refresh } from '../app/state';
import { esc, $, toast, download } from '../app/dom';
import { investigate, type Section } from '../inspect/detective';
import { words, diffWords, alignPages, type Part } from '../inspect/diff';
import { t, tn, currentLang, timeOfDay, dateTime } from '../i18n/i18n';

type Tab = 'detective' | 'preflight' | 'fonts' | 'structure' | 'size' | 'compare' | 'files' | 'packets' | 'history' | 'imports' | 'sources' | 'check' | 'twin' | 'collect' | 'across' | 'fusion' | 'simulator';
let tab: Tab = 'detective';
let root: HTMLElement;
let compareSrc: { a: { name: string; bytes: Uint8Array } | null; b: { name: string; bytes: Uint8Array } | null } = { a: null, b: null };

const ICON: Record<string, string> = { ok: '<path d="m5 12 5 5 9-10"/>', note: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16v.5"/>', warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>' };

export function mountInspect(el: HTMLElement) {
  root = el;
  el.innerHTML = `<div class="tabs" role="tablist" aria-label="${esc(t('Inspect'))}">
      <span class="tabgroup" aria-hidden="true">${esc(t('Check'))}</span><button role="tab" data-tab="check">${esc(t('Before sending'))}</button><button role="tab" data-tab="across">${esc(t('Across files'))}</button><button role="tab" data-tab="preflight">${esc(t('Preflight'))}</button><button role="tab" data-tab="detective">${esc(t('PDF Detective'))}</button><button role="tab" data-tab="fonts">${esc(t('Fonts'))}</button><button role="tab" data-tab="structure">${esc(t('Structure'))}</button><button role="tab" data-tab="size">${esc(t('Size'))}</button><span class="tabgroup" aria-hidden="true">${esc(t('Compare'))}</span><button role="tab" data-tab="compare">${esc(t('Smart compare'))}</button><button role="tab" data-tab="files">${esc(t('Compare files'))}</button><button role="tab" data-tab="twin">${esc(t('Side by side'))}</button><button role="tab" data-tab="history">${esc(t('Time Machine'))}</button><span class="tabgroup" aria-hidden="true">${esc(t('Values'))}</span><button role="tab" data-tab="collect">${esc(t('Collect'))}</button><button role="tab" data-tab="fusion">${esc(t('Fusion'))}</button><button role="tab" data-tab="simulator">${esc(t('Simulator'))}</button><button role="tab" data-tab="sources">${esc(t('Sources'))}</button><button role="tab" data-tab="imports">${esc(t('Imports'))}</button><button role="tab" data-tab="packets" data-pack="network">${esc(t('Packets'))}</button></div>
    <div class="inspect"></div>`;
  el.querySelector('.tabs')!.addEventListener('click', e => { const to = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab; if (to) { tab = to; draw(); } });
  draw();
}

/** Opens Smart compare with two sources already chosen (Time Machine uses this). */
/* "Now" is what is on screen: drawings and typing not in the file yet count too */
async function withNow(a: { name: string; bytes: Uint8Array }, docId: string) {
  try { compareWith(a, { name: t('Now'), bytes: await (await import('../draw/commit')).bytesOnScreen(docId) }); }
  catch (e) { toast(t('That did not work: {reason}', { reason: (e as Error).message }), 'bad'); }
}

export function compareWith(a: { name: string; bytes: Uint8Array }, b: { name: string; bytes: Uint8Array }) {
  compareSrc = { a, b }; tab = 'compare';
  state.workspace = 'inspect'; refresh('chrome', 'workspace');
}

function draw() {
  if (tab === 'packets' && state.prefs.packNetwork !== 'on') { tab = 'detective'; toast(t('Packets is part of the Network engineering pack, which is off. Settings ▸ Packs for your work turns it on, or open a capture file.')); }
  root.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  /* (the chosen tab in view: the row scrolls when the window is narrow) */
  root.querySelector<HTMLElement>('.tabs [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const body = $('.inspect', root)!;
  if (tab === 'detective') void detective(body);
  else if (tab === 'compare') compare(body);
  else if (tab === 'fonts') void import('./font-doctor').then(m => m.mountFontDoctor(body, () => tab === 'fonts'));
  else if (tab === 'structure') void import('./structure').then(m => m.mountStructure(body, () => tab === 'structure'));
  else if (tab === 'preflight') void import('./preflight').then(m => m.mountPreflight(body, () => tab === 'preflight'));
  else if (tab === 'size') void import('./size').then(m => m.mountSize(body, () => tab === 'size'));
  else if (tab === 'files') void import('./compare-files').then(m => m.mountFiles(body));
  else if (tab === 'packets') void import('./packets').then(m => m.mountPackets(body));
  else if (tab === 'imports') void import('./imports').then(m => m.mountImports(body));
  else if (tab === 'sources') void import('./sources').then(m => m.mountSources(body));
  else if (tab === 'collect') void import('./collect').then(m => m.mountCollect(body, () => tab === 'collect'));
  else if (tab === 'twin') void import('./twin').then(m => m.mountTwin(body, () => tab === 'twin'));
  else if (tab === 'simulator') void import('./simulate').then(m => m.mountSimulator(body, () => tab === 'simulator'));
  else if (tab === 'fusion') void import('./fusion').then(m => m.mountFusion(body, () => tab === 'fusion'));
  else if (tab === 'across') void import('./across').then(m => m.mountAcross(body, () => tab === 'across'));
  else if (tab === 'check') void import('./check').then(m => m.mountCheck(body, () => tab === 'check'));
  else history(body);
}

// ---------------------------------------------------------------- PDF Detective
async function detective(body: HTMLElement) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('PDF Detective'))}</h1><p>${esc(t('Open a PDF to see what is inside it: scripts, hidden text, layers, attachments, signatures, edits, fonts and pictures.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('Looking through the file…'))}</p>`;
  let sections: Section[];
  try { sections = await investigate(rev.bytes, renderer); }
  catch (e) { body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  const { fingerprints } = await import('../inspect/hash');
  const prints: Record<string, string> = await fingerprints(rev.bytes);
  if (tab !== 'detective') return;
  const worst = sections.flatMap(s => s.findings).some(f => f.level === 'warn') ? 'warn' : sections.flatMap(s => s.findings).some(f => f.level === 'note') ? 'note' : 'ok';
  body.innerHTML = `<div class="dreport">
    <header class="verdict ${worst}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[worst]}</svg><div><h1>${esc(d.name)}</h1>
      <p>${esc(worst === 'warn' ? t('Some things here need a careful look before you trust or share this file.') : worst === 'note' ? t('Nothing alarming. A few things are worth knowing.') : t('Nothing unusual found.'))}</p></div>
      <button class="secondary press" data-save>${esc(t('Save report'))}</button></header>
    <section class="dsec fprint"><h2>${esc(t('File fingerprint'))}</h2>
      <p class="hint">${esc(t('Compare these with the ones a download page or a colleague gives you. If one character differs, the file is not the same.'))}</p>
      <dl>${Object.entries(prints).map(([k, v]) => `<dt>${k}</dt><dd><code>${v}</code><button class="iconbtn press" data-copy="${v}" aria-label="${esc(t('Copy {what}', { what: k }))}" title="${esc(t('Copy'))}"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button></dd>`).join('')}</dl>
      <label class="fcheck">${esc(t('Check a fingerprint'))} <input data-check placeholder="${esc(t('Paste a SHA-256, SHA-1 or MD5 value'))}" spellcheck="false" autocomplete="off"></label><p class="fresult" data-result aria-live="polite"></p></section>
    ${sections.map(s => `<section class="dsec"><h2>${esc(s.title)}</h2>
      ${s.findings.map(f => `<div class="finding ${f.level}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[f.level]}</svg><div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p></div></div>`).join('')}
      ${s.rows?.length ? `<details><summary>${esc(s.id === 'fonts' ? tn(s.rows.length, 'Show {n} font', 'Show {n} fonts') : tn(s.rows.length, 'Show {n} picture', 'Show {n} pictures'))}</summary><table class="dtable"><thead><tr>${s.columns!.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>` : ''}
    </section>`).join('')}</div>`;
  body.querySelectorAll<HTMLElement>('[data-copy]').forEach(b => (b.onclick = () => void navigator.clipboard.writeText(b.dataset.copy!).then(() => toast(t('Copied.')), () => toast(t('The clipboard is not available here.'), 'bad'))));
  const check = body.querySelector<HTMLInputElement>('[data-check]')!, result = body.querySelector<HTMLElement>('[data-result]')!;
  check.oninput = () => {
    const v = check.value.trim().toLowerCase().replace(/^(sha-?256|sha-?1|md5)[:=\s]+/, '').replace(/\s+/g, '');
    const hit = Object.entries(prints).find(([, x]) => x === v);
    result.className = `fresult ${!v ? '' : hit ? 'ok' : 'warn'}`;
    result.textContent = !v ? '' : hit ? t('Matches the {kind} fingerprint. This is the same file.', { kind: hit[0] }) : /^[0-9a-f]{32}$|^[0-9a-f]{40}$|^[0-9a-f]{64}$/.test(v) ? t('Does not match. This file is different from the one that fingerprint belongs to.') : t('That does not look like a SHA-256, SHA-1 or MD5 value.');
  };
  body.querySelector('[data-save]')!.addEventListener('click', () => {
    const txt = [t('PDF Detective report: {name}', { name: d.name }), t('Made by PDFBrick on {when}', { when: new Date().toLocaleString(currentLang()) }), '', `== ${t('File fingerprint')} ==`, ...Object.entries(prints).map(([k, v]) => `    ${k}: ${v}`), '', ...sections.flatMap(s => [`== ${s.title} ==`, ...s.findings.map(f => `[${f.level.toUpperCase()}] ${f.title}\n    ${f.detail}`), ...(s.rows ?? []).map(r => `    ${r.join(' | ')}`), ''])].join('\n');
    download(`${d.name.replace(/\.pdf$/i, '')}-detective.txt`, new TextEncoder().encode(txt), 'text/plain');
  });
}

// ---------------------------------------------------------------- Smart compare
function compare(body: HTMLElement) {
  const docs = controller.list();
  const opt = (sel?: string) => docs.map(d => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  const other = docs.find(d => d.id !== state.activeDoc)?.id;
  /* the file opened first is taken as the original and the later one as changed (round 2, WEBTOOLS-5) */
  const at = (id?: string | null) => docs.findIndex(d => d.id === id);
  const [first, second] = at(other) >= 0 && at(other) < at(state.activeDoc) ? [other, state.activeDoc ?? undefined] : [state.activeDoc ?? undefined, other];
  body.innerHTML = `<div class="cmpbar">
      ${compareSrc.a && compareSrc.b ? `${t('{a} compared with {b}', { a: `<span class="pill">${esc(compareSrc.a.name)}</span>`, b: `<span class="pill">${esc(compareSrc.b.name)}</span>` })} <button class="secondary press" data-reset>${esc(t('Choose other files'))}</button>`
      : docs.length < 2 ? `<p class="hint">${esc(t('Open two PDFs (or use Time Machine to compare with an earlier version of this one).'))}</p>`
      : `<label>${esc(t('Original'))} <select data-a>${opt(first)}</select></label><label>${esc(t('Changed'))} <select data-b>${opt(second)}</select></label><button class="primary press" data-go>${esc(t('Compare'))}</button>`}
    </div><div class="cmpout"></div>`;
  body.querySelector('[data-reset]')?.addEventListener('click', () => { compareSrc = { a: null, b: null }; compare(body); });
  body.querySelector('[data-go]')?.addEventListener('click', () => {
    const a = controller.get((body.querySelector('[data-a]') as HTMLSelectElement).value), b = controller.get((body.querySelector('[data-b]') as HTMLSelectElement).value);
    if (a.id === b.id) { toast(t('Pick two different files.')); return; }
    void runCompare(body, { name: a.name, bytes: controller.current(a.id).bytes }, { name: b.name, bytes: controller.current(b.id).bytes });
  });
  if (compareSrc.a && compareSrc.b) void runCompare(body, compareSrc.a, compareSrc.b);
}

interface PagePair { a: number; b: number; parts: Part[]; changes: number; visual: number }

async function runCompare(body: HTMLElement, A: { name: string; bytes: Uint8Array }, B: { name: string; bytes: Uint8Array }) {
  const out = $('.cmpout', body)!;
  out.innerHTML = `<p class="hint" style="padding:16px">${esc(t('Comparing…'))}</p>`;
  // each file is opened once for both checks; the picture check runs only on matched pages whose words are the same
  // (a page with text changes is already marked), so a long report with many edits is not rendered page by page
  const pairs: PagePair[] = await renderer.withDoc(A.bytes, (ea, da) => renderer.withDoc(B.bytes, async (eb, db) => {
    const texts = async (e: typeof ea, doc: typeof da) => { const tx: string[] = []; for (let i = 0; i < doc.pages.length; i++) tx.push(await e.extractText(doc, [i]).toPromise()); return tx; };
    const wa = (await texts(ea, da)).map(words), wb = (await texts(eb, db)).map(words);
    const list: PagePair[] = alignPages(wa, wb).map(([a, b]) => {
      const parts = diffWords(a >= 0 ? wa[a] : [], b >= 0 ? wb[b] : []);
      return { a, b, parts, changes: parts.filter(p => p.k !== 'same').length, visual: 0 };
    });
    for (const p of list) {
      if (p.a < 0 || p.b < 0 || p.changes) continue;
      const x = await renderer.pixels(ea, da, p.a, 0.5), y = await renderer.pixels(eb, db, p.b, 0.5);
      if (x.width !== y.width || x.height !== y.height) { p.visual = 1; continue; }
      let diff = 0; for (let k = 0; k < x.data.length; k += 16) if (Math.abs(x.data[k] - y.data[k]) + Math.abs(x.data[k + 1] - y.data[k + 1]) + Math.abs(x.data[k + 2] - y.data[k + 2]) > 60) diff++;
      p.visual = diff / (x.data.length / 16);
    }
    return list;
  }));
  const changed = pairs.filter(p => p.changes || p.visual > 0.0005 || p.a < 0 || p.b < 0);
  // how much each page changed, for the strip and the bars: an added or removed page counts as all of it
  const amount = (p: PagePair) => (p.a < 0 || p.b < 0 ? 1 : Math.min(1, p.changes / 20 + p.visual * 8));
  const most = Math.max(0.05, ...pairs.map(amount));
  const strip = pairs.length > 1 ? `<div class="cmpstrip" role="list" aria-label="${esc(t('How much each page changed'))}">${pairs.map((p, i) => `<button role="listitem" data-i="${i}" class="${p.a < 0 ? 'add' : p.b < 0 ? 'del' : ''}" title="${esc(p.a < 0 ? t('Added page {n}', { n: p.b + 1 }) : p.b < 0 ? t('Removed page {n}', { n: p.a + 1 }) : p.changes ? tn(p.changes, 'Page {page}: {n} text change', 'Page {page}: {n} text changes', { page: p.a + 1 }) : p.visual > 0.0005 ? t('Page {page}: looks different', { page: p.a + 1 }) : t('Page {page}: same', { page: p.a + 1 }))}"><i style="height:${amount(p) ? Math.max(8, (amount(p) / most) * 100) : 0}%"></i></button>`).join('')}</div>` : '';
  out.innerHTML = `${strip}<div class="cmpgrid"><nav class="cmplist" aria-label="${esc(t('Pages'))}">${pairs.map((p, i) => `<button data-i="${i}" class="${p.changes || p.visual > 0.0005 || p.a < 0 || p.b < 0 ? 'chg' : ''}">${p.a < 0 ? t('<b>Added</b> page {n}', { n: p.b + 1 }) : p.b < 0 ? t('<b>Removed</b> page {n}', { n: p.a + 1 }) : p.a !== p.b ? esc(t('Page {a} → {b}', { a: p.a + 1, b: p.b + 1 })) : esc(t('Page {n}', { n: p.a + 1 }))}<small>${p.a < 0 || p.b < 0 ? '' : esc(p.changes ? tn(p.changes, '{n} text change', '{n} text changes') : p.visual > 0.0005 ? t('Looks different') : t('Same'))}</small>${amount(p) ? `<span class="cmpamt"><i style="width:${(amount(p) / most) * 100}%"></i></span>` : ''}</button>`).join('')}</nav>
    <div class="cmpview"><p class="hint">${esc(changed.length ? tn(pairs.length, '{changed} of {n} page differs. Pick a page.', '{changed} of {n} pages differ. Pick a page.', { changed: changed.length }) : t('No differences found in text or appearance.'))}</p></div></div>`;
  const view = $('.cmpview', out)!;
  const show = async (i: number) => {
    const p = pairs[i];
    out.querySelectorAll('.cmplist button').forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
    out.querySelectorAll('.cmpstrip button').forEach((b, k) => b.classList.toggle('on', k === i));
    const img = async (bytes: Uint8Array, page: number, other?: { bytes: Uint8Array; page: number }) => renderer.withDoc(bytes, async (e, doc) => {
      const px = await renderer.pixels(e, doc, page, 1);
      const c = new OffscreenCanvas(px.width, px.height), g = c.getContext('2d')!;
      const data = new Uint8ClampedArray(px.data);
      if (other) await renderer.withDoc(other.bytes, async (e2, d2) => {
        const q = await renderer.pixels(e2, d2, other.page, 1);
        if (q.width !== px.width || q.height !== px.height) return;
        // tint changed pixels so the eye finds them
        for (let k = 0; k < data.length; k += 4) if (Math.abs(data[k] - q.data[k]) + Math.abs(data[k + 1] - q.data[k + 1]) + Math.abs(data[k + 2] - q.data[k + 2]) > 60) { data[k] = 255; data[k + 1] = Math.round(data[k + 1] * 0.35); data[k + 2] = Math.round(data[k + 2] * 0.35); }
      });
      g.putImageData(new ImageData(data, px.width, px.height), 0, 0);
      return keepUrl(URL.createObjectURL(await c.convertToBlob({ type: 'image/png' })), 'cmp');
    });
    freeUrls('cmp');
    const ua = p.a >= 0 ? await img(A.bytes, p.a) : '', ub = p.b >= 0 ? await img(B.bytes, p.b, p.a >= 0 ? { bytes: A.bytes, page: p.a } : undefined) : '';
    view.innerHTML = `<div class="sides"><figure><figcaption>${esc(A.name)} · ${esc(p.a >= 0 ? t('page {n}', { n: p.a + 1 }) : t('(no page)'))}</figcaption>${ua ? `<img src="${ua}" alt="">` : `<div class="nopage">${esc(t('Not in this file'))}</div>`}</figure>
      <figure><figcaption>${esc(B.name)} · ${esc(p.b >= 0 ? t('page {n}', { n: p.b + 1 }) : t('(no page)'))} <span class="hint">${esc(t('changes in red'))}</span></figcaption>${ub ? `<img src="${ub}" alt="">` : `<div class="nopage">${esc(t('Not in this file'))}</div>`}</figure></div>
      <div class="textdiff" aria-label="${esc(t('Text changes'))}">${p.parts.length ? p.parts.map(x => x.k === 'same' ? `<span>${esc(x.s.length > 300 ? x.s.slice(0, 120) + ' … ' + x.s.slice(-120) : x.s)}</span>` : `<${x.k === 'add' ? 'ins' : 'del'}>${esc(x.s)}</${x.k === 'add' ? 'ins' : 'del'}>`).join(' ') : `<span class="hint">${esc(t('No text on this page.'))}</span>`}</div>`;
  };
  for (const el of out.querySelectorAll('.cmplist, .cmpstrip')) el.addEventListener('click', e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i != null) void show(Number(i)); });
  const first = pairs.findIndex(p => p.changes || p.visual > 0.0005 || p.a < 0 || p.b < 0);
  if (first >= 0) void show(first);
}

// ---------------------------------------------------------------- Time Machine
function history(body: HTMLElement) {
  freeUrls('thumb');
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Time Machine'))}</h1><p>${esc(t('Open a PDF. Every change you make is kept as a version you can look at, compare or go back to.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), cur = controller.current(d.id);
  const revs = [...d.revisions].reverse();
  body.innerHTML = `<div class="timeline"><p class="hint">${esc(t('Versions are kept while the file is open (up to 30). Going back keeps the newer versions, so you can change your mind.'))}</p>
    <ol>${revs.map(r => `<li class="${r.id === cur.id ? 'now' : ''}"><img data-thumb="${r.id}" alt=""><div><b>${esc(r.label)}</b><small>${timeOfDay(r.at)} · ${esc(tn(r.pageCount, '{n} page', '{n} pages'))} · ${Math.max(1, Math.round(r.bytes.length / 1024))} KB${r.id === d.savedRevisionId ? ` · ${esc(t('saved'))}` : ''}</small></div>
      ${r.id === cur.id ? `<span class="pill">${esc(t('Now'))}</span>` : `<button class="secondary press" data-cmp="${r.id}">${esc(t('Compare with now'))}</button><button class="primary press" data-restore="${r.id}">${esc(t('Go back to this'))}</button>`}</li>`).join('')}</ol></div>`;
  body.onclick = e => {
    const el = e.target as HTMLElement;
    const restore = el.closest<HTMLElement>('[data-restore]')?.dataset.restore, cmp = el.closest<HTMLElement>('[data-cmp]')?.dataset.cmp;
    if (restore) void (async () => {
      const office = !!(await (await import('../app/actions')).officeKindOf(d.id));
      if (!(await (await import('../draw/commit')).goToVersion(d.id, Number(restore), office))) return;
      toast(t('Went back to that version. Newer versions are still in the list.'));
      if (body.isConnected && state.activeDoc === d.id) history(body);
    })().catch(err => toast((err as Error).message, 'bad'));
    if (cmp) { const r = d.revisions.find(x => x.id === Number(cmp))!; void withNow({ name: `${r.label} (${timeOfDay(r.at)})`, bytes: r.bytes }, d.id); }
  };
  /* (a very large file's first version is let go to save memory; what is first then is not the file as opened) */
  if (d.revisions[0].id === d.openedRevisionId) void savedVersions(body, d.revisions[0].bytes, d.name, d.savedRevisionId !== d.openedRevisionId);
  else body.querySelector('.timeline')?.insertAdjacentHTML('beforeend', `<p class="hint">${esc(t('This file is large, so the version you opened is no longer kept, and saves inside it are not listed.'))}</p>`);
  // small first-page pictures for each version
  void (async () => {
    for (const r of revs) {
      const el = body.querySelector<HTMLImageElement>(`[data-thumb="${r.id}"]`);
      if (!el) return;
      const blob = await thumbOf(r.bytes).catch(() => null);
      if (!el.isConnected) return;   /* Time Machine was left: the rest are not drawn */
      const url = blob ? keepUrl(URL.createObjectURL(blob), 'thumb') : '';
      if (url) el.src = url;
    }
  })();
}

/* the versions saved inside the file itself (each save added to the end, as Acrobat and signing do): the file cut
   where each save ends is that version, as it was then. Looked at, compared or opened as a copy; never changed. */
async function savedVersions(body: HTMLElement, bytes: Uint8Array, name: string, savedSince: boolean) {
  const { scanFile, savedAt } = await import('../inspect/structure-scan');
  let ends: number[] = [];
  try { ends = scanFile(bytes).versions; } catch { return; }
  const box = body.querySelector('.timeline');
  if (!ends.length || !box) return;
  const all = [...ends, bytes.length], stem = name.replace(/\.pdf$/i, '');
  const when = (i: number) => { const at = savedAt(bytes, i ? all[i - 1] : 0, all[i]); return at ? dateTime(at) : ''; };
  const sec = document.createElement('section');
  sec.className = 'saved';
  sec.innerHTML = `<h2>${esc(t('Saved inside the file'))}</h2><p class="hint">${esc(savedSince ? t('Earlier saves were inside this PDF when you opened it. The file you saved from here no longer has them: open one as a copy to keep it.') : t('Earlier saves were inside this PDF when you opened it, as they were then.'))}</p>
    <ol>${all.map((end, i) => `<li class="${i === all.length - 1 ? 'now' : ''}"><img data-vthumb="${i}" alt=""><div><b>${esc(t('Save {n}', { n: i + 1 }))}</b><small>${[when(i), `${Math.max(1, Math.round(end / 1024))} KB`].filter(Boolean).map(esc).join(' · ')}</small></div>
      ${i === all.length - 1 ? `<span class="pill">${esc(t('As opened'))}</span>` : `<button class="secondary press" data-vcmp="${i}">${esc(t('Compare with now'))}</button><button class="secondary press" data-vopen="${i}">${esc(t('Open as a copy'))}</button>`}</li>`).join('')}</ol>`;
  box.append(sec);
  const cut = (i: number) => bytes.slice(0, all[i]);
  sec.addEventListener('click', async e => {
    const el = e.target as HTMLElement, c = el.closest<HTMLElement>('[data-vcmp]')?.dataset.vcmp, o = el.closest<HTMLElement>('[data-vopen]')?.dataset.vopen;
    if (c != null) await withNow({ name: t('Save {n}', { n: +c + 1 }), bytes: cut(+c) }, state.activeDoc!);
    if (o != null) { const { openFiles } = await import('../app/actions'); await openFiles([{ name: `${stem} (${t('save {n}', { n: +o + 1 })}).pdf`, bytes: cut(+o) }]); }
  });
  for (let i = 0; i < all.length; i++) {
    const el = sec.querySelector<HTMLImageElement>(`[data-vthumb="${i}"]`);
    const blob = await thumbOf(i === all.length - 1 ? bytes : cut(i)).catch(() => null);
    if (!el?.isConnected) return;
    if (blob) el.src = keepUrl(URL.createObjectURL(blob), 'thumb');
    else { el.closest('li')?.querySelectorAll('button').forEach(b => b.remove()); el.replaceWith(Object.assign(document.createElement('span'), { className: 'pill off', textContent: t('Does not open') })); }
  }
}

// a version's little picture is made once and kept with its bytes, so coming back to Time Machine does not
// open every version in the page renderer again
const thumbs = new WeakMap<Uint8Array, Promise<Blob>>();
function thumbOf(bytes: Uint8Array): Promise<Blob> {
  let p = thumbs.get(bytes);
  if (!p) {
    p = renderer.withDoc(bytes, async (e, doc) => {
      const px = await renderer.pixels(e, doc, 0, 0.18);
      const c = new OffscreenCanvas(px.width, px.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      return c.convertToBlob({ type: 'image/png' });
    });
    thumbs.set(bytes, p); p.catch(() => thumbs.delete(bytes));
  }
  return p;
}

/** The toolbox's "Compare two PDFs" opens this tab. */
export function openTab(to: Tab) { tab = to; state.workspace = 'inspect'; refresh('chrome', 'workspace'); }

/** Opens Inspect ▸ Imports (from a toast or the status line). */
export function showSources() { tab = 'sources'; state.workspace = 'inspect'; refresh('chrome', 'workspace'); }
/** Inspect at one of its tabs. */
export function showTab(to: string) { tab = to as Tab; state.workspace = 'inspect'; state.atStart = false; refresh('chrome', 'workspace'); }

/** Inspect ▸ Before sending, for the open document (its tests failed at Print, Share or Save as). */
export function showCheck() {
  tab = 'check'; state.workspace = 'inspect'; state.atStart = false; refresh('chrome', 'workspace');
}

/** Inspect ▸ Collect, from the start screen (it gathers from files open or added there, so none needs to be open). */
export function showCollect() {
  tab = 'collect'; state.workspace = 'inspect'; state.atStart = false; refresh('chrome', 'workspace');
}

export function showImports(pid?: string) {
  tab = 'imports'; state.workspace = 'inspect'; refresh('chrome', 'workspace');
  // the passport asked for is brought into view and marked for a moment
  if (pid) requestAnimationFrame(() => { const el = document.querySelector<HTMLElement>(`.pp[data-pid="${pid}"]`); if (!el) return; el.scrollIntoView({ block: 'nearest' }); el.classList.add('pp-hit'); setTimeout(() => el.classList.remove('pp-hit'), 1600); });
}

// page pictures are blob URLs: each set is let go when it is replaced, so comparing many pages does not pile them up
const urls = { cmp: [] as string[], thumb: [] as string[] };
function keepUrl(u: string, set: keyof typeof urls) { urls[set].push(u); return u; }
function freeUrls(set: keyof typeof urls) { urls[set].splice(0).forEach(u => URL.revokeObjectURL(u)); }
