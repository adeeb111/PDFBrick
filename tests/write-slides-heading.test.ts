// @vitest-environment happy-dom
// Write → Slides: a long heading with only a table under it keeps its whole words in the first table slide's speaker
// notes (the slide shortens it to fit), and those notes survive saving as PowerPoint and opening it again.
import { it, expect } from 'vitest';
import { outline, slidesFrom } from '../src/office/convert-docs';
import { slidesToPptx, pptxToSlides } from '../src/office/pptx-io';

it('keeps a long heading followed only by a table, through PPTX and back', () => {
  const title = 'Quarterly vendor reconciliation and payment schedule for the regional offices, FINAL APPROVAL';
  const html = `<h1>Report</h1><h2>${title}</h2><table><tr><th>Vendor</th><th>Amount</th></tr><tr><td>Acme</td><td>$500</td></tr></table>`;
  let i = 0;
  const pages = slidesFrom(outline(html, 'x'), 'x', () => `TF:${i++}`);
  const slide = pages.find(p => p.tables.length)!;
  expect(slide.notes.map(n => n.text).join(' ')).toBe(title);
  const back = pptxToSlides(slidesToPptx(pages, { w: 960, h: 540 }, 'x'));
  const again = back.slides[pages.indexOf(slide)];
  expect(again.notes.map(n => n.text).join(' ')).toContain('FINAL APPROVAL');
  /* a short heading needs no notes */
  const short = slidesFrom(outline('<h2>Costs</h2><table><tr><td>a</td></tr><tr><td>b</td></tr></table>', 'x'), 'x', () => `TF:${i++}`);
  expect(short.find(p => p.tables.length)!.notes).toEqual([]);
});
