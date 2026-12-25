// @vitest-environment happy-dom
// The website and the web app's tool pages: what the 0.7.1 production test found (PT-316 to PT-426).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { forToolPage } from '../src/app/tool-page-words';
import { scanStamp } from '../src/phone/scan';
import { pageList, collapse } from '../src/tools/organize/_shared';

describe('tool page messages (PT-421)', () => {
  it('leaves out Undo, Ctrl+Z and new tabs, which the page does not have', () => {
    expect(forToolPage('Removed page 1. Ctrl+Z brings it back.')).toBe('Removed page 1.');
    expect(forToolPage('Watermark added. Undo takes it away.')).toBe('Watermark added.');
    expect(forToolPage('Made the booklet. It opened as a new tab.')).toBe('Made the booklet.');
    expect(forToolPage('sample.pdf: repaired copy opened as a new tab (3 pages).')).toBe('sample.pdf: repaired copy is ready (3 pages).');
    expect(forToolPage('Dark reading copy opened as a new tab. Photos in it look like negatives; the original is unchanged.')).toBe('Dark reading copy is ready. Photos in it look like negatives; the original is unchanged.');
    expect(forToolPage('Flatten 2 form fields? The answers become part of the page (Ctrl+Z undoes it until you close the file).')).toBe('Flatten 2 form fields? The answers become part of the page.');
    expect(forToolPage('Added 3 fields. Fill in the form fills them; undo takes them away.')).toBe('Added 3 fields. Fill in the form fills them.');
    expect(forToolPage('Numbered 4 pages across 2 files. Save each file to keep it.')).toBe('Numbered 4 pages across 2 files.');
    expect(forToolPage('Ctrl+Z brings them back until you close the file.')).toBe('');
    expect(forToolPage('Compressed from 3 KB to 2 KB.')).toBe('Compressed from 3 KB to 2 KB.');
  });
});

describe('scan names (PT-424)', () => {
  it('use the device clock, not UTC', () => {
    expect(scanStamp(new Date(2026, 11, 2, 1, 33))).toBe('2026-12-02 01.33');
    expect(scanStamp(new Date(2026, 0, 5, 23, 4))).toBe('2026-01-05 23.04');
  });
});

describe('Rotate and Remove pages ask which pages (PT-318)', () => {
  it('fills the Pages box from the selection, or all pages', () => {
    expect(collapse([0, 1, 2, 4])).toBe('1-3, 5');
    expect(pageList([0], 3)).toBe('1');
    expect(pageList([0, 1, 2], 3)).toBe('');
  });
  it('the tools have a Pages box', () => {
    for (const f of ['rotate', 'remove-pages']) expect(fs.readFileSync(`src/tools/organize/${f}.ts`, 'utf8')).toMatch(/k: 'pages'/);
  });
});

describe('PDFBrick Web offline (PT-316)', () => {
  it('registers the worker even when the load event has already fired', () => {
    const main = fs.readFileSync('src/main.ts', 'utf8');
    expect(main).toMatch(/document\.readyState === 'complete'\) later\(\)/); expect(main).toMatch(/const later = \(\) => setTimeout\(register,/);
  });
});

describe('website (PT-422, PT-425, PT-426)', () => {
  const html = fs.readFileSync('site/index.html', 'utf8');
  const load = () => {
    document.documentElement.innerHTML = html.replace(/<script[\s\S]*?<\/script>/g, '');
    // the dialogs are opened by the script; this browser stand-in has no showModal
    (HTMLElement.prototype as unknown as { showModal(): void }).showModal ??= function (this: HTMLElement) { this.setAttribute('open', ''); };
    new Function(fs.readFileSync('site/assets/site.js', 'utf8'))();
    return document.getElementById('tq') as HTMLInputElement;
  };

  it('lists a tool named for the search first: Sign for "sign" (PT-425)', async () => {
    const q = load();
    q.value = 'sign';
    q.dispatchEvent(new Event('input'));
    await new Promise(r => setTimeout(r, 50));
    const names = [...document.querySelectorAll('#wall .tcard b')].map(b => b.textContent);
    expect(names.length).toBeGreaterThan(1);
    expect(names[0]!.toLowerCase()).toContain('sign');
    expect(names.indexOf('Inspect')).toBeGreaterThan(names.findIndex(n => /sign/i.test(n!)));
  });

  it('the "Your files stay with you" picture takes its colours from the theme (PT-422)', () => {
    const svg = /<svg class="flow"[\s\S]*?<\/svg>/.exec(html)![0];
    // every element drawn in the fixed dark or grey has a class the theme colours
    for (const m of svg.matchAll(/<(\w+)([^>]*?(?:#23262B|#555A62)[^>]*)>/g)) expect(m[2], m[0]).toMatch(/class="/);
    expect(html).toMatch(/\.flow \.tx2 \{ fill: var\(--ink-2\); \}/);
  });
});
