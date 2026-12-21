// The pieces of PDFBrick's agent tools that are not the Terminal's commands themselves: pages asked by range (text),
// a run's JSON handed on as data, the facts Ask tells of a PDF (info's facts), and the agent's folders as /mnt.
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/terminal/terminal', () => ({ headlessShell: () => ({ about: '' }), pdfPagesText: async () => '' }));
const { pagesOf } = await import('../src/terminal/filecmds');
const { jsonOf, AgentSession } = await import('../src/terminal/agent');
const { factsSaid } = await import('../src/mindbot/file-facts');

describe('agent tools', () => {
  it('reads pages by range, within the file', () => {
    expect(pagesOf('2-5', 4)).toEqual([2, 3, 4]);
    expect(pagesOf('1,3, 7-', 8)).toEqual([1, 3, 7, 8]);
    expect(pagesOf(undefined, 2)).toEqual([1, 2]);
    expect(() => pagesOf('two', 3)).toThrow(/not a page/);
  });
  it("hands a run's JSON on as data, one object or one a line", () => {
    expect(jsonOf('{"ok":true,"wrote":["a.pdf"]}')).toEqual({ ok: true, wrote: ['a.pdf'] });
    expect(jsonOf('{"a":1}\n{"a":2}')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(jsonOf('Wrote a.pdf')).toBeUndefined();
  });
  it('tells the facts of a PDF, each asked by its own words', () => {
    const f = factsSaid({ file: 'x.pdf', bytes: 2048, pages: 12, sizes: ['8.5 × 11 in'], encrypted: false, signed: false, fields: [], links: 0, attachments: 0, words: 460, scans: [] });
    const said = (q: string) => f.find(x => x.asked.test(q))?.said;
    expect(said('how many pages is it')).toBe('12 pages.');
    expect(said('is it signed?')).toBe('Not signed.');
    expect(said('what paper size is it')).toBe('8.5 × 11 in.');
    expect(said('how many words')).toMatch(/^460 words/);
  });
  it("names the agents' folders /mnt/NAME and reads their full paths as such, never another folder", () => {
    const disk = { list: async () => [], read: async () => new Uint8Array(), write: async (_f: string, n: string) => n };
    const s = new AgentSession(disk, ['C:\\Users\\me\\My Docs', 'D:\\Work\\docs', 'E:\\docs']);
    expect(s.folders().map(f => f.mnt)).toEqual(['/mnt/My_Docs', '/mnt/docs', '/mnt/docs_2']);
    expect(s.toMnt('c:/users/me/my docs/a.pdf')).toBe('/mnt/My_Docs/a.pdf');
    expect(s.toMnt('C:\\Users\\me\\My Docs2\\a.pdf')).toBeNull();
    expect(s.translate('wc -l "C:\\Users\\me\\My Docs\\a b.pdf" | sort')).toBe('wc -l "/mnt/My_Docs/a b.pdf" | sort');
    expect(s.translate('cat D:\\Work\\docs\\x.txt E:\\docs')).toBe('cat /mnt/docs/x.txt /mnt/docs_2');
    expect(s.toPath('/mnt/docs_2/n.pdf')).toBe('E:\\docs\\n.pdf');
  });
});
