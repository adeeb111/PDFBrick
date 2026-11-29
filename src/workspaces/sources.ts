// Inspect ▸ Sources: where every number, chart and picture in the open document came from. A live item is checked
// against its workbook now (the same, changed, or broken); an item copied in from a file shows the file and the place
// in it, and says it is a copy, so nobody mistakes a pasted value for a linked one.
import { esc, toast } from '../app/dom';
import { controller, state, refresh } from '../app/state';
import { drawings } from '../draw/store';
import type { LiveRef, Origin } from '../draw/model';
import { currentProject, liveState, liveWhere, refreshLive, type LiveState } from '../project/project';

interface Row { id: string; page: number; what: string; preview: string; live?: LiveRef; origin?: Origin; state: LiveState | 'copied' }
let host: HTMLElement | null = null, drawn = 0;

const LABEL: Record<Row['state'], [string, string]> = {
  fresh: ['Up to date', 'ok'], changed: ['Newer value waiting', 'part'], broken: ['Sheet not found', 'bad'],
  'no-project': ['Workbook not open', 'part'], copied: ['Copied, not linked', ''],
};
const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function rows(docId: string): Promise<Row[]> {
  const out: Row[] = [];
  for (const [i, p] of drawings.allPages(docId)) {
    for (const t of p.texts) if (t.live || t.origin) out.push({ id: t.id, page: i, what: t.live?.chart ? 'Chart' : 'Text', preview: clip(t.text.replace(/\s+/g, ' ')), live: t.live, origin: t.origin, state: t.live ? await liveState(t) : 'copied' });
    for (const x of p.pics) if (x.live || x.origin) out.push({ id: x.id, page: i, what: x.live?.chart ? `${x.live.chart.type[0].toUpperCase()}${x.live.chart.type.slice(1)} chart` : 'Picture', preview: '', live: x.live, origin: x.origin, state: x.live ? await liveState(x) : 'copied' });
    for (const t of p.tables) if (t.origin) out.push({ id: t.id, page: i, what: 'Table', preview: clip(t.rows[0]?.join(' · ') ?? ''), origin: t.origin, state: 'copied' });
    for (const b of p.boxes) if (b.origin) out.push({ id: b.id, page: i, what: 'Box', preview: clip(b.text), origin: b.origin, state: 'copied' });
  }
  return out.sort((a, b) => a.page - b.page);
}

export function mountSources(el: HTMLElement) {
  host = el;
  void draw();
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]'); if (!b) return;
    const row = b.closest<HTMLElement>('[data-page]');
    if (b.dataset.a === 'all') { const n = await refreshLive(); toast(n ? `Updated ${n} live item${n === 1 ? '' : 's'}.` : 'Everything is up to date.'); void draw(); }
    if (b.dataset.a === 'go' && row && state.activeDoc) {
      // a Write document is shown in Edit, a drawing in Draw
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
  const mine = ++drawn;   // a newer draw (a workbook kept while this one checks) wins
  const doc = state.activeDoc ? controller.list().find(d => d.id === state.activeDoc) : null;
  if (!doc) { host.innerHTML = `<div class="empty"><h2>No document open</h2><p class="hint">Open a document to see where its charts, numbers and pictures came from.</p></div>`; return; }
  const all = await rows(doc.id);
  if (!host.isConnected || mine !== drawn) return;
  if (!all.length) { host.innerHTML = `<div class="empty"><h2>Nothing here came from elsewhere</h2><p class="hint">Charts and ranges inserted from a workbook, and items brought in from a file, are listed here with where they came from.</p></div>`; return; }
  const waiting = all.filter(r => r.state === 'changed').length;
  host.innerHTML = `<div class="pp-wrap">
    <div class="src-head"><p class="hint">${all.length} item${all.length === 1 ? '' : 's'} in ${esc(doc.name)} came from a workbook or another file. Live items follow their workbook; copies keep the value they had.</p>
      ${waiting ? `<button class="primary press" data-a="all">Update all (${waiting})</button>` : ''}</div>
    <table class="src-table"><thead><tr><th>Page</th><th>Item</th><th>Comes from</th><th>State</th><th></th></tr></thead><tbody>
    ${all.map(r => {
      const [label, cls] = LABEL[r.state];
      const from = r.live ? liveWhere(r.live) : `${r.origin!.file}${r.origin!.where ? ` › ${r.origin!.where}` : ''}`;
      const when = r.origin ? `<span class="src-when">brought in ${new Date(r.origin.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>` : '';
      return `<tr data-page="${r.page}" data-book="${esc(r.live?.book ?? '')}"><td class="num">${r.page + 1}</td>
        <td><strong>${esc(r.what)}</strong>${r.preview ? `<span class="src-prev">${esc(r.preview)}</span>` : ''}</td>
        <td>${esc(from)}${when}</td><td><span class="pp-state ${cls}">${label}</span></td>
        <td class="src-act"><button class="secondary press" data-a="go">Show</button>${r.live && r.state !== 'no-project' ? '<button class="secondary press" data-a="book">Open source</button>' : ''}</td></tr>`;
    }).join('')}
    </tbody></table></div>`;
}
