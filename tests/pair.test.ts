// Files straight between a phone and a PC (src/pair): the code, the lock on what goes through the service, and names.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { newCode, codeLink, readCode, lock, safeName, PAIR, pairReady } from '../src/pair/link';

const APP = 'https://pdfbrick.com/app/';
describe('phone to PC', () => {
  it('reads its own code back, and no other', () => {
    const c = newCode();
    expect(readCode(codeLink(c, APP), APP)).toEqual(c);
    expect(readCode(`#pair=${c.room}.${c.key}`, '')).toEqual(c);
    for (const s of ['', 'https://pdfbrick.com/app/', codeLink(c, 'https://evil.example/'), `${APP}#pair=${c.room}`, `${APP}#pair=short.${c.key}`]) expect(readCode(s, APP)).toBeNull();
    expect(newCode().key).not.toBe(c.key);
  });
  it('locks what goes through the service: changed, sent back or with another key, it does not open', async () => {
    const c = newCode(), pc = await lock(c.key, 'pc'), phone = await lock(c.key, 'phone'), said = await pc.shut({ sdp: 'x' });
    expect(await phone.open(said)).toEqual({ sdp: 'x' });
    await expect(pc.open(said)).rejects.toThrow();
    await expect((await lock(newCode().key, 'phone')).open(said)).rejects.toThrow();
    await expect(phone.open(said.slice(0, 30) + (said[30] === 'A' ? 'B' : 'A') + said.slice(31))).rejects.toThrow();
  });
  it('takes no folders or hidden names from the other device', () => {
    expect(safeName('../../etc/passwd')).not.toMatch(/[\\/]|^\./);
    expect(safeName('C:\\a\\b.pdf')).not.toMatch(/[\\:]/);
    expect(safeName('')).toBe('file'); expect(safeName('Bill 2026.pdf')).toBe('Bill 2026.pdf');
  });
  it('is offered only when its service has an address, which the page then may reach', () => {
    if (!PAIR) { if (!import.meta.env.DEV) expect(pairReady()).toBe(false); return; }
    expect(PAIR).toMatch(/^wss:\/\/[\w.-]+$/); expect(readFileSync('index.html', 'utf8')).toContain(` ${PAIR}`);
  });
});
