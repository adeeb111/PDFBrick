// MindBot's part of Ask's Memory window (memory-ui.ts), in the trial: what MindBot keeps and learns, from MindBot
// itself (bot.mind(), memory(), mode(), machine(), curriculum(), sources()). Ported from MindBot's own Memory and
// Academy screens (site/mind-view.ts at the pinned commit) into Ask's window, not as screens of their own: this device,
// the map, what you told it (correct or forget each), taught answers, your words, a journal by day (what it learned
// today first), storage, the curriculum with "Study a little now", and the files it read or forgot.
// Shown only when MindBot has been used on this PC; opening Memory does not start it otherwise.
import type { Mind, MindFact } from 'mindbot';
import { esc } from '../app/dom';
import { en, enN } from '../agent/en';
import type { MindView } from './bridge';

const PART: Record<string, string> = { said: 'Facts', answers: 'Taught answers', glossary: 'Your words', thread: 'Chat', lessons: 'Lessons', flows: 'Steps', pins: 'Pinned', life: 'Notes', used: 'Opened answers' };
const factLine = (f: Pick<MindFact, 's' | 'rel' | 'o' | 'negated' | 'label'>) => f.label ?? `${f.s === 'you' ? 'Your' : `${f.s}'s`} ${f.rel}${f.negated ? ' is not' : ':'} ${f.o}`;
const day = (at: number) => { const d = new Date(at), t = new Date(); const k = Math.round((new Date(t.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5); return k === 0 ? en('Today') : k === 1 ? en('Yesterday') : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === t.getFullYear() ? undefined : 'numeric' }); };
const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);
const kb = (b: number) => (b < 1024 ? `${b} B` : `${Math.round(b / 1024)} KB`);
const bar = (part: number, whole: number) => { const p = Math.min(100, Math.round(100 * part / Math.max(whole, 1))); return `<span class="membar" role="img" aria-label="${esc(en('{p}%', { p }))}"><i style="width:${p}%"></i></span>`; };
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg>';

/** Fills `box` with MindBot's Memory (`memory`: in Ask's Memory tab and Memory window) or its Academy (`academy`: Ask's
 *  Academy tab), and keeps it up to date as things are changed there. `start`: start MindBot for it when it has never
 *  been used (Ask's tabs); `none`: what to show when MindBot is not there. */
export async function fillMind(box: HTMLElement, part: 'memory' | 'academy' = 'memory', o: { start?: boolean; none?: string } = {}): Promise<void> {
  const C = await import('./client');
  let about: string | null = null, map = false, studying = false;
  const draw = async () => {
    const v = await C.mindView(o.start).catch(() => null);
    if (!v) { box.innerHTML = o.none ?? ''; return; }
    box.innerHTML = part === 'academy' ? academy(v, studying) : html(v, about, map);
    if (map && v.mind.map.links.length) { const el = box.querySelector<HTMLElement>('[data-mbmap]'); if (el) (await import('./map')).drawMindMap(el, v.mind.map, id => { about = id; void draw(); }); }
  };
  box.addEventListener('click', async e => {
    const t = e.target as HTMLElement, b = t.closest<HTMLButtonElement>('button'); if (!b || !box.contains(b)) return;
    const ds = b.dataset, li = b.closest<HTMLElement>('li');
    if (ds.mbmap !== undefined) { map = true; await draw(); return; }
    if (ds.mball !== undefined) { about = null; await draw(); return; }
    if (ds.mbstudy !== undefined) { studying = true; await draw(); try { await C.studyNow(); } finally { studying = false; } await draw(); return; }
    if (ds.mbedit !== undefined && li) {
      const what = li.querySelector('.mbwhat')!;
      what.innerHTML = `<input data-mbfix value="${esc(li.dataset.o ?? '')}" aria-label="${esc(en('Correct value'))}"> <button class="secondary press" data-mbsave>${esc(en('Save'))}</button>`;
      what.querySelector('input')!.focus();
      return;
    }
    if (ds.mbsave !== undefined && li) { const v = li.querySelector<HTMLInputElement>('[data-mbfix]')?.value.trim(); if (v) await C.changeMind({ correctFact: { id: li.dataset.id!, o: v } }); await draw(); return; }
    if (ds.mbforget) {
      /* forgetting asks once, in place */
      if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = en('Forget?'); return; }
      const key = li?.dataset.key ?? '';
      const change = ds.mbforget === 'fact' ? { forgetFact: key } : ds.mbforget === 'taught' ? { forgetTaught: key } : ds.mbforget === 'word' ? { forgetWord: key } : { forgetNote: key };
      await C.changeMind(change);
      await draw();
    }
  });
  box.addEventListener('keydown', e => { const i = e.target as HTMLElement; if (i.matches('[data-mbfix]') && e.key === 'Enter') { e.preventDefault(); i.parentElement?.querySelector<HTMLButtonElement>('[data-mbsave]')?.click(); } });
  await draw();
}

