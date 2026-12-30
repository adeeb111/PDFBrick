// Where workflows are kept on this computer: their steps and settings, never a password (sessionPasswords).
import { toast } from '../app/dom';
import { examples, sessionPasswords, sessionSigners, STEPS, type Workflow, type WorkStep } from './steps';
import { t } from '../i18n/i18n';

const KEY = 'pdfbrick.workflows';
// ready-made workflows added in a later version are offered once (appended); one the person deleted stays deleted
const OFFERED = 'pdfbrick.workflows.offered';
/** 2: PDFs are made by a brick of their own (1.0 made every file a PDF before the first step, without saying so). */
const MADE = 'pdfbrick.workflows.v';

const put = (k: string, v: unknown) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } };
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A saved workflow as Studio can show it: what is damaged in it is left out, the rest stays. Null when none is left. */
function mended(w: unknown): Workflow | null {
  if (!plain(w) || typeof w.id !== 'string' || !w.id || !Array.isArray(w.steps)) return null;
  const steps = (w.steps as unknown[]).filter((s): s is WorkStep => plain(s) && typeof s.step === 'string').map(s => ({ ...s, params: plain(s.params) ? s.params as WorkStep['params'] : {}, only: Array.isArray(s.only) && s.only.length ? s.only : undefined }));
  return { ...w, id: w.id, name: typeof w.name === 'string' && w.name ? w.name : t('Workflow'), steps } as Workflow;
}
/** A workflow of 1.0 (PDF steps only) with the brick that makes its files PDFs. */
const fromOne = (f: Workflow): Workflow => (f.steps.length && f.steps[0].step !== 'merge' && f.steps.every(s => STEPS.some(d => d.id === s.step)) ? { ...f, steps: [{ step: 'topdf', params: {} }, ...f.steps] } : f);

/** The saved workflows (with any new ready-made ones offered once). */
export function loadFlows(): Workflow[] {
  const raw = localStorage.getItem(KEY);
  let v: unknown = null;
  // a list that cannot be read is put aside, not written over by the next save
  try { v = JSON.parse(raw || 'null'); } catch { put(`${KEY}.damaged`, raw!); }
  if (!Array.isArray(v)) { put(OFFERED, examples().map(e => e.id)); put(MADE, '2'); return examples(); }
  let flows = v.map(mended).filter(f => f !== null), changed = flows.length !== v.length;
  // a password an earlier version saved with a workflow is moved into memory for this session and taken off disk
  for (const f of flows) for (const st of f.steps) if ('pw' in st.params) { if (st.params.pw) sessionPasswords.set(f.id, String(st.params.pw)); st.params = { ...st.params }; delete st.params.pw; changed = true; }
  if (localStorage.getItem(MADE) !== '2') { flows = flows.map(fromOne); changed = put(MADE, '2') || changed; }
  let offered: unknown;
  try { offered = JSON.parse(localStorage.getItem(OFFERED) || 'null'); } catch { offered = null; }
  const known = Array.isArray(offered) ? offered as string[] : ['ex-share', 'ex-archive', 'ex-confidential'];
  const fresh = examples().filter(e => !known.includes(e.id) && !flows.some(w => w.id === e.id));
  if (fresh.length) { put(OFFERED, [...known, ...fresh.map(e => e.id)]); flows = [...flows, ...fresh]; changed = true; }
  if (changed) put(KEY, flows);
  return flows;
}
/** For Settings ▸ Clear: the workflows with all that is kept beside them, and what was typed for them in this session. */
export function clearFlows() {
  for (const k of [KEY, OFFERED, MADE, `${KEY}.damaged`]) localStorage.removeItem(k);
  sessionPasswords.clear(); sessionSigners.clear();
}
/** Saved without any password: an Add password step's password lives only in memory (sessionPasswords). */
export function save(w: Workflow[]) {
  if (!put(KEY, w.map(f => ({ ...f, steps: f.steps.map(s => { const { pw: _pw, ...params } = s.params; return { ...s, params }; }) })))) toast(t('Workflows could not be saved on this computer.'), 'bad');
}
