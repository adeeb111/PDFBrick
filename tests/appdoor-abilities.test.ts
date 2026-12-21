// AppDoor's abilities are the Terminal's catalog: a look reads (P0, no approval), a command that acts makes a new file
// (P2, a yes); the shell is never one of them. AppDoor's own validator accepts them.
import { it, expect } from 'vitest';
import { validateManifest } from 'mindbot/appdoor';
import { abilitiesOf, settingsFor } from '../src/ai/appdoor';

const catalog = [
  { name: 'info', group: 'shell', what: 'Facts of a PDF', needs: 'look' as const, inputs: [{ name: 'files', type: 'files' as const, positional: true, required: true }, { name: 'json', type: 'bool' as const }] },
  { name: 'compress', group: 'optimize', what: 'Compress: smaller files', needs: 'act' as const, outputs: ['files'], inputs: [{ name: 'files', type: 'files' as const, positional: true, required: true }, { name: 'level', type: 'choice' as const, choices: ['low', 'high'] }] },
];

it('each command is an ability at its level, and AppDoor accepts the list', () => {
  const m = abilitiesOf(catalog, '1.2.0') as { capabilities: { id: string; level: string; execution: { approval: string } }[] };
  expect(m.capabilities.map(c => [c.id, c.level, c.execution.approval])).toEqual([['info', 'P0', 'none'], ['compress', 'P2', 'yes_card']]);
  expect(validateManifest(m)).toBe(true);
});

it('Off, Look and Act as the door settings for agents on this PC', () => {
  expect(settingsFor('off')).toEqual({ on: false });
  expect(settingsFor('look')).toMatchObject({ on: true, max_level: 'P0' });
  expect(settingsFor('act')).toMatchObject({ on: true, max_level: 'P2' });
});
