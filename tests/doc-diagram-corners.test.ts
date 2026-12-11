// @vitest-environment happy-dom
// Doc to Diagram, hardened: the corners of each kind (steps, decisions, timeline, links, outline), labels kept word for
// word, other languages, Write's own headings, and every diagram made opening in Draw.
import { describe, it, expect } from 'vitest';
import { diagramsOf, MAX_BOXES, type DocDiagram } from '../src/draw/fromdoc';
import { docTextFromHtml } from '../src/draw/fromdoc-html';
import { fileNameOf } from '../src/draw/fromdoc-ui';
import { parseMermaid } from '../src/draw/mermaid';
import { readMermaid } from '../src/formats/diagrams';

const first = (s: string, title = '') => diagramsOf(s, title)[0];
const of = (s: string, kind: DocDiagram['kind'], title = '') => diagramsOf(s, title).find(d => d.kind === kind);
const labels = (d: DocDiagram | undefined) => (d ? parseMermaid(d.mermaid).nodes.map(n => n.label) : []);
/** each box's label with the label of the box it hangs from (outline) */
const parents = (d: DocDiagram) => { const g = parseMermaid(d.mermaid), by = new Map(g.nodes.map(n => [n.id, n.label])); return Object.fromEntries(g.edges.map(e => [by.get(e.b)!, by.get(e.a)!])); };

