// @vitest-environment happy-dom
// A workspace without a screen (src/together/space.ts, model.ts): versions, copies apart, going back, and records from others.
import { describe, expect, it } from 'vitest';
import { makeOffice } from '../src/office/make-file';
import { wordBlocks } from '../src/office/changes';
import { Workspace } from '../src/together/space';
import { readVersion, sharedBase, type Version } from '../src/together/model';
import type { Store } from '../src/together/store';

const T = (text: string) => ({ kind: 'paragraph', text }), L = ['First line of it.', 'Second line of it.', 'Third line of it.'], file = async (l: string[]) => (await makeOffice('a.docx', { title: 'Plan', blocks: l.map(T) })).bytes;
const shelf = () => { const files = new Map<string, Uint8Array>(), records = new Map<string, string>(), S: Store = { folders: true, list: async () => [], make: async () => null, forget: async () => {}, records: async () => [...records].map(([name, text]) => ({ name, text })), read: async (_, f) => files.get(f)!, add: async (_, f, b, r) => { const m = (r ? records : files) as Map<string, unknown>; if (m.has(f)) throw new Error(`written over: ${f}`); m.set(f, r ? new TextDecoder().decode(b) : b); return f; } }; return { S, records, files }; };

describe('a workspace', () => {
  it('two copies apart are brought together, and an earlier version can come back', async () => {
    const { S, files } = shelf(), w = new Workspace({ id: 'w', name: 'w' }, S), first = await file(L), one = await w.send('Plan.docx', first, 'A'), doc = () => w.docs[0];
    expect((await w.guess('Plan (2) final.docx', await file(['x'])))?.id).toBe(one.version.doc);
    expect((await w.send('Plan.docx', first, 'B', doc())).same).toBe(true);
    await w.send('Plan.docx', await file(['First line, new.', L[1], L[2]]), 'A', doc()); expect(doc().ends).toHaveLength(1);
    /* (B worked on the first version: seen from what differs, not from when it was sent) */
    await w.send('Plan.docx', await file([L[0], L[1], 'Third line, new.']), 'B', doc()); expect(doc().ends).toHaveLength(2); expect(sharedBase(doc(), doc().ends)!.id).toBe(one.version.id);
    const m = await w.merging(doc()); expect(m.clashes).toEqual([]); const v = await w.together(doc(), m, {}, 'A'); expect(doc().ends.map(x => x.id)).toEqual([v.id]);
    expect((await wordBlocks({ name: 'a.docx', bytes: await w.read(v) })).map(b => b.text)).toEqual(expect.arrayContaining(['First line, new.', L[1], 'Third line, new.']));
    const n = files.size, back = await w.back(doc(), one.version, 'A'); expect(files.size).toBe(n); expect(doc().ends.map(x => x.id)).toEqual([back.id]); expect(back.hash).toBe(one.version.hash); expect(doc().versions).toHaveLength(5);
  });
  it('records from others are checked, and a circle of them does not hang', async () => {
    const ok: Version = { v: 1, id: 'aaaaaaaa', doc: 'dddddddd', title: 'a.pdf', at: 1, who: 'A', file: 'a.pdf', hash: '0'.repeat(64), size: 1, from: [], how: 'new' };
    expect(readVersion(JSON.stringify(ok))).toEqual(ok);
    for (const bad of [{ file: '../x' }, { file: 'a\\b' }, { file: '.x' }, { id: '__proto__' }, { hash: 'z' }, { at: 'now' }, { how: 'x' }, { from: ['aaaaaaaa'] }, { from: [1] }, { v: 2 }, { title: '' }]) expect(readVersion(JSON.stringify({ ...ok, ...bad })), JSON.stringify(bad)).toBeNull(); for (const s of ['', 'null', '[]', '{']) expect(readVersion(s)).toBeNull();
    const { S, records } = shelf(); records.set('1', JSON.stringify({ ...ok, from: ['bbbbbbbb'] })); records.set('2', JSON.stringify({ ...ok, id: 'bbbbbbbb', from: ['aaaaaaaa'] })); records.set('3', 'x');
    const w = await new Workspace({ id: 'w', name: 'w' }, S).load(); expect(w.docs[0].ends).toHaveLength(1); expect(sharedBase(w.docs[0], w.docs[0].versions)).toBeNull(); /* (no shared version: a copy is taken whole) */
  });
  it('a record planted beside a version never hides it, and the two are told', async () => {
    const { S, records } = shelf(), w = new Workspace({ id: 'w', name: 'w' }, S), { version: v } = await w.send('Plan.txt', new Uint8Array([1, 2]), 'A');
    records.set(`${v.id} (copy).json`, JSON.stringify(v)); await w.load(); expect(w.docs[0].twice).toEqual([]);
    for (const [name, x] of [['0.json', { file: 'evil.txt', who: 'M' }], ['1.json', { doc: 'zzzzzzzzzz' }]] as const) records.set(name, JSON.stringify({ ...v, ...x }));
    await w.load(); expect(w.docs).toHaveLength(1); expect(w.docs[0].versions).toEqual([v]); expect(w.docs[0].twice).toEqual([v.id]);
  });
  it('a version counts only while its file is what its record says', async () => {
    const { S, files, records } = shelf(), w = new Workspace({ id: 'w', name: 'w' }, S), a = new Uint8Array([1, 2]), b = new Uint8Array([3, 4]);
    const { version: v } = await w.send('Plan.txt', a, 'A'), doc = () => w.docs[0];
    /* (a record that says these bytes are there already, with no such file) */
    const { sha } = await import('../src/inspect/hash'); records.set('ffffffff.json', JSON.stringify({ ...v, id: 'ffffffff', hash: await sha('SHA-256', b), file: 'gone.txt', from: [v.id] })); await w.load();
    const n = files.size, r = await w.send('Plan.txt', b, 'B', doc()); expect(r.same).toBeUndefined(); expect(files.size).toBe(n + 1); expect(await w.read(r.version)).toEqual(b);
    expect((await w.send('Plan.txt', b, 'B', doc())).same).toBe(true);
    files.set(v.file, new Uint8Array([9, 9])); const was = records.size;
    await expect(w.read(v)).rejects.toThrow(/not the file that was kept/); await expect(w.back(doc(), v, 'A')).rejects.toThrow(/not the file that was kept/); expect(records.size).toBe(was);
    files.set(r.version.file, new Uint8Array([9, 9])); await expect(w.merging({ ...doc(), ends: [v, r.version] })).rejects.toThrow(/not the file that was kept/);
  });
  it('a file with a name longer than a title can be is kept and found again', async () => {
    const { S } = shelf(), w = new Workspace({ id: 'w', name: 'w' }, S), r = await w.send(`${'n'.repeat(205)}.pdf`, new Uint8Array([1]), 'A');
    const again = await new Workspace({ id: 'w', name: 'w' }, S).load(); expect(again.docs[0].id).toBe(r.version.doc); expect(again.docs[0].title).toMatch(/^n{190,196}\.pdf$/);
  });
});
