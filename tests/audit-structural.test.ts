// @vitest-environment happy-dom
// The structural audit of 15 December 2026 (PB-S01 to PB-S24): one test for each thing that was wrong. The website
// folder, the AI apps' folder and the archive sessions are tested beside their Rust code.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { gzipSync, unzipSync, zipSync, deflateSync, zlibSync } from 'fflate';
import { idbRows, idbSeed, idbWrites as H } from './fake-idb';
import { Archive } from '../src/web/brickweb/archive';
import { crc32, fromBytes, readDirectory, readEntry } from '../src/web/brickweb/zip';
import { gunzip, MOST, openWebArchive, readWarc } from '../src/web/brickweb/warc';
import { sample } from './brickweb-make';
import { fewer } from '../src/office/check-package';
import { checkCandidate, checkPairs, onUnchecked } from '../src/core/verify';
import { commit, MARKER, recover, RUNS, REVIEW, type Disk } from '../src/bricks/safe';

const enc = (s: string) => new TextEncoder().encode(s);
beforeEach(() => { H.fail = false; H.hang = false; });

describe('website files', () => {
  it('S06: a part whose header reaches into the next one is refused', async () => {
    const z = zipSync({ 'a-rather-long-name.txt': enc('x'.repeat(40)), 'b.txt': enc('second') }, { level: 0 }), v = new DataView(z.buffer, z.byteOffset);
    expect([...(await readDirectory(fromBytes(z))).keys()]).toHaveLength(2);
    /* the directory says the second part begins inside the first one's last bytes: past header and contents without the name */
    const at = (n: number) => { let o = v.getUint32(z.length - 6, true); while (n--) o += 46 + v.getUint16(o + 28, true) + v.getUint16(o + 30, true); return o; };
    const y = z.slice(); new DataView(y.buffer).setUint32(at(1) + 42, 30 + 22 + 40 - 5, true);
    await expect(readDirectory(fromBytes(y))).rejects.toThrow('overlap');
    /* an extra field only its own header tells of */
    const x = z.slice(); new DataView(x.buffer).setUint16(28, 12, true);
    const src = fromBytes(x); await expect(readEntry(src, (await readDirectory(src)).get('a-rather-long-name.txt')!)).rejects.toThrow('overlap');
  });
  it('S19: a part that is not what its checksum says is refused', async () => {
    for (const level of [0, 6] as const) {
      const z = zipSync({ 'a.txt': enc('the same words again and again, the same words') }, { level }), dir = new DataView(z.buffer).getUint32(z.length - 6, true);
      const whole = fromBytes(z); expect((await readEntry(whole, (await readDirectory(whole)).get('a.txt')!)).length).toBe(46);
      new DataView(z.buffer).setUint32(dir + 16, crc32(enc('other')), true);
      const src = fromBytes(z); await expect(readEntry(src, (await readDirectory(src)).get('a.txt')!)).rejects.toThrow('damaged');
    }
  });
  it('S12: a check that was stopped gives no list at all', async () => {
    const a = await Archive.open(fromBytes(await sample())); let n = 0;
    expect(await a.verify(() => ++n < 2)).toBeNull(); expect(await a.verify()).toEqual([]);
  });
  it('S24: a film is read in pieces, and refused when it is not what the index says', async () => {
    const a = await Archive.open(fromBytes(await sample())), f = a.index.files.get('img/lamp.png')!;
    expect((await a.film(f, 'video/mp4')).size).toBe(f.size);
    const parts = a.parts as Map<string, { at: number }>, other = [...a.index.files.values()].find(x => x.sha256 !== f.sha256)!;
    await expect(a.film({ ...f, sha256: other.sha256, size: other.size }, 'video/mp4')).resolves.toBeTruthy();
    parts.set(`assets/sha256/${f.sha256}`, parts.get(`assets/sha256/${other.sha256}`)!);
    await expect(a.film(f, 'video/mp4')).rejects.toThrow('changed');
  });
  const rec = (how: string, body: Uint8Array) => { const h = enc(`HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Encoding: ${how}\r\n\r\n`), w = enc(`WARC/1.0\r\nWARC-Type: response\r\nWARC-Target-URI: https://a.example/\r\nContent-Length: ${h.length + body.length}\r\n\r\n`); return new Uint8Array(Buffer.concat([w, h, body, enc('\r\n\r\n')])); };
  it('S05: deflate, zstd and gzip all stop at what is left, and every answer counts', async () => {
    const page = enc('<title>T</title>' + 'a'.repeat(200_000)), take = () => {}, lost = () => {};
    for (const [how, b] of [['deflate', zlibSync(page)], ['deflate', deflateSync(page)], ['gzip', gzipSync(page)]] as const) {
      const got: number[] = []; await readWarc(rec(how, b), g => { got.push(g.body.length); }, lost, { left: 300_000 }); expect(got).toEqual([page.length]);
      await expect(readWarc(rec(how, b), take, lost, { left: 100_000 })).rejects.toThrow('too-large');
      const two = new Uint8Array(Buffer.concat([rec(how, b), rec(how, b)]));
      await expect(readWarc(two, take, lost, { left: 300_000 })).rejects.toThrow('too-large');
    }
    /* a zstd frame that says it unpacks to 3 GB is refused before a byte of it is made */
    const bomb = new Uint8Array(20), v = new DataView(bomb.buffer); v.setUint32(0, 0xfd2fb528, true); bomb[4] = 0xa0; v.setUint32(5, 3_000_000_000, true);
    await expect(readWarc(rec('zstd', bomb), take, lost)).rejects.toThrow('too-large');
    expect(() => gunzip(gzipSync(page), { left: 10 })).toThrow('too-large'); expect(MOST).toBe(400_000_000);
    await expect(openWebArchive(rec('deflate', zlibSync(page)))).resolves.toBeTruthy();
  });
});

