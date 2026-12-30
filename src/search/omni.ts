// One search box for everything: as you type, it lists the tools, open files, recent files and lessons that match,
// and its last line searches the text of every open file (what Enter has always done). Arrow keys move through the
// list, Enter picks; nothing is searched until you type, and the list closes with Escape or a click elsewhere.
import { esc, toast } from '../app/dom';
import { state, controller } from '../app/state';
import { t, tn } from '../i18n/i18n';

interface Hit { kind: 'Tool' | 'Open file' | 'Recent' | 'Workbook' | 'Lesson'; label: string; sub: string; run: () => unknown; /** how many match, when the list shows only the first of them */ of?: number }
const MAX = 5;
/** Each group's heading in the list. */
const HEADS: Record<Hit['kind'], () => string> = { 'Tool': () => t('Tools'), 'Open file': () => t('Open files'), 'Recent': () => t('Recent files'), 'Workbook': () => t('Workbooks'), 'Lesson': () => t('Lessons') };

/** The first `most` of a group; how many there are is said in its heading. */
const first = (l: Hit[], most = MAX): Hit[] => (l.length > most ? l.slice(0, most).map(h => ({ ...h, of: l.length })) : l);

async function hits(q: string): Promise<Hit[]> {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const [{ findTools }, A, N, L] = await Promise.all([import('../tools/registry'), import('../app/actions'), import('../app/native'), import('../onboard/lessons')]);
  const tools = findTools(s).map<Hit>(t => ({ kind: 'Tool', label: t.label, sub: t.keywords.slice(0, 3).join(', '), run: () => A.runTool(t.id) }));
  const open = controller.list().filter(d => d.name.toLowerCase().includes(s)).map<Hit>(d => ({ kind: 'Open file', label: d.name, sub: d.id === state.activeDoc ? t('open now') : t('switch to it'), run: () => A.switchDoc(d.id) }));
  const recent = N.isTauri() ? N.recentFiles().filter(r => r.name.toLowerCase().includes(s)).map<Hit>(r => ({ kind: 'Recent', label: r.name, sub: r.path, run: async () => { const f = await N.readPaths([r.path]); if (f.length) await A.openFiles(f); } })) : [];
  // Brick Graph: a project workbook by name, or "used" / "where", answers where its values are shown
  const P = await import('../project/project'), books = P.currentProject()?.books ?? [];
  const asksWhere = /\b(used|uses|where|live|linked)\b/.test(s);
  // "where is budget used" finds the Budget workbook; "where used" alone lists them all
  const rest = s.replace(/\b(used|uses|where|live|linked|is|are|the|of)\b/g, ' ').split(/\s+/).filter(w => w.length > 1);
  const named = (n: string) => rest.some(w => n.toLowerCase().includes(w));
  const workbooks = books.filter(b => (asksWhere && (!rest.length || named(b.name))) || b.name.toLowerCase().includes(s)).map<Hit>(b => {
    const uses = P.usesOf(b.id), docs = [...new Set(uses.map(u => u.doc))];
    const on = docs.slice(0, 2).join(', ');
    return { kind: 'Workbook', label: t('Where {name} is used', { name: b.name }), sub: uses.length ? (docs.length > 2 ? t('{n} on {docs} and {more} more', { n: uses.length, docs: on, more: docs.length - 2 }) : t('{n} on {docs}', { n: uses.length, docs: on })) : t('not on any page yet'), run: async () => (await import('../office/sheet')).openSheet(undefined, b, { usedIn: true }) };
  });
  const lessons = L.lessonsHere().filter(l => `${l.title} ${l.text}`.toLowerCase().includes(s)).map<Hit>(l => ({ kind: 'Lesson', label: l.title, sub: l.try, run: l.run }));
  return [...first(open), ...first(workbooks), ...first(tools), ...first(recent), ...first(lessons, 2)];
}

/** Makes the header search box the place to find anything. `textSearch` is what Enter did before: search the text. */
export function attachOmni(input: HTMLInputElement, textSearch: () => void) {
  const box = input.closest<HTMLElement>('.search')!;
  const list = document.createElement('div');
  list.className = 'omni'; list.setAttribute('role', 'listbox'); list.id = 'omni-list'; list.hidden = true;
  box.append(list);
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', 'omni-list'); input.setAttribute('aria-expanded', 'false');
  let items: Hit[] = [], at = -1, asked = 0;
  const close = () => { list.hidden = true; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const textHit = (): Hit => ({ kind: 'Tool', label: t('Search the text of open files for “{q}”', { q: input.value.trim() }), sub: controller.list().length ? tn(controller.list().length, '{n} open', '{n} open') : t('no files open'), run: textSearch });
  const draw = () => {
    /* (each kind is a group with its heading as its name: a list box may hold only options and groups of them) */
    const row = (h: Hit, i: number) => `<div class="omni-i${i === at ? ' on' : ''}" role="option" id="omni-${i}" data-i="${i}" aria-selected="${i === at}"><span>${esc(h.label)}</span>${h.sub ? `<small>${esc(h.sub)}</small>` : ''}</div>`;
    const kinds = [...new Set(items.map(h => h.kind))].map(kind => {
      const own = items.flatMap((h, i) => (h.kind === kind ? [{ h, i }] : [])), of = own[0].h.of;
      const head = esc(HEADS[kind]() + (of ? ` (${t('{n} of {all}', { n: own.length, all: of })})` : ''));
      return `<div role="group" aria-label="${head}"><div class="omni-h" role="presentation">${head}</div>${own.map(x => row(x.h, x.i)).join('')}</div>`;
    });
    list.innerHTML = `${kinds.join('')}${items.length ? '<div class="omni-sep" role="presentation"></div>' : ''}${row(textHit(), items.length)}`;
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    if (at >= 0) input.setAttribute('aria-activedescendant', `omni-${at}`); else input.removeAttribute('aria-activedescendant');
  };
  const pick = (i: number) => { const all = [...items, textHit()]; const h = all[i]; close(); if (h === all.at(-1)) textSearch(); else { input.value = ''; void h.run(); } };
  let timer = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    if (!input.value.trim()) { close(); return; }
    timer = window.setTimeout(async () => { const mine = ++asked; const h = await hits(input.value); if (mine !== asked) return; items = h; at = -1; draw(); }, 90);
  });
  // capture: runs before the old Enter handler, which still does the text search when nothing is chosen
  input.addEventListener('keydown', e => {
    // Enter settles what was typed: a list still to come (typed and Enter at once) does not open over the page after
    if (e.key === 'Enter') { clearTimeout(timer); asked++; }
    // with no file open there is no text to search: Enter runs the best match (merge, Enter: Merge PDF) or says so
    if (e.key === 'Enter' && (list.hidden || at < 0) && !controller.list().length && input.value.trim()) {
      e.preventDefault(); e.stopImmediatePropagation();
      const typed = input.value;
      void (list.hidden ? hits(typed) : Promise.resolve(items)).then(h => {
        close();
        if (h[0]) { input.value = ''; void h[0].run(); } else toast(t('No files are open to search, and no tool matches.'));
      });
      return;
    }
    if (list.hidden) return;
    const n = items.length + 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); at = (at + 1) % n; draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = at <= 0 ? n - 1 : at - 1; draw(); }
    else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(at); }
    else if (e.key === 'Enter') close();
    // the first Escape only closes the list, as in any combo box: the focus and the text stay; a second one leaves the box
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  list.addEventListener('pointerdown', e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i !== undefined) { e.preventDefault(); pick(Number(i)); } });
  input.addEventListener('blur', () => setTimeout(close, 120));
}
