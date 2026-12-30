// @vitest-environment happy-dom
// The 1.4 hunt's findings about lost work: what one window deletes, what is cleared, moved, filled in, exported or run
// again is kept or said.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { idbWrites, idbRows } from './fake-idb';
const io = vi.hoisted(() => ({ folders: ['E:\\one'], reads: [] as string[], onList: null as null | (() => void), calls: [] as string[], disk: [] as { path: string; size: number; modified: number }[], onWrite: null as null | (() => void) }));
vi.mock('../src/app/native', async o => ({ ...(await o<typeof import('../src/app/native')>()), isTauri: () => true, readPaths: async () => [] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: { path: string; folder: string; keep: boolean }) => {
  if (cmd === 'search_folders') return [...io.folders];
  if (cmd === 'add_known_folder') { io.folders.push('E:\\two'); return 'E:\\two'; }
  if (cmd === 'list_search_files') { const f = io.onList; io.onList = null; f?.(); return [{ path: `${a.folder}\\a.txt`, size: 5, modified: 1 }]; }
  if (cmd === 'list_site_files') return io.disk.map(x => ({ ...x }));
  if (cmd === 'write_site_file') { io.onWrite?.(); return undefined; }
  if (cmd === 'finish_site_files') { io.calls.push(`finish ${a.keep}`); return undefined; }
  if (cmd.includes('read')) { io.reads.push(a.path); return new TextEncoder().encode('words').buffer; }
  return null;
} }));
import { SaveLine } from '../src/core/save-turn';
import { key, newSheet } from '../src/office/sheet-io';
import { removeDuplicates, splitColumn } from '../src/office/sheet-clean';
import { exportMarkdown, exportEnex } from '../src/notes/interop';
import { newNotebook } from '../src/notes/store';
import { drawings } from '../src/draw/store';
import { emptyPage } from '../src/draw/model';
import { fill } from '../src/tools/automate/factory';
import { fillIn, addText } from '../src/research/add';
import { saveBase, removeBase, readBase } from '../src/database/store';
import * as M from '../src/database/model';
import { dropDatabase } from '../src/workspaces/settings';
import { writeSite, put, type Site } from '../src/web/site';
import { writeVsdx } from '../src/draw/visio-out';

beforeEach(() => { idbWrites.fail = false; });

describe('saves in a line', () => {
  it('two Save as waiting for one save still go one after the other (H3-4)', async () => {
    const line = new SaveLine(), log: string[] = []; let go!: () => void;
    const slow = line.run(() => new Promise<void>(r => { go = r; }));
    const one = (n: string) => line.alone(async () => { log.push(`${n} begins`); await new Promise(r => setTimeout(r, 5)); log.push(`${n} ends`); });
    const a = one('a'), b = one('b'); go(); await Promise.all([slow, a, b]);
    expect(log).toEqual(['a begins', 'a ends', 'b begins', 'b ends']);
  });
});

describe('databases in two windows (T7-1)', () => {
  it('one deleted elsewhere is not brought back by a save made from it', async () => {
    const b = M.newBase('Stock'); expect(await saveBase(b)).toBe('ok');
    expect(await saveBase({ ...b, updated: b.updated + 1 }, b.updated)).toBe('ok');
    expect(await removeBase(b.id)).toBe(true);
    expect(await saveBase({ ...b, updated: b.updated + 2 }, b.updated + 1)).toBe('conflict');
    expect(await readBase(b.id)).toBeNull();
  });
});

describe('clearing what is kept (H10-1)', () => {
  it('says so when it is still open or could not be cleared', async () => {
    const was = indexedDB.deleteDatabase; const how = (k: string) => { (indexedDB as unknown as Record<string, unknown>).deleteDatabase = () => { const r: Record<string, () => void> = {}; setTimeout(() => r[k]?.(), 0); return r; }; };
    try {
      how('onblocked'); await expect(dropDatabase('x')).rejects.toThrow('another PDFBrick window');
      how('onerror'); await expect(dropDatabase('x')).rejects.toThrow('could not be cleared');
      how('onsuccess'); await dropDatabase('x');
    } finally { indexedDB.deleteDatabase = was; }
  });
});

describe('Remove duplicates and Split', () => {
  it('names, rules and the filter follow the rows (H5-1)', () => {
    const s = newSheet('S'); ['h', 'a', 'a', 'b', 'c'].forEach((v, r) => s.cells.set(key(r, 0), v));
    s.names = { Last: 'S!$A$5', Gone: 'S!$A$3' }; s.filter = { ref: 'A1:A5' };
    s.cf = [{ ref: 'A2:A5 C1:C9', type: 'cell', op: 'gt', f: ['$A$4'] }] as never; s.valid = [{ ref: 'A5', type: 'list', f: ['$A$4:$A$5'] }] as never;
    const o = newSheet('O'); o.names = { There: 'S!$A$4' };
    expect(removeDuplicates(s, { r1: 0, c1: 0, r2: 4, c2: 0 }, true, (r, c) => s.cells.get(key(r, c)) ?? '', undefined, [s, o])).toBe(1);
    expect(s.names).toEqual({ Last: 'S!$A$4', Gone: '#REF!' }); expect(o.names).toEqual({ There: 'S!$A$3' });
    expect(s.filter.ref).toBe('A1:A4');
    expect(s.cf![0]).toMatchObject({ ref: 'A2:A4 C1:C9', f: ['$A$3'] }); expect(s.valid![0]).toMatchObject({ ref: 'A4', f: ['$A$3:$A$4'] });
  });
  it('more pieces than there is room for stay together in the last column (H5-2)', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), Array.from({ length: 1005 }, (_, i) => `p${i}`).join(','));
    expect(splitColumn(s, 0, 0, 0, ',')).toBe(1);
    expect(s.cells.get(key(0, 998))).toBe('p998'); expect(s.cells.get(key(0, 999))).toBe('p999,p1000,p1001,p1002,p1003,p1004');
  });
});

