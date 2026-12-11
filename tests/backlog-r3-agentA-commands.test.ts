// @vitest-environment happy-dom
// Round-3 backlog: the Linux guide skips the pack's boilerplate "Display help / version" lines (T70-3).
import { describe, expect, it } from 'vitest';
import { linuxDocs } from '../src/agent/packs';
import { commandsFor } from '../src/agent/commands';

describe('boilerplate lines of the Linux pack (T70-3)', () => {
  it('"Display version" and "Display help" are not offered as answers', () => {
    const D = linuxDocs({ pages: [{ name: 'xcowsay', about: 'Display a cute cow.', examples: [['Display version', 'xcowsay --version'], ['Display help', 'xcowsay --help'], ['Display a cow saying hello', 'xcowsay hello']] }] });
    expect(commandsFor('display the version of xcowsay', D).map(p => p.text).join('|')).not.toContain('--version');
    expect(commandsFor('xcowsay display help', D).map(p => p.text).join('|')).not.toContain('--help');
  });
});
