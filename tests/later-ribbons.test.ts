// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { step, undoStep } from '../src/text/undo-steps';
import { chartPlace } from '../src/text/make';
import { isAnimated } from '../src/text/animated';
import { putDraft, takeDrafts } from '../src/notes/draft';
import { newNotebook } from '../src/notes/store';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { mergeDocx } from '../src/office/package';
import { officeLosses } from '../src/office/losses';

const A4 = { w: 595, h: 842, margin: 72 };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('changes made straight to the page undo and redo', () => {
  it('an attribute, a paragraph swapped for a list, and the order of several steps', () => {
    const box = document.createElement('div'), ed = document.createElement('div'); box.append(ed); document.body.append(box);
    ed.innerHTML = '<p>One</p><p>Two</p>';
    const p = ed.firstElementChild as HTMLElement, start = ed.innerHTML;
    step(ed, () => { p.style.marginLeft = '36px'; });
    const second = ed.innerHTML;
    step(ed, () => { const u = document.createElement('ul'); u.innerHTML = '<li>Two</li>'; ed.lastElementChild!.before(u); ed.lastElementChild!.remove(); });
    const third = ed.innerHTML;
    expect(undoStep(ed)).toBe(true); expect(ed.innerHTML).toBe(second);
    expect(undoStep(ed)).toBe(true); expect(ed.querySelectorAll('p').length).toBe(2); expect(p.style.marginLeft).toBe('');
    expect(ed.innerHTML.replace(' style=""', '')).toBe(start); expect(ed.firstElementChild).toBe(p);
    expect(undoStep(ed)).toBe(false);
    expect(undoStep(ed, true)).toBe(true); expect(undoStep(ed, true)).toBe(true); expect(ed.innerHTML).toBe(third);
  });
  it('leaves the next undo to the browser when something was typed since', () => {
    const box = document.createElement('div'), ed = document.createElement('div'); box.append(ed); ed.innerHTML = '<p>One</p>';
    step(ed, () => ed.firstElementChild!.setAttribute('data-x', '1')); ed.firstElementChild!.append(' more');
    expect(undoStep(ed)).toBe(false);
  });
});

it('a chart made from a table on a slide keeps clear of the table', () => {
  const clear = (f: { x: number; y: number; w: number; h: number }) => {
    const c = chartPlace(f, 960, 540, 480)!, h = c.w * 0.6;
    expect(c.x >= f.x + f.w || c.x + c.w <= f.x || c.y >= f.y + f.h || c.y + h <= f.y).toBe(true);
    expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= 960 && c.y + h <= 540).toBe(true);
    return c;
  };
  expect(clear({ x: 40, y: 60, w: 300, h: 200 }).w).toBe(480);
  expect(clear({ x: 40, y: 60, w: 880, h: 120 }).w).toBe(480);
  clear({ x: 40, y: 300, w: 880, h: 200 }); clear({ x: 500, y: 40, w: 440, h: 460 });
  expect(chartPlace({ x: 10, y: 10, w: 940, h: 520 }, 960, 540, 480)).toBeNull();
});

it('knows an animated picture from a still one', () => {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0], head = [...'GIF89a'].map(c => c.charCodeAt(0)).concat([1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255]);
  expect(isAnimated(new Uint8Array([...head, ...frame, 0x3b]))).toBe(false);
  expect(isAnimated(new Uint8Array([...head, 0x21, 0xf9, 4, 0, 5, 0, 0, 0, ...frame, ...frame, 0x3b]))).toBe(true);
  expect(isAnimated(Uint8Array.from(atob(PNG), c => c.charCodeAt(0)))).toBe(false);
});

it('the page typed just before the window closed comes back when it is newer', () => {
  const b = newNotebook('N', 'S'), p = b.sections[0].pages[0], saved = structuredClone(b);
  p.html = '<p>last words</p>'; p.at += 1000; putDraft(b, p);
  expect(takeDrafts([saved])).toEqual([saved]); expect(saved.sections[0].pages[0].html).toContain('last words');
  expect(takeDrafts([saved])).toEqual([]); expect(localStorage.length).toBe(0);
});

it('a chart made in Write is a chart in Word, and can still be changed here', async () => {
  const spec = { type: 'bar', title: 'Sales & more', data: { labels: ['Q1', 'Q2'], series: [{ name: 'A', values: [1, 2.5] }] } };
  const img = `<img src="data:image/png;base64,${PNG}" data-chart="${JSON.stringify(spec).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" style="width:300px">`;
  const bytes = htmlToDocx(`<p>Before</p><p>${img}</p>`, A4, 'T'), z = unzipSync(bytes);
  expect(strFromU8(z['word/charts/chart1.xml'])).toContain('2.5');
  expect(strFromU8(z['[Content_Types].xml'])).toContain('/word/charts/chart1.xml');
  expect(officeLosses('a.docx', bytes)).toEqual([]);
  const im = new DOMParser().parseFromString(docxToHtml(bytes).html, 'text/html').querySelectorAll('img');
  expect(im.length).toBe(1);
  expect(JSON.parse(im[0].getAttribute('data-chart')!)).toMatchObject(spec);
  /* saved into a Word file that was opened here: the chart goes in with its part */
  const merged = mergeDocx(htmlToDocx('<p>Before</p>', A4, 'T'), bytes), m = unzipSync(merged);
  const rid = /<c:chart\b[^>]*r:id="([^"]+)"/.exec(strFromU8(m['word/document.xml']))![1];
  expect(strFromU8(m['word/_rels/document.xml.rels'])).toMatch(new RegExp(`Id="${rid}"[^>]*charts/|charts/[^>]*Id="${rid}"`));
  expect(strFromU8(m['[Content_Types].xml'])).toContain('/word/charts/chart1.xml');
  /* and once more, with the chart in the file already: still one */
  const again = mergeDocx(merged, htmlToDocx(docxToHtml(merged).html, A4, 'T'));
  expect(strFromU8(unzipSync(again)['word/document.xml']).match(/<c:chart\b/g)).toHaveLength(1);
  if (process.env.PB_OUT) { const fs = await import('node:fs'); fs.writeFileSync(`${process.env.PB_OUT}/chart-new.docx`, bytes); fs.writeFileSync(`${process.env.PB_OUT}/chart-again.docx`, again); }
});
