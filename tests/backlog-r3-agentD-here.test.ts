// Round-3 backlog, Ask in the open file: what docAsk hears as "go" or "summary", the part partOf finds, the headings
// chapters() sees, and summaries of short sentences.
import { describe, it, expect } from 'vitest';
import { docAsk, partOf, chapters, summarize, numberOf, type Here, type Mark } from '../src/agent/here';

/** A book of 25 chapters, two pages each: "Chapter k" opens page 2(k-1). */
function book(outline: Mark[] = [], pages?: string[]) {
  const ps = pages ?? Array.from({ length: 50 }, (_, p) => (p % 2 === 0 ? `Chapter ${p / 2 + 1} Part ${p / 2 + 1}. The story goes on here for a while, with more words.` : 'More of the same story, page after page of it, as these things go.'));
  const h: Here = { name: 'Book.pdf', pages: ps.length, outline: async () => outline, text: async p => ps[p] ?? '', go: () => {} };
  return h;
}
const at = async (q: string, current = 0, h = book()) => { const r = await partOf(q, h, current); return r === null || r === 'whole' ? r : [r.from, r.to]; };

describe('what docAsk hears', () => {
  it.each([
    /* T65-26, T85-2 */ 'please go to chapter 2', 'can you go to chapter 2', 'could you go to chapter 2', 'would you go to chapter 2', 'kindly go to chapter 2', 'now go to chapter 2', 'then go to chapter 2', 'also go to chapter 2', 'just go to chapter 2',
    /* T68-12 */ 'head to chapter 2', 'flip to page 5',
    /* T75-21 */ 'scroll to page 5',
    /* T76-33 */ 'return to page 5', 'switch to page 5', 'revisit chapter 2', 'advance to page 5', 'proceed to page 5', 'continue to page 5', 'back to page 5',
    /* T77-13 */ 'hop to page 5', 'fast-forward to page 5',
    /* T78-8 */ 'show page 5', 'display page 5', 'view page 5',
    /* T79-10 */ 'start chapter 3', 'begin chapter 3', 'read chapter 2', 'look at page 4', 'check page 4', 'resume chapter 2', 'pick up chapter 2', 'head over to chapter 2',
    /* T80-7 */ 'slide to page 5', 'pop over to page 5', 'pull up page 5', 'bring up chapter 2', 'load page 5', 'present chapter 2', 'take a look at page 5', 'have a look at page 5', 'carry on to chapter 3', 'run to page 5',
    /* T81-9 */ 'travel to page 5', 'walk to page 5', 'come back to chapter 1', 'head back to chapter 1', 'step to page 5',
    /* T82-9 */ 'reach page 5', 'get to page 5', 'land on page 5', 'browse chapter 2', 'leaf through chapter 2', 'peek at page 5', 'glance at page 5', 'lead me to chapter 2', 'direct me to page 5', 'point me to page 5', 'guide me to page 5', 'circle back to chapter 1', 'march to page 5',
    /* T83-9 */ 'get back to chapter 1', 'over to page 5', 'down to page 5', 'nip to page 5', 'hike to page 5',
  ])('go: %s', q => expect(docAsk(q)?.kind).toBe('go'));
  it.each([
    /* T85-2 */ 'give me the long version', 'give me the full version', 'give me the detailed version', 'give me the verdict', 'give me the outcome',
    /* T76-34 */ 'synopsis of chapter 2', 'give me an outline of chapter 2', 'give me the abstract', 'give me a digest', 'condense chapter 2',
    /* T77-14 */ 'the rundown on chapter 3', 'give me a briefing', 'a precis of the book', 'chapter 2 in a nutshell',
    /* T78-9 */ 'give me the highlights', 'the takeaways', 'the elevator pitch', 'the lowdown', 'the short version', 'in a few words', 'a wrap-up of chapter 4',
    /* T79-10 */ 'what is the essence of it', 'what is the bottom line', 'the upshot', 'in a sentence', 'in essence', 'core points', 'the main takeaway',
    /* T80-7 */ 'at a glance', "a bird's-eye view", 'a one-liner', 'the quick version', 'the brief version', 'the condensed version', 'a cheat sheet', 'cliff notes',
    /* T81-9 */ 'long story short', 'bullet points of chapter 1', 'key takeaways',
    /* T82-9 */ 'in sum', 'in a word', 'the take-home', 'give me the headlines', 'give me the essentials', 'give me the basics', 'what is the crux', 'the abridged version', 'a quick read', 'the salient points', 'the heart of it', 'the long and short of it', 'give me the meat', 'the key lines',
    /* T83-9 */ 'a précis', 'the main themes', 'the big picture', 'the one-minute version', 'a one-pager',
  ])('summary: %s', q => expect(docAsk(q)?.kind).toBe('summary'));
  it('is still not every request', () => {
    for (const q of ['run ocr on page 5', 'drop page 3', 'what did we pay Acme?', 'combine these into one pdf', 'show the results of test 3']) expect(docAsk(q), q).toBeNull();
  });
});

