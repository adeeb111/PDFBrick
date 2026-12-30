// Small findings in the packaging, the scripts, the guides and the service that introduces a phone and a PC.
import { afterAll, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const text = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const work = mkdtempSync(join(tmpdir(), 'pdfbrick-low-c-')); afterAll(() => rmSync(work, { recursive: true, force: true }));

it('the skill file puts no password on a command line', () => {
  const skill = text('skills/pdfbrick/SKILL.md');
  expect(skill.match(/`pdfbrick [^`]*`/g)!.filter(c => /PASSWORD|--(?:user|again|pass)\b/.test(c))).toEqual([]);
  expect(skill.match(/run (?:protect|sign-cert) [^`]*--settings-stdin/g)).toHaveLength(2);
});

it('the website\'s Linux links: a page that is missing leaves the other as it was', () => {
  copyFileSync('site/get.html', join(work, 'get.html')); const was = text(join(work, 'get.html'));
  const r = spawnSync(process.execPath, ['scripts/linux-page.mjs', '--dir', work], { encoding: 'utf8', timeout: 30_000 });
  expect(r.status).not.toBe(0); expect(text(join(work, 'get.html'))).toBe(was);
});

it('the README and the notices count what is there', () => {
  expect(text('README.md')).toContain(`| PDF tools | ${text('src/tools/registry.ts').match(/\bt\(\{ id: '[a-z0-9-]+'/g)!.length} tools:`);
  expect(text('THIRD-PARTY-NOTICES.md')).toContain(`the ${readdirSync('public/ocr').filter(f => f.endsWith('.traineddata.gz')).length} OCR languages`);
});

it('the lesson on locking for certificates names every file the tool takes, in all its copies', () => {
  const kinds = /pickFiles\('([^']+)'/.exec(text('src/tools/protect/cert-lock.ts'))![1].split(',');
  for (const f of ['content/how-it-works/cert-lock.md', 'src/tools/how.ts', 'tools/how-it-works/batch3.py']) {
    const line = /Their public certificate: a ([^\n]*?) file/.exec(text(f))![1]; for (const k of kinds) expect(line, f).toContain(k);
    expect(text(f), f).toContain('is not valid yet, or its key is not RSA');
  }
});

it('the Store package calls a .brickweb what the installed copy calls it, and checks the program it packs', () => {
  const pack = text('msix/pack.ps1'), name = /\("brickweb", "([^"]+)"\)/.exec(text('src-tauri/src/files.rs'))![1];
  expect(pack).toContain('brickweb = "brickweb"'); expect(pack).toContain(`brickweb = "${name}"`); expect(pack).toContain('$icons = @{ brickweb = "brick" }');
  expect(pack).toContain('if ($exeVer -ne $v)'); expect(pack).toContain('-ne 0x8664'); expect(pack).toContain('-Filter *.part -Recurse');
});

it('a setup that stops after the new program is in place does not say nothing was changed', () => {
  const nsi = text('src-tauri/windows/installer.nsi'), at = nsi.indexOf('StrCpy $PdfbrickBegun 1'), said = nsi.slice(nsi.indexOf('Function .onInstFailed'));
  expect(at).toBeGreaterThan(nsi.indexOf('kernel32::MoveFileExW')); expect(at).toBeLessThan(nsi.indexOf('; Copy resources'));
  expect(said.indexOf('installed only in part')).toBeLessThan(said.indexOf('nothing on this PC was changed'));
});

it('the crawler\'s guard holds back what changes files, keys, servers or Windows, and lets reading through', () => {
  const block = new RegExp(/const BLOCK = \/(.*)\/;/.exec(text('tools/e2e/lib.js'))![1]), all = [...text('src-tauri/src/main.rs').matchAll(/\b[a-z]+::([a-z_]+)(?=[,\]])/g)].map(m => m[1]);
  const held = 'save_beside save_picked write_site_file finish_site_files trash_search_file rename_search_file set_autostart ai_save_key ai_hidden_set ai_switch_set ai_ask skill_set brick_write archive_new archive_add archive_copy archive_drop together_write kept_restore kept_forget rights_call rights_keep open_with open_in_acrobat show_in_folder'.split(' ');
  const free = 'read_file startup_paths list_system_fonts ai_has_key ai_ask_first_get ai_switch_get rights_kept rights_device kept_list kept_read together_read together_files skill_state brick_read archive_open archive_read list_site_files list_printers'.split(' ');
  for (const c of [...held, ...free]) expect(all, c).toContain(c);
  expect(held.filter(c => !block.test(c))).toEqual([]); expect(free.filter(c => block.test(c))).toEqual([]);
});

it('a room ends ten minutes after the first one came, also when both leave and come again', async () => {
  vi.doMock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown) {} } }));
  vi.stubGlobal('WebSocketPair', class { 0 = {}; 1 = { serializeAttachment() {}, send() {} }; });
  vi.stubGlobal('Response', class { constructor(public body: unknown, public init: { status: number }) {} });
  try {
    const { Room } = await import('../services/pair/worker.js' as string) as { Room: new (ctx: object) => { fetch(): Promise<{ init: { status: number } }> } };
    let sockets: unknown[] = [], alarm: number | null = null; const set: number[] = [];
    const room = new Room({ getWebSockets: () => [...sockets], acceptWebSocket: (s: unknown) => sockets.push(s), storage: { getAlarm: async () => alarm, setAlarm: async (n: number) => { alarm = n; set.push(n); } } });
    expect((await room.fetch()).init.status).toBe(101); await room.fetch(); expect((await room.fetch()).init.status).toBe(409);
    sockets = []; expect((await room.fetch()).init.status).toBe(101); expect(set).toHaveLength(1);
    /* (its time is up: the next one starts a new room) */
    sockets = []; alarm = null; await room.fetch(); expect(set).toHaveLength(2);
  } finally { vi.unstubAllGlobals(); vi.doUnmock('cloudflare:workers'); }
});
