/* Your files' History window: a document's versions in date order, what changed at each step (the numbers that moved
   first), and the other documents from the same sender as a timeline. Links between versions can be made or broken by
   hand. Built on library/lineage.ts; the words come from the index, nothing is read again. */
import { plainPath } from '../core/paths';
import { esc, toast } from '../app/dom';
import { t, tn, locale } from '../i18n/i18n';
import { lineageOf, changes, markVersion, whenOf, partyMatch, type LDoc, type Change } from './lineage';
import type { Filed } from './files';

/** At most this many files are read to find a document's history (the same kind first, then the newest). */
const MOST_READ = 120;

type HDoc = LDoc & { f: Filed };

/** From one to the other: it points the way the words run. */
const TO = '<i class="dirarrow lg-to">→</i>';
const svg = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const dateOf = (d: LDoc) => new Date(whenOf(d)).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' });

/** The files that could be in a document's history, with their words (lines kept, for comparing line by line). */
async function candidates(me: Filed, all: Filed[]): Promise<HDoc[]> {
  const who = me.s.facts.party;
  /* (the same sender, or the same kind of file: a version may have its sender read another way) */
  const same = (f: Filed) => f === me || f.s.cat === me.s.cat || (who ? partyMatch(who, f.s.facts.party) : false);
  /* (the same kind first: those can be versions; then the newest) */
  const pick = all.filter(same).sort((a, b) => Number(b.s.cat === me.s.cat) - Number(a.s.cat === me.s.cat) || b.when - a.when).slice(0, MOST_READ);
  if (!pick.includes(me)) pick.unshift(me);
  const F = await import('../search/folders'), words = await F.filesWords(pick.map(f => f.e.path));
  return pick.map(f => ({
    f, path: f.e.path, name: f.e.name, cat: f.s.cat, party: f.s.facts.party, date: f.s.facts.date, modified: f.e.modified,
    text: (words.get(f.e.path)?.units ?? []).map(u => u.text).join('\n').slice(0, 100_000),
  }));
}

/** A change as shown: a line changed (was struck through, now beside it, the moved numbers on their own), added or
 *  taken out. */
function changeHtml(c: Change): string {
  if (c.kind === 'added') return `<li class="lg-add"><span class="lg-sign" aria-label="${esc(t('Added'))}">+</span><span dir="auto">${esc(c.to ?? '')}</span></li>`;
  if (c.kind === 'removed') return `<li class="lg-del"><span class="lg-sign" aria-label="${esc(t('Taken out'))}">−</span><s dir="auto">${esc(c.from ?? '')}</s></li>`;
  return `<li class="lg-chg"><span class="lg-sign" aria-label="${esc(t('Changed'))}">~</span><span>${c.nums?.length ? `<span class="lg-nums">${c.nums.map(([a, b]) => `<b class="lg-num"><s>${esc(a)}</s> ${TO} ${esc(b)}</b>`).join('')}</span>` : ''}<s class="lg-was" dir="auto">${esc(c.from ?? '')}</s><span class="lg-now" dir="auto">${esc(c.to ?? '')}</span></span></li>`;
}

/** The name a kept copy opens under: its file's, with the day it was kept as 2026-12-21 (a day written 12/21/2026 has
 *  signs no file name can have, so Save as could not keep it). */
export function keptName(name: string, at: number): string {
  const d = new Date(at), two = (n: number) => String(n).padStart(2, '0');
  return name.replace(/(\.[^.]+)?$/, ext => ` (${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())})${ext}`);
}

