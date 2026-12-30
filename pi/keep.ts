// Work goes to the program this page stands in by itself: when a document is left, when that program asks for it, and
// after a while without a change. It is given as a Word, Excel, PowerPoint or PDF file in the event pdfbrick-file, always
// under the document's own key, so the same file is written again and not a new one each time.
import { keptList, onKept, openedAs } from '../src/app/kept';
import { controller } from '../src/app/state';
import { drawings } from '../src/draw/store';

const FORM = { doc: 'docx', ppt: 'pptx', xls: 'xlsx', pdf: 'pdf' } as const;
const IDLE = 45_000;
/** What each document was when it was last given: its copy's time and, for an open one, its version. */
const given = new Map<string, string>();
const versionOf = (key: string, at: number) => { const id = openedAs(key); return id ? `${controller.current(id).id}/${drawings.version(id)}` : String(at); };
let due = false, busy = false, idle = 0;
/** Asked for just now: a copy that is still being written goes as soon as it is there. */
let asked = false, again = false;
/** One that fails, or is not made in this time, is tried again a little later: it never holds up the others. */
const LONGEST = 20_000, LATER = 4000;
let misses = 0, retry = 0;
const inTime = <T>(p: Promise<T>) => new Promise<T>((ok, no) => { const t = setTimeout(() => no(new Error('took too long')), LONGEST); p.then(ok, no).finally(() => clearTimeout(t)); });

async function giveAll() {
  if (busy) { again = true; return; }
  busy = true; due = again = false; clearTimeout(idle);
  try {
    for (const m of await keptList()) {
      const kind = m.kind ?? 'pdf', id = openedAs(m.key);
      /* (only opened and never changed: the file it came from is still right) */
      if (m.plain || m.at < started || given.get(m.key) === versionOf(m.key, m.at) || (!id && kind !== 'xls')) continue;
      try {
        const [f] = await inTime(import('../src/phone/share').then(s => s.made({ name: m.name, kind, key: m.key, doc: id }, FORM[kind])));
        if (!f) continue;
        dispatchEvent(new CustomEvent('pdfbrick-file', { detail: { key: m.key, name: f.name, bytes: await f.arrayBuffer() } }));
        given.set(m.key, versionOf(m.key, m.at));
        misses = 0;
      } catch (e) { console.warn('not given', m.name, e); if (++misses < 6) { clearTimeout(retry); retry = window.setTimeout(() => void giveAll(), LATER); } }
    }
  } finally { busy = false; }
  if (again) await giveAll();
}
const started = Date.now();
/** Only where the page stands in another one (that is who the files are for). */
export function giveByItself() {
  if (parent === self) return;
  document.body.classList.add('held');
  const home = () => !!document.querySelector('.mob:not([hidden])');
  onKept(ok => { if (!ok) return; due = true; clearTimeout(idle); if (home() || asked) void giveAll(); else idle = window.setTimeout(() => void giveAll(), IDLE); });
  /* left: the start page is back */
  new MutationObserver(() => { if (due && home()) void giveAll(); }).observe(document.querySelector('.mob')!, { attributes: true, attributeFilter: ['hidden'] });
  addEventListener('pdfbrick-give', () => { asked = true; void giveAll(); });
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { asked = false; }, true);
}
