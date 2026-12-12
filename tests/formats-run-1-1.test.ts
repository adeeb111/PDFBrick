// @vitest-environment happy-dom
// Readers run on made-up files in the 1.1 test round: each test is a file that read wrong before.
import { describe, it, expect } from 'vitest';
import { splitMbox, readMessage } from '../src/formats/mail';

const enc = new TextEncoder();
const le16 = (v: number) => [v & 255, v >> 8], le32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
const ascii = (s: string) => [...enc.encode(s)];
/** A DICOM file: the preamble, the transfer syntax, then the given fields written implicit (tag, 4-byte length). */
function dicom(syntax: string, fields: [number, number, number[]][]): Uint8Array {
  const ts = ascii(syntax.length % 2 ? syntax + '\0' : syntax), out = [...new Uint8Array(128), ...ascii('DICM'), ...le16(2), ...le16(0x10), ...ascii('UI'), ...le16(ts.length), ...ts];
  for (const [g, e, v] of fields) out.push(...le16(g), ...le16(e), ...le32(v.length), ...v);
  return Uint8Array.from(out);
}

describe('mail', () => {
  it('a mailbox message in UTF-8 (8bit) keeps its letters', async () => {
    const body = 'আমি € 中文 مرحبا — “quotes”';
    const box = `From a@b Thu Jan  1 00:00:00 2026\nFrom: x@example.test\nSubject: hi\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\n${body}\n`;
    const { messages } = splitMbox(enc.encode(box));
    expect((await readMessage(messages[0])).text.trim()).toBe(body);
  });
});
