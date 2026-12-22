// @vitest-environment happy-dom
// What agents are told of each tool (geo/agent-tools.json, built into pdfbrick.exe and published as
// pdfbrick.com/agents/tools.json) against the tools themselves. The settings are found by starting a tool on a sample:
// one that stopped before asking was listed as having none, and an agent could not say how to split.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { INTERACTIVE, samplePdf, schemaOf, settingsOf } from '../src/terminal/unattended';
import { controller } from '../src/app/state';
import { PDFDocument } from 'pdf-lib';

type Listed = { id: string; scriptable: boolean; settings: { flag: string; max?: number | null }[] | null };
const list: Listed[] = JSON.parse(readFileSync('geo/agent-tools.json', 'utf8'));
const registry = readFileSync('src/tools/registry.ts', 'utf8');
const source = (id: string) => readFileSync(`src/tools/${registry.match(new RegExp(`id: '${id}'.*?import\\('\\./(.*?)'\\)`))![1]}.ts`, 'utf8');
const flag = (id: string, f: string) => list.find(t => t.id === id)!.settings!.find(s => s.flag === f)!;

describe('the list of tools for agents', () => {
  it('no tool that asks for settings is listed as having none', () => {
    expect(list.filter(t => t.scriptable && t.settings?.length === 0 && /ctx\.form\(/.test(source(t.id))).map(t => t.id)).toEqual([]);
  });
  it('a tool that only opens a window is not offered', () => {
    expect(list.filter(t => t.scriptable === INTERACTIVE.has(t.id)).map(t => t.id)).toEqual([]);
    for (const id of ['web-studio', 'collect']) expect(INTERACTIVE.has(id)).toBe(true);
  });
  it('a limit that comes from the file is left open', () => {
    expect([flag('split', '--every'), flag('poster', '--page'), flag('page-labels', '--front')].map(s => s.max)).toEqual([null, null, null]);
  });
});

describe('the settings of Split', () => {
  it('are found on the sample; on a file with one page the reason is said', async () => {
    const id = await controller.open('sample.pdf', await samplePdf());
    const forms = await settingsOf('split', id);
    expect(forms.flatMap(f => schemaOf(f, true)).map(s => s.flag)).toEqual(['--how', '--every', '--mb']);
    /* (for a file that was given, its own limit) */
    expect(forms.flatMap(f => schemaOf(f))[1].max).toBe(2);
    const d = await PDFDocument.create(); d.addPage();
    const one = await controller.open('one.pdf', await d.save());
    await expect(settingsOf('split', one)).rejects.toThrow(/only one page/);
  });
});
