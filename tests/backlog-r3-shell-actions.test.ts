// @vitest-environment happy-dom
// Round-3 backlog, shell group: a multi-file save keeps every file in its zip (H9-1), and a tool that saves and then
// reports a failure gets no "Saved" message with Open after it (H9-2); a draw.io .xml opens (T44-12); Send to Sheets
// keeps formula-like cells as text (T10-2).
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ toasts: [] as string[], opens: 0 }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string, k?: string, a?: unknown) => { H.toasts.push(`${k === 'bad' ? 'BAD ' : ''}${m}${a ? ' [Open]' : ''}`); }, download: () => undefined }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<typeof import('../src/app/native')>()), isTauri: () => false }));

import { zipNames, context, trueName, reportCsvName } from '../src/app/actions';
import { csv } from '../src/app/sendto';

beforeEach(() => { H.toasts.length = 0; });

describe('a report saved as CSV', () => {
  it('is named after its title in any script, Bengali and Hindi words whole', () => {
    expect(reportCsvName('Word count')).toBe('word-count.csv');
    expect(reportCsvName('শব্দ গণনা')).toBe('শব্দ-গণনা.csv');
    expect(reportCsvName('शब्द गिनती')).toBe('शब्द-गिनती.csv');
    expect(reportCsvName('عدد الكلمات')).toBe('عدد-الكلمات.csv');
    expect(reportCsvName('字数统计')).toBe('字数统计.csv');
    expect(reportCsvName('***')).toBe('report.csv');
  });
});

describe('saving from a tool', () => {
  it('H9-1: a name already taken by a suffixed one is not written over', () => {
    expect(zipNames(['a.pdf', 'a-2.pdf', 'a.pdf'])).toEqual(['a.pdf', 'a-2.pdf', 'a-3.pdf']);
    expect(zipNames(['A.pdf', 'a.pdf', 'notes', 'notes'])).toEqual(['A.pdf', 'a-2.pdf', 'notes', 'notes-2']);
    expect(new Set(zipNames(['x.pdf', 'x-2.pdf', 'x.pdf', 'x-2.pdf', 'x.pdf'])).size).toBe(5);
  });
  it('H9-2: a failure after a save is said once, with no "Saved" and no Open after it', async () => {
    const ctx = context('t');
    ctx.download('out.pdf', new Uint8Array([1, 2, 3]));
    ctx.toast('3 pages could not be read.', 'bad');
    await ctx.finish();
    await new Promise(r => setTimeout(r, 0));
    expect(H.toasts).toEqual(['BAD 3 pages could not be read.']);
  });
  it('a save said with the tool\'s own words still offers Open', async () => {
    const ctx = context('t');
    ctx.download('out.pdf', new Uint8Array([1, 2, 3]));
    ctx.toast('Done.');
    await ctx.finish();
    await new Promise(r => setTimeout(r, 0));
    expect(H.toasts).toEqual(['Done. [Open]']);
  });
});

describe('opening and sending on', () => {
  it('T44-12: a draw.io diagram saved as .xml passes the contents check, to be opened as a diagram', async () => {
    const f = { name: 'flow.xml', bytes: new TextEncoder().encode('<?xml version="1.0"?><mxfile host="app"><diagram name="Page-1"></diagram></mxfile>') };
    expect(await trueName(f)).toBe(f);
    expect(await trueName({ name: 'notes.xml', bytes: new TextEncoder().encode('<notes/>') })).toBeNull();
  });
  it('T10-2: a cell a spreadsheet would run is kept as text, also after spaces or a tab and with | or %', () => {
    expect(csv([[' =2+2', '\t=2+2', '|calc', '%2+2', '=1', 'plain', '3']])).toBe(`"' =2+2","'\t=2+2","'|calc","'%2+2","'=1",plain,3\r\n`);
  });
});
