// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { replaceInHtml, literal } from '../src/text/replace';

describe('find and replace in rich text', () => {
  it('finds a word that is part bold and part plain, once, and keeps the tags', () => {
    const r = replaceInHtml('<p>The <b>Ott</b>awa office and Ottawa lab</p>', literal('ottawa', false), 'Toronto');
    expect(r.n).toBe(2);
    expect(r.html).toBe('<p>The <b>Toronto</b> office and Toronto lab</p>');
  });
  it('does not join words across paragraphs or cells', () => {
    const r = replaceInHtml('<p>ab</p><p>cd</p><table><tbody><tr><td>ab</td><td>cd</td></tr></tbody></table>', literal('bc', true), 'X');
    expect(r.n).toBe(0);
  });
  it('a match over three pieces leaves the middle empty', () => {
    const r = replaceInHtml('<p>x<i>ab</i><u>cd</u>ef y</p>', literal('abcdef', true), 'Z');
    expect(r.n).toBe(1);
    expect(r.html).toBe('<p>x<i>Z</i><u></u> y</p>');
  });
});