/** Shows a file's history. `open` opens a file; `again` redraws Your files after a link was changed. */
export async function showHistory(me: Filed, all: Filed[], open: (path: string) => void) {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog lg" role="dialog" aria-modal="true" aria-label="${esc(t('History of {name}', { name: me.e.name }))}"><p class="hint" role="status">${esc(t('Reading the documents…'))}</p></div>`;
  document.body.append(wrap);
  const box = wrap.querySelector<HTMLElement>('.lg')!;
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  let docs: HDoc[];
  try { docs = await candidates(me, all); } catch (e) { close(); toast(String((e as Error)?.message ?? e), 'bad'); return; }
  const meDoc = docs.find(d => d.f === me)!;
  /* the versions PDFBrick kept before saving over this file (kept.rs): put back, or opened to look at */
  type Kept = { id: string; path: string; at: number; size: number };
  /* (copies that could not be looked up are never shown as none) */
  let unread = '';
  const keptOf = async (): Promise<Kept[]> => { unread = ''; if (!('__TAURI_INTERNALS__' in window)) return []; try { const { invoke } = await import('@tauri-apps/api/core'); return await invoke<Kept[]>('kept_list', { path: me.e.path }); } catch (e) { unread = String((e as Error)?.message ?? e); return []; } };
  let kept = await keptOf();
  const kb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  /* (two kept in one minute are told apart by their seconds) */
  const how = { short: new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }), medium: new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'medium' }) };
  const at = (ms: number, timeStyle: 'short' | 'medium') => how[timeStyle].format(ms);
  let perMinute = new Map<string, number>(), counted: Kept[] | null = null;
  const when = (ms: number) => {
    if (counted !== kept) { counted = kept; perMinute = new Map(); for (const k of kept) { const m = at(k.at, 'short'); perMinute.set(m, (perMinute.get(m) ?? 0) + 1); } }
    const m = at(ms, 'short'); return (perMinute.get(m) ?? 0) > 1 ? at(ms, 'medium') : m;
  };

  const draw = () => {
    const { versions, family } = lineageOf(meDoc, docs);
    /* each step from one version to the next, newest step first */
    const steps = versions.slice(1).map((v, i) => ({ was: versions[i], now: v, c: changes(versions[i].text, v.text) })).reverse();
    /* the numbers that moved, money first, a document's own dates left out (they move in every version) */
    const moved = steps.flatMap(s => s.c.flatMap(c => c.nums ?? []).filter(([a]) => !/^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(a)).map(n => ({ n, s }))).sort((a, b) => Number(/[$€£¥₹%]/.test(b.n[0])) - Number(/[$€£¥₹%]/.test(a.n[0])));
    const vRow = (v: HDoc) => `<li class="lg-v${v === meDoc ? ' me' : ''}"><span class="lg-dot" aria-hidden="true"></span><span class="lg-when">${esc(dateOf(v))}</span><span class="lg-name" title="${esc(plainPath(v.path))}">${esc(v.name)}</span>
        <button class="lnk" data-lg="open" data-p="${esc(v.path)}">${esc(t('Open'))}</button>${v === meDoc ? '' : `<button class="iconbtn" data-lg="no" data-p="${esc(v.path)}" aria-label="${esc(t('{name} is not a version of this', { name: v.name }))}" title="${esc(t('Not a version'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`}</li>`;
    const says = (d: HDoc) => d.text.split('\n').map(l => l.trim()).find(l => /\d/.test(l) && l.length > 8 && l.length < 200) ?? '';
    box.innerHTML = `<header class="lg-head"><h2>${esc(t('History'))}</h2><span class="hint">${esc(me.e.name)}</span><span class="spacer"></span><button class="iconbtn press" data-lg="x" aria-label="${esc(t('Close'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
      <div class="lg-body">
        <section aria-label="${esc(t('Versions'))}"><h3>${svg('<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7M8.3 7l7.4 4M8.3 17l7.4-4"/>')} ${esc(tn(versions.length, '{n} version', '{n} versions'))}</h3>
          <ol class="lg-versions">${versions.map(vRow).join('')}</ol>
          ${versions.length < 2 ? `<p class="hint">${esc(family.length ? t('No other version found. Link one from the list below if PDFBrick missed it.') : t('No other version found.'))}</p>` : ''}
          ${moved.length ? `<div class="lg-moved"><h4>${esc(t('Numbers that changed'))}</h4>${moved.slice(0, 12).map(({ n, s }) => `<span class="lg-num"><s>${esc(n[0])}</s> ${TO} <b>${esc(n[1])}</b><small>${esc(dateOf(s.now))}</small></span>`).join('')}</div>` : ''}
          ${steps.map(s => `<details class="lg-step"${s === steps[0] ? ' open' : ''}><summary><span>${esc(dateOf(s.was))} ${TO} ${esc(dateOf(s.now))}</span><small>${esc(s.now.name)}</small><span class="lg-count">${esc(s.c.length ? tn(s.c.length, '{n} change', '{n} changes') : t('No change in the words'))}</span></summary>
            <ul class="lg-changes">${s.c.map(changeHtml).join('')}</ul></details>`).join('')}
        </section>
        ${family.length ? `<section aria-label="${esc(t('Also from this sender'))}"><h3>${svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>')} ${esc(t('Also from {who}', { who: [me.s.facts.party ?? '', ...family.map(d => d.party ?? '')].filter(Boolean).sort((a, b) => a.length - b.length)[0] ?? '' }))}</h3>
          <ol class="lg-family">${family.map(d => `<li><span class="lg-when">${esc(dateOf(d))}</span><span class="lg-name" title="${esc(plainPath(d.path))}">${esc(d.name)}<small>${esc(says(d))}</small></span>
            <button class="lnk" data-lg="open" data-p="${esc(d.path)}">${esc(t('Open'))}</button><button class="lnk" data-lg="yes" data-p="${esc(d.path)}" title="${esc(t('Show it as a version of this document'))}">${esc(t('Is a version'))}</button></li>`).join('')}</ol></section>` : ''}
        ${unread ? `<section aria-label="${esc(t('Kept copies'))}"><h3>${esc(t('Kept copies'))}</h3><p class="hint" role="alert">${esc(t('The list of kept copies could not be read, so earlier versions of this file are not shown here: {reason}', { reason: unread }))}</p></section>` : ''}
        ${kept.length ? `<section aria-label="${esc(t('Kept copies'))}"><h3>${svg('<path d="M4 7h16v13H4z"/><path d="M8 7V4h8v3M9 12h6"/>')} ${esc(tn(kept.length, '{n} kept copy', '{n} kept copies'))}</h3>
          <p class="hint">${esc(t('Before PDFBrick saves over this file, it keeps the version that was there. Put one back, or open it to look.'))} <button class="lnk" data-lg="kgone">${esc(t('Remove them'))}</button></p>
          <ol class="lg-family lg-kept">${kept.map(k => `<li><span class="lg-when">${esc(when(k.at))}</span><span class="lg-name">${esc(kb(k.size))}</span>
            <button class="lnk" data-lg="kopen" data-p="${esc(k.id)}">${esc(t('Open'))}</button><button class="lnk" data-lg="kback" data-p="${esc(k.id)}">${esc(t('Put back'))}</button></li>`).join('')}</ol></section>` : ''}
      </div>`;
    box.querySelector<HTMLElement>('[data-lg="x"]')?.focus();
  };
  draw();
  wrap.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lg]');
    if (!b) { if (e.target === wrap) close(); return; }
    const p = b.dataset.p ?? '';
    if (b.dataset.lg === 'x') { close(); return; }
    if (b.dataset.lg === 'open') { close(); open(p); return; }
    if (b.dataset.lg === 'kgone') {
      const { ask } = await import('../app/form');
      if (!await ask(t('Remove the kept copies of {name}? The file itself stays as it is. This cannot be undone.', { name: me.e.name }), t('Remove'))) return;
      try { await (await import('@tauri-apps/api/core')).invoke('kept_forget', { path: me.e.path }); toast(t('Kept copies removed.'), 'ok'); }
      catch (err) { toast(String((err as Error)?.message ?? err), 'bad'); }
      kept = await keptOf(); draw();
      return;
    }
    if (b.dataset.lg === 'kopen' || b.dataset.lg === 'kback') {
      const k = kept.find(x => x.id === p); if (!k) return;
      const { invoke } = await import('@tauri-apps/api/core');
      if (b.dataset.lg === 'kopen') {
        try {
          const bytes = new Uint8Array(await invoke<ArrayBuffer>('kept_read', { id: k.id }));
          /* (clicked twice, or closed meanwhile: opened once, or not at all) */
          if (!wrap.isConnected) return;
          close(); await (await import('../app/actions')).openFiles([{ name: keptName(me.e.name, k.at), bytes, copyOf: me.e.path }]);
        } catch (err) { toast(String((err as Error)?.message ?? err), 'bad'); }
        return;
      }
      const { ask } = await import('../app/form');
      if (!await ask(t('Put back the version of {name} kept on {date}? The version there now is kept too, so this can be taken back.', { name: me.e.name, date: when(k.at) }), t('Put back'))) return;
      try { await invoke<string>('kept_restore', { id: k.id }); await (await import('../app/actions')).wasPutBack(me.e.path); toast(t('{name} is back as it was on {date}.', { name: me.e.name, date: when(k.at) }), 'ok'); kept = await keptOf(); draw(); }
      catch (err) { toast(String((err as Error)?.message ?? err), 'bad'); }
      return;
    }
    if (b.dataset.lg === 'yes' || b.dataset.lg === 'no') { markVersion(me.e.path, p, b.dataset.lg === 'yes'); draw(); }
  });
}
