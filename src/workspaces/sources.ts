// Inspect ▸ Sources: where every number, chart and picture in the open document came from. A live item is checked
// against its workbook now (the same, changed, or broken); an item copied in from a file shows the file and the place
// in it, and says it is a copy, so nobody mistakes a pasted value for a linked one.
import { esc, toast } from '../app/dom';
import { controller, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import type { LiveRef, Origin } from '../draw/model';
import { currentProject, liveState, liveWhere, projectStatus, refreshLive, type LiveState } from '../project/project';
import { t, tn, currentLang } from '../i18n/i18n';

interface Row { docId: string; doc: string; id: string; page: number; what: string; preview: string; live?: LiveRef; origin?: Origin; state: LiveState | 'copied' }
let host: HTMLElement | null = null, drawn = 0, everywhere = false;

/** Each state's words (in the chosen language, looked up when drawn) and its colour. */
const LABEL = (): Record<Row['state'], [string, string]> => ({
  fresh: [t('Up to date'), 'ok'], changed: [t('Newer value waiting'), 'part'], broken: [t('Sheet not found'), 'bad'],
  'no-project': [t('Workbook not open'), 'part'], copied: [t('Copied, not linked'), ''],
});
const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function rows(docs: { id: string; name: string }[]): Promise<Row[]> {
  const out: Row[] = [];
  for (const { id: docId, name: doc } of docs) for (const [i, p] of drawings.allPages(docId)) {
    for (const tx of p.texts) if (tx.live || tx.origin) out.push({ docId, doc, id: tx.id, page: i, what: tx.live?.chart ? t('Chart') : t('Text'), preview: clip(tx.text.replace(/\s+/g, ' ')), live: tx.live, origin: tx.origin, state: tx.live ? await liveState(tx) : 'copied' });
    for (const x of p.pics) if (x.live || x.origin) out.push({ docId, doc, id: x.id, page: i, what: x.live?.chart ? t('{type} chart', { type: `${x.live.chart.type[0].toUpperCase()}${x.live.chart.type.slice(1)}` }) : t('Picture'), preview: '', live: x.live, origin: x.origin, state: x.live ? await liveState(x) : 'copied' });
    for (const tb of p.tables) if (tb.origin) out.push({ docId, doc, id: tb.id, page: i, what: t('Table'), preview: clip(tb.rows[0]?.join(' · ') ?? ''), origin: tb.origin, state: 'copied' });
    for (const b of p.boxes) if (b.origin) out.push({ docId, doc, id: b.id, page: i, what: t('Box'), preview: clip(b.text), origin: b.origin, state: 'copied' });
  }
  return out.sort((a, b) => a.doc.localeCompare(b.doc) || a.page - b.page);
}

export function mountSources(el: HTMLElement) {
  host = el;
  void draw();
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]'); if (!b) return;
    const row = b.closest<HTMLElement>('[data-page]');
    if (b.dataset.a === 'all') { const n = await refreshLive(); toast(n ? tn(n, 'Updated {n} live item.', 'Updated {n} live items.') : t('Everything is up to date.')); void draw(); }
    if (b.dataset.a === 'save' || b.dataset.a === 'savepdf') { const pr = await import('../project/project'); await (b.dataset.a === 'save' ? pr.saveProject() : pr.saveProjectPdf()); void draw(); return; }
    if (b.dataset.a === 'here' || b.dataset.a === 'everywhere') { everywhere = b.dataset.a === 'everywhere'; void draw(); return; }
    if (b.dataset.a === 'go' && row?.dataset.doc) {
      // a Write document is shown in Edit, a drawing in Draw
      state.activeDoc = row.dataset.doc;
      const flow = drawings.page(state.activeDoc, 0).frames.some(f => f.flow);
      state.currentPage = Number(row.dataset.page); state.workspace = flow ? 'edit' : 'draw'; refresh('chrome', 'workspace', 'doc');
    }
    if (b.dataset.a === 'book' && row) {
      const wb = currentProject()?.books.find(x => x.id === row.dataset.book); if (!wb) return;
      const { openSheet } = await import('../office/sheet'); openSheet(undefined, wb);
    }
  };
  document.addEventListener('pdfbrick-project', onChange);
}
const onChange = () => { if (host?.isConnected) void draw(); else document.removeEventListener('pdfbrick-project', onChange); };

