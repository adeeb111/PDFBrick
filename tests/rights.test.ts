// @vitest-environment happy-dom
// The permission layer: what a PDF's own lock leaves open, and that a change, a tool and the window obey it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { DocumentController, OperationError, insist } from '../src/core/controller';
import { FULL, forgetRights, may, needOf, raise, refused, rightsFromP, rightsOf, setRights, type Rights } from '../src/core/rights';
import { pdfRights, refusedOf } from '../src/core/pdf-rights';
import { rotate } from '../src/core/ops';
import { insistTool, offered, readsOut } from '../src/tools/allowed';
import { toolById } from '../src/tools/registry';
import { besideRemarks, drawings } from '../src/draw/store';
import { emptyPage } from '../src/draw/model';
import { readOnly, reads } from '../src/app/reader';

const pdf = async (n = 2) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300, 400]); return d.save(); };
const only = (o: Partial<Rights>): Rights => ({ print: false, copy: false, edit: false, annotate: false, fill: false, assemble: false, ai: false, source: 'pdf', ...o });
const locked = () => new Uint8Array(readFileSync('tests/fixtures/locked/owner-locked.pdf'));
/* a change that does nothing, of a kind */
const op = (kind: string) => ({ kind, label: kind, run: async (b: Uint8Array) => b });
const bits = (...ns: number[]) => ns.reduce((p, n) => p | (1 << (n - 1)), 0);

afterEach(() => { for (const id of ['x', 'doc1', 'doc2']) forgetRights(id); vi.useRealTimers(); });

describe('rights from /P', () => {
  it('reads each bit', () => {
    expect(rightsFromP(-4)).toEqual({ ...FULL, source: 'pdf' });
    expect(rightsFromP(bits(3))).toEqual(only({ print: true, lowPrint: true }));
    expect(rightsFromP(bits(3, 12))).toEqual(only({ print: true }));
    expect(rightsFromP(bits(3), 2)).toEqual(only({ print: true }));
    expect(rightsFromP(bits(4))).toEqual(only({ edit: true, assemble: true }));
    expect(rightsFromP(bits(5))).toEqual(only({ copy: true, ai: true }));
    expect(rightsFromP(bits(6))).toEqual(only({ annotate: true, fill: true }));
    expect(rightsFromP(bits(9))).toEqual(only({ fill: true }));
    expect(rightsFromP(bits(11))).toEqual(only({ assemble: true }));
    expect(rightsFromP(bits(2))).toEqual({ ...FULL, source: 'pdf' });
  });
  it('leaves out the bits the oldest lock does not have', () => expect(rightsFromP(bits(9, 11), 2)).toEqual(only({})));
  it('reads them from a file as it is on disk', async () => {
    expect(await pdfRights(locked())).toEqual(only({ print: true, copy: true, ai: true, lowPrint: true }));
    expect(await pdfRights(await pdf())).toEqual(FULL);
    expect(await pdfRights(new Uint8Array([1, 2, 3]))).toEqual(FULL);
    expect(await refusedOf(locked(), 'print', 'copy')).toBe('');
    expect(await refusedOf(locked(), 'copy', 'edit')).toBe(refused('edit'));
  });
});

describe('the store', () => {
  it('allows everything until told otherwise, and again after', () => {
    expect(rightsOf('x')).toEqual(FULL);
    setRights('x', only({ print: true }));
    expect([may('x', 'print'), may('x', 'edit')]).toEqual([true, false]);
    raise('x'); expect(may('x', 'edit')).toBe(true);
    setRights('x', only({})); forgetRights('x'); expect(may('x', 'edit')).toBe(true);
  });
  it('allows nothing once the time is over', () => {
    vi.useFakeTimers(); vi.setSystemTime(1000);
    setRights('x', { ...FULL, source: 'server', until: 2000 });
    expect(may('x', 'edit')).toBe(true);
    vi.setSystemTime(2000);
    expect(may('x', 'print')).toBe(false);
    expect(() => insist('x', 'print')).toThrow('The time this file could be used is over.');
  });
  it('takes a change it does not know as editing', () => {
    expect(['fill-form', 'mark', 'rotate', 'something new', 'constructor'].map(kind => needOf({ kind }))).toEqual(['fill', 'annotate', 'assemble', 'edit', 'edit']);
    expect(needOf({ kind: 'drawing-save', needs: 'annotate' })).toBe('annotate');
  });
});

