// @vitest-environment happy-dom
// Round-3 backlog, shell group: Text to PDF counts wide characters as two columns (T13-3, T14-8), Rotate pages and the
// onboarding picture use the page as shown (T49-6, T53-3), and Web Studio's preview and app frame stay walled off
// (T10-1, T12-3).
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';

vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));

import { wrapCols, colsOf } from '../src/workflow/inputs';
import { STEPS } from '../src/workflow/steps';
import { shownSize } from '../src/onboard/next';
import { standalone, appFrame, put, type Site } from '../src/web/site';

const width = (s: string) => [...s].reduce((n, ch) => n + colsOf(ch), 0);

describe('Text to PDF', () => {
  it('T13-3: a line of Chinese wraps at half as many characters, and stays inside the line', () => {
    const lines = wrapCols('汉'.repeat(100), 92);
    expect(lines.map(l => [...l].length)).toEqual([46, 46, 8]);
    expect(Math.max(...lines.map(width))).toBeLessThanOrEqual(92);
    expect(wrapCols('a'.repeat(100), 92).map(l => l.length)).toEqual([92, 8]);
    expect(wrapCols('', 92)).toEqual(['']);
  });
  it('T14-8: a tab after wide characters goes to the stop their width reaches', () => {
    expect(wrapCols('名前\tx', 80)[0]).toBe('名前    x');
    expect(wrapCols('ab\tx', 80)[0]).toBe('ab      x');
    expect(width(wrapCols('名前\tx', 80)[0].slice(0, -1))).toBe(8);
  });
});

describe('the page as it is shown', () => {
  const page = async (media: [number, number], crop?: [number, number, number, number], turn = 0) => {
    const d = await PDFDocument.create(), pg = d.addPage(media);
    if (crop) pg.setCropBox(...crop);
    if (turn) pg.setRotation(degrees(turn));
    return { d, pg };
  };
  const ctx = { renderer: null as never, name: 'a.pdf', log: () => {} };
  it('T49-6: Rotate pages judges a landscape scan cropped to portrait as portrait', async () => {
    const { d } = await page([842, 595], [200, 0, 400, 595]);
    const step = STEPS.find(s => s.id === 'rotate')!;
    const out = await PDFDocument.load(await step.run!(await d.save(), { by: 90, which: 'landscape' }, ctx));
    expect(out.getPage(0).getRotation().angle).toBe(0);
    const out2 = await PDFDocument.load(await step.run!(await d.save(), { by: 90, which: 'portrait' }, ctx));
    expect(out2.getPage(0).getRotation().angle).toBe(90);
  });
  it('T53-3: the picture of a drawing is the size of the page as shown: cropped and turned', async () => {
    expect(shownSize((await page([595, 842], undefined, 90)).pg)).toEqual({ width: 842, height: 595 });
    expect(shownSize((await page([595, 842], [0, 0, 500, 700])).pg)).toEqual({ width: 500, height: 700 });
    expect(shownSize((await page([595, 842], undefined, -90)).pg)).toEqual({ width: 842, height: 595 });
  });
});

describe('Web Studio', () => {
  it('T10-1: the preview leaves out a refresh that would go to another site by itself', () => {
    const s: Site = { name: 'Maple', files: new Map(), changed: new Set() };
    put(s, 'index.html', '<head><meta charset="utf-8"><META HTTP-EQUIV="Refresh" content="0;url=https://example.com/x"></head><body><p>Hi</p><meta http-equiv="refresh" content="1"></body>');
    const out = standalone(s, 'index.html');
    expect(out.toLowerCase()).not.toContain('refresh');
    expect(out).toContain('<meta charset="utf-8">');
    expect(out).toContain('<p>Hi</p>');
  });
  it('T12-3: an app is framed in a sandbox that lets it run but not reach the page', () => {
    const f = appFrame('order form.html', 'Order <form>', 'a1');
    const at = (k: string) => new RegExp(` ${k}="([^"]*)"`).exec(f)?.[1];
    expect(at('src')).toBe('order%20form.html');
    expect(at('sandbox')!.split(/\s+/)).toContain('allow-scripts');
    expect(at('sandbox')).not.toContain('allow-same-origin');
    expect(at('title')).toBe('Order &lt;form&gt;');
  });
});

describe('known limits', () => {
  it('T6-5: do not say pivot tables cannot be built (Sheets builds them)', async () => {
    const { LIMITS } = await import('../src/onboard/limits');
    expect(LIMITS.map(l => l.text).join(' ')).not.toMatch(/not built here/);
  });
});
