// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { zipSync } from 'fflate';
import { readManifest, checkArchive } from '../src/project/manifest';

describe('Project files', () => {
  it('reads a good manifest', () => {
    const m = readManifest({ app: 'PDFBrick', kind: 'project', v: 1, name: 'Lab', docs: [{ file: 'docs/1.pdf', name: 'a.pdf' }], books: [{ id: 'W1', name: 'Data', file: 'books/W1.json' }], story: 'story.json' });
    expect(typeof m).toBe('object');
    expect(m).toMatchObject({ name: 'Lab', docs: [{ file: 'docs/1.pdf' }], books: [{ id: 'W1' }] });
  });
  it('refuses damaged, foreign, newer or oversized manifests with a reason', () => {
    expect(readManifest(null)).toMatch(/missing/);
    expect(readManifest({ kind: 'drawing' })).toMatch(/not a PDFBrick project/);
    expect(readManifest({ kind: 'project', app: 'Other' })).toMatch(/another program/);
    expect(readManifest({ kind: 'project', v: 2 })).toMatch(/newer PDFBrick/);
    expect(readManifest({ kind: 'project', docs: 'x' })).toMatch(/damaged/);
    expect(readManifest({ kind: 'project', docs: [{ file: '../../evil.pdf', name: 'x' }] })).toMatch(/not valid/);
    expect(readManifest({ kind: 'project', books: [{ file: 'books/a.json' }] })).toMatch(/not valid/);
    expect(readManifest({ kind: 'project', docs: Array.from({ length: 101 }, (_, i) => ({ file: `docs/${i}.pdf`, name: 'x' })) })).toMatch(/too many/);
    expect(readManifest({ kind: 'project', story: 'other.json' })).toMatch(/story/);
  });
  it('refuses archives that would unpack too big or into too many parts, before unpacking them', () => {
    expect(checkArchive(new Uint8Array([1, 2, 3]))).toMatch(/not a zip/);
    expect(checkArchive(zipSync({ 'manifest.json': new TextEncoder().encode('{}') }))).toBeNull();
    const many: Record<string, Uint8Array> = {}; for (let i = 0; i < 200; i++) many[`docs/${i}.pdf`] = new Uint8Array(1);
    expect(checkArchive(zipSync(many))).toMatch(/too many parts/);
    // 20 MB of zeros packs into a few KB: the ratio gives it away
    expect(checkArchive(zipSync({ 'books/W1.json': new Uint8Array(20 * 1024 * 1024) }, { level: 9 }))).toMatch(/suspiciously/);
    // a document may pack that tightly (a blank page scanned without compression): its size is held by the limits
    expect(checkArchive(zipSync({ 'docs/1.pdf': new Uint8Array(20 * 1024 * 1024) }, { level: 9 }))).toBeNull();
  });
});

describe('Packing a project', () => {
  it('packs, checks the list against the archive, and refuses a list naming a missing part', async () => {
    const { packProject } = await import('../src/project/manifest');
    const { strToU8 } = await import('fflate');
    const man = (docs: string[]) => strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'P', docs: docs.map(f => ({ file: f, name: 'a.pdf' })), books: [], story: '' }));
    const ok = packProject({ 'manifest.json': man(['docs/1.pdf']), 'docs/1.pdf': strToU8('%PDF-1.7') });
    expect('zipped' in ok).toBe(true);
    expect(packProject({ 'manifest.json': man(['docs/1.pdf', 'docs/2.pdf']), 'docs/1.pdf': strToU8('%PDF-1.7') })).toEqual({ error: 'docs/2.pdf did not pack' });
  });
});