async function draw() {
  if (!host) return;
  const mine = ++drawn;   /* a newer draw (a workbook kept while this one checks) wins */
  const open = controller.list();
  const doc = state.activeDoc ? open.find(d => d.id === state.activeDoc) : null;
  if (!open.length) { host.innerHTML = `<div class="empty"><h2>${esc(t('No document open'))}</h2><p class="hint">${esc(t('Open a document to see where its charts, numbers and pictures came from.'))}</p></div>`; return; }
  const scope = everywhere || !doc ? open : [doc];
  const all = await rows(scope);
  if (!host.isConnected || mine !== drawn) return;
  const card = await statusCard();
  if (!host.isConnected || mine !== drawn) return;
  const many = open.length > 1;
  // with several documents open, Sources can follow every brick in all of them (Brick Graph)
  const toggle = many ? `<div class="seg src-scope" role="radiogroup" aria-label="${esc(t('Show sources in'))}"><button role="radio" aria-checked="${!everywhere}" data-a="here">${esc(t('This document'))}</button><button role="radio" aria-checked="${everywhere}" data-a="everywhere">${esc(t('All open documents ({n})', { n: open.length }))}</button></div>` : '';
  if (!all.length) { host.innerHTML = `<div class="pp-wrap">${card}${toggle}<div class="empty"><h2>${esc(t('Nothing here came from elsewhere'))}</h2><p class="hint">${esc(t('Charts and ranges inserted from a workbook, and items brought in from a file, are listed here with where they came from.'))}</p></div></div>`; return; }
  const waiting = all.filter(r => r.state === 'changed').length;
  const where = scope.length > 1 ? tn(scope.length, '{n} open document', '{n} open documents') : scope[0].name;
  const states = LABEL();
  host.innerHTML = `<div class="pp-wrap">${card}${toggle}
    <div class="src-head"><p class="hint">${esc(tn(all.length, '{n} item in {where} came from a workbook or another file. Live items follow their workbook; copies keep the value they had.', '{n} items in {where} came from a workbook or another file. Live items follow their workbook; copies keep the value they had.', { where }))}</p>
      ${waiting ? `<button class="primary press" data-a="all">${esc(t('Update all ({n})', { n: waiting }))}</button>` : ''}</div>
    <table class="src-table"><thead><tr>${scope.length > 1 ? `<th>${esc(t('Document'))}</th>` : ''}<th>${esc(t('Page'))}</th><th>${esc(t('Item'))}</th><th>${esc(t('Comes from'))}</th><th>${esc(t('State'))}</th><th></th></tr></thead><tbody>
    ${all.map(r => {
      const [label, cls] = states[r.state];
      const from = r.live ? liveWhere(r.live) : `${r.origin!.file}${r.origin!.where ? ` › ${r.origin!.where}` : ''}`;
      const when = r.origin ? `<span class="src-when">${esc(t('brought in {when}', { when: new Date(r.origin.at).toLocaleString(currentLang(), { dateStyle: 'medium', timeStyle: 'short' }) }))}</span>` : '';
      return `<tr data-doc="${r.docId}" data-page="${r.page}" data-book="${esc(r.live?.book ?? '')}">${scope.length > 1 ? `<td>${esc(r.doc)}</td>` : ''}<td class="num">${r.page + 1}</td>
        <td><strong>${esc(r.what)}</strong>${r.preview ? `<span class="src-prev">${esc(r.preview)}</span>` : ''}</td>
        <td>${esc(from)}${when}</td><td><span class="pp-state ${cls}">${esc(label)}</span></td>
        <td class="src-act"><button class="secondary press" data-a="go">${esc(t('Show'))}</button>${r.live && r.state !== 'no-project' ? `<button class="secondary press" data-a="book">${esc(t('Open source'))}</button>` : ''}</td></tr>`;
    }).join('')}
    </tbody></table></div>`;
}

