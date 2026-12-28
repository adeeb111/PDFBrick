// The download of Ask's meaning model for a build: a server that goes quiet, or sends too much, ends it in time.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Fetch = { get(url: string, name: string, o: { limit?: number; wait?: number }): Promise<Buffer>; bodyOf(r: Response, name: string, most: number): Promise<Buffer> };
const load = () => import('../scripts/fetch-meaning.mjs' as string) as Promise<Fetch>;
let server: Server, at = '', asked = 0;
beforeAll(async () => {
  server = createServer((q, r) => {
    asked++;
    if (q.url === '/quiet') { r.write('a'); return; }
    if (q.url === '/hiccup' && asked === 1) { r.statusCode = 503; r.end(); return; }
    if (q.url === '/gone') { r.statusCode = 404; r.end(); return; }
    r.end('whole');
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok)); at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
describe('fetch-meaning', () => {
  it('ends a download that hangs, after a second try', async () => { const { get } = await load(); asked = 0; await expect(get(`${at}/quiet`, 'x', { limit: 300, wait: 1 })).rejects.toThrow(); expect(asked).toBe(2); }, 10_000);
  it('tries again after a hiccup, not after "not found"', async () => { const { get } = await load(); asked = 0; expect((await get(`${at}/hiccup`, 'x', { wait: 1 })).toString()).toBe('whole'); asked = 0; await expect(get(`${at}/gone`, 'x', { wait: 1 })).rejects.toThrow('404'); expect(asked).toBe(1); });
  it('stops as soon as there is too much, not when all of it is in memory', async () => {
    const { bodyOf } = await load(); let sent = 0;
    const endless = new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1000)); } }));
    await expect(bodyOf(endless, 'x', 5000)).rejects.toThrow('larger than expected'); expect(sent).toBeLessThan(12);
  });
});
