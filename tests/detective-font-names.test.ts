// PDF Detective's font table shows font names as they read: "#20" and other #xx escapes in a PDF name are decoded
// (a space, a comma, UTF-8 letters), not shown raw.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { investigate } from '../src/inspect/detective';

const none = { toPromise: async () => [] };
const renderer = { withDoc: async (_b: unknown, fn: (e: unknown, d: unknown) => unknown) => fn({ getDocumentJavaScriptActions: () => none, getAttachments: () => none }, {}) } as never;

describe('Detective: font names', () => {
  it('decodes #xx escapes in font names', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), c = d.context;
    const fonts = ['Arial#20Bold', 'ABCDEF+Times#2cItalic', 'Lowercase#2dhex', '#E6#B8#B8#E3#82#B4#E3#82#B7#E3#83#83#E3#82#AF', 'Bad#zzEscape'];
    /* names written raw in the file, as a PDF maker writes them */
    const src = new TextDecoder('latin1').decode(await (async () => {
      fonts.forEach((_, i) => p.node.set(PDFName.of(`F${i}`), c.register(c.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: PDFName.of(`PLACEHOLDER${i}`) }))));
      return d.save({ useObjectStreams: false });
    })());
    const raw = fonts.reduce((s, f, i) => s.replace(`/PLACEHOLDER${i}`, `/${f}`), src);
    const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
    const r = await investigate(bytes, renderer);
    const names = r.find(s => s.id === 'fonts')!.rows!.map(row => row[0]).sort();
    expect(names).toEqual(['Arial Bold', 'Bad#zzEscape', 'Lowercase-hex', 'Times,Italic', '游ゴシック'].sort());
  });
});
