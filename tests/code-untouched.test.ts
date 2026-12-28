// @vitest-environment happy-dom
// A code block only looked at keeps its colours and its language, so its file is not marked as changed (src/text/code.ts).
import { expect, it } from 'vitest';
import { codeHtml, codeIn, recolour } from '../src/text/code';

it('only the blocks whose words changed are coloured again', async () => {
  const ed = document.createElement('div'); document.body.append(ed);
  const flow = 'flowchart LR\n  A[Start] --> B[End]';
  expect((await codeHtml(flow, 'auto')).lang).not.toBe('mermaid'); /* what a guess makes of it */
  ed.innerHTML = (await codeHtml(flow, 'mermaid')).html + (await codeHtml('const a = 1;', 'javascript')).html;
  const before = ed.innerHTML, was = codeIn(ed);
  await recolour(ed, () => true, was); expect(ed.innerHTML).toBe(before);
  const [a, b] = ed.querySelectorAll<HTMLElement>('[data-code]');
  a.textContent = `${flow}\n  B --> C`; b.textContent = '{"a": 1}';
  await recolour(ed, () => false, was); expect(ed.querySelectorAll('[data-code]')[1]).toBe(b); /* another file is shown by now */
  await recolour(ed, () => true, was);
  const [x, y] = ed.querySelectorAll<HTMLElement>('[data-code]');
  expect([x.dataset.code, x.textContent!.includes('B --> C'), y.dataset.code]).toEqual(['mermaid', true, 'json']);
});
