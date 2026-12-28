// Copies of a PDF brought together: the answers in its form, its comments, and its pages (put in, taken out or changed).
// A page's own text is never woven together: two copies that changed the same page in different ways are a clash, and one
// of the two pages is taken.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObjectCopier, PDFRef, PDFStream, PDFString, PDFHexString, type PDFPage } from 'pdf-lib';
import { t } from '../i18n/i18n';
import { fillForm, formFields, type FieldInfo } from '../core/pages-tools';
import { contentParts } from '../core/page-color';
import { streamText } from '../core/content';
import { collectGarbage } from '../core/gc';
import { shownSizeSafe } from '../core/page-size';
import { same } from '../office/pairs';
import { sameOnes, type Clash, type Copy, type Merge } from './merge';

const N = (s: string) => PDFName.of(s), load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });
const words = (d: PDFDict, k: string) => { const v = d.lookup(N(k)); return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : ''; };
type Note = { ref: PDFRef | PDFDict; key: string; text: string };
interface Read { doc: PDFDocument; pages: PDFPage[]; prints: string[]; notes: Note[][]; fields: Map<string, FieldInfo>; signed: boolean }

/** What a page draws, whatever program wrote the file last: its size, its turn and its drawing orders. */
function printOf(doc: PDFDocument, p: PDFPage): string {
  const { w, h } = shownSizeSafe(p), s = contentParts(doc, p).map(c => streamText(doc, c)).join('\n').replace(/\s+/g, ' ').trim();
  /* (names of pictures and fonts change when a file is written again: the orders around them do not) */
  return `${Math.round(w)}x${Math.round(h)}/${p.getRotation().angle}/${s.replace(/\/[A-Za-z][\w.+-]*/g, '/N')}/${pictures(doc, p)}`;
}
/** The size of each picture's data on the page: a scan put in place of another draws with the same orders. */
function pictures(doc: PDFDocument, p: PDFPage): string {
  const r = p.node.Resources()?.lookup(N('XObject')); if (!(r instanceof PDFDict)) return '';
  return r.values().map(v => { const o = v instanceof PDFRef ? doc.context.lookup(v) : v; return o instanceof PDFStream ? String(o.getContentsSize()) : ''; }).sort().join();
}
/** A page's comments: not its form fields, its links, or the windows other comments open. */
function notesOf(doc: PDFDocument, p: PDFPage): Note[] {
  const l = p.node.lookup(N('Annots')); if (!(l instanceof PDFArray)) return [];
  return l.asArray().flatMap((ref): Note[] => {
    const d = ref instanceof PDFRef ? doc.context.lookup(ref) : ref; if (!(d instanceof PDFDict)) return [];
    const kind = d.lookup(N('Subtype'))?.toString() ?? ''; if (/^\/(Widget|Link|Popup)$/.test(kind)) return [];
    const box = d.lookup(N('Rect')), at = box instanceof PDFArray ? box.asArray().map(v => Math.round(Number(v.toString()))).join() : '', text = words(d, 'Contents');
    return [{ ref: ref as PDFRef | PDFDict, key: `${kind}|${at}|${text}|${d.lookup(N('InkList'))?.toString() ?? ''}|${d.lookup(N('C'))?.toString() ?? ''}`, text }];
  });
}
async function readPdf(c: Copy): Promise<Read> {
  const doc = await load(c.bytes), pages = doc.getPages(), fields = doc.catalog.has(N('AcroForm')) ? await formFields(c.bytes) : [];
  return { doc, pages, prints: pages.map(p => printOf(doc, p)), notes: pages.map(p => notesOf(doc, p)), fields: new Map(fields.map(f => [f.name, f])), signed: new TextDecoder('latin1').decode(c.bytes).includes('/ByteRange') };
}

/** Which page of the copy each page of the base became (-1: taken out), and the pages put in after each (0: at the start). */
function follow(base: Read, copy: Read) {
  const now = base.prints.map(() => -1), put = new Map<number, number[]>(); let i = 0, j = 0;
  for (const [p, q] of [...same(base.prints, copy.prints), [base.prints.length, copy.prints.length] as [number, number]]) {
    /* (between two that are the same: changed pages one for one, the rest put in or taken out) */
    for (; i < p && j < q; i++, j++) now[i] = j;
    if (j < q) { put.set(i, []); for (; j < q; j++) put.get(i)!.push(j); }
    if (p < base.prints.length) now[p] = q; i = p + 1; j = q + 1;
  }
  return { now, put };
}

