// @vitest-environment happy-dom
/* Fixes from the 1.1 bug hunt in Notes. */
import { describe, it, expect } from 'vitest';
import { searchNotebook } from '../src/notes/store';
import { importNotes } from '../src/notes/interop';

describe('notes', () => {
  it('a search shows the words round the match, accents before it or not', () => {
    const html = `<p>${'é'.repeat(200)} needle ${'b'.repeat(200)}</p>`;
    const nb = { id: 'n', name: 'N', at: 1, sections: [{ id: 's', name: 'S', pages: [{ id: 'p', title: 'T', html, at: 1 }] }] };
    for (const form of ['NFC', 'NFD'] as const) {
      nb.sections[0].pages[0].html = html.normalize(form);
      expect(searchNotebook(nb as never, 'needle')[0].snippet).toContain('needle');
    }
  });
  it('a JSON file that is not a note is said, not skipped without a word', async () => {
    const r = await importNotes([{ name: 'a.txt', bytes: new TextEncoder().encode('Hello') }, { name: 'x.json', bytes: new TextEncoder().encode('[1]') }], 'In');
    expect(typeof r === 'string' ? r : r.notes.join(' ')).toMatch(/x\.json could not be read/);
  });
});
