// @vitest-environment happy-dom
// Speaker notes that stand in a plain text box (LibreOffice can write them so) were not shown, and notes typed there were
// left out of the saved file without a word. The same for a notes page with nowhere for the words.
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { mergePptx } from '../src/office/package';
import { setNotesText, notesText } from '../src/office/speaker-notes';

const deck = () => new Uint8Array(readFileSync('tests/fixtures/office-corpus/libreoffice-deck.pptx'));
/** Slide 1's notes changed and the deck saved back into its file, as Ctrl+S does. */
function saved(bytes: Uint8Array, words: string) {
  const d = pptxToSlides(bytes); setNotesText(d.slides[0], words);
  const out = mergePptx(bytes, slidesToPptx(d.slides, d.size, 'a'), d.slides.map(p => ({ slide: p.slide, changed: false })));
  return pptxToSlides(out).slides.map(notesText);
}
it('they are shown, and changed ones are saved', () => {
  const was = pptxToSlides(deck()).slides.map(notesText);
  expect(was[0]).toContain('Speaker note one');
  expect(saved(deck(), 'Say bye')).toEqual(['Say bye', ...was.slice(1)]);
});
it('a notes page with nowhere for the words gets a place for them', () => {
  const z = unzipSync(deck()), k = 'ppt/notesSlides/notesSlide1.xml', x = strFromU8(z[k]);
  z[k] = strToU8(x.replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*txBox="1"(?:(?!<\/p:sp>)[\s\S])*<\/p:sp>/, ''));
  expect(strFromU8(z[k]).length).toBeLessThan(x.length);
  expect(saved(zipSync(z), 'Say bye')[0]).toBe('Say bye');
});
