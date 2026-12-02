// @vitest-environment happy-dom
// pdfbrick.exe's page side (src/app/cli.ts): result names a Windows folder takes, and tools named exactly.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { fileName, toolNamed } from '../src/app/cli';

describe('command line', () => {
  it('a result named from a title becomes a name a file can have', () => {
    expect(fileName('Report: final.pdf')).toBe('Report - final.pdf');
    expect(fileName('.hidden.pdf')).toBe('hidden.pdf');
    expect(fileName('::')).toBe('result');
    expect(fileName('plain.pdf')).toBe('plain.pdf');
  });
  it('drops direction marks, which would show a false type (PT-052)', () => {
    expect(fileName('run‮txt.exe')).toBe('runtxt.exe');
    expect(fileName('report‏⁦.pdf⁩')).toBe('report.pdf');
  });
  it('runs only the tool named, and says the near ones otherwise', () => {
    expect(toolNamed('compress').id).toBe('compress');
    expect(() => toolNamed('form')).toThrow(/no tool called form; did you mean .*form/);
    expect(() => toolNamed('zzzz')).toThrow(/no tool called zzzz \(pdfbrick tools lists them\)/);
  });
});
