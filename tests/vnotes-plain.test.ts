// @vitest-environment happy-dom
// Visual Notes in ordinary writing: no marks to learn, the same page as with them.
import { expect, it } from 'vitest';
import { parseNotes } from '../src/vnotes/parse';
import { arrange, hasMarks, pageOf, withoutMarks } from '../src/vnotes/plain';

const MARKS = '# Concept\n\n!definition One sentence.\n\n## How it works\n```flow\nStart --> Step\nStep -- yes --> Result\n```\n\n## Example\nA short, real example.\n\n!tip Saves time.';
it('the templates\' marks become ordinary writing that is read the same, and point at their own lines', () => {
  const s = withoutMarks(MARKS, parseNotes);
  expect(s).toBe('Concept\n\nDefinition: One sentence.\n\nHow it works\nStart -> Step\nStep -> Result (yes)\n\nExample\nA short, real example.\n\nTip: Saves time.');
  const [p] = parseNotes(s);
  expect(p.title).toBe('Concept'); expect(p.sections.map(x => s.split('\n')[x.line])).toEqual(['Definition: One sentence.', 'How it works', 'Example', 'Tip: Saves time.']);
});
it('tables, full width, steps, a second page and a line under the title', () => {
  const s = withoutMarks('# A or B\n> Which one\n\n![wide]\n## Side by side\n| | A | B |\n|---|---|---|\n| Speed | Fast | Slow |\n\n## Steps\n1. One\n2. Two\n---\n## More\nwords here', parseNotes);
  expect(hasMarks(s)).toBe(false); expect(s).not.toMatch(/!\[|\|---/);
  const p = parseNotes(s); expect(p.length).toBe(2); expect(p[0]).toMatchObject({ title: 'A or B', sub: 'Which one' }); expect(p[0].sections[0]).toMatchObject({ title: 'Side by side', wide: true });
  expect(p[0].sections[0].blocks[0]).toMatchObject({ k: 'table', head: ['', 'A', 'B'], rows: [['Speed', 'Fast', 'Slow']] });
});
it('what cannot be said without its marks stays as it was', () => {
  const s = '# T\n## S\n```js\na\n\nb\n```'; expect(withoutMarks(s, parseNotes)).toBe(s);
});
it('pasted prose is laid out without AI, with every sentence kept', () => {
  const s = arrange('Photosynthesis is a way plants make food from light. It happens in the leaves. First, the leaf takes in light. Then water is split. Finally sugar is made. Never keep a plant in the dark for long. Remember that roots drink too.');
  const [p] = parseNotes(s); expect(p.title).toBe('Photosynthesis');
  expect(p.sections.map(x => x.title || (x.blocks[0] as { kind: string }).kind)).toEqual(['definition', 'Key points', 'Steps', 'warning', 'remember']);
  for (const w of ['in the leaves', 'takes in light', 'water is split', 'sugar is made', 'in the dark', 'roots drink']) expect(s.toLowerCase()).toContain(w);
  expect(arrange('Tea\n\nHow\n1. Boil\n2. Pour')).toBe('Tea\n\nHow\n1. Boil\n2. Pour');
});
it('a model\'s answer is used only when it is a page', () => {
  expect(pageOf('Here you go:\n# Tea\n## How\n- Boil')).toBe('# Tea\n## How\n- Boil'); expect(pageOf('```markdown\n# Tea\n- Boil\n```')).toContain('# Tea'); expect(pageOf('I cannot do that.')).toBeNull();
});
it('a diagram of three steps on one line has three boxes and no label', async () => {
  const { drawNotes, DEFAULT_STYLE } = await import('../src/vnotes/render');
  const svg = drawNotes(parseNotes('Tea\n\nHow\nBoil -> Steep -> Pour'), DEFAULT_STYLE, { remember: 'r', tip: 't', takeaway: 'k', warning: 'w', definition: 'd' } as never, (s, z) => s.length * z * 0.5)[0].svg;
  for (const w of ['Boil', 'Steep', 'Pour']) expect(svg).toContain(w); expect(svg).not.toMatch(/&gt; ?Steep|> Steep/);
});
