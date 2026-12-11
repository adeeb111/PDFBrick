// @vitest-environment happy-dom
// Round-3 backlog, shell group: a tool run without its window (T4-7), and the Terminal's page-text cache (T3-26).
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const tools = vi.hoisted(() => ({} as Record<string, unknown>));
vi.mock('../src/tools/registry', () => ({ toolById: (id: string) => tools[id], TOOLS: [], findTools: () => [] }));
import { runUnattended } from '../src/terminal/unattended';
import { forgetClosed } from '../src/terminal/terminal';
import type { Field, FormValues } from '../src/app/form';
import type { ToolContext } from '../src/tools/types';

const FIELD: Field = { k: 'select', id: 'quality', label: 'Picture quality', value: 'low', options: [['low', 'Low'], ['high', 'High']] };
const opts = (flags: [string, string][]) => ({ flags: new Map(flags), extra: [], yes: false, say() {}, warn() {} });

describe('T4-7: a setting given by both its names', () => {
  it('is used once, and two different values are said', async () => {
    let got: FormValues | null = null;
    tools['q'] = { id: 'q', label: 'q', load: async () => ({ run: async (ctx: ToolContext) => { got = await ctx.form('Settings', [FIELD]); } }) };
    await runUnattended('q', null, opts([['quality', 'high'], ['picture-quality', 'high']]));
    expect(got).toEqual({ quality: 'high' });
    await expect(runUnattended('q', null, opts([['quality', 'high'], ['picture-quality', 'low']]))).rejects.toThrow(/same setting/);
  });
});

describe('T3-26: the Terminal forgets the text of closed files', () => {
  it('drops entries for files no longer open', () => {
    const cache = new Map([['a', 1], ['b', 2], ['c', 3]]);
    forgetClosed(cache, ['b']);
    expect([...cache.keys()]).toEqual(['b']);
  });
});
