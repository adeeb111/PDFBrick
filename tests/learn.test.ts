import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { LEARN } from '../src/tools/learn';
import { HOW } from '../src/tools/how';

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

  // the drawn cards (src/tools/how.ts, made by tools/how-it-works/build.py): pictures first, few words
  it('every drawn card belongs to a real tool and names files that exist', () => {
    for (const [id, h] of Object.entries(HOW)) {
      expect(IDS.has(id), id).toBe(true);
      expect(h.code.length, id).toBeGreaterThan(0);
      for (const c of h.code) expect(existsSync(c), `${id}: ${c}`).toBe(true);
    }
  });
  it('every tool has its drawn card', () => {
    const tools = [...readFileSync('src/tools/registry.ts', 'utf8').matchAll(/\bt\(\{ id: '([a-z0-9-]+)'/g)].map(m => m[1]);
    expect(tools.length).toBe((readFileSync('src/tools/registry.ts', 'utf8').match(/\bt\(\{/g) ?? []).length);
    expect(tools.filter(id => !HOW[id] || !existsSync(`content/how-it-works/${id}.md`))).toEqual([]);
  });
  it('a drawn card stays short: a question, two or three drawings, one line each', () => {
    for (const [id, h] of Object.entries(HOW)) {
      expect(h.q.endsWith('?'), id).toBe(true);
      expect(h.figs.length, id).toBeGreaterThanOrEqual(1);
      expect(h.figs.length, id).toBeLessThanOrEqual(3);
      for (const [svg, cap] of h.figs) { expect(svg.startsWith('<svg') && svg.includes('aria-label='), id).toBe(true); expect(cap.split(' ').length, `${id}: ${cap}`).toBeLessThanOrEqual(12); }
    }
  });
  it('drawings use the app colour names, not fixed colours, so they follow the accent and dark mode', () => {
    for (const [id, h] of Object.entries(HOW)) for (const [svg] of h.figs) expect(svg.includes('var(--accent'), id).toBe(true);
  });
  it('every drawn card says what happens while it runs and what a failure most likely means, briefly', () => {
    const icons = new Set(['bg', 'bar', 'check', 'clock', 'undo', 'file', 'stop']);
    for (const [id, h] of Object.entries(HOW)) {
      expect(h.run.length, id).toBeGreaterThan(0);
      expect(h.fail.length, id).toBeGreaterThan(0);
      for (const [k, line] of h.run) { expect(icons.has(k), `${id}: ${k}`).toBe(true); expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(110); }
      for (const [what, fix] of h.fail) { expect(what.length, `${id}: ${what}`).toBeLessThanOrEqual(32); expect(fix.length, `${id}: ${fix}`).toBeLessThanOrEqual(120); }
    }
  });
});
