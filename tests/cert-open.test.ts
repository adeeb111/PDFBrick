// @vitest-environment happy-dom
/* Opening a certificate-locked PDF in the window: the certificate file and its password are asked, a wrong password asks
   again, and its author's limits count. And the warning for a certificate that is only for signing. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
const io = vi.hoisted(() => ({ yes: true, pws: [] as (string | null)[], said: [] as (string | undefined)[], toasts: [] as string[] }));
vi.mock('../src/app/form', () => ({ ask: async () => io.yes, askForm: async (_t: string, _f: unknown, _b: string, said?: string) => { io.said.push(said); const pw = io.pws.shift(); return pw === null || pw === undefined ? null : { pw }; } }));
vi.mock('../src/app/dom', () => ({ toast: (s: string) => { io.toasts.push(s); } }));
import { openCertLocked } from '../src/app/cert-open';
import { recipientOf, signsOnly } from '../src/secure/cert-lock';

const fx = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`)), p12 = 'sign/signer-aes.p12';
const pick = (n = p12) => async () => [{ name: 'me.p12', bytes: fx(n) }];
beforeEach(() => { io.yes = true; io.pws = []; io.said = []; io.toasts = []; });

describe('a certificate-locked PDF in the window', () => {
  it('asks again after a wrong password, then opens with what its author allows', async () => {
    io.pws = ['wrong', 'test-only']; const o = await openCertLocked('a.pdf', fx('cert-locked/aes256-no-changes.pdf'), pick());
    expect(io.said[0]).toBeUndefined(); expect(io.said[1]).toBeTruthy(); expect(o?.rights).toMatchObject({ source: 'pdf', edit: false }); expect(Buffer.from(o!.bytes.subarray(0, 5)).toString()).toBe('%PDF-');
  });
  it('is left closed when the person says no, chooses no file or gives up', async () => {
    const b = fx('cert-locked/aes256.pdf'); expect(await openCertLocked('a.pdf', b, async () => [])).toBeNull(); expect(await openCertLocked('a.pdf', b, pick())).toBeNull();
    io.yes = false; expect(await openCertLocked('a.pdf', b, async () => { throw new Error('asked'); })).toBeNull(); expect(io.toasts).toEqual([]);
  });
});
describe('Remove password on a certificate-locked PDF', () => {
  const run = async (n: string) => { const made: string[] = []; await (await import('../src/tools/protect/unlock')).run({ pickFiles: async (a: string) => (a.includes('p12') ? pick()() : [{ name: 'a.pdf', bytes: fx(`cert-locked/${n}`) }]), openAsNew: async (name: string, b: Uint8Array) => { made.push(name); expect(Buffer.from(b).includes('/Encrypt')).toBe(false); }, toast: (x: string) => { io.toasts.push(x); } } as never); return made; };
  it('gives an open copy to someone it is locked for, unless its author limits it', async () => {
    io.pws = ['test-only']; expect(await run('aes256.pdf')).toEqual(['a-unlocked.pdf']); expect(io.toasts).toEqual([expect.stringMatching(/unlocked copy/)]); io.toasts = [];
    io.pws = ['test-only']; expect(await run('aes256-no-changes.pdf')).toEqual([]); expect(io.toasts).toEqual([expect.stringMatching(/its lock stays on/)]);
  });
});
it('knows a certificate that is only for signing', () => {
  const c = recipientOf(fx('sign/signer.crt')), use = (bits: number) => ({ ...c, tbs: new Uint8Array([1, 6, 3, 0x55, 0x1d, 0x0f, 1, 1, 0xff, 4, 4, 3, 2, 5, bits]) });
  expect([signsOnly(use(0xc0)), signsOnly(use(0x20)), signsOnly(use(0x10)), signsOnly({ ...c, tbs: new Uint8Array([1, 2]) })]).toEqual([true, false, false, false]);
});