describe('what is forgotten', () => {
  const at = async () => (await import('../src/mindbot/store')).idbStore('mb-test');
  it('S03: a change that could not be written is said, and kept once it can be', async () => {
    const s = await at(); s.setItem('a', 'Zeltrax'); await s.flush(); expect(await s.onDisk()).toEqual([['a', 'Zeltrax']]);
    H.fail = true; s.removeItem('a'); await expect(s.flush()).rejects.toThrow('not kept'); expect((await s.onDisk()).length).toBe(1);
    H.fail = false; await s.flush(); expect(await s.onDisk()).toEqual([]);
  });
  it('S03: the look after a file is forgotten is at the disk too', async () => {
    const { forgetAndCheck } = await import('../src/mindbot/store');
    const bot = { forgetSource: async () => ({ failed: [] }), sources: () => [], status: () => ({ sources: { pending: 0 } }) } as never;
    const r = await forgetAndCheck(bot, { entries: () => [], onDisk: async () => [['facts', 'the Zeltrax order']] }, 'C:/a.pdf', ['zeltrax']);
    expect(r.left).toEqual(['facts']);
  });
  it('S02: a file Ask could not let go of is in the list of what was not cleared', async () => {
    vi.resetModules();
    vi.doMock('../src/app/state', () => ({ controller: { get: () => { throw new Error(); } }, state: {}, refresh: () => {} }));
    const answer = { r: {} as unknown }; vi.doMock('../src/mindbot/client', () => ({ forgetRedacted: async () => { if (answer.r instanceof Error) throw answer.r; return answer.r; }, relearnFile: async () => undefined }));
    const { hold, isHeld } = await import('../src/secure/redact-hold'), { forgetRedacted } = await import('../src/secure/redact-forget');
    const clean = { left: [], named: [], forgot: { failed: [] } };
    for (const [r, ok] of [[null, true], [clean, true], [{ error: 'x' }, false], [{ ...clean, left: ['facts'] }, false], [{ ...clean, forgot: { failed: ['life'] } }, false], [new Error('timed out'), false]] as const) {
      answer.r = r; const p = hold('d', 'C:\\a.pdf', { id: 1 } as never, ['Zeltrax']); expect(isHeld('c:/A.pdf')).toBe(true); expect(await p).toBe(ok);
    }
    expect(await forgetRedacted(undefined, [], 50, Promise.resolve(false))).toEqual([]);
    expect((await forgetRedacted('C:\\none.pdf', [], 2000, Promise.resolve(false))).includes('ask')).toBe(true);
    expect((await forgetRedacted('C:\\none.pdf', [], 2000, Promise.resolve(true))).includes('ask')).toBe(false);
    vi.doUnmock('../src/app/state'); vi.doUnmock('../src/mindbot/client'); vi.resetModules();
  });
  it('S04, S17: a crash copy that cannot be taken away is an error, and the limit counts in the write itself', async () => {
    const { recovery, MAX_ALL_BYTES } = await import('../src/core/recovery');
    expect(await recovery.put({ key: 'k', name: 'a.pdf', at: 1, bytes: enc('secret') })).toBe(true);
    H.fail = true; await expect(recovery.erase('k')).rejects.toThrow(); await expect(recovery.remove('k')).resolves.toBeUndefined();
    H.fail = false; await recovery.erase('k'); expect(idbRows('pdfbrick-recovery', 'docs').size).toBe(0);
    idbSeed('pdfbrick-recovery', 'meta', 'big', { key: 'big', name: 'b', at: 1, size: MAX_ALL_BYTES - 3 }, 'key', 2);
    expect(await recovery.put({ key: 'k2', name: 'a.pdf', at: 1, bytes: enc('four') })).toBe(false); expect(idbRows('pdfbrick-recovery', 'docs').size).toBe(0);
    expect(await recovery.put({ key: 'k2', name: 'a.pdf', at: 1, bytes: enc('abc') })).toBe(true); await recovery.clear();
  });
});

