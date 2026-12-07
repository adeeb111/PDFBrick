// Inspect ▸ Across files: the open documents (and the project's workbooks) read together, for what does not fit:
// a value given differently in different files, information one file leaves out, a label given two values in one
// file, each file's own totals, dates and references (as Before sending finds them), and linked values and charts
// that are out of step with their workbook. Read here; nothing leaves the PC.
import { controller, state, refresh } from '../app/state';
import { esc } from '../app/dom';
import { drawings } from '../draw/store';
import { t, tn } from '../i18n/i18n';

const ICON = { bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>', look: '<path d="M12 4 2 20h20zM12 10v4M12 17v.5"/>', ok: '<path d="m5 12 5 5 9-10"/>' };
let mounts = 0;

export async function mountAcross(body: HTMLElement, outer: () => boolean) {
  const gen = ++mounts, still = () => outer() && gen === mounts;
  body.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Reading the files…'))}</p>`;
  const docs = controller.list();
  if (docs.length + 0 < 1) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Across files'))}</h1><p>${esc(t('Open the documents that belong together (a contract, its proposal, the slides about it) to see where they disagree.'))}</p></div></div>`; return; }
  const [{ harvests }, { across }, { readForCheck }, P] = await Promise.all([import('./collect'), import('../inspect/across'), import('./check'), import('../project/project')]);
  const { got, failed } = await harvests();
  if (!still()) return;
  const found = across(got);
  /* each document's own problems, as Before sending finds them */
  const own: { id: string; name: string; bad: number; look: number }[] = [];
  for (const d of docs) {
    try { const r = await readForCheck(controller.current(d.id).bytes); const bad = r.result.findings.filter(f => f.level === 'bad').length; own.push({ id: d.id, name: d.name, bad, look: r.result.findings.length - bad }); } catch { /* a file that cannot be read is said by Collect */ }
    if (!still()) return;
  }
  /* linked values and charts that their workbook has moved on from, or lost */
  const live: { docId: string; doc: string; what: string; state: string }[] = [];
  for (const d of docs) for (const [, p] of drawings.allPages(d.id)) for (const it of [...p.texts, ...p.pics]) if (it.live) {
    const s = await P.liveState(it); if (s === 'changed' || s === 'broken') live.push({ docId: d.id, doc: d.name, what: it.live.chart ? t('Chart') : 'text' in it ? t('Value') : t('Picture'), state: s });
  }
  if (!still()) return;
  const bad = found.disagree.filter(x => x.level === 'bad').length + own.reduce((n, o) => n + o.bad, 0) + live.filter(x => x.state === 'broken').length;
  const look = found.disagree.length - found.disagree.filter(x => x.level === 'bad').length + found.missing.length + found.within.length + own.reduce((n, o) => n + o.look, 0) + live.filter(x => x.state === 'changed').length;
  const worst = bad ? 'warn' : look ? 'note' : 'ok';
  const fileName = (id: string) => got.find(h => h.id === id)?.name ?? id;
  const go = (id: string, where = '') => `<button class="lnk" data-doc="${esc(id)}" data-page="${esc(/p\. (\d+)/.exec(where)?.[1] ?? '')}"><bdi>${esc(fileName(id))}</bdi>${where ? ` <span class="hint">${esc(where)}</span>` : ''}</button>`;
  body.innerHTML = `<div class="dreport acview">
    <header class="verdict ${worst}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[bad ? 'bad' : look ? 'look' : 'ok']}</svg><div><h1>${esc(bad || look ? [bad ? tn(bad, '{n} problem', '{n} problems') : '', look ? tn(look, '{n} thing to look at', '{n} things to look at') : ''].filter(Boolean).join(' · ') : t('The files agree'))}</h1><p>${esc(tn(got.length, '{n} file read together', '{n} files read together'))}${failed.length ? ` · ${esc(tn(failed.length, '{n} could not be read', '{n} could not be read'))}` : ''}</p></div></header>
    ${found.disagree.length ? `<section class="dsec"><h2>${esc(t('Say different things'))}</h2>${found.disagree.map(d => `<div class="finding ${d.level === 'bad' ? 'warn' : 'note'}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[d.level]}</svg><div><b><bdi>${esc(d.label)}</bdi></b>${d.odd.length ? ` <span class="pill">${esc(tn(d.odd.length, '{n} file differs', '{n} files differ'))}</span>` : ''}<table class="ac-vals">${d.said.map(s => `<tr class="${d.odd.includes(s.file) ? 'odd' : ''}"><td>${go(s.file, s.where)}</td><td dir="auto">${esc(s.value)}</td></tr>`).join('')}</table></div><button class="secondary press" data-fusion title="${esc(t('Keep each file\'s value side by side in Fused values, and use the right one everywhere'))}">${esc(t('Settle in Fusion'))}</button></div>`).join('')}</section>` : ''}
    ${found.missing.length ? `<section class="dsec"><h2>${esc(t('Left out'))}</h2>${found.missing.map(m => `<div class="finding note"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON.look}</svg><div><b><bdi>${esc(m.label)}</bdi></b> <span class="ac-bar" aria-hidden="true"><i style="width:${(m.have / got.length) * 100}%"></i></span> <span class="hint">${esc(t('In {n} of {all} files', { n: m.have, all: got.length }))}</span><p>${esc(t('Not in:'))} ${m.missingIn.map(x => go(x.file)).join(', ')}</p></div></div>`).join('')}</section>` : ''}
    ${found.within.length ? `<section class="dsec"><h2>${esc(t('Two values in one file'))}</h2>${found.within.map(w => `<div class="finding note"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON.look}</svg><div><b><bdi>${esc(w.label)}</bdi></b>: ${w.values.map(v => `<span class="pill" dir="auto">${esc(v)}</span>`).join(' ')}<p>${go(w.file)}</p></div></div>`).join('')}</section>` : ''}
    ${own.some(o => o.bad || o.look) ? `<section class="dsec"><h2>${esc(t('Inside each file'))}</h2>${own.filter(o => o.bad || o.look).map(o => `<div class="finding ${o.bad ? 'warn' : 'note'}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[o.bad ? 'bad' : 'look']}</svg><div><b><bdi>${esc(o.name)}</bdi></b> <span class="hint">${esc([o.bad ? tn(o.bad, '{n} problem to fix', '{n} problems to fix') : '', o.look ? tn(o.look, '{n} thing to look at', '{n} things to look at') : ''].filter(Boolean).join(' · '))}</span></div><button class="secondary press" data-check="${esc(o.id)}">${esc(t('Before sending'))}</button></div>`).join('')}</section>` : ''}
    ${live.length ? `<section class="dsec"><h2>${esc(t('Linked values and charts'))}</h2>${live.map(l => `<div class="finding ${l.state === 'broken' ? 'warn' : 'note'}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[l.state === 'broken' ? 'bad' : 'look']}</svg><div><b>${esc(l.what)}</b> <span class="hint">${esc(l.state === 'broken' ? t('Its sheet is gone') : t('Its workbook has a newer value'))}</span><p><bdi>${esc(l.doc)}</bdi></p></div><button class="secondary press" data-sources="${esc(l.docId)}">${esc(t('Sources'))}</button></div>`).join('')}</section>` : ''}
    ${!bad && !look ? `<p class="hint" style="padding:0 4px">${esc(t('Values, totals, dates and references were compared. Charts are compared through their links to a workbook.'))}</p>` : ''}
  </div>`;
  body.querySelector<HTMLElement>('.acview')!.onclick = async e => {
    if ((e.target as HTMLElement).closest('[data-fusion]')) { await (await import('../app/fusion')).fuse(); (await import('./inspect')).showTab('fusion'); return; }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-doc],[data-check],[data-sources]'); if (!b) return;
    const id = b.dataset.doc ?? b.dataset.check ?? b.dataset.sources!;
    if (!controller.list().some(d => d.id === id)) return;
    state.activeDoc = id; state.atStart = false;
    if (b.dataset.check) { (await import('./inspect')).showCheck(); return; }
    if (b.dataset.sources) { (await import('./inspect')).showTab('sources'); return; }
    const page = Number(b.dataset.page); if (page) state.currentPage = page - 1;
    state.workspace = 'edit'; refresh('chrome', 'workspace', 'doc', 'status');
  };
}
