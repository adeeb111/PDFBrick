import { it, expect, afterAll } from 'vitest';
import { useTable } from '../src/i18n/i18n';
import fr from '../src/i18n/fr.json';
import { parseSed, regexMatches } from '../src/terminal/parse';
import { tokenizer } from '../src/agent/meaning';
import { prepare } from '../src/web/source';

afterAll(() => useTable('en', {}));

it('error messages that reach a toast or the Terminal are in the chosen language', () => {
  useTable('fr', fr as unknown as Parameters<typeof useTable>[1]);
  expect(() => parseSed('x')).toThrow('Écrivez-le sous la forme s/old/new/');
  expect(() => parseSed('s/a/b/q')).toThrow('Seuls les indicateurs g et i');
  expect(() => regexMatches('nope', 'text')).toThrow('Écrivez le motif entre des barres obliques');
  expect(() => tokenizer({ model: { type: 'BPE' } })).toThrow('Ce modèle de sens');
  expect(() => prepare('<html><frameset></frameset></html>')).toThrow('Cette page a des cadres');
});
