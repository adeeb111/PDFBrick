// @vitest-environment happy-dom
// Underline and strike-through show on all the words inside them, also on words with a font of their own: a Word file's
// tracked changes came out in the PDF with the deleted and the added words run together, nothing struck through.
import { expect, it } from 'vitest';
import { decoOf } from '../src/text/layout';

it('a line round formatted words is found from the words', () => {
  const box = document.createElement('div');
  box.innerHTML = '<p><del style="text-decoration-line:line-through"><span id="a" style="font-family:Arial">2025</span></del><ins style="text-decoration-line:underline"><span><b id="b">2026</b></span></ins> <span id="c">and</span> <u style="text-decoration-line:underline"><s id="d" style="text-decoration-line:line-through">both</s></u></p>';
  document.body.append(box);
  const of = (id: string) => decoOf(box.querySelector(`#${id}`)!, box);
  expect(of('a')).toContain('line-through'); expect(of('a')).not.toContain('underline');
  expect(of('b')).toContain('underline');
  expect(of('c').replace('none', '').trim()).toBe('');
  expect(of('d')).toContain('line-through'); expect(of('d')).toContain('underline');
});
