// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { notesFromHtml, parseNotes } from '../src/vnotes/parse';

it('a Write code block with a line starting with ``` stays one code block in Visual Notes', () => {
  const md = notesFromHtml('<h1>Doc</h1><pre>Markdown example:\n```js\nlet a = 1;\n```</pre><h2>After</h2><p>Plain text after.</p>');
  const [page] = parseNotes(md);
  const blocks = page.sections.flatMap(s => s.blocks);
  const code = blocks.filter(b => b.k === 'code');
  expect(code).toHaveLength(1);
  expect((code[0] as { text: string }).text).toBe('Markdown example:\n```js\nlet a = 1;\n```');
  expect(page.sections.map(s => s.title)).toContain('After');
  expect(JSON.stringify(blocks)).toContain('Plain text after.');
});

it('an ordinary ``` block still opens and closes as before', () => {
  const [page] = parseNotes('# T\n```\ncode here\n```\nText');
  const blocks = page.sections.flatMap(s => s.blocks);
  expect(blocks[0]).toMatchObject({ k: 'code', text: 'code here' });
  expect(JSON.stringify(blocks)).toContain('Text');
});

it('a code block as Write makes it is code, line by line, and words loose in a box stay', () => {
  const md = notesFromHtml('<div data-code="js"><span style="color:red">let</span> total = 41;<br>show(total);</div><div>Loose <b>words</b> here<p>Then a paragraph</p>and more</div>');
  const blocks = parseNotes(md)[0].sections.flatMap(s => s.blocks);
  expect((blocks.find(b => b.k === 'code') as { text: string }).text).toBe('let total = 41;\nshow(total);');
  expect(blocks.filter(b => b.k === 'p').map(b => (b as { text: string }).text)).toEqual(['Loose words here', 'Then a paragraph', 'and more']);
});
