// Files straight between a phone and a PC (src/pair): the code, the lock on what goes through the service, and names.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { numberOf, newCode, codeLink, readCode, lock, safeName, PAIR, pairReady, Pair, inMemory, type PairEvents, type Got, type Sink } from '../src/pair/link';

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

/* two ends of a link without a network: what one sends, the other gets a moment later, in order */
class End extends EventTarget {
  readyState = 'open'; bufferedAmount = 0; binaryType = ''; other!: End; onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: unknown }) => void; onbufferedamountlow?: () => void;
  send(d: string | ArrayBuffer) { if (this.readyState !== 'open') throw new Error('closed'); setTimeout(() => { if (this.other.readyState === 'open') this.other.onmessage?.({ data: d }); }); }
  close() { if (this.readyState !== 'open') return; this.readyState = 'closed'; for (const e of [this, this.other]) { e.readyState = 'closed'; setTimeout(() => e.onclose?.()); } }
}
function two(pc: PairEvents = {}) {
  const a = new End(), b = new End(); a.other = b; b.other = a; const c = newCode(), P = new Pair(c, 'pc', pc), H = new Pair(c, 'phone', {});
  for (const [p, e] of [[P, a], [H, b]] as const) (p as unknown as { channel(e: End): void }).channel(e); a.onopen!(); b.onopen!(); return { P, H, a, b };
}
const met = async (t: ReturnType<typeof two>) => { await vi.waitFor(() => { expect([t.P.state, t.H.state]).toEqual(['asking', 'asking']); }); };
const joined = async (pc: PairEvents = {}) => { const t = two(pc); await met(t); t.P.allow(); await vi.waitFor(() => expect(t.H.state).toBe('on')); return t; };
const nap = (ms: number) => new Promise(r => setTimeout(r, ms));
const file = (name: string, n: number) => new File([new Uint8Array(n).map((_, i) => (i * 7) % 251)], name);
describe('a file over the link', () => {
  it('arrives whole, says whether it came alone, and is said to be there only when it is kept', async () => {
    const got: Got[] = []; let kept = false;
    const { H } = await joined({ file: f => got.push(f), sink: async () => { const m = await inMemory(); return { ...m, async end() { await nap(60); kept = true; return m.end(); } }; } }); await nap(5);
    await H.send(file('a.zip', 300_001)); expect(kept).toBe(true); expect(got[0]).toMatchObject({ name: 'a.zip', size: 300_001, alone: true });
    expect(new Uint8Array(await got[0].blob!.arrayBuffer())).toEqual(new Uint8Array(await file('', 300_001).arrayBuffer()));
    await H.send(file('empty', 0), 2); expect(got[1]).toMatchObject({ size: 0, alone: false });
  });
  it('a full disk is said to the phone, nothing stays, and the next file goes through', async () => {
    let bad = true, dropped = 0; const lost: string[] = [], got: string[] = [];
    const { H } = await joined({ lost: n => lost.push(n), file: f => got.push(f.name), sink: async (): Promise<Sink> => { const m = await inMemory(); return { ...m, async part(b) { if (bad) throw new Error('full'); return m.part(b); }, drop() { dropped++; } }; } }); await nap(5);
    await expect(H.send(file('big.mov', 3_000_000))).rejects.toThrow('save'); await nap(20); expect([lost, dropped, got]).toEqual([['big.mov'], 1, []]);
    bad = false; await H.send(file('b.pdf', 1000)); expect(got).toEqual(['b.pdf']); expect(H.state).toBe('on');
  });
  it('Stop ends one file and leaves the link; a slow disk is never run ahead of by much', async () => {
    const lost: string[] = []; let had = 0, most = 0, sent = 0; const c = new AbortController();
    const { H } = await joined({ max: 1e9, lost: n => lost.push(n), sink: async () => { const m = await inMemory(); return { ...m, async part(b) { await nap(1); had += b.length; most = Math.max(most, sent - had); } }; } });
    (H as unknown as { on: PairEvents }).on.progress = d => { sent = d; }; await nap(5);
    const p = H.send(file('long.mov', 40_000_000), 1, c.signal); setTimeout(() => c.abort(), 500); await expect(p).rejects.toThrow('stopped');
    await vi.waitFor(() => expect(lost).toEqual(['long.mov']), 4000); expect(most).toBeLessThan(20_000_000); expect(H.state).toBe('on');
  }, 20_000);
  it('a late word about a file that was stopped is not taken for the next one', async () => {
    let slow = true; const got: string[] = [];
    const { H } = await joined({ file: f => got.push(f.name), sink: async () => { const m = await inMemory(), bad = !slow; return { ...m, async end() { if (slow) await nap(150); if (bad) throw new Error('full'); return m.end(); } }; } }); await nap(5);
    const c = new AbortController(), p = H.send(file('one', 10), 1, c.signal); setTimeout(() => c.abort(), 60); await expect(p).rejects.toThrow('stopped');
    slow = false; await expect(H.send(file('two', 10))).rejects.toThrow('save'); expect(got).toEqual(['one']);
  });
  it('one too large is refused before it goes; the PC closing says so', async () => {
    const { P, H } = await joined({ max: 100 }); await nap(5); await expect(H.send(file('x', 101))).rejects.toThrow('large');
    const t = await joined({ sink: async () => ({ part: () => new Promise(() => {}), end: async () => ({}), drop() {} }) }); await nap(5); const p = t.H.send(file('y', 1000)); setTimeout(() => t.P.stop(), 30); await expect(p).rejects.toThrow('closed'); P.stop();
  });
});
describe('the number and Allow', () => {
  it('is the same on both, and nothing goes before Allow', async () => {
    const got: string[] = [], t = two({ file: f => got.push(f.name) }); await met(t);
    expect(t.P.number).toBe(t.H.number); expect(t.P.number).toMatch(/^\d{3} \d{3}$/);
    /* a phone that does not wait: the PC ends the link and takes nothing */
    t.b.send(JSON.stringify({ k: 'file', id: 1, name: 'x.exe', size: 1, of: 1 })); await vi.waitFor(() => expect(t.P.state).toBe('off')); t.P.allow(); expect(t.P.state).toBe('off'); expect(got).toEqual([]);
  });
  it('No ends it; the phone cannot allow itself', async () => {
    const t = two(); await met(t); t.H.allow(); expect(t.H.state).toBe('asking'); t.P.stop(); await vi.waitFor(() => expect(t.H.state).toBe('off')); await expect(t.H.send(file('a', 1))).rejects.toThrow('closed');
  });
  it('another certificate, code or part gives another number; a PC that changes its part is refused', async () => {
    const n = await numberOf('k', 'a', 'b', '1', '2'); for (const x of [['j', 'a', 'b', '1', '2'], ['k', 'c', 'b', '1', '2'], ['k', 'a', 'c', '1', '2'], ['k', 'a', 'b', '3', '2'], ['k', 'a', 'b', '1', '3']] as [string, string, string, string, string][]) expect(await numberOf(...x)).not.toBe(n);
    const a = new End(), b = new End(); a.other = b; b.other = a; const H = new Pair(newCode(), 'phone', {}); (H as unknown as { channel(e: End): void }).channel(b); b.onopen!();
    a.send(JSON.stringify({ k: 'bound', h: 'x'.repeat(43) })); a.send(JSON.stringify({ k: 'show', n: 'another' })); await vi.waitFor(() => expect(H.state).toBe('off')); expect(H.number).toBe('');
  });
});
describe('kept by the Windows app', () => {
  it('goes to the disk in pieces, its name in letters a header can hold', async () => {
    const calls: [string, unknown][] = []; vi.doMock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: unknown) => { calls.push([c, a instanceof Uint8Array ? a.length : a]); return c === 'incoming_new' ? 7 : c === 'incoming_done' ? 'D:\\x\\ছবি.jpg' : undefined; } }));
    const { toDisk } = await import('../src/pair/keep'), s = await toDisk('ছবি.jpg', 2_500_000); for (let i = 0; i < 25; i++) await s.part(new Uint8Array(100_000));
    expect(await s.end()).toEqual({ path: 'D:\\x\\ছবি.jpg' }); expect(calls.map(c => c[0])).toEqual(['incoming_new', 'incoming_write', 'incoming_write', 'incoming_done']); expect(calls[1][1]).toBe(2_100_000); expect(calls[2][1]).toBe(400_000);
  });
});
