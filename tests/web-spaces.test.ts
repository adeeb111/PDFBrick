// @vitest-environment happy-dom
// Web Studio: a space put beside a link or bold words, or taken away there, is saved; every other space stays as the
// file has it. And a <pre> that starts with an empty line keeps it.
import { describe, it, expect } from 'vitest';
import { prepare, rebuild } from '../src/web/source';

const page = (b: string) => `<!DOCTYPE html>\n<html><head><title>x</title></head><body>${b}</body></html>`;
const save = (src: string, fn: (b: HTMLElement) => void) => {
  const p = prepare(page(src)), b = new DOMParser().parseFromString(`<body>${p.html}</body>`, 'text/html').body;
  /* (a browser does not read the line's end right behind <pre>; happy-dom does) */
  for (const e of b.querySelectorAll('pre')) if (e.firstChild?.nodeType === 3) e.firstChild.textContent = e.firstChild.textContent!.replace(/^\n/, '');
  fn(b);
  return /<body>([\s\S]*)<\/body>/.exec(rebuild(p.original, b, { managed: null }))![1];
};
const words = (n: Node | null, s: string) => { n!.textContent = s; };
describe('Web Studio: spaces', () => {
  it('a space beside bold words or a link comes and goes', () => {
    expect(save('<p>one<b>two</b> three</p>', b => words(b.querySelector('p')!.firstChild, 'one '))).toBe('<p>one <b>two</b> three</p>');
    expect(save('<p>see <a href="x">this</a> , now</p>', b => words(b.querySelector('p')!.lastChild, ', now'))).toBe('<p>see <a href="x">this</a>, now</p>');
    expect(save('<p>one <b>two</b> three</p>', b => { words(b.querySelector('b')!.firstChild, 'two '); words(b.querySelector('p')!.lastChild, 'three'); })).toBe('<p>one <b>two </b>three</p>');
  });
  it('a space between two links comes and goes', () => {
    expect(save('<p><a href="1">a</a><a href="2">b</a></p>', b => b.querySelector('p')!.insertBefore(document.createTextNode(' '), b.querySelectorAll('a')[1]))).toBe('<p><a href="1">a</a> <a href="2">b</a></p>');
    expect(save('<p><a href="1">a</a>\n  <a href="2">b</a></p>', b => b.querySelector('p')!.childNodes[1].remove())).toBe('<p><a href="1">a</a><a href="2">b</a></p>');
    expect(save('<p><a href="1">a</a> <!-- n --> <a href="2">b</a></p>', b => { for (const n of [...b.querySelector('p')!.childNodes]) if (n.nodeType === 3) n.remove(); })).toBe('<p><a href="1">a</a><!-- n --><a href="2">b</a></p>');
  });
  it('nothing else moves: lines, comments and indents between and inside tags stay as written', () => {
    const src = '\n  <!-- top -->\n  <nav>\n    <a href="1">one</a>\n    <a href="2">two</a> <!-- x -->\n    <a\nhref=3>three</a>\n  </nav>\n  <p>\n    Some   words\n    <b>bold</b>\n    and <i> more </i>.\n  </p>\n  <ul>\n    <li> a </li>\n    <li>b</li>\n  </ul>\n';
    expect(save(src, () => {})).toBe(src);
    expect(save(src, b => words(b.querySelector('li')!.firstChild, 'A'))).toBe(src.replace('<li> a </li>', '<li>A</li>'));
    expect(save(src, b => words(b.querySelectorAll('a')[1].firstChild, 'zwei'))).toBe(src.replace('two', 'zwei'));
  });
  it('a <pre> that starts with an empty line keeps it when its words change', () => {
    expect(save('<pre>\n\n  a\n b</pre>', b => words(b.querySelector('pre')!.firstChild, '\n  a\n B'))).toBe('<pre>\n\n  a\n B</pre>');
    expect(save('<pre>\n  a</pre>', b => words(b.querySelector('pre')!.firstChild, '  A'))).toBe('<pre>\n  A</pre>');
    expect(save('<pre>\n\n  a</pre><p>x</p>', b => words(b.querySelector('p')!.firstChild, 'y'))).toBe('<pre>\n\n  a</pre><p>y</p>');
    expect(save('<pre>\n\n  a <b>x</b></pre>', b => words(b.querySelector('b')!.firstChild, 'y'))).toBe('<pre>\n\n  a <b>y</b></pre>');
  });
});
