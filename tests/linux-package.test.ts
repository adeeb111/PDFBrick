// The Linux package: the types it is offered for follow the format registry, and the update check knows a beta.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { linuxTypes, linuxMimeXml, MIME } from '../scripts/formats';
import { MENU_EXTS } from '../src/formats/registry';
import { newer, isFile } from '../src/app/updates';

const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
describe('the Linux package', () => {
  it('offers PDFBrick for every kind it opens (run npm run formats if this fails)', () => {
    expect(MENU_EXTS.filter(e => !MIME[e])).toEqual([]);
    expect(read('src-tauri/linux/pdfbrick.desktop')).toContain(linuxTypes());
    expect(read('src-tauri/linux/pdfbrick.xml')).toBe(linuxMimeXml());
    expect(linuxMimeXml()).toContain('<glob pattern="*.brick"/>');
  });
  it('packs files that exist, the notices among them, and no Windows pictures', () => {
    const { bundle } = JSON.parse(read('src-tauri/tauri.linux.conf.json')), win = Object.keys(JSON.parse(read('src-tauri/tauri.conf.json')).bundle.resources).filter(k => k.endsWith('.ico'));
    for (const f of [...bundle.icon, bundle.linux.deb.desktopTemplate, ...Object.values(bundle.linux.deb.files), ...Object.values(bundle.linux.appimage.files)] as string[]) expect(existsSync(`src-tauri/${f}`), f).toBe(true);
    expect(Object.keys(bundle.linux.deb.files).join()).toMatch(/copyright.*NOTICE.*THIRD-PARTY-NOTICES/);
    for (const f of win) expect(bundle.resources[f], f).toBeNull();
  });
});
describe('Check for updates', () => {
  it('tells people on a beta about the next one and the finished version, and nobody else about a beta', () => {
    for (const [a, b] of [['1.4.0', '1.4.0-beta.1'], ['1.4.0-beta.2', '1.4.0-beta.1'], ['1.4.0-beta.10', '1.4.0-beta.9'], ['1.4.1', '1.4.0-beta.3'], ['1.4.0-beta.1', '1.3.0'], ['1.10.0', '1.9.0']]) { expect(newer(a, b), `${a} > ${b}`).toBe(true); expect(newer(b, a), `${b} > ${a}`).toBe(false); }
    for (const [a, b] of [['1.4.0', '1.4.0'], ['1.4', '1.4.0'], ['junk', '1.3.0'], ['1.4.0', 'junk']]) expect(newer(a, b)).toBe(false);
  });
  it('waits for the file this computer downloads', () => {
    const linux = 'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/605.1.15', windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
    expect(isFile('PDFBrick-linux-arm64.deb', linux)).toBe(true); expect(isFile('PDFBrick-Setup.exe', linux)).toBe(false);
    expect(isFile('PDFBrick-Setup.exe', windows)).toBe(true); expect(isFile('PDFBrick-linux-x64.deb', windows)).toBe(false);
  });
});
