// @vitest-environment happy-dom
// In the desktop app, a tool that saves a file and then says only where it went (ctx.toast('')) once showed two
// messages for one cancelled save: "Not saved." and "Saved to your downloads." (finish() ran beside the first).
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ toasts: [] as string[], answer: null as string | null }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string, k?: string, a?: unknown) => { H.toasts.push(`${k === 'bad' ? 'BAD ' : ''}${m}${a ? ' [Open]' : ''}`); }, download: () => undefined }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<typeof import('../src/app/native')>()), isTauri: () => true, keepFile: async () => H.answer }));

import { context } from '../src/app/actions';

beforeEach(() => { H.toasts.length = 0; });
const settle = () => new Promise(r => setTimeout(r, 0));

describe('one message for one save, in the desktop app', () => {
  it('a cancelled save says only "Not saved."', async () => {
    H.answer = null;
    const ctx = context('t');
    ctx.download('out.md', new Uint8Array([1]));
    ctx.toast('');
    await ctx.finish(); await settle();
    expect(H.toasts).toEqual(['Not saved.']);
  });
  it('a save to a chosen folder says where, once, with Open', async () => {
    H.answer = 'C:\\Users\\me\\Documents\\out.md';
    const ctx = context('t');
    ctx.download('out.md', new Uint8Array([1]));
    ctx.toast('');
    await ctx.finish(); await settle();
    expect(H.toasts).toEqual(['Saved to C:\\Users\\me\\Documents\\out.md. [Open]']);
  });
  it('a tool that says nothing still gets where it went, once', async () => {
    H.answer = 'C:\\out.pdf';
    const ctx = context('t');
    ctx.download('out.pdf', new Uint8Array([1]));
    await ctx.finish(); await settle();
    expect(H.toasts).toEqual(['Saved to C:\\out.pdf. [Open]']);
  });
});
