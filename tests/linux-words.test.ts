// What the Linux app says where the Windows app speaks of Windows (src/tools/about-words.ts, src/library/shelf.ts).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { hereDrawing, hereText, hereWords } from '../src/tools/about-words';
import { nameProblem } from '../src/library/shelf';
import { HOW } from '../src/tools/how';
import { LEARN } from '../src/tools/learn';
import { partsOf } from '../scripts/knows.mjs';

const g = globalThis as { __PDFBRICK_LINUX__?: boolean };
/* the program, not the kind of file ("Office files", "Windows-1252") */
const WRONG = /\bWindows\b(?!-1252)|\bExplorer\b|\bMicrosoft Office\b|\b(need|needs|With|Without|in) Office\b|\bOffice (or|first|works|makes|program|does)\b|LibreOffice (or|,) LibreOffice/;

describe('on Linux', () => {
  beforeEach(() => { g.__PDFBRICK_LINUX__ = true; }); afterEach(() => { delete g.__PDFBRICK_LINUX__; });
  it('no card names Windows or Microsoft Office as the program used', () => {
    for (const [id, h] of Object.entries(HOW)) {
      const said = [h.q, h.note ?? '', ...h.figs.flatMap(f => [hereDrawing(f[0]).replace(/<[^>]*>/g, '\n'), f[1]]), hereDrawing(h.steps).replace(/<[^>]*>/g, '\n'), ...(h.more ?? []).flat(), ...h.run.map(r => r[1]), ...h.fail.flat()].map(hereWords);
      for (const s of said) expect(s, id).not.toMatch(WRONG);
    }
    for (const [id, l] of Object.entries(LEARN)) for (const s of [...l.steps.flat(), ...l.method, l.expect].map(hereWords)) expect(s, id).not.toMatch(WRONG);
  });
  it('the documents Ask answers from keep what is true and leave out what is only of Windows', () => {
    const all = partsOf(readFileSync('HOW-TO-USE.md', 'utf8')).map(([h, x]) => [hereWords(h), hereText(x)]);
    for (const [h, x] of all) { expect(`${h}\n${x}`).not.toMatch(/\bWindows\b(?!-)|\.exe\b/); }
    expect(all.filter(([, x]) => x.trim()).length).toBeGreaterThan(all.length * 0.9);
  });
  it('what a screen reader reads of a drawing names no Office either', () => {
    for (const [id, h] of Object.entries(HOW)) for (const svg of [...h.figs.map(f => f[0]), h.steps]) for (const [, s] of hereDrawing(svg).matchAll(/aria-label="([^"]*)"/g)) expect(s, id).not.toMatch(WRONG);
  });
  it('Ask offers no scanner, and says how a tool is run, the system it needs and what 1.4 brings here', () => {
    const say = (f: string) => partsOf(readFileSync(f, 'utf8'), f === 'CHANGELOG.md').map(([, x]) => hereText(x)).join('\n'), how = say('HOW-TO-USE.md');
    expect(how).not.toMatch(/No Office on the PC\?\s*$/m); expect(how).toContain('pdfbrick run TOOL in.pdf runs a tool with no window'); expect(how).toMatch(/Scan Studio[^\n]*Phone or pictures to PDF$/m);
    expect(how).toContain('pdfbrick --markdown FILE'); expect(say('CHANGELOG.md')).toMatch(/- Anything to Markdown[^\n]*: in Tools and with pdfbrick --markdown\.$/m);
    expect(say('docs/THEORY-OF-EVERYTHING.md')).toContain('AppImage needs no installing'); expect(say('README.md')).toContain('The Linux app is a beta');
  });
  it('a file can have any name Linux takes', () => {
    for (const ok of ['CON.pdf', 'a:b?.pdf', '"x" <1>.pdf']) expect(nameProblem(ok, '.pdf'), ok).toBeNull();
    for (const [bad, why] of [['a/b.pdf', 'letters'], ['a\0b.pdf', 'letters'], ['.x.pdf', 'dots'], ['x.txt', 'ending'], ['', 'length']]) expect(nameProblem(bad, '.pdf'), bad).toBe(why);
  });
});
it('elsewhere every word stays as it was', () => {
  expect(hereWords('Windows + Shift + S, then Ctrl+V here.')).toBe('Windows + Shift + S, then Ctrl+V here.');
  expect(hereDrawing(HOW['office-to-pdf'].steps)).toBe(HOW['office-to-pdf'].steps);
  expect([nameProblem('CON.pdf', '.pdf'), nameProblem('a:b.pdf', '.pdf'), nameProblem('a.', '')]).toEqual(['reserved', 'letters', 'dots']);
});
