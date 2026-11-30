// Where workflows are kept on this computer: their steps and settings, never a password (sessionPasswords).
import { toast } from '../app/dom';
import { EXAMPLES, sessionPasswords, type Workflow } from './steps';

const KEY = 'pdfbrick.workflows';
// ready-made workflows added in a later version are offered once (appended); one the person deleted stays deleted
const OFFERED = 'pdfbrick.workflows.offered';
/** The saved workflows (with any new ready-made ones offered once). */
export const loadFlows = (): Workflow[] => load();
export const load = (): Workflow[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    // a password an earlier version saved with a workflow is moved into memory for this session and taken off disk
    if (Array.isArray(v) && v.some((f: Workflow) => f.steps?.some(st => st.params && 'pw' in st.params))) {
      for (const f of v as Workflow[]) for (const st of f.steps ?? []) if (st.params && 'pw' in st.params) { if (st.params.pw) sessionPasswords.set(f.id, String(st.params.pw)); delete st.params.pw; }
      try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* moved next time */ }
    }
    if (!Array.isArray(v)) { localStorage.setItem(OFFERED, JSON.stringify(EXAMPLES.map(e => e.id))); return structuredClone(EXAMPLES); }
    const offered: string[] = JSON.parse(localStorage.getItem(OFFERED) || '["ex-share","ex-archive","ex-confidential"]');
    const fresh = EXAMPLES.filter(e => !offered.includes(e.id) && !v.some((w: Workflow) => w.id === e.id));
    if (fresh.length) localStorage.setItem(OFFERED, JSON.stringify([...offered, ...fresh.map(e => e.id)]));
    return [...v, ...structuredClone(fresh)];
  } catch { return structuredClone(EXAMPLES); }
};
/** Saved without any password: an Add password step's password lives only in memory (sessionPasswords). */
export const save = (w: Workflow[]) => { try { localStorage.setItem(KEY, JSON.stringify(w.map(f => ({ ...f, steps: f.steps.map(s => { const { pw: _pw, ...rest } = s.params; return { ...s, params: rest }; }) })))); } catch { toast('Workflows could not be saved on this computer.', 'bad'); } };

