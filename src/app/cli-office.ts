// pdfbrick office read|change|check|pictures FILE (and the AI door's read_office… and page_pictures: mcp.rs): the page
// side. The work is in office/changes.ts; a change goes into a new file, "NAME (changed).docx".
import type { CliJob } from './cli';

type File = { name: string; bytes: Uint8Array };
interface Io { file(): Promise<File>; /** the list of changes given as a file */ list(): Promise<Uint8Array | null>; /** the --with file, with its name */ other(): Promise<File | null>; write(f: File): Promise<string>; say(s: string): void; warn(s: string): void }
const TAKES: Record<string, string[]> = { read: ['sheet', 'range', 'from', 'json'], change: ['changes', 'track', 'dry-run', 'json'], check: ['json'], pictures: ['pages', 'json'], new: ['content', 'json'], compare: ['json'] };

/** Runs it; false when it could not be done, or (check) when something was found. */
export async function runOffice(job: CliJob, io: Io): Promise<boolean> {
  const set = new Map<string, string>(), takes = TAKES[job.tool];
  for (let i = 0; i < job.flags.length; i++) {
    const m = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(job.flags[i]);
    if (!m || !takes.includes(m[1])) throw new Error(`${job.flags[i]}: pdfbrick office ${job.tool} takes ${takes.map(k => `--${k}`).join(', ')}`);
    set.set(m[1], m[2] ?? (['json', 'dry-run', 'track'].includes(m[1]) ? 'true' : job.flags[++i] ?? ''));
  }
  const json = set.has('json'), why = (e: unknown) => (e instanceof Error ? e.message : String(e));
  const real = async (s: string) => (job.forAi ? s : (await import('@tauri-apps/api/core')).invoke<string>('ai_hidden_show', { text: s }));
  if (job.tool === 'new') {
    const name = job.outName ?? '', wrote: string[] = [], warnings: string[] = []; let ok = false, problems: unknown[] = [];
    try {
      const given = set.get('content') ?? await io.list().then(b => (b ? new TextDecoder().decode(b).replace(/^\ufeff/, '') : undefined)); if (!given) throw new Error('give what goes in it: --content JSON, or --with FILE.json');
      const r = await (await import('../office/make-file')).makeOffice(name, await real(given)); problems = r.problems; warnings.push(...r.problems.map(p => `${p.where}: ${p.problem}`)); wrote.push(await io.write({ name, bytes: r.bytes })); ok = true;
    } catch (e) { warnings.push(why(e)); }
    if (json) io.say(JSON.stringify({ file: name, ok, changed: ok, wrote, problems, messages: [], warnings })); else { wrote.forEach(w => io.say(`wrote ${w}`)); warnings.forEach(io.warn); }
    return ok;
  }
  const O = await import('../office/changes'), old = await import('../office/old-office'); let f = await io.file();
  /* (.doc, .xls and .ppt are read as today's kind; a change goes into a new file of that kind) */
  if (old.isOld(f.name, f.bytes)) { const was = f.name; try { const n = await old.fromOld(was, f.bytes); f = n; if (n.left.length) io.warn(`${was}: read as ${n.name}, without its ${n.left.join(', ')}`); } catch (e) { io.warn(`${was}: ${why(e)}`); return false; } }
  if (job.tool === 'compare') {
    let now = await io.other(); if (!now) throw new Error('name the newer version: --with NEW.docx'); if (old.isOld(now.name, now.bytes)) now = await old.fromOld(now.name, now.bytes);
    try { const r = await (await import('../office/redline')).redline(f, now), wrote = r.bytes ? [await io.write({ name: f.name.replace(/(\.[^.]+)$/, ' (changes)$1'), bytes: r.bytes })] : []; if (json) io.say(JSON.stringify({ file: f.name, ok: true, marked: r.marked, left: r.left, ...(r.where ? { where: r.where } : {}), wrote })); else { wrote.forEach(w => io.say(`wrote ${w}`)); const beside = r.left ? `${r.left} ${r.left === 1 ? 'difference' : 'differences'} could not be marked: ${Object.entries(r.where ?? {}).map(([k, n]) => `${k} (${n})`).join(', ')}` : ''; io.say([r.bytes ? `${r.marked} ${r.marked === 1 ? 'change' : 'changes'} marked` : beside ? '' : 'their text says the same', beside].filter(Boolean).join(', ')); } return true; }
    catch (e) { io.warn(`${f.name}: ${why(e)}`); return false; }
  }
  if (job.tool === 'read') {
    const from = set.get('from'); if (from !== undefined && !/^[1-9]\d{0,6}$/.test(from)) throw new Error('--from takes a whole number');
    try { const r = await O.readOffice(f, { sheet: set.get('sheet'), range: set.get('range'), from: from ? Number(from) : undefined }); io.say(json ? JSON.stringify(r) : JSON.stringify(r, null, 1)); return true; }
    catch (e) { io.warn(`${f.name}: ${why(e)}`); return false; }
  }
  if (job.tool === 'pictures') {
    /* (an AI app gets the pictures in the answer: a few at a time, or its app refuses the whole of it) */
    try {
      const r = await (await import('../office/page-pictures')).pagePictures(f, set.get('pages') ?? '', job.forAi ? 6 : 500, job.forAi ? 680_000 : Infinity, job.forAi ? await (await import('@tauri-apps/api/core')).invoke<string[]>('ai_hidden_get') : []), base = f.name.replace(/\.[^.]+$/, '');
      if (job.forAi) { const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8190) s += btoa(String.fromCharCode(...b.subarray(i, i + 8190))); return s; }; io.say(JSON.stringify({ file: f.name, pages: r.pages, ...(r.next ? { next: r.next } : {}), notes: r.notes, pictures: r.pictures.map(p => ({ page: p.page, w: p.w, h: p.h, jpeg: b64(p.jpeg) })) })); return true; }
      const wrote: string[] = []; for (const p of r.pictures) wrote.push(await io.write({ name: `${base} - page ${p.page}.jpg`, bytes: p.jpeg }));
      if (json) io.say(JSON.stringify({ file: f.name, pages: r.pages, wrote, notes: r.notes })); else { wrote.forEach(w => io.say(`wrote ${w}`)); r.notes.forEach(io.warn); }
      return true;
    } catch (e) { io.warn(`${f.name}: ${why(e)}`); return false; }
  }
  if (job.tool === 'check') {
    let l; try { l = await O.checkOffice(f); } catch (e) { io.warn(`${f.name}: ${why(e)}`); return false; }
    if (json) io.say(JSON.stringify({ file: f.name, problems: l })); else if (l.length) for (const p of l) io.say(`${p.where}: ${p.problem}`); else io.say(`${f.name}: nothing found`);
    /* (for an AI app what was found is the answer, not a failure) */
    return !l.length || !!job.forAi;
  }
  const given = set.get('changes') ?? await io.list().then(b => (b ? new TextDecoder().decode(b).replace(/^\ufeff/, '') : undefined)); if (!given) throw new Error('give the changes: --changes JSON, or --with FILE.json');
  /* (a mark for a word hidden from AI is that word again; mcp.rs has done so already) */
  const list = await real(given);
  const trial = set.has('dry-run'), messages: string[] = [], warnings: string[] = [], wrote: string[] = []; let changes: unknown[] = [], problems: unknown[] = [], ok = false;
  try {
    const r = await O.changeOffice(f, list, { track: set.get('track') === 'true', trial, hidden: await (await import('./hidden-part')).hiddenFor(job.forAi) }); changes = r.done; problems = r.problems; warnings.push(...r.warnings);
    for (const d of r.done) messages.push(`${d.change}. ${d.do}, ${d.where}${d.before !== undefined && d.after !== undefined ? `: ${d.before || '(empty)'} -> ${d.after || '(empty)'}` : d.after !== undefined ? `: ${d.after}` : ''}`);
    for (const p of r.problems) warnings.push(`${p.where}: ${p.problem}`);
    if (trial) messages.push('A trial: no file was written.');
    if (r.bytes) wrote.push(await io.write({ name: f.name.replace(/(\.[^.]+)$/, ' (changed)$1'), bytes: r.bytes }));
    /* (marked changes in Word are decided in the document; the file is there whether or not its list could be kept) */
    if (r.bytes && job.forAi && set.get('track') !== 'true') await (await import('@tauri-apps/api/core')).invoke('cli_review', { changes: O.readChanges(list, /\.xls/i.test(f.name) ? 'xlsx' : /\.ppt/i.test(f.name) ? 'pptx' : 'docx'), done: r.done }).catch(() => {});
    ok = true;
  } catch (e) { warnings.push(why(e)); messages.length = 0; }
  if (json) io.say(JSON.stringify({ file: f.name, ok, changed: !!wrote.length, ...(trial ? { trial } : {}), wrote, changes, problems, messages, warnings }));
  else { messages.forEach(io.say); wrote.forEach(w => io.say(`wrote ${w}`)); warnings.forEach(io.warn); }
  return ok;
}
