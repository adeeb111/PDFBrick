// @vitest-environment happy-dom
// Notes going out: one damaged picture does not stop a Markdown or Evernote export.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportMarkdown, exportEnex } from '../src/notes/interop';
import { newNotebook } from '../src/notes/store';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('notebook export with a damaged picture', () => {
  const nb = newNotebook('Book', 'Sec');
  nb.sections[0].pages[0].title = 'Page';
  nb.sections[0].pages[0].html = `<p>before <img src="data:image/png;base64,@@@not-base64" alt="broken"> <img src="data:image/png;base64,${PNG}" alt="good"> after</p>`;
  it('Markdown: the page is written, with the good picture and without the damaged one', async () => {
    const files = unzipSync(await exportMarkdown(nb, async () => null));
    const md = strFromU8(files['Book/Sec/Page.md']);
    expect(md).toContain('before');
    expect(md).toContain('after');
    expect(Object.keys(files).filter(k => k.includes('_resources/'))).toHaveLength(1);
  });
  it('Evernote: the note is written, the damaged picture said in its place', async () => {
    const enex = strFromU8(await exportEnex(nb, async () => null));
    expect(enex).toContain('before');
    expect(enex.match(/<resource>/g)).toHaveLength(1);
    expect(enex).toContain('broken');
  });
});
