// @vitest-environment happy-dom
/* What may not be copied stays uncopied wherever the selection starts: inside a line, on the whole page, or Ctrl+A. */
import { it, expect, beforeEach } from 'vitest';
import { pageWordsSelected } from '../src/reader/select-end';

beforeEach(() => { document.body.innerHTML = '<header>Menu</header><div class="page"><div class="tlayer"><span>First line</span><span>Second line</span></div></div><aside>Side panel</aside>'; });
const select = (from: Node, to = from) => { const r = document.createRange(); r.setStart(from, 0); r.setEnd(to, to.childNodes.length); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
it('sees the words of a page in every kind of selection', () => {
  for (const at of ['.tlayer', '.tlayer span', 'body', '.page']) { select(document.querySelector(at)!); expect(pageWordsSelected(), at).toBe(true); }
  select(document.querySelector('header')!, document.querySelector('aside')!); expect(pageWordsSelected()).toBe(true);
});
it('leaves other text alone', () => {
  select(document.querySelector('aside')!); expect(pageWordsSelected()).toBe(false); getSelection()!.removeAllRanges(); expect(pageWordsSelected()).toBe(false);
});