type Page = { copy: number; page: number };
export async function mergePdf(base: Copy, copies: Copy[]): Promise<Merge> {
  const B = await readPdf(base), all = await Promise.all(copies.map(readPdf)), ways = all.map(c => follow(B, c));
  const clashes: Clash[] = [], joined: Merge['joined'] = {}, left: string[] = [], up = (k: keyof Merge['joined'], n = 1) => { joined[k] = (joined[k] ?? 0) + n; };

  /* ---- answers */
  const answers: Record<string, string> = {};
  for (const [name, f] of B.fields) {
    const l = sameOnes(all.flatMap((c, by) => { const v = c.fields.get(name)?.value; return v === undefined || v === f.value ? [] : [{ by, v }]; })); if (!l.length) continue;
    if (l.length === 1) { answers[name] = l[0].v; up('answers'); }
    else clashes.push({ id: `f/${name}`, where: t('Answer: {name}', { name }), was: f.value, both: f.kind === 'text', options: l.map(o => ({ by: o.by, text: o.v, gone: !o.v, change: o.v })) });
  }
  /* ---- pages */
  type Slot = Page | null | { clash: string };
  const slots: { slot: Slot; of: number }[] = [];
  /* (a page another copy put here too is put in once; one copy's own two alike are two) */
  const putAt = (n: number) => { const seen = new Map<string, number>(); ways.forEach((w, copy) => { const mine = new Map<string, number>(); w.put.get(n)?.forEach(page => { const k = all[copy].prints[page], m = (mine.get(k) ?? 0) + 1; mine.set(k, m); if (m <= (seen.get(k) ?? 0)) return; seen.set(k, m); slots.push({ slot: { copy, page }, of: -1 }); up('pages'); }); }); };
  putAt(0);
  B.prints.forEach((print, n) => {
    const l = sameOnes(ways.flatMap((w, by) => { const p = w.now[n], v = p < 0 ? '' : all[by].prints[p]; return v === print ? [] : [{ by, v }]; }));
    const at = (by: number): Page | null => (ways[by].now[n] < 0 ? null : { copy: by, page: ways[by].now[n] });
    if (!l.length) slots.push({ slot: { copy: -1, page: n }, of: n });
    else if (l.length === 1) { slots.push({ slot: at(l[0].by[0]), of: n }); up('pages'); }
    else { const id = `p/${n}`; clashes.push({ id, where: t('Page {n}', { n: n + 1 }), was: '', both: false, options: l.map(o => ({ by: o.by, gone: !o.v, text: o.v ? t('Page {n} as {name} has it', { n: n + 1, name: copies[o.by[0]].who }) : '', change: at(o.by[0]) })) }); slots.push({ slot: { clash: id }, of: n }); }
    putAt(n + 1);
  });
  /* ---- comments: those a copy has on a page beyond the base's, and those it took away */
  const added = new Map<number, { copy: number; note: Note }[]>(), removed = new Map<number, Set<string>>();
  B.pages.forEach((_, n) => {
    const had = new Set(B.notes[n].map(x => x.key)), seen = new Set<string>();
    all.forEach((c, copy) => {
      const p = ways[copy].now[n]; if (p < 0) return; const mine = new Set(c.notes[p].map(x => x.key));
      for (const note of c.notes[p]) if (!had.has(note.key) && !seen.has(note.key)) { seen.add(note.key); added.set(n, [...(added.get(n) ?? []), { copy, note }]); up('comments'); }
      for (const k of had) if (!mine.has(k)) { const s = removed.get(n) ?? new Set(); if (!s.has(k)) { s.add(k); up('comments'); } removed.set(n, s); }
    });
  });
  /* the copy written into: the one with the most pages of its own, else the first */
  const own = all.map((_, i) => slots.filter(s => s.slot && 'copy' in s.slot && s.slot.copy === i).length), main = own.indexOf(Math.max(...own));
  /* (an answer to a question the finished file no longer has) */
  for (const name of [...Object.keys(answers), ...clashes.flatMap(x => (x.id.startsWith('f/') ? [x.id.slice(2)] : []))]) if (!all[main].fields.has(name)) {
    if (name in answers) { delete answers[name]; up('answers', -1); if (!joined.answers) delete joined.answers; } else clashes.splice(clashes.findIndex(x => x.id === `f/${name}`), 1);
    left.push(t('The answer to {name} is not in the finished file: its field was taken out.', { name }));
  }
  if (B.signed || all.some(c => c.signed)) left.push(t('It is signed: put together, the signature no longer counts. Sign the finished file again.'));
  all.forEach((c, i) => { if ([...c.fields.keys()].some(k => !B.fields.has(k))) left.push(t('Not carried over from {name}: {what}', { name: copies[i].who, what: t('new form fields') }));
    /* (a field on a page the copy took out goes with the page) */
    if (i !== main && [...B.fields.keys()].some(k => !c.fields.has(k)) && !ways[i].now.includes(-1)) left.push(t('Not carried over from {name}: {what}', { name: copies[i].who, what: t('form fields taken out') })); });

  return {
    kind: 'pdf', joined, clashes, left,
    async finish(picks) {
      const doc = await load(copies[main].bytes), mine = doc.getPages(), way = ways[main];
      const plan = slots.flatMap(({ slot, of }): { from: Page; of: number }[] => {
        let s: Page | null = null;
        if (slot && 'clash' in slot) { const c = clashes.find(x => x.id === slot.clash)!, p = picks[c.id]; s = (typeof p === 'number' ? c.options[p] : c.options[0]).change as Page | null; } else s = slot as Page | null;
        /* (a page nobody changed is the main copy's own) */
        return s ? [{ from: s.copy < 0 ? { copy: main, page: way.now[s.page] } : s, of }] : [];
      });
      if (!plan.length) throw new Error(t('No page would be left.'));
      /* pages from other copies are copied in, each once */
      const out: PDFPage[] = [];
      for (const { from } of plan) out.push(from.copy === main ? mine[from.page] : (await doc.copyPages(all[from.copy].doc, [from.page]))[0]);
      if (out.length !== mine.length || out.some((p, i) => p !== mine[i])) {
        /* all taken out and put in again in their order: what a page had from the branch it hung on goes with it */
        for (const p of mine) for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) { const v = p.node.getInheritableAttribute(N(k)); if (v && !p.node.has(N(k))) p.node.set(N(k), v); }
        for (let i = mine.length - 1; i >= 0; i--) doc.removePage(i);
        out.forEach((p, i) => doc.insertPage(i, p));
      }
      plan.forEach(({ of }, i) => {
        if (of < 0) return; const page = out[i], now = notesOf(doc, page), have = new Set(now.map(x => x.key)), out_ = removed.get(of);
        const put = (added.get(of) ?? []).filter(a => !have.has(a.note.key)).map(a => copyNote(all[a.copy].doc, a.note.ref, doc, page)), l = page.node.lookup(N('Annots')), kept = l instanceof PDFArray ? l.asArray().filter(r => !now.some(x => x.ref === r && out_?.has(x.key))) : [];
        if (put.length || (l instanceof PDFArray && kept.length !== l.size())) page.node.set(N('Annots'), doc.context.obj([...kept, ...put]));
      });
      const values = { ...answers };
      for (const c of clashes) if (c.id.startsWith('f/')) { const p = picks[c.id]; values[c.id.slice(2)] = p === 'both' ? c.options.map(o => o.text).join(' / ') : (typeof p === 'number' ? c.options[p] : c.options[0]).text; }
      collectGarbage(doc); const bytes = await doc.save();
      for (const [k, v] of Object.entries(values)) if (all[main].fields.get(k)?.value === v) delete values[k];
      if (!Object.keys(values).length) return bytes;
      const r = await fillForm(bytes, values), back = new Map((await formFields(r.bytes)).map(f => [f.name, f.value])), off = Object.entries(values).find(([k, v]) => back.get(k) !== v);
      if (off) throw new Error(t('The answer to {name} could not be written.', { name: off[0] }));
      return r.bytes;
    },
  };
}

/** A comment copied to another file's page, on its own: without the page, the window and the comment it answers, which
 *  would bring the whole other file along. */
function copyNote(from: PDFDocument, ref: PDFRef | PDFDict, to: PDFDocument, page: PDFPage): PDFRef {
  const d = (ref instanceof PDFRef ? from.context.lookup(ref) : ref) as PDFDict, alone = PDFDict.withContext(from.context);
  for (const [k, v] of d.entries()) if (!['/P', '/Popup', '/IRT', '/RT', '/Parent', '/StructParent'].includes(k.asString())) alone.set(k, v);
  const copy = PDFObjectCopier.for(from.context, to.context).copy(alone); copy.set(N('P'), page.ref); return to.context.register(copy);
}
