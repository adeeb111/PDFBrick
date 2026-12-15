// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { deck, para, shape, xfrm } from './office-make';

it("a right-to-left paragraph and a justified one keep their direction and alignment through Slides", () => {
  const body = `<a:bodyPr/>${para('مرحبا بالعالم', '<a:pPr rtl="1" algn="r"/>')}${para('שלום', '<a:pPr rtl="1"/>')}${para('Even edges', '<a:pPr algn="just"/>')}${para('Plain')}`;
  const r = pptxToSlides(deck([shape(2, xfrm(50, 50, 400, 100), body)]));
  const html = r.slides[0].frames[0].html;
  expect(html).toMatch(/<p dir="rtl"[^>]*text-align:right[^>]*>مرحبا بالعالم/);
  expect(html).toMatch(/<p dir="rtl"[^>]*>שלום/);
  expect(html).toMatch(/<p style="[^"]*text-align:justify[^"]*">Even edges/);
  expect(html).toMatch(/<p style="[^"]*">Plain/);
  const xml = strFromU8(unzipSync(slidesToPptx(r.slides, r.size, 't'))['ppt/slides/slide1.xml']);
  expect(xml).toMatch(/<a:pPr algn="r" rtl="1">(?:(?!<\/a:p>).)*مرحبا بالعالم/);
  expect(xml).toMatch(/<a:pPr rtl="1">(?:(?!<\/a:p>).)*שלום/);
  expect(xml).toMatch(/<a:pPr algn="just">(?:(?!<\/a:p>).)*Even edges/);
  expect(xml).not.toMatch(/rtl="1">(?:(?!<\/a:p>).)*Plain/);
});
