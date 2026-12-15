// @vitest-environment happy-dom
// Ask Academy, open set: 200 questions in 10 kinds (see academy.ts). Each kind's score may not fall below its floor;
// raise a floor when Ask gets better, so it cannot slip back.
import { it, expect } from 'vitest';
import { cases, run, KINDS } from './academy';

it('Ask Academy: open set', async () => {
  const { score, failed } = await run(cases(1, 'A'));
  process.stderr.write(`\nAsk Academy (open)\n${KINDS.map(k => `  ${k.padEnd(13)} ${String(score[k]).padStart(2)}/20`).join('\n')}\n  total ${Object.values(score).reduce((a, b) => a + b, 0)}/200\n`);
  for (const f of failed) process.stderr.write(`  × ${f.kind}: ${f.q} → ${f.got}\n`);
  for (const k of KINDS) expect(score[k], k).toBe(20);
}, 120_000);
