// @vitest-environment happy-dom
// Workflow fixes from the 0.7.1 production test: a file that needs a password (in a merge, in plain words), what each
// file made, files of one name, empty workflows, merge names, settings in a flow file, the
// command line's exit code, and Add password outside Workflow Studio.
import { afterAll, describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });

const io: { inputs: Uint8Array[]; withs: Uint8Array[]; wrote: string[]; done: { code: number; out: string; err: string } | null } = { inputs: [], withs: [], wrote: [], done: null };
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: Record<string, unknown>, opts?: { headers: Record<string, string> }) => {
    if (cmd === 'cli_input') return (args.kind === 'with' ? io.withs : io.inputs)[args.index as number].slice().buffer;
    if (cmd === 'cli_output') { const n = decodeURIComponent(opts!.headers['x-name']); io.wrote.push(n); return `C:\\Out\\${n}`; }
    if (cmd === 'cli_done') { io.done = args as never; return null; }
    throw new Error(`not in this test: ${cmd}`);
  },
}));

import { runSteps } from '../src/workflow/run-steps';
import { flowFromFile } from '../src/workflow/flowfile';
import { runCli } from '../src/app/cli';
import type { Workflow } from '../src/workflow/steps';

/* closing a document loads a few parts that are not waited for: they are, before the test ends */
afterAll(() => vi.dynamicImportSettled());

async function pdf(n = 2) { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300 + i * 10, 400]); return d.save(); }
/** A PDF that says it is encrypted (as one that needs a password does): the PDF library refuses to read it. */
async function locked() { const d = await PDFDocument.create(); d.addPage([300, 400]); d.context.trailerInfo.Encrypt = d.context.obj({ Filter: PDFName.of('Standard') }); return d.save(); }
const flow = (...steps: [string, Record<string, string | number | boolean>?][]): Workflow => ({ id: 'w', name: 'W', steps: steps.map(([step, params = {}]) => ({ step, params })) });

describe('running the steps', () => {
  it('a merge with a file that needs a password is not made, and says so plainly', async () => {
    const failed = new Map<number, string>(), log: string[] = [];
    const out = await runSteps(flow(['merge', { name: 'All', marks: false }], ['reverse']), [{ name: 'one.pdf', bytes: await pdf() }, { name: 'two.pdf', bytes: await locked() }], s => log.push(s), failed);
    expect(out).toEqual([]);
    expect([...failed.keys()]).toEqual([1]);
    expect(failed.get(1)).toMatch(/^needs a password to open: open it in PDFBrick, remove the password/);
    expect(log.join('\n')).toContain('two.pdf needs a password to open');
    expect(log.join('\n')).not.toMatch(/PDFDocument\.load|ignoreEncryption/);
  });
  it('each result says which input it came from; a failed file of the same name is told apart', async () => {
    const failed = new Map<number, string>();
    const out = await runSteps(flow(['reverse']), [{ name: 'scan.pdf', bytes: await pdf() }, { name: 'scan.pdf', bytes: await locked() }], () => {}, failed);
    expect(out.map(o => o.from)).toEqual([[0]]);
    expect([...failed.keys()]).toEqual([1]);
  });
  it('a merge of one file lists the merged file for it, with a name a file can have', async () => {
    const out = await runSteps(flow(['merge', { name: 'Q3/Q4: report', marks: false }]), [{ name: 'one.pdf', bytes: await pdf() }], () => {});
    expect(out.map(o => [o.name, o.from])).toEqual([['Q3 - Q4 - report.pdf', [0]]]);
  });
  it('a workflow with no steps is refused, each file told why', async () => {
    const failed = new Map<number, string>();
    expect(await runSteps(flow(), [{ name: 'a.pdf', bytes: await pdf() }], () => {}, failed)).toEqual([]);
    expect(failed.get(0)).toMatch(/no steps/);
  });
});

describe('workflow files', () => {
  const file = (steps: unknown[]) => JSON.stringify({ pdfbrick: 'workflow', v: 1, name: 'F', steps });
  it('refuses settings the step does not offer, naming the step and the setting', () => {
    const bad: [string, Record<string, unknown>, RegExp][] = [
      ['rotate', { which: 'diagonal' }, /Rotate pages.*Pages cannot be "diagonal"/],
      ['blank', { where: 'middle' }, /Where cannot be "middle"/],
      ['compress', { level: 'ultra' }, /How much cannot be "ultra"/],
      ['watermark', { size: 0 }, /Size cannot be 0/],
      ['watermark', { size: 100000 }, /Size cannot be 100000/],
      ['watermark', { opacity: 1000 }, /Opacity/],
      ['watermark', { opacity: -5 }, /Opacity/],
      ['watermark', { color: 'red' }, /Colour cannot be "red"/],
      ['watermark', { layout: 'nowhere' }, /Placement/],
      ['stamp', { spot: 'zz' }, /Where cannot be "zz"/],
    ];
    for (const [step, params, why] of bad) expect(() => flowFromFile(file([{ step, params }])), `${step} ${JSON.stringify(params)}`).toThrow(why);
    expect(flowFromFile(file([{ step: 'rotate', params: { by: '180', which: 'landscape' } }, { step: 'watermark', params: { size: 40, color: '#112233' } }])).steps.length).toBe(2);
  });
  it('refuses an empty workflow and an Add password step', () => {
    expect(() => flowFromFile(file([]))).toThrow(/no steps/);
    expect(() => flowFromFile(file([{ step: 'protect', params: {} }]))).toThrow(/password is never saved/);
  });
});

