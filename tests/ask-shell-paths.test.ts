// Ask's planner fills a file from the folders Ask reads as a full path (\\?\ and all); the person's Terminal reads a
// backslash as an escape and sees only open files and mounted folders. reachable opens the file as a tab and names it
// in /files, so Ask's orders run.
import { it, expect, vi } from 'vitest';

const opened: string[] = [];
vi.mock('../src/app/native', () => ({ readPaths: async (p: string[]) => p[0].includes('missing') ? [] : [{ name: p[0].split('\\').pop(), bytes: new Uint8Array(), path: p[0] }] }));
vi.mock('../src/app/actions', () => ({ openFiles: async (f: { name: string }[]) => { opened.push(f[0].name); return [`id-${f[0].name}`]; } }));
vi.mock('../src/app/state', () => ({ controller: { get: (id: string) => ({ name: id.slice(3) }) } }));

it('a full path becomes the open file in /files; one that cannot be read stays', async () => {
  const { reachable } = await import('../src/mindbot/ask-shell');
  expect(await reachable('compress "\\\\?\\C:\\Users\\me\\Docs\\big manual.pdf" --level high')).toBe('compress /files/big\\ manual.pdf --level high');
  expect(await reachable('info C:\\Users\\me\\Docs\\a.pdf --json')).toBe('info /files/a.pdf --json');
  expect(await reachable('info "C:\\Users\\me\\missing.pdf"')).toBe('info "C:\\Users\\me\\missing.pdf"');
  expect(await reachable('pages --json')).toBe('pages --json');
  expect(opened).toEqual(['big manual.pdf', 'a.pdf']);
});
