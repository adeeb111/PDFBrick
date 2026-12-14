// A line with no sentence ends (a notebook's JSON, a minified script) once froze Ask for minutes when it was unmuted:
// the regex that splits a text into sentences (facts.ts piecesOf) tried every way of sharing a run of letters between
// two repeats, and the learner read every piece of every file ahead of questions (find.ts warmFacts).
import { describe, expect, it } from 'vitest';
import { factsIn } from '../src/agent/facts';
import { warmFacts } from '../src/agent/find';

const json = (n: number) => '{"cells":[' + Array.from({ length: n }, (_, i) => `{"id":"c${i}","source":["x = np.array([1, 2, 3])\\n","print(x.mean())"],"meta":{"n.k":${i}}}`).join(',') + ']}';

describe('a long line with no sentence ends', () => {
  it('is read for facts in a moment, not minutes', () => {
    /* (a run with no space or sentence end, then a dot that ends no sentence: the old regex took minutes on 4,000 characters) */
    for (const text of ['abc'.repeat(1300) + '.Z', json(60)]) {
      const t = performance.now();
      factsIn(text);
      expect(performance.now() - t).toBeLessThan(1000);
    }
  }, 10_000);

  it('still finds the facts of ordinary text', () => {
    const f = factsIn('Monthly rent: $1,450. The deposit is $500.\nThe lease ends June 30, 2028.');
    expect(f.map(x => [x.field, x.raw])).toEqual(expect.arrayContaining([['monthly rent', '$1,450'], ['deposit', '$500']]));
  });

  it('is not read ahead of a question, and the reading pauses often', async () => {
    const big = { path: 'C:/code/lab.ipynb', name: 'lab.ipynb', modified: 1, units: [{ where: 'Page 1', page: 1, text: json(4000) }] };
    const t = performance.now();
    await warmFacts([big], async () => undefined);
    expect(performance.now() - t).toBeLessThan(5000);
  });
});
