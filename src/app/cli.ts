// pdfbrick.exe run TOOL in.pdf … -o out.pdf (Adeeb 2026-11-30): the page side of a run with no window. The desktop
// app (src-tauri/src/cli.rs) keeps the paths that were typed and hands over only the files' bytes (cli_input); it
// writes the results only where -o said, or beside the input, never over a file (cli_output). The tool runs exactly as
// in the Terminal (terminal/unattended.ts), and what it says is printed in the console when the run ends (cli_done).
import { controller } from './state';
import { TOOLS, toolById, findTools } from '../tools/registry';

export interface CliJob {
  /** 'run' a tool, list the 'tools', show a tool's settings ('help'), or 'check' files against conditions */
  mode: 'run' | 'tools' | 'help' | 'check' | 'flow';
  tool: string;
  /** the tool's own flags as typed (--level high, --yes…) */
  flags: string[];
  /** the input files' names (their bytes come from cli_input), and the --with files' names */
  inputs: string[];
  withs: string[];
}

const invoke = async <T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return headers ? invoke<T>(cmd, args as Uint8Array, { headers }) : invoke<T>(cmd, args as Record<string, unknown>);
};
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function runCli(job: CliJob) {
  let out = '', err = '', code = 0;
  const say = (s: string) => { out += `${s}\n`; }, warn = (s: string) => { err += `${s}\n`; };
  try {
    const U = await import('../terminal/unattended');
    const read = async (kind: 'in' | 'with', i: number, name: string) => ({ name, bytes: new Uint8Array(await invoke<ArrayBuffer>('cli_input', { kind, index: i })) });
    if (job.mode === 'tools' && job.flags.includes('--json')) {
      const { toolSchemas } = await import('../terminal/toolcmds');
      for (const line of await toolSchemas(null)) say(line);
    } else if (job.mode === 'check') {
      const C = await import('../terminal/check'), { renderer } = await import('./state');
      const { want, json } = C.readConditions(job.flags);
      if (!job.inputs.length) throw new Error('name the files to check, for example pdfbrick check invoice.pdf --pages 3');
      for (let i = 0; i < job.inputs.length; i++) {
        const f = await read('in', i, job.inputs[i]), r = await C.checkPdf(f.bytes, want, renderer);
        if (r.some(x => !x.ok)) code = Math.max(code, 1);
        say(json ? JSON.stringify({ file: f.name, passed: r.filter(x => x.ok).length, total: r.length, results: r }) : C.report(f.name, r).trimEnd());
      }
    } else if (job.mode === 'flow') {
      // the flow file is the first --with file; the inputs run through it together, as in Workflow Studio
      const { flowFromFile } = await import('../workflow/flowfile'), { runSteps } = await import('../workflow/studio');
      const flow = flowFromFile(new TextDecoder().decode((await read('with', 0, job.withs[0])).bytes));
      if (!job.inputs.length) throw new Error('name the files to run it on');
      const inputs = await Promise.all(job.inputs.map((n, i) => read('in', i, n)));
      const made = await runSteps(flow, inputs, s => say(s));
      if (!made.length) { warn('the workflow made nothing'); code = 1; }
      for (const f of made) say(`wrote ${await invoke<string>('cli_output', f.bytes, { 'x-name': encodeURIComponent(f.name), 'x-index': '0' })}`);
    } else if (job.mode === 'tools') {
      // the ones that run here first; the windows to work in after them
      for (const t of [...TOOLS.filter(x => x.load && !U.INTERACTIVE.has(x.id)), ...TOOLS.filter(x => x.load && U.INTERACTIVE.has(x.id))]) say(`  ${t.id.padEnd(22)}${t.label}${U.INTERACTIVE.has(t.id) ? '  (a window in the app; not for scripts)' : ''}`);
      say('Run one: pdfbrick run TOOL FILE.pdf [--setting value] [-o OUT]. Its settings: pdfbrick run TOOL --help');
    } else {
      const def = toolById(job.tool) ?? findTools(job.tool)[0];
      if (!def?.load) throw new Error(`no tool called ${job.tool} (pdfbrick tools lists them)`);
      if (job.mode === 'help') {
        say(`${def.label}\npdfbrick run ${def.id} FILE.pdf [settings] [-o OUT] [--with FILE] [--yes]`);
        if (U.INTERACTIVE.has(def.id)) say('  a window to work in, in the app; it does not run from the command line');
        else {
          // the settings are found by starting the tool on a file: the one given, or a blank page
          let id: string | null = null;
          if (def.needsDocument) {
            const f = job.inputs.length ? await read('in', 0, job.inputs[0]) : { name: 'blank.pdf', bytes: await blank() };
            id = await controller.open(f.name, f.bytes);
          }
          const forms = await U.settingsOf(def.id, id);
          say(forms.length ? `settings:\n${forms.flatMap(U.describe).join('\n')}` : '  no settings: it runs as it is');
        }
      } else {
        if (U.INTERACTIVE.has(def.id)) throw new Error(`${def.label} is a window to work in; open it in the app`);
        const { flags } = U.parseFlags(job.flags);
        const json = flags.get('json') === 'true'; flags.delete('json');
        const extra = await Promise.all(job.withs.map((n, i) => read('with', i, n)));
        const targets: (string | null)[] = job.inputs.length ? job.inputs : def.needsDocument ? [] : [null];
        if (!targets.length) throw new Error(`${def.label} works on a PDF: name one, for example pdfbrick run ${def.id} file.pdf`);
        for (let i = 0; i < targets.length; i++) {
          const name = targets[i];
          let id: string | null = null;
          if (name !== null) { const f = await read('in', i, name); id = await controller.open(f.name, f.bytes); }
          if (targets.length > 1 && name && !json) say(`${name}:`);
          const said: string[] = [], wrote: string[] = [];
          const tidy = (s: string) => s.replace(/\s*(It|They) opened as (a )?new tabs?\.?/g, '').trim();
          let res: { failed: boolean; changed: boolean } = { failed: true, changed: false };
          try {
            const r = await U.runUnattended(def.id, id, { flags, extra, yes: flags.get('yes') === 'true', say: s => { if (json) said.push(tidy(s)); else say(tidy(s)); }, warn: s => { if (json) said.push(s); else warn(s); } });
            res = r;
            if (r.failed) code = Math.max(code, 1);
            const made = [...r.outputs];
            if (r.changed && id) made.push({ name: controller.get(id).name, bytes: controller.current(id).bytes });
            for (const f of made) { const at = await invoke<string>('cli_output', f.bytes, { 'x-name': encodeURIComponent(f.name), 'x-index': String(i) }); wrote.push(at); if (!json) say(`wrote ${at}`); }
            if (!made.length && !r.failed && !json) say('nothing to write: the file did not change');
          } catch (e) { if (json) said.push(text(e)); else warn(text(e)); code = Math.max(code, 1); }
          // each file is let go once its results are written, so a long batch does not keep them all in memory
          finally { if (id) { const { closeDoc } = await import('./actions'); await closeDoc(id, true); } }
          if (json) say(JSON.stringify({ file: name ?? def.id, ok: !res.failed, changed: res.changed, wrote, messages: said }));
        }
      }
    }
  } catch (e) { warn(text(e)); code = 2; }
  await invoke('cli_done', { code, out, err });
}

/** One blank Letter page, to find the settings of a tool that needs a PDF when none was given. */
async function blank() {
  const { PDFDocument } = await import('pdf-lib');
  const d = await PDFDocument.create(); d.addPage([612, 792]);
  return d.save();
}
