// @vitest-environment happy-dom
// Round-3 backlog: Ask's chat (src/agent/chat.ts): the clock, questions about Ask itself, hidden text in attached
// files, a name in first position, and what an attachment does to the search.
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts, setTextRenderingMode, TextRenderingMode, beginText, endText, setFontAndSize, showText, moveText } from 'pdf-lib';
import { respond, aboutMe, clockAsked, type Sources } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';

const now = new Date(2026, 11, 11, 15, 4);
const doc = (name: string, text: string): Doc => ({ path: `C:/x/${name}`, name, modified: now.getTime(), units: [{ where: 'Page 1', page: 1, text }] });
const ask = (q: string, o: Partial<Sources> = {}) => respond(q, { docs: async () => [doc('inv.pdf', 'Invoice INV-9. From: Globex Corp. Date: December 1, 2026. Amount due: $75.00')], attached: [], model: false, now, ...o });

describe('the clock (T65-25, T67-8, T68-6, T72-5, T74-14, T75-20, T76-31)', () => {
  it.each(["what's today's date?", 'tell me the time', 'show me the time', 'what time is it now?', 'what date is it?', 'what date is today?', 'day of the week', 'which day is today', 'what is today?', 'what day is it today?', 'what is the current time?', "what's the time right now?"])('%s', async q => {
    expect(await ask(q)).toEqual({ kind: 'say', text: expect.stringMatching(/^It is .* on Friday, December 11, 2026, by this computer's clock\.$/) });
  });
  it('tomorrow and yesterday', async () => {
    expect(await ask("what's tomorrow?")).toEqual({ kind: 'say', text: "Tomorrow is Saturday, December 12, 2026, by this computer's clock." });
    expect(await ask('what day was yesterday?')).toEqual({ kind: 'say', text: "Yesterday was Thursday, December 10, 2026, by this computer's clock." });
  });
  it('a date in a file is still looked up', () => expect([clockAsked('what is the date of the invoice?'), clockAsked('what day is the meeting?')]).toEqual([null, null]));
});

describe('questions about Ask itself (T68-5, T71-8, T72-6, T74-15, T76-32, T79-23, T80-17)', () => {
  it.each(['are you Gemini?', 'are you Copilot?', 'are you a chatbot?', 'are you a machine?', 'are you alive?', 'how were you made?', 'how was this built?', 'when were you created?', 'are you a language model?', 'who created you?', 'who designed you', 'where are you from?', 'do you remember me?', 'are you listening?', 'can you see me?', 'who owns you?', 'who is your creator?', 'what company made you?', 'where do you work?', 'do you have feelings?', 'can you think?'])('%s', async q => {
    expect(aboutMe(q)).toBe(true);
    expect((await ask(q)).kind).toBe('about');
  });
  it('"what is your name?" is answered, not searched', async () => expect((await ask('what is your name?')).kind).not.toMatch(/^(answer|none)$/));
  it('a question about a file is not one', () => expect(['is this a person\'s CV?', 'are you sure the total is right?', 'who designed the logo?'].map(aboutMe)).toEqual([false, false, false]));
});

describe('"are you online?" says which model is chosen (H1-2)', () => {
  it('a model whose text leaves this PC is named', async () => {
    expect(await ask('are you online?', { model: true, via: { name: 'Claude', leaves: true } })).toMatchObject({ kind: 'about', model: true, name: 'Claude', leaves: true });
  });
});

describe('hidden text in an attached PDF is kept from the model (H1-7)', () => {
  it('invisible text on an attached page is not sent', async () => {
    const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage();
    p.pushOperators(beginText(), setFontAndSize(p.node.newFontDictionary('F1', font.ref), 12), setTextRenderingMode(TextRenderingMode.Invisible), moveText(50, 700), showText(font.encodeText('The deposit is 900 dollars.')), endText());
    let sent = '';
    const r = await ask('what is the deposit?', { docs: async () => [], attached: [{ name: 'lease.pdf', bytes: await pdf.save() }], pdfText: async () => ['The deposit is 900 dollars.'], model: true, ask: async (_s, u) => { sent = u; return null; } });
    expect(sent).not.toContain('900');
    expect(r.kind === 'answer' && r.cites[0].hidden).toBe('invisible');
  });
});

describe('a name in first position that no file has (T70-18)', () => {
  it('"Initech invoices" is not answered with Globex\'s', async () => expect((await ask('Initech invoices amount due')).kind).toBe('none'));
});

describe('an attachment narrows the search, and says so (H1-23)', () => {
  it('the steps say only the attached file was searched', async () => {
    const why: string[] = [];
    await ask('what is the amount due?', { why, attached: [{ name: 'note.txt', bytes: new TextEncoder().encode('Amount due: $10.00') }] });
    expect(why.join(' ')).toContain('Searched only the attached file, not your indexed folders');
  });
});
