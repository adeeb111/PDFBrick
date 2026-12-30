// @vitest-environment happy-dom
/* Certificates, signing and Redact as workflow steps, and Protect for people from the command line and for AI apps. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
const io = vi.hoisted(() => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  return { kept: new Map<string, string>(), calls: [] as { path: string; body: Record<string, unknown> | null; token: string | null }[], ended: false, signKey: '' };
});
vi.mock('../src/app/native', async o => ({ ...await o<object>(), isTauri: () => true }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: Record<string, never>) => {
  if (c === 'rights_device') return 'Desk';
  if (c === 'rights_kept') return io.kept.get(a.name) ?? null;
  if (c === 'rights_keep') { if (a.value === null) io.kept.delete(a.name); else io.kept.set(a.name, a.value); return true; }
  if (c !== 'rights_call') return null;
  io.calls.push({ path: a.path, body: a.body, token: a.token });
  if (io.ended && a.path !== 'login') return { status: 401, body: { code: 'sign-in' } };
  io.signKey ||= btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('spki', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).publicKey))));
  return { status: 200, body: a.path === 'about' ? { signKey: io.signKey } : a.path === 'login' ? { token: 'T', name: 'Ann', role: 'author' } : a.path === 'docs' ? { id: '11111111-1111-1111-1111-111111111111' } : {} };
} }));
import { lacking, sessionSigners, STEPS, takeSigner, type StepCtx, type Workflow } from '../src/workflow/steps';
import { toText } from '../src/app/form';
import { certLocked, openWithCertificate } from '../src/secure/cert-unlock';
import { checkSignatures } from '../src/secure/sign-pdf';
import { runSteps } from '../src/workflow/run-steps';
import { flowFromText, flowToText } from '../src/bricks/flowfile';
import { studioFlow } from '../src/bricks/studio-flow';
import { controller } from '../src/app/state';
import { runUnattended, settingsOf } from '../src/terminal/unattended';
import * as C from '../src/rights/client';
import { sealedIn } from '../src/rights/format';
import { nodeRenderer } from './helpers/node-pdfium';

const read = (p: string) => new Uint8Array(readFileSync(p)), SLOW = 60_000, PW = 'test-only', SERVER = 'https://rights.example';
const crt = read('tests/fixtures/sign/signer.crt'), p12 = read('tests/fixtures/sign/signer-aes.p12');
async function page(...lines: string[]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([400, 400]); lines.forEach((s, i) => p.drawText(s, { x: 40, y: 340 - i * 40, size: 14, font: f })); return d.save(); }
const step = (id: string) => STEPS.find(s => s.id === id)!;
function renderer() {
  const open = new Map<string, Uint8Array>(), r = nodeRenderer() as unknown as { withDoc(b: Uint8Array, f: unknown): Promise<unknown> };
  return Object.assign(r, {
    sync: async (k: string, _n: number, b: Uint8Array) => { open.set(k, b); }, close: async (k: string) => { open.delete(k); },
    pageText: (k: string, i: number) => r.withDoc(open.get(k)!, (e: { extractText(d: unknown, p: number[]): { toPromise(): unknown } }, d: unknown) => e.extractText(d, [i]).toPromise()),
    search: (k: string, s: string) => r.withDoc(open.get(k)!, async (e: { searchAllPages(d: unknown, s: string, o: object): { toPromise(): Promise<{ results: unknown[] }> } }, d: unknown) => (await e.searchAllPages(d, s, { flags: [] }).toPromise()).results),
  });
}
const ctx = (said: string[] = [], flowId = 'W'): StepCtx => ({ renderer: renderer() as never, name: 'a.pdf', log: s => said.push(s), flowId });
const flow = (...steps: [string, Workflow['steps'][0]['params']?][]): Workflow => ({ id: 'W', name: 'W', steps: steps.map(([step, params]) => ({ step, params: params ?? {} })) });

describe('workflow steps', () => {
  it('Lock for certificates makes a copy that opens with the certificate, also from a workflow file', async () => {
    const s = step('cert-lock'), b = await page('Garden plan');
    await expect(s.run!(b, s.defaults, ctx())).rejects.toThrow(/choose the certificates/);
    const w = flow(['cert-lock', { ...s.defaults, certs: toText(crt) }]), back = flowFromText(flowToText(studioFlow(w)));
    const out = await s.run!(b, (back.steps[0] as unknown as { params: never }).params, ctx());
    expect(await certLocked(out)).toBeTruthy();
    expect((await PDFDocument.load((await openWithCertificate(out, p12, PW)).bytes)).getPageCount()).toBe(1);
    await expect(s.run!(b, { ...s.defaults, certs: 'not base64 !' }, ctx())).rejects.toThrow();
  }, SLOW);

  it('Sign with certificate keeps the certificate in memory only, asks for it, and comes last', async () => {
    const w = flow(['sign-cert', step('sign-cert').defaults]), b = await page('Agreement');
    sessionSigners.clear(); expect(lacking(w)).toMatch(/certificate/);
    await expect(takeSigner('W', { _p12: toText(p12), _pass: 'wrong' })).rejects.toThrow(); expect(lacking(w)).toMatch(/certificate/);
    await takeSigner('W', { _p12: toText(p12), _pass: PW }); expect(lacking(w)).toBeNull();
    const out = await step('sign-cert').run!(b, step('sign-cert').defaults, ctx());
    expect(await checkSignatures(out)).toHaveLength(1);
    expect(() => flowFromText(flowToText(studioFlow(w)))).toThrow(/certificate is never saved/);
    const failed = new Map<number, string>(), made = await runSteps(flow(['sign-cert', step('sign-cert').defaults], ['reverse']), [{ name: 'a.pdf', bytes: b }], () => {}, failed);
    expect(made).toEqual([]); expect([...failed.values()].join()).toMatch(/last step/);
  }, SLOW);

  it('Redact takes the words out, leaves a file without them as it is, and stops when nothing was said', async () => {
    const s = step('redact'), said: string[] = [];
    await expect(s.run!(await page('x'), s.defaults, ctx())).rejects.toThrow(/say what to take out/);
    const out = await s.run!(await page('Name: Zorblat', 'Stays here', 'Call Quimby'), { ...s.defaults, words: 'Zorblat\nQuimby' }, ctx(said)), r = renderer();
    await r.sync('k', 1, out); const text = String(await r.pageText('k', 0));
    expect(text).toContain('Stays here'); expect(text).not.toMatch(/Zorblat|Quimby/);
    const plain = await page('Nothing of it'); expect(await s.run!(plain, { ...s.defaults, words: 'Zorblat' }, ctx(said))).toBe(plain);
    expect(said.join()).toMatch(/Nothing found/);
  }, SLOW);
});

describe('Protect for people without a window', () => {
  const run = async (flags: Record<string, string>, yes: boolean) => {
    const said: string[] = [], id = await controller.open('plan.pdf', await page('Plan'));
    const r = await runUnattended('protect-people', id, { flags: new Map(Object.entries({ server: SERVER, ...flags })), extra: [], yes, say: s => said.push(s), warn: s => said.push(s) });
    return { ...r, said: said.join(' ') };
  };
  const docs = () => io.calls.filter(c => c.path === 'docs');
  beforeEach(async () => { io.ended = false; io.kept.clear(); await C.signOut(SERVER); io.calls = []; });
  const lend = async () => { await C.signIn(SERVER, { trust: async () => true, signIn: async () => ({ name: 'Ann', password: 'x' }) }); await C.lend(SERVER); };

  it('sends nothing before the person signed in themselves', async () => {
    const r = await run({ people: 'ben' }, true);
    expect(r.failed).toBe(true); expect(r.said).toMatch(/Sign in first.*rights in https:\/\/rights\.example/); expect(r.outputs).toEqual([]); expect(io.calls).toEqual([]);
  });
  it('gives nobody access without a yes, and with it to the people named', async () => {
    await lend();
    const no = await run({ people: 'ben, cleo' }, false);
    expect(no.failed).toBe(true); expect(no.said).toMatch(/ben, cleo/); expect(docs()).toEqual([]);
    const ok = await run({ people: 'ben, cleo', ends: '7', print: 'yes' }, true);
    expect(ok.failed).toBe(false); expect(ok.outputs).toHaveLength(1); expect(await sealedIn(ok.outputs[0].bytes)).toBeTruthy();
    expect((docs()[0].body!.people as { name: string; rights: string[]; until?: number }[]).map(p => [p.name, p.rights, !!p.until])).toEqual([['ben', ['print'], true], ['cleo', ['print'], true]]);
  }, SLOW);
  it('says it when the sign-in is over, and signing out takes it back', async () => {
    await lend(); expect((await C.lentTo())?.name).toBe('Ann');
    io.ended = true; expect((await run({ people: 'ben' }, true)).said).toMatch(/Sign in first/);
    io.ended = false; await lend(); await C.signOut(SERVER); expect(await C.lentTo()).toBeNull();
  }, SLOW);
  it('shows its settings, and so do the tools that need a certificate', async () => {
    const id = await controller.open('plan.pdf', await page('Plan')), names = async (t: string) => (await settingsOf(t, id)).flat().flatMap(f => ('id' in f ? [f.id] : []));
    expect(await names('protect-people')).toEqual(expect.arrayContaining(['server', 'people', 'ends']));
    expect(await names('cert-lock')).toEqual(['print', 'copy', 'edit']); expect(await names('sign-cert')).toContain('pass');
    expect(io.calls).toEqual([]);
  }, SLOW);
});
