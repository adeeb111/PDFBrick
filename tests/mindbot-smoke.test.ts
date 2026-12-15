// MindBot loads from its pinned build and answers a question from a file through PDFBrick's host.
import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/mindbot/engine';
import { remoteFrom, askFrom } from '../src/mindbot/remote';
import type { Sources } from '../src/agent/chat';

const src: Sources = { docs: async () => [{ path: 'C:/f/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'Page 1', page: 1, text: 'The monthly rent is $1,450, due on the first of each month.' }] }], attached: [], model: false };

describe('MindBot through PDFBrick', () => {
  it('answers from a file', async () => {
    const e = createEngine(remoteFrom(src));
    const t0 = performance.now();
    const { reply, why } = await e.respond(askFrom('what is the monthly rent?', src));
    console.log(JSON.stringify(reply).slice(0, 400), why.slice(0, 5), Math.round(performance.now() - t0), 'ms');
    expect(JSON.stringify(reply)).toContain('1,450');
  });
});
