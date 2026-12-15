// @vitest-environment happy-dom
// Check grammar with no model: Ask hands the selected text to MindBot's offline check (bot.grammar, MindBot 87adc12)
// in its worker; each mistake comes back with its fix and why, and the text with the sure fixes made.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine } from '../src/mindbot/engine';
import { remoteFrom } from '../src/mindbot/remote';

const engine = () => createEngine(remoteFrom({ docs: async () => [], attached: [], model: false }));

describe('Check grammar with no model (MindBot)', () => {
  it('finds then/than, its/it\'s, their/they\'re and a missing space after a comma, each with a fix and why', async () => {
    const { bot } = engine();
    const text = "This plan is better then the old one.Its a good plan,and their going to like it.";
    const r = await bot.grammar(text);
    const said = r.issues.map(i => `${i.said} -> ${i.fix ?? ''}`).join(' | ');
    expect(said).toContain('better then -> better than');
    expect(r.issues.some(i => i.said.trim() === 'Its' && i.fix?.trim() === "It's" && i.sure)).toBe(true);
    expect(said).toContain("their going -> they're going");
    for (const i of r.issues) { expect(i.why.length).toBeGreaterThan(0); expect(text.slice(i.at, i.at + i.len) === i.said || i.later).toBeTruthy(); }
    expect(r.fixed).toContain('better than');
    expect(r.fixed).toBe("This plan is better than the old one. It's a good plan, and they're going to like it.");
  });

  it('leaves right text alone, and never throws on empty text', async () => {
    const { bot } = engine();
    const ok = 'The rent is due on the first day of each month.';
    const r = await bot.grammar(ok);
    expect(r.issues).toEqual([]);
    expect(r.fixed).toBe(ok);
    expect((await bot.grammar('')).issues).toEqual([]);
  });

  it('Ask uses it when no model is chosen, and says it was checked on this PC by rules', () => {
    const ui = readFileSync('src/agent/chat-ui.ts', 'utf8');
    expect(ui).toMatch(/action === 'grammar' && at && !\(await import\('\.\.\/ai\/client'\)\)\.target\(\)/);
    expect(ui).toContain("Checked on this PC by rules, with no model. It can miss mistakes.");
    const worker = readFileSync('src/mindbot/worker.ts', 'utf8');
    expect(worker).toContain("m.type === 'grammar'");
    /* no mistakes: no Insert below or Copy of the same text; the header names the file as its tab does (letter.docx) */
    expect(ui).toContain("r.offline && !r.fixes?.length ? ''");
    expect(ui).toContain('name: shownName(doc)');
  });
});
