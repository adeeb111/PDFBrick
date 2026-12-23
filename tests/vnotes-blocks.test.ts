// @vitest-environment happy-dom
// Visual notes as boxes: what was kept opens as boxes and is kept again without a change, and typed words stay words.
import { describe, expect, it } from 'vitest';
import { alone, cutRuns, marksFrom, pagesFrom, plainText, readFlow, readText, sheetsOf, writeFlow, writeText, type Part, type Sheet } from '../src/vnotes/blocks';
import { flowOf, parseNotes, runs, type Page, type Run } from '../src/vnotes/parse';

const bare = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'line' || k === 'at' ? undefined : x)));
const SAMPLES: Record<string, string> = {
  'two pages, one title': '# A\n> under\n## x\nhi\n---\n## y\nthere\n---\n> only a line',
  'two titles': '# A\n## x\n- a\n\n# B\n> b\n## y\n1. b',
  'wide sections': '# T\n![wide]\n## One\n| a | b |\n|---|---|\n| 1 | |\n\n![wide]\nno heading, wide\n\n## Two\nx',
  'nested lists': '# T\n## L\n- one\n  - two\n    - three\n- four\n1. first\n   - under\n2. second\n- again',
  'a table with empty and missing cells': '# T\n## S\n| | A | B |\n|---|---|---|\n| | | |\n| x |\n| ` a ` | **b** | ==c== |',
  'code with fences inside': '# T\n## S\n`````js\n```\nlet a = "|";\n\n# not a title\n---\n```\n`````\nafter',
  'flows': '# T\n## S\n```flow\nA --> B --> C\n```\n```mermaid\ngraph LR\na[Start here] -- yes --> b(End)\na -- no --> c{Stop}\nlone\n```',
  'callouts inside and alone': '# T\n## S\nwords\n!tip in it\n  and more\n  - with a point\n- a list after\n\n!remember alone\n\n!warning\nwords with no heading\n\nmore words\n!definition: alone too',
  'words before the title': 'words\n# T\nmore\n## S',
  'from the right': '# عنوان\n> سطر\n## قسم\n1. خطوة **مهمة**\n!tip نصيحة',
  'odd marks': '# T\n## S\n***x*** and a ** b ` c == d\n*** \n****\n-not a list\n\n#not a title',
  'no title at all': '## S\n- a',
  'ordinary writing': 'Tea\nhot\n\nHow\n1. Boil\n2. Pour\n\nName | What\nA | b\n\nTip: Slowly.\n\nStart -> End (now)',
  'nothing': '',
};
describe('Visual notes: the boxes', () => {
  for (const [name, src] of Object.entries(SAMPLES)) it(`opens and keeps: ${name}`, () => {
    const pages = parseNotes(src), sheets = sheetsOf(pages), kept = marksFrom(sheets);
    expect(bare(parseNotes(kept))).toEqual(bare(pages));
    expect(marksFrom(sheetsOf(parseNotes(kept)))).toBe(kept);
  });
  it('what is drawn from the boxes is what is drawn from what is kept', () => {
    for (const [name, src] of Object.entries(SAMPLES)) { if (/cells|nothing/.test(name)) continue; const s = sheetsOf(parseNotes(src)); expect(bare(pagesFrom(s).pages.filter(p => p.title || p.sections.length)), name).toEqual(bare(parseNotes(marksFrom(s)).filter(p => p.title || p.sections.length))); }
  });
  it('typed words stay as typed, whatever they look like', () => {
    const odd = ['- a', '• b', '1. c', '# d', '## d', '> e', '| f | g |', '---', '```', '!tip h', '![wide]', '**i**', '==j==', '`k`', 'a -- b --> c', ':l', '|', '***', '=', '`', '- - -', 'graph x', '[y]', 'z (z)', 'Tip: m'];
    const typed = (s: string) => writeText([{ t: s }]);
    const parts: Part[] = [{ k: 'text', text: odd.map(typed).join('\n') }, { k: 'list', ordered: false, items: odd.map((s, i) => ({ text: typed(s), depth: i % 3 && i ? 1 : 0 })) }, { k: 'table', rows: [...odd.map(s => [typed(s), typed(s)]), ['', ''], ['---', '---']] }, { k: 'callout', kind: 'tip', text: odd.map(typed).join('\n') }];
    const back = sheetsOf(parseNotes(marksFrom([{ title: '# d', sub: '> e', sections: [{ title: '![wide]', wide: false, parts }, { title: '', wide: true, parts }] }])));
    expect(back).toEqual([{ title: '# d', sub: '> e', sections: [{ title: '![wide]', wide: false, parts }, { title: '', wide: true, parts }] }]);
    expect(plainText((back[0].sections[0].parts[0] as { text: string }).text)).toBe(odd.join('\n'));
    for (const s of odd) expect(runs(typed(s))).toEqual([{ t: s }]);
  });
  it('lists and tables side by side stay two, and an empty title or section is kept', () => {
    const l = (): Part => ({ k: 'list', ordered: true, items: [{ text: 'a', depth: 0 }] }), tb = (): Part => ({ k: 'table', rows: [['a'], ['']] });
    const s: Sheet[] = [{ title: 'T', sub: '', sections: [{ title: 'S', wide: false, parts: [l(), l(), tb(), tb()] }, { title: '', wide: false, parts: [] }, { title: '', wide: false, parts: [l()] }] }, { title: '', sub: '', sections: [{ title: '', wide: false, parts: [l()] }] }];
    expect(sheetsOf(parseNotes(marksFrom(s)))).toEqual(s);
    expect(alone({ title: '', wide: true, parts: [{ k: 'callout', kind: 'tip', text: '' }] })).toBe(true);
  });
  it('bold, highlight and code beside odd characters come back the same', () => {
    const bits = ['a', '*', '**', '=', '==', '`', ' b ', '|', 'x*', '*y'], looks: Partial<Run>[] = [{}, { b: true }, { hl: true }, { code: true }];
    let n = 7; const pick = (k: number) => (n = (n * 1103515245 + 12345) % 2147483648) % k;
    for (let i = 0; i < 3000; i++) {
      const rs: Run[] = []; for (let j = 0; j < 1 + pick(5); j++) { let lk = pick(4); if (j && JSON.stringify({ ...rs[j - 1], t: '' }) === JSON.stringify({ t: '', ...looks[lk] })) lk = (lk + 1) % 4; rs.push({ t: bits[pick(bits.length)] + bits[pick(bits.length)], ...looks[lk] }); }
      expect(readText(writeText(rs)), JSON.stringify(rs)).toEqual(rs);
    }
    expect(cutRuns([{ t: 'ab' }, { t: 'cd', b: true }], 3)).toEqual([[{ t: 'ab' }, { t: 'c', b: true }], [{ t: 'd', b: true }]]);
  });
  it('a diagram: a row of boxes, or its arrows when it branches', () => {
    expect(readFlow('A --> B\nB -- then --> C')).toEqual({ boxes: ['A', 'B', 'C'], labels: ['', 'then'] });
    expect(readFlow('A --> B\nA -- no --> C')).toEqual({ arrows: [{ a: 'A', label: '', b: 'B' }, { a: 'A', label: 'no', b: 'C' }] });
    for (const f of [{ boxes: ['Water (hot)', 'a --> b', 'graph x', '[y]', 'c-', 'c-'], labels: ['x -- y', '', '->', '-', ''] }, { boxes: ['Same', 'Same', 'Same'], labels: ['', 'b', ''].slice(0, 2) }, { boxes: ['One'], labels: [] }, { arrows: [{ a: 'A (1)', label: '', b: 'B' }, { a: 'A (1)', label: 'l', b: 'C' }, { a: 'D', label: '', b: '' }] }]) expect(readFlow(writeFlow(f))).toEqual(f);
    expect(readFlow(writeFlow({ boxes: ['A', '', 'B'], labels: ['go', ''] }))).toEqual({ boxes: ['A', 'B'], labels: ['go'] });
    expect([...flowOf('a[Start (x)] --> b').labels]).toEqual([['a', 'Start (x'], ['b', 'b']]);
  });
  it('a place on the page points at the box it was written in', () => {
    const { pages, places } = pagesFrom(sheetsOf(parseNotes('# T\n## S\nwords\n- a\n\n!tip x') as Page[]));
    expect(places[pages[0].at!]).toBe('0'); expect(pages[0].sections[0].blocks.map(b => places[b.at!])).toEqual(['0.0.0', '0.0.1']); expect(places[pages[0].sections[1].line]).toBe('0.1');
  });
});
