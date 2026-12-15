// One line of text ready to draw into a PDF: put in the order it is seen (right-to-left words and the numbers and Latin
// words among them, by the bidi rules), each part in a font that has its letters (the asked-for one, the bundled
// fallbacks, then the PC's installed fonts), and shaped. Used where PDFBrick writes plain text lines itself (Text to
// PDF, stamps, sheets as PDF); Write documents are laid out by the browser, which does the same.
import { bidiRuns, type EmbeddedFont, type Shaped } from './embed';
import { facesFor, type LoadedFace } from './fonts';
import { tn } from '../i18n/i18n';

export interface LinePiece { ef: EmbeddedFont; sh: Shaped; /** where the piece starts, in em (times the size gives points) */ x: number }
export interface ShapedLine { pieces: LinePiece[]; /** in em */ width: number; /** characters no font here has, drawn as empty boxes */ missing: string[] }

const drawn = (c: number) => c > 32 && !(c >= 0x200b && c <= 0x200f) && c !== 0xfe0f && c !== 0x200d;

export async function shapeLine(text: string, family: string, bold: boolean, italic: boolean, embed: (f: LoadedFace) => Promise<EmbeddedFont>): Promise<ShapedLine> {
  const pieces: LinePiece[] = [], missing: string[] = [];
  let x = 0;
  for (const run of bidiRuns(text)) {
    const parts = await facesFor(run.s, family, bold, italic);
    /* (no font could be read at all: nothing of this is drawn) */
    if (!parts.length) missing.push(...[...run.s].filter(ch => drawn(ch.codePointAt(0)!)));
    for (const p of run.rtl ? parts.reverse() : parts) {
      for (const ch of p.s) { const c = ch.codePointAt(0)!; if (drawn(c) && !p.face.fk.hasGlyphForCodePoint(c)) missing.push(ch); }
      const ef = await embed(p.face), sh = ef.shape(p.s, run.rtl ? 'rtl' : 'ltr');
      pieces.push({ ef, sh, x });
      x += sh.width / ef.upem;
    }
  }
  return { pieces, width: x, missing };
}

/** Characters left as empty boxes in the PDFs made since the last call (no font on this PC has them), for telling the
 *  person once the PDF is made. */
const boxes = new Set<string>();
export const noteMissing = (chars: string[]) => chars.forEach(c => boxes.add(c));
export function takeMissing(): string[] { const out = [...boxes]; boxes.clear(); return out; }
/** The sentence that says so, or '', in the chosen language (it was built in English, and stayed English in a
 *  translated window). */
export function missingSentence(chars: string[]): string {
  if (!chars.length) return '';
  return tn(chars.length, '{n} character ({chars}) could not be drawn: no font on this computer has it, so it shows as an empty box.',
    '{n} characters ({chars}) could not be drawn: no font on this computer has them, so they show as empty boxes.', { chars: `${chars.slice(0, 8).join(' ')}${chars.length > 8 ? ' …' : ''}` });
}
