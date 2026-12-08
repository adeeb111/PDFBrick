// @vitest-environment happy-dom
// Ask Academy, sealed set: another seed and other wordings of the same 200 kinds of question. Only run and scored:
// never change Ask to pass one of these. If this set falls while the open set holds, Ask was fitted to the open set.
import { it, expect } from 'vitest';
import { cases, run, KINDS } from './academy';

/* the score when the set was first run, before any change was made for it; it may rise, never fall */
const FLOOR = 126;

it('Ask Academy: sealed set', async () => {
  const { score } = await run(cases(9001, 'B'));
  const total = Object.values(score).reduce((a, b) => a + b, 0);
  process.stderr.write(`\nAsk Academy (sealed)\n${KINDS.map(k => `  ${k.padEnd(13)} ${String(score[k]).padStart(2)}/20`).join('\n')}\n  total ${total}/200\n`);
  expect(total).toBeGreaterThanOrEqual(FLOOR);
}, 120_000);
