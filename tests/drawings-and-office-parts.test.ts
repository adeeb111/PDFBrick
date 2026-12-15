// @vitest-environment happy-dom
// Time Machine takes a file's drawings back with its pages; an Office file is looked at before it replaces one.
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const toasts = vi.hoisted(() => [] as string[]);
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string) => { toasts.push(m); } }));
const { controller } = await import('../src/app/state');
const { drawings } = await import('../src/draw/store');
const { commitDrawings, goToVersion } = await import('../src/draw/commit');
const { brokenPart } = await import('../src/office/check-package');

const ink = (id: string) => ({ id, col: '#000000', kind: 'pen' as const, pts: [[10, 10, 2], [50, 50, 2]] as [number, number, number][] });
const inks = (doc: string) => (drawings.page(doc, 0).ink as { id: string }[]).map(x => x.id);

describe('going back to a version', () => {
  it('brings that version\'s drawings, keeps unsaved ones as a version, and forward again', async () => {
    const d = await PDFDocument.create(); d.addPage([300, 300]);
    const id = await controller.open('a.pdf', await d.save()), start = controller.current(id).id;
    drawings.load(id, new Map());
    drawings.change(id, 0, p => { p.ink.push(ink('IK:a')); });
    expect([await commitDrawings(id, 'editable', true), ...toasts]).toEqual([true]);
    const one = controller.current(id).id;
    drawings.change(id, 0, p => { p.ink.push(ink('IK:b')); });
    expect(await goToVersion(id, start, false)).toBe(true);
    expect(inks(id)).toEqual([]); expect(drawings.isDirty(id)).toBe(false);
    const all = controller.get(id).revisions.map(r => r.id);
    expect(await goToVersion(id, one, false)).toBe(true); expect(inks(id)).toEqual(['IK:a']);
    expect(await goToVersion(id, all[all.length - 1], false)).toBe(true); expect(inks(id)).toEqual(['IK:a', 'IK:b']);
    /* unsaved work on an old version: a newer one is not gone to */
    await goToVersion(id, start, false); drawings.change(id, 0, p => { p.ink.push(ink('IK:c')); });
    expect(await goToVersion(id, one, false)).toBe(false); expect(inks(id)).toEqual(['IK:c']);
    expect(controller.get(id).revisions.some(r => r.id === one)).toBe(true);
  });
});

describe('an Office file before it is written', () => {
  const pack = (x: Record<string, string>) => zipSync(Object.fromEntries(Object.entries({ '[Content_Types].xml': '<Types><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>', '_rels/.rels': '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>', 'word/document.xml': '<d/>', ...x }).map(([k, v]) => [k, strToU8(v)])));
  it('a sound one passes; a missing part or one that is not a zip is named', () => {
    expect(brokenPart(pack({}), 'docx')).toBeNull(); expect(brokenPart(pack({}), 'xlsx')).toBe('xl/workbook.xml');
    expect(brokenPart(Uint8Array.of(1, 2, 3), 'docx')).toBeTruthy();
  });
});
