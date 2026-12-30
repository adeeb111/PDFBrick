// The workflow files 1.0 saved (NAME.flow.json), still run by the Terminal (flow) and pdfbrick flow. New files are
// .brickflow (bricks/flowfile.ts). Read back with the same checks: every step must be one of Workflow Studio's own, with
// settings its window offers; nothing in the file is ever run as code.
import { SECRET, STEPS, type Workflow } from './steps';
import { brick, checkParams } from '../bricks/registry';
import { plainText } from '../bricks/flowfile';
import { t } from '../i18n/i18n';

/** A flow file as a workflow; throws with a plain reason when it is not one. */
export function flowFromFile(text: string): Workflow {
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new Error(t('not a workflow file (it is not JSON)')); }
  const x = o as { pdfbrick?: unknown; v?: unknown; name?: unknown; steps?: unknown };
  if (x?.pdfbrick === 'brickflow' || x?.pdfbrick === 'brickmodule') throw new Error(t('this is a .brickflow file: run it with pdfbrick run'));
  if (!x || x.pdfbrick !== 'workflow' || !Array.isArray(x.steps)) throw new Error(t('not a PDFBrick workflow file'));
  if (x.v !== undefined && x.v !== 1) throw new Error(t('this workflow was made by a newer PDFBrick: update PDFBrick to run it'));
  if (x.name !== undefined && typeof x.name !== 'string') throw new Error(t('the flow\'s name is not text'));
  if (x.steps.length > 50) throw new Error(t('a workflow has at most {n} steps', { n: 50 }));
  if (!x.steps.length) throw new Error(t('the workflow has no steps: add one in Workflow Studio and save it again'));
  const steps = x.steps.map((s: unknown, i: number) => {
    const st = s as { step?: unknown; params?: unknown } | null, where = t('step {n}', { n: i + 1 });
    const def = STEPS.find(d => d.id === st?.step);
    if (!def) throw new Error(t('{where} is not a Workflow Studio step ({name})', { where, name: String(st?.step).slice(0, 40) }));
    // its password is never saved, so a workflow file cannot carry it: refused here rather than at every file
    if (def.id === 'sign-cert') throw new Error(t('{where} ({step}) cannot run from a workflow file: your certificate is never saved. Run this workflow in Workflow Studio', { where, step: t(def.label) }));
    if (SECRET.has(def.id)) throw new Error(t('{where} ({step}) cannot run from a workflow file: its password is never saved. Run this workflow in Workflow Studio', { where, step: t(def.label) }));
    return { step: def.id, params: checkParams(brick(def.id) ?? { ...def, takes: [], mode: 'all', run: async () => [] }, st!.params, where) };
  });
  return { id: 'file', name: plainText((x.name as string | undefined) ?? '') || t('Workflow'), steps };
}