/**
 * The project at a glance, above the list: what is in it, whether it is saved, how its live items stand (every open
 * document of the project, not just this one), whose story it is, and whether it came out of a PDF. Updates are
 * always the same two steps: look here, then Update all.
 */
async function statusCard(): Promise<string> {
  const st = await projectStatus();
  if (!st) return `<section class="pj-card"><div class="pj-head"><h2>${esc(t('No project open'))}</h2></div><p class="hint">${esc(t('Documents and workbooks stand alone. Keep a workbook in a project (in Sheets, Save as ▸ Keep in project) and the charts and numbers you insert from it become live: they follow the workbook, and this card shows how they stand.'))}</p></section>`;
  const docs = controller.list().filter(d => !currentProject()?.outside?.has(d.id));
  const live = (await rows(docs)).filter(r => r.live);
  const count = (k: LiveState) => live.filter(r => r.state === k).length;
  const fresh = count('fresh'), waiting = count('changed'), broken = count('broken'), loose = count('no-project');
  const pill = (n: number, text: string, cls: string) => (n ? `<span class="pp-state ${cls}">${esc(text)}</span>` : '');
  const saved = st.saved ? t('saved {when}', { when: new Date(st.saved).toLocaleString(currentLang(), { dateStyle: 'medium', timeStyle: 'short' }) }) : t('not saved yet');
  const story = { none: t('No story'), own: t('The story is this project\u2019s and is saved with it'), 'not-yet': t('The story open now is not this project\u2019s: it joins the project once you work on it') }[st.story];
  return `<section class="pj-card" aria-label="${esc(t('Project status'))}">
    <div class="pj-head"><h2>${esc(st.name)}</h2><span class="pp-state ${st.unsaved ? 'part' : 'ok'}">${st.unsaved ? esc(t('Unsaved changes')) : esc(t('Saved'))}</span><span class="hint">${esc(saved)}</span>
      <span class="grow"></span><button class="secondary press" data-a="savepdf" title="${esc(t('One PDF that reads anywhere and carries the whole project inside'))}">${esc(t('Save inside a PDF'))}</button><button class="primary press" data-a="save">${esc(t('Save project'))}</button></div>
    <dl class="pj-facts">
      <div><dt>${esc(t('In it'))}</dt><dd>${esc(tn(st.docs, '{n} document', '{n} documents'))}, ${esc(tn(st.books, '{n} workbook', '{n} workbooks'))}${st.outside ? `; ${esc(tn(st.outside, '{n} open file is not part of it', '{n} open files are not part of it'))}` : ''}</dd></div>
      <div><dt>${esc(t('Live items'))}</dt><dd>${live.length ? `${pill(fresh, tn(fresh, '{n} up to date', '{n} up to date'), 'ok')}${pill(waiting, tn(waiting, '{n} newer value waiting', '{n} newer values waiting'), 'part')}${pill(broken, tn(broken, '{n} broken (sheet gone)', '{n} broken (sheet gone)'), 'bad')}${pill(loose, tn(loose, '{n} from a workbook not in the project', '{n} from a workbook not in the project'), 'part')}${waiting ? ` <button class="secondary press" data-a="all">${esc(t('Review below, then Update all'))}</button>` : ''}` : esc(t('None yet'))}</dd></div>
      <div><dt>${esc(t('Story'))}</dt><dd>${esc(story)}</dd></div>
      <div><dt>${esc(t('Kept in'))}</dt><dd>${st.inPdf ? esc(t('Opened from {file}, a PDF that carries the project; Save inside a PDF writes it back the same way', { file: st.inPdf })) : esc(t('A .brick project file'))}</dd></div>
    </dl>
  </section>`;
}
