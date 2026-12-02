// @vitest-environment happy-dom
// Folder search reads HTML as its words, not its tags (PT-266).
import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import { textUnits } from '../src/search/extract';

describe('folder search, HTML', () => {
  it('indexes the text without tags, styles or scripts, with entities decoded', () => {
    const html = strToU8('<html><head><style>p { color: red }</style><script>var div = 1;</script></head><body><p>Our <b>quick</b> brown fox &amp; friends at the caf&eacute;.</p><p class="x">Next &#233;t&#xE9;</p></body></html>');
    const u = textUnits('e.html', html).map(x => `${x.where}: ${x.text}`);
    expect(u).toEqual(['Paragraph 1: Our quick brown fox & friends at the café.', 'Paragraph 2: Next été']);
  });
});