describe('automations', () => {
  function disk() {
    const store = new Map<string, Uint8Array>(), under = (d: string) => [...store.keys()].filter(k => k.startsWith(`${d}/`)).map(k => k.slice(d.length + 1));
    const d: Disk & { store: typeof store } = { store, sep: '/', waits: [], list: async p => [...new Set(under(p).map(n => n.split('/')[0]))], files: async p => under(p).filter(n => !n.includes('/')),
      read: async p => { const b = store.get(p); if (!b) throw new Error('gone'); return b; }, write: async (p, b) => { store.set(p, b); }, exists: async p => store.has(p) || under(p).length > 0, mkdir: async () => {}, isLink: async () => false,
      rename: async (a, b) => { if (store.has(b)) throw new Error('exists'); const hit = [...store].filter(([k]) => k === a || k.startsWith(`${a}/`)); if (!hit.length) throw new Error('gone'); for (const [k, v] of hit) { store.delete(k); store.set(b + k.slice(a.length), v); } },
      remove: async p => { if (!store.delete(p)) throw new Error('gone'); } };
    return d;
  }
  /* a run stopped right after its result was put in place, before anything else */
  const stoppedRun = async (then: (d: ReturnType<typeof disk>) => void) => {
    const d = disk(); d.store.set('/in/Processing/run-a/s.pdf', enc('source'));
    const rename = d.rename; d.rename = async (a, b) => { await rename(a, b); if (b === '/out/r.pdf') { d.rename = async () => { throw new Error('off'); }; d.write = async () => { throw new Error('off'); }; d.remove = async () => { throw new Error('off'); }; } };
    const write = d.write, remove = d.remove;
    await commit(d, '/out', 'run-a', [{ name: 'r.pdf', read: async () => enc('result'), from: ['s.pdf'] }], { inDir: '/in', moves: [{ name: 's.pdf', to: 'Done' }] }).catch(() => undefined);
    d.rename = rename; d.write = write; d.remove = remove; then(d);
    expect(d.store.has(`/out/${RUNS}/run-a/${MARKER}`)).toBe(true);
    const hour = 3_600_000, now = Date.now() + hour; await recover(d, '/out', now); await recover(d, '/out', now + 70_000);
    return [...d.store.keys()];
  };
  it('S08: a result is known by what is in it, not by its name', async () => {
    const good = await stoppedRun(() => {}); expect(good).toContain('/in/Done/s.pdf'); expect(good).toContain('/out/r.pdf');
    const moved = await stoppedRun(d => { d.store.set('/out/r (2).pdf', d.store.get('/out/r.pdf')!); d.store.set('/out/r.pdf', enc('theirs')); }); expect(moved).toContain('/in/Done/s.pdf');
    const other = await stoppedRun(d => { d.store.set('/out/r.pdf', enc('theirs')); }); expect(other).toContain(`/in/${REVIEW}/s.pdf`); expect(other).toContain('/out/r.pdf'); expect(other).not.toContain('/in/Done/s.pdf');
  });
});

