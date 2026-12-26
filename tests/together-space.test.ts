// @vitest-environment happy-dom
// A workspace without a screen (src/together/space.ts, model.ts): versions, copies apart, going back, and records from others.
import { describe, expect, it } from 'vitest';
import { makeOffice } from '../src/office/make-file';
import { wordBlocks } from '../src/office/changes';
import { Workspace } from '../src/together/space';
import { readVersion, sharedBase, type Version } from '../src/together/model';
import type { Store } from '../src/together/store';

const T = (text: string) => ({ kind: 'paragraph', text }), L = ['First line of it.', 'Second line of it.', 'Third line of it.'], file = async (l: string[]) => (await makeOffice('a.docx', { title: 'Plan', blocks: l.map(T) })).bytes;
const shelf = () => { const files = new Map<string, Uint8Array>(), records = new Map<string, string>(), S: Store = { folders: true, list: async () => [], make: async () => null, forget: async () => {}, records: async () => [...records.values()], read: async (_, f) => files.get(f)!, add: async (_, f, b, r) => { const m = (r ? records : files) as Map<string, unknown>; if (m.has(f)) throw new Error(`written over: ${f}`); m.set(f, r ? new TextDecoder().decode(b) : b); return f; } }; return { S, records, files }; };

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
});
