/* Inspect ▸ Size: why the open PDF is as big as it is, by kind, with its biggest pictures and fonts, and the fixes
   that apply (each one a change that Undo takes back). */
import { state, controller } from '../app/state';
import { esc, toast } from '../app/dom';
import { t, tn, locale } from '../i18n/i18n';
import type { Kind, SizeReport } from '../inspect/size';

const size = (n: number) => { const mb = n >= 1048576; return new Intl.NumberFormat(locale(), { style: 'unit', unit: mb ? 'megabyte' : 'kilobyte', unitDisplay: 'short', maximumFractionDigits: mb ? 1 : 0 }).format(mb ? n / 1048576 : Math.max(1, n / 1024)); };
const ICON: Record<Kind, string> = {
  pictures: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/>',
  fonts: '<path d="M5 19 11 5h2l6 14M8 13h8"/>',
  content: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
  forms: '<path d="M4 4h16v16H4zM4 10h16M10 10v10"/>',
  attachments: '<path d="M16 7v9a4 4 0 0 1-8 0V6a3 3 0 0 1 6 0v9a1 1 0 0 1-2 0V7"/>',
  thumbnails: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>',
  metadata: '<path d="M7 4h7l4 4v12H7zM14 4v4h4M10 13h5M10 17h5"/>',
  earlier: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2"/>',
  unused: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  other: '<circle cx="12" cy="12" r="1"/><circle cx="6" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>',
};

/* a picture's packing in plain words */
const FILTER = (f: string) => /DCT/.test(f) ? 'JPEG' : /JPX/.test(f) ? 'JPEG 2000' : /JBIG2/.test(f) ? 'JBIG2' : /CCITT/.test(f) ? t('fax (black and white)') : /Flate|LZW|RunLength/.test(f) ? t('compressed, no loss') : t('not compressed');

/** Whether the file holds a signature's byte range: the whole file is read when it is under 64 MB, else its first and
 *  last 8 MB (a signature added in an earlier save may sit well before the end). */
export function looksSigned(b: Uint8Array): boolean {
  const has = (x: Uint8Array) => /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(x)), w = 8 << 20;
  return b.length < 64 << 20 ? has(b) : has(b.subarray(0, w)) || has(b.subarray(b.length - w));
}