describe('checks that say what they did not do', () => {
  const drawer = (bad: number[]) => ({ withDoc: async (b: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f(b, { pages: Array(b[0]).fill(0) }), pixels: async (e: Uint8Array, _d: unknown, i: number) => { if (e[1] === 1 && bad.includes(i)) throw new Error('cannot'); return { data: new Uint8ClampedArray(16), width: 2, height: 2 }; } }) as never;
  const all = (n: number) => Array.from({ length: n }, (_, i) => [i, i] as [number, number]);
  it('S11: an original page that cannot be drawn is counted as not compared', async () => {
    const said: number[] = []; onUnchecked(n => said.push(n)); const was = Uint8Array.of(30, 1), now = Uint8Array.of(30, 2);
    expect(await checkPairs(drawer([]), was, now, 30, all(30))).toBeNull(); expect(said).toEqual([]);
    const open = Array.from({ length: 30 }, (_, i) => i); expect(await checkPairs(drawer(open), was, now, 30, all(30))).toBeNull(); expect(said).toEqual([30]); said.length = 0;
    expect(await checkCandidate(drawer(open), was, now, 30, open)).toBeNull(); expect(said).toEqual([30]); onUnchecked(() => {});
  });
  it('S14, S15: an embedded file replaced by another is missed, and a file that cannot be read is said to be one', () => {
    const was = new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/chart-deck.pptx'))), z = unzipSync(was);
    const deck = zipSync({ ...z, 'ppt/embeddings/a.bin': enc('contract'), 'ppt/media/m.mp4': enc('film') });
    expect(fewer(deck, deck)).toEqual([]);
    expect(fewer(deck, zipSync({ ...z, 'ppt/embeddings/moved.bin': enc('contract'), 'ppt/media/m.mp4': enc('film') }))).toEqual([]);
    expect(fewer(deck, zipSync({ ...z, 'ppt/embeddings/a.bin': enc('nothing!'), 'ppt/media/m.mp4': enc('film') }))).toEqual(['embedded files']);
    const chart = Object.keys(z).find(n => /\/charts\/chart[^/]*\.xml$/.test(n))!, emptied = new TextDecoder().decode(z[chart]).replace(/<c:ser>[\s\S]*<\/c:ser>/, '');
    expect(fewer(was, zipSync({ ...z, [chart]: enc(emptied) }))).toEqual(['charts']);
    expect(fewer(was, enc('PK not a package at all'))).toEqual(['parts that could not be compared']); expect(fewer(enc('a,b\n1,2'), was)).toEqual([]);
  });
});

it('S16: a reader that cannot start in its worker never runs in the window instead', async () => {
  vi.stubGlobal('Worker', class { constructor() { throw new Error('no workers here'); } });
  const { runReader } = await import('../src/formats/run-reader');
  await expect(runReader('docx' as never, enc('x'), 'a.docx')).rejects.toThrow('no workers here');
  vi.unstubAllGlobals();
});
