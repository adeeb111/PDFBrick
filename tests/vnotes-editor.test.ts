// @vitest-environment happy-dom
// Visual notes' boxes on screen: no marks are shown, and moving parts about never loses one.
import { expect, it } from 'vitest';
import { marksFrom, sheetsOf } from '../src/vnotes/blocks';
import { notesEditor } from '../src/vnotes/editor';
import { parseNotes } from '../src/vnotes/parse';

const SRC = '# T\n> s\n## One\nw1 **b**\n- w2\n  - w3\n\n!tip w4\n\n## Two\n| w5 | x |\n|---|---|\n| y | z |\n```\nw6\n```\n---\n!remember w7\n\n## Three\n```flow\nw8 -- l --> q\n```\n!warning w9';
const open = () => { const list = document.createElement('div'), bar = document.createElement('div'); document.body.append(list, bar); let n = 0; return { list, bar, ed: notesEditor(list, bar, sheetsOf(parseNotes(SRC)), () => { n++; }), count: () => n }; };
const press = (el: Element | null) => (el as HTMLElement).click();

it('shows words in fields, and no mark of any kind', () => {
  const { list, bar } = open(), seen = [...list.querySelectorAll('input, textarea')].map(x => (x as HTMLInputElement).value).join('\n') + list.textContent + bar.textContent;
  expect(seen).not.toMatch(/->|\||\*\*|==|#|```|^\s*!/m); expect(list.querySelector('[data-p="0.0.0:x"] b')!.textContent).toBe('b');
  for (const b of list.querySelectorAll('button')) expect(b.getAttribute('aria-label') || b.textContent).toBeTruthy();
});
it('moves every part anywhere without losing one, and the way back leads to the start', () => {
  const { list, ed, count } = open(), start = marksFrom(ed.sheets()); let n = 11; const pick = (k: number) => (n = (n * 1103515245 + 12345) % 2147483648) % k;
  for (let i = 0; i < 20; i++) {
    const all = [...list.querySelectorAll('[data-up]:not([disabled]), [data-down]:not([disabled])')], b = all[pick(all.length)] as HTMLElement, was = JSON.stringify(ed.sheets()); press(b);
    const s = JSON.stringify(ed.sheets()); expect(s).not.toBe(was);
    for (let w = 1; w < 10; w++) expect(s.split(`w${w}`).length, `w${w}`).toBe(was.split(`w${w}`).length);
    for (const h of ['One', 'Two', 'Three']) expect(s.split(h).length).toBe(2);
    /* (a page with nothing on it is not kept) */
    if (ed.sheets().every(p => p.sections.length)) expect(marksFrom(sheetsOf(parseNotes(marksFrom(ed.sheets()))))).toBe(marksFrom(ed.sheets()));
  }
  expect(count()).toBe(20); for (let i = 0; i < 25; i++) ed.undo(); expect(marksFrom(ed.sheets())).toBe(start);
});
it('adds each kind after the cursor, and takes a part away', () => {
  const { list, bar, ed } = open(); ed.goTo('0.0.1');
  for (const k of ['text', 'list', 'steps', 'table', 'flow', 'tip', 'remember', 'warning', 'definition', 'takeaway', 'code']) press(bar.querySelector(`[data-add="${k}"]`));
  expect(ed.sheets()[0].sections[0].parts.map(p => p.k)).toEqual(['text', 'list', 'list', 'list', 'table', 'flow', 'callout', 'callout', 'callout', 'callout', 'callout', 'code']);
  press(bar.querySelector('[data-add="page"]')); expect(ed.sheets().length).toBe(3); expect(ed.sheets()[1].title).toBe('T');
  press(list.querySelector('[data-rm="1"]')); expect(ed.sheets().length).toBe(2); ed.undo(); expect(ed.sheets().length).toBe(3);
});
