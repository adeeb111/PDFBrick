// Ask's planner fills a file from the folders Ask reads as a full path (\\?\ and all); the person's Terminal reads a
// backslash as an escape and sees only open files and mounted folders. reachable lends the file to the Terminal for
// that line, as a read-only /mnt folder, so Ask's orders run; it never opens the file as a tab.
import { it, expect, vi } from 'vitest';

vi.mock('../src/app/native', () => ({ readPaths: async (p: string[]) => p[0].includes('missing') ? [] : [{ name: p[0].split('\\').pop(), bytes: new Uint8Array([1, 2, 3]), path: p[0] }] }));
const opened: unknown[] = [];
vi.mock('../src/app/actions', () => ({ openFiles: async (f: unknown) => { opened.push(f); return []; } }));

it('a full path is lent to the Terminal for the line, never opened as a tab; one that cannot be read stays', async () => {
  const { reachable } = await import('../src/mindbot/ask-shell');
  const M = await import('../src/terminal/mounts');
  const a = await reachable('check "\\\\?\\C:\\Users\\me\\Docs\\big manual.pdf" --pages 3');
  expect(a.line).toBe('check /mnt/ask/big\\ manual.pdf --pages 3');
  const m = M.splitMount('/mnt/ask/big manual.pdf');
  expect(m?.m.path).toBe('C:\\Users\\me\\Docs');
  expect(m?.m.write).toBe(false);
  expect([...await M.readMount(m!.m, 'big manual.pdf')]).toEqual([1, 2, 3]);
  expect((await M.listMount(m!.m)).map(f => f.name)).toEqual(['big manual.pdf']);
  await expect(M.writeMount(m!.m, 'x.pdf', new Uint8Array())).rejects.toThrow(/read-only/);
  a.back();
  expect(M.splitMount('/mnt/ask/big manual.pdf')).toBeNull();
  expect((await reachable('info C:\\Users\\me\\Docs\\a.pdf --json')).line).toBe('info /mnt/ask/a.pdf --json');
  expect((await reachable('info "C:\\Users\\me\\missing.pdf"')).line).toBe('info "C:\\Users\\me\\missing.pdf"');
  expect((await reachable('pages --json')).line).toBe('pages --json');
  expect(opened).toEqual([]);
});
