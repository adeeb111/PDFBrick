// @vitest-environment happy-dom
/* A brick in Workflow Studio and the tool it stands for offer the same choices, in the same words (1.3, item 5). */
import { it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { STEPS } from '../src/workflow/steps';

const tools = JSON.parse(readFileSync('geo/agent-tools.json', 'utf8')) as { id: string; settings: { flag: string; choices?: { value: string; label: string }[] }[] | null }[];
it.each([['rotate', 'by', 'rotate', 'deg'], ['watermark', 'layout', 'watermark', 'layout'], ['compress', 'level', 'compress', 'level'], ['blank', 'where', 'add-blank', 'where'], ['booklet', 'paper', 'booklet', 'paper'], ['paper', 'paper', 'scale-pages', 'paper'], ['numbers', 'pos', 'page-numbers', 'pos'], ['stamp', 'spot', 'stamp', 'spot']])('%s %s', (step, field, tool, flag) => {
  const s = STEPS.find(x => x.id === step)!, f = s.fields(s.defaults).find(x => x.k !== 'note' && x.id === field) as { options: [string, string][] };
  const c = tools.find(x => x.id === tool)!.settings!.find(x => x.flag === `--${flag}`)!.choices!;
  expect(f.options).toEqual(c.map(x => [x.value, x.label]));
  expect(f.options.map(o => o[0])).toContain(String(s.defaults[field]));
});
