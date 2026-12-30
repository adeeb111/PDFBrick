// @vitest-environment happy-dom
// Tools without their window (terminal/unattended.ts): flags read as a person types them, and a window's settings
// written back as the command that does the same.
import { describe, it, expect, vi } from 'vitest';
// the PDF engine starts a worker when the app state loads; a stand-in is enough here
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { parseFlags, commandFor, describe as describeFields } from '../src/terminal/unattended';
import type { Field } from '../src/app/form';

describe('flags', () => {
  it('reads --key value, --key=value, --flag and --no-flag, and keeps the other words in order', () => {
    const { flags, rest } = parseFlags(['a.pdf', '--level', 'high', '--pages=1-3', '--yes', '--no-links', 'b.pdf']);
    expect(Object.fromEntries(flags)).toEqual({ level: 'high', pages: '1-3', yes: 'true', links: 'false' });
    expect(rest).toEqual(['a.pdf', 'b.pdf']);
  });
  it('a flag followed by another flag has no value', () => {
    expect(Object.fromEntries(parseFlags(['--yes', '--level', 'low']).flags)).toEqual({ yes: 'true', level: 'low' });
  });
});

const FIELDS: Field[] = [
  { k: 'select', id: 'level', label: 'How much', value: 'medium', options: [['low', 'Light'], ['medium', 'Recommended'], ['high', 'Strong']] },
  { k: 'check', id: 'links', label: 'Keep links', value: true },
  { k: 'text', id: 'text', label: 'Text', value: '' },
  { k: 'pages', id: 'pages', label: 'Pages', value: '', total: 10 },
  { k: 'note', text: 'A note.' },
];

describe('the command a window did', () => {
  it('lists only the settings that differ from the defaults, quoted when they need it', () => {
    expect(commandFor('compress', FIELDS, { level: 'medium', links: true, text: '', pages: '' })).toBe('compress');
    expect(commandFor('compress', FIELDS, { level: 'high', links: false, text: 'Top secret', pages: '1-3' })).toBe("compress --level high --no-links --text 'Top secret' --pages 1-3");
    expect(commandFor('x', FIELDS, { level: 'medium', links: true, text: "it's", pages: '' })).toBe("x --text 'it'\\''s'");
  });
  it('help lists each setting with its flags, choices and default', () => {
    const lines = describeFields(FIELDS).join('\n');
    expect(lines).toContain('--level, --how-much');
    expect(lines).toContain('low (Light) | medium (Recommended) | high (Strong) [medium]');
    expect(lines).toContain('--links, --keep-links');
    expect(lines).not.toContain('A note.');
  });
});

it('a password typed in a window is in no command: not on the screen, not in a recorded script', () => {
  const lock = [{ k: 'text', id: 'user', label: 'Password', value: '', password: true }, { k: 'text', id: 'owner', label: 'Other', value: '', password: true }, { k: 'check', id: 'print', label: 'Print', value: true }] as never;
  const said = commandFor('protect', lock, { user: 'hunter2', owner: '', print: false });
  expect(said).not.toContain('hunter2');
  expect(said).toBe('protect --no-print # type the password yourself: --user');
  expect(commandFor('protect', lock, { user: '', owner: '', print: true })).toBe('protect');
});
