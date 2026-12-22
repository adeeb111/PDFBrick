// A workflow an AI app asks to run (pdfbrick mcp, run_workflow) is put to the person first, in PDFBrick's own window:
// its name and its steps in plain words. How many files there are and where the results go is added by the program itself
// (cli.rs flow_ask), which does nothing with the files until the answer is yes.
import type { BrickStep } from '../bricks/types';
import { brick } from '../bricks/registry';
import { STEPS } from '../workflow/steps';
import { t } from '../i18n/i18n';

/** Text out of the workflow's file, quoted: one line, cut, and with no quotation mark of its own, so it cannot end its
 *  quotation and go on as PDFBrick's words. */
export const quoted = (s: string, most = 40) => {
  const x = s.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/["\u00ab\u00bb\u2018-\u201f\u2039\u203a\u300c-\u300f\uff02]/g, "'").replace(/\s+/g, ' ').trim(), l = [...x];
  return `“${l.length > most ? `${l.slice(0, most).join('')}…` : x}”`;
};
/** The steps as the window names them, each with the settings that are not the usual ones. */
export function stepsSaid(steps: BrickStep[]): string[] {
  return steps.map(s => {
    const b = brick(s.brick) ?? STEPS.find(x => x.id === s.brick); if (!b) return quoted(s.brick);
    const set: string[] = [];
    for (const f of b.fields({ ...b.defaults, ...s.params })) {
      if (f.k === 'note' || !(f.id in s.params)) continue;
      const v = s.params[f.id], words = f.k === 'text' || f.k === 'pages';
      if (words ? !String(v).trim() : String(v) === String(b.defaults[f.id] ?? '')) continue;
      set.push(`${t(f.label)}: ${f.k === 'select' ? t(f.options.find(([x]) => x === String(v))?.[1] ?? '') || quoted(String(v)) : f.k === 'check' ? (v ? 'yes' : 'no') : typeof v === 'number' ? v : quoted(String(v))}`);
    }
    if (s.only?.length) set.push(`only ${s.only.join(', ')} files`);
    return `${t(b.label)}${set.length ? ` (${set.join('; ')})` : ''}`;
  });
}
/** 'no': the person said no. 'silent': nobody answered. Anything that goes wrong is a no. */
export async function askPerson(name: string, steps: BrickStep[]): Promise<'yes' | 'no' | 'silent'> {
  await import('../bricks/builders');
  const { invoke } = await import('@tauri-apps/api/core');
  const a = await invoke<string>('flow_ask', { name: quoted(name, 60), steps: stepsSaid(steps) });
  return a === 'yes' || a === 'silent' ? a : 'no';
}
