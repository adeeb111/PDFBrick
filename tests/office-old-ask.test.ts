// @vitest-environment happy-dom
// Office cannot be shut in a sandbox (its Protected View will not export; Windows starts it outside PDFBrick's limits),
// so an old binary Office file, which PDFBrick cannot clean, is converted only after the person says yes; once a session.
import { describe, it, expect, vi } from 'vitest';

const sent: number[] = [];
let answer = false, asked = 0;
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => { sent.push(1); return new Uint8Array([37, 80, 68, 70]).buffer; } }));
vi.mock('../src/app/form', () => ({ ask: async () => { asked++; return answer; } }));
vi.mock('../src/tools/convert/office-clean', async real => ({ ...(await real<typeof import('../src/tools/convert/office-clean')>()), cleanForOffice: async (_n: string, b: Uint8Array) => b }));

const OLE = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(504).fill(0)]);
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(60).fill(0)]);

describe('older Office files are opened in Office only when the person says so', () => {
  it('asks for an old binary file, converts nothing on no, and asks once a session after yes', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const { convertWithOffice } = await import('../src/tools/convert/office-to-pdf');
    answer = false;
    await expect(convertWithOffice('old.doc', OLE)).rejects.toThrow(/chose not to/);
    expect(sent.length).toBe(0);
    answer = true;
    await convertWithOffice('old.doc', OLE);
    await convertWithOffice('older.xls', OLE);
    expect(asked).toBe(2);
    expect(sent.length).toBe(2);
  });
  it('does not ask for a newer file, which is cleaned before Office sees it', async () => {
    const before = asked;
    const { convertWithOffice } = await import('../src/tools/convert/office-to-pdf');
    await convertWithOffice('new.docx', ZIP);
    expect(asked).toBe(before);
  });
});
