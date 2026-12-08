// What the dry run checks in each file: parts that will not carry over (for Office files, the same list Write, Sheets
// and Slides warn about when a file opens), and PDFs that need a password or have no text yet.
import type { PDFDict as Dict, PDFDocument as Doc } from 'pdf-lib';
import type { Probe } from './dryrun';
import { t, tn } from '../i18n/i18n';

export const appProbe: Probe = {
  async losses(it, bytes) {
    const ext = it.name.split('.').pop()!.toLowerCase();
    if (ext === 'rtf' || ext === 'odt') {
      const D = await import('../formats/documents'), left: import('../formats/documents').LeftOut = {};
      if (ext === 'rtf') D.rtfToHtml(new TextDecoder('windows-1252').decode(bytes), left); else await D.odtToHtml(bytes, left);
      return [...(left.pictures ? [tn(left.pictures, '{n} picture', '{n} pictures')] : []), ...(left.notes ? [tn(left.notes, '{n} note', '{n} notes')] : [])];
    }
    if (ext === 'ods') { await (await import('../formats/documents')).odsToRows(bytes); return [t('formulas (their last values are used)')]; }
    if (!['docx', 'xlsx', 'xlsm', 'pptx'].includes(ext)) return [];
    const out = (await import('../office/losses')).officeLosses(it.name, bytes);
    // links to other workbooks cannot be worked out here: their last saved values are used
    if (ext.startsWith('xls')) {
      const { unzipSync } = await import('fflate');
      let linked = false;
      try { unzipSync(bytes, { filter: f => { linked ||= /^xl\/externalLinks\//.test(f.name); return false; } }); } catch { /* officeLosses says it could not check */ }
      if (linked) out.push(t('links to other workbooks (their last saved values are used)'));
    }
    return out;
  },
  async pdf(bytes) {
    const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib');
    let d: Doc;
    try { d = await PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) { if (/encrypt/i.test((e as Error).message)) return { encrypted: true, hasText: false }; throw e; }
    d.getPages();
    // a page with text uses a font; a scan has pictures only
    const font = PDFName.of('Font');
    const hasText = d.context.enumerateIndirectObjects().some(([, o]) => {
      const x = o instanceof PDFDict ? o : (o as { dict?: unknown }).dict instanceof PDFDict ? (o as unknown as { dict: Dict }).dict : null;
      if (!x) return false;
      if (x.get(PDFName.of('Type')) === font || x.has(font)) return true;
      const r = x.get(PDFName.of('Resources'));
      return r instanceof PDFDict && r.has(font);
    });
    return { encrypted: false, hasText };
  },
};
