// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';

// the first import of the workflow steps loads every tool they use: on a busy PC that alone can pass 5 s
describe('Add password step', { timeout: 30_000 }, () => {
  it('a password an earlier version saved is moved into memory and taken off disk', async () => {
    localStorage.setItem('pdfbrick.workflows', JSON.stringify([{ id: 'W1', name: 'Lock', steps: [{ step: 'protect', params: { pw: 'hunter2', print: true, copy: true } }] }]));
    const { loadFlows } = await import('../src/workflow/store');
    const { sessionPasswords } = await import('../src/workflow/steps');
    const flows = loadFlows();
    expect(flows[0].steps[0].params.pw).toBeUndefined();
    expect(localStorage.getItem('pdfbrick.workflows')).not.toContain('hunter2');
    expect(sessionPasswords.get('W1')).toBe('hunter2');
  });
  it('without a password this session the step stops with a clear reason', async () => {
    const { STEPS, sessionPasswords } = await import('../src/workflow/steps');
    sessionPasswords.clear();
    const d = STEPS.find(s => s.id === 'protect')!;
    await expect(d.run!(new Uint8Array(), d.defaults, { renderer: null as never, name: 'a.pdf', log: () => {}, flowId: 'W2' })).rejects.toThrow(/needs its password/);
  });
});
