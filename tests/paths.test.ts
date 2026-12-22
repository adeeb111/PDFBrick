// A path as people write it, and as it is compared (core/paths.ts); no message shows Windows' long-path start.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { plainPath, pathKey } from '../src/core/paths';

describe('paths', () => {
  it('are written without the long-path start, alone and inside a sentence', () => {
    expect(plainPath('\\\\?\\C:\\Docs\\a.pdf')).toBe('C:\\Docs\\a.pdf');
    expect(plainPath('\\\\?\\UNC\\nas\\Docs\\a.pdf')).toBe('\\\\nas\\Docs\\a.pdf');
    expect(plainPath('Kept as \\\\?\\C:\\a (other version 1).pdf.')).toBe('Kept as C:\\a (other version 1).pdf.');
    expect(plainPath('/home/x/a?.pdf')).toBe('/home/x/a?.pdf');
  });
  it('are one however they are spelled', () => {
    expect(pathKey('\\\\?\\C:\\Docs\\A.pdf')).toBe(pathKey('c:/docs/a.PDF'));
    expect(pathKey('\\\\?\\UNC\\nas\\d')).toBe(pathKey('\\\\NAS\\d'));
  });
  it('are plain in every "Saved to" the app says', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []; });
    const raw = files('src').flatMap(f => [...readFileSync(f, 'utf8').matchAll(/t\('[^']*[Ss]aved [^']*\{path\}[^']*', \{ path(?!: (plainPath\(|target\.replace))[^}]*\}/g)].map(m => `${f}: ${m[0]}`));
    expect(raw).toEqual([]);
  });
});
