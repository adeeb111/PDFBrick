// Inspect ▸ Sources: where every number, chart and picture in the open document came from. A live item is checked
// against its workbook now (the same, changed, or broken); an item copied in from a file shows the file and the place
// in it, and says it is a copy, so nobody mistakes a pasted value for a linked one.
import { esc, toast } from '../app/dom';
import { controller, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import type { LiveRef, Origin } from '../draw/model';
import { currentProject, liveState, liveWhere, projectStatus, refreshLive, type LiveState } from '../project/project';

interface Row { docId: string; doc: string; id: string; page: number; what: string; preview: string; live?: LiveRef; origin?: Origin; state: LiveState | 'copied' }
let host: HTMLElement | null = null, drawn = 0, everywhere = false;

const LABEL: Record<Row['state'], [string, string]> = {
  fresh: ['Up to date', 'ok'], changed: ['Newer value waiting', 'part'], broken: ['Sheet not found', 'bad'],
  'no-project': ['Workbook not open', 'part'], copied: ['Copied, not linked', ''],
};
const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function rows(docs: { id: string; name: string }[]): Promise<Row[]> {
  const out: Row[] = [];
  for (const { id: docId, name: doc } of docs) for (const [i, p] of drawings.allPages(docId)) {
    for (const t of p.texts) if (t.live || t.origin) out.push({ docId, doc, id: t.id, page: i, what: t.live?.chart ? 'Chart' : 'Text', preview: clip(t.text.replace(/\s+/g, ' ')), live: t.live, origin: t.origin, state: t.live ? await liveState(t) : 'copied' });
    for (const x of p.pics) if (x.live || x.origin) out.push({ docId, doc, id: x.id, page: i, what: x.live?.chart ? `${x.live.chart.type[0].toUpperCase()}${x.live.chart.type.slice(1)} chart` : 'Picture', preview: '', live: x.live, origin: x.origin, state: x.live ? await liveState(x) : 'copied' });
    for (const t of p.tables) if (t.origin) out.push({ docId, doc, id: t.id, page: i, what: 'Table', preview: clip(t.rows[0]?.join(' · ') ?? ''), origin: t.origin, state: 'copied' });
    for (const b of p.boxes) if (b.origin) out.push({ docId, doc, id: b.id, page: i, what: 'Box', preview: clip(b.text), origin: b.origin, state: 'copied' });
  }
  return out.sort((a, b) => a.doc.localeCompare(b.doc) || a.page - b.page);
}

export function mountSources(el: HTMLElement) {
  host = el;
  void draw();
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]'); if (!b) return;
    const row = b.closest<HTMLElement>('[data-page]');
    if (b.dataset.a === 'all') { const n = await refreshLive(); toast(n ? `Updated ${n} live item${n === 1 ? '' : 's'}.` : 'Everything is up to date.'); void draw(); }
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
  if (!open.length) { host.innerHTML = `<div class="empty"><h2>No document open</h2><p class="hint">Open a document to see where its charts, numbers and pictures came from.</p></div>`; return; }
  const scope = everywhere || !doc ? open : [doc];
  const all = await rows(scope);
  if (!host.isConnected || mine !== drawn) return;
  const card = await statusCard();
  if (!host.isConnected || mine !== drawn) return;
  const many = open.length > 1;
  // with several documents open, Sources can follow every brick in all of them (Brick Graph)
  const toggle = many ? `<div class="seg src-scope" role="radiogroup" aria-label="Show sources in"><button role="radio" aria-checked="${!everywhere}" data-a="here">This document</button><button role="radio" aria-checked="${everywhere}" data-a="everywhere">All open documents (${open.length})</button></div>` : '';
  if (!all.length) { host.innerHTML = `<div class="pp-wrap">${card}${toggle}<div class="empty"><h2>Nothing here came from elsewhere</h2><p class="hint">Charts and ranges inserted from a workbook, and items brought in from a file, are listed here with where they came from.</p></div></div>`; return; }
  const waiting = all.filter(r => r.state === 'changed').length;
  const where = scope.length > 1 ? `${scope.length} open documents` : esc(scope[0].name);
  host.innerHTML = `<div class="pp-wrap">${card}${toggle}
    <div class="src-head"><p class="hint">${all.length} item${all.length === 1 ? '' : 's'} in ${where} came from a workbook or another file. Live items follow their workbook; copies keep the value they had.</p>
      ${waiting ? `<button class="primary press" data-a="all">Update all (${waiting})</button>` : ''}</div>
    <table class="src-table"><thead><tr>${scope.length > 1 ? '<th>Document</th>' : ''}<th>Page</th><th>Item</th><th>Comes from</th><th>State</th><th></th></tr></thead><tbody>
    ${all.map(r => {
      const [label, cls] = LABEL[r.state];
      const from = r.live ? liveWhere(r.live) : `${r.origin!.file}${r.origin!.where ? ` › ${r.origin!.where}` : ''}`;
      const when = r.origin ? `<span class="src-when">brought in ${new Date(r.origin.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>` : '';
      return `<tr data-doc="${r.docId}" data-page="${r.page}" data-book="${esc(r.live?.book ?? '')}">${scope.length > 1 ? `<td>${esc(r.doc)}</td>` : ''}<td class="num">${r.page + 1}</td>
        <td><strong>${esc(r.what)}</strong>${r.preview ? `<span class="src-prev">${esc(r.preview)}</span>` : ''}</td>
        <td>${esc(from)}${when}</td><td><span class="pp-state ${cls}">${label}</span></td>
        <td class="src-act"><button class="secondary press" data-a="go">Show</button>${r.live && r.state !== 'no-project' ? '<button class="secondary press" data-a="book">Open source</button>' : ''}</td></tr>`;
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
  if (!st) return `<section class="pj-card"><div class="pj-head"><h2>No project open</h2></div><p class="hint">Documents and workbooks stand alone. Keep a workbook in a project (in Sheets, Save as ▸ Keep in project) and the charts and numbers you insert from it become live: they follow the workbook, and this card shows how they stand.</p></section>`;
  const docs = controller.list().filter(d => !currentProject()?.outside?.has(d.id));
  const live = (await rows(docs)).filter(r => r.live);
  const count = (k: LiveState) => live.filter(r => r.state === k).length;
  const fresh = count('fresh'), waiting = count('changed'), broken = count('broken'), loose = count('no-project');
  const pill = (n: number, label: string, cls: string) => (n ? `<span class="pp-state ${cls}">${n} ${label}</span>` : '');
  const saved = st.saved ? `saved ${new Date(st.saved).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'not saved yet';
  const story = { none: 'No story', own: 'The story is this project\u2019s and is saved with it', 'not-yet': 'The story open now is not this project\u2019s: it joins the project once you work on it' }[st.story];
  return `<section class="pj-card" aria-label="Project status">
    <div class="pj-head"><h2>${esc(st.name)}</h2><span class="pp-state ${st.unsaved ? 'part' : 'ok'}">${st.unsaved ? 'Unsaved changes' : 'Saved'}</span><span class="hint">${saved}</span>
      <span class="grow"></span><button class="secondary press" data-a="savepdf" title="One PDF that reads anywhere and carries the whole project inside">Save inside a PDF</button><button class="primary press" data-a="save">Save project</button></div>
    <dl class="pj-facts">
      <div><dt>In it</dt><dd>${st.docs} document${st.docs === 1 ? '' : 's'}, ${st.books} workbook${st.books === 1 ? '' : 's'}${st.outside ? `; ${st.outside} open file${st.outside === 1 ? ' is' : 's are'} not part of it` : ''}</dd></div>
      <div><dt>Live items</dt><dd>${live.length ? `${pill(fresh, 'up to date', 'ok')}${pill(waiting, waiting === 1 ? 'newer value waiting' : 'newer values waiting', 'part')}${pill(broken, 'broken (sheet gone)', 'bad')}${pill(loose, 'from a workbook not in the project', 'part')}${waiting ? ' <button class="secondary press" data-a="all">Review below, then Update all</button>' : ''}` : 'None yet'}</dd></div>
      <div><dt>Story</dt><dd>${story}</dd></div>
      <div><dt>Kept in</dt><dd>${st.inPdf ? `Opened from ${esc(st.inPdf)}, a PDF that carries the project; Save inside a PDF writes it back the same way` : 'A .brick project file'}</dd></div>
    </dl>
  </section>`;
}
