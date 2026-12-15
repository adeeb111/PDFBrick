// @vitest-environment happy-dom
// R5C-12: a damaged value in Ask's stored memory (null in its day state, null or numbers among its cards) made the
// start screen's greeting and every card look-up throw. Damaged values now read as nothing.
import { describe, it, expect, beforeEach } from 'vitest';
import { opener, addr, lastKey } from '../src/agent/talk';
import { lifeGet, lifeSet, talkOn } from '../src/agent/voice';

describe("Ask's memory with damaged values (R5C-12)", () => {
  beforeEach(() => localStorage.clear());

  it('the day state stored as null, a list or a number still gives a greeting', () => {
    for (const bad of ['null', '[1,2]', '7', '"x"']) {
      localStorage.setItem('pdfbrick.ask.talk', bad);
      expect(() => opener(new Date(2026, 11, 12, 9))).not.toThrow();
      expect(() => lastKey()).not.toThrow();
    }
  });

  it('cards that are not cards are left out, and the rest still work', () => {
    localStorage.setItem('pdfbrick.agent.life', JSON.stringify([null, 1, 'x', {}, { q: 7 }, { q: 'name', a: 'Sam', at: 1 }]));
    expect(lifeGet('name')?.a).toBe('Sam');
    expect(addr()).toBe('Sam');
    expect(talkOn()).toBe(true);
    expect(() => opener(new Date(2026, 11, 12, 9))).not.toThrow();
    /* a new card keeps the good ones and drops the damaged ones */
    expect(lifeSet('talk', 'off')).toBe(true);
    expect(talkOn()).toBe(false);
    const kept = JSON.parse(localStorage.getItem('pdfbrick.agent.life')!) as { q: string }[];
    expect(kept.map(c => c.q).sort()).toEqual(['name', 'talk']);
  });
});
