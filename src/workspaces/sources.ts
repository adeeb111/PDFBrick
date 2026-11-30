// Inspect ▸ Sources: where every number, chart and picture in the open document came from. A live item is checked
// against its workbook now (the same, changed, or broken); an item copied in from a file shows the file and the place
// in it, and says it is a copy, so nobody mistakes a pasted value for a linked one.
import { esc, toast } from '../app/dom';
import { controller, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import type { LiveRef, Origin } from '../draw/model';
import { currentProject, liveState, liveWhere, refreshLive, type LiveState } from '../project/project';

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
  const many = open.length > 1;
  // with several documents open, Sources can follow every brick in all of them (Brick Graph)
  const toggle = many ? `<div class="seg src-scope" role="radiogroup" aria-label="Show sources in"><button role="radio" aria-checked="${!everywhere}" data-a="here">This document</button><button role="radio" aria-checked="${everywhere}" data-a="everywhere">All open documents (${open.length})</button></div>` : '';
  if (!all.length) { host.innerHTML = `<div class="pp-wrap">${toggle}<div class="empty"><h2>Nothing here came from elsewhere</h2><p class="hint">Charts and ranges inserted from a workbook, and items brought in from a file, are listed here with where they came from.</p></div></div>`; return; }
  const waiting = all.filter(r => r.state === 'changed').length;
  const where = scope.length > 1 ? `${scope.length} open documents` : esc(scope[0].name);
  host.innerHTML = `<div class="pp-wrap">${toggle}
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
