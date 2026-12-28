// @vitest-environment happy-dom
// The Linux package: the types it is offered for follow the format registry, and the update check knows a beta.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { linuxTypes, linuxMimeXml, MIME } from '../scripts/formats';
import { ALL_EXTS, BY_CONTENT, MENU_EXTS } from '../src/formats/registry';
import { newer, newest, isFile, getPage, checkForUpdates } from '../src/app/updates';
import { systemLine } from '../src/onboard/report';

const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
describe('the Linux package', () => {
  it('offers PDFBrick for every kind it opens (run npm run formats if this fails)', () => {
    expect(MENU_EXTS.filter(e => !MIME[e])).toEqual([]);
    expect(read('src-tauri/linux/pdfbrick.desktop')).toContain(linuxTypes());
    expect(read('src-tauri/linux/pdfbrick.xml')).toBe(linuxMimeXml());
    expect(linuxMimeXml()).toContain('<glob pattern="*.brick"/>');
    /* the menu and the file types speak the app's languages */
    for (const l of ['fr', 'es', 'ar', 'bn', 'zh_CN']) { for (const k of ['GenericName', 'Comment', 'Keywords']) expect(read('src-tauri/linux/pdfbrick.desktop')).toMatch(new RegExp(`^${k}\\[${l}\\]=.`, 'm')); expect(linuxMimeXml().split(`<comment xml:lang="${l}">`).length).toBe(linuxMimeXml().split('<comment>').length); }
  });
  it('lists in the Open window every kind the registry knows', () => {
    const rust = read('src-tauri/src/files.rs'), list = (n: string) => [...new RegExp(`pub const ${n}: &\\[&str\\] = &\\[([^\\]]*)\\]`).exec(rust)![1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
    expect([...list('OPENS'), ...list('NOT_IN_MENU'), ...list('BY_CONTENT')].sort()).toEqual([...ALL_EXTS, ...BY_CONTENT].sort());
  });
  it('packs files that exist, the notices among them, and no Windows pictures', () => {
    const { bundle } = JSON.parse(read('src-tauri/tauri.linux.conf.json')), win = Object.keys(JSON.parse(read('src-tauri/tauri.conf.json')).bundle.resources).filter(k => k.endsWith('.ico'));
    for (const f of [...bundle.icon, bundle.linux.deb.desktopTemplate, ...Object.values(bundle.linux.deb.files), ...Object.values(bundle.linux.appimage.files)] as string[]) expect(existsSync(`src-tauri/${f}`), f).toBe(true);
    expect(Object.keys(bundle.linux.deb.files).join()).toMatch(/copyright.*NOTICE.*THIRD-PARTY-NOTICES/);
    for (const l of [bundle.linux.deb.files, bundle.linux.appimage.files]) expect(Object.keys(l).join()).toMatch(/THIRD-PARTY-LICENSES\.txt.*sbom/);
    for (const f of win) expect(bundle.resources[f], f).toBeNull();
    /* NOTICE says "see LICENSE"; a software centre reads the other */
    for (const k of ['deb', 'appimage']) expect(Object.keys(bundle.linux[k].files).join()).toMatch(/metainfo\.xml.*\/LICENSE/);
  });
  it('names every font it ships, with whose it is, and in the kit only what is there', async () => {
    const md = read('THIRD-PARTY-NOTICES.md'), families = [...new Set(readdirSync('public/fonts').filter(f => /\.(ttf|woff2)$/.test(f)).map(f => f.split(/[_-]/)[0]))];
    expect(families.length).toBeGreaterThan(25);
    for (const f of families) { const last = f.replace(/^NotoSans(?=[A-Z])/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace('Symbols 2', 'Symbols 2'); expect(md.replace('Noto Sans Mono', 'Noto Sans Mono, Mono'), f).toContain(last); }
    for (const f of families.filter(f => /^NotoSans[A-Z][a-z]+$/.test(f) && f !== 'NotoSansMono')) expect(read('public/fonts/OFL.txt'), f).toContain(`(Noto Sans ${f.slice(8)})`);
    const { kitNotices } = await import('../scripts/kit-notices.mjs' as string) as { kitNotices(md: string, used: Set<string>): string };
    const kit = kitNotices(md, new Set(['fflate', '@jsquash/avif'])); expect(kit).toContain('| fflate |'); expect(kit).toContain('| @jsquash/avif |'); expect(kit).toContain('Telugu'); expect(kit).toContain('libde265');
    expect(kit).not.toMatch(/tesseract|grapesjs|Carlito|tldr|Stoics|Rust/i); expect(() => kitNotices(md, new Set(['not-listed']))).toThrow('not-listed');
  });
});
describe('Check for updates', () => {
  it('tells people on a beta about the next one and the finished version, and nobody else about a beta', () => {
    for (const [a, b] of [['1.4.0', '1.4.0-beta.1'], ['1.4.0-beta.2', '1.4.0-beta.1'], ['1.4.0-beta.10', '1.4.0-beta.9'], ['1.4.1', '1.4.0-beta.3'], ['1.4.0-beta.1', '1.3.0'], ['1.10.0', '1.9.0']]) { expect(newer(a, b), `${a} > ${b}`).toBe(true); expect(newer(b, a), `${b} > ${a}`).toBe(false); }
    for (const [a, b] of [['1.4.0', '1.4.0'], ['1.4', '1.4.0'], ['junk', '1.3.0'], ['1.4.0', 'junk']]) expect(newer(a, b)).toBe(false);
  });
  const g = globalThis as { __PDFBRICK_LINUX__?: unknown }, rel = (v: string, ...names: string[]) => ({ tag_name: `v${v}`, assets: names.map(name => ({ name })) });
  afterEach(() => { delete g.__PDFBRICK_LINUX__; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ''; });
  it('waits for the file this computer downloads: its processor, and the kind that is running', () => {
    expect(isFile('PDFBrick-Setup.exe')).toBe(true); expect(isFile('PDFBrick-linux-x64.deb')).toBe(false);
    g.__PDFBRICK_LINUX__ = { arch: 'arm64', image: false };
    expect(isFile('PDFBrick-linux-arm64.deb')).toBe(true); for (const n of ['PDFBrick-linux-x64.deb', 'PDFBrick-linux-arm64.AppImage', 'PDFBrick-linux-arm64.deb.sha256', 'PDFBrick-Setup.exe']) expect(isFile(n), n).toBe(false);
    g.__PDFBRICK_LINUX__ = { arch: 'x64', image: true }; expect(isFile('PDFBrick-linux-x64.AppImage')).toBe(true); expect(isFile('PDFBrick-linux-x64.deb')).toBe(false);
  });
  it('offers a beta the newest one with its file, a beta or a finished version', () => {
    g.__PDFBRICK_LINUX__ = { arch: 'arm64', image: false }; const arm = 'PDFBrick-linux-arm64.deb', pc = 'PDFBrick-linux-x64.deb';
    expect(newest([rel('1.3.0', arm), rel('1.4.0-beta.10', arm), rel('1.4.0-beta.9', arm)], '1.4.0-beta.1')).toEqual({ version: '1.4.0-beta.10', ready: true });
    expect(newest([rel('1.4.0', arm), rel('1.4.0-beta.2', arm)], '1.4.0-beta.1')).toEqual({ version: '1.4.0', ready: true });
    expect(newest([rel('1.4.0-beta.3', pc), rel('1.4.0-beta.2', arm)], '1.4.0-beta.1')).toEqual({ version: '1.4.0-beta.2', ready: true });
    expect(newest([rel('1.4.0-beta.3', pc)], '1.4.0-beta.1')).toEqual({ version: '1.4.0-beta.3', ready: false });
    expect(newest([rel('1.3.0', arm), { ...rel('1.5.0', arm), draft: true }, rel('junk', arm)], '1.4.0-beta.1')).toBeNull();
  });
  it('sends to the page that has it', () => {
    expect(getPage('1.4.0')).toBe('https://pdfbrick.com/get.html'); expect(getPage('1.4.0-beta.2')).toBe('https://github.com/adeeb111/PDFBrick/releases/tag/v1.4.0-beta.2');
    g.__PDFBRICK_LINUX__ = { image: true }; expect(getPage('1.4.0')).toBe('https://pdfbrick.com/get.html#linux-appimage'); g.__PDFBRICK_LINUX__ = true; expect(getPage('1.4.0')).toBe('https://pdfbrick.com/get.html#linux');
    expect(read('site/get.html')).toContain('id="linux-appimage"');
  });
  it('asks for the betas only on a beta', async () => {
    const asked: string[] = []; vi.stubGlobal('fetch', async (u: string) => { asked.push(u); return new Response(JSON.stringify(u.includes('per_page') ? [] : rel(__APP_VERSION__))); });
    await checkForUpdates(); expect(asked).toEqual([`https://api.github.com/repos/adeeb111/PDFBrick/releases${__APP_VERSION__.includes('-') ? '?per_page=30' : '/latest'}`]);
    expect(document.body.textContent).toContain('is the newest');
  });
  it('a report names the Linux, the processor and the package', () => {
    g.__PDFBRICK_LINUX__ = { system: 'Debian GNU/Linux 12 (bookworm)', arch: 'arm64', image: false, desktop: 'GNOME' }; expect(systemLine()).toContain(' · Debian GNU/Linux 12 (bookworm), arm64, .deb, GNOME · ');
    g.__PDFBRICK_LINUX__ = { arch: 'x64', image: true }; expect(systemLine()).toContain(' · Linux, x64, AppImage · ');
  });
});
