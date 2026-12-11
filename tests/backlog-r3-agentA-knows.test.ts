// @vitest-environment happy-dom
// Round-3 backlog: questions about PDFBrick's own code, version, tools and Sheets functions (src/agent/app-knows.ts).
import { describe, expect, it, vi } from 'vitest';
import { aboutApp, askApp, type Knows } from '../src/agent/app-knows';

vi.hoisted(() => { (globalThis as { Worker?: unknown }).Worker ??= class { postMessage() { /* nothing */ } terminate() { /* nothing */ } addEventListener() { /* nothing */ } }; });
const k: Knows = { docs: [], commands: [], packages: [], code: [
  { path: 'src/agent/calc.ts', about: 'Sums in the chat.', has: [['formulaOf', 'The formula a message asks for'], ['Calc', 'The formula engine'], ['RAM_BUDGET', 'Memory kept for files'], ['stem', 'A word cut to its stem']], uses: [] },
] };

describe('names of the code that start a code lookup', () => {
  it('a class, a constant, a path without src/ and a name with brackets (T69-7, T70-4, T70-5, T72-11)', async () => {
    for (const q of ['where is the Calc class defined', 'where is RAM_BUDGET defined', 'where is agent/calc.ts defined', 'where is stem() defined']) expect(aboutApp(q), q).toBe(true);
    expect((await askApp('where is the Calc class defined', k))?.text).toContain('Calc is in src/agent/calc.ts');
    expect((await askApp('where is RAM_BUDGET defined', k))?.text).toContain('RAM_BUDGET is in src/agent/calc.ts');
    expect((await askApp('where is agent/calc.ts defined', k))?.text).toContain('src/agent/calc.ts: Sums in the chat.');
    expect((await askApp('where is stem() defined', k))?.text).toContain('stem is in src/agent/calc.ts');
  });
  it('a bare word of one of your files is still not about the code', () => {
    for (const q of ['where is overtime defined', 'what is the main function of the contract', 'what type of contract is it', 'is this a class action']) expect(aboutApp(q), q).toBe(false);
  });
});

describe('sure answers of the app\'s own', () => {
  it('"what is the version?" (T68-2)', async () => {
    expect(aboutApp('what is the version?')).toBe(true);
    expect((await askApp("what's the version?", k))?.text).toMatch(/^This is PDFBrick /);
    expect(aboutApp('what is the version of the contract?')).toBe(false);
  });
  it('"how many tools are available" counts the tools (T68-1)', async () => {
    expect((await askApp('how many tools are available', k))?.text).toMatch(/^PDFBrick has \d+ tools:/);
  });
  it('two-letter Sheets functions (T70-6)', async () => {
    expect((await askApp('does Sheets have IF?', k))?.text).toMatch(/^Yes, Sheets has IF: =IF\(/);
    expect((await askApp('does Sheets have PI and OR?', k))?.text).toContain('Yes, Sheets has OR');
  });
});
