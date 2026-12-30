// @vitest-environment happy-dom
/* A PDF's lock is not lost on the way through PDFBrick: what is saved has the same password, or is locked for the same
   people; a lock that could not be put on is an error, never an open file; and a new password lifts nobody's limits. */
import { it, expect, vi, describe, beforeEach } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
const said: string[] = [], answers: Record<string, unknown>[] = [];
vi.mock('../src/app/state', () => ({ renderer: nodeRenderer() }));
vi.mock('../src/app/dom', () => ({ toast: (s: string) => { said.push(s); } }));
vi.mock('../src/app/form', () => ({ askForm: async () => answers.shift() ?? null, ask: async () => true }));
import { PdfPermissionFlag as P } from '@embedpdf/models';
import { goingOut, plainAllowed } from '../src/app/going-out';
import { unlockForOpen, passwordOf } from '../src/app/unlock';
import { forgetLock, keepLock } from '../src/core/kept-lock';
import { pdfRights } from '../src/core/pdf-rights';
import { FULL, forgetRights, rightsFromP, setRights } from '../src/core/rights';
import { lockWithPassword } from '../src/secure/lock';
import { STEPS } from '../src/workflow/steps';

type R = { withDoc<T>(b: Uint8Array, f: (e: { setDocumentEncryption: Function; isOwnerUnlocked: Function; saveAsCopy: Function }, d: { pages: unknown[] }) => Promise<T>, pw?: string): Promise<T> };
const real = nodeRenderer() as unknown as R, PW = 'open-me-please';
const plain = async () => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([200, 300]).drawText('Secretword', { x: 20, y: 200, font: f }); return d.save({ useObjectStreams: false }); };
const opens = (b: Uint8Array, pw?: string) => real.withDoc(b, async (_e, d) => d.pages.length, pw).catch(() => 0);
beforeEach(() => { said.length = answers.length = 0; forgetLock('d'); forgetRights('d'); });

describe('saving a file that was opened with its password', () => {
  it('keeps the password, and its author\'s limits', async () => {
    const shut = await lockWithPassword(real as never, await plain(), { user: PW, flags: P.ExtractForAccessibility | P.Print });
    answers.push({ pw: PW });
    const open = await unlockForOpen({ name: 'a.pdf', bytes: shut });
    expect(await opens(open!)).toBe(1); expect(passwordOf.get(open!)).toBe(PW);
    keepLock('d', { password: passwordOf.get(open!)! }); setRights('d', await pdfRights(shut));
    expect(plainAllowed('d')).toBe(false);
    const out = await goingOut('d', open!);
    expect(await opens(out)).toBe(0); expect(await opens(out, 'wrong')).toBe(0); expect(await opens(out, PW)).toBe(1);
    expect(await pdfRights(out)).toMatchObject({ print: true, copy: false, edit: false, fill: false });
    expect(await real.withDoc(out, async (e, d) => e.isOwnerUnlocked(d).toPromise(), PW)).toBe(false);
  }, 60_000);
  it('a file without limits opens fully with that password', async () => {
    keepLock('d', { password: PW }); setRights('d', { ...FULL });
    const out = await goingOut('d', await plain());
    expect(await opens(out)).toBe(0); expect(await real.withDoc(out, async (e, d) => e.isOwnerUnlocked(d).toPromise(), PW)).toBe(true);
  }, 60_000);
});

describe('a lock that could not be put on', () => {
  const broken = { withDoc: (b: Uint8Array, f: Function, pw?: string) => real.withDoc(b, async (e, d) => f({ setDocumentEncryption: () => ({ toPromise: async () => false }), saveAsCopy: (x: never) => e.saveAsCopy(x) }, d), pw) };
  const silent = { withDoc: (b: Uint8Array, f: Function, pw?: string) => real.withDoc(b, async (e, d) => f({ setDocumentEncryption: () => ({ toPromise: async () => true }), saveAsCopy: (x: never) => e.saveAsCopy(x) }, d), pw) };
  const step = async (renderer: unknown, pw = PW, p = {}) => { const { sessionPasswords } = await import('../src/workflow/steps'); sessionPasswords.set('W', pw); return STEPS.find(s => s.id === 'protect')!.run!(await plain(), { print: true, copy: true, edit: true, ...p }, { flowId: 'W', name: 'a.pdf', renderer, log: () => undefined } as never); };
  it('is an error in the workflow step, and never an open file', async () => {
    await expect(step(broken)).rejects.toThrow(/Encryption failed/);
    await expect(step(silent)).rejects.toThrow(/Encryption failed/);
  }, 60_000);
  it('the step takes the same passwords as the tool, however the letters are typed', async () => {
    await expect(step(real, '密'.repeat(43))).rejects.toThrow(/too long/); await expect(step(real, 'abc')).rejects.toThrow(/6 characters/);
    const out = await step(real, 'Pässwörd'.normalize('NFD')) as Uint8Array;
    expect(await opens(out, 'Pässwörd'.normalize('NFC'))).toBe(1); expect(await opens(out)).toBe(0);
  }, 60_000);
});

describe('a new password on a file whose author limits it', () => {
  async function protect(over: Record<string, unknown>) {
    const { run } = await import('../src/tools/protect/protect'), made: Uint8Array[] = [], bytes = await plain();
    setRights('d', rightsFromP(P.Print | P.CopyContents | P.FillForms | ~0xfff, 3));
    await run({ docId: 'd', controller: { current: () => ({ bytes }) }, docName: () => 'a.pdf', unattended: true, form: async () => ({ user: PW, again: PW, owner: '', print: true, copy: true, edit: false, ...over }), toast: (s: string) => { said.push(s); }, download: (_n: string, b: Uint8Array) => { made.push(b); }, renderer: real } as never);
    return made;
  }
  it('does not allow more than its author does', async () => {
    expect(await protect({ edit: true })).toHaveLength(0); expect(said.join()).toMatch(/does not allow/);
    expect(await protect({ owner: 'my-own-password' })).toHaveLength(0);
    const [out] = await protect({}); expect(await pdfRights(out)).toMatchObject({ print: true, copy: true, edit: false, annotate: false, lowPrint: true });
  }, 60_000);
});
