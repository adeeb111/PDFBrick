// The page's own security policy (index.html) applies on top of the one in tauri.conf.json, and the stricter wins.
// If it does not allow Tauri's IPC address, every call between the page and Rust silently falls back to a slow JSON
// channel (a 27 MB file took 10 s to read, a 108 MB one froze the window: PT-070, PT-014).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const directive = (csp: string, name: string) => (csp.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' ')) ?? '').split(/\s+/).slice(1);

describe('content security policy', () => {
  it("lets the page reach Tauri's IPC, as tauri.conf.json does", () => {
    const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync('index.html', 'utf8'))![1];
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.security.csp as string;
    for (const src of ['ipc:', 'http://ipc.localhost']) {
      expect(directive(conf, 'connect-src')).toContain(src);
      expect(directive(meta, 'connect-src')).toContain(src);
    }
  });
  it('is the same in both places: an address only one of them allows is blocked (Check for updates was)', () => {
    const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync('index.html', 'utf8'))![1];
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.security.csp as string;
    const rules = (csp: string) => csp.split(';').map(s => s.trim().split(/\s+/)).map(([n, ...v]) => [n, ...v.sort()].join(' ')).sort();
    expect(rules(meta)).toEqual(rules(conf));
    expect(directive(meta, 'connect-src')).toContain(new URL(/LATEST = '([^']+)'/.exec(readFileSync('src/app/updates.ts', 'utf8'))![1]).origin);
  });
});