describe('steps and decisions', () => {
  it('a numbered list inside a step stays inside it: the main list is drawn', () => {
    expect(labels(first('1. Open the box\n   1. Cut the tape\n   2. Lift the lid\n2. Take out the router\n3. Plug it in'))).toEqual(['Open the box', 'Take out the router', 'Plug it in']);
  });

  it('a short note between two steps does not split the list; a heading does', () => {
    expect(labels(first('1. Unplug it\nWait a moment here.\n2. Plug it back\n3. Check the light'))).toEqual(['Unplug it', 'Plug it back', 'Check the light']);
    const split = of('1. a one\n2. a two\n## Later\n1. b one\n2. b two\n3. b three', 'steps');
    expect(labels(split)).toEqual(['b one', 'b two', 'b three']);
  });

  it('a list may start at any number, and Bengali, Arabic and Chinese numbering are lists too', () => {
    expect(labels(first('3. Third thing\n4. Fourth thing'))).toEqual(['Third thing', 'Fourth thing']);
    expect(labels(first('১. ফাইল খুলুন\n২. সংরক্ষণ করুন\n৩. বন্ধ করুন'))).toEqual(['ফাইল খুলুন', 'সংরক্ষণ করুন', 'বন্ধ করুন']);
    expect(labels(first('١. افتح الملف\n٢. احفظ الملف'))).toEqual(['افتح الملف', 'احفظ الملف']);
    expect(labels(first('1、打开文件\n2、保存文件\n3、关闭'))).toEqual(['打开文件', '保存文件', '关闭']);
  });

  it('First / Then / Finally in Spanish, French, Bengali and Chinese are steps', () => {
    expect(first('Primero, mezcla la harina.\nLuego añade los huevos.\nFinalmente, hornea.')?.kind).toBe('steps');
    expect(first("D'abord, ouvrez le fichier.\nEnsuite, modifiez-le.\nEnfin, enregistrez.")?.kind).toBe('steps');
    expect(first('প্রথমে ফাইল খুলুন।\nতারপর লিখুন।\nশেষে সংরক্ষণ করুন।')?.kind).toBe('steps');
    expect(first('首先打开文件\n然后编辑\n最后保存')?.kind).toBe('steps');
  });

  it('an "Otherwise …" line right after an If is that If\'s no branch', () => {
    const d = first('1. Check the light\n2. If it is green, go\n3. Otherwise, wait a minute\n4. Done')!;
    const g = parseMermaid(d.mermaid), q = g.nodes.find(n => n.shape === 'diamond')!;
    const no = g.edges.find(e => e.a === q.id && e.label === 'no')!;
    expect(g.nodes.find(n => n.id === no.b)!.label).toBe('Otherwise, wait a minute');
    const done = g.nodes.find(n => n.label === 'Done')!;
    expect(g.edges.filter(e => e.b === done.id)).toHaveLength(2);
  });

  it('If / otherwise in Spanish, French, Bengali, Arabic and Chinese becomes a diamond', () => {
    const q = (s: string) => parseMermaid(first(`1. Empezar\n2. ${s}\n3. Fin`)!.mermaid).nodes.filter(n => n.shape === 'diamond').map(n => n.label);
    expect(q('Si llueve, lleva paraguas; si no, sal')).toEqual(['llueve']);
    expect(q("S'il pleut, prends un parapluie; sinon, sors")).toEqual(['il pleut']);
    expect(q('যদি বৃষ্টি হয়, ছাতা নিন; নাহলে বের হন')).toEqual(['বৃষ্টি হয়']);
    expect(q('إذا أمطرت، خذ مظلة؛ وإلا اخرج')).toEqual(['أمطرت']);
    expect(q('如果下雨，带伞；否则出门')).toEqual(['下雨']);
  });

  it('never more than the box limit, even with decisions, and the steps left out are counted', () => {
    const many = Array.from({ length: 60 }, (_, i) => `${i + 1}. ${i % 3 ? `Step ${i + 1}` : `If case ${i}, do ${i}; otherwise skip ${i}`}`).join('\n');
    const d = first(many)!;
    expect(parseMermaid(d.mermaid).nodes.length).toBeLessThanOrEqual(MAX_BOXES);
    expect(d.boxes).toBe(parseMermaid(d.mermaid).nodes.length);
    expect(d.more).toBeGreaterThan(0);
    expect(first('1. a thing\n2. b thing')!.more).toBe(0);
  });

  it('a step that starts with If but is huge is still quick', () => {
    const t0 = performance.now();
    diagramsOf(`1. Start\n2. If ${'x, '.repeat(20000)}y\n3. If ${'word '.repeat(20000)}\n4. End`);
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

describe('labels, word for word', () => {
  it('marks Mermaid reads as its own come back as written', () => {
    const want = ['Item #1; next', 'Use #35; here', 'Click &lt;b&gt; & go', 'a <br> b', 'C:\\Users\\me', 'a -- b --> c', 'x == y', '100%% sure', 'A ~~~ B'];
    expect(labels(first(want.map((s, i) => `${i + 1}. ${s}`).join('\n')))).toEqual(want);
  });

  it('markdown marks, links, pictures and tick boxes are taken off; the words stay', () => {
    expect(labels(first('1. Go to [the site](https://x.com/a_(b))\n2. Click **Buy** and *wait*\n3. See ![the map](m.png)\n4. `npm ci` then __done__'))).toEqual(['Go to the site', 'Click Buy and wait', 'See the map', 'npm ci then done']);
    expect(labels(of('# Jobs\n- [ ] Buy milk\n- [x] Pay rent\n- [ ] Call mom', 'outline'))).toEqual(['Jobs', 'Buy milk', 'Pay rent', 'Call mom']);
    expect(labels(first('1. snake_case_name stays\n2. 2*3*4 stays'))).toEqual(['snake_case_name stays', '2*3*4 stays']);
  });

  it('a long label is cut on a letter, never through an emoji or a pair', () => {
    const [l] = labels(first(`1. ${'🙂'.repeat(120)}\n2. End`));
    expect(l.endsWith('…')).toBe(true);
    expect([...l].length).toBe(80);
    expect(l).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});

describe('timeline', () => {
  it('a number is a year only when written as one', () => {
    expect(of('- 1500 people came\n- 1600 left early\n- 1700 stayed on', 'timeline')).toBeUndefined();
    expect(labels(of('- 2019 Moved to Ottawa\n- 2017 Finished school\n- 2021 Bought a car', 'timeline'))).toEqual(['2017: Finished school', '2019: Moved to Ottawa', '2021: Bought a car']);
    expect(labels(of('In 2019 we moved\nIn 2020 we grew\nIn 2021 we sold', 'timeline'))).toEqual(['2019: we moved', '2020: we grew', '2021: we sold']);
  });

  it('reads dates written many ways, and puts them in date order', () => {
    const d = of('- Q3 2024: Beta\n- 2024/02/10: Kick-off\n- 3rd March 2024: Design done\n- March 20th, 2024: Build starts\n- H2 2025: Version 2\n- 2024-01: Idea', 'timeline')!;
    expect(labels(d)).toEqual(['2024-01: Idea', '2024/02/10: Kick-off', '3rd March 2024: Design done', 'March 20th, 2024: Build starts', 'Q3 2024: Beta', 'H2 2025: Version 2']);
  });

  it('a range is one date, ordered by its start', () => {
    expect(labels(of('- 2019–2021: Studied\n- 2018: Moved\n- 2022 - present: Working', 'timeline'))).toEqual(['2018: Moved', '2019–2021: Studied', '2022–present: Working']);
  });

  it('table rows with a date in their first cell make a timeline', () => {
    expect(labels(first('| Year | Event |\n|---|---|\n| 2021 | Opened the shop | Ottawa |\n| 2019 | Wrote the plan |\n| 2020 | Found a place |'))).toEqual(['2019: Wrote the plan', '2020: Found a place', '2021: Opened the shop, Ottawa']);
  });

  it('the same line twice is drawn once; a long timeline runs down the page and counts what is left out', () => {
    expect(of('- 2019: Moved\n- 2019: Moved\n- 2020: Grew\n- 2021: Sold', 'timeline')!.boxes).toBe(3);
    const long = of(Array.from({ length: 50 }, (_, i) => `- ${1950 + i}: Year ${i}`).join('\n'), 'timeline')!;
    expect(long.mermaid.startsWith('flowchart TD')).toBe(true);
    expect([long.boxes, long.more]).toEqual([MAX_BOXES, 10]);
    expect(of('- 2019: a1\n- 2020: b2\n- 2021: c3', 'timeline')!.mermaid.startsWith('flowchart LR')).toBe(true);
  });
});

describe('links', () => {
  it('"A sends to B and C" is a link to each', () => {
    const d = first('The app sends to the API and the cache.\nThe API depends on Postgres, Redis and S3.')!;
    expect(d.kind).toBe('links');
    expect(labels(d).sort()).toEqual(['API', 'Postgres', 'Redis', 'S3', 'app', 'cache']);
    expect(parseMermaid(d.mermaid).edges).toHaveLength(5);
  });

  it('one box per name whatever its capitals, shown as first written', () => {
    expect(labels(first('Web App -> API\nweb app -> Cache\nAPI -> cache'))).toEqual(['Web App', 'API', 'Cache']);
  });

  it('a sentence that only has an arrow in it is not a link', () => {
    expect(of('We decided after a long and careful talk with everyone in the team -> the plan changed\nOther text here\nMore text', 'links')).toBeUndefined();
  });

  it('a name with no letters, or a pronoun, makes no box', () => {
    expect(labels(first('A -> ...\nIt sends to B\nC sends to it\nD -> E\nE -> F'))).toEqual(['D', 'E', 'F']);
  });

  it('past the box limit, the links left out are counted', () => {
    const d = first(Array.from({ length: 60 }, (_, i) => `Node ${i} -> Node ${i + 1}`).join('\n'))!;
    expect(d.boxes).toBe(MAX_BOXES);
    expect(d.more).toBeGreaterThan(0);
  });
});

describe('outline', () => {
  it('each heading sits under the heading above it, and points under points', () => {
    const d = of('# Trip\n## Before\n- Book the bus\n  - Window seat\n- Pack\n## There\n### Food\n- Pizza\n### Sights\n- Museum', 'outline')!;
    expect(parents(d)).toEqual({ Before: 'Trip', 'Book the bus': 'Before', 'Window seat': 'Book the bus', Pack: 'Before', There: 'Trip', Food: 'There', Pizza: 'Food', Sights: 'There', Museum: 'Sights' });
  });

  it('with several # headings the document\'s name is the top and each # a section', () => {
    const d = of('# Intro\n- one\n# Body\n- two', 'outline', 'Report')!;
    expect(parents(d)).toEqual({ Intro: 'Report', one: 'Intro', Body: 'Report', two: 'Body' });
  });

  it('headings written with === and --- underneath count', () => {
    expect(parents(of('Plan\n====\nFirst part\n----------\n- a point\n- b point', 'outline')!)).toEqual({ 'First part': 'Plan', 'a point': 'First part', 'b point': 'First part' });
  });

  it('at most six points under one heading; the rest are counted, and every section is kept', () => {
    const d = of(`# T\n## A\n${Array.from({ length: 9 }, (_, i) => `- p${i}`).join('\n')}\n## B\n- q`, 'outline')!;
    expect(labels(d)).toEqual(['T', 'A', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'B', 'q']);
    expect(d.more).toBe(3);
  });

  it('a plain bulleted list is an outline, offered after a timeline of the same lines', () => {
    expect(diagramsOf('- 2021: Moved to Ottawa\n- 2019: Finished school\n- 2020: First job').map(d => d.kind)).toEqual(['timeline', 'outline']);
    expect(of('- Milk\n- Eggs\n- Bread', 'outline', 'Shopping')).toBeTruthy();
  });

  it('the best fit comes first: many headings beat a two-step list', () => {
    const doc = `# Guide\n${Array.from({ length: 6 }, (_, i) => `## Part ${i}\n- point ${i}`).join('\n')}\n1. a step\n2. b step`;
    expect(first(doc)!.kind).toBe('outline');
  });
});

describe('a Write document', () => {
  it('Title, Heading 1 and Heading 2 keep their levels (Write gives Title and Heading 1 the same tag)', () => {
    const html = '<h1 data-style="title">Moving house</h1><h1 data-style="h1">Before</h1><ul><li>Book a van</li><li>Pack</li></ul><h2 data-style="h2">Papers</h2><ul><li>Change address</li></ul><h1 data-style="h1">After</h1><ul><li>Unpack</li></ul>';
    const text = docTextFromHtml(html);
    expect(text.split('\n').filter(l => l.startsWith('#'))).toEqual(['# Moving house', '## Before', '### Papers', '## After']);
    expect(parents(of(text, 'outline')!)).toEqual({ Before: 'Moving house', 'Book a van': 'Before', Pack: 'Before', Papers: 'Before', 'Change address': 'Papers', After: 'Moving house', Unpack: 'After' });
  });

  it('with no Title, the document\'s name is the top and each Heading 1 a section', () => {
    const d = of(docTextFromHtml('<h1>One</h1><p>text</p><h1>Two</h1><p>more</p>'), 'outline', 'Notes')!;
    expect(parents(d)).toEqual({ One: 'Notes', Two: 'Notes' });
  });

  it('deleted (tracked) text, hidden text, footnote marks and the table of contents are left out; code stays code', () => {
    const html = '<div data-toc="1"><p>Intro .... 1</p><p>Setup .... 2</p></div><ol><li>Open the <del data-rev="1">old </del><ins data-rev="2">new </ins>file<sup data-fn="1">1</sup></li><li>Save it<span data-hid="1"> secretly</span></li></ol><p data-style="code">1. not a step<br>2. still code</p><pre>3. code too</pre>';
    const text = docTextFromHtml(html);
    expect(text).not.toMatch(/Intro|old |secretly/);
    expect(labels(first(text))).toEqual(['Open the new file', 'Save it']);
  });

  it('a numbered list keeps its start number and nesting, line breaks are lines, tables are rows', () => {
    const text = docTextFromHtml('<ol start="4"><li>Four<ol><li>Inner</li></ol></li><li>Five</li></ol><p>Line one<br>Line two</p><table><tr><td>2020</td><td>A | B</td></tr></table>');
    expect(text.split('\n')).toEqual(['4. Four', '  1. Inner', '5. Five', 'Line one', 'Line two', '| 2020 | A / B |']);
  });

  it('an empty document, or one of only pictures, gives nothing to draw', () => {
    expect(diagramsOf(docTextFromHtml('<p><br></p>'), 'Doc')).toEqual([]);
    expect(diagramsOf(docTextFromHtml('<p><img src="data:image/png;base64,AA=="></p>'), 'Doc')).toEqual([]);
  });
});

describe('robustness', () => {
  it('anything at all is read without an error', () => {
    for (const x of [undefined, null, 42, '', '\u0000\u0001\ufffd', '#', '1.', '1. ', '- ', '->', 'a ->', '|||', '```', '> > >', '=====', '# \n## \n- '] as unknown[])
      expect(() => diagramsOf(x as string, x as string)).not.toThrow();
  });

  it('a very large or very odd text is quick', () => {
    const big = Array.from({ length: 50_000 }, (_, i) => ['## H', '- p', '1. s', '2019: d', 'A -> B', 'If x, y', 'plain words here'][i % 7] + i).join('\n');
    let t0 = performance.now(); diagramsOf(big); expect(performance.now() - t0).toBeLessThan(1500);
    const junk = Array.from({ length: 200_000 }, (_, i) => String.fromCharCode(32 + ((i * 7919) % 95))).join('');
    t0 = performance.now(); diagramsOf(junk); expect(performance.now() - t0).toBeLessThan(500);
  });

  it('every diagram made opens in Draw, with one box for each box counted and its words', async () => {
    const docs = [
      '1. Open the file\n2. If it asks for a password, type it; otherwise go on\n3. Otherwise skip\n4. Save it',
      '- Q1 2024: Plan\n- 2024-06-01: Build\n- H2 2024: Ship "v1" [beta] {fast}',
      'The app sends to the API and the cache.\nAPI -> DB -> Backup',
      '# Doc\n## A & B\n- x | y\n## C #1; d\n- <tag>\n- a--b',
      '১. খুলুন\n২. যদি দরকার হয়, সংরক্ষণ করুন\n৩. বন্ধ',
    ];
    for (const doc of docs) for (const d of diagramsOf(doc, 'T')) {
      const [page] = await readMermaid(d.mermaid);
      expect(page.page.boxes).toHaveLength(d.boxes);
      expect(page.page.boxes.map(b => b.text).sort()).toEqual(labels(d).sort());
      expect(page.page.boxes.every(b => b.text.trim())).toBe(true);
    }
  });
});

describe('the file name', () => {
  it('has no marks Windows refuses and is never empty', () => {
    expect(fileNameOf('a/b:c*?"<>|d', 'Timeline')).toBe('abcd - Timeline.pdf');
    expect(fileNameOf('  ...  ', 'Timeline')).toBe('diagram - Timeline.pdf');
    expect(fileNameOf('Report. ', 'Outline')).toBe('Report - Outline.pdf');
    expect(fileNameOf('x'.repeat(300), 'Steps').length).toBeLessThan(100);
  });
});

describe('the second look', () => {
  it('a part selected inside one list, table or paragraph is still read', () => {
    expect(docTextFromHtml('<li>Open the box</li><li>Plug it in</li>')).toBe('- Open the box\n- Plug it in');
    expect(docTextFromHtml('<table><tr><td>2021</td><td>Founded</td></tr><tr><td>2023</td><td>Moved</td></tr></table>')).toBe('| 2021 | Founded |\n| 2023 | Moved |');
    expect(docTextFromHtml('Alice sends the form to Bob<br>Bob signs it')).toBe('Alice sends the form to Bob\nBob signs it');
    expect(docTextFromHtml('Some <b>bold</b> words')).toBe('Some bold words');
    /* the selection is put back in a copy of its list, so its numbers are steps again */
    expect(labels(first(docTextFromHtml('<ol><li>Unplug it</li><li>Wait</li><li>Plug it back</li></ol>')))).toEqual(['Unplug it', 'Wait', 'Plug it back']);
  });

  it('French "Si …; sinon …" keeps its no, and so does Spanish', () => {
    expect(labels(of('1. Ouvrez le fichier\n2. Si le fichier existe, modifiez-le; sinon créez-le\n3. Enregistrez', 'decision'))).toContain('créez-le');
    expect(labels(of('1. Abra el archivo\n2. Si existe, edítelo; en caso contrario créelo\n3. Guarde', 'decision'))).toContain('créelo');
  });

  it('a list numbered 1. 1. 1. is one list of steps', () => {
    expect(labels(first('1. Mix\n1. Bake\n1. Serve'))).toEqual(['Mix', 'Bake', 'Serve']);
  });

  it('"Otherwise" is a whole word, and "if not X, Y" is a question of its own', () => {
    const d = of('1. Check the cable\n2. If it is loose, push it in\n3. Elsewhere the light stays off\n4. Done', 'decision')!;
    /* read as the next step, which the yes joins too; an otherwise line would hang from the no alone */
    const g = parseMermaid(d.mermaid), byLabel = new Map(g.nodes.map(n => [n.label, n.id]));
    expect(g.edges.some(e => e.a === byLabel.get('push it in') && e.b === byLabel.get('Elsewhere the light stays off'))).toBe(true);
    const q = of('1. Look at it\n2. If it is red, stop\n3. If not ready, wait\n4. Go', 'decision')!;
    expect(parseMermaid(q.mermaid).nodes.filter(n => n.shape === 'diamond').map(n => n.label)).toEqual(['it is red', 'not ready']);
  });

  it('"Si no, …", "en caso contrario" and Arabic "غير ذلك" are the no of the If above', () => {
    for (const [txt, no] of [
      ['1. Mire\n2. Si hay luz, siga\n3. Si no, espere\n4. Fin', 'Si no, espere'],
      ['1. Mire\n2. Si hay luz, siga\n3. En caso contrario, espere\n4. Fin', 'En caso contrario, espere'],
      ['١. انظر\n٢. إذا كان أحمر، توقف\n٣. غير ذلك، انتظر\n٤. انتهى', 'غير ذلك، انتظر'],
    ]) {
      const d = of(txt, 'decision')!, g = parseMermaid(d.mermaid), id = g.nodes.find(n => n.label === no)?.id;
      expect(g.edges.some(e => e.b === id && e.label === 'no')).toBe(true);
    }
  });

  it('Arabic first/finally with tanween either way, and Bengali অন্যথায় written either way', () => {
    expect(first('أولًا افتح الملف\nثم اكتب\nأخيرًا احفظ')?.kind).toBe('steps');
    const precomposed = '1. দেখুন\n2. যদি আলো জ্বলে, চালিয়ে যান\n3. অন্যথায় অপেক্ষা করুন\n4. শেষ';
    const d = of(precomposed, 'decision')!, g = parseMermaid(d.mermaid);
    expect(g.edges.filter(e => e.label === 'no')).toHaveLength(1);
  });

  it('a line of 200,000 spaces is quick', () => {
    const t0 = performance.now();
    diagramsOf(`1. a${' '.repeat(200_000)}x\n2. b\n3. c`);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('a label with "-." or ".-" in it comes back word for word', () => {
    expect(labels(first('1. Type -. then .- here\n2. Press a-.b'))).toEqual(['Type -. then .- here', 'Press a-.b']);
  });

  it('at the box limit a link is drawn with both its boxes or not at all', () => {
    const many = Array.from({ length: 45 }, (_, i) => `Team ${i} sends to Team ${i + 1}`).join('\n');
    const d = of(many, 'links')!, g = parseMermaid(d.mermaid), linked = new Set(g.edges.flatMap(e => [e.a, e.b]));
    expect(g.nodes.length).toBeLessThanOrEqual(MAX_BOXES);
    expect(g.nodes.every(n => linked.has(n.id))).toBe(true);
    expect(d.more).toBeGreaterThan(0);
  });

  it('a Code paragraph with ``` in it stays code', () => {
    const text = docTextFromHtml('<p data-style="code">```</p><p data-style="code">1. not a step</p><p data-style="code">2. nor this</p><p>After</p>');
    expect(diagramsOf(text).find(d => d.kind === 'steps')).toBeUndefined();
    expect(text.endsWith('After')).toBe(true);
  });
});
