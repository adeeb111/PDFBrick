/* The suggestions other features offer (onboard/suggest.ts), in one place so they are registered once:
   Write: a sentence marked as needing a source (cite it, the mark is replaced), citations with no reference list yet,
   and citing at the cursor; Research: findings that need a source and sources whose details were read from the page;
   any file: its own tests that fail. Each is quick to work out, so the dot on the button stays cheap. */
import { state, controller } from '../app/state';
import { drawings } from '../draw/store';
import { flowFrame } from '../office/flow';
import { t, tn } from '../i18n/i18n';
import { registerSuggestions, type Suggestion } from './suggest';

const QUOTE = '<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>', LIST = '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>';
const editor = () => document.querySelector<HTMLElement>('.ork-frame[contenteditable]');
/** A Write command as its own button does it (the button may be on a ribbon tab not shown; clicking it still works). */
const command = (cmd: string) => document.querySelector<HTMLElement>(`[data-cmd="${cmd}"]`)?.click();
/** Puts the cursor back where it was (or on the given range) in the document, so a command acts there. */
function place(r: Range) { const ed = editor(); ed?.focus(); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }

/* Write */
registerSuggestions(async m => {
  if (m.workspace !== 'edit' || !m.docId) return [];
  const f = flowFrame(drawings.allPages(m.docId).get(0)); if (!f) return [];
  const out: Suggestion[] = [], ed = editor(), research = state.prefs.packResearch === 'on' || !!f.flow?.sources?.length;
  if (!research) return [];
  /* sentences marked "[needs a source]" (a draft from Research marks them): citing replaces the mark */
  const mark = `[${t('needs a source')}]`, html = f.html;
  const need = html.split(mark).length - 1;
  if (need && ed) out.push({ id: 'w:need', group: 'waiting', label: tn(need, '{n} sentence needs a source', '{n} sentences need a source'), hint: t('Cite one: the mark is replaced by the citation'), icon: QUOTE, run: () => {
    const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.textContent!.indexOf(mark); if (at < 0) continue;
      const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + mark.length);
      (n.parentElement as HTMLElement).scrollIntoView({ block: 'center' }); place(r); command('ins:cite'); return;
    }
  } });
  /* other citation problems Check finds: a work the document does not have, a list out of date */
  const C = await import('../research/check-cites');
  const bad = C.checkCitations(html, f.flow?.sources ?? [], f.flow?.citeStyle ?? 'apa', mark).issues.filter(i => i.id === 'broken' || i.id === 'unlisted' || i.id === 'stale');
  if (bad.length) out.push({ id: 'w:check', group: 'waiting', label: t('Check the citations'), hint: tn(bad.length, '{n} thing to fix in the citations or the reference list', '{n} things to fix in the citations or the reference list'), icon: LIST, run: async () => (await import('../workspaces/inspect')).showCheck() });
  /* citations but no reference list */
  if (/data-cite=/.test(html) && !/data-bib="h"/.test(html) && ed) out.push({ id: 'w:bib', group: 'waiting', label: t('Add the reference list'), hint: t('The works cited, at the end, in the citation style'), icon: LIST, run: () => {
    const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); place(r); command('ins:bib');
  } });
  /* citing where the cursor is */
  const sel = m.selection, inText = !!ed && !!sel?.rangeCount && ed.contains(sel.anchorNode);
  if (inText) { const r = sel!.getRangeAt(0).cloneRange(); out.push({ id: 'w:cite', group: 'selected', label: t('Cite a source here'), hint: t('From Research or this document, with the page'), icon: QUOTE, run: () => { place(r); command('ins:cite'); } }); }
  return out;
});