function html(v: MindView, about: string | null, map: boolean): string {
  const m = v.mind;
  const facts = about ? m.facts.filter(f => f.s.toLowerCase() === about || f.o.toLowerCase() === about || (about === 'you' && f.s === 'you')) : m.facts;
  const name = about && about !== 'you' ? new RegExp(`\\b${about.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null;
  const notes = name ? m.notes.filter(n => name.test(n.label)) : m.notes;
  const parts = m.parts.filter(p => p.count > 0);
  const mach = v.machine;
  const source = (s: MindView['sources'][number]) => `<li><span dir="ltr">${esc(s.path.split(/[\\/]/).pop() ?? s.path)}</span><small>${esc(s.state === 'live' ? en('read') : s.state === 'forgotten' ? en('forgotten') : en(s.state))}${s.read ? ` · ${esc(s.read)}` : ''}</small></li>`;
  return `<h3>${esc(en('MindBot (pilot)'))}</h3>
    <p class="hint">${esc(en('What MindBot keeps and learns, on this PC.'))}</p>
    <section><div class="memhead"><b>${esc(en('This device'))}</b></div>
      <ul class="memlist"><li><span>${esc(en('MindBot · {mode}', { mode: v.mode.mode }))}</span>${bar(v.memory.estimateMB, v.memory.ceilingMB)}<small>${esc(v.memory.estimateMB < 1 ? en('under 1 MB of {c} MB', { c: v.memory.ceilingMB }) : en('{n} MB of {c} MB', { n: Math.round(v.memory.estimateMB), c: v.memory.ceilingMB }))}</small></li>
      ${mach?.memTotal && mach.memFree !== undefined ? `<li><span>${esc(en('Device memory in use'))}</span>${bar(mach.memTotal - mach.memFree, mach.memTotal)}<small>${esc(en('{free} free of {all}', { free: mb(mach.memFree), all: mb(mach.memTotal) }))}</small></li>` : ''}
      ${mach && mach.pressure !== 'ok' ? `<li><span class="chatwarn">${esc(mach.pressure === 'critical' ? en('Very low memory: MindBot has let go of what it can') : en('Low memory: study waits'))}</span></li>` : ''}</ul></section>
    <section><div class="memhead"><b>${esc(en('Map'))}</b><small>${esc(enN(m.map.nodes.length, '{n} point', '{n} points'))} · ${esc(enN(m.map.links.length, '{n} link', '{n} links'))}</small></div>
      ${m.map.links.length ? (map ? '<div class="mbmap" data-mbmap></div>' : `<button class="secondary press" data-mbmap>${esc(en('Show map'))}</button>`) : `<p class="hint">${esc(en('Tell it about you and your people ("my sister is Mia") and they appear here.'))}</p>`}</section>
    <section><div class="memhead"><b>${esc(en('What you told it'))}</b><small>${m.facts.length + m.notes.length}</small>${about ? `<button class="secondary press mbchip" data-mball aria-label="${esc(en('Show all'))}">${esc(m.map.nodes.find(n => n.id === about)?.label ?? about)} ${X}</button>` : ''}</div>
      <ul class="memlist">${[...facts].reverse().map(f => `<li data-key="${esc(f.id)}" data-id="${esc(f.id)}" data-o="${esc(f.o)}"><span class="mbwhat">${esc(factLine(f))}<br><small>${esc(day(f.at))}</small></span><button class="iconbtn press" data-mbedit aria-label="${esc(en('Correct'))}">${EDIT}</button><button class="iconbtn press" data-mbforget="fact" aria-label="${esc(en('Forget'))}">${X}</button></li>`).join('')}${notes.map(n => `<li data-key="${esc(n.q)}"><span>${esc(n.label)}${n.at ? `<br><small>${esc(day(n.at))}</small>` : ''}</span><button class="iconbtn press" data-mbforget="note" aria-label="${esc(en('Forget'))}">${X}</button></li>`).join('') || `<li class="hint">${esc(en('Nothing yet. Tell it about you: "call me …", "my car is …", "remember …".'))}</li>`}</ul></section>
    ${m.taught.length ? `<section><div class="memhead"><b>${esc(en('Answers you taught'))}</b><small>${m.taught.length}</small></div><ul class="memlist">${[...m.taught].reverse().map(t => `<li data-key="${esc(t.q)}"><span><b>${esc(t.q)}</b> → ${esc(t.a)}<br><small>${esc(day(t.at))}</small></span><button class="iconbtn press" data-mbforget="taught" aria-label="${esc(en('Forget'))}">${X}</button></li>`).join('')}</ul></section>` : ''}
    ${m.words.length ? `<section><div class="memhead"><b>${esc(en('Your words'))}</b><small>${m.words.length}</small></div><ul class="memlist">${m.words.map(w => `<li data-key="${esc(w.term)}"><span><b>${esc(w.term)}</b> → ${esc(w.means)}</span><button class="iconbtn press" data-mbforget="word" aria-label="${esc(en('Forget'))}">${X}</button></li>`).join('')}</ul></section>` : ''}
    <section><div class="memhead"><b>${esc(en('Journal'))}</b></div>${journal(m)}</section>
    ${v.sources.length ? `<section><div class="memhead"><b>${esc(en('Files it read'))}</b><small>${v.sources.length}</small></div><ul class="memlist">${v.sources.slice(0, 50).map(source).join('')}</ul>${v.sources.length > 50 ? `<details><summary>${esc(enN(v.sources.length - 50, 'and {n} more', 'and {n} more'))}</summary><ul class="memlist">${v.sources.slice(50).map(source).join('')}</ul></details>` : ''}</section>` : ''}
    ${parts.length ? `<section><div class="memhead"><b>${esc(en('Storage'))}</b></div><ul class="memlist">${parts.map(p => `<li><span>${esc(PART[p.part] ?? p.part)} · ${p.count}</span>${bar(p.used, p.budget)}<small>${esc(en('{a} of {b}', { a: kb(p.used), b: kb(p.budget) }))}</small></li>`).join('')}</ul></section>` : ''}`;
}

/** A curriculum id as a person reads it: "foundations-english-1" is "Foundations english 1" (MindBot gives ids only:
 *  MindBot pilot MB-18). */
const said = (id: string) => { const t = id.replace(/[-_.]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** The Academy: what MindBot studied of its curriculum, levels by subject, claims checked, and "Study a little now". */
function academy(v: MindView, studying: boolean): string {
  const c = v.curriculum;
  if (!c) return `<p class="hint">${esc(en('The curriculum isn\'t available here.'))}</p>`;
  return `<section><div class="memhead"><b>${esc(en('Studied'))}</b></div><ul class="memlist">
      <li><span>${esc(en('Lessons'))}</span>${bar(c.studied, c.items)}<small>${esc(en('{a} of {b}', { a: c.studied, b: c.items }))}</small></li>
      <li><span>${esc(en('Due for review'))}</span><small>${c.due}</small></li>
      <li><span>${esc(en('Words kept'))}</span><small>${c.words.toLocaleString('en-US')}</small></li>
      ${c.next ? `<li><span>${esc(en('Next'))}</span><small>${esc(said(c.next))}</small></li>` : ''}
      ${Object.entries(c.domains).filter(([, d]) => d.total).sort((a, b) => b[1].total - a[1].total).map(([k, d]) => `<li><span>${esc(said(k))} · ${esc(en('level {n}', { n: d.level }))}</span>${bar(d.mastered, d.total)}<small>${esc(en('{a} of {b} learned', { a: d.mastered, b: d.total }))}</small></li>`).join('')}
      ${c.claims.pending + c.claims.accepted + c.claims.rejected ? `<li><span>${esc(en('Claims checked: {a} accepted, {r} rejected, {w} waiting', { a: c.claims.accepted, r: c.claims.rejected, w: c.claims.pending }))}</span></li>` : ''}</ul>
      <p class="hint">${esc(en('MindBot does not study on its own in PDFBrick. It studies only when you ask, on this PC.'))}</p>
      <button class="secondary press" data-mbstudy ${studying ? 'disabled' : ''}>${esc(studying ? en('Studying…') : en('Study a little now'))}</button></section>`;
}

/** What it learned from you, newest first, by day: today's first. */
function journal(m: Mind): string {
  const all = [...m.facts.map(f => ({ at: f.at, text: en('Told: {fact}', { fact: factLine(f) }) })), ...m.taught.map(t => ({ at: t.at, text: en('Taught: {q}', { q: t.q }) })), ...m.notes.filter(n => n.at).map(n => ({ at: n.at, text: n.label }))].sort((a, b) => b.at - a.at).slice(0, 30);
  if (!all.length) return `<p class="hint">${esc(en('What it learns from you shows here, by day.'))}</p>`;
  const out: string[] = []; let last = '';
  for (const e of all) { const d = day(e.at); if (d !== last) { out.push(`<p class="asklbl">${esc(d)}</p>`); last = d; } out.push(`<p class="askline"><small>${esc(time(e.at))}</small> ${esc(e.text)}</p>`); }
  return out.join('');
}