export async function mountSize(body: HTMLElement, still: () => boolean) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Size'))}</h1><p>${esc(t('Open a PDF to see what makes it big.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('Measuring…'))}</p>`;
  let r: SizeReport;
  try { r = await (await import('../inspect/size')).sizeOfFile(rev.bytes); }
  catch (e) { if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  if (!still()) return;
  const NAME: Record<Kind, string> = { pictures: t('Pictures'), fonts: t('Fonts'), content: t('Page content'), forms: t('Reused drawings'), attachments: t('Attached files'), thumbnails: t('Page thumbnails'), metadata: t('Metadata'), earlier: t('Earlier saves'), unused: t('Unused parts'), other: t('Structure and other') };
  const kinds = (Object.keys(r.parts) as Kind[]).filter(k => r.parts[k] >= 512).sort((a, b) => r.parts[b] - r.parts[a]);
  const bar = (n: number, of: number) => `<span class="szbar" aria-hidden="true"><i style="width:${Math.max(1, (n / of) * 100).toFixed(1)}%"></i></span>`;
  /* the fixes that apply, biggest saving first */
  const fixes: { id: string; label: string; save: number }[] = [];
  /* (only what Compress can shrink: JPEG 2000, fax and JBIG2 pictures stay as they are) */
  const shrink = r.pictures.reduce((n, p) => n + p.saves, 0);
  if (shrink > 100 << 10) fixes.push({ id: 'shrink', label: t('Shrink pictures'), save: shrink });
  if (r.parts.earlier + r.parts.unused > 50 << 10) fixes.push({ id: 'tidy', label: t('Remove earlier saves and unused parts'), save: r.parts.earlier + r.parts.unused });
  if (r.parts.thumbnails > 20 << 10) fixes.push({ id: 'thumbs', label: t('Remove page thumbnails'), save: r.parts.thumbnails });
  if (r.parts.attachments > 0) fixes.push({ id: 'attach', label: tn(r.attachments.length || 1, 'Remove the attached file', 'Remove the {n} attached files'), save: r.parts.attachments });
  fixes.sort((a, b) => b.save - a.save);
  /* (a file locked with a password can be measured, not changed) */
  if (r.locked) fixes.length = 0;
  const signed = looksSigned(rev.bytes);
  const list = <T,>(items: T[], row: (x: T) => string) => items.slice(0, 8).map(row).join('');
  body.innerHTML = `<div class="dreport szview">
    <header class="verdict ok"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM15 3v4h4"/></svg><div><h1>${esc(size(r.total))}</h1><p>${esc(t('{name}: {pages}', { name: d.name, pages: tn(rev.pageCount, '{n} page', '{n} pages') }))}</p></div></header>
    ${fixes.length && signed ? `<p class="hint szwarn">${esc(t('This PDF is signed: any of these changes breaks its signature.'))}</p>` : ''}
    ${r.locked ? `<p class="hint szwarn">${esc(t('This PDF is locked with a password. Save a copy without it to make it smaller.'))}</p>` : ''}
    ${fixes.length && r.parts.earlier > 0 ? `<p class="hint szwarn">${esc(t('Any of these also removes the earlier saves kept inside the file.'))}</p>` : ''}
    ${fixes.length ? `<div class="szfix">${fixes.map(f => `<button class="secondary press" data-fix="${f.id}">${esc(f.label)} <small>${esc(t('up to {size}', { size: size(f.save) }))}</small></button>`).join('')}</div>` : ''}
    <section class="dsec"><h2>${esc(t('What takes the space'))}</h2>${kinds.map(k => `<div class="szrow"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg><span>${esc(NAME[k])}</span>${bar(r.parts[k], r.total)}<b>${esc(size(r.parts[k]))}</b></div>`).join('')}</section>
    ${r.pictures.length ? `<section class="dsec"><h2>${esc(t('Biggest pictures'))}</h2>${r.partly ? `<p class="hint">${esc(t('Some page content was too large to check in full'))}</p>` : ''}${list(r.pictures, p => `<div class="szrow"><span>${p.w} × ${p.h}<small>${esc([FILTER(p.filter), p.pages.length ? tn(p.pages.length, 'page {pages}', 'pages {pages}', { pages: p.pages.slice(0, 4).join(', ') + (p.pages.length > 4 ? '…' : '') }) : ''].filter(Boolean).join(' · '))}</small></span>${bar(p.bytes, r.pictures[0].bytes)}<b>${esc(size(p.bytes))}</b></div>`)}</section>` : ''}
    ${r.fonts.length ? `<section class="dsec"><h2>${esc(t('Biggest fonts'))}</h2>${list(r.fonts, f => `<div class="szrow"><span>${esc(f.name)}<small>${esc(f.subset ? t('Only the letters used') : t('Whole font'))}</small></span>${bar(f.bytes, r.fonts[0].bytes)}<b>${esc(size(f.bytes))}</b></div>`)}</section>` : ''}
  </div>`;
  body.querySelector('.szfix')?.addEventListener('click', async e => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-fix]')?.dataset.fix; if (!id) return;
    const before = controller.current(d.id).bytes.length;
    const op = { kind: `size-${id}`, label: fixes.find(f => f.id === id)!.label, run: async (bytes: Uint8Array, signal?: AbortSignal) => {
      if (id === 'shrink') { const r2 = await (await import('../tools/optimize/compress')).compress(bytes, 'medium', undefined, signal); return r2.out.length < bytes.length ? r2.out : bytes; }
      /* (the document's attached files only: the rest of the file, thumbnails included, stays as it is) */
      if (id === 'attach') { const { PDFDocument, PDFName, PDFDict } = await import('pdf-lib'); const doc = await PDFDocument.load(bytes, { updateMetadata: false }); const names = doc.catalog.lookup(PDFName.of('Names')); if (names instanceof PDFDict) names.delete(PDFName.of('EmbeddedFiles')); doc.catalog.delete(PDFName.of('AF')); dropFileNotes(doc, PDFName, PDFDict); const { collectGarbage } = await import('../core/gc'); collectGarbage(doc); return doc.save(); }
      if (id === 'thumbs') { const { PDFDocument, PDFName } = await import('pdf-lib'); const doc = await PDFDocument.load(bytes, { updateMetadata: false }); for (const p of doc.getPages()) p.node.delete(PDFName.of('Thumb')); const { collectGarbage } = await import('../core/gc'); collectGarbage(doc); return doc.save(); }
      /* (tidy: written out again, keeping only what is in use: earlier saves and unused parts are left behind) */
      const { PDFDocument } = await import('pdf-lib'); const doc = await PDFDocument.load(bytes, { updateMetadata: false }); const { collectGarbage } = await import('../core/gc'); collectGarbage(doc); return doc.save();
    } };
    try { await controller.apply(d.id, op); } catch (err) { toast(t('That did not work: {reason}', { reason: (err as Error).message }), 'bad'); return; }
    const after = controller.current(d.id).bytes.length;
    toast(after < before ? t('{before} → {after}. Undo takes it back.', { before: size(before), after: size(after) }) : t('The file did not get smaller.'));
    void mountSize(body, still);
  });
}

/* files attached to a place on a page (a paper clip) go too, with their clips: the size promised counts them */
function dropFileNotes(doc: import('pdf-lib').PDFDocument, Name: typeof import('pdf-lib').PDFName, Dict: typeof import('pdf-lib').PDFDict) {
  for (const p of doc.getPages()) {
    p.node.delete(Name.of('AF'));
    const list = p.node.Annots();
    for (let i = (list?.size() ?? 0) - 1; i >= 0; i--) { const a = list!.lookup(i); if (a instanceof Dict && String(a.get(Name.of('Subtype'))) === '/FileAttachment') list!.remove(i); }
  }
}