/* Research */
registerSuggestions(async m => {
  if (m.workspace !== 'research') return [];
  const L = await import('../research/library');
  const [fs, ss] = await Promise.all([L.findings(), L.sources()]);
  const need = fs.filter(f => L.stateOf(f) === 'needs'), check = ss.filter(s => s.check?.length);
  const out: Suggestion[] = [];
  const show = (sel: string) => { const el = document.querySelector<HTMLElement>(sel); el?.scrollIntoView({ block: 'center' }); el?.click(); };
  const A = await import('../research/analyze'), differ = fs.filter(f => A.disagreements(f).length);
  if (differ.length) out.push({ id: 'r:differ', group: 'waiting', label: tn(differ.length, 'Numbers differ in {n} finding', 'Numbers differ in {n} findings'), hint: t('Sources give different values in the same unit: check, or mark one as saying otherwise'), icon: '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>', run: () => show(`[data-find="${CSS.escape(differ[0].id)}"] .rspill`) });
  if (need.length) out.push({ id: 'r:need', group: 'waiting', label: tn(need.length, '{n} finding needs a source', '{n} findings need a source'), hint: need[0].text.length > 60 ? `“${need[0].text.slice(0, 60)}…”` : `“${need[0].text}”`, icon: QUOTE, run: () => show(`[data-addev="${CSS.escape(need[0].id)}"]`) });
  if (check.length) out.push({ id: 'r:check', group: 'waiting', label: tn(check.length, 'Check the details of {n} source', 'Check the details of {n} sources'), hint: t('Read from the page, so worth a look'), icon: '<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>', run: () => show(`[data-src="${CSS.escape(check[0].tag)}"]`) });
  if (fs.length) out.push({ id: 'r:write', group: 'file', label: t('Write with sources'), hint: t('A first draft from the findings, cited, with the reference list'), icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', run: () => document.querySelector<HTMLElement>('.rshead [data-act="write"]')?.click() });
  return out;
});

/* the file's own tests (Keep as a test, in Check) */
registerSuggestions(async m => {
  if (!m.docId) return [];
  const rev = controller.current(m.docId);
  if (rev.bytes.length > 60_000_000 || !new TextDecoder('latin1').decode(rev.bytes).includes('PDFBrickTests')) return [];
  const b = await (await import('../app/doc-tests')).testsBadge();
  if (!b || b.ok === b.all) return [];
  return [{ id: 't:fail', group: 'waiting', label: tn(b.all - b.ok, '{n} test fails', '{n} tests fail'), hint: t('The checks this file keeps, before it is sent'), run: async () => (await import('../workspaces/inspect')).showCheck() }];
});

/* Project data (Research ▸ Compile): a number typed in Write that a project workbook has (link it, so it stays right),
   live values in this document that are out of date, and findings whose data changed. */
const TABLE = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>';
const plainNum = (s: string) => s.replace(/[\s ,]/g, '');
registerSuggestions(async m => {
  const P = await import('../project/project'), p = P.currentProject();
  if (!p?.books.length) return [];
  const out: Suggestion[] = [];
  if (m.workspace === 'edit' && m.docId) {
    const sel = m.selection, ed = editor(), text = sel?.toString().trim() ?? '';
    if (ed && sel?.rangeCount && ed.contains(sel.anchorNode) && text.length <= 30 && /\d/.test(text) && !sel.anchorNode?.parentElement?.closest('[data-live]')) {
      const want = plainNum(text), r = sel.getRangeAt(0).cloneRange(), { key: cellKey } = await import('../office/sheet-io');
      let found = 0;
      for (const wb of p.books) for (const s of wb.book) {
        if (!s.id || found >= 2) continue;
        let seen = 0;
        for (const [k, v] of s.cells) {
          if (++seen > 20_000 || found >= 2) break;
          if (v.startsWith('=') || plainNum(v) !== want) continue;
          const [row, col] = k.split(',').map(Number);
          if (!Number.isInteger(row) || !Number.isInteger(col) || cellKey(row, col) !== k) continue;
          const ref = { book: wb.id, sheet: s.name, sheetId: s.id, range: { r: row, c: col, r2: row, c2: col } };
          const L = await import('../project/live-text'), attr = L.liveAttr(ref); if (!attr) continue;
          found++;
          out.push({ id: `d:link:${attr}`, group: 'selected', label: t('Link {text} to the data', { text }), hint: P.liveWhere(ref), icon: TABLE, run: () => { place(r); document.execCommand('insertHTML', false, L.liveValueHtml(attr, text)); ed.dispatchEvent(new Event('input', { bubbles: true })); } });
        }
      }
    }
    const f = flowFrame(drawings.allPages(m.docId).get(0));
    if (f?.html.includes('data-live')) {
      const [L, C] = await Promise.all([import('../project/live-text'), import('../research/compile')]);
      let old = 0;
      for (const x of L.liveInHtml(f.html)) { const fp = x.chart ? await P.liveFingerprint(x.ref) : null; if (x.chart && x.fp && fp) { if (x.fp !== fp) old++; continue; } if (L.textStale(x, await P.liveValueFor(x.ref), fp)) old++; }
      if (old) out.push({ id: 'd:update', group: 'waiting', label: tn(old, 'Update {n} live value', 'Update {n} live values'), hint: t('The data changed since they were put in'), icon: TABLE, run: async () => { const r = await C.updateText(); (await import('../app/linked-undo')).linkedToast(tn(r.n, 'Updated {n} live item.', 'Updated {n} live items.'), r.steps); } });
    }
  }
  if (m.workspace === 'research') {
    const [L, P2, LT] = [await import('../research/library'), P, await import('../project/live-text')];
    let n = 0;
    for (const fd of await L.findings()) for (const d of fd.data ?? []) { const ref = LT.readLiveAttr(d.attr), fp = ref ? await P2.liveFingerprint(ref) : null; if (fp && fp !== d.fp) { n++; break; } }
    if (n) out.push({ id: 'd:claims', group: 'waiting', label: tn(n, '{n} finding to read again', '{n} findings to read again'), hint: t('Their data changed since they were last read against it'), icon: '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>', run: () => document.querySelector<HTMLElement>('[data-view="compile"]')?.click() });
  }
  return out;
});

/* Your files: beside a file opened from the PC, the files like it (the same category, from the same sender) */
registerSuggestions(async m => {
  if (!m.docId || (m.workspace !== 'home' && m.workspace !== 'edit')) return [];
  const N = await import('../app/native');
  if (!N.isTauri()) return [];
  const path = (await import('../app/actions')).pathOf(m.docId);
  if (!path) return [];
  const Y = await import('../library/files'), all = await Y.sortedFiles(), me = all.find(f => f.e.path === path);
  if (!me) return [];
  const party = me.s.facts.party, like = all.filter(f => f !== me && f.s.cat === me.s.cat && (!party || f.s.facts.party === party));
  if (!like.length) return [];
  const cat = Y.catName(me.s.cat);
  return [{ id: 'y:like', group: 'file', label: party ? tn(like.length, '{n} more from {party}', '{n} more from {party}', { party }) : tn(like.length, '{n} more in {cat}', '{n} more in {cat}', { cat }), hint: t('In Your files, sorted on this PC'), icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', run: async () => (await import('../app/start')).openYourFiles({ cat: me.s.cat, q: party ?? '' }) }];
});

/* the Vault's reminders: dates coming up in Your files (due, ending, expiring), on the start screen and in Your files */
registerSuggestions(async m => {
  if (m.docId && m.workspace !== 'home') return [];
  const N = await import('../app/native'); if (!N.isTauri()) return [];
  const Y = await import('../library/files'), list = await Y.upcoming();
  if (!list.length) return [];
  return [{ id: 'y:soon', group: 'waiting', label: tn(list.length, '{n} date coming up', '{n} dates coming up'), hint: `${list[0].e.name} · ${list[0].s.facts.due}`, icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', run: async () => (await import('../app/start')).openYourFiles({ cat: 'all', q: 'due:any' }) }];
});