describe('the part partOf finds', () => {
  it.each([
    /* T67-4, T79-19 */ ['summarize pages three to seven', [2, 6]], ['go to page three', [2, 2]], ['go to page five', [4, 4]], ['go to pages three to seven', [2, 6]],
    /* T68-7 */ ['go to the first page', [0, 0]], ['go to the last page', [49, 49]],
    /* T68-8 */ ['go to the start', [0, 0]], ['go to the end', [49, 49]],
    /* T68-10 */ ['summarize pages 3—7', [2, 6]],
    /* T68-11 */ ['go to the third page', [2, 2]],
    /* T85-8 */ ['go to the final page', [49, 49]], ['go to the closing page', [49, 49]], ['go to the opening page', [0, 0]], ['go to the page before last', [48, 48]], ['go to the second page from the end', [48, 48]], ['go to the second page', [1, 1]], ['go to page two', [1, 1]],
    ['go to the penultimate chapter', [46, 47]], ['go to the second-to-last chapter', [46, 47]], ['go to the chapter before last', [46, 47]], ['go to the concluding chapter', [48, 49]], ['go to the introductory chapter', [0, 1]], ['go to the chapter after next', [4, 5]],
    /* T70-19, T80-13 */ ['go to chapter twenty-one', [40, 41]], ['go to page twenty-one', [20, 20]],
    /* T81-22 */ ['go to the eleventh chapter', [20, 21]], ['go to chapter one hundred', null],
    /* T82-22 */ ['go to chapter 21st', [40, 41]], ['go to chapter 2nd', [2, 3]], ['go to page 21st', [20, 20]], ['go to the 21st chapter', [40, 41]],
    /* T83-24 */ ['go to the final chapter', [48, 49]], ['go to the closing chapter', [48, 49]],
    /* T77-12, T78-20 */ ['go to page 2 of chapter 3', [5, 5]], ['go to pages 1 to 2 of chapter 3', [4, 5]],
  ] as [string, number[] | null][])('%s', async (q, want) => expect(await at(q)).toEqual(want));
  it('next and previous pages (T75-22, T76-35)', async () => {
    expect(await at('go to the next page', 4)).toEqual([5, 5]);
    expect(await at('go to the following page', 4)).toEqual([5, 5]);
    expect(await at('go to the previous page', 4)).toEqual([3, 3]);
    expect(await at('go to the preceding page', 4)).toEqual([3, 3]);
    expect(await at('go to the following chapter', 4)).toEqual([6, 7]);
    expect(await at('go to the preceding chapter', 5)).toEqual([2, 3]);
  });
  it('the previous chapter from a chapter\'s first page is the one just before (T65-27, T69-4)', async () => {
    expect(await at('go to the previous chapter', 4)).toEqual([2, 3]);
    expect(await at('go back a chapter', 5)).toEqual([2, 3]);
  });
  it('a section within a chapter (T76-36)', async () => {
    const outline: Mark[] = [
      { title: 'Chapter 1', page: 0, level: 0 }, { title: 'Section 1', page: 0, level: 1 }, { title: 'Section 2', page: 2, level: 1 },
      { title: 'Chapter 2', page: 4, level: 0 }, { title: 'Section 1', page: 4, level: 1 }, { title: 'Section 2', page: 5, level: 1 }, { title: 'Section 3', page: 6, level: 1 },
      { title: 'Chapter 3', page: 8, level: 0 },
    ];
    expect(await at('go to section 3 of chapter 2', 0, book(outline))).toEqual([6, 7]);
    expect(await at('go to chapter 2 section 3', 0, book(outline))).toEqual([6, 7]);
  });
  it('numbers in words, ordinals and roman numerals (T72-4, T81-22, T83-24)', () => {
    expect(['thirty', 'ninety', 'one hundred', 'eleventh', 'twenty-first', 'thirty first', '21st', 'D', 'M', 'zero'].map(numberOf)).toEqual([30, 90, 100, 11, 21, 31, 21, 500, 1000, 0]);
  });
});

