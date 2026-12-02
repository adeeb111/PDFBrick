import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { LEARN } from '../src/tools/learn';

// the registry needs a browser to load, so its tool ids are read from its text
const IDS = new Set([...readFileSync('src/tools/registry.ts', 'utf8').matchAll(/id: '([a-z0-9-]+)'/g)].map(m => m[1]));
// the 15 everyday tools have a full page; the rest get the short page until theirs is written
const EVERYDAY = ['merge', 'split', 'compress', 'pdf-to-word', 'office-to-pdf', 'images-to-pdf', 'pdf-to-images', 'sign', 'fill-form', 'organize', 'rotate', 'ocr', 'protect', 'unlock', 'redact'];

describe('Learn how this tool works', () => {
  it('every everyday tool has its page', () => { for (const id of EVERYDAY) expect(LEARN[id], id).toBeTruthy(); });
  it('every page belongs to a real tool', () => { for (const id of Object.keys(LEARN)) expect(IDS.has(id), id).toBe(true); });
  it('every file it points people to exists', () => { for (const [id, l] of Object.entries(LEARN)) for (const c of l.code) expect(existsSync(c), `${id}: ${c}`).toBe(true); });
  it('lines stay short', () => {
    for (const [id, l] of Object.entries(LEARN)) {
      for (const [, short, line] of l.steps) { expect(short.length, `${id}: ${short}`).toBeLessThanOrEqual(16); expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(140); }
      expect(l.steps.length, id).toBeLessThanOrEqual(6);
    }
  });
});
