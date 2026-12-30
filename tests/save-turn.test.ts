// Saves that cross (core/save-turn.ts): one at a time for one piece of work, the last state wins; and each write tells the
// app which it is (files.rs not_older).
import { describe, it, expect, vi } from 'vitest';
const H = vi.hoisted(() => ({ sent: [] as { cmd: string; headers: Record<string, string> }[] }));
vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
vi.mock('../src/app/dom', () => ({ toast: () => {}, saving: {} }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, _b: unknown, o?: { headers: Record<string, string> }) => { if (o?.headers) H.sent.push({ cmd, headers: o.headers }); return 'C:\\a.pdf'; } }));
import { SaveLine, nextTurn, olderSave } from '../src/core/save-turn';
import { saveToPath, saveAsPath, writePlace } from '../src/app/native';

const num = (t: string) => Number(t.split('.')[1]);

describe('saves of one piece of work', () => {
  it('run one after another; the ones that wait are one, made from the state it is in then', async () => {
    const line = new SaveLine(), disk: string[] = [];
    let work = 'one', letGo!: () => void;
    const slow = new Promise<void>(r => { letGo = r; }), save = (wait?: Promise<void>) => async () => { const taken = work; await wait; disk.push(taken); return taken; };
    const first = line.run(save(slow));
    work = 'two'; const second = line.run(save());
    work = 'three'; const third = line.run(save());
    expect(disk).toEqual([]);
    letGo();
    expect(await Promise.all([first, second, third])).toEqual(['one', 'three', 'three']);
    expect(disk).toEqual(['one', 'three']);
  });
  it('one that fails does not keep the next from being written', async () => {
    const line = new SaveLine(), bad = line.run(async () => { throw new Error('disk full'); }), next = line.run(async () => 'saved');
    await expect(bad).rejects.toThrow('disk full');
    expect(await next).toBe('saved');
    expect(await line.run(async () => 'again')).toBe('again');
  });
});

describe('every write names its turn', () => {
  it('in the order its content was taken, not the order of the calls', async () => {
    const early = nextTurn();
    await saveToPath('C:\\a.pdf', new Uint8Array(1));
    await saveAsPath('a.pdf', new Uint8Array(1), undefined, 'pdf', undefined, early);
    await writePlace({ token: 't', kind: 'pdf', path: 'C:\\a.pdf' }, new Uint8Array(1));
    const turns = H.sent.map(s => s.headers['x-turn']);
    expect(H.sent.map(s => s.cmd)).toEqual(['save_to', 'save_as', 'save_picked']);
    expect(num(turns[1])).toBeLessThan(num(turns[0]));
    expect(num(turns[2])).toBeGreaterThan(num(turns[0]));
    expect(new Set(turns.map(t => t.split('.')[0])).size).toBe(1);
    for (const t of turns) expect(t).toMatch(/^[a-z0-9]{1,32}\.\d+$/);
  });
  it('a Word, PowerPoint or Excel file saved back too: the turn its content was taken in', async () => {
    const { writeBack } = await import('../src/office/origin');
    const early = nextTurn(); nextTurn(); H.sent.length = 0;
    expect(await writeBack({ path: 'C:\\a.docx', kind: 'docx', shown: 'a.docx' }, new Uint8Array(1), early)).toBe(true);
    expect(H.sent.map(s => s.headers['x-turn'])).toEqual([early]);
  });
  it('knows the app\'s answer to one that came too late', async () => {
    const { readFileSync } = await import('fs');
    const said = /const OLDER: &str = "([^"]+)"/.exec(readFileSync('src-tauri/src/files.rs', 'utf8'))![1];
    expect(olderSave(said)).toBe(true);
    expect(olderSave(new Error('CHANGED: x'))).toBe(false);
  });
});

it('a Save as waits its turn and is never dropped for a save already waiting', async () => {
  const line = new SaveLine(), did: string[] = [], step = (n: string) => async () => { did.push(`${n}+`); await new Promise(r => setTimeout(r, 5)); did.push(`${n}-`); };
  await Promise.all([line.run(step('a')), line.alone(step('as')), line.run(step('b')), line.run(step('c')), line.alone(step('as2'))]);
  expect(did.filter(x => x.endsWith('+')).sort()).toEqual(['a+', 'as+', 'as2+', 'b+']);
  for (let i = 0; i < did.length; i += 2) expect(did[i + 1]).toBe(did[i].replace('+', '-'));
});

it('a page names itself to the app as it starts, by the same session its saves carry', async () => {
  const { saysItStarted } = await import('../src/core/save-turn'), core = await import('@tauri-apps/api/core'), spy = vi.spyOn(core, 'invoke');
  await saysItStarted();
  expect(spy).toHaveBeenCalledWith('saves_from', { session: nextTurn().split('.')[0] });
  spy.mockRestore();
});