describe('headings chapters() sees with no contents list', () => {
  const titles = async (pages: string[]) => (await chapters(book([], pages))).map(m => [m.title, m.page]);
  const body = 'The text of the page goes on for a while, with nothing in it that looks like a heading.';
  it('bare-numbered headings in a rising run (T67-5)', async () => {
    expect(await titles(['1. Introduction\n' + body, body, '2. Methods\n' + body, '3. Results\n' + body])).toEqual([['1. Introduction', 0], ['2. Methods', 2], ['3. Results', 3]]);
  });
  it('a heading under a page number or a running head (T71-9)', async () => {
    expect(await titles(['12\nChapter 3 The Railway\n' + body, 'The History of Wells\nChapter 4 The Pier\n' + body])).toEqual([['Chapter 3 The Railway', 0], ['Chapter 4 The Pier', 1]]);
  });
  it.each([
    /* T79-20 */ 'Unit 3', 'Lesson 2', 'Module 1', 'Ch. 4', 'Chap. 5',
    /* T80-12 */ 'Appendix A', 'Preface', 'Introduction', 'Conclusion', 'Foreword', 'Epilogue', 'Prologue', 'Acknowledgements',
    /* T81-21 */ 'Index', 'Bibliography', 'References', 'Glossary', 'Contents', 'Act 1', 'Scene 2', 'Volume 2', 'Book 3', 'Lecture 4', 'Exercise 5', 'Step 6', 'Week 7', 'Day 8', 'Phase 2', 'Stage 3',
    /* T82-21 */ 'Annex B', 'Addendum', 'Supplement', 'Dedication', 'Afterword', 'Postscript', 'Errata', 'Session 2', 'Topic 3', 'Assignment 4', 'Quiz 1', 'Exam 2', 'Lab 3', 'Workshop 1', 'Seminar 2', 'Tutorial 3',
    /* T83-21 */ 'Abstract', 'Executive summary', 'Background', 'Methodology', 'Methods', 'Results', 'Discussion', 'Recommendations', 'Interlude', 'Overture', 'Coda', 'Finale', 'Intermission', 'Appendices', 'Case study 2', 'Exhibit 4', 'Schedule 1', 'Annexure C',
    /* T85-3 */ 'Table of contents', 'List of figures', 'List of tables', 'Summary', 'Conclusions', 'Findings', 'Notes', 'Footnotes', 'Endnotes', 'Sources', 'Further reading', 'About the author', 'Copyright', 'Colophon', 'Acknowledgments',
  ])('%s', async hd => {
    const found = await titles([body, `${hd}\n${body}`]);
    expect(found.length).toBe(1);
    expect(found[0][1]).toBe(1);
  });
  it('not a sentence that starts with the word, nor a page number', async () => {
    expect(await titles(['Results show that the harbour grew quickly.', '12 The town of Wells grew around its harbour.', '3. The court held that the lease ended.'])).toEqual([]);
  });
  it('"go to the introduction" finds the heading (T68-9)', async () => {
    const h = book([], [body, 'Introduction\n' + body, body, 'Conclusion\n' + body]);
    expect(await at('go to the introduction', 0, h)).toEqual([1, 2]);
    expect(await at('go to the conclusion', 0, h)).toEqual([3, 3]);
  });
});

describe('summaries', () => {
  it('a part of short sentences still has a summary (T70-14)', async () => {
    const h = book([], ['Rent is due monthly. Pets are allowed. Parking is free. Keys are at reception. Heat is included. Water is shared.']);
    expect((await summarize(h, { title: 'Page 1', from: 0, to: 0 })).length).toBeGreaterThan(0);
  });
});
