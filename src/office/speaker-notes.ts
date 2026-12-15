// A slide's speaker notes as Edit shows them: in their own strip under the slide (PowerPoint's notes pane), never on the
// slide. They are the slide's sticky notes, which a PowerPoint file's notes part comes in as and is saved back from.
import { uid, type DPage } from '../draw/model';

/** The words of a slide's speaker notes (its sticky notes, one after another, as saving to PowerPoint joins them). */
export function notesText(p: DPage): string {
  return p.notes.map(n => n.text).join('\n');
}

/** The slide with these speaker notes: they go into its first sticky note, and any others are folded into it, so the
 *  notes part saved back has exactly the words in the strip. Empty words take the notes away. */
export function setNotesText(p: DPage, text: string): void {
  if (!text.trim()) { p.notes = []; return; }
  const first = p.notes[0];
  p.notes = [first ? { ...first, text } : { id: uid('DN:'), text, x: 10, y: 10 }];
}
