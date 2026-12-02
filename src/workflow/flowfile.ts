// A workflow as a file (Adeeb 2026-11-30), so it runs outside Workflow Studio: in the Terminal (flow), and from
// pdfbrick.exe flow FILE.flow.json, which has no access to the flows saved in the app. A flow file read back is
// checked: every step must be one of Workflow Studio's own, with plain settings; nothing in it is ever run as code.
import { STEPS, type Workflow, type Params } from './steps';

export const flowFileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'workflow'}.flow.json`;

export function flowToFile(f: Workflow): string {
  return JSON.stringify({ pdfbrick: 'workflow', v: 1, name: f.name, steps: f.steps }, null, 2) + '\n';
}

/** A flow file as a workflow; throws with a plain reason when it is not one. */
export function flowFromFile(text: string): Workflow {
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new Error('not a workflow file (it is not JSON)'); }
  const x = o as { pdfbrick?: unknown; v?: unknown; name?: unknown; steps?: unknown };
  if (!x || x.pdfbrick !== 'workflow' || !Array.isArray(x.steps)) throw new Error('not a PDFBrick workflow file');
  if (x.steps.length > 50) throw new Error('a workflow has at most 50 steps');
  if (!x.steps.length) throw new Error('the workflow has no steps: add one in Workflow Studio and export it again');
  const steps = x.steps.map((s: unknown, i: number) => {
    const st = s as { step?: unknown; params?: unknown };
    const def = STEPS.find(d => d.id === st?.step);
    if (!def) throw new Error(`step ${i + 1} is not a Workflow Studio step (${String(st?.step).slice(0, 40)})`);
    // its password is never saved, so a workflow file cannot carry it: refused here rather than at every file
    if (def.id === 'protect') throw new Error(`step ${i + 1} (${def.label}) cannot run from a workflow file: its password is never saved. Run this workflow in Workflow Studio`);
    const params: Params = { ...def.defaults };
    if (st.params && typeof st.params === 'object') for (const [k, v] of Object.entries(st.params as Record<string, unknown>)) {
      if (!(k in def.defaults)) continue;
      if (typeof v === 'string' ? v.length <= 2000 : typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean') params[k] = v as string | number | boolean;
    }
    // each setting must be one the step's own window offers: a choice from its list, a number within its limits
    for (const fd of def.fields(params)) {
      if (!('id' in fd) || !(fd.id in params)) continue;
      const v = params[fd.id], bad = (what: string) => new Error(`step ${i + 1} (${def.label}): ${fd.label} cannot be ${JSON.stringify(v)}; ${what}`);
      if (fd.k === 'select' && !fd.options.some(([o]) => o === String(v))) throw bad(`choose ${fd.options.map(([o]) => o).join(', ')}`);
      if ((fd.k === 'number' || fd.k === 'range') && (typeof v !== 'number' || (fd.min !== undefined && v < fd.min) || (fd.max !== undefined && v > fd.max))) throw bad(`it is a number${fd.min !== undefined ? ` from ${fd.min}` : ''}${fd.max !== undefined ? ` to ${fd.max}` : ''}`);
      if (fd.k === 'color' && !/^#[0-9a-f]{6}$/i.test(String(v))) throw bad('it is a colour like #E5484D');
      if (fd.k === 'check' && typeof v !== 'boolean') throw bad('it is true or false');
    }
    return { step: def.id, params };
  });
  return { id: 'file', name: typeof x.name === 'string' && x.name.trim() ? x.name.slice(0, 120) : 'Workflow', steps };
}

/** A PowerShell script beside the flow file: runs it on every PDF in a folder (results in Done, problems said). */
export function flowScript(f: Workflow): string {
  const file = flowFileName(f.name);
  return `# PDFBrick workflow "${f.name.replace(/[`"$]/g, '')}", exported ${new Date().toISOString().slice(0, 10)}.
# Runs it on every PDF in a folder. Keep ${file} beside this script.
#   .\\${file.replace(/\.flow\.json$/, '.ps1')} -In C:\\Scans -Out C:\\Scans\\Done
param([string]$In = '.', [string]$Out = '')
if (-not $Out) { $Out = Join-Path $In 'Done' }
$Out = $Out.TrimEnd('\\')
$exe = Join-Path $env:LOCALAPPDATA 'PDFBrick\\pdfbrick.exe'
if (-not (Test-Path $exe)) { $exe = 'pdfbrick' }
$flow = Join-Path $PSScriptRoot '${file.replace(/'/g, "''")}'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$failed = 0
foreach ($f in Get-ChildItem -Path $In -Filter *.pdf -File) {
  # -o ends with \\ to name a folder; written \\\\ before the closing quote, or Windows reads \\" as a quote in the path
  $p = Start-Process -FilePath $exe -ArgumentList @('flow', "\`"$flow\`"", "\`"$($f.FullName)\`"", '-o', "\`"$Out\\\\\`"") -Wait -PassThru -NoNewWindow
  if ($p.ExitCode -ne 0) { $failed++; Write-Warning "$($f.Name): PDFBrick ended with $($p.ExitCode)" }
}
if ($failed) { exit 1 }
`;
}