describe('pdfbrick flow', () => {
  it('ends with 1 and ok:false, naming the file that was not done, and still writes the others', async () => {
    io.inputs = [await pdf(), await locked()]; io.withs = [new TextEncoder().encode(JSON.stringify({ pdfbrick: 'workflow', v: 1, name: 'R', steps: [{ step: 'reverse', params: {} }] }))]; io.wrote = [];
    await runCli({ mode: 'flow', tool: '', flags: ['--json'], inputs: ['a.pdf', 'b.pdf'], withs: ['x.flow.json'] });
    expect(io.done!.code).toBe(1);
    const r = JSON.parse(io.done!.out.trim().split('\n').pop()!);
    expect(r.ok).toBe(false);
    expect(r.failed).toEqual([{ file: 'b.pdf', why: expect.stringMatching(/needs a password/) }]);
    expect(io.wrote).toEqual(['a.pdf']);
  });
});

describe('a signed PDF changed with nobody looking', () => {
  const GONE = 'its signatures no longer match it';
  const signed = async (form = false) => {
    const [{ readIdentity }, { signPdf }, { readFileSync }] = await Promise.all([import('../src/secure/certs'), import('../src/secure/sign-pdf'), import('fs')]), d = await PDFDocument.create(), p = d.addPage([300, 400]);
    d.addPage(); if (form) d.getForm().createTextField('Name').addToPage(p, { x: 20, y: 20, width: 100, height: 20 });
    return signPdf(await d.save(), readIdentity(new Uint8Array(readFileSync('tests/fixtures/sign/signer-aes.p12')), 'test-only'), { visible: 'none' });
  };
  const run = async (tool: string, flags: string[]) => { io.withs = []; io.wrote = []; await runCli({ mode: 'run', tool, flags: [...flags, '--json'], inputs: ['a.pdf'], withs: [] }); return JSON.parse(io.done!.out) as { ok: boolean; wrote: string[]; warnings: string[] }; };
  it('a tool and a filled-in form say that the signature no longer holds', async () => {
    io.inputs = [await signed()]; const r = await run('rotate', ['--deg=90']);
    expect(r).toMatchObject({ ok: true, wrote: [expect.any(String)] }); expect(r.warnings.filter(w => w.includes(GONE))).toHaveLength(1);
    io.inputs = [await signed(true)]; expect((await run('form-data', ['--what=load', '--answers={"Name":"Ann"}'])).warnings.join(' ')).toContain(GONE);
  });
  it('nothing is said of a file with no signature, or one that was not changed', async () => {
    io.inputs = [await pdf()]; expect((await run('rotate', ['--deg=90'])).warnings).toEqual([]);
    const { signatureLost } = await import('../src/inspect/doc-tests'), b = await signed();
    expect([await signatureLost([b], b), await signatureLost([b], new Uint8Array([...b, 10])), await signatureLost([b], new TextEncoder().encode('its text'))]).toEqual(['', '', '']);
  });
  it('a workflow names the file', async () => {
    io.inputs = [await pdf(), await signed()]; io.withs = [new TextEncoder().encode(JSON.stringify({ pdfbrick: 'workflow', v: 1, name: 'R', steps: [{ step: 'reverse', params: {} }] }))];
    await runCli({ mode: 'flow', tool: '', flags: ['--json'], inputs: ['a.pdf', 'b.pdf'], withs: ['x.flow.json'] });
    expect(JSON.parse(io.done!.out.trim().split('\n').pop()!).warnings).toEqual([expect.stringMatching(new RegExp(`^b\\.pdf: .*${GONE}`))]);
  });
});

describe('pdfbrick read', () => {
  it('says of a file cut short that it is damaged, in words', async () => {
    io.inputs = [new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0')]; io.withs = [];
    await runCli({ mode: 'read', tool: 'read', flags: ['--json'], inputs: ['a.pdf'], withs: [] });
    expect(JSON.parse(io.done!.out).error).toBe('the PDF is damaged or cut short.');
  });
});

describe('pdfbrick run: a setting the tool does not have', () => {
  it('is the command line being wrong: exit 2, nothing written', async () => {
    io.inputs = [await pdf()]; io.withs = []; io.wrote = []; io.done = null;
    await runCli({ mode: 'run', tool: 'rotate', flags: ['--foo', '3'], inputs: ['a.pdf'], withs: [] });
    expect(io.done!.err).toMatch(/--foo: not a setting of this tool/);
    expect(io.done!.code).toBe(2);
    expect(io.wrote).toEqual([]);
  });
});