describe('a change to a document', () => {
  it('is refused in plain words, and the document stays as it was', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await pdf()), was = c.current(id);
    setRights(id, only({ fill: true }));
    await expect(c.apply(id, rotate([0], 90))).rejects.toThrow(OperationError);
    await expect(c.apply(id, op('text-edit'))).rejects.toThrow('The author of this PDF does not allow changing it.');
    expect(c.current(id)).toBe(was);
    /* a form that may be filled in, in a file that may not be edited */
    await expect(c.apply(id, op('fill-form'))).resolves.toBeTruthy();
    raise(id); await c.apply(id, rotate([0], 90));
  });
  it('is made as before in a file with no limits', async () => {
    const c = new DocumentController(), id = await c.open('a.pdf', await pdf());
    await c.apply(id, rotate([0], 90));
    expect(c.current(id).label).not.toBe('Opened');
  });
  it('drawn on the page is stopped before it is made; a highlight is let through where comments are', () => {
    const hl = { id: 'K:hl1', col: '#F7D046', kind: 'hl' as const, straight: true, pts: [[1, 1, 8], [9, 1, 8]] as [number, number, number][], layer: 'notes' };
    setRights('x', only({ annotate: true }));
    drawings.change('x', 0, p => { p.ink.push(hl as never); });
    expect(drawings.page('x', 0).ink).toHaveLength(1);
    expect(() => drawings.change('x', 0, p => { p.ink = [{ ...hl, kind: 'pen' } as never]; })).toThrow(refused('edit'));
    setRights('x', only({}));
    expect(() => drawings.change('x', 0, p => { p.ink = []; })).toThrow(refused('annotate'));
    expect(drawings.page('x', 0).ink).toHaveLength(1);
    expect(besideRemarks({ ...emptyPage(), ink: [hl as never] })).toBe('');
  });
});

describe('tools', () => {
  it('start only on a document that allows them', () => {
    setRights('x', only({ fill: true, print: true }));
    const starts = (id: string) => offered(toolById(id)!, 'x');
    expect(['fill-form', 'form-data', 'word-count', 'images-to-pdf'].map(starts)).toEqual([true, true, true, true]);
    expect(['compress', 'redact', 'rotate', 'extract-pages', 'pdf-to-word', 'annotate'].map(starts)).toEqual([false, false, false, false, false, false]);
    expect(() => insistTool('pdf-to-word', 'x', true)).toThrow(refused('copy'));
    expect(offered(toolById('compress')!, null)).toBe(true);
    expect(offered(toolById('compress')!, 'free')).toBe(true);
  });
  it('that write another copy need copying too in a document from a rights server', () => {
    const starts = (id: string) => offered(toolById(id)!, 'x');
    setRights('x', { ...FULL, copy: false, source: 'server' });
    expect(['protect', 'protect-people', 'secure-export', 'compress', 'redact', 'pdf-to-word'].map(starts)).toEqual([false, false, false, false, false, false]);
    expect(['watermark', 'rotate', 'fill-form'].map(starts)).toEqual([true, true, true]);
    setRights('x', { ...FULL, copy: false, source: 'pdf' });
    expect(starts('compress')).toBe(true);
    /* (what these write would have none of the author's limits) */
    expect(['protect', 'cert-lock', 'n-up', 'booklet', 'pdfa', 'grayscale', 'fill-many'].map(starts)).toEqual([false, false, false, false, false, false, false]);
    /* copying is one thing, an AI reading it another */
    setRights('x', { ...FULL, ai: false, source: 'server' });
    expect(['pdf-to-word', 'to-markdown'].map(starts)).toEqual([true, false]);
    expect(refused('ai')).toBe('The author of this PDF does not allow AI assistants to read it.');
    expect(['pdf-to-markdown', 'form-data', 'rotate'].map(readsOut)).toEqual([true, true, false]);
  });
  it('are stopped where they are loaded, whoever runs them', async () => {
    setRights('x', only({}));
    const m = await toolById('word-count')!.load!(), r = await toolById('compress')!.load!();
    expect(m.run).toBeTypeOf('function');
    await expect(r.run({ docId: 'x' } as never)).rejects.toThrow(refused('edit'));
  });
});

describe('the window', () => {
  it('keeps a file that may not be edited in the reading view', () => {
    expect([readOnly('x'), reads('x'), readOnly(null)]).toEqual([false, false, false]);
    setRights('x', only({ fill: true }));
    expect([readOnly('x'), reads('x')]).toEqual([true, true]);
    raise('x'); expect(readOnly('x')).toBe(false);
  });
});
