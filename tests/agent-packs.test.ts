// @vitest-environment happy-dom
// What Ask PDFBrick knows besides your files: sums worked out exactly, its own tools, how files work, Linux commands,
// and the code's own rules for questions about the code.
import { describe, it, expect, vi } from 'vitest';

/* the tool list reads the app's settings; the PDF engine needs a browser worker, which tests do not have */
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, renderer: {}, controller: { list: () => [] }, refresh: () => {} }));
import { formulaOf, calculate } from '../src/agent/calc';
import { packDocs, linuxDocs, aboutCode, DEV_SYSTEM } from '../src/agent/packs';
import { respond } from '../src/agent/chat';
import { retrieve } from '../src/agent/find';

describe('sums', () => {
  it.each([
    ['15% of 4,820', '723'],
    ['what is 12*(3+4)?', '84'],
    ['=SUM(3100,1720)', '4820'],
    ['3100 + 1,720', '4820'],
    ['12 x 7', '84'],
    ['2^10', '1024'],
    ['convert 5 km to miles', '3.1068559612'],
    ['100 f to c', '37.7777777778'],
    ['10 / 3', '3.3333333333'],
  ])('%s = %s', (q, want) => { const f = formulaOf(q); expect(f).not.toBeNull(); expect(calculate(f!)).toBe(want); });

  it.each(['add page numbers', 'keep only the first 2 pages', 'combine 3 files', 'convert each file to pdf', 'what did we pay in 2025'])('"%s" is not a sum', q => expect(formulaOf(q)).toBeNull());

  it('the chat answers a sum without searching', async () => {
    const r = await respond('15% of 4,820', { docs: async () => [], attached: [], model: false });
    expect(r).toEqual({ kind: 'calc', formula: '=15%*4820', result: '723' });
  });
});

describe('packs', () => {
  it('know every tool, the bricks and the guides, and never where the code is', async () => {
    const ds = await packDocs();
    expect(ds.some(d => d.path === 'pack:tool:compress')).toBe(true);
    expect(ds.some(d => d.path.startsWith('pack:brick:'))).toBe(true);
    expect(ds.some(d => d.path.startsWith('pack:guide:'))).toBe(true);
    expect(ds.some(d => d.path === 'pack:dev')).toBe(false);
    expect(ds.some(d => d.units.some(u => /\bsrc\/[\w/-]+\.ts\b/.test(u.text)))).toBe(false);
  });

  it('answer how to use PDFBrick from its own Learn cards', async () => {
    const r = await respond('why is my PDF so big?', { docs: async () => [], attached: [], model: false, packs: packDocs });
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') expect(r.cites.some(c => c.path.startsWith('pack:'))).toBe(true);
  });

  it('answer what PDF/A is from the guide', async () => {
    const ps = retrieve(await packDocs(), 'what is PDF/A for archiving');
    expect(ps[0].name).toMatch(/PDF\/A/);
  });

  it('answer a Linux command from tldr pages', async () => {
    const docs = linuxDocs({ pages: [{ name: 'tar', about: 'Archiving utility.', examples: [['Extract a (compressed) archive file into the current directory', 'tar xf path/to/source.tar']] }, { name: 'ls', about: 'List directory contents.', examples: [['List files one per line', 'ls -1']] }] });
    const r = await respond('how do I extract a tar archive?', { docs: async () => [], attached: [], model: false, packs: async () => docs });
    expect(r.kind === 'answer' && r.text).toContain('tar xf');
  });

  it('a question about the code gets the developer instructions for the model', async () => {
    expect(aboutCode('how do I register a tool in src/tools/registry.ts?')).toBe(true);
    expect(aboutCode('how do I compress a PDF?')).toBe(false);
    let system = '';
    await respond('how do I register a tool?', { docs: async () => [], attached: [], model: true, packs: packDocs, ask: async s => { system = s; return null; } });
    expect(system.startsWith(DEV_SYSTEM)).toBe(true);
  });

  it('never search packs when looking for your files to run a flow on', async () => {
    const r = await respond('compress the pdf files', { docs: async () => [], attached: [], model: false, packs: packDocs });
    expect(r.kind === 'plan' && r.files).toEqual([]);
  });
});
