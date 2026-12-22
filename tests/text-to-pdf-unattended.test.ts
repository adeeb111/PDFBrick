// Text or Markdown to PDF from the command line or an AI app: there is no window to go on in, so Markdown is a PDF too.
import { expect, it, vi } from 'vitest';
const made = vi.hoisted(() => ({ windows: [] as string[], laid: [] as string[] }));
vi.mock('../src/office/markdown', () => ({ markdownToHtml: async (s: string) => `<p>${s}</p>` }));
vi.mock('../src/office/newfile', () => ({
  newDocument: async (_p: unknown, _h: unknown, name: string) => { made.windows.push(name); },
  wordPages: async (html: string) => ({ page: { html }, pdf: new Uint8Array([1]) }),
  layOut: async (pages: Map<number, { html: string }>, _pdf: unknown, mode: string) => { made.laid.push(`${mode} ${pages.get(0)!.html}`); return new Uint8Array([7]); },
}));
import { run } from '../src/tools/convert/text-to-pdf';

const go = async (unattended: boolean) => {
  const out: [string, number[]][] = [], said: string[] = [];
  await run({ unattended, pickFiles: async () => [{ name: 'notes.md', bytes: new TextEncoder().encode('# Hi') }], openAsNew: async (n: string, b: Uint8Array) => { out.push([n, [...b]]); }, toast: (s: string) => { said.push(s); } } as never);
  return { out, said: said.join(' ') };
};
it('gives a PDF without a window, and a document to edit in one', async () => {
  const cli = await go(true);
  expect(cli.out).toEqual([['notes.pdf', [7]]]);
  expect(made.laid).toEqual(['flatten <p># Hi</p>']);
  expect(cli.said).not.toMatch(/still edit/);
  expect(made.windows).toEqual([]);
  expect((await go(false)).out).toEqual([]);
  expect(made.windows).toEqual(['notes.pdf']);
});
