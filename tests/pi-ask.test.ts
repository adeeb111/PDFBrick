// The Raspberry Pi version makes a PDF for the program its page stands in (pi/ask.ts): every question gets one answer.
import { beforeEach, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({ run: async (_n: string) => ({ bytes: new Uint8Array([1, 2]), notes: [] as string[] }) }));
vi.mock('../src/office/own-pdf', () => ({ OWN: /\.(docx|pptx|ppsx|xlsx|xlsm|csv|tsv)$/i, ownPdf: (n: string) => made.run(n) }));
vi.mock('../src/office/old-office', () => ({ isOld: (n: string) => n.endsWith('.doc'), fromOld: async (n: string, b: Uint8Array) => ({ name: `${n}x`, bytes: b, left: ['macros'] }), leftWords: (l: string[]) => l.join() }));
import { doesWork, makes, type Done } from '../pi/ask';

let page: EventTarget, got: Done[];
const ask = (id: string, name: string, size = 3) => page.dispatchEvent(Object.assign(new Event('pdfbrick-do'), { detail: { id, name, bytes: new ArrayBuffer(size) } }));
const until = async (n: number) => { for (let i = 0; i < 200 && got.length < n; i++) await new Promise(ok => setTimeout(ok, 5)); return got; };
beforeEach(() => {
  page = new EventTarget(); got = [];
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page)); vi.stubGlobal('window', { setTimeout });
  doesWork(d => got.push(d), 60);
});

it('answers in the order asked, with the name of the PDF', async () => {
  ask('1', 'My letter.docx'); ask('2', 'Budget.v2.xlsx');
  expect((await until(2)).map(d => [d.id, 'name' in d && d.name, 'note' in d && d.note])).toEqual([['1', 'My letter.pdf', ''], ['2', 'Budget.v2.pdf', '']]);
});
it('says why when it cannot, and goes on with the next', async () => {
  made.run = async n => { if (n.startsWith('bad')) throw new Error('it is damaged'); if (n.startsWith('slow')) return new Promise(() => { /* never */ }); return { bytes: new Uint8Array([1]), notes: ['One chart was left out.'] }; };
  ask('1', 'bad.docx'); ask('2', 'slow.docx'); ask('3', 'photo.png'); ask('4', 'big.docx', 41 * 1048576); ask('5', 'good.pptx');
  const l = await until(5);
  expect(l.slice(0, 4).map(d => 'why' in d && d.why)).toEqual(['it is damaged', 'It took too long.', expect.stringContaining('Word, Excel'), 'The file is over 40 MB.']);
  expect(l[4]).toMatchObject({ id: '5', name: 'good.pdf', note: 'One chart was left out.' });
});
it('reads an old file as today\'s kind first, and keeps its name', async () => { const names: string[] = []; made.run = async n => { names.push(n); return { bytes: new Uint8Array([1]), notes: [] }; }; ask('1', 'Old.doc'); expect((await until(1))[0]).toMatchObject({ name: 'Old.pdf', note: 'Left out: macros.' }); expect(names).toEqual(['Old.docx']); });
it('knows what it makes', () => { expect(['a.docx', 'a.DOC', 'a.xls', 'a.csv', 'a.pptx'].every(makes)).toBe(true); expect(['a.ppt', 'a.pdf', 'docx', 'a.zip'].some(makes)).toBe(false); });
it('the Pi version has the part that puts a picture into a PDF (without it every picture was left out, unsaid)', async () => { const { OUT } = await import('../pi/vite.config'); expect(OUT.test('tools/convert/images-to-pdf')).toBe(false); expect(OUT.test('tools/edit/watermark')).toBe(true); });
