import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const d = await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false });
  const v = await ctx.form('Edit metadata', [
    { k: 'text', id: 'title', label: 'Title', value: d.getTitle() ?? '' },
    { k: 'text', id: 'author', label: 'Author', value: d.getAuthor() ?? '' },
    { k: 'text', id: 'subject', label: 'Subject', value: d.getSubject() ?? '' },
    { k: 'text', id: 'keywords', label: 'Keywords (comma separated)', value: d.getKeywords() ?? '' },
    { k: 'text', id: 'creator', label: 'Created with', value: d.getCreator() ?? '' },
    { k: 'text', id: 'producer', label: 'Producer', value: d.getProducer() ?? '' },
    { k: 'note', text: `Created ${d.getCreationDate()?.toLocaleString() ?? 'unknown'} · Changed ${d.getModificationDate()?.toLocaleString() ?? 'unknown'}` },
  ], 'Save metadata');
  if (!v) return;
  await ctx.controller.apply(id, {
    kind: 'metadata', label: 'Changed metadata',
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      doc.setTitle(String(v.title)); doc.setAuthor(String(v.author)); doc.setSubject(String(v.subject));
      doc.setKeywords(String(v.keywords).split(',').map(s => s.trim()).filter(Boolean));
      doc.setCreator(String(v.creator)); doc.setProducer(String(v.producer)); doc.setModificationDate(new Date());
      return doc.save();
    },
  });
  ctx.toast('Metadata saved.');
}
