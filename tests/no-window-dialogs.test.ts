// window.confirm, prompt and alert must not come back: in the desktop app Tauri's dialog plugin replaces them with
// versions that answer later, so `if (!confirm(...)) return` went ahead without asking (an unsaved file closed, a
// redaction made, a link in a PDF opened). Use ask() and askText() from src/app/form.ts.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(n) ? [p] : []; });
}

describe('no window dialogs', () => {
  it('uses ask() and askText(), never confirm, prompt or alert', () => {
    const bad: string[] = [];
    for (const f of files('src')) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
        if (/(?<![\w.$])(?:window\.)?(?:confirm|prompt|alert)\s*\(/.test(code)) bad.push(`${f}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
