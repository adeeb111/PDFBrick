// @vitest-environment happy-dom
// The settings lookup (tools --json, TOOL --help, pdfbrick run TOOL --help) starts a tool only to see its first form:
// it must never change, open or keep anything, even when the tool is slow and is still running after the lookup.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const tools = vi.hoisted(() => ({} as Record<string, unknown>));
vi.mock('../src/tools/registry', () => ({ toolById: (id: string) => tools[id], TOOLS: [], findTools: () => [] }));
import { PDFDocument } from 'pdf-lib';
import { settingsOf, runUnattended, schemaOf, describe as describeFields, SETTINGS } from '../src/terminal/unattended';
import { controller } from '../src/app/state';
import type { Field } from '../src/app/form';
import type { ToolContext } from '../src/tools/types';

const FIELD: Field = { k: 'select', id: 'level', label: 'Level', value: 'low', options: [['low', 'Low'], ['high', 'High']] };
const tool = (id: string, run: (ctx: ToolContext) => Promise<void>) => { tools[id] = { id, label: id, load: async () => ({ run }) }; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function onePage() { const d = await PDFDocument.create(); d.addPage([612, 792]); return controller.open('a.pdf', await d.save()); }

describe('settings lookup', () => {
  it('gives up on a slow tool, and what the tool does afterwards fails', async () => {
    SETTINGS.wait = 50;
    const late: string[] = [];
    tool('slow', async ctx => { await wait(150); try { ctx.download('late.txt', new Uint8Array(1)); late.push('downloaded'); } catch (e) { late.push((e as Error).message); } });
    await expect(settingsOf('slow', null)).rejects.toThrow(/did not reach its settings within/);
    await wait(200);
    expect(late).toEqual(['stopped: only its settings were asked for']);
  });

  it('a tool without settings is not started: Word to PDF started Word, which stayed running', async () => {
    let started = 0;
    for (const id of ['office-to-pdf', 'html-to-pdf']) {
      tool(id, async () => { started++; });
      expect(await settingsOf(id, null)).toEqual([]);
    }
    expect(started).toBe(0);
  });

  it('works on a copy of the document, closed afterwards, and answers a first question yes on it', async () => {
    SETTINGS.wait = 2000;
    const id = await onePage(), before = controller.current(id).id;
    let seenDoc: string | null = null;
    tool('asks', async ctx => {
      seenDoc = ctx.docId;
      const { ask } = await import('../src/app/form');
      if (!(await ask('Remove the pages?'))) return;
      await ctx.form('Settings', [FIELD]);
    });
    const forms = await settingsOf('asks', id);
    expect(forms).toEqual([[FIELD]]);
    expect(seenDoc).not.toBe(id);
    expect(controller.list().map(d => d.id)).toEqual([id]);
    expect(controller.current(id).id).toBe(before);
  });

  it('a tool that fails before its settings is said, not listed as having none', async () => {
    tool('broken', async () => { throw new Error('no form fields in this file'); });
    await expect(settingsOf('broken', null)).rejects.toThrow(/could not be found: no form fields/);
    tool('plain', async () => undefined);
    expect(await settingsOf('plain', null)).toEqual([]);
  });
});

describe('running without a window', () => {
  it('a tool that turns to a view stops there', async () => {
    let after = false;
    tool('view', async ctx => { ctx.goto('inspect'); after = true; });
    await expect(runUnattended('view', null, { flags: new Map(), extra: [], yes: false, say() {}, warn() {} })).rejects.toThrow(/a view in the app/);
    expect(after).toBe(false);
  });

  it('a number with only a largest value keeps it in the schema and the help', () => {
    const f: Field = { k: 'number', id: 'n', label: 'Copies', value: 1, max: 9 };
    expect(schemaOf([f])[0]).toMatchObject({ min: null, max: 9 });
    expect(describeFields([f]).join('\n')).toContain('number … to 9');
  });
});