describe('notes going out (H5-3)', () => {
  const nb = newNotebook('Book', 'Sec'), p = nb.sections[0].pages[0];
  p.title = 'Page'; p.html = '<p>x<img src="data:image/webp;base64,AAAA" alt="w"></p>'; p.ink = [{ d: 'M10 10 L20 30', c: '#123456', w: 2 }];
  it('Markdown has the drawing and the WebP picture', async () => {
    const z = unzipSync(await exportMarkdown(nb, async () => null)), md = strFromU8(z['Book/Sec/Page.md']);
    expect(Object.keys(z).filter(k => /\.webp$/.test(k))).toHaveLength(1);
    expect(strFromU8(z['Book/Sec/_resources/Page-drawing.svg'])).toContain('d="M10 10 L20 30"'); expect(md).toContain('Page-drawing.svg');
  });
  it('Evernote too', async () => {
    const e = strFromU8(await exportEnex(nb, async () => null));
    expect(e).toContain('image/svg+xml'); expect(e).toContain('image/webp'); expect(e).not.toContain('Picture not found');
  });
});

describe('drawings', () => {
  it('a version kept earlier follows its pages (H5-5)', () => {
    const at = (x: number) => ({ ...emptyPage(), texts: [{ id: 't', text: `on ${x}`, x: 0, y: 0 }] });
    drawings.load('s', new Map([[0, at(0)], [2, at(2)]])); drawings.capture('s', 'kept'); drawings.remap('s', [-1, 0, 1]);
    const [st] = drawings.states('s'); expect((st.pages as [number, { texts: { text: string }[] }][]).map(([i, q]) => [i, q.texts[0].text])).toEqual([[1, 'on 2']]);
  });
  it('a picture Visio cannot take is counted, not dropped in silence (H5-4)', async () => {
    const q = emptyPage(); q.texts.push({ id: 't', text: 'hi', x: 0, y: 20 } as never); q.pics.push({ id: 'p', x: 0, y: 0, w: 10, h: 10, src: 'data:image/bmp;base64,AAAA' } as never);
    const left = { pics: 0 }, was = Image.prototype.decode; Image.prototype.decode = async () => { throw new Error('no'); };
    try { await writeVsdx(q, { notes: true, drawing: true }, { w: 100, h: 100 }, 'x', left); } finally { Image.prototype.decode = was; }
    expect(left.pics).toBe(1);
  });
});

describe('Document Factory (H4-13)', () => {
  it('looks over a page once for all its columns; a value is never read as a placeholder', () => {
    const q = emptyPage(); q.texts.push({ id: 't', text: '{{A}} {{b (x)}} {{C}}', x: 0, y: 0 } as never);
    expect(fill(new Map([[0, q]]), ['a', 'B (x)', ''], ['{{B (x)}}', '2', '3']).get(0)!.texts[0].text).toBe('{{B (x)}} 2 {{C}}');
  });
});

describe('Research', () => {
  const s = { tag: 'k', author: 'Typed, Me', title: 'Mine', year: '', added: 1, topics: [], check: ['title'] } as never;
  it('details from a DOI fill what is missing or unsure, not what was typed (H7-14)', () => {
    expect(fillIn(s, { tag: 'z', author: 'Other, O', title: 'Exact', year: '2020', volume: '3' } as never)).toEqual({ tag: 'k', author: 'Typed, Me', title: 'Exact', year: '2020', volume: '3', added: 1, topics: [] });
  });
  it('a reference that could not be kept is never counted as added (H7-12)', async () => {
    idbWrites.fail = true; await expect(addText('10.1000/xyz123')).rejects.toThrow('could not be kept');
    idbWrites.fail = false; expect((await addText('10.1000/xyz123')).added).toHaveLength(1);
    expect(idbRows('pdfbrick-research', 'sources').size).toBe(1);
  });
});

describe('a folder added while the folders are read (T7-2)', () => {
  it('is read before that reading ends', async () => {
    const { refreshIndex, addFolders } = await import('../src/search/folders');
    let added: Promise<unknown> = Promise.resolve(); io.onList = () => { added = addFolders(['documents']); };
    await refreshIndex(); await added;
    expect(io.reads.some(r => r?.startsWith('E:\\two'))).toBe(true);
  }, 20_000);
});

describe('a website folder changed while it is saved (H3-5)', () => {
  const site = (): Site => { const s: Site = { name: 'M', dir: 'C:/s', files: new Map(), changed: new Set() } as never; put(s, 'a.html', 'new'); return s; };
  it('is asked about before anything is written over', async () => {
    io.disk = [{ path: 'a.html', size: 3, modified: 1 }]; const s = site(); s.disk = new Map(); const S = await import('../src/web/site');
    const known = await S.changedOutside(s); expect(known).toEqual(['a.html']);
    io.calls.length = 0; const asked: string[][] = [];
    expect(await writeSite(s, [], async n => { asked.push(n); return false; })).toBeNull();
    expect([asked, io.calls]).toEqual([[['a.html']], ['finish false']]); expect(s.changed.has('a.html')).toBe(true);
    io.calls.length = 0; expect(await writeSite(s, ['a.html'], async () => { throw new Error('not asked twice'); })).toBe(1); expect(io.calls).toEqual(['finish true']);
  });
});
