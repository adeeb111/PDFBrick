// @vitest-environment happy-dom
// Every Terminal command with help is a feature in the catalog (with what it needs), or named as not one: a new command
// can't be left out of what Ask's planner and AI agents (AppDoor's abilities and shell) can use without this failing.
import { it, expect } from 'vitest';

it('every command is in the catalog or named as not a feature', async () => {
  const T = await import('../src/terminal/terminal');
  const left = T.commandList().filter(c => !c.needs && !T.NOT_FEATURES.has(c.name)).map(c => c.name);
  expect(left).toEqual([]);
  const names = T.commandList().filter(c => c.needs).map(c => c.name);
  for (const n of ['kept', 'restore', 'verify', 'sender', 'coverage', 'flow', 'search', 'text', 'compare', 'versions']) expect(names).toContain(n);
  expect(T.commandList().find(c => c.name === 'restore')).toMatchObject({ needs: 'act', window: true });
  expect(T.commandList().find(c => c.name === 'kept')).toMatchObject({ needs: 'look', window: false });
});
