// What the dry run checks in each file: Office parts that will not carry over (the same list Write, Sheets and Slides
// warn about when a file opens), and PDFs that need a password or have no text yet.
import type { Probe } from './dryrun';

export const appProbe: Probe = {
  async losses(it, bytes) {
    if (!['word', 'sheet', 'slides'].includes(it.kind) || !/\.(docx|xlsx|xlsm|pptx)$/i.test(it.name)) return [];
    const { officeLosses } = await import('../office/losses');
    return officeLosses(it.name, bytes);
  },
  async pdf(bytes) {
    const { PDFDocument } = await import('pdf-lib');
    try { await PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) { if (/encrypt/i.test((e as Error).message)) return { encrypted: true, hasText: false }; throw e; }
    // a page with text uses a font; a scan has pictures only
    const head = new TextDecoder('latin1').decode(bytes.length > 8_000_000 ? bytes.subarray(0, 8_000_000) : bytes);
    return { encrypted: false, hasText: /\/Font\b/.test(head) };
  },
};
