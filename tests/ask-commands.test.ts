// @vitest-environment happy-dom
// Ask PDFBrick: Linux commands by what they do, and what a spelling guess or a near meaning may not do.
import { describe, expect, it } from 'vitest';
import { linuxDocs } from '../src/agent/packs';
import { answers, retrieve, type Passage } from '../src/agent/find';
import { respond } from './ask-engine';

const page = (name: string, about: string, ...examples: [string, string][]) => ({ name, about, examples });
const D = linuxDocs({ pages: [page('ls', 'List directory contents.', ['List files one per line', 'ls -1']), page('rm', 'Remove files or directories.', ['Remove specific files', 'rm path/to/file']), page('git', 'Version control.', ['Stage all changes for a commit', 'git add --all']),
  page('git clean', 'Clean.', ['Reset everything the way it was in the latest commit', 'git reset --hard; git clean -f']), page('chmod', 'Change the access permissions of a file or directory.', ['Set rights', 'chmod 644 path/to/file']), page('scp', 'Secure copy.', ['Copy a local file', 'scp a b']),
  page('ssh', 'Secure Shell.', ['Connect to a remote server', 'ssh user@host']), page('wc', 'Count lines, words, and bytes.', ['Count all lines in a file', 'wc -l path/to/file']), page('xcowsay', 'Display a cute cow and message on your Linux desktop.', ['Display a cow', 'xcowsay hi']), page('cake', 'The processor for CakePHP.', ['Show help', 'cake --help'])] });

describe('commands by what they do', () => {
  it('the chat: the guide when Linux is said, your files first when it is not', async () => {
    const docs = async () => [{ path: 'C:/n.txt', name: 'n.txt', units: [{ where: 'Line 1', text: 'The port of Hamburg process takes 9 days.' }] }], src = { docs, attached: [], model: false, packs: async () => D };
    expect(JSON.stringify(await respond('how do I list files by size in linux?', src))).toContain('ls -lhS');
    expect(JSON.stringify(await respond('how long does the Hamburg port process take?', src))).toContain('9 days');
  });
});
describe('a guess has its limits', () => {
  it('a name no file has is not answered with someone else\'s line', async () => {
    const src = { docs: async () => ['The monthly payment is $310.00.', 'Amount due to Globex: $75.00', 'Lentil soup.', 'Acme was paid $20.00.'].map((text, i) => ({ path: `C:/${i}.txt`, name: `${i}.txt`, units: [{ where: 'Line 1', text }] })), attached: [], model: false };
    const r = await respond('how much did we pay Initech?', src);
    expect(JSON.stringify(r)).not.toMatch(/\$\d/); expect(r.kind === 'none' || (r.kind === 'answer' && /^I don't know/.test(r.text))).toBe(true);
    expect(JSON.stringify(await respond('how much did we pay Acme?', src))).toContain('$20.00');
  });
  it('a file of your folders named in full is summed up', async () => {
    const us = ['Employees receive 20 days of paid vacation each year.', 'Parking at the north gate costs $12 a day for employees.', 'Sick leave of employees needs a note after three days.'].map((text, i) => ({ where: `Page ${i + 1}`, page: i + 1, text }));
    const r = await respond('summarize the staff handbook', { docs: async () => [{ path: 'C:/Staff handbook.pdf', name: 'Staff handbook.pdf', units: us }, { path: 'C:/x.pdf', name: 'x.pdf', units: us }], attached: [], model: false });
    expect(r).toMatchObject({ kind: 'summary', path: 'C:/Staff handbook.pdf', file: 'Staff handbook.pdf' });
    expect(r.kind === 'summary' && r.at?.[0]).toBe('Page 1');
  });
  it('the file asked about answers, not one like it; asked of both, both are shown', async () => {
    const one = (name: string, text: string) => ({ path: `C:/${name}`, name, units: [{ where: 'Page 1', page: 1, text }] });
    const src = { docs: async () => [one('a.pdf', 'The office lease terminates on June 30, 2028.'), one('b.pdf', 'The car lease terminates on May 1, 2027.'), one('c.txt', 'Lentil soup.'), one('d.txt', 'Sara sends the budget.')], attached: [], model: false };
    const r = await respond('when does the office lease terminate?', src);
    expect(r).toMatchObject({ kind: 'answer', state: 'verified', text: 'The office lease terminates on June 30, 2028.' });
    expect(await respond('when does the lease terminate?', src)).toMatchObject({ state: 'contradictory' });
  });
  it('a question that only has a command\'s word in it is not about commands', async () => {
    expect((await respond('which port does the app use?', { docs: async () => [], attached: [], model: false, packs: async () => D })).kind).toBe('none');
  });
  it('a word no file has is said, and the line is not called verified', async () => {
    const src = { docs: async () => [{ path: 'C:/i.pdf', name: 'i.pdf', units: [{ where: 'Page 1', page: 1, text: 'Home insurance. The deductible is $500. Flood damage is not covered.' }] }, ...['Lentil soup.', 'The lease ends in June.', 'Sara sends the budget.', 'Parking is at the north gate.'].map((text, i) => ({ path: `C:/${i}.txt`, name: `${i}.txt`, units: [{ where: 'Line 1', text }] }))], attached: [], model: false };
    const r = await respond('is theft covered?', src);
    expect(r).toMatchObject({ kind: 'answer', state: 'closest' }); expect(JSON.stringify(r)).toContain('In none of your files: theft');
  });
  it.fails('MindBot, known wrong: one line of one file is said to disagree with itself', async () => {
    const src = { docs: async () => [{ path: 'C:/i.pdf', name: 'i.pdf', units: [{ where: 'Page 1', page: 1, text: 'Home insurance. The deductible is $500. Flood damage is not covered.' }] }, ...['Lentil soup.', 'The lease ends in June.', 'Sara sends the budget.', 'Parking is at the north gate.'].map((text, i) => ({ path: `C:/${i}.txt`, name: `${i}.txt`, units: [{ where: 'Line 1', text }] }))], attached: [], model: false };
    expect(await respond('is flood damage covered?', src)).toMatchObject({ state: 'verified' });
  });
  it('how long is answered with a length of time', async () => {
    const r = await respond('how long does the soup simmer?', { docs: async () => [{ path: 'C:/s.txt', name: 's.txt', units: [{ where: 'Line 1', text: 'Lentil soup for 4 people. Simmer the pot for 35 minutes. The soup costs $6.00.' }] }], attached: [], model: false });
    expect(r.kind === 'answer' && r.text).toContain('35 minutes');
  });
  it('a name is not read as a word three letters off', () => {
    const d = [{ path: 'a', name: 'a.txt', units: [{ where: 'x', text: 'Inspect the payment totals.' }] }];
    expect(retrieve(d, 'how much did we pay Initech?').fixed).toEqual([]);
    expect(retrieve(d, 'inspekt').fixed).toEqual([['inspekt', 'inspect']]);
  });
  it('a sentence near in meaning answers only with a word of the question in it', () => {
    const p = { path: 'a', name: 'a', where: 'Page 1', text: '', score: 1, covered: 0.3, sure: 0.3, hits: 1, exact: 1, line: 0.56 } as Passage;
    expect([answers(p), answers({ ...p, exact: 0 }), answers({ ...p, line: 0.4 })]).toEqual([true, false, false]);
  });
});
